import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadComponent } from './support/load-component.js';

let detail;
beforeAll(async () => {
    detail = await loadComponent(() => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-detail/index.js'));
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function mediaHost(type) {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, blob: () => Promise.resolve(new Blob(['x'], { type })) })));
}

describe('poster from the media library (#30)', () => {
    it('uses the media entity type when the host answers with a generic Content-Type', async () => {
        mediaHost('application/octet-stream');
        const ctx = detail.context({ _uploadPoster: vi.fn() });

        await ctx.onMediaSelected([{ url: 'https://shop/media/poster', mimeType: 'image/jpeg' }]);

        expect(ctx._uploadPoster).toHaveBeenCalledOnce();
        expect(ctx._uploadPoster.mock.calls[0][0].type).toBe('image/jpeg');
    });

    it('falls back to the file extension', async () => {
        mediaHost('');
        const ctx = detail.context({ _uploadPoster: vi.fn() });

        await ctx.onMediaSelected({ media: { url: 'https://shop/media/ab/poster.webp?x=1' } });

        expect(ctx._uploadPoster.mock.calls[0][0].type).toBe('image/webp');
    });

    it('keeps the fetched blob when its type is already right', async () => {
        mediaHost('image/png');
        const ctx = detail.context({ _uploadPoster: vi.fn() });

        await ctx.onMediaSelected([{ url: 'https://shop/media/poster.png', mimeType: 'image/png' }]);

        expect(ctx._uploadPoster.mock.calls[0][0].type).toBe('image/png');
    });

    it('still rejects an unsupported image', async () => {
        const ctx = detail.context();
        await ctx._uploadPoster(new Blob(['x'], { type: 'image/gif' }));

        expect(ctx.createNotificationError).toHaveBeenCalledOnce();
    });
});

describe('current poster frame (#75)', () => {
    const frame = (poster, url, activeFrame = null) => detail.context({ video: { poster, thumbnail_url: url }, activeFrame });

    it('is read from the zero-based thumbnail URL when the poster is a thumbnail', () => {
        const ctx = frame({ source: 'thumbnail' }, 'https://cdn/x/thumb_03.jpg');

        expect(ctx.isActiveFrame(3)).toBe(true);
        expect(ctx.isActiveFrame(4)).toBe(false);
        expect(frame({ source: 'thumbnail' }, 'https://cdn/x/thumb_00.jpg').isActiveFrame(0)).toBe(true);
    });

    it('marks nothing for a custom poster or an unknown URL', () => {
        expect(frame({ source: 'custom' }, 'https://cdn/x/thumb_03.jpg').isActiveFrame(3)).toBe(false);
        expect(frame({ source: 'thumbnail' }, 'https://cdn/x/poster.jpg').isActiveFrame(0)).toBe(false);
    });

    it('prefers the frame picked in the dialog', () => {
        expect(frame({ source: 'thumbnail' }, 'https://cdn/x/thumb_03.jpg', 5).isActiveFrame(5)).toBe(true);
    });
});

