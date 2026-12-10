/**
 * A video upload as the administration does it (`uploadParts` and `_putPart` in
 * `videooptimizer-api.service.js`, `_uploadPresigned` in the gallery): initiate through the proxy,
 * the parts one after another straight to their presigned storage URLs, complete through the
 * proxy.
 *
 * The parts do not go through ShopCockpit's proxy: it limits a request to 20 MB and reports no
 * progress. The storage is another origin, so no auth header goes with them, and it must expose
 * `ETag` via CORS. The API has no endpoint to abort a multipart upload; storage removes an
 * incomplete one via its lifecycle rule.
 */

import type { VoApi, VoUploadPart, VoUploadedPart } from './api';
import { galleryErrorText } from './gallery';
import { fill } from './snippets';
import { wait as defaultWait, type Wait } from './wait';

export const PART_ATTEMPTS = 3;
/** The pause before the second attempt; it doubles before each further one (1 s, 2 s). */
export const PART_BACKOFF_MS = 1000;

export const PART_UPLOAD_FAILED = 'SCALECOMMERCE_VO__PART_UPLOAD_FAILED';
export const MISSING_ETAG = 'SCALECOMMERCE_VO__MISSING_ETAG';

export class PartUploadError extends Error {
    constructor(
        readonly code: typeof PART_UPLOAD_FAILED | typeof MISSING_ETAG,
        message: string,
        /** The storage's HTTP status; null for a missing ETag. */
        readonly status: number | null,
        /** A retry cannot change the outcome. */
        readonly noRetry: boolean
    ) {
        super(message);
        this.name = 'PartUploadError';
    }
}

export type UploadProgress = (done: number, total: number) => void;

export interface UploadDependencies {
    fetch: typeof fetch;
    wait: Wait;
}

const defaultDependencies = (): UploadDependencies => ({
    fetch: (...args) => globalThis.fetch(...args),
    wait: defaultWait,
});

/**
 * A 4xx answer (expired presigned URL, forbidden, not found) does not change on a retry; only a
 * request timeout (408) and a rate limit (429) may pass.
 */
export function isRetryableStatus(status: number): boolean {
    return status < 400 || status >= 500 || status === 408 || status === 429;
}

async function putPart(
    url: string,
    blob: Blob,
    signal: AbortSignal | undefined,
    deps: UploadDependencies
): Promise<string> {
    for (let attempt = 1; ; attempt += 1) {
        try {
            const response = await deps.fetch(url, {
                method: 'PUT',
                body: blob,
                signal,
            });
            if (!response.ok) {
                throw new PartUploadError(
                    PART_UPLOAD_FAILED,
                    `Part upload failed (${response.status})`,
                    response.status,
                    !isRetryableStatus(response.status)
                );
            }
            const etag = response.headers.get('ETag');
            if (!etag) {
                // A configuration problem of the storage; retrying won't help.
                throw new PartUploadError(
                    MISSING_ETAG,
                    'Missing ETag on uploaded part - check bucket CORS (expose ETag).',
                    null,
                    true
                );
            }
            return etag;
        } catch (error) {
            const noRetry = error instanceof PartUploadError && error.noRetry;
            if (signal?.aborted || noRetry || attempt >= PART_ATTEMPTS) {
                throw error;
            }
            await deps.wait(PART_BACKOFF_MS * 2 ** (attempt - 1), signal);
            signal?.throwIfAborted();
        }
    }
}

/** PUTs the parts in order and collects the ETags `complete` needs. */
export async function uploadParts(
    file: Blob,
    parts: VoUploadPart[],
    partSize: number,
    {
        signal,
        onProgress,
    }: { signal?: AbortSignal; onProgress?: UploadProgress } = {},
    deps: UploadDependencies = defaultDependencies()
): Promise<VoUploadedPart[]> {
    const uploaded: VoUploadedPart[] = [];
    for (const [index, part] of parts.entries()) {
        const start = (part.partNumber - 1) * partSize;
        const blob = file.slice(start, start + partSize);
        const etag = await putPart(part.url, blob, signal, deps);
        uploaded.push({ partNumber: part.partNumber, etag });
        onProgress?.(index + 1, parts.length);
    }
    return uploaded;
}

/**
 * initiate, parts, complete. Returns the new video's UUID. A cancelled upload is never
 * completed, so it creates no video.
 */
export async function uploadVideo(
    api: Pick<VoApi, 'initiateUpload' | 'completeUpload'>,
    {
        libraryId,
        file,
        title,
    }: { libraryId: string; file: File; title?: string },
    {
        signal,
        onProgress,
    }: { signal?: AbortSignal; onProgress?: UploadProgress } = {},
    deps: UploadDependencies = defaultDependencies()
): Promise<string> {
    const init = await api.initiateUpload({
        libraryId,
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        fileSize: file.size,
    });
    signal?.throwIfAborted();
    onProgress?.(0, init.parts.length);
    const parts = await uploadParts(
        file,
        init.parts,
        init.partSize,
        { signal, onProgress },
        deps
    );
    // Cancelled while the last part was in flight: the video must not be created.
    signal?.throwIfAborted();
    const trimmed = title?.trim();
    const completed = await api.completeUpload({
        libraryId,
        uuid: init.uuid,
        key: init.key,
        uploadId: init.uploadId,
        parts,
        ...(trimmed ? { title: trimmed } : {}),
    });
    return completed?.uuid ?? init.uuid;
}

/** Only video files may be uploaded; a file without a type is left to the API. */
export function isVideoFile(file: Pick<File, 'type'>): boolean {
    return !file.type || file.type.startsWith('video/');
}

/**
 * The upload's error text: the storage's answers get their own translated texts (with the
 * status), everything else reads as in the gallery.
 */
export function uploadErrorText(
    error: unknown,
    texts: {
        partUploadFailed: string;
        missingEtag: string;
        network: string;
        generic: string;
    }
): string {
    if (error instanceof PartUploadError) {
        return error.code === MISSING_ETAG
            ? texts.missingEtag
            : fill(texts.partUploadFailed, { status: error.status ?? '' });
    }
    return galleryErrorText(error, texts);
}
