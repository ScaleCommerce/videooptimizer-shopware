import { beforeAll, describe, expect, it, vi } from 'vitest';
import { loadComponent } from './support/load-component.js';

let list;
beforeAll(async () => {
    list = await loadComponent(() => import('../../../src/Resources/app/administration/src/module/scalecommerce-vo/page/scalecommerce-vo-list/index.js'));
});

const encodings = {
    codecs: [{ key: 'h264', label: 'H.264' }, { key: 'av1', label: 'AV1' }],
    resolutions: [{ key: '1080p', label: '1080p' }, { key: '720p', label: '720p' }, { key: '360p', label: '360p' }],
};
const library = (values = {}) => ({ id: 'l1', name: 'Main', description: '', codec: 'h264,av1', resolutions: '720p,1080p', video_count: 1, storage_usage: 10, ...values });

/** The page with its computed properties and the form loaded. */
function page(libraries = [library()], values = {}) {
    const service = {
        updateLibrary: vi.fn().mockResolvedValue({}),
        getLibraries: vi.fn().mockResolvedValue({ data: libraries }),
        getEncodings: vi.fn().mockResolvedValue({ data: encodings }),
    };
    const ctx = list.context({ scalecommerceVoApiService: service, acl: { can: () => true }, libraries, selectedLibraryId: libraries[0].id, encodings, ...values });
    for (const [name, getter] of Object.entries(list.definition.computed)) {
        Object.defineProperty(ctx, name, { get: () => getter.call(ctx) });
    }
    ctx._loadForm();
    return { ctx, service };
}

describe('saving a library never removes renditions unasked (#123)', () => {
    it('a rename sends neither codecs nor resolutions', async () => {
        const { ctx, service } = page();
        ctx.formName = 'New';
        await ctx.onSave();

        expect(service.updateLibrary).toHaveBeenCalledWith('l1', { name: 'New', description: '' });
    });

    it('adding an option sends only its group and does not ask', async () => {
        const { ctx, service } = page();
        ctx.toggleResolution('360p');
        await ctx.onSave();

        expect(service.updateLibrary).toHaveBeenCalledWith('l1', { name: 'Main', description: '', resolutions: '1080p,720p,360p' });
    });

    it('removing an option asks first and names it', async () => {
        const { ctx, service } = page();
        ctx.toggleCodec('av1');
        await ctx.onSave();

        expect(service.updateLibrary).not.toHaveBeenCalled();
        expect(ctx.confirmLadderRemoval).toBe(true);
        expect(ctx.removedOptions).toEqual(['AV1']);

        await ctx.onConfirmLadderRemoval();
        expect(service.updateLibrary).toHaveBeenCalledWith('l1', { name: 'Main', description: '', codec: 'h264' });
    });

    it('keeps an option that somebody else added meanwhile', async () => {
        const { ctx, service } = page([library({ resolutions: '1080p,720p' })]);
        ctx.toggleResolution('720p');
        service.getLibraries.mockResolvedValue({ data: [library({ resolutions: '1080p,720p,360p' })] });
        await ctx.onSave();
        expect(ctx.removedOptions).toEqual(['720p']);
        await ctx.onConfirmLadderRemoval();

        expect(service.updateLibrary.mock.calls[0][1].resolutions).toBe('1080p,360p');
    });

    it.each(['1080p,720p', '1080p,720p,360p'])('merges into the current entry when the list is loaded again meanwhile (%s)', async (reloaded) => {
        const { ctx, service } = page([library({ resolutions: '1080p,720p' })]);
        ctx.toggleResolution('720p');
        const fresh = library({ resolutions: '1080p,720p,360p' });
        service.getLibraries.mockImplementation(async () => {
            ctx.libraries = [library({ resolutions: reloaded })];
            return { data: [fresh] };
        });
        await ctx.onSave();
        await ctx.onConfirmLadderRemoval();
        expect(service.updateLibrary.mock.calls[0][1].resolutions).toBe('1080p,360p');
    });

    it.each([
        ['is missing in the answer', []],
        ['has nothing left to encode', [library({ resolutions: '720p' })]],
    ])('does not save when the library %s', async (name, data) => {
        const { ctx, service } = page([library({ resolutions: '1080p,720p' })]);
        ctx.toggleResolution('720p');
        service.getLibraries.mockResolvedValue({ data });
        await ctx.onSave();
        expect(ctx.confirmLadderRemoval).toBe(false);
        expect(service.updateLibrary).not.toHaveBeenCalled();
    });

    it('keeps an option that somebody adds while the question is open', async () => {
        const { ctx, service } = page([library({ resolutions: null })]);
        ctx.toggleResolution('360p');
        await ctx.onSave();
        expect(ctx.removedOptions).toEqual(['360p']);

        service.getLibraries.mockResolvedValue({ data: [library({ resolutions: '1080p,360p,480p', codec: 'h264' })] });
        await ctx.onConfirmLadderRemoval();
        expect(service.updateLibrary).toHaveBeenCalledTimes(1);
        expect(service.updateLibrary.mock.calls[0][1]).toEqual({ name: 'Main', description: '', resolutions: '1080p,480p' });
    });

    it('asks again when the options to delete are others than confirmed', async () => {
        const { ctx, service } = page([library({ resolutions: '1080p,720p' })]);
        ctx.toggleResolution('720p');
        ctx.toggleCodec('av1');
        await ctx.onSave();
        expect(ctx.removedOptions).toEqual(['AV1', '720p']);

        service.getLibraries.mockResolvedValue({ data: [library({ resolutions: '1080p,720p', codec: 'h264' })] });
        await ctx.onConfirmLadderRemoval();
        expect(service.updateLibrary).not.toHaveBeenCalled();
        expect(ctx.confirmLadderRemoval).toBe(true);
        expect(ctx.removedOptions).toEqual(['720p']);

        await ctx.onConfirmLadderRemoval();
        expect(service.updateLibrary).toHaveBeenCalledTimes(1);
    });

    it('all resolutions: names the ones outside the plan, which the API would reject', async () => {
        const { ctx, service } = page([library({ resolutions: null, available_resolutions: ['720p', '360p'] })]);
        ctx.toggleResolution('360p');
        await ctx.onSave();
        expect(ctx.lockedResolutions).toEqual(['1080p']);
        expect(ctx.confirmLadderRemoval).toBe(false);
        expect(ctx.createNotificationError).toHaveBeenCalledTimes(1);

        ctx.toggleResolution('1080p');
        await ctx.onSave();
        expect(ctx.removedOptions).toEqual(['1080p', '360p']);
        await ctx.onConfirmLadderRemoval();
        expect(service.updateLibrary.mock.calls[0][1].resolutions).toBe('720p');
    });

    it('all resolutions: keeps one that is offered only since the page was opened', async () => {
        const { ctx, service } = page([library({ resolutions: null })]);
        ctx.toggleResolution('360p');
        service.getEncodings.mockResolvedValue({ data: { ...encodings, resolutions: [{ key: '1440p', label: '1440p' }, ...encodings.resolutions] } });
        await ctx.onSave();
        await ctx.onConfirmLadderRemoval();
        expect(service.updateLibrary.mock.calls[0][1].resolutions).toBe('1440p,1080p,720p');
    });

    it('does not save when the current state of the library cannot be read', async () => {
        const { ctx, service } = page();
        ctx.toggleResolution('360p');
        service.getLibraries.mockRejectedValue(new Error('x'));
        await ctx.onSave();
        expect(service.updateLibrary).not.toHaveBeenCalled();
        expect(ctx.createNotificationError).toHaveBeenCalled();
        expect(ctx.isSaving).toBe(false);
    });

    it('shows a library without stored resolutions as using all of them', async () => {
        const { ctx, service } = page([library({ resolutions: null })]);
        expect(ctx.selectedResolutions).toEqual(['1080p', '720p', '360p']);
        expect(ctx.ladderChanged).toBe(false);

        ctx.toggleResolution('360p');
        expect(ctx.removedOptions).toEqual(['360p']);
        await ctx.onSave();
        expect(service.updateLibrary).not.toHaveBeenCalled();
    });

    it('ticks all resolutions once the options arrive after the form', async () => {
        const { ctx } = page([library({ resolutions: null })], { encodings: { codecs: [], resolutions: [] } });
        expect(ctx.selectedResolutions).toEqual([]);
        await ctx.loadEncodings();

        expect(ctx.selectedResolutions).toEqual(['1080p', '720p', '360p']);
        expect(ctx.hasUnsavedChanges).toBe(false);
    });

    it('cannot save an empty selection, which the API reads as default or all', () => {
        const { ctx } = page();
        expect(ctx.canSave).toBe(true);
        ctx.toggleResolution('1080p');
        ctx.toggleResolution('720p');
        expect(ctx.canSave).toBe(false);
    });
});

