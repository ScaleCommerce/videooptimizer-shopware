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
// The running plugin instances of each watched slider.
const watchedSliders = new WeakMap();
// Playback to continue in a slide that replaced another one: { time, muted, volume, playing }.
const resumeStates = new WeakMap();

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
        watchedSliders.get(slider).add(instance);
        return;
    }
    const instances = new Set([instance]);
    watchedSliders.set(slider, instances);
    keepFullscreen(slider);
    new window.MutationObserver(async () => {
        const gone = [...instances].filter(({ el }) => !slider.contains(el));
        const states = gone.map((old) => old.playbackState()).filter(Boolean);
        gone.forEach((old) => {
            instances.delete(old);
            old.destroy();
        });
        const slides = [...slider.querySelectorAll(SLIDE)];
        const state = states.find(({ playing }) => playing) ?? states[0];
        if (state) {
            slides
                .filter((slide) => !slide.querySelector('video, iframe'))
                .forEach((slide) => resumeStates.set(slide, state));
        }
        await Promise.all([
            ...startMissing('ScalecommerceVoProductVideo', slides),
            ...startMissing(
                'ScalecommerceVoBlocks',
                slides.flatMap((slide) => [...slide.querySelectorAll(SURFACE)])
            ),
        ]);
        if (state?.playing) {
            slider
                .querySelector(`.tns-slide-active ${SLIDE} [data-vo-action]`)
                ?.click();
        }
    }).observe(slider, { childList: true, subtree: true });
}

// Rebuilding the slider would end the fullscreen of the video, e.g. when the phone is rotated: the
// change of the viewport is passed on once the visitor leaves the fullscreen.
function keepFullscreen(slider) {
    let held = false;
    const isFullscreen = () =>
        (document.fullscreenElement &&
            slider.contains(document.fullscreenElement)) ||
        [...slider.querySelectorAll('video')].some(
            (video) => video.webkitDisplayingFullscreen === true
        );
    document.addEventListener(
        VIEWPORT_CHANGED,
        (event) => {
            if (isFullscreen()) {
                held = true;
                event.stopImmediatePropagation();
            }
        },
        true
    );
    const release = () => {
        if (held && !isFullscreen()) {
            held = false;
            document.dispatchEvent(new CustomEvent(VIEWPORT_CHANGED));
        }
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
        const slider = this.el.closest(SLIDER);
        watchSlider(slider, this);

        if (typeof window.IntersectionObserver !== 'function') {
            return;
        }
        this.observers = [
            this._observe(null, () => this._stopVideo()),
            this._observe(slider, (left) => this._stopFrame(left)),
        ];
    }

    // Calls onHidden(left) while less than half of the slide is visible in `root` (null: the window);
    // `left`: it was in view until now.
    _observe(root, onHidden) {
        let wasVisible = false;
        const observer = new window.IntersectionObserver(
            (entries) =>
                entries.forEach((entry) => {
                    const visible =
                        entry.isIntersecting && entry.intersectionRatio >= 0.5;
                    if (!visible) {
                        onHidden(wasVisible);
                    }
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
            return resumeStates.get(this.el) ?? null;
        }
        const time = video.currentTime || 0;
        return {
            time,
            muted: video.muted,
            volume: video.volume,
            playing:
                this._playing === true ||
                // Still loading after the visitor's click.
                (time === 0 && video.autoplay && !isUserPaused(video)),
        };
    }

    // After the click that built the player: continues where the replaced slide was.
    _resume() {
        const state = resumeStates.get(this.el);
        const video = this.el.querySelector('video');
        if (!state || !video) {
            return;
        }
        resumeStates.delete(this.el);
        video.muted = state.muted;
        video.volume = state.volume;
        if (state.time > 0) {
            video.addEventListener(
                'loadedmetadata',
                () => {
                    video.currentTime = state.time;
                },
                { once: true }
            );
        }
    }

    _stopVideo() {
        const video = this.el.querySelector('video');
        if (video) {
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
        if (frame) {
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
