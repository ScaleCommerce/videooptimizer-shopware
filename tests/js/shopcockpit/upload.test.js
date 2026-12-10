import { describe, expect, it, vi } from 'vitest';
import {
    isRetryableStatus,
    isVideoFile,
    MISSING_ETAG,
    PART_UPLOAD_FAILED,
    PartUploadError,
    uploadErrorText,
    uploadParts,
    uploadVideo,
} from '../../../src/Resources/app/shopcockpit/src/upload.ts';

const ok = (etag) => ({ ok: true, status: 200, headers: new Headers(etag ? { ETag: etag } : {}) });
const status = (code) => ({ ok: false, status: code, headers: new Headers() });

// Records the pauses instead of waiting them.
function deps(responses) {
    const waits = [];
    const fetch = vi.fn(async () => {
        const next = responses.shift();
        if (next instanceof Error) {
            throw next;
        }
        return next;
    });
    return { fetch, wait: async (ms) => { waits.push(ms); }, waits };
}

const parts = (count) =>
    Array.from({ length: count }, (_, index) => ({ partNumber: index + 1, url: `https://storage.test/p${index + 1}` }));

const file = new File(['abcdefghij'], 'clip.mp4', { type: 'video/mp4' });

describe('isRetryableStatus', () => {
    it('retries 5xx, 408 and 429 but no other 4xx', () => {
        expect(isRetryableStatus(500)).toBe(true);
        expect(isRetryableStatus(503)).toBe(true);
        expect(isRetryableStatus(408)).toBe(true);
        expect(isRetryableStatus(429)).toBe(true);
        expect(isRetryableStatus(403)).toBe(false);
        expect(isRetryableStatus(404)).toBe(false);
    });
});

describe('uploadParts', () => {
    it('PUTs each slice in order to its URL without auth and collects the ETags', async () => {
        const d = deps([ok('"e1"'), ok('"e2"'), ok('"e3"')]);
        const progress = [];

        const result = await uploadParts(file, parts(3), 4, { onProgress: (done, total) => progress.push([done, total]) }, d);

        expect(result).toEqual([
            { partNumber: 1, etag: '"e1"' },
            { partNumber: 2, etag: '"e2"' },
            { partNumber: 3, etag: '"e3"' },
        ]);
        expect(d.fetch.mock.calls.map(([url]) => url)).toEqual(['https://storage.test/p1', 'https://storage.test/p2', 'https://storage.test/p3']);
        const [, init] = d.fetch.mock.calls[0];
        expect(init.method).toBe('PUT');
        expect(init.headers).toBeUndefined();
        expect(await init.body.text()).toBe('abcd');
        expect(await d.fetch.mock.calls[2][1].body.text()).toBe('ij');
        expect(progress).toEqual([[1, 3], [2, 3], [3, 3]]);
    });

    it('retries a failing part twice with 1 s and 2 s backoff', async () => {
        const d = deps([status(503), new TypeError('Failed to fetch'), ok('"e1"')]);

        const result = await uploadParts(file, parts(1), 10, {}, d);

        expect(result).toEqual([{ partNumber: 1, etag: '"e1"' }]);
        expect(d.fetch).toHaveBeenCalledTimes(3);
        expect(d.waits).toEqual([1000, 2000]);
    });

    it('gives up after three attempts', async () => {
        const d = deps([status(500), status(502), status(503)]);

        await expect(uploadParts(file, parts(1), 10, {}, d)).rejects.toMatchObject({ code: PART_UPLOAD_FAILED, status: 503 });
        expect(d.fetch).toHaveBeenCalledTimes(3);
    });

    it('retries a 408 and a 429', async () => {
        const d = deps([status(408), status(429), ok('"e1"')]);

        await expect(uploadParts(file, parts(1), 10, {}, d)).resolves.toHaveLength(1);
        expect(d.fetch).toHaveBeenCalledTimes(3);
    });

    it('does not retry another 4xx', async () => {
        const d = deps([status(403)]);

        await expect(uploadParts(file, parts(1), 10, {}, d)).rejects.toMatchObject({ code: PART_UPLOAD_FAILED, status: 403, noRetry: true });
        expect(d.fetch).toHaveBeenCalledTimes(1);
        expect(d.waits).toEqual([]);
    });

    it('does not retry a missing ETag', async () => {
        const d = deps([ok(null)]);

        await expect(uploadParts(file, parts(1), 10, {}, d)).rejects.toMatchObject({ code: MISSING_ETAG });
        expect(d.fetch).toHaveBeenCalledTimes(1);
    });

    it('stops at once when cancelled during the backoff', async () => {
        const abort = new AbortController();
        const d = deps([status(503), ok('"e1"')]);
        d.wait = async () => { abort.abort(); };

        await expect(uploadParts(file, parts(1), 10, { signal: abort.signal }, d)).rejects.toThrow();
        expect(d.fetch).toHaveBeenCalledTimes(1);
    });
});

