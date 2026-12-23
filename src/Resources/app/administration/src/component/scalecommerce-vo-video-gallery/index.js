import template from './scalecommerce-vo-video-gallery.html.twig';
import './scalecommerce-vo-video-gallery.scss';
import {
    parseResolution,
    formatDuration,
    orientationKey,
} from '../../helper/video-meta';
import { isVideoPlatformUrl } from '../../helper/video-platform';
import { isNotFound } from '../../helper/api-error';

// Videos per page in the gallery; further pages load on demand ("Load more videos").
const PAGE_SIZE = 60;

const { Component, Mixin } = Shopware;

Component.register('scalecommerce-vo-video-gallery', {
    template,

    inject: ['scalecommerceVoApiService', 'acl'],

    mixins: [Mixin.getByName('notification')],

    props: {
        libraryId: { type: String, required: false, default: null },
        selectedUuid: { type: String, required: false, default: null },
        mode: { type: String, required: false, default: 'select' },
        // Read-only: no selecting and no upload or import (the user may not change what the gallery chooses).
        readonly: { type: Boolean, required: false, default: false },
    },

    emits: [
        'select',
        'upload-complete',
        'library-changed',
        'renamed',
        'deleted',
    ],

    data() {
        return {
            videos: [],
            isLoading: false,
            uploadTitle: '',
            uploadFile: null,
            // Bumped to reset the file input (the core component keeps its own selection).
            fileInputKey: 0,
            isUploading: false,
            uploadProgress: null,
            ingestUrl: '',
            ingestTitle: '',
            isIngesting: false,
            detailUuid: null,
            confirmDeleteVideo: null,
            renameVideo: null,
            renameTitle: '',
            brokenPosters: {},
            // Per video: bumped when its poster changed, so the card does not keep the cached old image.
            posterBust: {},
            deletingUuid: null,
            nextCursor: null,
            isLoadingMore: false,
            selectedVideoRecord: null,
            filter: { tags: [], metadata: {} },
            // The selected video no longer exists in VideoOptimizer (issue #35).
            selectedMissing: false,
        };
    },

    watch: {
        libraryId() {
            // The filters belong to the library list that was shown.
            this.filter = { tags: [], metadata: {} };
            // Don't leave the previous library's videos visible and clickable while loading.
            this.videos = [];
            this.loadVideos();
        },
        selectedUuid() {
            this.selectedMissing = false;
            this._ensureSelectedVideo();
        },
    },

    computed: {
        canCreate() {
            return !this.readonly && this.acl.can('scalecommerce_vo.creator');
        },
        canUpdate() {
            return this.acl.can('scalecommerce_vo.editor');
        },
        canDelete() {
            return this.acl.can('scalecommerce_vo.deleter');
        },

        selectedVideo() {
            if (!this.selectedUuid) {
                return null;
            }
            // The selected video may be on a page that is not loaded yet; see _ensureSelectedVideo().
            return (
                this.videos.find((video) => video.uuid === this.selectedUuid) ??
                (this.selectedVideoRecord?.uuid === this.selectedUuid
                    ? this.selectedVideoRecord
                    : null)
            );
        },

        confirmDeleteVideoTitle() {
            return this.confirmDeleteVideo
                ? this.confirmDeleteVideo.title || this.confirmDeleteVideo.uuid
                : '';
        },

        // The API refuses video platform page links (YouTube) for URL import; say so before sending.
        ingestUrlIsPlatform() {
            return isVideoPlatformUrl(this.ingestUrl);
        },

        canIngest() {
            return (
                this.ingestUrl.startsWith('https://') &&
                !this.ingestUrlIsPlatform &&
                !!this.libraryId &&
                !this.isUploading &&
                !this.isIngesting
            );
        },
    },

    created() {
        this.loadVideos();
    },

    beforeUnmount() {
        this._unmounted = true;
        // A running upload must not create a video in the library after the editor has left.
        this._uploadAbort?.abort();
    },

    methods: {
        dimensions(video) {
            const parsed = parseResolution(video.resolution);
            return parsed ? `${parsed.width}×${parsed.height}` : null;
        },

        duration(video) {
            if (video.duration === null || video.duration === undefined) {
                return null;
            }
            return formatDuration(video.duration);
        },

        orientationLabel(video) {
            const key = orientationKey(video.resolution);
            if (!key) {
                return null;
            }
            const labels = {
                portrait: 'scalecommerce-vo.gallery.orientationPortrait',
                landscape: 'scalecommerce-vo.gallery.orientationLandscape',
                square: 'scalecommerce-vo.gallery.orientationSquare',
            };
            return this.$tc(labels[key]);
        },

        metaLine(video) {
            return [
                this.dimensions(video),
                this.duration(video),
                this.orientationLabel(video),
            ]
                .filter((part) => part !== null)
                .join(' · ');
        },

        onFilterChange(filter) {
            this.filter = filter;
            this.videos = [];
            this.loadVideos();
        },

        // Loads the first page of the library; more pages via loadMoreVideos().
        async loadVideos() {
            this.nextCursor = null;
            if (!this.libraryId) {
                this.videos = [];
                this._ensureSelectedVideo();
                return;
            }
            await this._loadPage(null);
        },

        // Loads the selected video on its own when it is not on a loaded page, so the selection
        // line below the grid still shows it.
        async _ensureSelectedVideo() {
            const uuid = this.selectedUuid;
            if (
                this.mode !== 'select' ||
                !uuid ||
                this.videos.some((video) => video.uuid === uuid) ||
                this.selectedVideoRecord?.uuid === uuid
            ) {
                return;
            }
            try {
                const response =
                    await this.scalecommerceVoApiService.getVideo(uuid);
                if (this.selectedUuid === uuid) {
                    this.selectedVideoRecord = response.data ?? response;
                }
            } catch (error) {
                // Only the selection line is affected; the selection itself stays. A video that
                // was deleted is flagged so the editor can replace it.
                if (this.selectedUuid === uuid && isNotFound(error)) {
                    this.selectedMissing = true;
                }
            }
        },

        async loadMoreVideos() {
            if (!this.nextCursor || this.isLoadingMore) {
                return;
            }
            await this._loadPage(this.nextCursor);
        },

        async _loadPage(cursor) {
            // Only the latest request may apply its result: with quick library switches an older,
            // slower response must not overwrite the list of the library selected now.
            const libraryId = this.libraryId;
            const request = (this._loadRequest = (this._loadRequest ?? 0) + 1);
            if (cursor) {
                this.isLoadingMore = true;
            } else {
                this.isLoading = true;
            }
            try {
                const response = await this.scalecommerceVoApiService.getVideos(
                    libraryId,
                    {
                        limit: PAGE_SIZE,
                        cursor,
                        tags: this.filter.tags,
                        metadata: this.filter.metadata,
                    }
                );
                if (
                    request !== this._loadRequest ||
                    libraryId !== this.libraryId
                ) {
                    return;
                }
                const items = response.data ?? [];
                if (cursor) {
                    // Skip videos already listed (e.g. moved between pages while paging).
                    const known = new Set(
                        this.videos.map((video) => video.uuid)
                    );
                    this.videos = [
                        ...this.videos,
                        ...items.filter((video) => !known.has(video.uuid)),
                    ];
                } else {
                    this.videos = items;
                }
                const next = response.meta?.has_more
                    ? response.meta.next_cursor
                    : null;
                // A cursor that doesn't move would offer the same page forever.
                this.nextCursor = next && next !== cursor ? next : null;
                this._ensureSelectedVideo();
            } catch (error) {
                if (request !== this._loadRequest) {
                    return;
                }
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                if (request === this._loadRequest) {
                    this.isLoading = false;
                    this.isLoadingMore = false;
                }
            }
        },

        // Videos that are not ready (e.g. a failed import) have no usable thumbnail; their URL can
        // redirect to something the browser blocks. Show the placeholder icon instead.
        posterFor(video) {
            if (video.status !== 'ready' || this.brokenPosters[video.uuid]) {
                return null;
            }
            const url = video.poster_url || video.thumbnail_url || null;
            const bust = this.posterBust[video.uuid];
            if (!url || !bust) {
                return url;
            }
            return url + (url.indexOf('?') === -1 ? '?' : '&') + `_=${bust}`;
        },

        onPosterError(video) {
            this.brokenPosters = { ...this.brokenPosters, [video.uuid]: true };
        },

        statusLabel(status) {
            const known = [
                'ready',
                'processing',
                'pending',
                'queued',
                'uploading',
                'failed',
            ];
            return known.includes(status)
                ? this.$tc(`scalecommerce-vo.gallery.status.${status}`)
                : status;
        },

        statusVariant(status) {
            if (status === 'ready') return 'success';
            if (status === 'failed') return 'danger';
            return 'warning';
        },

        onSelect(video) {
            if (this.mode === 'manage') {
                if (video.status === 'ready') {
                    this.detailUuid = video.uuid;
                }
                return;
            }
            if (
                this.mode !== 'select' ||
                this.readonly ||
                video.status !== 'ready'
            ) {
                return;
            }
            this.$emit('select', video.uuid);
        },

        // `posterJob`: a change of the preview image that was still running when the dialog closed.
        async onDetailClose(posterJob = null) {
            const uuid = this.detailUuid;
            this.detailUuid = null;
            if (uuid && posterJob) {
                await posterJob.job;
                await this._followPoster(uuid, posterJob.upload);
            }
        },

        // Waits until the new preview image is processed (up to about a minute), then refreshes the tile.
        async _followPoster(uuid, upload) {
            // The status of an earlier own image is still reported at first.
            let sawProcessing = false;
            for (let attempt = 0; attempt < 20; attempt += 1) {
                await new Promise((resolve) => {
                    window.setTimeout(resolve, 3000);
                });
                if (this._unmounted) {
                    return;
                }
                try {
                    const response =
                        await this.scalecommerceVoApiService.getVideo(uuid);
                    const status = (response.data ?? response).poster
                        ?.custom_status;
                    if (upload && status === 'processing') {
                        sawProcessing = true;
                        continue;
                    }
                    if (upload && !sawProcessing && attempt < 2) {
                        continue;
                    }
                    if (upload && status === 'failed') {
                        this.createNotificationError({
                            message: this.$tc(
                                'scalecommerce-vo.detail.posterFailed'
                            ),
                        });
                    }
                    break;
                } catch {
                    // Try again.
                }
            }
            this._bustPoster(uuid);
            await this._refreshVideo(uuid);
        },

        _bustPoster(uuid) {
            this.posterBust = {
                ...this.posterBust,
                [uuid]: (this.posterBust[uuid] || 0) + 1,
            };
        },

        // The detail dialog changed the poster: refresh that entry only, so the pages loaded with
        // "load more" stay (a full reload would drop the editor back to the first page).
        async onDetailUpdated() {
            const uuid = this.detailUuid;
            if (!uuid) {
                return;
            }
            this._bustPoster(uuid);
            // A tag created in the dialog is offered by the filter right away.
            this.$refs?.filter?.loadTags();
            await this._refreshVideo(uuid);
        },

        // Shows a new or changed video without reloading: the pages loaded with "load more" stay. A new
        // one goes to the front, unless a filter is set (the server decides what matches) or the library
        // was switched.
        _upsertVideo(video, libraryId) {
            if (
                !video?.uuid ||
                libraryId !== this.libraryId ||
                this._deletedUuids?.has(video.uuid)
            ) {
                return;
            }
            if (this.videos.some((entry) => entry.uuid === video.uuid)) {
                this.videos = this.videos.map((entry) =>
                    entry.uuid === video.uuid ? video : entry
                );
            } else if (
                !this.filter.tags.length &&
                !Object.keys(this.filter.metadata).length
            ) {
                this.videos = [video, ...this.videos];
            }
        },

        async _refreshVideo(uuid) {
            try {
                const response =
                    await this.scalecommerceVoApiService.getVideo(uuid);
                const fresh = response.data ?? response;
                if (
                    this._unmounted ||
                    !this.videos.some((v) => v.uuid === uuid)
                ) {
                    return;
                }
                this.videos = this.videos.map((v) =>
                    v.uuid === uuid ? fresh : v
                );
                this.brokenPosters = { ...this.brokenPosters };
                delete this.brokenPosters[uuid];
            } catch {
                // The list keeps its current entry; the next reload picks the change up.
            }
        },

        // The file chosen or dropped in the core file input; only videos are accepted.
        onFileSelected(file) {
            if (file && file.type && !file.type.startsWith('video/')) {
                this.createNotificationError({
                    message: this.$tc('scalecommerce-vo.gallery.notAVideo', 0, {
                        name: file.name,
                    }),
                });
                this.uploadFile = null;
                this.fileInputKey += 1;
                return;
            }
            this.uploadFile = file ?? null;
        },

        async onUpload() {
            const file = this.uploadFile;
            if (!file || !this.libraryId) {
                return;
            }
            const context = this._selectionContext();
            this.isUploading = true;
            this.uploadProgress = null;
            this._uploadAbort = new AbortController();
            let uuid;
            try {
                uuid = await this._uploadPresigned(
                    this.libraryId,
                    file,
                    this.uploadTitle
                );
            } catch (error) {
                if (this._uploadAbort?.signal.aborted) {
                    this.createNotificationInfo({
                        message: this.$tc(
                            'scalecommerce-vo.gallery.uploadCancelled'
                        ),
                    });
                } else {
                    this.createNotificationError({
                        message: this._errorText(error),
                    });
                }
                return;
            } finally {
                // The file is transferred (or the upload failed): release the upload form right
                // away; processing is tracked in the background and shown on the tile.
                this.isUploading = false;
                this.uploadProgress = null;
                this._uploadAbort = null;
            }
            if (this._unmounted) {
                // The upload finished while the gallery closed: nothing to announce or track here.
                return;
            }
            this.uploadFile = null;
            this.uploadTitle = '';
            this.fileInputKey += 1;
            this.createNotificationSuccess({
                message: this.$tc('scalecommerce-vo.gallery.uploadStarted'),
            });
            this._watchProcessing(uuid, context);
        },

        onCancelUpload() {
            if (this._uploadAbort) {
                this._uploadAbort.abort();
            }
        },

        // What the editor had selected when an upload or import started.
        _selectionContext() {
            return {
                selectedUuid: this.selectedUuid,
                libraryId: this.libraryId,
            };
        },

        // Adds the tile right away (it shows "processing") and selects the video once
        // it is ready - unless the editor picked another video or library in the meantime, which
        // must not be overwritten minutes later. Does not block the upload form.
        async _watchProcessing(uuid, context) {
            const libraryId = context?.libraryId ?? this.libraryId;
            if (uuid) {
                try {
                    const response =
                        await this.scalecommerceVoApiService.getVideo(uuid);
                    this._upsertVideo(response.data ?? response, libraryId);
                } catch {
                    // The polling below adds the tile.
                }
            }
            this.$emit('library-changed');
            if (!(await this._pollUntilReady(uuid, libraryId))) {
                return;
            }
            this.$emit('library-changed');
            if (
                context &&
                (this.selectedUuid !== context.selectedUuid ||
                    this.libraryId !== context.libraryId)
            ) {
                return;
            }
            this.$emit('upload-complete', uuid);
        },

        async onIngest() {
            if (!this.canIngest) {
                return;
            }
            const context = this._selectionContext();
            this.isIngesting = true;
            try {
                const payload = {
                    library_id: this.libraryId,
                    source_url: this.ingestUrl,
                };
                if (this.ingestTitle) {
                    payload.title = this.ingestTitle;
                }
                const response =
                    await this.scalecommerceVoApiService.ingestVideoUrl(
                        payload
                    );
                const video = response.data ?? response;
                this.createNotificationSuccess({
                    message: this.$tc('scalecommerce-vo.gallery.ingestStarted'),
                });
                this.ingestUrl = '';
                this.ingestTitle = '';
                this._watchProcessing(video.uuid, context);
            } catch (error) {
                const code = error?.response?.data?.errors?.[0]?.code;
                // A platform page link is a pointer to the right input, not a failed import: same
                // neutral wording as the banner under the URL field, not an error notification.
                if (code === 'SCALECOMMERCE_VO__SOURCE_URL_VIDEO_PLATFORM') {
                    this.createNotificationInfo({
                        message: this.$tc(
                            'scalecommerce-vo.gallery.ingestPlatform'
                        ),
                    });
                } else {
                    this.createNotificationError({
                        message: this._errorText(error),
                    });
                }
            } finally {
                this.isIngesting = false;
            }
        },

        // initiate (proxy) -> PUT parts straight to storage -> complete (proxy). Returns the video uuid.
        async _uploadPresigned(libraryId, file, title) {
            const initiateResponse =
                await this.scalecommerceVoApiService.initiateUpload({
                    libraryId,
                    filename: file.name,
                    contentType: file.type || 'application/octet-stream',
                    fileSize: file.size,
                });
            const init = initiateResponse.data ?? initiateResponse;
            this.uploadProgress = { done: 0, total: init.parts.length };
            const parts = await this.scalecommerceVoApiService.uploadParts(
                file,
                init.parts,
                init.partSize,
                {
                    signal: this._uploadAbort?.signal,
                    onProgress: (done, total) => {
                        this.uploadProgress = { done, total };
                    },
                }
            );
            // Cancelled while the last part was in flight: the video must not be created.
            this._uploadAbort?.signal.throwIfAborted();
            const payload = {
                libraryId,
                uuid: init.uuid,
                key: init.key,
                uploadId: init.uploadId,
                parts,
            };
            if (title) {
                payload.title = title;
            }
            const completeResponse =
                await this.scalecommerceVoApiService.completeUpload(payload);
            const completed = completeResponse.data ?? completeResponse;
            return completed.uuid ?? init.uuid;
        },

        // Rejects with an error marked `handled: true` once the failure/timeout notification has
        // already been shown, so callers only need a bare try/catch (no duplicate notification).
        /**
         * Polls until the video is ready (resolves true) or failed, unmounted or timed out
         * (false). Every 5 s during the first minute, then every 15 s, for about 30 minutes in
         * total: large or 4K files can take long, so a timeout is a notice, not an error.
         */
        async _pollUntilReady(uuid, libraryId = this.libraryId) {
            if (!uuid) {
                await this.loadVideos();
                return false;
            }
            for (let attempt = 0; attempt < 128; attempt += 1) {
                await new Promise((resolve) => {
                    window.setTimeout(resolve, attempt < 12 ? 5000 : 15000);
                });
                if (this._unmounted || this._deletedUuids?.has(uuid)) {
                    return false;
                }
                try {
                    const response =
                        await this.scalecommerceVoApiService.getVideo(uuid);
                    const video = response.data ?? response;
                    if (this._unmounted || this._deletedUuids?.has(uuid)) {
                        return false;
                    }
                    this._upsertVideo(video, libraryId);
                    if (video.status === 'ready') {
                        return true;
                    }
                    if (video.status === 'failed') {
                        let message = this.$tc(
                            'scalecommerce-vo.gallery.processingFailed'
                        );
                        // Upstream text, shown as plain text in the (HTML) notification.
                        const reason =
                            typeof video.error === 'string'
                                ? video.error
                                      .replace(/<[^>]*>/g, '')
                                      .trim()
                                      .slice(0, 200)
                                : '';
                        if (reason) {
                            message = `${message} (${reason})`;
                        }
                        this.createNotificationError({ message });
                        return false;
                    }
                } catch (error) {
                    console.warn(
                        '[VideoOptimizer] polling uploaded video status failed, retrying',
                        error
                    );
                }
            }
            this.createNotificationInfo({
                message: this.$tc('scalecommerce-vo.gallery.processingTimeout'),
            });
            return false;
        },

        // Opens the detail overlay, where the preview image is chosen (the same as a click on the tile).
        onChangePoster(video) {
            if (
                this.mode !== 'manage' ||
                !this.canUpdate ||
                video.status !== 'ready'
            ) {
                return;
            }
            this.detailUuid = video.uuid;
        },

        onRename(video) {
            this.renameVideo = video;
            this.renameTitle = video.title || '';
            // The modal renders a moment later; the field gets the focus once it exists.
            window.setTimeout(() => {
                this.$refs?.renameField?.$el?.querySelector('input')?.focus();
            }, 100);
        },

        onRenameCancel() {
            this.renameVideo = null;
            this.renameTitle = '';
        },

        async onConfirmRename() {
            const video = this.renameVideo;
            const title = this.renameTitle.trim();
            if (!video || !title) {
                return;
            }
            this.onRenameCancel();
            try {
                await this.scalecommerceVoApiService.updateVideo(video.uuid, {
                    title,
                });
                this.videos = this.videos.map((entry) =>
                    entry.uuid === video.uuid ? { ...entry, title } : entry
                );
                this.$emit('renamed', video.uuid);
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            }
        },

        onDeleteClick(video) {
            this.confirmDeleteVideo = video;
        },

        async onConfirmDelete() {
            const video = this.confirmDeleteVideo;
            this.confirmDeleteVideo = null;
            if (!video) {
                return;
            }
            this.deletingUuid = video.uuid;
            try {
                await this.scalecommerceVoApiService.deleteVideo(video.uuid);
                // A running status poll must not bring the tile back.
                (this._deletedUuids ??= new Set()).add(video.uuid);
                this.videos = this.videos.filter(
                    (entry) => entry.uuid !== video.uuid
                );
                if (this.selectedVideoRecord?.uuid === video.uuid) {
                    this.selectedVideoRecord = null;
                }
                this.$emit('deleted', video.uuid);
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                this.deletingUuid = null;
            }
        },

        _errorText(error) {
            // Errors of the direct part upload carry a code: the text is translated here, with the status.
            if (error?.code === 'SCALECOMMERCE_VO__PART_UPLOAD_FAILED') {
                return this.$tc(
                    'scalecommerce-vo.gallery.partUploadFailed',
                    0,
                    {
                        status: error.status,
                    }
                );
            }
            if (error?.code === 'SCALECOMMERCE_VO__MISSING_ETAG') {
                return this.$tc('scalecommerce-vo.gallery.missingEtag');
            }
            // A failure without any response and without one of our codes is the browser's network error
            // ("Failed to fetch", "Network Error"): never show its untranslated text.
            if (!error?.response) {
                return this.$tc('scalecommerce-vo.gallery.networkError');
            }
            return (
                error.response.data?.errors?.[0]?.detail ??
                this.$tc('scalecommerce-vo.gallery.genericError')
            );
        },
    },
});
