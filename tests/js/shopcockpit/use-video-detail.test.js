import { beforeEach, describe, expect, it, vi } from 'vitest';
// `vue` resolves to tests/js/stubs/vue.js (vitest.config.js).
import { unmount } from 'vue';

// No real pauses: playback retries and poster polls run at once.
vi.mock('../../../src/Resources/app/shopcockpit/src/wait.ts', () => ({ wait: async () => {} }));

const { useVideoDetail } = await import('../../../src/Resources/app/shopcockpit/src/useVideoDetail.ts');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const video = (poster = { source: 'thumbnail', custom_status: null }, extra = {}) => ({
    uuid: 'v-1',
    title: 'Clip',
    status: 'ready',
    resolution: '1920x1080',
    duration: 42,
    poster_url: 'https://cdn.test/poster.jpg',
    thumbnail_url: 'https://cdn.test/thumb_02.jpg',
    poster,
    ...extra,
});

function setup({ canUpdate = true, record = video() } = {}) {
    const ctx = {
        i18n: { t: (key) => key.split('.').pop() },
        acl: { can: () => canUpdate },
        notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
    };
    const api = {
        getVideo: vi.fn(async () => record),
        getPlayback: vi.fn(async () => ({ hls: 'https://cdn.test/v.m3u8', mp4: null })),
        getThumbnails: vi.fn(async () => ({ thumbnails: [{ index: 0 }, { index: 1 }] })),
        getThumbnailImage: vi.fn(async (uuid, index) => new Blob([String(index)], { type: 'image/jpeg' })),
        selectThumbnail: vi.fn(async () => ({})),
        initiatePosterUpload: vi.fn(async () => ({ uploadUrl: 'https://storage.test/poster', key: 'posters/v-1' })),
        completePosterUpload: vi.fn(async () => ({})),
        selectPoster: vi.fn(async () => ({})),
        deletePoster: vi.fn(async () => undefined),
    };
    const hooks = { updated: vi.fn() };
    const detail = useVideoDetail(ctx, api, 'v-1', hooks);
    return { ctx, api, hooks, detail };
}

let objectUrls;
beforeEach(() => {
    unmount();
    objectUrls = 0;
    URL.createObjectURL = vi.fn(() => `blob:frame-${(objectUrls += 1)}`);
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200 })));
});

