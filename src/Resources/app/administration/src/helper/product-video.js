// The video of a product lives in two custom fields (no entity, no migration); the storefront reads
// them from the translated custom fields (merged along the language chain), where variants inherit the
// main product's. An empty string in the video field switches the video off for that language: the
// language merge skips `null` (the default language's value shows through) but not an empty string.
export const FIELD = 'scalecommerce_vo_product_video';
export const FIELD_LIBRARY = 'scalecommerce_vo_product_video_library';

function readFields(fields) {
    fields = fields ?? {};
    return {
        uuid:
            typeof fields[FIELD] === 'string' && fields[FIELD]
                ? fields[FIELD]
                : null,
        libraryId:
            typeof fields[FIELD_LIBRARY] === 'string' && fields[FIELD_LIBRARY]
                ? fields[FIELD_LIBRARY]
                : null,
        // Switched off on purpose (stored as an empty string).
        off: fields[FIELD] === '',
    };
}

/** The chosen video and library the product itself stores for the current language (empty values when none). */
export function productVideo(product) {
    return readFields(product?.customFields);
}

/**
 * The video the storefront shows for the current language, and where it comes from. The storefront
 * reads the language chain merged field by field (`null` is skipped, an empty string wins); for a
 * variant the order is: own value of the current language, the main product's value of the current
 * language, the variant's value in the default language, the main product's in the default language.
 * The administration only holds the current language's values (`customFields`), so the default
 * language's come in as `defaults` ({product, parent}: their custom fields in the default language;
 * leave them out in the default language itself, where there is no such step).
 *
 * `off` is true when an empty string ends the chain; `ownOff` when it is the product's own.
 *
 * @returns {{uuid: ?string, libraryId: ?string, source: ?('own'|'parent'|'language'), off: boolean, ownOff: boolean}}
 */
export function resolveProductVideo(
    product,
    parentProduct = null,
    defaults = null
) {
    const hasParent = !!product?.parentId && !!parentProduct;
    // One entry per language further along the chain (parent languages, then the system language);
    // a single object is the default language alone.
    const chain = Array.isArray(defaults)
        ? defaults
        : defaults
          ? [defaults]
          : [];
    const steps = [
        ['own', product?.customFields],
        ...(hasParent ? [['parent', parentProduct.customFields]] : []),
        ...chain.flatMap((fallback) => [
            ...(fallback?.product ? [['language', fallback.product]] : []),
            ...(hasParent && fallback?.parent
                ? [['language', fallback.parent]]
                : []),
        ]),
    ];
    const ownOff = readFields(product?.customFields).off;
    for (const [source, fields] of steps) {
        const value = readFields(fields);
        if (value.off) {
            return {
                uuid: null,
                libraryId: null,
                source: null,
                off: true,
                ownOff,
            };
        }
        if (value.uuid) {
            return {
                uuid: value.uuid,
                libraryId: value.libraryId,
                source,
                off: false,
                ownOff,
            };
        }
    }

    return {
        uuid: null,
        libraryId: readFields(product?.customFields).libraryId,
        source: null,
        off: false,
        ownOff,
    };
}

/**
 * New custom fields with the video and library set. Cleared values are `null`, not missing keys: the
 * save has to overwrite the stored ones (a variant or another language then inherits again). `off`
 * switches the video off for this language: an empty string, which the language merge does not skip.
 * Other custom fields stay untouched.
 */
export function withProductVideo(
    customFields,
    { uuid = null, libraryId = null, off = false }
) {
    return {
        ...(customFields ?? {}),
        [FIELD]: off ? '' : uuid || null,
        [FIELD_LIBRARY]: libraryId || null,
    };
}
