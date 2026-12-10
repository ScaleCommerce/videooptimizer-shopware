import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import { isNotFound } from '../../administration/src/helper/api-error.js';
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue';

import type { VoApi, VoVideo } from './api';
import { toAdminError } from './apiError';
import {
    applyEdits,
    emptyFilter,
    galleryErrorText,
    mergePage,
    nextCursor as nextCursorOf,
    videoQuery,
    type VideoEdit,
    type VideoFilter,
} from './gallery';
import { createLatestRequest } from './latestRequest';
import { PRIVILEGE } from './privileges';

export type GalleryMode = 'manage' | 'select';

export interface GallerySource {
    libraryId: Ref<string | null>;
    selectedUuid: Ref<string | null>;
    mode: Ref<GalleryMode>;
}

/**
 * The video list of one library, as the administration's `scalecommerce-vo-video-gallery` keeps
 * it: paged by cursor, filtered, with rename and delete, and in select mode the chosen video
 * even when it is on a page not loaded yet.
 */
export function useVideoGallery(
    ctx: ExtensionContext,
    api: VoApi,
    { libraryId, selectedUuid, mode }: GallerySource
) {
    const t = (key: string) => ctx.i18n.t(key);

    const videos = ref<VoVideo[]>([]);
    const isLoading = ref(false);
    const isLoadingMore = ref(false);
    const cursor = ref<string | null>(null);
    const filter = ref<VideoFilter>(emptyFilter());
    const brokenPosters = ref<Record<string, true>>({});
    const posterBust = ref<Record<string, number>>({});
    // Every delete locks its own tile, so a second delete does not unlock the first.
    const deletingUuids = ref<Set<string>>(new Set());
    const selectedRecord = ref<VoVideo | null>(null);
    // The chosen video no longer exists in VideoOptimizer.
    const selectedMissing = ref(false);

    const pages = createLatestRequest();
    let unmounted = false;
    // Renames and deletes since the last page request went out. That request may have been
    // answered before them, so they go on top of its page; a later request sees them already.
    let edits: VideoEdit[] = [];
    // The latest refresh per video (`refreshVideo`).
    const refreshes = new Map<string, number>();

    function recordEdit(edit: VideoEdit): void {
        edits = [...edits, edit];
    }

    function setDeleting(uuid: string, deleting: boolean): void {
        const next = new Set(deletingUuids.value);
        if (deleting) {
            next.add(uuid);
        } else {
            next.delete(uuid);
        }
        deletingUuids.value = next;
    }

    const canUpdate = computed(() => ctx.acl.can(PRIVILEGE.editor));
    const canDelete = computed(() => ctx.acl.can(PRIVILEGE.deleter));

    const selectedVideo = computed<VoVideo | null>(() => {
        const uuid = selectedUuid.value;
        if (!uuid) {
            return null;
        }
        return (
            videos.value.find((video) => video.uuid === uuid) ??
            (selectedRecord.value?.uuid === uuid ? selectedRecord.value : null)
        );
    });

    function errorText(error: unknown): string {
        return galleryErrorText(error, {
            network: t('scalecommerce-vo.gallery.networkError'),
            generic: t('scalecommerce-vo.gallery.genericError'),
        });
    }

    async function loadPage(from: string | null): Promise<void> {
        const library = libraryId.value;
        const request = pages.next();
        edits = [];
        if (from) {
            isLoadingMore.value = true;
        } else {
            isLoading.value = true;
        }
        try {
            const page = await api.getVideosPage(
                library as string,
                videoQuery(filter.value, from)
            );
            if (!pages.isLatest(request) || library !== libraryId.value) {
                return;
            }
            const items = applyEdits(page.data ?? [], edits);
            videos.value = mergePage(videos.value, items, !!from);
            cursor.value = nextCursorOf(page, from);
            void ensureSelectedVideo();
        } catch (error) {
            if (pages.isLatest(request)) {
                ctx.notify.error(errorText(error));
            }
        } finally {
            if (pages.isLatest(request)) {
                isLoading.value = false;
                isLoadingMore.value = false;
            }
        }
    }

    /** The first page of the library; more via `loadMore()`. */
    async function loadVideos(): Promise<void> {
        cursor.value = null;
        if (!libraryId.value) {
            pages.cancel();
            videos.value = [];
            isLoading.value = false;
            isLoadingMore.value = false;
            void ensureSelectedVideo();
            return;
        }
        await loadPage(null);
    }

    async function loadMore(): Promise<void> {
        if (!cursor.value || isLoadingMore.value) {
            return;
        }
        await loadPage(cursor.value);
    }

    function setFilter(next: VideoFilter): void {
        filter.value = next;
        videos.value = [];
        void loadVideos();
    }

    /**
     * Fetches the chosen video on its own when it is not on a loaded page, so the selection line
     * still shows it; a deleted one is flagged so the editor can replace it.
     */
    async function ensureSelectedVideo(): Promise<void> {
        const uuid = selectedUuid.value;
        if (
            mode.value !== 'select' ||
            !uuid ||
            videos.value.some((video) => video.uuid === uuid) ||
            selectedRecord.value?.uuid === uuid
        ) {
            return;
        }
        try {
            const video = await api.getVideo(uuid);
            if (!unmounted && selectedUuid.value === uuid) {
                selectedRecord.value = video;
            }
        } catch (error) {
            // Only the selection line is affected; the selection itself stays.
            if (
                !unmounted &&
                selectedUuid.value === uuid &&
                isNotFound(toAdminError(error))
            ) {
                selectedMissing.value = true;
            }
        }
    }

    function markPosterBroken(uuid: string): void {
        brokenPosters.value = { ...brokenPosters.value, [uuid]: true };
    }

    /**
     * The video detail changed this video's poster: refresh this entry only, so the pages loaded
     * with "load more" stay, and load its poster anew.
     */
    async function refreshVideo(uuid: string): Promise<void> {
        posterBust.value = {
            ...posterBust.value,
            [uuid]: (posterBust.value[uuid] ?? 0) + 1,
        };
        // A tag save and a poster change right after it refresh the same tile twice; only the
        // later request may write it.
        const request = (refreshes.get(uuid) ?? 0) + 1;
        refreshes.set(uuid, request);
        try {
            const fresh = await api.getVideo(uuid);
            if (
                unmounted ||
                refreshes.get(uuid) !== request ||
                !videos.value.some((video) => video.uuid === uuid)
            ) {
                return;
            }
            videos.value = videos.value.map((video) =>
                video.uuid === uuid ? fresh : video
            );
            const { [uuid]: _dropped, ...stillBroken } = brokenPosters.value;
            brokenPosters.value = stillBroken;
        } catch {
            // The tile keeps its entry; the next reload picks the change up.
        }
    }

    /** `PATCH {title}`; the tile shows the new title right away. Returns whether it was saved. */
    async function rename(video: VoVideo, title: string): Promise<boolean> {
        const trimmed = title.trim();
        if (!trimmed) {
            return false;
        }
        try {
            await api.updateVideo(video.uuid, { title: trimmed });
            recordEdit({ uuid: video.uuid, title: trimmed });
            if (!unmounted) {
                videos.value = videos.value.map((entry) =>
                    entry.uuid === video.uuid
                        ? { ...entry, title: trimmed }
                        : entry
                );
            }
            return true;
        } catch (error) {
            ctx.notify.error(errorText(error));
            return false;
        }
    }

    /** Deletes the video; its tile is locked meanwhile. Returns whether it was deleted. */
    async function remove(video: VoVideo): Promise<boolean> {
        setDeleting(video.uuid, true);
        try {
            await api.deleteVideo(video.uuid);
            recordEdit({ uuid: video.uuid, deleted: true });
            if (!unmounted) {
                videos.value = videos.value.filter(
                    (entry) => entry.uuid !== video.uuid
                );
                if (selectedRecord.value?.uuid === video.uuid) {
                    selectedRecord.value = null;
                }
            }
            return true;
        } catch (error) {
            ctx.notify.error(errorText(error));
            return false;
        } finally {
            setDeleting(video.uuid, false);
        }
    }

    watch(libraryId, () => {
        // The filter belongs to the list that was shown, and the previous library's videos must
        // not stay visible and clickable while the new ones load.
        filter.value = emptyFilter();
        videos.value = [];
        void loadVideos();
    });

    watch(selectedUuid, () => {
        selectedMissing.value = false;
        void ensureSelectedVideo();
    });

    onBeforeUnmount(() => {
        unmounted = true;
        pages.cancel();
    });

    return {
        videos,
        isLoading,
        isLoadingMore,
        cursor,
        filter,
        brokenPosters,
        posterBust,
        deletingUuids,
        selectedVideo,
        selectedMissing,
        canUpdate,
        canDelete,
        loadVideos,
        loadMore,
        setFilter,
        markPosterBroken,
        refreshVideo,
        rename,
        remove,
    };
}
