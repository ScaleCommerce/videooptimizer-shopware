import { describe, expect, it, vi } from 'vitest';
import { createVoApi } from '../../../src/Resources/app/shopcockpit/src/api.ts';

function client(answer = { data: { skipped_cues: 0 } }) {
    const shopware = { action: vi.fn(async () => answer) };
    return { shopware, api: createVoApi(shopware) };
}

describe('createVoApi uploadSubtitle', () => {
    const file = new File(['WEBVTT'], 'clip.vtt', { type: 'text/vtt' });

    it('posts the file and language as multipart, as the administration does', async () => {
        const { shopware, api } = client();

        await api.uploadSubtitle('v-1', { file, language: 'de', kind: null, isDefault: false });

        const [path, form, options] = shopware.action.mock.calls[0];
        expect(path).toBe('_action/scalecommerce-vo/videos/v-1/subtitles');
        expect(options).toEqual({ method: 'POST' });
        expect(form).toBeInstanceOf(FormData);
        expect([...form.keys()]).toEqual(['file', 'language']);
        expect(form.get('language')).toBe('de');
    });

    it('adds the kind when one is chosen and the default flag only when ticked', async () => {
        const { shopware, api } = client();

        await api.uploadSubtitle('v-1', { file, language: 'en', kind: 'captions', isDefault: true });

        const form = shopware.action.mock.calls[0][1];
        expect(form.get('kind')).toBe('captions');
        expect(form.get('is_default')).toBe('true');
    });

    it('answers the skipped cues', async () => {
        const { api } = client({ data: { skipped_cues: 3 } });

        await expect(api.uploadSubtitle('v-1', { file, language: 'de', kind: null, isDefault: false })).resolves.toEqual({ skipped_cues: 3 });
    });
});

describe('createVoApi downloadSubtitle', () => {
    it('asks for the file as blob with the language encoded', async () => {
        const blob = new Blob(['WEBVTT']);
        const { shopware, api } = client(blob);

        await expect(api.downloadSubtitle('v-1', 'de-x-simple')).resolves.toBe(blob);
        expect(shopware.action).toHaveBeenCalledWith('_action/scalecommerce-vo/videos/v-1/subtitles/de-x-simple', undefined, {
            method: 'GET',
            responseType: 'blob',
        });
    });
});
