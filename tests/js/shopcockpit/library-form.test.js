import { describe, expect, it } from 'vitest';
import {
    createPayload,
    errorDetail,
    formFromLibrary,
    ladderChanged,
    libraryMeta,
    qualityChanged,
    updatePayload,
} from '../../../src/Resources/app/shopcockpit/src/libraryForm.ts';

const encodings = {
    codecs: [{ key: 'h264' }, { key: 'av1' }],
    resolutions: [{ key: '720p' }, { key: '1080p' }],
};

const library = {
    id: 'lib-1',
    name: 'Shop',
    description: 'Main',
    video_count: 3,
    storage_usage: 2048,
    created_at: '2026-12-01T10:00:00Z',
    codec: 'av1,h264',
    resolutions: '1080p',
    encoding_quality: 'quality',
};

function form(overrides = {}) {
    return { ...formFromLibrary(library), ...overrides };
}

describe('formFromLibrary', () => {
    it('opens the stored values', () => {
        expect(formFromLibrary(library)).toEqual({
            name: 'Shop',
            description: 'Main',
            codecs: ['av1', 'h264'],
            resolutions: ['1080p'],
            quality: 'quality',
        });
    });

    it('reads a library stored without a quality as performance', () => {
        expect(formFromLibrary({ ...library, encoding_quality: null }).quality).toBe('performance');
    });

    it('is empty without a library', () => {
        expect(formFromLibrary(null)).toEqual({
            name: '',
            description: '',
            codecs: [],
            resolutions: [],
            quality: 'performance',
        });
    });
});

describe('createPayload', () => {
    it('trims, orders the ladder and sends the quality', () => {
        const payload = createPayload(
            { name: ' New ', description: ' Text ', codecs: ['av1', 'h264'], resolutions: ['720p'], quality: 'quality' },
            encodings
        );

        expect(payload).toEqual({
            name: 'New',
            description: 'Text',
            codec: 'h264,av1',
            resolutions: '720p',
            encoding_quality: 'quality',
        });
    });

    it('leaves out an empty description and an empty ladder, so the API applies its defaults', () => {
        const payload = createPayload(
            { name: 'New', description: ' ', codecs: [], resolutions: [], quality: 'performance' },
            encodings
        );

        expect(payload).toEqual({ name: 'New', encoding_quality: 'performance' });
    });
});

describe('updatePayload', () => {
    it('sends the quality only when it changed', () => {
        expect(updatePayload(form(), encodings, library)).not.toHaveProperty('encoding_quality');
        expect(updatePayload(form({ quality: 'performance' }), encodings, library).encoding_quality).toBe('performance');
    });

    it('always sends description and ladder, an emptied description too', () => {
        expect(updatePayload(form({ description: '' }), encodings, library)).toEqual({
            name: 'Shop',
            description: '',
            codec: 'h264,av1',
            resolutions: '1080p',
        });
    });
});

describe('qualityChanged', () => {
    it('compares with the stored quality, performance when none is stored', () => {
        expect(qualityChanged(form(), library)).toBe(false);
        expect(qualityChanged(form({ quality: 'performance' }), { ...library, encoding_quality: null })).toBe(false);
        expect(qualityChanged(form({ quality: 'performance' }), library)).toBe(true);
    });

    it('is false while creating', () => {
        expect(qualityChanged(form(), null)).toBe(false);
    });
});

describe('ladderChanged', () => {
    it('does not take another order for a change', () => {
        expect(ladderChanged(form({ codecs: ['h264', 'av1'] }), encodings, library)).toBe(false);
    });

    it('sees a ticked or removed option', () => {
        expect(ladderChanged(form({ codecs: ['h264'] }), encodings, library)).toBe(true);
        expect(ladderChanged(form({ resolutions: ['720p', '1080p'] }), encodings, library)).toBe(true);
    });

    it('is false while creating', () => {
        expect(ladderChanged(form(), encodings, null)).toBe(false);
    });
});

describe('libraryMeta', () => {
    const texts = {
        videos: 'videos',
        since: 'since',
        fileSize: (bytes) => `${bytes} B`,
        date: () => '01.12.2026',
    };

    it('joins count, storage and creation date', () => {
        expect(libraryMeta(library, texts)).toBe('3 videos · 2048 B · since 01.12.2026');
    });

    it('leaves the date out when there is none and shows an unreadable one as it is', () => {
        expect(libraryMeta({ ...library, created_at: null }, texts)).toBe('3 videos · 2048 B');
        expect(libraryMeta({ ...library, created_at: 'soon' }, texts)).toBe('3 videos · 2048 B · since soon');
    });

    it('counts a missing storage usage as zero', () => {
        expect(libraryMeta({ ...library, storage_usage: undefined, created_at: null }, texts)).toBe('3 videos · 0 B');
    });
});

describe('errorDetail', () => {
    const shopcockpitError = (statusCode, body) => Object.assign(new Error('HTTP error'), { statusCode, body });

    it('shows the reason the API gave', () => {
        expect(errorDetail(shopcockpitError(400, { errors: [{ detail: 'Name taken' }] }), 'Failed')).toBe('Name taken');
    });

    it('falls back without one', () => {
        expect(errorDetail(shopcockpitError(504, { message: 'Upstream request timed out' }), 'Failed')).toBe('Failed');
        expect(errorDetail(new TypeError('Failed to fetch'), 'Failed')).toBe('Failed');
        expect(errorDetail(shopcockpitError(400, { errors: [{ detail: '' }] }), 'Failed')).toBe('Failed');
    });
});
