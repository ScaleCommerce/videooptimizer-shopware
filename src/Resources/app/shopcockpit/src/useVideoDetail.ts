import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import { formatMetaLine } from '../../administration/src/helper/video-meta.js';
import { computed, onBeforeUnmount, ref, watch } from 'vue';

import type { VoApi, VoPlayback, VoThumbnail, VoVideo } from './api';
import { galleryErrorText, statusLabelKey } from './gallery';
import { attachPlayer, type DetachPlayer, type HlsConstructor } from './player';
import {
    activeFrameIndex,
    customPosterSettled,
    fetchPickedImage,
    frameSettled,
    pollPoster,
    POSTER_CONTENT_TYPES,
    PosterUploadError,
    posterSrc,
    putPoster,
    type PickedImage,
    type PosterPredicate,
} from './poster';
import { PRIVILEGE } from './privileges';
import { fill } from './snippets';
import { wait } from './wait';

// A video that has just become ready has no CDN sources yet: the lookup is repeated, past the
// server-side cache, before the player is declared unavailable.
const PLAYBACK_RETRIES = 3;
const PLAYBACK_RETRY_DELAY_MS = 5000;

/** An error whose text is already the one to show. */
class DetailError extends Error {}

export interface DetailHooks {
    /** The poster, the tags or the metadata changed: the gallery refreshes this video's tile. */
    updated(): void;
}

/**
 * One video in the detail dialog, as the administration's `scalecommerce-vo-video-detail`:
 * the record, the player, the frames to pick the preview image from, and an own poster (file
 * or media library) with its removal. Closing the dialog stops the player and every poll and
 * releases the frame images.
 */
