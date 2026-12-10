import {
    POSTER_CONTENT_TYPES,
    resolvePosterContentType,
} from '../../administration/src/helper/poster-type.js';

import type { VoVideo } from './api';
import { wait as defaultWait, type Wait } from './wait';

export { POSTER_CONTENT_TYPES };

export const POSTER_POLL_INTERVAL_MS = 2000;
/** 41 polls of 2 s, about 82 s, as the administration waits. */
export const POSTER_POLL_ATTEMPTS = 41;

export type PosterPollOutcome =
    | { state: 'done'; video: VoVideo }
    | { state: 'timeout' }
    | { state: 'stopped' };

/** Decides from a fresh video record whether the poster change has arrived. */
export type PosterPredicate = (video: VoVideo, attempt: number) => boolean;

/** The poster URL with a counter, so the browser loads a changed poster under the same URL. */
export function posterSrc(
    url: string | null | undefined,
    bust: number
): string | null {
    if (!url) {
        return null;
    }
    return `${url}${url.includes('?') ? '&' : '?'}_=${bust}`;
}

/**
 * The frame the poster comes from. The API names no index: the one picked in the dialog wins,
 * otherwise it is read from `thumbnail_url` (`thumb_NN.jpg`, zero-based). Null unless the poster
 * comes from a frame.
 */
export function activeFrameIndex(
    video: VoVideo | null,
    picked: number | null
): number | null {
    if (video?.poster?.source !== 'thumbnail') {
        return null;
    }
    if (picked !== null) {
        return picked;
    }
    const match = /thumb_0*(\d+)\.jpe?g/i.exec(video.thumbnail_url || '');
    return match ? Number(match[1]) : null;
}

/** Polls after which a frame poster counts even when its URL does not name the picked frame. */
export const FRAME_FALLBACK_ATTEMPT = 5;

/**
 * When the picked frame is the poster. A poster from another frame already has the source
 * `thumbnail`, so the picked frame must be the one `thumbnail_url` names; should the API not
 * update the URL, the source alone counts after a few polls, as the administration takes it.
 */
export function frameSettled(index: number): PosterPredicate {
    return (video, attempt) =>
        video.poster?.source === 'thumbnail' &&
        (activeFrameIndex(video, null) === index ||
            attempt >= FRAME_FALLBACK_ATTEMPT);
}

/**
 * When an uploaded own poster is settled. An earlier own poster may still report `ready` on the
 * first polls after the new upload, so `ready` counts only once `processing` was seen, or after
 * a few polls; `failed` likewise. A ready poster that the API did not make the active one counts
 * after a few more polls, and the caller selects it.
 */
export function customPosterSettled(
    previousStatus: string | null | undefined
): PosterPredicate {
    let sawProcessing = !['ready', 'failed'].includes(previousStatus ?? '');
    return (video, attempt) => {
        const status = video.poster?.custom_status;
        if (status === 'processing') {
            sawProcessing = true;
            return false;
        }
        if (status === 'failed') {
            return sawProcessing || attempt >= 3;
        }
        return (
            status === 'ready' &&
            (video.poster?.source === 'custom' || attempt >= 5) &&
            (sawProcessing || attempt >= 3)
        );
    };
}

/**
 * Polls the video every 2 s until `predicate` holds, at most about 82 s. A failing request is
 * retried; leaving the dialog (`signal`) stops it.
 */
export async function pollPoster(
    getVideo: (uuid: string) => Promise<VoVideo>,
    uuid: string,
    predicate: PosterPredicate,
    { signal, wait = defaultWait }: { signal?: AbortSignal; wait?: Wait } = {}
): Promise<PosterPollOutcome> {
    for (let attempt = 0; attempt < POSTER_POLL_ATTEMPTS; attempt += 1) {
        await wait(POSTER_POLL_INTERVAL_MS, signal);
        if (signal?.aborted) {
            return { state: 'stopped' };
        }
        try {
            const video = await getVideo(uuid);
            if (signal?.aborted) {
                return { state: 'stopped' };
            }
            if (predicate(video, attempt)) {
                return { state: 'done', video };
            }
        } catch (error) {
            console.warn(
                '[VideoOptimizer] poster poll failed, retrying',
                error
            );
        }
    }
    return { state: 'timeout' };
}

/** The storage answered the poster PUT with an error. */
export class PosterUploadError extends Error {
    constructor(readonly status: number) {
        super(`Poster upload failed (${status})`);
        this.name = 'PosterUploadError';
    }
}

/** The single presigned PUT of the image, straight to storage, without an auth header. */
export async function putPoster(
    uploadUrl: string,
    image: Blob,
    fetchImpl: typeof fetch = fetch
): Promise<void> {
    const response = await fetchImpl(uploadUrl, {
        method: 'PUT',
        body: image,
        headers: { 'Content-Type': image.type },
    });
    if (!response.ok) {
        throw new PosterUploadError(response.status);
    }
}

/** A medium as the media picker reports it. */
export interface PickedImage {
    url: string | null;
    mimeType?: string | null;
    fileExtension?: string | null;
}

/**
 * The picked medium's image as a blob with a usable type: a host that answers a generic type
 * gets the medium's MIME type or file extension instead. Null when it cannot be fetched (an HTTP
 * error, or a media host on another origin without CORS headers).
 */
export async function fetchPickedImage(
    media: PickedImage,
    fetchImpl: typeof fetch = fetch
): Promise<Blob | null> {
    if (!media.url) {
        return null;
    }
    let blob: Blob;
    try {
        const response = await fetchImpl(media.url);
        if (!response.ok) {
            return null;
        }
        blob = await response.blob();
    } catch {
        return null;
    }
    const type = resolvePosterContentType(blob.type, {
        mimeType: media.mimeType ?? undefined,
        fileExtension: media.fileExtension ?? undefined,
        url: media.url,
    });
    return type === blob.type ? blob : new Blob([blob], { type });
}
