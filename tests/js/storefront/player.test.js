import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Hls from '../stubs/hls.js';
import { installObserver, installPluginBase, stubMedia } from './support.js';

installPluginBase();
const { default: ScalecommerceVoPlayer } = await import(
    '../../../src/Resources/app/storefront/src/scalecommerce-vo-player/scalecommerce-vo-player.plugin.js'
);

let observers;

function setup(options = {}) {
    document.body.innerHTML = `
        <div class="scalecommerce-vo-video">
            <video class="scalecommerce-vo-video__player"></video>
            <button type="button" class="scalecommerce-vo-video__toggle" hidden aria-label="Pause video"><span aria-hidden="true"></span></button>
        </div>`;
    const el = document.querySelector('.scalecommerce-vo-video');
    const plugin = new ScalecommerceVoPlayer(el, options);
    return { el, plugin, video: el.querySelector('video'), toggle: el.querySelector('.scalecommerce-vo-video__toggle') };
}

beforeEach(() => {
    Hls.reset();
    stubMedia();
    observers = installObserver();
    window.MediaSource = function MediaSource() {};
});

afterEach(() => {
    delete window.MediaSource;
    delete window.IntersectionObserver;
    document.body.innerHTML = '';
});

describe('native player (#34)', () => {
    it('does nothing without a video element', () => {
        document.body.innerHTML = '<div class="empty"></div>';

        expect(() => new ScalecommerceVoPlayer(document.querySelector('.empty'), {})).not.toThrow();
        expect(Hls.instances).toHaveLength(0);
    });

    it('applies the configured options to the video', () => {
        const { video } = setup({ controls: false, loop: true, muted: true, poster: 'https://cdn/poster.jpg', mp4: 'https://cdn/v.mp4' });

        expect(video.controls).toBe(false);
        expect(video.loop).toBe(true);
        expect(video.muted).toBe(true);
        expect(video.preload).toBe('metadata');
        expect(video.getAttribute('poster')).toBe('https://cdn/poster.jpg');
    });

    it('does not autoplay with reduced motion or the data saver (#45)', async () => {
        window.matchMedia = () => ({ matches: true });
        const { video } = setup({ autoplay: true, mp4: 'https://cdn/v.mp4' });
        await new Promise((resolve) => setTimeout(resolve, 0));
        observers.forEach((observer) => observer.show(true));

        expect(video.paused).not.toBe(false);
        expect(observers).toHaveLength(0);
        delete window.matchMedia;
    });

    it('does not pause an autoplaying video that the visitor took over in the mini player', async () => {
        const { el, video } = setup({ autoplay: true, mp4: 'https://cdn/v.mp4' });
        el.setAttribute('data-scalecommerce-vo-mini', '');
        await new Promise((resolve) => setTimeout(resolve, 0));
        observers.forEach((observer) => observer.show(true));
        expect(video.paused).toBe(false);

        el.__scvoMiniStarted = true;
        observers.forEach((observer) => observer.show(false));

        expect(video.paused).toBe(false);
    });

    it('publishes the attached source for other plugins (chapters, #46)', async () => {
        const { el } = setup({ mp4: 'https://cdn/v.mp4' });

        await expect(el.__scvoReady).resolves.toBeUndefined();
    });

    it('mutes an autoplaying video and never uses the autoplay attribute', () => {
        const { video } = setup({ autoplay: true, mp4: 'https://cdn/v.mp4' });

        expect(video.muted).toBe(true);
        expect(video.autoplay).toBe(false);
    });

    it('streams HLS with hls.js when the browser supports Media Source Extensions', async () => {
        const { video } = setup({ hls: 'https://cdn/master.m3u8', mp4: 'https://cdn/v.mp4' });

        await vi.waitFor(() => expect(Hls.instances).toHaveLength(1));
        expect(Hls.instances[0].calls).toContainEqual(['loadSource', 'https://cdn/master.m3u8']);
        // The media source is attached on the first play, not while the poster idles (#73).
        expect(Hls.instances[0].calls).not.toContainEqual(['attachMedia', video]);

        video.dispatchEvent(new Event('play'));
        expect(Hls.instances[0].calls).toContainEqual(['attachMedia', video]);
    });

    it('falls back to the MP4 when hls.js reports a fatal error', async () => {
        const { video } = setup({ hls: 'https://cdn/master.m3u8', mp4: 'https://cdn/v.mp4' });
        await vi.waitFor(() => expect(Hls.instances).toHaveLength(1));

        Hls.instances[0].emit(Hls.Events.ERROR, { fatal: true });

        expect(video.src).toBe('https://cdn/v.mp4');
        expect(Hls.instances[0].destroyed).toBe(true);
    });

    it('uses the MP4 directly without HLS and takes the WebM when there is no MP4', async () => {
        const first = setup({ mp4: 'https://cdn/v.mp4' });
        await vi.waitFor(() => expect(first.video.src).toBe('https://cdn/v.mp4'));

        const second = setup({ webm: 'https://cdn/v.webm' });
        await vi.waitFor(() => expect(second.video.src).toBe('https://cdn/v.webm'));
        expect(Hls.instances).toHaveLength(0);
    });

    it('autoplays only while visible', async () => {
        const { video } = setup({ autoplay: true, mp4: 'https://cdn/v.mp4' });
        await vi.waitFor(() => expect(observers).toHaveLength(1));

        observers[0].show(true);
        expect(video.play).toHaveBeenCalled();
        observers[0].show(false);
        expect(video.pause).toHaveBeenCalled();
    });

    it('does not observe visibility without autoplay', async () => {
        const { video } = setup({ mp4: 'https://cdn/v.mp4' });
        await vi.waitFor(() => expect(video.src).toBe('https://cdn/v.mp4'));
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(observers).toHaveLength(0);
    });

    it('releases hls.js and the visibility observer on destroy', async () => {
        const { plugin } = setup({ autoplay: true, hls: 'https://cdn/master.m3u8' });
        await vi.waitFor(() => expect(observers).toHaveLength(1));

        plugin.destroy();

        expect(Hls.instances[0].destroyed).toBe(true);
        expect(observers[0].disconnected).toBe(true);
    });

    it('does not start autoplay when destroyed before the source was attached', async () => {
        const { plugin } = setup({ autoplay: true, hls: 'https://cdn/master.m3u8' });

        plugin.destroy();
        await new Promise((resolve) => setTimeout(resolve, 20));

        expect(observers).toHaveLength(0);
    });
});

