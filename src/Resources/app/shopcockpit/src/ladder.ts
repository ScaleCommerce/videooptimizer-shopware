/**
 * The encoding ladder rules of the administration's library form (`scalecommerce-vo-list`),
 * as pure functions: which options can be ticked, what a new library starts with and how the
 * selection is stored.
 */

import type { VoEncodingOption, VoEncodings, VoLibrary } from './api';

export type LadderGroup = 'codecs' | 'resolutions';

const ALLOWLIST_FIELD = {
    codecs: 'available_codecs',
    resolutions: 'available_resolutions',
} as const;

const STORED_FIELD = {
    codecs: 'codec',
    resolutions: 'resolutions',
} as const;

/** `"h264, av1"` to `['h264', 'av1']`; a missing value is no selection. */
export function splitKeys(value: string | null | undefined): string[] {
    return (value ?? '')
        .split(',')
        .map((key) => key.trim())
        .filter(Boolean);
}

/** The keys a library has stored for a group. */
export function storedKeys(library: VoLibrary, group: LadderGroup): string[] {
    return splitKeys(library[STORED_FIELD[group]]);
}

/**
 * The selection as stored: comma-separated keys in the catalogue's order, keys the catalogue
 * does not know (yet) appended, so the order of the clicks never shows up as a change.
 */
export function ladderValue(
    catalogue: VoEncodingOption[],
    selected: string[]
): string {
    const order = catalogue.map((option) => option.key);
    const inOrder = order.filter((key) => selected.includes(key));
    const extras = selected.filter((key) => !order.includes(key));
    return [...inOrder, ...extras].join(',');
}

/**
 * Whether an option may be ticked: the library's allowlist decides when it has one, otherwise
 * the organisation-wide `available` flag (also while creating, with no library yet).
 */
export function optionSelectable(
    option: VoEncodingOption,
    group: LadderGroup,
    library: VoLibrary | null
): boolean {
    const allowlist = library?.[ALLOWLIST_FIELD[group]];
    if (Array.isArray(allowlist) && allowlist.length > 0) {
        return allowlist.includes(option.key);
    }
    return option.available !== false;
}

/**
 * Whether an option's checkbox is locked. A delivery-only library locks all of them; a ticked
 * option stays enabled even outside the allowlist, so it can still be removed.
 */
export function optionDisabled(
    option: VoEncodingOption,
    group: LadderGroup,
    state: { library: VoLibrary | null; selected: string[] }
): boolean {
    if (!isMediaManaged(state.library)) {
        return true;
    }
    if (state.selected.includes(option.key)) {
        return false;
    }
    return !optionSelectable(option, group, state.library);
}

/**
 * What a new library is created with: the options every organisation has (not an add-on) that
 * are available. Without any, the API's default ladder applies.
 */
export function defaultKeys(
    encodings: VoEncodings,
    group: LadderGroup
): string[] {
    return encodings[group]
        .filter(
            (option) => option.access !== 'addon' && option.available !== false
        )
        .map((option) => option.key);
}

/** Adds the key, or removes it when it is selected. */
export function toggleKey(selected: string[], key: string): string[] {
    return selected.includes(key)
        ? selected.filter((current) => current !== key)
        : [...selected, key];
}

/** A library whose media VideoOptimizer does not manage cannot change its encoding. */
export function isMediaManaged(library: VoLibrary | null): boolean {
    return !library || library.media_managed !== false;
}
