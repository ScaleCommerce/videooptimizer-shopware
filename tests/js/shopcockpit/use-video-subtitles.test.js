import { beforeEach, describe, expect, it, vi } from 'vitest';
// `vue` resolves to tests/js/stubs/vue.js (vitest.config.js).
import { unmount } from 'vue';
import { messages } from '../../../src/Resources/app/shopcockpit/src/messages.ts';
import { useVideoSubtitles } from '../../../src/Resources/app/shopcockpit/src/useVideoSubtitles.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const german = { code: 'de', label: 'Deutsch', video_count: 1 };
const english = { code: 'en', label: 'English', video_count: 0 };
const subtitleDe = { language: 'de', kind: 'subtitles', cue_count: 12, is_default: true, origin: 'upload' };
const vtt = (size = 10) => new File(['x'.repeat(size)], 'clip.vtt', { type: 'text/vtt' });

function setup({ canUpdate = true, subtitles = [subtitleDe], languages = [german, english] } = {}) {
    const ctx = {
        i18n: { t: (key) => messages.de[key] ?? key },
        acl: { can: () => canUpdate },
        notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
        download: vi.fn(),
    };
    const api = {
        getSubtitles: vi.fn(async () => subtitles),
        getSubtitleLanguages: vi.fn(async () => languages),
        uploadSubtitle: vi.fn(async () => ({ skipped_cues: 0 })),
        downloadSubtitle: vi.fn(async () => new Blob(['WEBVTT'], { type: 'text/vtt' })),
        deleteSubtitle: vi.fn(async () => undefined),
    };
    const list = useVideoSubtitles(ctx, api, 'v-1');
    return { ctx, api, list };
}

const apiError = (status, detail) => Object.assign(new Error('API'), { statusCode: status, body: { errors: [{ detail }] } });

beforeEach(() => {
    unmount();
});

describe('useVideoSubtitles', () => {
    it('loads the subtitles and languages and preselects the first language', async () => {
        const { list } = setup();
        await settle();

        expect(list.subtitles.value).toEqual([subtitleDe]);
        expect(list.language.value).toBe('de');
        expect(list.options.value).toEqual([
            { value: 'de', label: 'Deutsch (de)', replaces: true },
            { value: 'en', label: 'English (en)', replaces: false },
        ]);
        expect(list.replaces.value).toBe(true);
        expect(list.languageLabel('de')).toBe('Deutsch');
        expect(list.languageLabel('fr')).toBe('fr');
    });

    it('refuses a file that is no .vtt or .srt, or larger than 2 MB', async () => {
        const { list, ctx } = setup();
        await settle();

        list.chooseFile(new File(['x'], 'clip.txt'));
        expect(ctx.notify.error).toHaveBeenLastCalledWith(messages.de['scalecommerce-vo.subtitles.fileInvalid_type']);
        expect(list.file.value).toBeNull();

        list.chooseFile(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.srt'));
        expect(ctx.notify.error).toHaveBeenLastCalledWith(messages.de['scalecommerce-vo.subtitles.fileInvalid_size']);
        expect(list.canUpload.value).toBe(false);
    });

    it('uploads with language, kind and the default flag, then resets the form and reloads', async () => {
        const { list, api, ctx } = setup();
        await settle();
        const file = vtt();

        list.chooseFile(file);
        list.language.value = 'en';
        list.kind.value = 'captions';
        list.isDefault.value = true;
        await list.upload();

        expect(api.uploadSubtitle).toHaveBeenCalledWith('v-1', { file, language: 'en', kind: 'captions', isDefault: true });
        expect(ctx.notify.success).toHaveBeenCalledWith(messages.de['scalecommerce-vo.subtitles.uploaded']);
        expect(list.file.value).toBeNull();
        expect(list.isDefault.value).toBe(false);
        expect(api.getSubtitles).toHaveBeenCalledTimes(2);
    });

    it('names skipped cues in the success message', async () => {
        const { list, api, ctx } = setup();
        await settle();
        api.uploadSubtitle.mockResolvedValue({ skipped_cues: 1 });

        list.chooseFile(vtt());
        await list.upload();

        expect(ctx.notify.success).toHaveBeenCalledWith('Untertitel hochgeladen; 1 fehlerhafte Zeile wurde übersprungen.');
    });

    it('keeps the file and shows the reason next to the form when the upload fails', async () => {
        const { list, api, ctx } = setup();
        await settle();
        api.uploadSubtitle.mockRejectedValue(apiError(422, 'The file is not valid WebVTT.'));
        const file = vtt();

        list.chooseFile(file);
        await list.upload();

        expect(list.uploadError.value).toBe('The file is not valid WebVTT.');
        expect(ctx.notify.error).toHaveBeenCalledWith('The file is not valid WebVTT.');
        expect(list.file.value).toBe(file);
        expect(list.isUploading.value).toBe(false);

        list.chooseFile(vtt(20));
        expect(list.uploadError.value).toBe('');
    });

    it('downloads the subtitle as {uuid}-{lang}.vtt', async () => {
        const { list, api, ctx } = setup();
        await settle();

        await list.download(subtitleDe);

        expect(api.downloadSubtitle).toHaveBeenCalledWith('v-1', 'de');
        expect(ctx.download).toHaveBeenCalledWith(expect.any(Blob), 'v-1-de.vtt');
    });

    it('shows the API reason when the download fails', async () => {
        const { list, api, ctx } = setup();
        await settle();
        api.downloadSubtitle.mockRejectedValue(apiError(404, 'Subtitle not found.'));

        await list.download(subtitleDe);

        expect(ctx.notify.error).toHaveBeenCalledWith('Subtitle not found.');
        expect(ctx.download).not.toHaveBeenCalled();
    });

    it('deletes the confirmed subtitle once and reloads, also after a refusal', async () => {
        const { list, api, ctx } = setup();
        await settle();
        let finish;
        api.deleteSubtitle.mockImplementation(() => new Promise((resolve, reject) => (finish = () => reject(apiError(404, 'Gone.')))));

        list.deleteTarget.value = subtitleDe;
        const first = list.confirmDelete();
        list.deleteTarget.value = subtitleDe;
        await list.confirmDelete();
        finish();
        await first;

        expect(api.deleteSubtitle).toHaveBeenCalledTimes(1);
        expect(ctx.notify.error).toHaveBeenCalledWith('Gone.');
        expect(api.getSubtitles).toHaveBeenCalledTimes(2);
    });

    it('offers no upload and no delete without the editor role', async () => {
        const { list, api } = setup({ canUpdate: false });
        await settle();

        list.chooseFile(vtt());
        await list.upload();
        list.deleteTarget.value = subtitleDe;
        await list.confirmDelete();

        expect(api.uploadSubtitle).not.toHaveBeenCalled();
        expect(api.deleteSubtitle).not.toHaveBeenCalled();
    });

    it('has no language to preselect when the organization has none', async () => {
        const { list } = setup({ subtitles: [], languages: [] });
        await settle();

        expect(list.language.value).toBeNull();
        expect(list.options.value).toEqual([]);
    });
});