describe('player theme (#41)', () => {
    it('adds autoplay muted, loop and preload from the theme', async () => {
        const { video } = setup({ mp4: 'https://cdn/v.mp4', theme: { autoplay: true, loopButton: true, preload: 'none' } });

        expect(video.loop).toBe(true);
        expect(video.muted).toBe(true);
        expect(video.preload).toBe('none');
        // Autoplay is driven by visibility, not by the attribute.
        expect(video.autoplay).toBe(false);
        await vi.waitFor(() => expect(observers).toHaveLength(1));
        observers[0].show(true);
        expect(video.play).toHaveBeenCalled();
    });

    it('starts muted with mutedStart and keeps the controls when the video does not autoplay', () => {
        const { video } = setup({ mp4: 'https://cdn/v.mp4', controls: true, theme: { mutedStart: true, controls: false } });

        expect(video.muted).toBe(true);
        expect(video.controls).toBe(true);
    });

    it('hides the controls of an autoplaying background-style video', () => {
        const { video } = setup({ mp4: 'https://cdn/v.mp4', controls: true, theme: { autoplay: true, loopButton: true, controls: false } });

        expect(video.controls).toBe(false);
    });

    it('never overrides what the element sets', () => {
        const { video } = setup({ mp4: 'https://cdn/v.mp4', controls: false, loop: true, theme: { controls: true, loopButton: false } });

        expect(video.controls).toBe(false);
        expect(video.loop).toBe(true);
    });

    it('maps the buttons the native controls can honour', () => {
        const { video } = setup({ mp4: 'https://cdn/v.mp4', theme: { fullscreenButton: false, playbackSpeed: false, pictureInPicture: false } });

        expect(video.getAttribute('controlslist')).toBe('nofullscreen noplaybackrate');
        expect(video.hasAttribute('disablepictureinpicture')).toBe(true);
    });

    it('makes a non-interactive player ignore the pointer', () => {
        const { el } = setup({ mp4: 'https://cdn/v.mp4', theme: { interactive: false } });

        expect(el.classList.contains('scalecommerce-vo-video--static')).toBe(true);
    });

    it('caps the theme preload at metadata', () => {
        expect(setup({ mp4: 'https://cdn/v.mp4', theme: { preload: 'auto' } }).video.preload).toBe('metadata');
        expect(setup({ mp4: 'https://cdn/v.mp4', theme: { preload: 'metadata' } }).video.preload).toBe('metadata');
    });

    it('keeps the defaults without a theme', () => {
        const { video, el } = setup({ mp4: 'https://cdn/v.mp4' });

        expect(video.preload).toBe('metadata');
        expect(video.hasAttribute('controlslist')).toBe(false);
        expect(el.classList.contains('scalecommerce-vo-video--static')).toBe(false);
    });
});