describe('current player frame as poster', () => {
    // A <video> stand-in: media events are dispatched by hand, the geometry and readyState are plain fields.
    function player(overrides = {}) {
        const el = new EventTarget();
        Object.assign(el, { readyState: 4, videoWidth: 1920, videoHeight: 1080, pause: vi.fn() }, overrides);
        return el;
    }

    function canvas(blob = new Blob(['jpeg'], { type: 'image/jpeg' })) {
        const drawImage = vi.fn();
        const element = { width: 0, height: 0, getContext: vi.fn(() => ({ drawImage })), toBlob: vi.fn((cb) => cb(blob)) };
        vi.spyOn(document, 'createElement').mockReturnValue(element);
        return { element, drawImage };
    }

    const ctxFor = (el, overrides = {}) =>
        detail.context({
            canUpdate: true,
            $refs: { player: el },
            $t: (key, values) => `${key}:${values?.width ?? ''}x${values?.height ?? ''}`,
            _uploadPoster: vi.fn(() => Promise.resolve()),
            ...overrides,
        });

    it('draws the frame at the intrinsic size, encodes a JPEG and hands it to the poster upload', async () => {
        const el = player({ videoWidth: 1280, videoHeight: 720 });
        const { element, drawImage } = canvas();
        const ctx = ctxFor(el);

        await ctx.onCaptureFrame();

        expect(element.width).toBe(1280);
        expect(element.height).toBe(720);
        expect(drawImage).toHaveBeenCalledWith(el, 0, 0, 1280, 720);
        expect(element.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.92);
        expect(ctx._uploadPoster).toHaveBeenCalledOnce();
        expect(ctx._uploadPoster.mock.calls[0][0].type).toBe('image/jpeg');
        expect(ctx.createNotificationInfo).not.toHaveBeenCalled();
        expect(ctx.capturing).toBe(false);
    });

    it('does not capture without a decodable frame, during an upload, or without the update permission', async () => {
        canvas();
        for (const [el, overrides] of [
            [player({ readyState: 1 }), {}],
            [player({ videoWidth: 0 }), {}],
            [player(), { busy: true }],
            [player(), { capturing: true }],
            [player(), { canUpdate: false }],
        ]) {
            const ctx = ctxFor(el, overrides);
            await ctx.onCaptureFrame();
            expect(ctx._uploadPoster).not.toHaveBeenCalled();
        }
    });

    it('tracks whether the player holds a decodable frame', () => {
        const el = player({ readyState: 1 });
        const ctx = ctxFor(el);

        ctx.onPlayerFrameState();
        expect(ctx.frameReady).toBe(false);

        el.readyState = 2;
        ctx.onPlayerFrameState();
        expect(ctx.frameReady).toBe(true);
    });

    it('is offered only to editors and while the video plays, and enabled only with a frame and no upload running', () => {
        const computed = detail.definition.computed;
        expect(computed.canCaptureFrame.call({ canUpdate: true, canPlay: true, playerError: false })).toBe(true);
        expect(computed.canCaptureFrame.call({ canUpdate: false, canPlay: true, playerError: false })).toBe(false);
        expect(computed.canCaptureFrame.call({ canUpdate: true, canPlay: true, playerError: true })).toBe(false);
        expect(computed.canCaptureNow.call({ frameReady: true, busy: false, capturing: false })).toBe(true);
        expect(computed.canCaptureNow.call({ frameReady: false, busy: false, capturing: false })).toBe(false);
        expect(computed.canCaptureNow.call({ frameReady: true, busy: true, capturing: false })).toBe(false);
        expect(computed.canCaptureNow.call({ frameReady: true, busy: false, capturing: true })).toBe(false);
    });

    it('reports a tainted canvas (native HLS or MP4 without CORS) as such and uploads nothing', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { element } = canvas();
        element.toBlob = vi.fn(() => {
            throw new DOMException('tainted', 'SecurityError');
        });
        const ctx = ctxFor(player());

        await ctx.onCaptureFrame();

        expect(ctx.createNotificationError).toHaveBeenCalledWith({ message: 'scalecommerce-vo.detail.captureBlocked' });
        expect(ctx._uploadPoster).not.toHaveBeenCalled();
        expect(ctx.capturing).toBe(false);
    });

    it('reports any other capture error as a failed capture', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { element } = canvas();
        element.getContext = vi.fn(() => ({
            drawImage: () => {
                throw new Error('decoder gone');
            },
        }));
        const ctx = ctxFor(player());

        await ctx.onCaptureFrame();

        expect(ctx.createNotificationError).toHaveBeenCalledWith({ message: 'scalecommerce-vo.detail.captureFailed' });
        expect(ctx._uploadPoster).not.toHaveBeenCalled();
        expect(ctx.capturing).toBe(false);
    });

    it('reports an encoder that returns no blob', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        canvas(null);
        const ctx = ctxFor(player());

        await ctx.onCaptureFrame();

        expect(ctx.createNotificationError).toHaveBeenCalledOnce();
        expect(ctx._uploadPoster).not.toHaveBeenCalled();
    });

    describe('with hls.js', () => {
        const levels = [
            { width: 640, bitrate: 500 },
            { width: 1920, bitrate: 5000 },
            { width: 1280, bitrate: 2500 },
        ];

        it('picks the widest rendition, the higher bitrate on a tie', () => {
            const top = (list) => ctxFor(player(), { _hls: { levels: list } })._topLevel();

            expect(top(levels)).toEqual({ index: 1, width: 1920 });
            expect(top([{ width: 1280, bitrate: 1 }, { width: 1280, bitrate: 9 }])).toEqual({ index: 1, width: 1280 });
            expect(ctxFor(player(), { _hls: null })._topLevel()).toBeNull();
        });

        it('switches to the top rendition and captures once the video shows its width', async () => {
            const el = player({ videoWidth: 640, videoHeight: 360 });
            let seekedTo = null;
            let position = 95.5;
            Object.defineProperty(el, 'currentTime', {
                get: () => position,
                set: (value) => {
                    seekedTo = value;
                    position = value;
                },
            });
            const { element } = canvas();
            const hls = { levels, currentLevel: -1 };
            const ctx = ctxFor(el, { _hls: hls });

            const run = ctx.onCaptureFrame();
            await Promise.resolve();
            expect(hls.currentLevel).toBe(1);
            // A paused player only loads the new rendition after a seek, here to the same position.
            expect(seekedTo).toBe(95.5);
            expect(ctx._uploadPoster).not.toHaveBeenCalled();

            el.videoWidth = 1920;
            el.videoHeight = 1080;
            el.dispatchEvent(new Event('resize'));
            await run;

            expect(element.width).toBe(1920);
            expect(ctx._uploadPoster).toHaveBeenCalledOnce();
            expect(ctx.createNotificationInfo).not.toHaveBeenCalled();
        });

        // A minimal hls.js stand-in with its event emitter.
        function fakeHls() {
            const handlers = new Map();
            return {
                levels,
                currentLevel: -1,
                on: vi.fn((name, fn) => handlers.set(name, fn)),
                // Like hls.js: only the very handler that was registered comes off.
                off: vi.fn((name, fn) => handlers.get(name) === fn && handlers.delete(name)),
                emit: (name, data) => handlers.get(name)?.(name, data),
                listening: (name) => handlers.has(name),
            };
        }

        // Chrome (#116): the seek to the same position is served from the old low-quality buffer before the
        // switch has emptied it; once the top rendition is appended a paused video keeps the frame it decoded.
        it('seeks again once the top rendition is buffered at the position, so the paused video decodes it', async () => {
            const el = player({ videoWidth: 640, videoHeight: 360 });
            const seeks = [];
            let position = 4;
            let topBuffered = false;
            // Like the paused video in Chrome: it only shows the top rendition after a seek that comes once
            // that rendition is in the buffer.
            Object.defineProperty(el, 'currentTime', {
                get: () => position,
                set: (value) => {
                    seeks.push(value);
                    position = value;
                    if (topBuffered) {
                        el.videoWidth = 1920;
                        el.videoHeight = 1080;
                        queueMicrotask(() => el.dispatchEvent(new Event('resize')));
                    }
                },
            });
            const { element } = canvas();
            const hls = fakeHls();
            const ctx = ctxFor(el, { _hls: hls });

            const run = ctx.onCaptureFrame();
            await Promise.resolve();
            expect(seeks).toEqual([4]);
            el.dispatchEvent(new Event('seeked'));

            // Other renditions, audio and fragments elsewhere do not trigger a seek.
            hls.emit('hlsFragBuffered', { frag: { type: 'main', level: 0, start: 4, duration: 4 } });
            hls.emit('hlsFragBuffered', { frag: { type: 'audio', level: 1, start: 4, duration: 4 } });
            hls.emit('hlsFragBuffered', { frag: { type: 'main', level: 1, start: 8, duration: 4 } });
            expect(seeks).toEqual([4]);

            // The fragment starting exactly at the position counts.
            topBuffered = true;
            hls.emit('hlsFragBuffered', { frag: { type: 'main', level: 1, start: 4, duration: 4 } });
            expect(seeks).toEqual([4, 4]);
            await run;

            expect(element.width).toBe(1920);
            expect(ctx.createNotificationInfo).not.toHaveBeenCalled();
            expect(hls.listening('hlsFragBuffered')).toBe(false);
        });

        it('stops listening to hls.js when the capture is aborted', async () => {
            const el = player({ videoWidth: 640, videoHeight: 360 });
            canvas();
            const hls = fakeHls();
            const ctx = ctxFor(el, { _hls: hls });

            const run = ctx.onCaptureFrame();
            await Promise.resolve();
            expect(hls.listening('hlsFragBuffered')).toBe(true);
            // The player can be torn down (dialog closed) before the wait ends.
            ctx._hls = null;
            ctx._unmounted = true;
            ctx._abortCapture();
            await run;

            expect(hls.listening('hlsFragBuffered')).toBe(false);
        });

        it('captures anyway after the timeout and says that the quality was not reached', async () => {
            vi.useFakeTimers();
            try {
                const el = player({ videoWidth: 640, videoHeight: 360 });
                const { element } = canvas();
                const hls = fakeHls();
                const ctx = ctxFor(el, { _hls: hls });

                const run = ctx.onCaptureFrame();
                await vi.advanceTimersByTimeAsync(8100);
                await run;

                expect(hls.listening('hlsFragBuffered')).toBe(false);
                expect(element.width).toBe(640);
                expect(ctx.createNotificationInfo).toHaveBeenCalledWith({ message: 'scalecommerce-vo.detail.captureLowQuality:640x360' });
                expect(ctx._uploadPoster).toHaveBeenCalledOnce();
            } finally {
                vi.useRealTimers();
            }
        });

        it('uploads nothing when the switch emptied the buffer and no frame arrived before the timeout', async () => {
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            vi.useFakeTimers();
            try {
                const el = player({ videoWidth: 640, videoHeight: 360 });
                canvas();
                const hls = { levels, currentLevel: -1 };
                const ctx = ctxFor(el, { _hls: hls });

                const run = ctx.onCaptureFrame();
                await Promise.resolve();
                el.readyState = 1;
                await vi.advanceTimersByTimeAsync(8100);
                await run;

                expect(ctx.createNotificationError).toHaveBeenCalledWith({ message: 'scalecommerce-vo.detail.captureFailed' });
                expect(ctx._uploadPoster).not.toHaveBeenCalled();
                expect(hls.loadLevel).toBe(-1);
            } finally {
                vi.useRealTimers();
            }
        });

        it('blocks the other poster actions while it captures and gives the level choice back afterwards', async () => {
            const el = player({ videoWidth: 640, videoHeight: 360 });
            canvas();
            const hls = { levels, currentLevel: -1 };
            const ctx = ctxFor(el, { _hls: hls });

            const run = ctx.onCaptureFrame();
            await Promise.resolve();
            expect(ctx.busy).toBe(true);

            el.videoWidth = 1920;
            el.dispatchEvent(new Event('resize'));
            await run;

            expect(ctx.busy).toBe(false);
            expect(hls.loadLevel).toBe(-1);
            expect(ctx._capturePinnedLevel).toBe(false);
        });

        it('stops waiting and uploads nothing when the dialog closes during the capture', async () => {
            const el = player({ videoWidth: 640, videoHeight: 360 });
            canvas();
            const ctx = ctxFor(el, { _hls: { levels, currentLevel: -1 } });

            const run = ctx.onCaptureFrame();
            await Promise.resolve();
            ctx._unmounted = true;
            ctx._abortCapture();
            await run;

            expect(ctx._abortCapture).toBeNull();
            expect(ctx._uploadPoster).not.toHaveBeenCalled();
            expect(ctx.capturing).toBe(false);
        });

        it('does not switch when the video already shows the top rendition, nor without hls.js', async () => {
            const hls = { levels, currentLevel: -1 };
            canvas();
            await ctxFor(player({ videoWidth: 1920 }), { _hls: hls }).onCaptureFrame();
            expect(hls.currentLevel).toBe(-1);

            const ctx = ctxFor(player({ videoWidth: 640 }), { _hls: null });
            await ctx.onCaptureFrame();
            expect(ctx._uploadPoster).toHaveBeenCalledOnce();
        });
    });
});

