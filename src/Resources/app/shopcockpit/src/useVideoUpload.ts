import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import { isVideoPlatformUrl } from '../../administration/src/helper/video-platform.js';
import { computed, onBeforeUnmount, ref, type Ref } from 'vue';

import type { VoApi } from './api';
import { toAdminError } from './apiError';
import { pollUntilDone } from './poll';
import { PRIVILEGE } from './privileges';
import { fill } from './snippets';
import { uploadErrorText, uploadVideo } from './upload';

const SOURCE_URL_VIDEO_PLATFORM = 'SCALECOMMERCE_VO__SOURCE_URL_VIDEO_PLATFORM';

export interface UploadSource {
    libraryId: Ref<string | null>;
    selectedUuid: Ref<string | null>;
    readonly: Ref<boolean>;
}

export interface UploadHooks {
    /** Reloads the gallery's list: right after the start, and once processing has ended. */
    reloadList(): Promise<void>;
    /** The new video is ready, and the user still looks at the same library and selection. */
    ready(uuid: string): void;
}

type ErrorBody = { errors?: Array<{ code?: unknown }> } | null | undefined;

function isAbortError(error: unknown): boolean {
    return (error as { name?: unknown } | null)?.name === 'AbortError';
}

function apiErrorCode(error: unknown): unknown {
    const body = toAdminError(error).response?.data as ErrorBody;
    return body?.errors?.[0]?.code;
}

/**
 * Adding videos to a library, as the administration's gallery does it: upload a file or import
 * it from a URL, then follow the processing. One upload and one import at a time; leaving the
 * page aborts a running upload and stops following.
 */
export function useVideoUpload(
    ctx: ExtensionContext,
    api: VoApi,
    { libraryId, selectedUuid, readonly }: UploadSource,
    hooks: UploadHooks
) {
    const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.gallery.${key}`);

    const isUploading = ref(false);
    const isIngesting = ref(false);
    const progress = ref<{ done: number; total: number } | null>(null);

    let uploadAbort: AbortController | null = null;
    // Stops every poll when the page is left.
    const polling = new AbortController();
    let unmounted = false;

    const canCreate = computed(
        () => !readonly.value && ctx.acl.can(PRIVILEGE.creator)
    );

    function errorText(error: unknown): string {
        return uploadErrorText(error, {
            partUploadFailed: t('partUploadFailed'),
            missingEtag: t('missingEtag'),
            network: t('networkError'),
            generic: t('genericError'),
        });
    }

    function canIngest(url: string): boolean {
        return (
            url.startsWith('https://') &&
            !isVideoPlatformUrl(url) &&
            !!libraryId.value &&
            !isUploading.value &&
            !isIngesting.value
        );
    }

    type Context = { libraryId: string | null; selectedUuid: string | null };

    /** Library and selection when the user clicked, as the administration takes them. */
    function currentContext(): Context {
        return {
            libraryId: libraryId.value,
            selectedUuid: selectedUuid.value,
        };
    }

    /**
     * Reloads the list now and once more when processing ends; a ready video goes to `ready`
     * unless the user picked another video or library since the click (`started`), which must
     * not be overwritten minutes later.
     */
    async function followProcessing(
        uuid: string | undefined,
        started: Context
    ): Promise<void> {
        await hooks.reloadList();
        if (!uuid || unmounted) {
            return;
        }
        const outcome = await pollUntilDone(api.getVideo, uuid, {
            signal: polling.signal,
        });
        if (outcome.state === 'stopped' || unmounted) {
            return;
        }
        await hooks.reloadList();
        if (outcome.state === 'failed') {
            const message = t('processingFailed');
            ctx.notify.error(
                outcome.reason ? `${message} (${outcome.reason})` : message
            );
            return;
        }
        if (outcome.state === 'timeout') {
            ctx.notify.info(t('processingTimeout'));
            return;
        }
        if (
            libraryId.value === started.libraryId &&
            selectedUuid.value === started.selectedUuid
        ) {
            hooks.ready(uuid);
        }
    }

    /** Uploads `file`. Returns whether it was transferred, so the form can be reset. */
    async function upload(file: File, title: string): Promise<boolean> {
        const library = libraryId.value;
        if (!library || isUploading.value || !canCreate.value) {
            return false;
        }
        const started = currentContext();
        const abort = new AbortController();
        uploadAbort = abort;
        isUploading.value = true;
        progress.value = null;
        let uuid: string;
        try {
            uuid = await uploadVideo(
                api,
                { libraryId: library, file, title },
                {
                    signal: abort.signal,
                    onProgress: (done, total) => {
                        progress.value = { done, total };
                    },
                }
            );
        } catch (error) {
            // The final `complete` request cannot be cancelled: a click during it must not hide
            // its real error behind "cancelled".
            if (abort.signal.aborted && isAbortError(error)) {
                ctx.notify.info(t('uploadCancelled'));
            } else {
                ctx.notify.error(errorText(error));
            }
            return false;
        } finally {
            // The file is transferred (or the upload failed): the form is free again right away;
            // processing is followed in the background and shown on the tile.
            isUploading.value = false;
            progress.value = null;
            uploadAbort = null;
        }
        if (unmounted) {
            return false;
        }
        ctx.notify.success(t('uploadStarted'));
        void followProcessing(uuid, started);
        return true;
    }

    function cancelUpload(): void {
        uploadAbort?.abort();
    }

    /** Imports the video at `url`. Returns whether the import started. */
    async function ingest(url: string, title: string): Promise<boolean> {
        const library = libraryId.value;
        if (!library || !canIngest(url) || !canCreate.value) {
            return false;
        }
        const started = currentContext();
        isIngesting.value = true;
        try {
            const trimmed = title.trim();
            const video = await api.ingestVideo({
                library_id: library,
                source_url: url,
                ...(trimmed ? { title: trimmed } : {}),
            });
            ctx.notify.success(t('ingestStarted'));
            void followProcessing(video?.uuid, started);
            return true;
        } catch (error) {
            ctx.notify.error(
                apiErrorCode(error) === SOURCE_URL_VIDEO_PLATFORM
                    ? t('ingestPlatform')
                    : errorText(error)
            );
            return false;
        } finally {
            isIngesting.value = false;
        }
    }

    function notAVideoText(file: File): string {
        return fill(t('notAVideo'), { name: file.name });
    }

    onBeforeUnmount(() => {
        unmounted = true;
        // A running upload must not create a video in the library after the user has left.
        uploadAbort?.abort();
        polling.abort();
    });

    return {
        isUploading,
        isIngesting,
        progress,
        canCreate,
        canIngest,
        upload,
        cancelUpload,
        ingest,
        notAVideoText,
    };
}
