import template from './scalecommerce-vo-video-detail.html.twig';
import './scalecommerce-vo-video-detail.scss';
import {
    parseResolution,
    formatDuration,
    orientationKey,
} from '../../helper/video-meta';

import {
    POSTER_CONTENT_TYPES,
    resolvePosterContentType,
} from '../../helper/poster-type';

// Retries of the playback lookup right after a video became ready.
const PLAYBACK_RETRIES = 3;
const PLAYBACK_RETRY_DELAY = 5000;

// How long a capture waits for the player to reach its top quality before it takes the frame as is.
const CAPTURE_QUALITY_TIMEOUT = 8000;
// Upper bound for the wait until the browser has painted the frame after a quality switch.
const CAPTURE_PAINT_TIMEOUT = 500;
const CAPTURE_JPEG_QUALITY = 0.92;
// hls.js `Hls.Events.FRAG_BUFFERED`.
const HLS_FRAG_BUFFERED = 'hlsFragBuffered';
// Slack for fragment boundaries, which hls.js reports as floats.
const FRAGMENT_EDGE = 0.05;

const { Component, Mixin } = Shopware;

Component.register('scalecommerce-vo-video-detail', {
    template,

    inject: ['scalecommerceVoApiService', 'acl'],

    mixins: [Mixin.getByName('notification')],

    props: {
        uuid: { type: String, required: true },
    },

    emits: ['close', 'updated'],

    data() {
        return {
            video: null,
            thumbnails: [],
            frameSrcById: {},
            // Frames whose image could not be loaded; without it a failed frame would look like a slow one.
            frameFailedById: {},
            busy: false,
            fileInputKey: 0,
            statusText: '',
            mediaModalOpen: false,
            confirmDiscard: false,
            isClosing: false,
            cacheBust: 1,
            playback: null,
            playerError: false,
            // The frame the visitor picked in this dialog; the API does not report which frame is active.
            activeFrame: null,
            // The player holds a decodable frame (readyState >= 2); kept in data because readyState is not reactive.
            frameReady: false,
            capturing: false,
        };
    },

    computed: {
        // Changing the poster needs the VideoOptimizer "editor" permission.
        canUpdate() {
            return this.acl.can('scalecommerce_vo.editor');
        },
        posterSrc() {
            const url = this.video?.poster_url;
            if (!url) {
                return null;
            }
            return (
                url +
                (url.indexOf('?') === -1 ? '?' : '&') +
                `_=${this.cacheBust}`
            );
        },
        canCaptureFrame() {
            return this.canUpdate && this.canPlay && !this.playerError;
        },
        canCaptureNow() {
            return this.frameReady && !this.busy && !this.capturing;
        },
        canPlay() {
            return !!(
                this.playback &&
                (this.playback.hls || this.playback.mp4)
            );
        },
        hasCustomPoster() {
            return this.video?.poster?.source === 'custom';
        },
        metaLine() {
            if (!this.video) {
                return null;
            }
            const parts = [];
            const res = parseResolution(this.video.resolution);
            if (res) {
                parts.push(`${res.width}×${res.height}`);
            }
            if (
                this.video.duration !== null &&
                this.video.duration !== undefined
            ) {
                parts.push(formatDuration(this.video.duration));
            }
            const key = orientationKey(this.video.resolution);
            if (key) {
                parts.push(
                    this.$tc(`scalecommerce-vo.detail.orientation_${key}`)
                );
            }
            if (this.video.status) {
                parts.push(this.statusLabel(this.video.status));
            }
            return parts.join(' · ');
        },
    },

    created() {
        this._load();
    },

    beforeUnmount() {
        this._unmounted = true;
        // Ends a capture that still waits for the top rendition: its listeners and timers go with it.
        this._abortCapture?.();
        this._destroyPlayer();
        Object.values(this.frameSrcById).forEach((src) =>
            URL.revokeObjectURL(src)
        );
    },

    methods: {
        async _load() {
            try {
                const videoResponse =
                    await this.scalecommerceVoApiService.getVideo(this.uuid);
                this.video = videoResponse.data ?? videoResponse;
                this._loadPlayback();
                const thumbsResponse =
                    await this.scalecommerceVoApiService.getThumbnails(
                        this.uuid
                    );
                const thumbs =
                    (thumbsResponse.data ?? thumbsResponse).thumbnails ?? [];
                this.thumbnails = thumbs;
                thumbs.forEach((thumb) => this._loadFrame(thumb.index));
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            }
        },

        // The sources are on the CDN a moment after the video turns "ready": a video opened right
        // then has none yet, so the lookup is repeated (fresh, past the server-side cache) before
        // the player is declared unavailable.
        async _loadPlayback(attempt = 0) {
            if (this.video?.status !== 'ready') {
                return;
            }
            try {
                const response =
                    await this.scalecommerceVoApiService.getPlayback(
                        this.uuid,
                        { fresh: attempt > 0 }
                    );
                if (this._unmounted) {
                    return;
                }
                const playback = response.data ?? response;
                if (!playback.hls && !playback.mp4) {
                    throw new Error('no sources yet');
                }
                this.playback = playback;
                await this.$nextTick();
                await this._attachPlayer();
            } catch {
                if (this._unmounted) {
                    return;
                }
                if (attempt < PLAYBACK_RETRIES) {
                    window.setTimeout(
                        () => this._loadPlayback(attempt + 1),
                        PLAYBACK_RETRY_DELAY
                    );
                    return;
                }
                // Playback is a convenience on top of the poster: keep showing the poster and say
                // why there is no player.
                this.playerError = true;
            }
        },

        // Same source order as the storefront player: hls.js (MSE), native HLS (Safari), then MP4.
        // hls.js is imported on demand so it only loads when a video is actually opened.
        async _attachPlayer() {
            const el = this.$refs.player;
            if (!el || !this.playback) {
                return;
            }
            const { hls, mp4 } = this.playback;
            const fail = () => {
                this._destroyPlayer();
                this.playerError = true;
            };
            const useMp4 = () => {
                if (!mp4) {
                    fail();
                    return;
                }
                el.addEventListener('error', fail, { once: true });
                el.src = mp4;
            };
            if (hls) {
                const { default: Hls } =
                    await import('hls.js/dist/hls.light.mjs');
                if (this._unmounted) {
                    return;
                }
                if (Hls.isSupported()) {
                    this._hls = new Hls();
                    this._hls.on(Hls.Events.ERROR, (event, data) => {
                        if (data.fatal) {
                            this._destroyPlayer();
                            useMp4();
                        }
                    });
                    this._hls.loadSource(hls);
                    this._hls.attachMedia(el);
                    return;
                }
                if (el.canPlayType('application/vnd.apple.mpegurl')) {
                    el.addEventListener('error', useMp4, { once: true });
                    el.src = hls;
                    return;
                }
            }
            useMp4();
        },

        // Mirrors the player's state for the capture button; wired to the video's media events in the template.
        onPlayerFrameState() {
            const el = this.$refs.player;
            this.frameReady = !!el && el.readyState >= 2 && el.videoWidth > 0;
        },

        // The top rendition of the hls.js player (widest, then highest bitrate), or null without hls.js.
        _topLevel() {
            const levels = this._hls?.levels;
            if (!levels?.length) {
                return null;
            }
            let top = 0;
            levels.forEach((level, index) => {
                const best = levels[top];
                if (
                    (level.width ?? 0) > (best.width ?? 0) ||
                    ((level.width ?? 0) === (best.width ?? 0) &&
                        (level.bitrate ?? 0) > (best.bitrate ?? 0))
                ) {
                    top = index;
                }
            });
            return { index: top, width: levels[top].width ?? 0 };
        },

        // hls.js starts at a low rendition and only climbs while playing, so a frame taken right away would be
        // blurry. Switches to the top rendition and waits until the video shows it. Resolves true when it did
        // (or when there is nothing to wait for), false when the timeout hit first.
        _ensureTopQuality(el) {
            const top = this._topLevel();
            if (!top || !top.width || el.videoWidth >= top.width) {
                return Promise.resolve(true);
            }
            // An immediate switch: the buffered low-quality data is dropped and refetched at this position.
            // It pins the level; onCaptureFrame hands the choice back to hls.js afterwards.
            this._hls.currentLevel = top.index;
            this._capturePinnedLevel = true;
            // A paused player does not refetch by itself; a seek to the same position makes it load the new
            // rendition there.
            const position = el.currentTime;
            el.currentTime = position;
            const hls = this._hls;
            return new Promise((resolve) => {
                const events = ['resize', 'seeked', 'loadeddata', 'canplay'];
                let timer = null;
                let poll = null;
                // That seek can be served from the old buffer before the switch has emptied it, and a paused
                // video keeps the frame it decoded when the buffer under it is replaced. Once the top rendition
                // is buffered at the position, a second seek makes the video decode the frame from it.
                const onFragBuffered = (event, data) => {
                    const frag = data?.frag;
                    if (
                        !frag ||
                        (frag.type && frag.type !== 'main') ||
                        frag.level !== top.index ||
                        position < frag.start - FRAGMENT_EDGE ||
                        position >= frag.start + frag.duration + FRAGMENT_EDGE
                    ) {
                        return;
                    }
                    el.currentTime = position;
                };
                hls.on?.(HLS_FRAG_BUFFERED, onFragBuffered);
                const done = (reached) => {
                    events.forEach((name) =>
                        el.removeEventListener(name, check)
                    );
                    hls.off?.(HLS_FRAG_BUFFERED, onFragBuffered);
                    window.clearTimeout(timer);
                    window.clearInterval(poll);
                    this._abortCapture = null;
                    resolve(reached);
                };
                this._abortCapture = () => done(false);
                const check = () => {
                    if (el.videoWidth >= top.width && el.readyState >= 2) {
                        done(true);
                    }
                };
                events.forEach((name) => el.addEventListener(name, check));
                // The events can fire before readyState settles; the interval catches that case.
                poll = window.setInterval(check, 200);
                timer = window.setTimeout(
                    () => done(false),
                    CAPTURE_QUALITY_TIMEOUT
                );
            });
        },

        // After a quality switch the new frame is presented a moment later; draw only once it was.
        _waitForPaint(el) {
            if (typeof el.requestVideoFrameCallback !== 'function') {
                return Promise.resolve();
            }
            return new Promise((resolve) => {
                const timer = window.setTimeout(resolve, CAPTURE_PAINT_TIMEOUT);
                el.requestVideoFrameCallback(() => {
                    window.clearTimeout(timer);
                    resolve();
                });
            });
        },

        // The frame at the video's intrinsic size. Reading the pixels works for a MediaSource blob (hls.js).
        // Native HLS (Safari) and the MP4 fallback play the CDN's URL without `crossorigin`: the canvas is
        // tainted then and `toBlob` throws a SecurityError, which onCaptureFrame reports as such.
        _captureFrame(el) {
            const canvas = document.createElement('canvas');
            canvas.width = el.videoWidth;
            canvas.height = el.videoHeight;
            canvas
                .getContext('2d')
                .drawImage(el, 0, 0, canvas.width, canvas.height);
            return new Promise((resolve) =>
                canvas.toBlob(resolve, 'image/jpeg', CAPTURE_JPEG_QUALITY)
            );
        },

        // Takes the frame the player shows and uploads it like a poster of the visitor's own.
        async onCaptureFrame() {
            const el = this.$refs.player;
            if (!el || !this.canUpdate || this.busy || this.capturing) {
                return;
            }
            if (el.readyState < 2 || !el.videoWidth) {
                return;
            }
            this.capturing = true;
            // The other poster actions wait while the frame is taken, so two poster changes never overlap.
            this.busy = true;
            let blob;
            let lowQuality = null;
            try {
                el.pause();
                const reached = await this._ensureTopQuality(el);
                if (this._unmounted) {
                    return;
                }
                await this._waitForPaint(el);
                if (this._unmounted) {
                    return;
                }
                // The switch empties the buffer; when the new rendition did not arrive there is no frame to
                // draw, and the canvas would come out black.
                if (el.readyState < 2 || !el.videoWidth) {
                    throw new Error(
                        'no decodable frame after the quality switch'
                    );
                }
                if (!reached) {
                    lowQuality = {
                        width: el.videoWidth,
                        height: el.videoHeight,
                    };
                }
                blob = await this._captureFrame(el);
                if (!blob) {
                    throw new Error('empty capture');
                }
            } catch (error) {
                console.warn('[VideoOptimizer] frame capture failed', error);
                this.createNotificationError({
                    message: this.$tc(
                        error?.name === 'SecurityError'
                            ? 'scalecommerce-vo.detail.captureBlocked'
                            : 'scalecommerce-vo.detail.captureFailed'
                    ),
                });
                return;
            } finally {
                this.capturing = false;
                this.busy = false;
                this._releaseCaptureLevel();
            }
            if (this._unmounted) {
                return;
            }
            if (lowQuality) {
                this.createNotificationInfo({
                    message: this.$t(
                        'scalecommerce-vo.detail.captureLowQuality',
                        lowQuality
                    ),
                });
            }
            await this._uploadPoster(blob);
        },

        // Gives the quality choice back to hls.js after a capture pinned the top rendition, without
        // dropping the buffer again (`loadLevel` only affects the next fragments).
        _releaseCaptureLevel() {
            if (this._capturePinnedLevel && this._hls) {
                this._hls.loadLevel = -1;
            }
            this._capturePinnedLevel = false;
        },

        frameLabel(index) {
            const name = `${this.$tc('scalecommerce-vo.detail.frame')} ${index + 1}`;
            if (this.frameFailedById[index]) {
                return `${name} – ${this.$tc('scalecommerce-vo.detail.frameFailed')}`;
            }
            if (this.isFrameLoading(index)) {
                return `${name} – ${this.$tc('scalecommerce-vo.detail.frameLoading')}`;
            }
            return name;
        },

        _destroyPlayer() {
            if (this._hls) {
                this._hls.destroy();
                this._hls = null;
            }
            this.frameReady = false;
        },

        async _loadFrame(index) {
            try {
                const blob =
                    await this.scalecommerceVoApiService.getThumbnailImage(
                        this.uuid,
                        index
                    );
                const url = URL.createObjectURL(blob);
                if (this._unmounted) {
                    URL.revokeObjectURL(url);
                    return;
                }
                this.frameSrcById = { ...this.frameSrcById, [index]: url };
            } catch (error) {
                // A single frame failing is non-fatal; the button shows that it failed.
                if (!this._unmounted) {
                    this.frameFailedById = {
                        ...this.frameFailedById,
                        [index]: true,
                    };
                }
                console.warn(
                    '[VideoOptimizer] failed to load thumbnail frame',
                    index,
                    error
                );
            }
        },

        // Rejects once the attempt cap is reached so callers don't proceed with stale poster data;
        // the caller's existing catch block shows the error via _errorText (which reads error.message).
        _pollPoster(predicate, attempt = 0) {
            if (this._unmounted) {
                return Promise.resolve();
            }
            if (attempt > 40) {
                return Promise.reject(
                    new Error(this.$tc('scalecommerce-vo.detail.posterTimeout'))
                );
            }
            return new Promise((resolve) => {
                window.setTimeout(async () => {
                    if (this._unmounted) {
                        resolve();
                        return;
                    }
                    try {
                        const response =
                            await this.scalecommerceVoApiService.getVideo(
                                this.uuid
                            );
                        const video = response.data ?? response;
                        if (this._unmounted) {
                            resolve();
                            return;
                        }
                        if (predicate(video, attempt)) {
                            this.video = video;
                            this.cacheBust += 1;
                            resolve();
                            return;
                        }
                    } catch (error) {
                        console.warn(
                            '[VideoOptimizer] poster poll failed, retrying',
                            error
                        );
                    }
                    resolve(this._pollPoster(predicate, attempt + 1));
                }, 2000);
            });
        },

        statusLabel(status) {
            const key = `scalecommerce-vo.gallery.status.${status}`;
            const label = this.$tc(key);
            return label === key ? status : label;
        },

        // The API reports no frame index: the picked one is remembered, otherwise it is read from the
        // thumbnail URL (`thumb_NN.jpg`, zero-based), so reopening the dialog marks the frame as well.
        activeFrameIndex() {
            if (this.video?.poster?.source !== 'thumbnail') {
                return null;
            }
            if (this.activeFrame !== null) {
                return this.activeFrame;
            }
            const match = /thumb_0*(\d+)\.jpe?g/i.exec(
                this.video.thumbnail_url || ''
            );
            return match ? Number(match[1]) : null;
        },

        isFrameLoading(index) {
            return !this.frameSrcById[index] && !this.frameFailedById[index];
        },

        isActiveFrame(index) {
            return this.activeFrameIndex() === index;
        },

        // Remembers a running change of the preview image, so the gallery can follow it when the dialog closes.
        // `upload`: an own image that is still processed after the job itself has ended.
        _trackPoster(job, upload = false) {
            this._posterJob = { job, upload };
            return job.finally(() => {
                if (this._posterJob?.job === job) {
                    this._posterJob = null;
                }
            });
        },

        async onPickFrame(index) {
            if (this.busy) {
                return;
            }
            await this._trackPoster(this._pickFrame(index));
        },

        async _pickFrame(index) {
            this.busy = true;
            this.statusText = this.$tc('scalecommerce-vo.detail.applying');
            try {
                await this.scalecommerceVoApiService.selectThumbnail(
                    this.uuid,
                    index
                );
                await this._pollPoster(
                    (video) => video.poster?.source === 'thumbnail'
                );
                this.activeFrame = index;
                this.createNotificationSuccess({
                    message: this.$tc('scalecommerce-vo.detail.posterUpdated'),
                });
                this.$emit('updated');
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                this.busy = false;
                this.statusText = '';
            }
        },

        // The image chosen or dropped in the core file input.
        onFileSelected(file) {
            // Reset the input so that choosing the same file again fires again.
            this.fileInputKey += 1;
            if (file) {
                this._uploadPoster(file);
            }
        },

        async _uploadPoster(blob) {
            await this._trackPoster(this._sendPoster(blob), true);
        },

        async _sendPoster(blob) {
            if (!POSTER_CONTENT_TYPES.includes(blob.type)) {
                this.createNotificationError({
                    message: this.$tc(
                        'scalecommerce-vo.detail.posterInvalidType'
                    ),
                });
                return;
            }
            // An earlier custom poster may still report "ready" on the first poll after
            // completing the new upload; wait for "processing" (or a few polls) first.
            const previousStatus = this.video?.poster?.custom_status;
            let sawProcessing = !['ready', 'failed'].includes(previousStatus);
            this.busy = true;
            this.statusText = this.$tc('scalecommerce-vo.detail.uploading');
            try {
                const initResponse =
                    await this.scalecommerceVoApiService.initiatePosterUpload(
                        this.uuid,
                        {
                            contentType: blob.type,
                            fileSize: blob.size,
                        }
                    );
                const init = initResponse.data ?? initResponse;
                await this.scalecommerceVoApiService.uploadPoster(
                    init.uploadUrl,
                    blob
                );
                await this.scalecommerceVoApiService.completePosterUpload(
                    this.uuid,
                    init.key
                );
                this.statusText = this.$tc(
                    'scalecommerce-vo.detail.processing'
                );
                // An uploaded poster becomes the active one by itself once it is processed (API since
                // 2026-11-12), so waiting for "ready" + source "custom" is enough.
                await this._pollPoster((video, attempt) => {
                    const status = video.poster?.custom_status;
                    if (status === 'processing') {
                        sawProcessing = true;
                        return false;
                    }
                    if (status === 'failed') {
                        return sawProcessing || attempt >= 3;
                    }
                    return (
                        status === 'ready' &&
                        (video.poster?.source === 'custom' || attempt >= 5) &&
                        (sawProcessing || attempt >= 3)
                    );
                });
                if (this._unmounted) {
                    return;
                }
                if (this.video.poster?.custom_status === 'failed') {
                    throw new Error(
                        this.$tc('scalecommerce-vo.detail.posterFailed')
                    );
                }
                // Fallback for an API that does not activate the poster by itself.
                if (this.video.poster?.source !== 'custom') {
                    await this.scalecommerceVoApiService.selectPoster(
                        this.uuid,
                        { source: 'custom' }
                    );
                    if (this._unmounted) {
                        return;
                    }
                    await this._pollPoster(
                        (video) => video.poster?.source === 'custom'
                    );
                    if (this._unmounted) {
                        return;
                    }
                }
                this.createNotificationSuccess({
                    message: this.$tc('scalecommerce-vo.detail.posterUpdated'),
                });
                this.$emit('updated');
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                this.busy = false;
                this.statusText = '';
            }
        },

        async onRemoveCustomPoster() {
            await this._trackPoster(this._removeCustomPoster());
        },

        async _removeCustomPoster() {
            this.busy = true;
            this.statusText = this.$tc('scalecommerce-vo.detail.applying');
            try {
                await this.scalecommerceVoApiService.deletePoster(this.uuid);
                await this._pollPoster(
                    (video) => video.poster?.source !== 'custom'
                );
                this.$emit('updated');
            } catch (error) {
                this.createNotificationError({
                    message: this._errorText(error),
                });
            } finally {
                this.busy = false;
                this.statusText = '';
            }
        },

        onMediaModalClose() {
            this.mediaModalOpen = false;
        },

        async onMediaSelected(selection) {
            this.mediaModalOpen = false;
            const item = Array.isArray(selection) ? selection[0] : selection;
            const url = item?.url ?? item?.media?.url;
            if (!url) {
                return;
            }
            let blob;
            try {
                const response = await fetch(url);
                if (!response.ok) {
                    throw new Error(String(response.status));
                }
                blob = await response.blob();
            } catch {
                // HTTP error, or media served from another origin without CORS headers.
                this.createNotificationError({
                    message: this.$tc(
                        'scalecommerce-vo.detail.mediaFetchFailed'
                    ),
                });
                return;
            }
            // The media host's Content-Type can be generic; the media entity knows better.
            const type = resolvePosterContentType(
                blob.type,
                item?.media ?? item
            );
            await this._uploadPoster(
                type === blob.type ? blob : new Blob([blob], { type })
            );
        },

        // Tags and metadata were saved: keep the record current and let the list refresh.
        onTagsSaved(video) {
            this.video = { ...this.video, ...video };
            this.$emit('updated');
        },

        // "Done" keeps what was typed: pending tags and metadata are saved first; on an error the dialog stays.
        async onDone() {
            if (this.isClosing) {
                return;
            }
            this.confirmDiscard = false;
            this.isClosing = true;
            try {
                if ((await this.$refs?.tags?.saveChanges()) !== false) {
                    this.onClose();
                }
            } finally {
                this.isClosing = false;
            }
        },

        // The X, Escape or a click outside: ask before typed tags and metadata are lost.
        onDismiss() {
            if (this.$refs?.tags?.hasUnsavedChanges) {
                this.confirmDiscard = true;
                return;
            }
            this.onClose();
        },

        // Hands a running change of the preview image over to the gallery.
        onClose() {
            this.confirmDiscard = false;
            this.$emit('close', this._posterJob ?? null);
        },

        _errorText(error) {
            return (
                error?.response?.data?.errors?.[0]?.detail ??
                error?.message ??
                this.$tc('scalecommerce-vo.detail.genericError')
            );
        },
    },
});