describe('poster frame loading state', () => {
    it('names the state of a frame in its accessible name', () => {
        const ctx = detail.context({ frameSrcById: { 0: 'blob:a' }, frameFailedById: { 1: true } });

        expect(ctx.frameLabel(0)).toBe('scalecommerce-vo.detail.frame 1');
        expect(ctx.frameLabel(1)).toBe('scalecommerce-vo.detail.frame 2 – scalecommerce-vo.detail.frameFailed');
        expect(ctx.frameLabel(2)).toBe('scalecommerce-vo.detail.frame 3 – scalecommerce-vo.detail.frameLoading');
    });

    it('is loading until the image arrived, then neither loading nor failed', async () => {
        vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:frame');
        const ctx = detail.context({ scalecommerceVoApiService: { getThumbnailImage: vi.fn(() => Promise.resolve(new Blob(['x']))) } });

        expect(ctx.isFrameLoading(2)).toBe(true);
        await ctx._loadFrame(2);

        expect(ctx.frameSrcById[2]).toBe('blob:frame');
        expect(ctx.isFrameLoading(2)).toBe(false);
        expect(ctx.frameFailedById[2]).toBeUndefined();
    });

    it('marks a frame whose image could not be loaded as failed, not as loading, without touching the others', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const ctx = detail.context({ scalecommerceVoApiService: { getThumbnailImage: vi.fn(() => Promise.reject(new Error('404'))) }, frameFailedById: { 0: true } });

        await ctx._loadFrame(3);

        expect(ctx.frameFailedById).toEqual({ 0: true, 3: true });
        expect(ctx.isFrameLoading(3)).toBe(false);
        expect(ctx.isFrameLoading(4)).toBe(true);
    });

    it('does not record a failure after the dialog was closed', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const ctx = detail.context({ _unmounted: true, scalecommerceVoApiService: { getThumbnailImage: vi.fn(() => Promise.reject(new Error('x'))) } });

        await ctx._loadFrame(1);

        expect(ctx.frameFailedById).toEqual({});
    });
});
