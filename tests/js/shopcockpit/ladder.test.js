import { describe, expect, it } from 'vitest';
import {
    defaultKeys,
    isMediaManaged,
    ladderValue,
    optionDisabled,
    optionSelectable,
    splitKeys,
    toggleKey,
} from '../../../src/Resources/app/shopcockpit/src/ladder.ts';

const catalogue = [
    { key: 'h264', label: 'H.264' },
    { key: 'h265', label: 'H.265', available: false },
    { key: 'av1', label: 'AV1', access: 'addon' },
];

describe('splitKeys', () => {
    it('trims the keys and drops empty ones', () => {
        expect(splitKeys(' h264, ,av1 ')).toEqual(['h264', 'av1']);
    });

    it('reads a missing value as no selection', () => {
        expect(splitKeys(null)).toEqual([]);
        expect(splitKeys(undefined)).toEqual([]);
    });
});

describe('ladderValue', () => {
    it('stores the keys in catalogue order, whatever the order they were ticked in', () => {
        expect(ladderValue(catalogue, ['av1', 'h264'])).toBe('h264,av1');
    });

    it('appends keys the catalogue does not know', () => {
        expect(ladderValue(catalogue, ['legacy', 'av1'])).toBe('av1,legacy');
    });

    it('is empty without a selection', () => {
        expect(ladderValue(catalogue, [])).toBe('');
    });
});

describe('optionSelectable', () => {
    it('follows the library allowlist when it has one, over the available flag', () => {
        const library = { available_codecs: ['h265'] };

        expect(optionSelectable(catalogue[1], 'codecs', library)).toBe(true);
        expect(optionSelectable(catalogue[0], 'codecs', library)).toBe(false);
    });

    it('falls back to the available flag for an empty allowlist or no library', () => {
        expect(optionSelectable(catalogue[1], 'codecs', { available_codecs: [] })).toBe(false);
        expect(optionSelectable(catalogue[0], 'codecs', null)).toBe(true);
    });

    it('reads the allowlist of the group asked for', () => {
        const library = { available_codecs: ['h264'], available_resolutions: ['720p'] };

        expect(optionSelectable({ key: '720p' }, 'resolutions', library)).toBe(true);
        expect(optionSelectable({ key: '1080p' }, 'resolutions', library)).toBe(false);
    });
});

describe('optionDisabled', () => {
    it('locks every option of a delivery-only library, ticked ones too', () => {
        const library = { media_managed: false };

        expect(optionDisabled(catalogue[0], 'codecs', { library, selected: ['h264'] })).toBe(true);
    });

    it('keeps a ticked option enabled outside the allowlist, so it can be removed', () => {
        const library = { available_codecs: ['h264'] };

        expect(optionDisabled(catalogue[2], 'codecs', { library, selected: ['av1'] })).toBe(false);
        expect(optionDisabled(catalogue[2], 'codecs', { library, selected: [] })).toBe(true);
    });
});

describe('defaultKeys', () => {
    it('preselects the available options that are not add-ons', () => {
        const encodings = { codecs: catalogue, resolutions: [{ key: '720p' }, { key: '4k', access: 'addon' }] };

        expect(defaultKeys(encodings, 'codecs')).toEqual(['h264']);
        expect(defaultKeys(encodings, 'resolutions')).toEqual(['720p']);
    });
});

describe('toggleKey', () => {
    it('adds a missing key and removes a present one', () => {
        expect(toggleKey(['h264'], 'av1')).toEqual(['h264', 'av1']);
        expect(toggleKey(['h264', 'av1'], 'h264')).toEqual(['av1']);
    });
});

describe('isMediaManaged', () => {
    it('is false only when the library says so', () => {
        expect(isMediaManaged({ media_managed: false })).toBe(false);
        expect(isMediaManaged({})).toBe(true);
        expect(isMediaManaged(null)).toBe(true);
    });
});