describe('unsaved changes and numbers of the library page (#124)', () => {
    const two = () => [library(), library({ id: 'l2', name: 'Second' })];

    it('asks before another library replaces unsaved changes', () => {
        const { ctx } = page(two());
        ctx.formName = 'Changed';
        ctx.onSelectLibrary('l2');
        expect(ctx.selectedLibraryId).toBe('l1');
        expect(ctx.formName).toBe('Changed');

        ctx.onDiscardChanges();
        expect(ctx.selectedLibraryId).toBe('l2');
        expect(ctx.formName).toBe('Second');
        expect(ctx.pendingLeave).toBeNull();
    });

    it('asks before the form for a new library replaces them', () => {
        const { ctx } = page(two());
        ctx.formDescription = 'Changed';
        ctx.onNewLibrary();
        expect(ctx.mode).toBe('edit');
        ctx.onDiscardChanges();
        expect(ctx.mode).toBe('create');
    });

    it('switches at once without changes and ignores a cleared selection', () => {
        const { ctx } = page(two());
        ctx.onSelectLibrary(null);
        expect(ctx.selectedLibraryId).toBe('l1');
        ctx.onSelectLibrary('l2');
        expect(ctx.selectedLibraryId).toBe('l2');
    });

    it('refreshes the numbers and nothing else', async () => {
        const { ctx, service } = page();
        ctx.formName = 'Typing';
        service.getLibraries.mockResolvedValue({ data: [library({ name: 'Other', codec: 'h264', video_count: 5, storage_usage: 99 })] });
        await ctx.refreshLibraryNumbers();

        expect(ctx.libraries[0]).toEqual(library({ video_count: 5, storage_usage: 99 }));
        expect(ctx.formName).toBe('Typing');
    });
});
