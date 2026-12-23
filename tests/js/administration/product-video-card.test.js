import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadComponent } from './support/load-component.js';
import { FIELD, FIELD_LIBRARY, FIELD_POSITION } from '../../../src/Resources/app/administration/src/helper/product-video.js';

const read = (path) => readFileSync(fileURLToPath(new URL('../../../src/Resources/app/administration/src/' + path, import.meta.url)), 'utf8');

let card;
let gallery;
beforeAll(async () => {
    card = await loadComponent(() => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-product-video-card/index.js'));
    gallery = await loadComponent(() => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-video-gallery/index.js'));
});

const acl = (...granted) => ({ can: (privilege) => granted.includes(privilege) });

/** A `this` for the card with its computed properties evaluated against the given product. */
function cardContext({ privileges = ['product.editor'], product, parentProduct = null, languageId = 'de', systemLanguageId = 'en' }) {
    globalThis.Shopware.Context = { api: { languageId, systemLanguageId } };
    const ctx = card.context({ acl: acl(...privileges), product, parentProduct });
    for (const [name, getter] of Object.entries(card.definition.computed)) {
        Object.defineProperty(ctx, name, { get: () => getter.call(ctx), configurable: true });
    }
    return ctx;
}

describe('product video card permissions (#62)', () => {
    it('is only rendered with the VideoOptimizer viewer permission', () => {
        const twig = read('module/sw-product/view/sw-product-detail-base/sw-product-detail-base.html.twig');

        expect(twig).toContain(`acl.can('scalecommerce_vo.viewer')`);
        expect(twig).toContain('<scalecommerce-vo-product-video-card');
    });

    it('does not touch the product draft without product.editor', () => {
        const product = { customFields: { other: 1 } };
        const ctx = cardContext({ privileges: ['scalecommerce_vo.viewer', 'product.viewer'], product });

        ctx.onVideoSelect('v1');
        ctx.onLibraryChange('l1');
        ctx.onRemove();
        ctx.onTurnOff();

        expect(product.customFields).toEqual({ other: 1 });
    });

    it('writes the choice with product.editor', () => {
        const product = { customFields: {} };
        const ctx = cardContext({ product });

        ctx.onLibraryChange('l1');
        ctx.onVideoSelect('v1');

        expect(product.customFields).toEqual({ [FIELD]: 'v1', [FIELD_LIBRARY]: 'l1', [FIELD_POSITION]: 0 });
    });

    it('passes the read-only state to the gallery', () => {
        expect(read('component/scalecommerce-vo-product-video-card/scalecommerce-vo-product-video-card.html.twig')).toContain(':readonly="!canEdit"');
    });
});

describe('read-only gallery (#62)', () => {
    it('emits no selection and offers no upload when read-only', () => {
        const ctx = gallery.context({ mode: 'select', readonly: true, acl: acl('scalecommerce_vo.viewer', 'scalecommerce_vo.creator') });

        ctx.onSelect({ uuid: 'v1', status: 'ready' });

        expect(ctx.$emit).not.toHaveBeenCalled();
        expect(gallery.definition.computed.canCreate.call(ctx)).toBe(false);
    });

    it('still emits the selection and offers the upload when it may be changed', () => {
        const ctx = gallery.context({ mode: 'select', readonly: false, acl: acl('scalecommerce_vo.viewer', 'scalecommerce_vo.creator') });

        ctx.onSelect({ uuid: 'v1', status: 'ready' });

        expect(ctx.$emit).toHaveBeenCalledWith('select', 'v1');
        expect(gallery.definition.computed.canCreate.call(ctx)).toBe(true);
    });

    it('disables the title buttons of the selection grid when read-only', () => {
        const select = read('component/scalecommerce-vo-video-gallery/scalecommerce-vo-video-gallery.html.twig');

        expect(select.slice(select.indexOf('scalecommerce_vo_video_gallery_select'))).toContain(`:disabled="video.status !== 'ready' || readonly"`);
    });
});

describe('product video card per language (#61)', () => {
    const product = (own, extra = {}) => ({ customFields: own, ...extra });
    const cardWith = (target, defaultFields, extra = {}) => {
        const ctx = cardContext({ product: target, ...extra });
        ctx.defaultFields = defaultFields;
        return ctx;
    };

    it('marks a video that shows through from the default language and offers "Off for this language"', () => {
        const ctx = cardWith(product({}), { product: { [FIELD]: 'default', [FIELD_LIBRARY]: 'l1' }, parent: null });

        expect(ctx.isFromDefaultLanguage).toBe(true);
        expect(ctx.shown.uuid).toBe('default');
        expect(ctx.selectedLibraryId).toBe('l1');
        expect(ctx.canTurnOff).toBe(true);
    });

    it('keeps the library select on the own library while a video is inherited', () => {
        const ctx = cardWith(product({ [FIELD_LIBRARY]: 'mine' }), { product: { [FIELD]: 'default', [FIELD_LIBRARY]: 'other' }, parent: null });

        expect(ctx.selectedLibraryId).toBe('mine');
    });

    it('switches off with an empty string, which the language merge keeps', () => {
        const target = product({});
        const ctx = cardWith(target, { product: { [FIELD]: 'default', [FIELD_LIBRARY]: 'l1' }, parent: null });

        ctx.onTurnOff();

        expect(target.customFields).toEqual({ [FIELD]: '', [FIELD_LIBRARY]: null, [FIELD_POSITION]: null });
        expect(ctx.isOwnOff).toBe(true);
    });

    it('shows the right state after "inherit again" and after "Remove", without saving first', () => {
        const target = product({ [FIELD]: '' });
        const ctx = cardWith(target, { product: { [FIELD]: 'default' }, parent: null });
        expect(ctx.isOff).toBe(true);
        expect(ctx.canTurnOff).toBe(false);

        ctx.onRemove();
        expect(target.customFields[FIELD]).toBeNull();
        expect(ctx.isOff).toBe(false);
        expect(ctx.isFromDefaultLanguage).toBe(true);
        expect(ctx.shown.uuid).toBe('default');

        const own = product({ [FIELD]: 'mine' });
        const second = cardWith(own, { product: { [FIELD]: 'default' }, parent: null });
        second.onRemove();
        expect(second.shown.uuid).toBe('default');
        expect(second.isFromDefaultLanguage).toBe(true);
    });

    it('has no language step in the default language: removing the own video leaves none', () => {
        const target = product({ [FIELD]: 'v1' });
        const ctx = cardWith(target, { product: { [FIELD]: 'v1' }, parent: null }, { languageId: 'en', systemLanguageId: 'en' });
        expect(ctx.canTurnOff).toBe(false);

        ctx.onRemove();

        expect(ctx.shown.uuid).toBeNull();
        expect(ctx.isFromDefaultLanguage).toBe(false);
    });
});

describe('product video card leftovers (#69)', () => {
    it('follows the whole language chain, nearest first', () => {
        const chain = [
            { product: { [FIELD]: 'de-de' }, parent: null },
            { product: { [FIELD]: 'en' }, parent: null },
        ];
        const ctx = cardContext({ product: { customFields: {} }, languageId: 'de-ch' });

        expect(card.definition.computed.shown.call({ ...ctx, product: { customFields: {} }, parentProduct: null, isDefaultLanguage: false, defaultFields: chain }).uuid).toBe('de-de');
    });

    it('stores the library only together with a video', () => {
        const product = { customFields: {} };
        const ctx = cardContext({ product });

        ctx.onLibraryChange('l2');
        expect(product.customFields).toEqual({});

        ctx.onVideoSelect('v1');
        expect(product.customFields).toEqual({ [FIELD]: 'v1', [FIELD_LIBRARY]: 'l2', [FIELD_POSITION]: 0 });
    });
});

describe('product video card position (#122)', () => {
    it('changes the position of the own video and keeps it when another video is chosen', () => {
        const product = { customFields: { [FIELD]: 'v1', [FIELD_LIBRARY]: 'l1' }, media: [{}, {}] };
        const ctx = cardContext({ product });
        expect(ctx.position).toBe(0);
        expect(ctx.positionOptions.map((option) => option.value)).toEqual([0, 1, 2]);

        ctx.onPositionChange(1);
        expect(product.customFields).toEqual({ [FIELD]: 'v1', [FIELD_LIBRARY]: 'l1', [FIELD_POSITION]: 1 });

        ctx.onVideoSelect('v2');
        expect(product.customFields).toMatchObject({ [FIELD]: 'v2', [FIELD_POSITION]: 1 });
    });

    it('does not store a position for an inherited video or without product.editor', () => {
        const parentProduct = { customFields: { [FIELD]: 'v1', [FIELD_POSITION]: 1 }, media: [{}, {}, {}] };
        const variant = { parentId: 'p', customFields: null, media: [] };
        const ctx = cardContext({ product: variant, parentProduct });
        expect(ctx.position).toBe(1);
        expect(ctx.positionOptions).toHaveLength(4);
        ctx.onPositionChange(2);
        expect(variant.customFields).toBeNull();

        const product = { customFields: { [FIELD]: 'v1' } };
        cardContext({ privileges: [], product }).onPositionChange(1);
        expect(product.customFields).toEqual({ [FIELD]: 'v1' });
    });
});