describe('useVideoDetail', () => {
    it('loads the video, its sources and the frames as object URLs, released on close', async () => {
        const { detail, api } = setup();
        await settle();

        expect(detail.video.value.uuid).toBe('v-1');
        expect(detail.metaLine.value).toBe('1920×1080 · 0:42 · orientationLandscape · ready');
        expect(detail.canPlay.value).toBe(true);
        expect(api.getPlayback).toHaveBeenCalledWith('v-1', { fresh: false });
        expect(detail.frameSrc.value).toEqual({ 0: 'blob:frame-1', 1: 'blob:frame-2' });
        expect(detail.activeFrame.value).toBe(2);

        unmount();
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:frame-1');
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:frame-2');
    });

    it('asks for the sources three more times, fresh, then shows the poster with a notice', async () => {
        const { detail, api } = setup();
        api.getPlayback.mockResolvedValue({ hls: null, mp4: null });
        await settle();
        await settle();

        expect(api.getPlayback.mock.calls.map(([, options]) => options.fresh)).toEqual([false, true, true, true]);
        expect(detail.playerError.value).toBe(true);
        expect(detail.canPlay.value).toBe(false);
    });

    it('asks for no sources while the video is not ready', async () => {
        const { api } = setup({ record: video(undefined, { status: 'processing' }) });
        await settle();

        expect(api.getPlayback).not.toHaveBeenCalled();
    });

    it('picks a frame and waits until that frame is the poster', async () => {
        const { detail, api, hooks, ctx } = setup();
        await settle();
        api.getVideo
            .mockResolvedValueOnce(video())
            .mockResolvedValue(video(undefined, { thumbnail_url: 'https://cdn.test/thumb_04.jpg' }));

        await detail.pickFrame(4);

        expect(api.selectThumbnail).toHaveBeenCalledWith('v-1', 4);
        // The first poll still names frame 2, the old poster: that is not the change yet.
        expect(api.getVideo).toHaveBeenCalledTimes(3);
        expect(detail.activeFrame.value).toBe(4);
        expect(ctx.notify.success).toHaveBeenCalledWith('posterUpdated');
        expect(hooks.updated).toHaveBeenCalledTimes(1);
        expect(detail.busy.value).toBe(false);
    });

    it('lets no one without the editor role change the poster', async () => {
        const { detail, api } = setup({ canUpdate: false });
        await settle();

        await detail.pickFrame(1);
        await detail.removeCustomPoster();

        expect(api.selectThumbnail).not.toHaveBeenCalled();
        expect(api.deletePoster).not.toHaveBeenCalled();
    });

    it('refuses an image type the API does not take', async () => {
        const { detail, api, ctx } = setup();
        await settle();

        await detail.uploadPoster(new Blob(['x'], { type: 'image/gif' }));

        expect(ctx.notify.error).toHaveBeenCalledWith('posterInvalidType');
        expect(api.initiatePosterUpload).not.toHaveBeenCalled();
    });

    it('uploads an own poster straight to storage and waits until it is the active one', async () => {
        const { detail, api, hooks, ctx } = setup();
        await settle();
        api.getVideo.mockResolvedValueOnce(video({ source: 'thumbnail', custom_status: 'processing' })).mockResolvedValue(video({ source: 'custom', custom_status: 'ready' }));
        const image = new Blob(['png'], { type: 'image/png' });

        await detail.uploadPoster(image);

        expect(api.initiatePosterUpload).toHaveBeenCalledWith('v-1', { contentType: 'image/png', fileSize: 3 });
        expect(fetch).toHaveBeenCalledWith('https://storage.test/poster', { method: 'PUT', body: image, headers: { 'Content-Type': 'image/png' } });
        expect(api.completePosterUpload).toHaveBeenCalledWith('v-1', 'posters/v-1');
        expect(api.selectPoster).not.toHaveBeenCalled();
        expect(detail.hasCustomPoster.value).toBe(true);
        expect(ctx.notify.success).toHaveBeenCalledWith('posterUpdated');
        expect(hooks.updated).toHaveBeenCalledTimes(1);
    });

    it('selects the processed poster when the API did not', async () => {
        const { detail, api } = setup();
        await settle();
        api.getVideo
            .mockResolvedValueOnce(video({ source: 'thumbnail', custom_status: 'processing' }))
            .mockResolvedValueOnce(video({ source: 'thumbnail', custom_status: 'ready' }))
            .mockResolvedValueOnce(video({ source: 'thumbnail', custom_status: 'ready' }))
            .mockResolvedValueOnce(video({ source: 'thumbnail', custom_status: 'ready' }))
            .mockResolvedValueOnce(video({ source: 'thumbnail', custom_status: 'ready' }))
            .mockResolvedValueOnce(video({ source: 'thumbnail', custom_status: 'ready' }))
            .mockResolvedValue(video({ source: 'custom', custom_status: 'ready' }));

        await detail.uploadPoster(new Blob(['x'], { type: 'image/jpeg' }));

        expect(api.selectPoster).toHaveBeenCalledWith('v-1', { source: 'custom' });
        expect(detail.hasCustomPoster.value).toBe(true);
    });

    it('reports a poster the API could not process', async () => {
        const { detail, api, hooks, ctx } = setup();
        await settle();
        api.getVideo.mockResolvedValue(video({ source: 'thumbnail', custom_status: 'failed' }));

        await detail.uploadPoster(new Blob(['x'], { type: 'image/jpeg' }));

        expect(ctx.notify.error).toHaveBeenCalledWith('posterFailed');
        expect(hooks.updated).not.toHaveBeenCalled();
    });

    it('names the storage status when the PUT fails', async () => {
        const { detail, api, ctx } = setup();
        await settle();
        fetch.mockResolvedValue({ ok: false, status: 403 });

        await detail.uploadPoster(new Blob(['x'], { type: 'image/jpeg' }));

        expect(ctx.notify.error).toHaveBeenCalledWith('partUploadFailed');
        expect(api.completePosterUpload).not.toHaveBeenCalled();
    });

    it('says so when the media library image cannot be fetched', async () => {
        const { detail, api, ctx } = setup();
        await settle();
        fetch.mockRejectedValue(new TypeError('Failed to fetch'));

        await detail.posterFromMedia({ url: 'https://shop.test/media/a.png', mimeType: 'image/png', fileExtension: 'png' });

        expect(ctx.notify.error).toHaveBeenCalledWith('mediaFetchFailed');
        expect(api.initiatePosterUpload).not.toHaveBeenCalled();
    });

    it('uploads a media library image with the medium type', async () => {
        const { detail, api } = setup();
        await settle();
        fetch.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['x'], { type: 'application/octet-stream' }) });
        api.getVideo.mockResolvedValue(video({ source: 'custom', custom_status: 'ready' }));

        await detail.posterFromMedia({ url: 'https://shop.test/media/a', mimeType: 'image/webp', fileExtension: 'webp' });

        expect(api.initiatePosterUpload).toHaveBeenCalledWith('v-1', { contentType: 'image/webp', fileSize: 1 });
    });

    it('removes the own poster and waits until another one is active', async () => {
        const { detail, api, hooks } = setup({ record: video({ source: 'custom', custom_status: 'ready' }) });
        await settle();
        api.getVideo.mockResolvedValueOnce(video({ source: 'custom', custom_status: 'ready' })).mockResolvedValue(video());

        await detail.removeCustomPoster();

        expect(api.deletePoster).toHaveBeenCalledWith('v-1');
        expect(api.getVideo).toHaveBeenCalledTimes(3);
        expect(detail.hasCustomPoster.value).toBe(false);
        expect(hooks.updated).toHaveBeenCalledTimes(1);
    });

    it('starts no other change while a media library image is fetched', async () => {
        const { detail, api } = setup();
        await settle();
        let deliver;
        fetch.mockImplementationOnce(() => new Promise((resolve) => (deliver = resolve)));
        api.getVideo.mockResolvedValue(video({ source: 'custom', custom_status: 'ready' }));

        const fromMedia = detail.posterFromMedia({ url: 'https://shop.test/media/a.png', mimeType: 'image/png' });
        expect(detail.busy.value).toBe(true);
        await detail.pickFrame(1);
        deliver({ ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) });
        await fromMedia;

        expect(api.selectThumbnail).not.toHaveBeenCalled();
        expect(api.initiatePosterUpload).toHaveBeenCalledTimes(1);
    });

    it('takes saved tags and metadata into the record and lets the gallery refresh', async () => {
        const { detail, hooks } = setup();
        await settle();

        detail.applySaved({ uuid: 'v-1', tags: ['Sale'], metadata: { sku: 'A-1' } });

        expect(detail.video.value).toMatchObject({ title: 'Clip', tags: ['Sale'], metadata: { sku: 'A-1' } });
        expect(hooks.updated).toHaveBeenCalledTimes(1);
    });

    it('runs one poster change at a time', async () => {
        const { detail, api } = setup();
        await settle();

        const first = detail.pickFrame(1);
        await detail.pickFrame(2);
        await first;

        expect(api.selectThumbnail).toHaveBeenCalledTimes(1);
    });

    it('stays silent when the dialog closes during a poster change', async () => {
        const { detail, api, hooks, ctx } = setup();
        await settle();
        api.getVideo.mockImplementation(async () => {
            unmount();
            return video();
        });

        await detail.pickFrame(1);

        expect(hooks.updated).not.toHaveBeenCalled();
        expect(ctx.notify.success).not.toHaveBeenCalled();
        expect(ctx.notify.error).not.toHaveBeenCalled();
    });
});
