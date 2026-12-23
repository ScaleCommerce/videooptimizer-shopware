import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadComponent } from './support/load-component.js';

const SRC = `${process.cwd()}/../../src/Resources/app/administration/src/`;
let detail;
let gallery;
let tags;
beforeAll(async () => {
    detail = await loadComponent(() => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-detail/index.js'));
    gallery = await loadComponent(() => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-gallery/index.js'));
    tags = await loadComponent(() => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-tags/index.js'));
});
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('element settings (#124)', () => {
    const elements = `${SRC}module/sw-cms/elements/`;
    const configs = readdirSync(elements).flatMap((name) => {
        try {
            return readdirSync(`${elements}${name}/config`).filter((file) => file.endsWith('.twig')).map((file) => `${elements}${name}/config/${file}`);
        } catch {
            return [];
        }
    }).filter((file) => readFileSync(file, 'utf8').includes('<scalecommerce-vo-video-gallery'));

    it('keep the gallery and its running upload while another tab is open', () => {
        expect(configs.length).toBeGreaterThanOrEqual(7);
        configs.forEach((file) => expect(readFileSync(file, 'utf8'), file).not.toMatch(/v-if="active === 'content'"/));
    });
});

describe('pending tags and metadata (#124)', () => {
    const dialog = (picker) => detail.context({ $refs: { tags: picker } });

    it('"Done" saves them before the dialog closes', async () => {
        const ctx = dialog({ saveChanges: vi.fn().mockResolvedValue(true) });
        await ctx.onDone();
        expect(ctx.$emit).toHaveBeenCalledWith('close', null);
    });

    it('"Done" keeps the dialog open when they could not be saved', async () => {
        const ctx = dialog({ saveChanges: vi.fn().mockResolvedValue(false) });
        await ctx.onDone();
        expect(ctx.$emit).not.toHaveBeenCalled();
        expect(ctx.isClosing).toBe(false);
    });

    it('closing another way asks, unless nothing is pending', () => {
        const changed = dialog({ hasUnsavedChanges: true });
        changed.onDismiss();
        expect(changed.confirmDiscard).toBe(true);
        expect(changed.$emit).not.toHaveBeenCalled();

        const clean = dialog({ hasUnsavedChanges: false });
        clean.onDismiss();
        expect(clean.$emit).toHaveBeenCalledWith('close', null);
    });

    it('closes while the video could not be loaded (no tag picker)', async () => {
        const ctx = dialog(undefined);
        await ctx.onDone();
        expect(ctx.$emit).toHaveBeenCalledWith('close', null);
    });

    it('saveChanges reports whether everything is saved', async () => {
        const service = { updateVideo: vi.fn().mockResolvedValue({ data: {} }) };
        const base = { scalecommerceVoApiService: service, video: { uuid: 'v' }, loadTags: vi.fn(), tagsChanged: true, patch: null };
        expect(await tags.context({ ...base, hasUnsavedChanges: false }).saveChanges()).toBe(true);
        expect(await tags.context({ ...base, hasUnsavedChanges: true, canSave: true }).saveChanges()).toBe(true);
        // Invalid metadata cannot be saved.
        expect(await tags.context({ ...base, hasUnsavedChanges: true, canSave: false }).saveChanges()).toBe(false);
        service.updateVideo.mockRejectedValue(new Error('x'));
        expect(await tags.context({ ...base, hasUnsavedChanges: true, canSave: true }).saveChanges()).toBe(false);
    });
});

describe('dialog closed while the preview image is still processed (#124)', () => {
    it('hands the running change to the gallery', async () => {
        let finish;
        const ctx = detail.context({ _sendPoster: () => new Promise((resolve) => { finish = resolve; }) });
        const upload = ctx._uploadPoster(new Blob());
        ctx.onClose();
        expect(ctx.$emit.mock.calls[0][1]).toEqual({ job: expect.any(Promise), upload: true });
        finish();
        await upload;
        ctx.onClose();
        expect(ctx.$emit).toHaveBeenLastCalledWith('close', null);
    });

    const follow = async (upload, ...states) => {
        const getVideo = vi.fn();
        states.forEach((custom_status) => getVideo.mockResolvedValueOnce({ data: { uuid: 'v', status: 'ready', poster: { custom_status } } }));
        getVideo.mockResolvedValue({ data: { uuid: 'v', status: 'ready', poster_url: 'new' } });
        const ctx = gallery.context({ scalecommerceVoApiService: { getVideo }, detailUuid: 'v', videos: [{ uuid: 'v', poster_url: 'old' }] });
        const closed = ctx.onDetailClose({ job: Promise.resolve(), upload });
        await vi.runAllTimersAsync();
        await closed;
        return ctx;
    };

    it('the gallery refreshes the tile once the image is ready', async () => {
        const ctx = await follow(true, 'failed', 'processing', 'ready');
        expect(ctx.videos[0].poster_url).toBe('new');
        expect(ctx.posterBust.v).toBe(1);
        expect(ctx.createNotificationError).not.toHaveBeenCalled();
    });

    it('and reports a failed one', async () => {
        const ctx = await follow(true, 'processing', 'failed');
        expect(ctx.createNotificationError).toHaveBeenCalledWith({ message: 'scalecommerce-vo.detail.posterFailed' });
    });
});

describe('a picked frame (#124)', () => {
    it('does not report an own image that failed earlier', async () => {
        const getVideo = vi.fn().mockResolvedValue({ data: { uuid: 'v', poster: { custom_status: 'failed' } } });
        const ctx = gallery.context({ scalecommerceVoApiService: { getVideo }, detailUuid: 'v', videos: [{ uuid: 'v' }] });
        const closed = ctx.onDetailClose({ job: Promise.resolve(), upload: false });
        await vi.runAllTimersAsync();
        await closed;
        expect(ctx.createNotificationError).not.toHaveBeenCalled();
        expect(ctx.posterBust.v).toBe(1);
    });
});

describe('a finished upload keeps the loaded pages (#124)', () => {
    const watch = async (values = {}, during = () => {}) => {
        const getVideo = vi.fn()
            .mockResolvedValueOnce({ data: { uuid: 'new', status: 'processing' } })
            .mockResolvedValue({ data: { uuid: 'new', status: 'ready' } });
        const ctx = gallery.context({
            scalecommerceVoApiService: { getVideo }, libraryId: 'l1', selectedUuid: null, loadVideos: vi.fn(),
            videos: [{ uuid: 'a' }, { uuid: 'b' }], nextCursor: 'c3', ...values,
        });
        const done = ctx._watchProcessing('new', { libraryId: 'l1', selectedUuid: null });
        await vi.advanceTimersByTimeAsync(0);
        const first = ctx.videos.map((v) => `${v.uuid}:${v.status}`);
        during(ctx);
        await vi.runAllTimersAsync();
        await done;
        return { ctx, first };
    };

    it('shows the new tile first and updates it in place', async () => {
        const { ctx, first } = await watch();
        expect(first[0]).toBe('new:processing');
        expect(ctx.videos.map((v) => v.uuid)).toEqual(['new', 'a', 'b']);
        expect(ctx.videos[0].status).toBe('ready');
        expect(ctx.loadVideos).not.toHaveBeenCalled();
        expect(ctx.nextCursor).toBe('c3');
        expect(ctx.$emit).toHaveBeenCalledWith('upload-complete', 'new');
    });

    it('does not bring a video back that was deleted while it was processed', async () => {
        const { ctx } = await watch({}, (gone) => {
            gone._deletedUuids = new Set(['new']);
            gone.videos = gone.videos.filter((v) => v.uuid !== 'new');
        });
        expect(ctx.videos.map((v) => v.uuid)).toEqual(['a', 'b']);
        expect(ctx.$emit).not.toHaveBeenCalledWith('upload-complete', 'new');
    });

    it('does not add it to a filtered list or to another library', async () => {
        const filtered = await watch({ filter: { tags: ['x'], metadata: {} } });
        expect(filtered.ctx.videos).toHaveLength(2);
        const switched = await watch({}, (ctx) => { ctx.libraryId = 'l2'; ctx.videos = [{ uuid: 'z' }]; });
        expect(switched.ctx.videos).toEqual([{ uuid: 'z' }]);
        // The numbers of the library are refreshed all the same.
        expect(switched.ctx.$emit.mock.calls).toEqual([['library-changed'], ['library-changed']]);
    });
});
