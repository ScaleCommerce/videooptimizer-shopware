import { beforeEach, describe, expect, it, vi } from 'vitest';
// `vue` resolves to tests/js/stubs/vue.js (vitest.config.js).
import { unmount } from 'vue';

// Processing is decided by the test, not by a real poll loop.
const pollResults = [];
vi.mock('../../../src/Resources/app/shopcockpit/src/poll.ts', () => ({
    pollUntilDone: vi.fn(async () => pollResults.shift() ?? { state: 'stopped' }),
}));

const { useVideoUpload } = await import('../../../src/Resources/app/shopcockpit/src/useVideoUpload.ts');

const file = new File(['abc'], 'clip.mp4', { type: 'video/mp4' });

function setup({ canCreate = true } = {}) {
    const ctx = {
        i18n: { t: (key) => key.replace('scalecommerce-vo.gallery.', '') },
        acl: { can: () => canCreate },
        notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
    };
    const api = {
        initiateUpload: vi.fn(async () => ({ uuid: 'v-1', key: 'k', uploadId: 'u', partSize: 10, parts: [{ partNumber: 1, url: 'https://storage.test/p1' }] })),
        completeUpload: vi.fn(async () => ({ uuid: 'v-1' })),
        ingestVideo: vi.fn(async () => ({ uuid: 'v-2', status: 'processing' })),
        getVideo: vi.fn(),
    };
    const source = { libraryId: { value: 'lib-a' }, selectedUuid: { value: null }, readonly: { value: false } };
    const hooks = { reloadList: vi.fn(async () => {}), ready: vi.fn() };
    const upload = useVideoUpload(ctx, api, source, hooks);
    return { ctx, api, source, hooks, upload };
}

// Lets the background follow-up (reload, poll, reload) run to its end.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let putResolvers;
beforeEach(() => {
    unmount();
    pollResults.length = 0;
    putResolvers = [];
    vi.stubGlobal(
        'fetch',
        vi.fn(
            (url, init) =>
                new Promise((resolve, reject) => {
                    putResolvers.push(() => resolve({ ok: true, status: 200, headers: new Headers({ ETag: '"e1"' }) }));
                    init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
                })
        )
    );
});

describe('useVideoUpload', () => {
    it('announces a ready upload when library and selection are unchanged', async () => {
        const { upload, hooks, ctx } = setup();
        pollResults.push({ state: 'ready', video: { uuid: 'v-1' } });

        const running = upload.upload(file, '');
        await settle();
        putResolvers.shift()();

        await expect(running).resolves.toBe(true);
        await settle();
        expect(ctx.notify.success).toHaveBeenCalledWith('uploadStarted');
        expect(hooks.reloadList).toHaveBeenCalledTimes(2);
        expect(hooks.ready).toHaveBeenCalledWith('v-1');
    });

    it('keeps a selection the user made while the file was still being transferred', async () => {
        const { upload, hooks, source } = setup();
        pollResults.push({ state: 'ready', video: { uuid: 'v-1' } });

        const running = upload.upload(file, '');
        await settle();
        source.selectedUuid.value = 'other';
        putResolvers.shift()();
        await running;
        await settle();

        expect(hooks.ready).not.toHaveBeenCalled();
    });

    it('does not announce an import after the library was switched during the request', async () => {
        const { upload, hooks, source, api } = setup();
        pollResults.push({ state: 'ready', video: { uuid: 'v-2' } });
        let answer;
        api.ingestVideo.mockImplementation(() => new Promise((resolve) => (answer = resolve)));

        const running = upload.ingest('https://cdn.test/a.mp4', '');
        source.libraryId.value = 'lib-b';
        answer({ uuid: 'v-2' });
        await running;
        await settle();

        expect(hooks.ready).not.toHaveBeenCalled();
    });

    it('starts no second upload while one runs', async () => {
        const { upload, api } = setup();

        const first = upload.upload(file, '');
        await expect(upload.upload(file, '')).resolves.toBe(false);
        await settle();
        putResolvers.shift()();
        await first;

        expect(api.initiateUpload).toHaveBeenCalledTimes(1);
    });

    it('aborts a running transfer when the page is left, without completing or notifying', async () => {
        const { upload, api, ctx } = setup();

        const running = upload.upload(file, '');
        await settle();
        unmount();

        await expect(running).resolves.toBe(false);
        expect(api.completeUpload).not.toHaveBeenCalled();
        expect(ctx.notify.success).not.toHaveBeenCalled();
        expect(ctx.notify.error).not.toHaveBeenCalled();
    });

    it('reports a failed completion as an error even when Cancel was clicked during it', async () => {
        const { upload, api, ctx } = setup();
        let failComplete;
        api.completeUpload.mockImplementation(() => new Promise((resolve, reject) => (failComplete = reject)));

        const running = upload.upload(file, '');
        await settle();
        putResolvers.shift()();
        await settle();
        upload.cancelUpload();
        failComplete(Object.assign(new Error('Bad'), { statusCode: 400, body: { errors: [{ detail: 'Upload expired' }] } }));

        await expect(running).resolves.toBe(false);
        expect(ctx.notify.info).not.toHaveBeenCalled();
        expect(ctx.notify.error).toHaveBeenCalledWith('Upload expired');
    });

    it('reports a cancel during the transfer as cancelled', async () => {
        const { upload, ctx } = setup();

        const running = upload.upload(file, '');
        await settle();
        upload.cancelUpload();

        await expect(running).resolves.toBe(false);
        expect(ctx.notify.info).toHaveBeenCalledWith('uploadCancelled');
        expect(ctx.notify.error).not.toHaveBeenCalled();
    });

    it('explains a video platform link refused by the API', async () => {
        const { upload, api, ctx } = setup();
        api.ingestVideo.mockRejectedValue(
            Object.assign(new Error('Bad'), {
                statusCode: 400,
                body: { errors: [{ code: 'SCALECOMMERCE_VO__SOURCE_URL_VIDEO_PLATFORM', detail: 'x' }] },
            })
        );

        await expect(upload.ingest('https://cdn.test/a.mp4', '')).resolves.toBe(false);
        expect(ctx.notify.error).toHaveBeenCalledWith('ingestPlatform');
    });

    it('offers nothing without the creator permission', async () => {
        const { upload, api } = setup({ canCreate: false });

        expect(upload.canCreate.value).toBe(false);
        await expect(upload.upload(file, '')).resolves.toBe(false);
        await expect(upload.ingest('https://cdn.test/a.mp4', '')).resolves.toBe(false);
        expect(api.initiateUpload).not.toHaveBeenCalled();
        expect(api.ingestVideo).not.toHaveBeenCalled();
    });
});
