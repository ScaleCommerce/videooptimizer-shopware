import { destroyVideoSource } from '../helper/attach-video-source';

const SLIDE = '[data-scalecommerce-vo-gallery-video]';
const SURFACE = '[data-scalecommerce-vo-block]';
// The slider of the product page and the one of the zoom modal.
const SLIDER = '[data-gallery-slider], [data-modal-gallery-slider]';
const watchedSliders = new WeakSet();

const startMissing = (name, elements) =>
    elements.forEach((element) => {
        const manager = window.PluginManager;
        if (!manager.getPluginInstanceFromElement(element, name)) {
            manager.initializePlugin(name, element);
        }
    });

// The endless slider rests on copies of the first and last slide. It makes them when the zoom modal
// opens and again after every resize, long after the page's plugins were started: without this the
// play button of such a copy would do nothing.
function watchSlider(slider) {
    if (
        !slider ||
        watchedSliders.has(slider) ||
        typeof window.MutationObserver !== 'function'
    ) {
        return;
    }
    watchedSliders.add(slider);
    new window.MutationObserver(() => {
        const slides = [...slider.querySelectorAll(SLIDE)];
        startMissing('ScalecommerceVoProductVideo', slides);
        startMissing(
            'ScalecommerceVoBlocks',
            slides.flatMap((slide) => [...slide.querySelectorAll(SURFACE)])
        );
    }).observe(slider, { childList: true, subtree: true });
}

// The product video in the image gallery stops when the visitor moves to another slide: the slide
// is clipped by the gallery, so it counts as hidden once less than half of it is visible. A native
// video is paused, a hosted player (iframe) is reloaded without autoplay, which stops it.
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
        this._onClick = (event) => event.stopPropagation();
        this.el.addEventListener('click', this._onCapture, true);
        this.el.addEventListener('click', this._onClick);
        watchSlider(this.el.closest(SLIDER));

        if (typeof window.IntersectionObserver !== 'function') {
            return;
        }
        this.observer = new window.IntersectionObserver(
            (entries) =>
                entries.forEach((entry) => {
                    if (
                        !entry.isIntersecting ||
                        entry.intersectionRatio < 0.5
                    ) {
                        this._stop();
                    }
                }),
            { threshold: [0, 0.5] }
        );
        this.observer.observe(this.el);
    }

    _stop() {
        const video = this.el.querySelector('video');
        if (video && !video.paused) {
            video.pause();
        }
        const frame = this.el.querySelector('iframe');
        if (frame) {
            try {
                const url = new URL(
                    frame.getAttribute('src'),
                    window.location.href
                );
                if (url.searchParams.get('autoplay') === '1') {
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
        this.observer?.disconnect();
        this.el
            .querySelectorAll('video')
            .forEach((video) => destroyVideoSource(video));
    }
}
