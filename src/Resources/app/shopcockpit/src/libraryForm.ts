/**
 * The library form of the administration's list page as pure functions: what the form shows
 * for a library, what saving sends, and the hints that depend on what changed.
 */

import type { VoEncodings, VoLibrary, VoLibraryPayload } from './api';
import { toAdminError } from './apiError';
import { ladderValue, splitKeys } from './ladder';

export const QUALITIES = ['performance', 'quality'] as const;
export const DEFAULT_QUALITY = 'performance';

export interface LibraryForm {
    name: string;
    description: string;
    codecs: string[];
    resolutions: string[];
    quality: string;
}

export function emptyForm(): LibraryForm {
    return {
        name: '',
        description: '',
        codecs: [],
        resolutions: [],
        quality: DEFAULT_QUALITY,
    };
}

/** The form as it opens for a library, or empty without one. */
export function formFromLibrary(library: VoLibrary | null): LibraryForm {
    if (!library) {
        return emptyForm();
    }
    return {
        name: library.name || '',
        description: library.description || '',
        codecs: splitKeys(library.codec),
        resolutions: splitKeys(library.resolutions),
        quality: storedQuality(library),
    };
}

/** A library stored without a quality encodes as `performance`. */
export function storedQuality(library: VoLibrary): string {
    return library.encoding_quality || DEFAULT_QUALITY;
}

/** The form has what every save needs: a name. */
export function canSubmit(form: LibraryForm): boolean {
    return form.name.trim() !== '';
}

/** `POST libraries`: empty optional fields are left out, the API applies its defaults. */
export function createPayload(
    form: LibraryForm,
    encodings: VoEncodings
): VoLibraryPayload {
    const payload: VoLibraryPayload = {
        name: form.name.trim(),
        encoding_quality: form.quality,
    };
    const description = form.description.trim();
    const codec = ladderValue(encodings.codecs, form.codecs);
    const resolutions = ladderValue(encodings.resolutions, form.resolutions);
    if (description) {
        payload.description = description;
    }
    if (codec) {
        payload.codec = codec;
    }
    if (resolutions) {
        payload.resolutions = resolutions;
    }
    return payload;
}

/**
 * `PATCH libraries/{id}`. The quality goes along only when the user changed it, so an answer
 * without the field never switches a library back to `performance`.
 */
export function updatePayload(
    form: LibraryForm,
    encodings: VoEncodings,
    library: VoLibrary
): VoLibraryPayload {
    const payload: VoLibraryPayload = {
        name: form.name.trim(),
        description: form.description.trim(),
        codec: ladderValue(encodings.codecs, form.codecs),
        resolutions: ladderValue(encodings.resolutions, form.resolutions),
    };
    if (qualityChanged(form, library)) {
        payload.encoding_quality = form.quality;
    }
    return payload;
}

/** The quality in the form differs from the stored one. */
export function qualityChanged(
    form: LibraryForm,
    library: VoLibrary | null
): boolean {
    return !!library && storedQuality(library) !== form.quality;
}

/**
 * The ticked codecs or resolutions differ from the stored ones. Both sides are put in catalogue
 * order first, so a stored value in another order does not count as a change.
 */
export function ladderChanged(
    form: LibraryForm,
    encodings: VoEncodings,
    library: VoLibrary | null
): boolean {
    if (!library) {
        return false;
    }
    return (
        ladderValue(encodings.codecs, form.codecs) !==
            ladderValue(encodings.codecs, splitKeys(library.codec)) ||
        ladderValue(encodings.resolutions, form.resolutions) !==
            ladderValue(encodings.resolutions, splitKeys(library.resolutions))
    );
}

export interface MetaTexts {
    videos: string;
    since: string;
    fileSize: (bytes: number) => string;
    date: (value: string) => string;
}

/** The library card's subtitle, "3 videos · 1.5 MB · since 01.12.2026". */
export function libraryMeta(library: VoLibrary, texts: MetaTexts): string {
    const parts = [
        `${library.video_count} ${texts.videos}`,
        texts.fileSize(Number(library.storage_usage) || 0),
    ];
    if (library.created_at) {
        const date = new Date(library.created_at);
        const label = Number.isNaN(date.getTime())
            ? library.created_at
            : texts.date(library.created_at);
        parts.push(`${texts.since} ${label}`);
    }
    return parts.join(' · ');
}

/** The API's own reason (`errors[0].detail`), or the fallback when it gave none. */
export function errorDetail(error: unknown, fallback: string): string {
    const data = toAdminError(error).response?.data as
        | { errors?: Array<{ detail?: unknown }> }
        | undefined;
    const detail = data?.errors?.[0]?.detail;
    return typeof detail === 'string' && detail !== '' ? detail : fallback;
}
