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

        observers[0].show(false);

        const url = new URL(document.querySelector('iframe').getAttribute('src'));
        expect(url.searchParams.get('autoplay')).toBe('0');
        expect(url.searchParams.get('muted')).toBe('0');
    });

    it('leaves a hosted player alone that was never started', () => {
        document.body.innerHTML = '<div class="slide"><iframe src="https://player.example/embed/abc?autoplay=0"></iframe></div>';
        new ScalecommerceVoProductVideo(document.querySelector('.slide'));
        const before = document.querySelector('iframe').getAttribute('src');

        observers[0].show(false);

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
            observers[0].show(true);
            observers[0].show(true, 0.3);
            observers[0].show(false);
            expect(reload).toHaveBeenCalledTimes(expected);
        }
    });
});
