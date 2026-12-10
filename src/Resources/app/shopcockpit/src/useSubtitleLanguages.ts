import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import { subtitleLanguageInUse } from '../../administration/src/helper/api-error.js';
import { computed, onBeforeUnmount, ref } from 'vue';

import type { VoApi, VoSubtitleLanguage } from './api';
import { toAdminError } from './apiError';
import { galleryErrorText } from './gallery';
import { createLatestRequest } from './latestRequest';
import { PRIVILEGE } from './privileges';
import { plural } from './snippets';

/** The limits of the administration's form, which the API enforces as well. */
export const MAX_CODE_LENGTH = 35;
export const MAX_LABEL_LENGTH = 60;

/**
 * The organization's subtitle languages, as the administration's
 * `scalecommerce-vo-subtitle-languages` keeps them: a subtitle can only be uploaded in one of
 * them, and the player menu offers them in this order. Deleting a language that videos still
 * use is refused by the API (409), with the number of those videos.
 */
export function useSubtitleLanguages(ctx: ExtensionContext, api: VoApi) {
    const t = (key: string) => ctx.i18n.t(key);

    const languages = ref<VoSubtitleLanguage[]>([]);
    const isLoading = ref(false);
    // The reason the list could not be loaded, for the API notice.
    const loadError = ref<unknown>(null);
    const code = ref('');
    const label = ref('');
    const isSaving = ref(false);
    const deleteTarget = ref<VoSubtitleLanguage | null>(null);
    // A language whose delete is running; its button stays locked, so it is not sent twice.
    const deletingCodes = ref<Set<string>>(new Set());
    let unmounted = false;

    const canUpdate = computed(() => ctx.acl.can(PRIVILEGE.editor));
    const canDelete = computed(() => ctx.acl.can(PRIVILEGE.deleter));
    const canAdd = computed(() => code.value.trim() !== '' && !isSaving.value);

    function errorText(error: unknown): string {
        return galleryErrorText(error, {
            network: t('scalecommerce-vo.gallery.networkError'),
            generic: t('scalecommerce-vo.list.genericError'),
        });
    }

    // An add or a delete reloads while the first load may still run; only the newest answer
    // may write, or an older list hides the language just added.
    const loads = createLatestRequest();

    async function load(): Promise<void> {
        const request = loads.next();
        isLoading.value = true;
        loadError.value = null;
        try {
            const list = await api.getSubtitleLanguages();
            if (!unmounted && loads.isLatest(request)) {
                languages.value = list;
            }
        } catch (error) {
            if (!unmounted && loads.isLatest(request)) {
                languages.value = [];
                loadError.value = error;
            }
        } finally {
            if (!unmounted && loads.isLatest(request)) {
                isLoading.value = false;
            }
        }
    }

    /** `POST {code, label?}`; the form is emptied and the list reloaded. */
    async function add(): Promise<void> {
        if (!canAdd.value || !canUpdate.value) {
            return;
        }
        const payload: { code: string; label?: string } = {
            code: code.value.trim(),
        };
        if (label.value.trim() !== '') {
            payload.label = label.value.trim();
        }
        isSaving.value = true;
        try {
            await api.createSubtitleLanguage(payload);
            if (unmounted) {
                return;
            }
            code.value = '';
            label.value = '';
            await load();
        } catch (error) {
            ctx.notify.error(errorText(error));
        } finally {
            isSaving.value = false;
        }
    }

    function setDeleting(languageCode: string, deleting: boolean): void {
        const next = new Set(deletingCodes.value);
        if (deleting) {
            next.add(languageCode);
        } else {
            next.delete(languageCode);
        }
        deletingCodes.value = next;
    }

    async function confirmDelete(): Promise<void> {
        const language = deleteTarget.value;
        deleteTarget.value = null;
        if (
            !language ||
            !canDelete.value ||
            deletingCodes.value.has(language.code)
        ) {
            return;
        }
        setDeleting(language.code, true);
        try {
            await api.deleteSubtitleLanguage(language.code);
        } catch (error) {
            const videos: number | null = subtitleLanguageInUse(
                toAdminError(error)
            );
            ctx.notify.error(
                videos === null
                    ? errorText(error)
                    : plural(
                          t('scalecommerce-vo.subtitleLanguages.inUse'),
                          videos,
                          { language: language.code }
                      )
            );
        } finally {
            setDeleting(language.code, false);
        }
        // Also after a refusal: a language deleted elsewhere (404) leaves the list, and the
        // video count of one still in use (409) is current again.
        if (!unmounted) {
            await load();
        }
    }

    onBeforeUnmount(() => {
        unmounted = true;
    });

    void load();

    return {
        languages,
        isLoading,
        loadError,
        code,
        label,
        isSaving,
        deleteTarget,
        deletingCodes,
        canUpdate,
        canDelete,
        canAdd,
        add,
        confirmDelete,
    };
}
