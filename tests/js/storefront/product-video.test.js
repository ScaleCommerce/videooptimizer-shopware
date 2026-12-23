import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installObserver, installPluginBase, stubMedia } from './support.js';

installPluginBase();
const { default: ScalecommerceVoProductVideo } = await import(
    '../../../src/Resources/app/storefront/src/scalecommerce-vo-product-video/scalecommerce-vo-product-video.plugin.js'
);

let observers;

beforeEach(() => {
    stubMedia();
    observers = installObserver();
});
afterEach(() => {
    delete window.IntersectionObserver;
    document.body.innerHTML = '';
});

describe('product video in the gallery (#48)', () => {
    it('pauses a native video when the slide is moved out of view', async () => {
        document.body.innerHTML = '<div class="slide"><video></video></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        const video = document.querySelector('video');
        await video.play();

        observers[0].show(true, 0.9);
        expect(video.paused).toBe(false);

        observers[0].show(true, 0.3);
        expect(video.paused).toBe(true);
    });

    it('stops a hosted player by reloading it without autoplay', () => {
        document.body.innerHTML = '<div class="slide"><iframe src="https://player.example/embed/abc?autoplay=1&muted=0"></iframe></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));

        observers[1].show(false);

        const url = new URL(document.querySelector('iframe').getAttribute('src'));
        expect(url.searchParams.get('autoplay')).toBe('0');
        expect(url.searchParams.get('muted')).toBe('0');
    });

    it('leaves a hosted player alone that was never started', () => {
        document.body.innerHTML = '<div class="slide"><iframe src="https://player.example/embed/abc?autoplay=0"></iframe></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        const before = document.querySelector('iframe').getAttribute('src');

        observers[1].show(false);

        expect(document.querySelector('iframe').getAttribute('src')).toBe(before);
    });

    it('keeps a click on the poster from reaching the gallery and hands it to the facade button', () => {
        document.body.innerHTML = '<div class="gallery"><div class="slide"><button class="facade"><img alt=""></button></div></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        let reached = 0;
        let facade = 0;
        // Like the gallery's zoom modal: a listener on the <img> itself.
        document.querySelector('img').addEventListener('click', () => reached++);
        document.querySelector('.gallery').addEventListener('click', () => reached++);
        document.querySelector('.facade').addEventListener('click', () => facade++);

        document.querySelector('img').click();

        expect(reached).toBe(0);
        expect(facade).toBe(1);
    });

    it('does nothing without IntersectionObserver and cleans up on destroy', () => {
        delete window.IntersectionObserver;
        document.body.innerHTML = '<div class="slide"><video></video></div>';
        expect(() => new ScalecommerceVoProductVideo(document.querySelector('.slide'))).not.toThrow();

        installObserver();
        const plugin = new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        plugin.destroy();
    });
});

describe('copies of the slide made by the gallery slider (#122)', () => {
    const html = '<div data-scalecommerce-vo-gallery-video="true"><div data-scalecommerce-vo-block="true"></div></div>';

    it.each(['data-gallery-slider', 'data-modal-gallery-slider'])('starts the plugins of a copy added to %s later', async (attribute) => {
        document.body.innerHTML = `<div ${attribute}="true">${html}</div>`;
        const slider = document.body.firstElementChild;
        const original = slider.firstElementChild;
        const started = new Set([original, original.firstElementChild]);
        window.PluginManager = {
            getPluginInstanceFromElement: (element) => (started.has(element) ? {} : null),
            initializePlugin: vi.fn((name, element) => started.add(element)),
        };
        new ScalecommerceVoProductVideo(original);

        const copy = original.cloneNode(true);
        slider.appendChild(copy);
        await Promise.resolve();

        expect(window.PluginManager.initializePlugin.mock.calls).toEqual([
            ['ScalecommerceVoProductVideo', copy],
            ['ScalecommerceVoBlocks', copy.firstElementChild],
        ]);
        delete window.PluginManager;
    });
});

