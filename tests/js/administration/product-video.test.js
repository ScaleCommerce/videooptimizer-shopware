import { describe, expect, it } from 'vitest';
import {
    FIELD,
    FIELD_LIBRARY,
    FIELD_POSITION,
    POSITION_LAST,
    positionChoices,
    productVideo,
    resolvePosition,
    resolveProductVideo,
    withProductVideo,
} from '../../../src/Resources/app/administration/src/helper/product-video.js';

describe('product video (#48)', () => {
    it('reads the video and library of a product', () => {
        expect(productVideo({ customFields: { [FIELD]: 'v1', [FIELD_LIBRARY]: 'l1' } })).toEqual({ uuid: 'v1', libraryId: 'l1', off: false });
    });

    it.each([[null], [undefined], [{}], [{ customFields: null }], [{ customFields: { [FIELD]: 5, [FIELD_LIBRARY]: '' } }]])('has no video for %j', (product) => {
        expect(productVideo(product)).toEqual({ uuid: null, libraryId: null, off: false });
    });

    it('sets the video and keeps other custom fields', () => {
        expect(withProductVideo({ other: 1 }, { uuid: 'v1', libraryId: 'l1' })).toEqual({ other: 1, [FIELD]: 'v1', [FIELD_LIBRARY]: 'l1', [FIELD_POSITION]: 0 });
        expect(withProductVideo(null, { uuid: 'v1' })).toEqual({ [FIELD]: 'v1', [FIELD_LIBRARY]: null, [FIELD_POSITION]: 0 });
    });

    it('clears with null so the save overwrites the stored value', () => {
        expect(withProductVideo({ other: 1, [FIELD]: 'v1' }, {})).toEqual({ other: 1, [FIELD]: null, [FIELD_LIBRARY]: null, [FIELD_POSITION]: null });
    });

    it('keeps the library when only the video is cleared (library change)', () => {
        expect(withProductVideo({}, { uuid: null, libraryId: 'l2' })).toEqual({ [FIELD]: null, [FIELD_LIBRARY]: 'l2', [FIELD_POSITION]: null });
    });
});

