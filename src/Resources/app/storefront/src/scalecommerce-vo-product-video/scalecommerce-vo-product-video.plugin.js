import {
    destroyVideoSource,
    isUserPaused,
    USER_PAUSED_ATTRIBUTE,
} from '../helper/attach-video-source';

const SLIDE = '[data-scalecommerce-vo-gallery-video]';
const SURFACE = '[data-scalecommerce-vo-block]';
// The slider of the product page and the one of the zoom modal.
const SLIDER = '[data-gallery-slider], [data-modal-gallery-slider]';
const VIEWPORT_CHANGED = 'Viewport/hasChanged';
// Longer than the debounce of the core's resize handler (200 ms).
const VIEWPORT_SETTLE_MS = 500;
// Per slider: its running plugin instances and the playback to continue ({ time, muted, volume, playing })
// after the slide with the player was replaced.
const watchedSliders = new WeakMap();

// The video is in fullscreen or picture-in-picture: it is watched although its slide may be out of view.
const isDetached = (video) =>
    video.webkitDisplayingFullscreen === true ||
    document.pictureInPictureElement === video ||
    document.fullscreenElement?.contains(video) === true;

const startMissing = (name, elements) =>
    elements.map((element) => {
        const manager = window.PluginManager;
        return manager.getPluginInstanceFromElement(element, name)
            ? null
            : manager.initializePlugin(name, element);
    });

// The slider is rebuilt from its original markup when the window crosses a breakpoint, and the endless
// slider rests on copies of the first and last slide, made then and when the zoom modal opens - long after
// the page's plugins were started. New slides get their plugins here (without them the play button does
// nothing), and playback continues in the new slide.
function watchSlider(slider, instance) {
    if (!slider || typeof window.MutationObserver !== 'function') {
        return;
    }
    if (watchedSliders.has(slider)) {
        watchedSliders.get(slider).instances.add(instance);
        return;
    }
    const watched = { instances: new Set([instance]), resume: null };
    watchedSliders.set(slider, watched);
    keepFullscreen(slider);
    new window.MutationObserver(async () => {
        const gone = [...watched.instances].filter(
            ({ el }) => !slider.contains(el)
        );
        const states = gone.map((old) => old.playbackState()).filter(Boolean);
        gone.forEach((old) => {
            watched.instances.delete(old);
            old.destroy();
        });
        if (states.length) {
            watched.resume = states.find(({ playing }) => playing) ?? states[0];
        }
        const slides = [...slider.querySelectorAll(SLIDE)];
        await Promise.all([
            ...startMissing('ScalecommerceVoProductVideo', slides),
            ...startMissing(
                'ScalecommerceVoBlocks',
                slides.flatMap((slide) => [...slide.querySelectorAll(SURFACE)])
            ),
        ]);
        // Only right after the rebuild: a slide reached later waits for the visitor's click.
        if (states.length && watched.resume?.playing) {
            const button = slider.querySelector(
                `.tns-slide-active ${SLIDE} [data-vo-action]`
            );
            if (button) {
                button.click();
            } else {
                watched.resume.playing = false;
            }
        }
    }).observe(slider, { childList: true, subtree: true });
}

// Rebuilding the slider would end the fullscreen of the video, e.g. when the phone is rotated: the
// change of the viewport is passed on once the visitor leaves the fullscreen, unless the size changed
// back by then and the core reports that itself.
function keepFullscreen(slider) {
    let held = null;
    let timer = 0;
    const isFullscreen = () =>
        (document.fullscreenElement &&
            slider.contains(document.fullscreenElement)) ||
        [...slider.querySelectorAll('video')].some(
            (video) => video.webkitDisplayingFullscreen === true
        );
    document.addEventListener(
        VIEWPORT_CHANGED,
        (event) => {
            window.clearTimeout(timer);
            held = isFullscreen() ? event : null;
            if (held) {
                event.stopImmediatePropagation();
            }
        },
        true
    );
    const release = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(() => {
            if (held && !isFullscreen()) {
                document.dispatchEvent(
                    new CustomEvent(VIEWPORT_CHANGED, { detail: held.detail })
                );
            }
        }, VIEWPORT_SETTLE_MS);
    };
    document.addEventListener('fullscreenchange', release);
    // iPhone: the video has its own fullscreen, and the event does not bubble.
    slider.addEventListener('webkitendfullscreen', release, true);
}

