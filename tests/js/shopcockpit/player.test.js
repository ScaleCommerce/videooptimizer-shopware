import { beforeEach, describe, expect, it, vi } from 'vitest';
import Hls from '../stubs/hls.js';
import { attachPlayer } from '../../../src/Resources/app/shopcockpit/src/player.ts';

function media({ nativeHls = false } = {}) {
    const element = document.createElement('video');
    element.canPlayType = (type) => (nativeHls && type === 'application/vnd.apple.mpegurl' ? 'maybe' : '');
    return element;
}

function options(overrides = {}) {
    return { loadHls: vi.fn(async () => Hls), isStale: () => false, onFail: vi.fn(), ...overrides };
}

beforeEach(() => {
    Hls.reset();
});

describe('attachPlayer', () => {
    it('plays HLS through hls.js when the browser supports it', async () => {
        const element = media();
        const opts = options();

        await attachPlayer(element, { hls: 'https://cdn.test/v.m3u8', mp4: 'https://cdn.test/v.mp4' }, opts);

        expect(opts.loadHls).toHaveBeenCalledTimes(1);
        expect(Hls.instances[0].calls).toEqual([
            ['loadSource', 'https://cdn.test/v.m3u8'],
            ['attachMedia', element],
        ]);
        expect(element.getAttribute('src')).toBeNull();
    });

    it('falls back to MP4 on a fatal hls.js error', async () => {
        const element = media();

        await attachPlayer(element, { hls: 'https://cdn.test/v.m3u8', mp4: 'https://cdn.test/v.mp4' }, options());
        Hls.instances[0].emit(Hls.Events.ERROR, { fatal: true });

        expect(Hls.instances[0].destroyed).toBe(true);
        expect(element.src).toBe('https://cdn.test/v.mp4');
    });

    it('ignores a non-fatal hls.js error', async () => {
        const element = media();

        await attachPlayer(element, { hls: 'https://cdn.test/v.m3u8', mp4: 'https://cdn.test/v.mp4' }, options());
        Hls.instances[0].emit(Hls.Events.ERROR, { fatal: false });

        expect(Hls.instances[0].destroyed).toBe(false);
        expect(element.getAttribute('src')).toBeNull();
    });

    it('uses native HLS without hls.js support, then MP4 on its error', async () => {
        Hls.supported = false;
        const element = media({ nativeHls: true });

        await attachPlayer(element, { hls: 'https://cdn.test/v.m3u8', mp4: 'https://cdn.test/v.mp4' }, options());
        expect(element.src).toBe('https://cdn.test/v.m3u8');

        element.dispatchEvent(new Event('error'));
        expect(element.src).toBe('https://cdn.test/v.mp4');
    });

    it('plays MP4 without HLS and does not load hls.js', async () => {
        const element = media();
        const opts = options();

        await attachPlayer(element, { hls: null, mp4: 'https://cdn.test/v.mp4' }, opts);

        expect(opts.loadHls).not.toHaveBeenCalled();
        expect(element.src).toBe('https://cdn.test/v.mp4');
    });

    it('reports failure when MP4 fails as well', async () => {
        const element = media();
        const opts = options();

        await attachPlayer(element, { mp4: 'https://cdn.test/v.mp4' }, opts);
        element.dispatchEvent(new Event('error'));

        expect(opts.onFail).toHaveBeenCalledTimes(1);
    });

    it('reports failure when nothing is playable', async () => {
        Hls.supported = false;
        const opts = options();

        await attachPlayer(media(), { hls: 'https://cdn.test/v.m3u8', mp4: null }, opts);

        expect(opts.onFail).toHaveBeenCalledTimes(1);
    });

    it('falls back to MP4 when hls.js cannot be loaded', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const element = media();
        const opts = options({ loadHls: vi.fn(async () => { throw new TypeError('Failed to fetch dynamically imported module'); }) });

        await attachPlayer(element, { hls: 'https://cdn.test/v.m3u8', mp4: 'https://cdn.test/v.mp4' }, opts);

        expect(element.src).toBe('https://cdn.test/v.mp4');
        expect(opts.onFail).not.toHaveBeenCalled();
    });

    it('reports failure when hls.js cannot be loaded and there is no other source', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const opts = options({ loadHls: vi.fn(async () => { throw new TypeError('Failed to fetch dynamically imported module'); }) });

        await attachPlayer(media(), { hls: 'https://cdn.test/v.m3u8', mp4: null }, opts);

        expect(opts.onFail).toHaveBeenCalledTimes(1);
    });

    it('attaches nothing when the dialog closed while hls.js loaded', async () => {
        const element = media();

        await attachPlayer(element, { hls: 'https://cdn.test/v.m3u8' }, options({ isStale: () => true }));

        expect(Hls.instances).toHaveLength(0);
        expect(element.getAttribute('src')).toBeNull();
    });

    it('detaches by destroying hls.js', async () => {
        const detach = await attachPlayer(media(), { hls: 'https://cdn.test/v.m3u8' }, options());

        detach();

        expect(Hls.instances[0].destroyed).toBe(true);
    });
});