export function useVideoDetail(
    ctx: ExtensionContext,
    api: VoApi,
    uuid: string,
    hooks: DetailHooks
) {
    const translate = (key: string) => ctx.i18n.t(key);
    const t = (key: string) => translate(`scalecommerce-vo.detail.${key}`);

    const video = ref<VoVideo | null>(null);
    const thumbnails = ref<VoThumbnail[]>([]);
    const frameSrc = ref<Record<number, string>>({});
    const playback = ref<VoPlayback | null>(null);
    const playerError = ref(false);
    const playerEl = ref<HTMLVideoElement | null>(null);
    const busy = ref(false);
    const statusText = ref('');
    const cacheBust = ref(1);
    // The frame picked in this dialog; the API does not report which one is active.
    const pickedFrame = ref<number | null>(null);

    const closing = new AbortController();
    let unmounted = false;
    let detachPlayer: DetachPlayer | null = null;

    const canUpdate = computed(() => ctx.acl.can(PRIVILEGE.editor));
    const canPlay = computed(
        () => !!(playback.value?.hls || playback.value?.mp4)
    );
    const poster = computed(() =>
        posterSrc(video.value?.poster_url, cacheBust.value)
    );
    const hasCustomPoster = computed(
        () => video.value?.poster?.source === 'custom'
    );
    const activeFrame = computed(() =>
        activeFrameIndex(video.value, pickedFrame.value)
    );
    const metaLine = computed(() => {
        if (!video.value) {
            return '';
        }
        const key = statusLabelKey(video.value.status);
        const status = key ? translate(key) : video.value.status;
        return [formatMetaLine(video.value, translate), status]
            .filter(Boolean)
            .join(' · ');
    });

    function errorText(error: unknown): string {
        if (error instanceof DetailError) {
            return error.message;
        }
        if (error instanceof PosterUploadError) {
            return fill(
                translate('scalecommerce-vo.gallery.partUploadFailed'),
                {
                    status: error.status,
                }
            );
        }
        return galleryErrorText(error, {
            network: translate('scalecommerce-vo.gallery.networkError'),
            generic: t('genericError'),
        });
    }

    async function load(): Promise<void> {
        try {
            video.value = await api.getVideo(uuid);
            if (unmounted) {
                return;
            }
            void loadPlayback(0);
            const list = await api.getThumbnails(uuid);
            if (unmounted) {
                return;
            }
            thumbnails.value = list.thumbnails ?? [];
            thumbnails.value.forEach((thumb) => void loadFrame(thumb.index));
        } catch (error) {
            if (!unmounted) {
                ctx.notify.error(errorText(error));
            }
        }
    }

    async function loadPlayback(attempt: number): Promise<void> {
        if (video.value?.status !== 'ready') {
            return;
        }
        try {
            const sources = await api.getPlayback(uuid, { fresh: attempt > 0 });
            if (unmounted) {
                return;
            }
            if (!sources?.hls && !sources?.mp4) {
                throw new Error('no sources yet');
            }
            playback.value = sources;
        } catch {
            if (unmounted) {
                return;
            }
            if (attempt < PLAYBACK_RETRIES) {
                await wait(PLAYBACK_RETRY_DELAY_MS, closing.signal);
                if (!unmounted) {
                    void loadPlayback(attempt + 1);
                }
                return;
            }
            // Playback is a convenience on top of the poster: the poster stays, with a notice.
            playerError.value = true;
        }
    }

    // The <video> exists only once there are sources; attach as soon as both are there.
    watch([playerEl, playback], async ([element, sources]) => {
        if (!element || !sources || detachPlayer) {
            return;
        }
        detachPlayer = () => {};
        detachPlayer = await attachPlayer(element, sources, {
            loadHls: async () =>
                (await import('hls.js/dist/hls.light.mjs'))
                    .default as unknown as HlsConstructor,
            isStale: () => unmounted,
            onFail: () => {
                playerError.value = true;
            },
        });
        if (unmounted) {
            detachPlayer();
        }
    });

    async function loadFrame(index: number): Promise<void> {
        try {
            const blob = await api.getThumbnailImage(uuid, index);
            const url = URL.createObjectURL(blob);
            if (unmounted) {
                URL.revokeObjectURL(url);
                return;
            }
            frameSrc.value = { ...frameSrc.value, [index]: url };
        } catch (error) {
            // One frame failing leaves a placeholder; the others still show.
            console.warn(
                '[VideoOptimizer] failed to load thumbnail frame',
                index,
                error
            );
        }
    }

    /**
     * Polls until `predicate` holds and takes the fresh record. Returns false when the dialog
     * was closed meanwhile; a timeout is an error.
     */
    async function awaitPoster(predicate: PosterPredicate): Promise<boolean> {
        const outcome = await pollPoster(api.getVideo, uuid, predicate, {
            signal: closing.signal,
        });
        if (outcome.state === 'stopped') {
            return false;
        }
        if (outcome.state === 'timeout') {
            throw new DetailError(t('posterTimeout'));
        }
        video.value = outcome.video;
        cacheBust.value += 1;
        return true;
    }

    /** Runs a poster change with the busy state and the status line; one at a time. */
    async function changePoster(
        status: string,
        change: () => Promise<boolean>
    ): Promise<void> {
        if (busy.value || !canUpdate.value) {
            return;
        }
        busy.value = true;
        statusText.value = status;
        try {
            if ((await change()) && !unmounted) {
                hooks.updated();
            }
        } catch (error) {
            if (!unmounted) {
                ctx.notify.error(errorText(error));
            }
        } finally {
            busy.value = false;
            statusText.value = '';
        }
    }

    function pickFrame(index: number): Promise<void> {
        return changePoster(t('applying'), async () => {
            await api.selectThumbnail(uuid, index);
            if (!(await awaitPoster(frameSettled(index)))) {
                return false;
            }
            pickedFrame.value = index;
            ctx.notify.success(t('posterUpdated'));
            return true;
        });
    }

    function uploadPoster(image: Blob): Promise<void> {
        if (!POSTER_CONTENT_TYPES.includes(image.type)) {
            ctx.notify.error(t('posterInvalidType'));
            return Promise.resolve();
        }
        return changePoster(t('uploading'), async () => {
            const settled = customPosterSettled(
                video.value?.poster?.custom_status
            );
            const init = await api.initiatePosterUpload(uuid, {
                contentType: image.type,
                fileSize: image.size,
            });
            await putPoster(init.uploadUrl, image);
            await api.completePosterUpload(uuid, init.key);
            statusText.value = t('processing');
            if (!(await awaitPoster(settled))) {
                return false;
            }
            if (video.value?.poster?.custom_status === 'failed') {
                throw new DetailError(t('posterFailed'));
            }
            // For an API that does not make the processed poster the active one by itself.
            if (video.value?.poster?.source !== 'custom') {
                await api.selectPoster(uuid, { source: 'custom' });
                if (
                    !(await awaitPoster(
                        (fresh) => fresh.poster?.source === 'custom'
                    ))
                ) {
                    return false;
                }
            }
            ctx.notify.success(t('posterUpdated'));
            return true;
        });
    }

    async function posterFromMedia(media: PickedImage | null): Promise<void> {
        if (!media || busy.value || !canUpdate.value) {
            return;
        }
        // Busy while the image is fetched, so no other change starts and swallows this one.
        busy.value = true;
        statusText.value = t('uploading');
        let image: Blob | null;
        try {
            image = await fetchPickedImage(media);
        } finally {
            busy.value = false;
            statusText.value = '';
        }
        if (unmounted) {
            return;
        }
        if (!image) {
            ctx.notify.error(t('mediaFetchFailed'));
            return;
        }
        await uploadPoster(image);
    }

    function removeCustomPoster(): Promise<void> {
        return changePoster(t('applying'), async () => {
            await api.deletePoster(uuid);
            return awaitPoster((fresh) => fresh.poster?.source !== 'custom');
        });
    }

    onBeforeUnmount(() => {
        unmounted = true;
        closing.abort();
        detachPlayer?.();
        Object.values(frameSrc.value).forEach((url) =>
            URL.revokeObjectURL(url)
        );
    });

    /** Tags and metadata were saved: keep the record current and let the gallery refresh. */
    function applySaved(saved: Partial<VoVideo>): void {
        if (video.value) {
            video.value = { ...video.value, ...saved };
        }
        hooks.updated();
    }

    void load();

    return {
        applySaved,
        video,
        thumbnails,
        frameSrc,
        playerEl,
        playerError,
        canPlay,
        canUpdate,
        poster,
        hasCustomPoster,
        activeFrame,
        metaLine,
        busy,
        statusText,
        pickFrame,
        uploadPoster,
        posterFromMedia,
        removeCustomPoster,
    };
}
