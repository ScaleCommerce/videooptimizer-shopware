// The video of a product lives in three custom fields (no entity, no migration); the storefront reads
// them from the translated custom fields (merged along the language chain), where variants inherit the
// main product's. An empty string in the video field switches the video off for that language: the
// language merge skips `null` (the default language's value shows through) but not an empty string.
export const FIELD = 'scalecommerce_vo_product_video';
export const FIELD_LIBRARY = 'scalecommerce_vo_product_video_library';
// The place among the gallery's slides, counted from 1. "Last" is stored as 0, not null: the language and
// variant merge skips null, so an inherited position would show through.
export const FIELD_POSITION = 'scalecommerce_vo_product_video_position';
export const POSITION_LAST = 0;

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

function readPosition(fields) {
    const value = fields?.[FIELD_POSITION];
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const position = Number(value);
    return Number.isInteger(position) && position > 0
        ? position
        : POSITION_LAST;
}

/** The chosen video and library the product itself stores for the current language (empty values when none). */
export function productVideo(product) {
    return readFields(product?.customFields);
}

// The custom fields that apply to the product, nearest first, as [source, fields] (order: see resolveProductVideo()).
function inheritanceSteps(product, parentProduct, defaults) {
    const hasParent = !!product?.parentId && !!parentProduct;
    // One entry per language further along the chain (parent languages, then the system language);
    // a single object is the default language alone.
    const chain = Array.isArray(defaults)
        ? defaults
        : defaults
          ? [defaults]
          : [];
    return [
        ['own', product?.customFields],
        ...(hasParent ? [['parent', parentProduct.customFields]] : []),
        ...chain.flatMap((fallback) => [
            ...(fallback?.product ? [['language', fallback.product]] : []),
            ...(hasParent && fallback?.parent
                ? [['language', fallback.parent]]
                : []),
        ]),
    ];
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
    const steps = inheritanceSteps(product, parentProduct, defaults);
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
 * The position the storefront uses: merged on its own like every custom field, so the nearest stored one
 * applies even when it belongs to another level than the video.
 *
 * @returns {number} the slide counted from 1, or POSITION_LAST
 */
export function resolvePosition(
    product,
    parentProduct = null,
    defaults = null
) {
    for (const [, fields] of inheritanceSteps(
        product,
        parentProduct,
        defaults
    )) {
        const position = readPosition(fields);
        if (position !== null) {
            return position;
        }
    }

    return POSITION_LAST;
}

/**
 * The positions to choose from for a gallery with that many images, "last" first; a stored position the
 * gallery no longer has stays selectable, so the field never looks empty.
 */
export function positionChoices(imageCount, current = POSITION_LAST) {
    const choices = [POSITION_LAST];
    for (let position = 1; position <= imageCount; position++) {
        choices.push(position);
    }
    if (!choices.includes(current)) {
        choices.push(current);
    }

    return choices;
}

/**
 * New custom fields with the video, library and position set; the last two only make sense together with
 * a video, so a position without one is dropped. Cleared values are `null`, not missing keys: the save has to overwrite the stored ones (a variant or another language then inherits again). `off`
 * switches the video off for this language: an empty string, which the language merge does not skip.
 * Other custom fields stay untouched.
 */
export function withProductVideo(
    customFields,
    { uuid = null, libraryId = null, position = POSITION_LAST, off = false }
) {
    return {
        ...(customFields ?? {}),
        [FIELD]: off ? '' : uuid || null,
        [FIELD_LIBRARY]: libraryId || null,
        [FIELD_POSITION]: uuid && !off ? position : null,
    };
}