describe('pause toggle for autoplay without controls (#59)', () => {
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('shows a pause button that pauses and resumes the video and follows its state', async () => {
        const { video, toggle } = setup({ autoplay: true, controls: false, mp4: 'https://cdn/v.mp4', pauseLabel: 'Pause video', playLabel: 'Play video' });
        expect(toggle.hidden).toBe(true);
        await flush();
        observers.forEach((observer) => observer.show(true));

        expect(toggle.hidden).toBe(false);
        expect(toggle.getAttribute('aria-label')).toBe('Pause video');
        expect(video.paused).toBe(false);

        toggle.click();
        expect(video.paused).toBe(true);
        expect(toggle.getAttribute('aria-label')).toBe('Play video');
        expect(toggle.classList.contains('is-paused')).toBe(true);

        // A visitor's pause sticks: the video is not restarted when it scrolls back into view.
        observers.forEach((observer) => observer.show(false));
        observers.forEach((observer) => observer.show(true));
        expect(video.paused).toBe(true);

        toggle.click();
        expect(video.paused).toBe(false);
        expect(toggle.getAttribute('aria-label')).toBe('Pause video');
    });

    it('is a real button that the keyboard can reach', async () => {
        const { toggle } = setup({ autoplay: true, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();

        expect(toggle.tagName).toBe('BUTTON');
        expect(toggle.hasAttribute('tabindex')).toBe(false);
        expect(toggle.hidden).toBe(false);
    });

    it('stays out when the native controls are there', async () => {
        const { toggle } = setup({ autoplay: true, controls: true, mp4: 'https://cdn/v.mp4' });
        await flush();

        expect(toggle.hidden).toBe(true);
    });

    it('stays out without autoplay', async () => {
        const { toggle } = setup({ autoplay: false, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();

        expect(toggle.hidden).toBe(true);
    });

    it('comes from the theme: autoplay with controls: false, also when the theme is non-interactive', async () => {
        const { el, toggle } = setup({ controls: true, theme: { autoplay: true, controls: false, interactive: false }, mp4: 'https://cdn/v.mp4' });
        await flush();

        expect(el.classList.contains('scalecommerce-vo-video--static')).toBe(true);
        expect(toggle.hidden).toBe(false);
    });

    it('is the way to start the video with reduced motion', async () => {
        window.matchMedia = () => ({ matches: true });
        const { video, toggle } = setup({ autoplay: true, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();

        expect(video.paused).not.toBe(false);
        expect(toggle.hidden).toBe(false);
        expect(toggle.getAttribute('aria-label')).toBe('Play video');
        toggle.click();
        expect(video.paused).toBe(false);
        delete window.matchMedia;
    });

    it('counts as the visitor playing (the mini player), the plugin\'s own start does not', async () => {
        const { video, toggle } = setup({ autoplay: true, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();
        observers.forEach((observer) => observer.show(true));
        video.__scvoExpectedUntil = 0;

        toggle.click();
        toggle.click();

        expect(video.__scvoExpectedUntil).toBe(0);
    });

    it('is hidden again when the video cannot be played', async () => {
        const { el, video, toggle } = setup({ autoplay: true, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();
        expect(toggle.hidden).toBe(false);

        video.dispatchEvent(new Event('error'));

        expect(el.classList.contains('scalecommerce-vo-video--unavailable')).toBe(true);
        expect(toggle.hidden).toBe(true);
    });
});

describe('pause toggle opt-out (data-vo-no-toggle)', () => {
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    it('stays out when the video carries data-vo-no-toggle (plugin setting off)', async () => {
        document.body.innerHTML = `
            <div class="scalecommerce-vo-video">
                <video class="scalecommerce-vo-video__player" data-vo-no-toggle></video>
                <button type="button" class="scalecommerce-vo-video__toggle" hidden aria-label="Pause video"></button>
            </div>`;
        const el = document.querySelector('.scalecommerce-vo-video');
        new ScalecommerceVoPlayer(el, { autoplay: true, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();
        observers.forEach((observer) => observer.show(true));

        expect(el.querySelector('.scalecommerce-vo-video__toggle').hidden).toBe(true);
        // Nothing else changes: the video still autoplays without controls.
        expect(el.querySelector('video').controls).toBe(false);
        expect(el.querySelector('video').paused).toBe(false);
    });

    it('stays out when any ancestor carries data-vo-no-toggle', async () => {
        document.body.innerHTML = `
            <section data-vo-no-toggle>
                <div class="scalecommerce-vo-video">
                    <video class="scalecommerce-vo-video__player"></video>
                    <button type="button" class="scalecommerce-vo-video__toggle" hidden aria-label="Pause video"></button>
                </div>
            </section>`;
        const el = document.querySelector('.scalecommerce-vo-video');
        new ScalecommerceVoPlayer(el, { autoplay: true, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();

        expect(el.querySelector('.scalecommerce-vo-video__toggle').hidden).toBe(true);
    });

    it('keeps a pause from the theme\'s own control when the player scrolls out and back in', async () => {
        document.body.innerHTML = `
            <div class="scalecommerce-vo-video">
                <video class="scalecommerce-vo-video__player" data-vo-no-toggle></video>
                <button type="button" class="scalecommerce-vo-video__toggle" hidden aria-label="Pause video"></button>
            </div>`;
        const el = document.querySelector('.scalecommerce-vo-video');
        const video = el.querySelector('video');
        new ScalecommerceVoPlayer(el, { autoplay: true, controls: false, mp4: 'https://cdn/v.mp4' });
        await flush();
        observers.forEach((observer) => observer.show(true));
        expect(video.paused).toBe(false);

        // The theme's control pauses the video directly.
        video.pause();
        const play = vi.mocked(window.HTMLMediaElement.prototype.play);
        play.mockClear();
        observers.forEach((observer) => observer.show(false));
        observers.forEach((observer) => observer.show(true));

        expect(play).not.toHaveBeenCalled();
        expect(video.paused).toBe(true);
    });
});