// The product video in the image gallery stops when the visitor moves to another slide: the slide
// is clipped by the gallery, so it counts as hidden once less than half of it is visible. A native
// video is paused, also when it is scrolled out of the window. A hosted player (iframe) is reloaded
// without autoplay, which stops it but loses the position: scrolling the page leaves it alone.
export default class ScalecommerceVoProductVideo
    extends window.PluginBaseClass
{
    init() {
        // A click on the video slide belongs to the player: the gallery would open its zoom modal.
        // The zoom modal listens on every <img> of the gallery, the poster included, so a click on
        // the poster is caught before it gets there and handed to the facade button instead.
        this._onCapture = (event) => {
            if (event.target?.tagName === 'IMG') {
                event.stopPropagation();
                event.target.closest('button')?.click();
            }
        };
        this._onClick = (event) => {
            event.stopPropagation();
            this._resume();
        };
        this.el.addEventListener('click', this._onCapture, true);
        this.el.addEventListener('click', this._onClick);
        // Playing again (the visitor's click) lifts the mark set by _stop(); "play" does not bubble.
        this._onPlay = (event) => {
            this._playing = true;
            event.target.removeAttribute?.(USER_PAUSED_ATTRIBUTE);
        };
        this._onPause = () => {
            this._playing = false;
        };
        this.el.addEventListener('play', this._onPlay, true);
        this.el.addEventListener('pause', this._onPause, true);
        this._slider = this.el.closest(SLIDER);
        watchSlider(this._slider, this);
        // The slide may have left the view meanwhile: checked once the page is laid out again.
        this._onDetachedEnd = () => {
            window.clearTimeout(this._detachedTimer);
            this._detachedTimer = window.setTimeout(() => {
                if (this._inWindow === false) {
                    this._stopVideo();
                }
            }, VIEWPORT_SETTLE_MS);
        };
        document.addEventListener('fullscreenchange', this._onDetachedEnd);
        ['webkitendfullscreen', 'leavepictureinpicture'].forEach((name) =>
            this.el.addEventListener(name, this._onDetachedEnd, true)
        );

        if (typeof window.IntersectionObserver !== 'function') {
            return;
        }
        this.observers = [
            this._observe(null, (visible) => {
                this._inWindow = visible;
                if (!visible) {
                    this._stopVideo();
                }
            }),
            // The gallery around the slide; with a single image there is no slider.
            this._observe(
                this.el.closest(
                    `${SLIDER}, .gallery-slider-single-image, .modal`
                ),
                (visible, left) => {
                    if (!visible) {
                        this._stopFrame(left);
                    }
                }
            ),
        ];
    }

    // Calls onChange(visible, left): at least half of the slide is visible in `root` (null: the window),
    // `left`: it was in view until now.
    _observe(root, onChange) {
        let wasVisible = false;
        const observer = new window.IntersectionObserver(
            (entries) =>
                entries.forEach((entry) => {
                    const visible =
                        entry.isIntersecting && entry.intersectionRatio >= 0.5;
                    onChange(visible, wasVisible && !visible);
                    wasVisible = visible;
                }),
            { root, threshold: [0, 0.5] }
        );
        observer.observe(this.el);
        return observer;
    }

    // What is needed to continue in another slide. Read after the slide left the page: the browser has
    // paused the video by then, but its "pause" event is still to come.
    playbackState() {
        const video = this.el.querySelector('video');
        if (!video) {
            return null;
        }
        return {
            // Not applied yet: the source of the player is still loading.
            time: video.ended ? 0 : (this._seekTo ?? (video.currentTime || 0)),
            muted: video.muted,
            volume: video.volume,
            playing:
                this._playing === true ||
                // Still loading after the visitor's click.
                (this._playing === undefined &&
                    video.autoplay &&
                    !isUserPaused(video)),
        };
    }

    // After the click that built the player: continues where the replaced slide was.
    _resume() {
        const watched = watchedSliders.get(this._slider);
        const state = watched?.resume;
        const video = this.el.querySelector('video');
        if (!state || !video) {
            return;
        }
        watched.resume = null;
        video.muted = state.muted;
        video.volume = state.volume;
        if (state.time > 0) {
            this._seekTo = state.time;
            video.addEventListener(
                'loadedmetadata',
                () => {
                    video.currentTime = state.time;
                    this._seekTo = null;
                },
                { once: true }
            );
        }
    }

    _stopVideo() {
        const video = this.el.querySelector('video');
        if (video && !isDetached(video)) {
            // Also while the source is still loading: it would start in the hidden slide otherwise.
            video.setAttribute(USER_PAUSED_ATTRIBUTE, '');
            video.autoplay = false;
            if (!video.paused) {
                video.pause();
            }
        }
    }

    _stopFrame(left) {
        const frame = this.el.querySelector('iframe');
        if (frame && document.fullscreenElement !== frame) {
            try {
                const url = new URL(
                    frame.getAttribute('src'),
                    window.location.href
                );
                // The hosted player does not tell whether it plays: the visitor may have started it
                // again after an earlier stop, so it is reloaded every time the slide is left.
                if (left || url.searchParams.get('autoplay') === '1') {
                    url.searchParams.set('autoplay', '0');
                    frame.setAttribute('src', url.href);
                }
            } catch {
                // Nothing to restore.
            }
        }
    }

    destroy() {
        window.clearTimeout(this._detachedTimer);
        document.removeEventListener('fullscreenchange', this._onDetachedEnd);
        ['webkitendfullscreen', 'leavepictureinpicture'].forEach((name) =>
            this.el.removeEventListener(name, this._onDetachedEnd, true)
        );
        this.el.removeEventListener('click', this._onCapture, true);
        this.el.removeEventListener('click', this._onClick);
        this.el.removeEventListener('play', this._onPlay, true);
        this.el.removeEventListener('pause', this._onPause, true);
        this.observers?.forEach((observer) => observer.disconnect());
        this.el
            .querySelectorAll('video')
            .forEach((video) => destroyVideoSource(video));
    }
}
