import { beforeEach, describe, expect, it, vi } from 'vitest';
// `vue` resolves to tests/js/stubs/vue.js (vitest.config.js).
import { unmount } from 'vue';
import { applyPatch, MAX_SUGGESTIONS, useVideoTags } from '../../../src/Resources/app/shopcockpit/src/useVideoTags.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup({ canUpdate = true, video = { uuid: 'v-1', status: 'ready', tags: ['Summer'], metadata: { sku: 'A-1', page: 'home' } }, tags = [{ name: 'Summer', video_count: 3 }, { name: 'Sale', video_count: 2 }] } = {}) {
    const ctx = {
        i18n: { t: (key) => key },
        acl: { can: () => canUpdate },
        notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
    };
    const api = {
        getTags: vi.fn(async () => tags),
        updateVideo: vi.fn(async (uuid, payload) => ({ uuid, ...payload })),
    };
    const hooks = { saved: vi.fn() };
    const form = useVideoTags(ctx, api, { value: video }, hooks);
    return { ctx, api, hooks, form };
}

beforeEach(() => {
    unmount();
});

describe('useVideoTags', () => {
    it('starts from the video and offers the other existing tags', async () => {
        const { form } = setup();
        await settle();

        expect(form.tags.value).toEqual(['Summer']);
        expect(form.rows.value).toEqual([{ key: 'sku', value: 'A-1' }, { key: 'page', value: 'home' }]);
        expect(form.suggestions.value.map((tag) => tag.name)).toEqual(['Sale']);
        expect(form.canSave.value).toBe(false);
    });

    it('offers at most 12 suggestions', async () => {
        const many = Array.from({ length: 15 }, (_, index) => ({ name: `tag-${index}`, video_count: 1 }));
        const { form } = setup({ tags: many });
        await settle();

        expect(MAX_SUGGESTIONS).toBe(12);
        expect(form.suggestions.value).toHaveLength(12);
    });

    it('keeps the tag rules: trimmed, unique regardless of case, no comma, at most 50 characters and 20 tags', () => {
        const { form } = setup();

        form.setTags(['Summer', ' summer ', ' Winter ', 'a,b', 'x'.repeat(51), '']);
        expect(form.tags.value).toEqual(['Summer', 'Winter']);

        form.setTags(Array.from({ length: 25 }, (_, index) => `t${index}`));
        expect(form.tags.value).toHaveLength(20);
    });

    it('adds a suggestion once', () => {
        const { form } = setup();

        form.pickTag('Sale');
        form.pickTag('sale');

        expect(form.tags.value).toEqual(['Summer', 'Sale']);
    });

    it('saves the tags and only the changed metadata, sending a removed key as null', async () => {
        const { form, api, hooks, ctx } = setup();
        await settle();

        form.pickTag('Sale');
        form.rows.value[0].value = 'A-2';
        form.removeRow(1);
        form.addRow();
        form.rows.value[1].key = 'cms.id';
        form.rows.value[1].value = '42';
        await form.save();

        expect(api.updateVideo).toHaveBeenCalledWith('v-1', {
            tags: ['Summer', 'Sale'],
            metadata: { page: null, sku: 'A-2', 'cms.id': '42' },
        });
        expect(ctx.notify.success).toHaveBeenCalledWith('scalecommerce-vo.tags.saved');
        expect(hooks.saved).toHaveBeenCalledTimes(1);
        expect(api.getTags).toHaveBeenCalledTimes(2);
    });

    it('sends only the metadata when the tags are unchanged, regardless of order and case', async () => {
        const { form, api } = setup({ video: { uuid: 'v-1', status: 'ready', tags: ['A', 'B'], metadata: {} } });

        form.setTags(['b', 'a']);
        form.addRow();
        form.rows.value[0].key = 'sku';
        form.rows.value[0].value = 'X';
        await form.save();

        expect(api.updateVideo).toHaveBeenCalledWith('v-1', { metadata: { sku: 'X' } });
    });

    it('does not save with an invalid metadata row and names the problem', async () => {
        const { form, api } = setup();

        form.rows.value[0].key = 'Bad Key';
        expect(form.problem.value).toBe('keyInvalid');
        expect(form.canSave.value).toBe(false);

        form.rows.value[0].key = 'page';
        expect(form.problem.value).toBe('keyDuplicate');

        form.rows.value[0].key = 'sku';
        form.rows.value[0].value = 'x'.repeat(65);
        expect(form.problem.value).toBe('valueTooLong');

        await form.save();
        expect(api.updateVideo).not.toHaveBeenCalled();
    });

    it('allows at most 10 metadata rows', () => {
        const { form } = setup({ video: { uuid: 'v-1', status: 'ready', tags: [], metadata: {} } });

        for (let index = 0; index < 12; index += 1) {
            form.addRow();
        }

        expect(form.rows.value).toHaveLength(10);
        expect(form.canAddRow.value).toBe(false);
    });

    it('is read-only without the editor role', async () => {
        const { form, api } = setup({ canUpdate: false });

        form.pickTag('Sale');
        await form.save();

        expect(form.canUpdate.value).toBe(false);
        expect(form.canSave.value).toBe(false);
        expect(api.updateVideo).not.toHaveBeenCalled();
    });

    it('shows the API reason when the save fails', async () => {
        const { form, api, ctx, hooks } = setup();
        api.updateVideo.mockRejectedValue(Object.assign(new Error('Bad'), { statusCode: 422, body: { errors: [{ detail: 'Too many tags' }] } }));

        form.pickTag('Sale');
        await form.save();

        expect(ctx.notify.error).toHaveBeenCalledWith('Too many tags');
        expect(hooks.saved).not.toHaveBeenCalled();
        expect(form.isSaving.value).toBe(false);
    });

    it('still reports a save that ends after the dialog closed', async () => {
        const { form, api, ctx, hooks } = setup();
        await settle();
        api.updateVideo.mockImplementation(async () => {
            unmount();
            return { uuid: 'v-1' };
        });

        form.pickTag('Sale');
        await form.save();

        expect(ctx.notify.success).toHaveBeenCalledWith('scalecommerce-vo.tags.saved');
        expect(hooks.saved).toHaveBeenCalledWith({ uuid: 'v-1' });
        expect(api.getTags).toHaveBeenCalledTimes(1);
    });

    it('shows a failed save even after the dialog closed', async () => {
        const { form, api, ctx } = setup();
        api.updateVideo.mockImplementation(async () => {
            unmount();
            throw new TypeError('Failed to fetch');
        });

        form.pickTag('Sale');
        await form.save();

        expect(ctx.notify.error).toHaveBeenCalledWith('scalecommerce-vo.gallery.networkError');
    });

    it('measures changes against its last save, not against a record a late poster poll put back', async () => {
        const video = { value: { uuid: 'v-1', status: 'ready', tags: [], metadata: {} } };
        const ctx = { i18n: { t: (key) => key }, acl: { can: () => true }, notify: { success: vi.fn(), error: vi.fn() } };
        const api = { getTags: vi.fn(async () => []), updateVideo: vi.fn(async () => ({ uuid: 'v-1' })) };
        const form = useVideoTags(ctx, api, video, { saved: vi.fn() });

        form.addRow();
        form.rows.value[0].key = 'cms.id';
        form.rows.value[0].value = '42';
        await form.save();
        // A poster poll that went out before the save answers the old record.
        video.value = { uuid: 'v-1', status: 'ready', tags: [], metadata: {} };
        form.removeRow(0);

        expect(form.canSave.value).toBe(true);
        await form.save();
        expect(api.updateVideo).toHaveBeenLastCalledWith('v-1', { metadata: { 'cms.id': null } });
    });
});

describe('applyPatch', () => {
    it('replaces the tags and merges the metadata, dropping removed keys', () => {
        expect(applyPatch({ tags: ['A'], metadata: { a: '1', b: '2' } }, { tags: ['B'], metadata: { a: null, c: '3' } })).toEqual({
            tags: ['B'],
            metadata: { b: '2', c: '3' },
        });
        expect(applyPatch({ tags: ['A'], metadata: {} }, { metadata: { x: '1' } })).toEqual({ tags: ['A'], metadata: { x: '1' } });
    });
});
