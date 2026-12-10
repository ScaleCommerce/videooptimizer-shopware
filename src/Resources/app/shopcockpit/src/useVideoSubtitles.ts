import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import {
    languageOptions,
    subtitleFileProblem,
} from '../../administration/src/helper/subtitles.js';
import { computed, onBeforeUnmount, ref } from 'vue';

import type { VoApi, VoSubtitle, VoSubtitleLanguage } from './api';
import { galleryErrorText } from './gallery';
import { createLatestRequest } from './latestRequest';
import { PRIVILEGE } from './privileges';
import { plural } from './snippets';

export interface LanguageOption {
    value: string;
    label: string;
    /** The video already has a subtitle in this language; an upload replaces it. */
    replaces: boolean;
}

/**
 * The subtitles of one video, as the administration's `scalecommerce-vo-subtitles` keeps them:
 * the list, download, delete, and an upload in one of the organization's subtitle languages.
 * The file rules and the language options come from its `helper/subtitles.js`.
 */
export function useVideoSubtitles(
    ctx: ExtensionContext,
    api: VoApi,
    uuid: string
) {
    const t = (key: string) => ctx.i18n.t(key);

    const subtitles = ref<VoSubtitle[]>([]);
    const languages = ref<VoSubtitleLanguage[]>([]);
    const isLoading = ref(false);
    const loadError = ref('');
    const language = ref<string | null>(null);
    const kind = ref<string | null>(null);
    const isDefault = ref(false);
    const file = ref<File | null>(null);
    // A new key empties the native file input after an upload or a refused file.
    const fileInputKey = ref(0);
    const isUploading = ref(false);
    // Stays next to the form until the next attempt or a new file.
    const uploadError = ref('');
    const deleteTarget = ref<VoSubtitle | null>(null);
    const deletingLanguages = ref<Set<string>>(new Set());
    const loads = createLatestRequest();
    let unmounted = false;

    const canUpdate = computed(() => ctx.acl.can(PRIVILEGE.editor));
    const options = computed<LanguageOption[]>(() =>
        languageOptions(languages.value, subtitles.value)
    );
    const replaces = computed(() =>
        options.value.some(
            (option) => option.value === language.value && option.replaces
        )
    );
    const canUpload = computed(
        () => !!file.value && !!language.value && !isUploading.value
    );

    function errorText(error: unknown): string {
        return galleryErrorText(error, {
            network: t('scalecommerce-vo.gallery.networkError'),
            generic: t('scalecommerce-vo.detail.genericError'),
        });
    }

    function languageLabel(code: string): string {
        return (
            languages.value.find((entry) => entry.code === code)?.label ?? code
        );
    }

    async function load(): Promise<void> {
        const request = loads.next();
        isLoading.value = true;
        loadError.value = '';
        try {
            const [list, available] = await Promise.all([
                api.getSubtitles(uuid),
                api.getSubtitleLanguages(),
            ]);
            if (unmounted || !loads.isLatest(request)) {
                return;
            }
            subtitles.value = list;
            languages.value = available;
            if (
                !language.value ||
                !available.some((entry) => entry.code === language.value)
            ) {
                language.value = available[0]?.code ?? null;
            }
        } catch (error) {
            if (!unmounted && loads.isLatest(request)) {
                loadError.value = errorText(error);
            }
        } finally {
            if (!unmounted && loads.isLatest(request)) {
                isLoading.value = false;
            }
        }
    }

    function resetFile(): void {
        file.value = null;
        fileInputKey.value += 1;
    }

    /** The chosen file; a wrong type or one above 2 MB is refused with its reason. */
    function chooseFile(chosen: File | null): void {
        const problem: string | null = chosen
            ? subtitleFileProblem(chosen)
            : null;
        if (problem) {
            resetFile();
            ctx.notify.error(
                t(`scalecommerce-vo.subtitles.fileInvalid_${problem}`)
            );
            return;
        }
        file.value = chosen;
        uploadError.value = '';
    }

    async function upload(): Promise<void> {
        if (!canUpload.value || !canUpdate.value) {
            return;
        }
        isUploading.value = true;
        uploadError.value = '';
        try {
            const result = await api.uploadSubtitle(uuid, {
                file: file.value as File,
                language: language.value as string,
                kind: kind.value,
                isDefault: isDefault.value,
            });
            const skipped = result.skipped_cues ?? 0;
            ctx.notify.success(
                skipped > 0
                    ? plural(
                          t('scalecommerce-vo.subtitles.uploadedSkipped'),
                          skipped
                      )
                    : t('scalecommerce-vo.subtitles.uploaded')
            );
            if (unmounted) {
                return;
            }
            resetFile();
            isDefault.value = false;
            await load();
        } catch (error) {
            // The message stays next to the form and the file stays chosen, so the upload can
            // be tried again.
            uploadError.value = errorText(error);
            ctx.notify.error(uploadError.value);
        } finally {
            isUploading.value = false;
        }
    }

    async function download(subtitle: VoSubtitle): Promise<void> {
        try {
            const blob = await api.downloadSubtitle(uuid, subtitle.language);
            ctx.download(blob, `${uuid}-${subtitle.language}.vtt`);
        } catch (error) {
            ctx.notify.error(errorText(error));
        }
    }

    function setDeleting(code: string, deleting: boolean): void {
        const next = new Set(deletingLanguages.value);
        if (deleting) {
            next.add(code);
        } else {
            next.delete(code);
        }
        deletingLanguages.value = next;
    }

    async function confirmDelete(): Promise<void> {
        const subtitle = deleteTarget.value;
        deleteTarget.value = null;
        if (
            !subtitle ||
            !canUpdate.value ||
            deletingLanguages.value.has(subtitle.language)
        ) {
            return;
        }
        setDeleting(subtitle.language, true);
        try {
            await api.deleteSubtitle(uuid, subtitle.language);
        } catch (error) {
            ctx.notify.error(errorText(error));
        } finally {
            setDeleting(subtitle.language, false);
        }
        // Also after a refusal: a subtitle deleted elsewhere leaves the list.
        if (!unmounted) {
            await load();
        }
    }

    onBeforeUnmount(() => {
        unmounted = true;
    });

    void load();

    return {
        subtitles,
        languages,
        isLoading,
        loadError,
        language,
        kind,
        isDefault,
        file,
        fileInputKey,
        isUploading,
        uploadError,
        deleteTarget,
        deletingLanguages,
        canUpdate,
        options,
        replaces,
        canUpload,
        languageLabel,
        chooseFile,
        upload,
        download,
        confirmDelete,
    };
}
