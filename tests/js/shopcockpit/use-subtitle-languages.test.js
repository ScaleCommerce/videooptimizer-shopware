import { beforeEach, describe, expect, it, vi } from 'vitest';
// `vue` resolves to tests/js/stubs/vue.js (vitest.config.js).
import { unmount } from 'vue';
import { messages } from '../../../src/Resources/app/shopcockpit/src/messages.ts';
import { useSubtitleLanguages } from '../../../src/Resources/app/shopcockpit/src/useSubtitleLanguages.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const german = { code: 'de', label: 'Deutsch', video_count: 2 };
const english = { code: 'en', label: 'English', video_count: 0 };

function setup({ roles = ['scalecommerce_vo.editor', 'scalecommerce_vo.deleter'], loadError = null } = {}) {
    const ctx = {
        i18n: { t: (key) => messages.de[key] ?? key },
        acl: { can: (privilege) => roles.includes(privilege) },
        notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
    };
    const api = {
        getSubtitleLanguages: vi.fn(async () => {
            if (loadError) {
                throw loadError;
            }
            return [german, english];
        }),
        createSubtitleLanguage: vi.fn(async (payload) => ({ ...payload, video_count: 0 })),
        deleteSubtitleLanguage: vi.fn(async () => undefined),
    };
    const list = useSubtitleLanguages(ctx, api);
    return { ctx, api, list };
}

const apiError = (status, error) => Object.assign(new Error('API'), { statusCode: status, body: { errors: [error] } });

beforeEach(() => {
    unmount();
});

describe('useSubtitleLanguages', () => {
    it('loads the languages in the order of the player menu', async () => {
        const { list } = setup();
        await settle();

        expect(list.languages.value.map((language) => language.code)).toEqual(['de', 'en']);
        expect(list.isLoading.value).toBe(false);
        expect(list.loadError.value).toBeNull();
    });

    it('keeps the reason when the list cannot be loaded, for the API notice', async () => {
        const error = apiError(401, { code: 'SCALECOMMERCE_VO__API_TOKEN_MISSING' });
        const { list, ctx } = setup({ loadError: error });
        await settle();

        expect(list.loadError.value).toBe(error);
        expect(list.languages.value).toEqual([]);
        expect(ctx.notify.error).not.toHaveBeenCalled();
    });

    it('adds a language with its trimmed code and label, then reloads', async () => {
        const { list, api } = setup();
        await settle();

        list.code.value = ' de-x-simple ';
        list.label.value = ' Einfache Sprache ';
        await list.add();

        expect(api.createSubtitleLanguage).toHaveBeenCalledWith({ code: 'de-x-simple', label: 'Einfache Sprache' });
        expect(api.getSubtitleLanguages).toHaveBeenCalledTimes(2);
        expect(list.code.value).toBe('');
        expect(list.label.value).toBe('');
    });

    it('leaves an empty label out and needs a code', async () => {
        const { list, api } = setup();
        await settle();

        expect(list.canAdd.value).toBe(false);
        list.code.value = 'fr';
        list.label.value = '  ';
        await list.add();

        expect(api.createSubtitleLanguage).toHaveBeenCalledWith({ code: 'fr' });
    });

    it('keeps the input and shows the API reason when adding fails', async () => {
        const { list, api, ctx } = setup();
        await settle();
        api.createSubtitleLanguage.mockRejectedValue(apiError(422, { detail: 'Invalid language code.' }));

        list.code.value = 'not a code';
        await list.add();

        expect(ctx.notify.error).toHaveBeenCalledWith('Invalid language code.');
        expect(list.code.value).toBe('not a code');
        expect(list.isSaving.value).toBe(false);
    });

    it('deletes the confirmed language and reloads', async () => {
        const { list, api } = setup();
        await settle();

        list.deleteTarget.value = english;
        await list.confirmDelete();

        expect(api.deleteSubtitleLanguage).toHaveBeenCalledWith('en');
        expect(api.getSubtitleLanguages).toHaveBeenCalledTimes(2);
        expect(list.deleteTarget.value).toBeNull();
    });

    it('names how many videos still use a language the API refused to delete', async () => {
        const { list, api, ctx } = setup();
        await settle();
        api.deleteSubtitleLanguage.mockRejectedValue(apiError(409, { code: 'SCALECOMMERCE_VO__SUBTITLE_LANGUAGE_IN_USE', meta: { videos: 1 } }));

        list.deleteTarget.value = german;
        await list.confirmDelete();

        expect(ctx.notify.error).toHaveBeenCalledWith('1 Video hat noch einen Untertitel in de. Lösche diesen Untertitel zuerst.');
    });

    it('needs the editor role to add and the deleter role to delete', async () => {
        const { list, api } = setup({ roles: [] });
        await settle();

        list.code.value = 'fr';
        await list.add();
        list.deleteTarget.value = english;
        await list.confirmDelete();

        expect(list.canUpdate.value).toBe(false);
        expect(list.canDelete.value).toBe(false);
        expect(api.createSubtitleLanguage).not.toHaveBeenCalled();
        expect(api.deleteSubtitleLanguage).not.toHaveBeenCalled();
    });
});