describe('uploadVideo', () => {
    const init = { uuid: 'v-1', key: 'k', uploadId: 'u', partSize: 10, parts: parts(1) };

    function api() {
        return {
            initiateUpload: vi.fn(async () => init),
            completeUpload: vi.fn(async () => ({ uuid: 'v-1' })),
        };
    }

    it('initiates, uploads and completes with the ETags and the trimmed title', async () => {
        const client = api();

        const uuid = await uploadVideo(client, { libraryId: 'lib', file, title: '  Clip  ' }, {}, deps([ok('"e1"')]));

        expect(uuid).toBe('v-1');
        expect(client.initiateUpload).toHaveBeenCalledWith({ libraryId: 'lib', filename: 'clip.mp4', contentType: 'video/mp4', fileSize: 10 });
        expect(client.completeUpload).toHaveBeenCalledWith({
            libraryId: 'lib',
            uuid: 'v-1',
            key: 'k',
            uploadId: 'u',
            parts: [{ partNumber: 1, etag: '"e1"' }],
            title: 'Clip',
        });
    });

    it('leaves an empty title out and falls back to application/octet-stream', async () => {
        const client = api();
        const untyped = new File(['x'], 'clip');

        await uploadVideo(client, { libraryId: 'lib', file: untyped, title: ' ' }, {}, deps([ok('"e1"')]));

        expect(client.initiateUpload.mock.calls[0][0].contentType).toBe('application/octet-stream');
        expect(client.completeUpload.mock.calls[0][0]).not.toHaveProperty('title');
    });

    it('never completes a cancelled upload', async () => {
        const client = api();
        const abort = new AbortController();
        const d = deps([]);
        d.fetch = vi.fn(async () => {
            abort.abort();
            return ok('"e1"');
        });

        await expect(uploadVideo(client, { libraryId: 'lib', file }, { signal: abort.signal }, d)).rejects.toThrow();
        expect(client.completeUpload).not.toHaveBeenCalled();
    });

    it('reports progress from 0 once the parts are known', async () => {
        const progress = [];

        await uploadVideo(api(), { libraryId: 'lib', file }, { onProgress: (done, total) => progress.push([done, total]) }, deps([ok('"e1"')]));

        expect(progress).toEqual([[0, 1], [1, 1]]);
    });
});

describe('isVideoFile', () => {
    it('accepts video types and an unknown type, refuses others', () => {
        expect(isVideoFile({ type: 'video/mp4' })).toBe(true);
        expect(isVideoFile({ type: '' })).toBe(true);
        expect(isVideoFile({ type: 'image/png' })).toBe(false);
    });
});

describe('uploadErrorText', () => {
    const texts = {
        partUploadFailed: 'Storage answered {status}',
        missingEtag: 'No ETag',
        network: 'Network',
        generic: 'Generic',
    };

    it('names the storage status of a failed part', () => {
        expect(uploadErrorText(new PartUploadError(PART_UPLOAD_FAILED, 'x', 403, true), texts)).toBe('Storage answered 403');
    });

    it('explains a missing ETag', () => {
        expect(uploadErrorText(new PartUploadError(MISSING_ETAG, 'x', null, true), texts)).toBe('No ETag');
    });

    it('reads other errors as the gallery does', () => {
        expect(uploadErrorText(new TypeError('Failed to fetch'), texts)).toBe('Network');
        const apiError = Object.assign(new Error('Bad'), { statusCode: 400, body: { errors: [{ detail: 'Library full' }] } });
        expect(uploadErrorText(apiError, texts)).toBe('Library full');
    });
});
