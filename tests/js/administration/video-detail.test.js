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

describe('poster frame loading state', () => {
    it('is loading until the image arrived, then neither loading nor failed', async () => {
        vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:frame'), revokeObjectURL: vi.fn() }));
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