describe('leaving the slide stops every kind of start (#122)', () => {
    it('keeps a video that is still loading from starting out of view, until the visitor plays it', async () => {
        document.body.innerHTML = '<div class="slide"><video autoplay></video></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        const video = document.querySelector('video');
        observers[0].show(true);
        observers[0].show(false);

        expect(video.autoplay).toBe(false);
        expect(video.hasAttribute('data-vo-user-paused')).toBe(true);

        await video.play();
        expect(video.hasAttribute('data-vo-user-paused')).toBe(false);
    });

    it('reloads a hosted player each time its slide is left, but not again while it is hidden', () => {
        document.body.innerHTML = '<div class="slide"><iframe src="https://player.example/embed/abc?autoplay=1"></iframe></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        const reload = vi.spyOn(document.querySelector('iframe'), 'setAttribute');
        for (const expected of [1, 2]) {
            observers[1].show(true);
            observers[1].show(true, 0.3);
            observers[1].show(false);
            expect(reload).toHaveBeenCalledTimes(expected);
        }
    });
});

describe('playback survives a rebuilt slider and scrolling (#125)', () => {
    const slide = '<div class="tns-slide-active"><div data-scalecommerce-vo-gallery-video="true"><div data-scalecommerce-vo-block="true"><button data-vo-action="facade"></button></div></div></div>';
    const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });

    /** A slider with a running product video; the facade click builds a <video>, as ScalecommerceVoBlocks does. */
    function slider() {
        document.body.innerHTML = `<div data-gallery-slider="true">${slide}</div>`;
        const el = document.body.firstElementChild;
        const instances = new Map();
        window.PluginManager = {
            getPluginInstanceFromElement: (element) => instances.get(element) ?? null,
            initializePlugin: async (name, element) => {
                await Promise.resolve();
                if (name === 'ScalecommerceVoProductVideo') {
                    instances.set(element, new ScalecommerceVoProductVideo(element));
                    return;
                }
                instances.set(element, {});
                element.querySelector('button').addEventListener('click', (event) => {
                    const video = document.createElement('video');
                    event.target.replaceWith(video);
                    video.play();
                });
            },
        };
        window.PluginManager.initializePlugin('ScalecommerceVoProductVideo', el.querySelector('[data-scalecommerce-vo-gallery-video]'));
        window.PluginManager.initializePlugin('ScalecommerceVoBlocks', el.querySelector('[data-scalecommerce-vo-block]'));
        return el;
    }
    afterEach(() => { delete window.PluginManager; });

    const run = async (paused) => {
        const el = slider();
        await flush();
        el.querySelector('button').click();
        const old = el.querySelector('video');
        await flush();
        if (paused) {
            old.pause();
            old.dispatchEvent(new Event('pause'));
        }
        old.currentTime = 12;
        old.muted = true;
        old.volume = 0.4;
        el.innerHTML = slide;
        await flush();
        return { el, old };
    };

    it('continues at the same position with the same sound', async () => {
        const { el, old } = await run(false);
        const video = el.querySelector('video');
        expect(video).not.toBeNull();
        expect(video).not.toBe(old);
        video.dispatchEvent(new Event('loadedmetadata'));
        expect([video.currentTime, video.muted, video.volume]).toEqual([12, true, 0.4]);
        expect(old.__scvoDestroyed).toBe(true);
    });

    it('a paused video waits for the click and then continues there', async () => {
        const { el } = await run(true);
        expect(el.querySelector('video')).toBeNull();
        el.querySelector('button').click();
        const video = el.querySelector('video');
        video.dispatchEvent(new Event('loadedmetadata'));
        expect(video.currentTime).toBe(12);
    });

    // The endless slider puts a copy of the last slide in front of the first one.
    const clone = slide.replace('tns-slide-active', 'tns-slide-cloned');

    it.each([['before', clone + slide], ['after', slide + clone]])('a second rebuild continues at the newest position with a copy %s the slide', async (where, html) => {
        const el = slider();
        await flush();
        el.innerHTML = html;
        await flush();
        const active = () => el.querySelector('.tns-slide-active');
        active().querySelector('button').click();
        await flush();
        for (const time of [10, 60]) {
            active().querySelector('video').currentTime = time;
            el.innerHTML = html;
            await flush();
            const video = active().querySelector('video');
            video.dispatchEvent(new Event('loadedmetadata'));
            expect(video.currentTime).toBe(time);
        }
        const video = active().querySelector('video');
        video.pause();
        el.innerHTML = html;
        await flush();
        expect(el.querySelector('video')).toBeNull();
    });

    it('does not start by itself when the video slide is reached long after the rebuild', async () => {
        const { el } = await run(false);
        el.innerHTML = slide.replace('tns-slide-active', '');
        await flush();
        el.firstElementChild.classList.add('tns-slide-active');
        el.append(document.createElement('span'));
        await flush();
        expect(el.querySelector('video')).toBeNull();
    });

    it('starts a video that has ended from the beginning', async () => {
        const { el } = await run(false);
        const ended = el.querySelector('video');
        ended.dispatchEvent(new Event('loadedmetadata'));
        Object.defineProperty(ended, 'ended', { value: true });
        ended.pause();
        el.innerHTML = slide;
        await flush();
        el.querySelector('button').click();
        await flush();
        const video = el.querySelector('video');
        video.dispatchEvent(new Event('loadedmetadata'));
        expect(video.currentTime).toBe(0);
    });

    it('keeps the position when the slider is rebuilt again before the source has loaded', async () => {
        const { el } = await run(false);
        el.innerHTML = slide;
        await flush();
        const video = el.querySelector('video');
        video.dispatchEvent(new Event('loadedmetadata'));
        expect(video.currentTime).toBe(12);
    });

    it('a video in fullscreen is not paused when its slide leaves the window, but afterwards', async () => {
        document.body.innerHTML = '<div class="slide"><video></video></div>';
        const plugin = new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        const video = document.querySelector('video');
        await video.play();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: video });
        observers[0].show(false);
        expect(video.paused).toBe(false);

        delete document.fullscreenElement;
        document.dispatchEvent(new Event('fullscreenchange'));
        await vi.advanceTimersByTimeAsync(600);
        expect(video.paused).toBe(true);
        vi.useRealTimers();
        plugin.destroy();
    });

    it('holds the change of the viewport back while the video is in fullscreen', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const el = slider();
        await vi.advanceTimersByTimeAsync(0);
        const rebuild = vi.fn();
        document.addEventListener('Viewport/hasChanged', rebuild);
        Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el.querySelector('button') });
        document.dispatchEvent(new CustomEvent('Viewport/hasChanged', { detail: { previousViewport: 'XS' } }));
        expect(rebuild).not.toHaveBeenCalled();

        Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
        document.dispatchEvent(new Event('fullscreenchange'));
        await vi.advanceTimersByTimeAsync(600);
        expect(rebuild).toHaveBeenCalledTimes(1);
        expect(rebuild.mock.calls[0][0].detail).toEqual({ previousViewport: 'XS' });
        vi.useRealTimers();
        document.removeEventListener('Viewport/hasChanged', rebuild);
        delete document.fullscreenElement;
    });

    it('scrolling the page pauses a native video but does not reload a hosted player', async () => {
        document.body.innerHTML = '<div data-gallery-slider="true"><div class="slide"><video></video><iframe src="https://player.example/embed/abc?autoplay=1"></iframe></div></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        const video = document.querySelector('video');
        const frame = document.querySelector('iframe');
        await video.play();
        const [page, gallery] = observers;
        [page, gallery].forEach((observer) => observer.show(true));

        page.show(false);
        expect(video.paused).toBe(true);
        expect(frame.getAttribute('src')).toContain('autoplay=1');

        gallery.show(false);
        expect(frame.getAttribute('src')).toContain('autoplay=0');
    });
});