describe('product video per language (#61)', () => {
    const base = (own, extra = {}) => ({ customFields: own, ...extra });
    const none = { uuid: null, libraryId: null, source: null, off: false, ownOff: false };

    it('shows the own value of the language', () => {
        expect(resolveProductVideo(base({ [FIELD]: 'own', [FIELD_LIBRARY]: 'l1' }), null, { product: { [FIELD]: 'default' } })).toEqual({ uuid: 'own', libraryId: 'l1', source: 'own', off: false, ownOff: false });
    });

    it('shows the default language\'s video, marked as such, when the language has none', () => {
        expect(resolveProductVideo(base({}), null, { product: { [FIELD]: 'default', [FIELD_LIBRARY]: 'l1' } })).toEqual({ uuid: 'default', libraryId: 'l1', source: 'language', off: false, ownOff: false });
        expect(resolveProductVideo(base(null), null, { product: { [FIELD]: 'default' } }).source).toBe('language');
    });

    it('has no language step without the default language\'s fields (the default language itself)', () => {
        expect(resolveProductVideo(base({}), null, null)).toEqual(none);
    });

    it('is off when the language stores an empty string, whatever the default language shows', () => {
        expect(resolveProductVideo(base({ [FIELD]: '' }), null, { product: { [FIELD]: 'default' } })).toEqual({ uuid: null, libraryId: null, source: null, off: true, ownOff: true });
    });

    it('follows the edit of the card at once: remove and inherit-again recompute from the own value only', () => {
        const defaults = { product: { [FIELD]: 'default' } };
        const product = base({ [FIELD]: 'own' });
        product.customFields = withProductVideo(product.customFields, {});
        expect(resolveProductVideo(product, null, defaults).source).toBe('language');

        product.customFields = withProductVideo(product.customFields, { off: true });
        expect(resolveProductVideo(product, null, defaults).ownOff).toBe(true);
        product.customFields = withProductVideo(product.customFields, {});
        expect(resolveProductVideo(product, null, defaults)).toMatchObject({ uuid: 'default', ownOff: false, off: false });

        // The default language: removing the own value leaves nothing.
        expect(resolveProductVideo(base({ [FIELD]: null }), null, null).uuid).toBeNull();
    });

    it('resolves a variant along the DAL chain: own, main (current language), own default, main default', () => {
        const parent = base({ [FIELD]: 'main' });
        const defaults = { product: { [FIELD]: 'variant-default' }, parent: { [FIELD]: 'main-default' } };
        const variant = (own) => base(own, { parentId: 'p' });

        expect(resolveProductVideo(variant({ [FIELD]: 'v' }), parent, defaults).uuid).toBe('v');
        // The main product's value in the current language beats the variant's default-language value.
        expect(resolveProductVideo(variant({}), parent, defaults)).toMatchObject({ uuid: 'main', source: 'parent' });
        expect(resolveProductVideo(variant({}), base({}), defaults)).toMatchObject({ uuid: 'variant-default', source: 'language' });
        expect(resolveProductVideo(variant({}), base({}), { parent: { [FIELD]: 'main-default' } })).toMatchObject({ uuid: 'main-default', source: 'language' });
        // An empty string ends the chain, a missing value does not.
        expect(resolveProductVideo(variant({ [FIELD]: '' }), parent, defaults).off).toBe(true);
        expect(resolveProductVideo(variant({}), base({ [FIELD]: '' }), defaults).off).toBe(true);
        // Without a parentId the parent is not consulted.
        expect(resolveProductVideo(base({}), parent, null).uuid).toBeNull();
    });

    it('has nothing without any value', () => {
        expect(resolveProductVideo(base({}))).toEqual(none);
        expect(resolveProductVideo(null)).toEqual(none);
    });

    it('stores "off" as an empty string and keeps the library', () => {
        expect(withProductVideo({ other: 1 }, { off: true, libraryId: 'l1' })).toEqual({ other: 1, [FIELD]: '', [FIELD_LIBRARY]: 'l1', [FIELD_POSITION]: null });
        expect(withProductVideo({}, {})[FIELD]).toBeNull();
    });
});

describe('position of the product video in the gallery (#122)', () => {
    const at = (position, extra = {}) => ({ customFields: { [FIELD_POSITION]: position }, ...extra });

    it('is last without a stored or with an unusable value', () => {
        for (const value of [undefined, null, '', 0, -1, 1.5, 'x']) {
            expect(resolvePosition(at(value))).toBe(POSITION_LAST);
        }
        expect(resolvePosition(at(2))).toBe(2);
        expect(resolvePosition(at('2'))).toBe(2);
    });

    it('is inherited like every custom field, and an own "last" wins over an inherited position', () => {
        const variant = (position) => at(position, { parentId: 'p' });
        expect(resolvePosition(variant(null), at(1))).toBe(1);
        expect(resolvePosition(variant(0), at(1))).toBe(POSITION_LAST);
        expect(resolvePosition(at(null), null, { product: { [FIELD_POSITION]: 3 } })).toBe(3);
        expect(resolvePosition(variant(null), at(2), { product: { [FIELD_POSITION]: 3 } })).toBe(2);
    });

    it('is stored only together with a video', () => {
        expect(withProductVideo({}, { uuid: 'v1', position: 1 })[FIELD_POSITION]).toBe(1);
        expect(withProductVideo({ [FIELD_POSITION]: 1 }, { position: 2 })[FIELD_POSITION]).toBeNull();
        expect(withProductVideo({ [FIELD_POSITION]: 1 }, { off: true })[FIELD_POSITION]).toBeNull();
    });

    it('offers last, first and the places between the images, and keeps a stored one beyond them', () => {
        expect(positionChoices(0)).toEqual([0]);
        expect(positionChoices(1)).toEqual([0, 1]);
        expect(positionChoices(3, 2)).toEqual([0, 1, 2, 3]);
        expect(positionChoices(2, 5)).toEqual([0, 1, 2, 5]);
    });
});
