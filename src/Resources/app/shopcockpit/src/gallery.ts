/**
 * The rules of the administration's video gallery and filter (`scalecommerce-vo-video-gallery`,
 * `scalecommerce-vo-video-filter`) as pure functions: which page to ask for, how pages join,
 * what a tile shows and what an error reads.
 */

import { METADATA_KEY_PATTERN } from '../../administration/src/helper/video-tags.js';

import type { VoVideo, VoVideoPage, VoVideoQuery } from './api';
import { apiErrorDetail, toAdminError } from './apiError';

/** Videos per page; further pages load on demand ("Load more videos"). */
export const PAGE_SIZE = 60;

/** How long a typed metadata filter waits before it reloads the list. */
export const METADATA_FILTER_DELAY_MS = 500;

export const STATUSES = [
    'ready',
    'processing',
    'pending',
    'queued',
    'uploading',
    'failed',
] as const;

export interface VideoFilter {
    tags: string[];
    metadata: Record<string, string>;
}

export function emptyFilter(): VideoFilter {
    return { tags: [], metadata: {} };
}

export function isFilterActive(filter: VideoFilter): boolean {
    return filter.tags.length > 0 || Object.keys(filter.metadata).length > 0;
}

/** One key/exact value pair, or none while the key is not a valid key or the value is empty. */
export function metadataFilter(
    key: string,
    value: string
): Record<string, string> {
    const trimmedKey = key.trim();
    const trimmedValue = value.trim();
    return METADATA_KEY_PATTERN.test(trimmedKey) && trimmedValue !== ''
        ? { [trimmedKey]: trimmedValue }
        : {};
}

/** The proxy's parameters for one page: `tags=a,b`, `metadata[k]=v`, `limit`, `cursor`. */
export function videoQuery(
    filter: VideoFilter,
    cursor: string | null
): VoVideoQuery {
    const query: VoVideoQuery = { limit: PAGE_SIZE };
    if (filter.tags.length) {
        query.tags = filter.tags.join(',');
    }
    for (const [key, value] of Object.entries(filter.metadata)) {
        query[`metadata[${key}]`] = value;
    }
    if (cursor) {
        query.cursor = cursor;
    }
    return query;
}

/** A further page is appended without the videos already listed (moved while paging). */
export function mergePage(
    current: VoVideo[],
    items: VoVideo[],
    append: boolean
): VoVideo[] {
    if (!append) {
        return items;
    }
    const known = new Set(current.map((video) => video.uuid));
    return [...current, ...items.filter((video) => !known.has(video.uuid))];
}

/** A rename or delete made in the gallery. */
export interface VideoEdit {
    uuid: string;
    title?: string;
    deleted?: boolean;
}

/**
 * Puts the gallery's own renames and deletes on top of a page answered before them: deleted
 * videos stay gone, renamed ones keep the new title. A later edit of the same video wins.
 */
export function applyEdits(items: VoVideo[], edits: VideoEdit[]): VoVideo[] {
    if (edits.length === 0) {
        return items;
    }
    const deleted = new Set<string>();
    const titles = new Map<string, string>();
    for (const edit of edits) {
        if (edit.deleted) {
            deleted.add(edit.uuid);
        } else if (edit.title !== undefined) {
            titles.set(edit.uuid, edit.title);
        }
    }
    return items
        .filter((video) => !deleted.has(video.uuid))
        .map((video) => {
            const title = titles.get(video.uuid);
            return title === undefined ? video : { ...video, title };
        });
}

/** The cursor of the next page; none when there is no more, or when it would not move. */
export function nextCursor(
    page: VoVideoPage,
    cursor: string | null
): string | null {
    const next = page.meta?.has_more ? (page.meta.next_cursor ?? null) : null;
    return next && next !== cursor ? next : null;
}

/**
 * The tile's image: only for a ready video (a failed import has no usable thumbnail, its URL can
 * redirect to something the browser blocks), none after the image failed to load. `bust` makes
 * the browser fetch a changed poster instead of the cached one.
 */
export function posterUrl(
    video: VoVideo,
    { broken, bust }: { broken: boolean; bust?: number }
): string | null {
    if (video.status !== 'ready' || broken) {
        return null;
    }
    const url = video.poster_url || video.thumbnail_url || null;
    if (!url || !bust) {
        return url;
    }
    return `${url}${url.includes('?') ? '&' : '?'}_=${bust}`;
}

/** The snippet key of a known status; an unknown one is shown as it is. */
export function statusLabelKey(status: string): string | null {
    return (STATUSES as readonly string[]).includes(status)
        ? `scalecommerce-vo.gallery.status.${status}`
        : null;
}

export function statusVariant(
    status: string
): 'success' | 'danger' | 'warning' {
    if (status === 'ready') {
        return 'success';
    }
    return status === 'failed' ? 'danger' : 'warning';
}

/** The title, or the UUID for a video without one. */
export function videoLabel(video: VoVideo): string {
    return video.title || video.uuid;
}

/** In select mode only a ready video can be chosen, and nothing while read-only. */
export function isSelectable(video: VoVideo, readonly: boolean): boolean {
    return !readonly && video.status === 'ready';
}

/**
 * The gallery's error text: the browser's network failure (no response) reads as such, never as
 * its untranslated message; otherwise the reason the API gave, or the generic text.
 */
export function galleryErrorText(
    error: unknown,
    texts: { network: string; generic: string }
): string {
    if (!toAdminError(error).response) {
        return texts.network;
    }
    return apiErrorDetail(error) ?? texts.generic;
}
