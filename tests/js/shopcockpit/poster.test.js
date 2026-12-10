import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    activeFrameIndex,
    customPosterSettled,
    fetchPickedImage,
    FRAME_FALLBACK_ATTEMPT,
    frameSettled,
    pollPoster,
    POSTER_POLL_ATTEMPTS,
    PosterUploadError,
    posterSrc,
    putPoster,
} from '../../../src/Resources/app/shopcockpit/src/poster.ts';

afterEach(() => {
    vi.restoreAllMocks();
});

const withPoster = (source, customStatus, extra = {}) => ({
    uuid: 'v',
    status: 'ready',
    poster: { source, custom_status: customStatus },
    ...extra,
});

describe('posterSrc', () => {
    it('adds the counter with ? or &', () => {
        expect(posterSrc('https://cdn.test/p.jpg', 2)).toBe('https://cdn.test/p.jpg?_=2');
        expect(posterSrc('https://cdn.test/p.jpg?w=1', 3)).toBe('https://cdn.test/p.jpg?w=1&_=3');
        expect(posterSrc(null, 1)).toBeNull();
    });
});

describe('activeFrameIndex', () => {
    it('reads the zero-based frame from the thumbnail URL', () => {
        expect(activeFrameIndex(withPoster('thumbnail', null, { thumbnail_url: 'https://cdn.test/thumb_07.jpg' }), null)).toBe(7);
        expect(activeFrameIndex(withPoster('thumbnail', null, { thumbnail_url: 'https://cdn.test/thumb_00.jpeg' }), null)).toBe(0);
    });

    it('prefers the frame picked in the dialog', () => {
        expect(activeFrameIndex(withPoster('thumbnail', null, { thumbnail_url: 'thumb_07.jpg' }), 3)).toBe(3);
    });

    it('marks no frame for an own poster or an unknown URL', () => {
        expect(activeFrameIndex(withPoster('custom', 'ready', { thumbnail_url: 'thumb_07.jpg' }), 3)).toBeNull();
        expect(activeFrameIndex(withPoster('thumbnail', null, { thumbnail_url: 'poster.jpg' }), null)).toBeNull();
        expect(activeFrameIndex(null, null)).toBeNull();
    });
});

describe('frameSettled', () => {
    it('waits until the picked frame is the poster, not just any frame', () => {
        const settled = frameSettled(5);

        expect(settled(withPoster('thumbnail', null, { thumbnail_url: 'https://cdn.test/thumb_02.jpg' }), 0)).toBe(false);
        expect(settled(withPoster('thumbnail', null, { thumbnail_url: 'https://cdn.test/thumb_05.jpg' }), 1)).toBe(true);
    });

    it('takes a frame poster after a few polls when the URL does not change', () => {
        const settled = frameSettled(5);

        expect(settled(withPoster('thumbnail', null, { thumbnail_url: 'https://cdn.test/thumb_02.jpg' }), FRAME_FALLBACK_ATTEMPT - 1)).toBe(false);
        expect(settled(withPoster('thumbnail', null, { thumbnail_url: 'https://cdn.test/thumb_02.jpg' }), FRAME_FALLBACK_ATTEMPT)).toBe(true);
    });

    it('never counts an own poster', () => {
        expect(frameSettled(5)(withPoster('custom', 'ready', { thumbnail_url: 'https://cdn.test/thumb_05.jpg' }), 10)).toBe(false);
    });
});

describe('customPosterSettled', () => {
    it('waits for processing when an earlier own poster still reports ready', () => {
        const settled = customPosterSettled('ready');

        expect(settled(withPoster('custom', 'ready'), 0)).toBe(false);
        expect(settled(withPoster('custom', 'processing'), 1)).toBe(false);
        expect(settled(withPoster('custom', 'ready'), 2)).toBe(true);
    });

    it('takes an old ready after three polls without processing', () => {
        const settled = customPosterSettled('ready');

        expect(settled(withPoster('custom', 'ready'), 2)).toBe(false);
        expect(settled(withPoster('custom', 'ready'), 3)).toBe(true);
    });

    it('settles a first own poster as soon as it is ready and active', () => {
        expect(customPosterSettled(null)(withPoster('custom', 'ready'), 0)).toBe(true);
    });

    it('waits a few polls for the API to activate a ready poster, then lets the caller select it', () => {
        const settled = customPosterSettled(null);

        expect(settled(withPoster('thumbnail', 'ready'), 4)).toBe(false);
        expect(settled(withPoster('thumbnail', 'ready'), 5)).toBe(true);
    });

    it('settles on failed once processing was seen', () => {
        const settled = customPosterSettled('failed');

        expect(settled(withPoster('thumbnail', 'failed'), 0)).toBe(false);
        expect(settled(withPoster('thumbnail', 'processing'), 1)).toBe(false);
        expect(settled(withPoster('thumbnail', 'failed'), 2)).toBe(true);
    });
});

describe('pollPoster', () => {
    const recorder = () => {
        const waits = [];
        return { waits, wait: async (ms) => { waits.push(ms); } };
    };

    it('asks every 2 s until the predicate holds', async () => {
        const { waits, wait } = recorder();
        const done = withPoster('thumbnail', null);
        const getVideo = vi.fn().mockResolvedValueOnce(withPoster('custom', 'ready')).mockResolvedValueOnce(done);

        await expect(pollPoster(getVideo, 'v', (video) => video.poster.source === 'thumbnail', { wait })).resolves.toEqual({ state: 'done', video: done });
        expect(waits).toEqual([2000, 2000]);
    });

    it('gives up after about 82 s', async () => {
        const { waits, wait } = recorder();
        const getVideo = vi.fn().mockResolvedValue(withPoster('custom', 'ready'));

        await expect(pollPoster(getVideo, 'v', () => false, { wait })).resolves.toEqual({ state: 'timeout' });
        expect(POSTER_POLL_ATTEMPTS).toBe(41);
        expect(getVideo).toHaveBeenCalledTimes(41);
        expect(waits.reduce((sum, ms) => sum + ms, 0)).toBe(82000);
    });

    it('retries a failing request', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { wait } = recorder();
        const getVideo = vi.fn().mockRejectedValueOnce(new Error('504')).mockResolvedValueOnce(withPoster('thumbnail', null));

        await expect(pollPoster(getVideo, 'v', () => true, { wait })).resolves.toMatchObject({ state: 'done' });
        expect(getVideo).toHaveBeenCalledTimes(2);
    });

    it('stops once the dialog is closed', async () => {
        const abort = new AbortController();
        const getVideo = vi.fn();

        await expect(pollPoster(getVideo, 'v', () => true, { signal: abort.signal, wait: async () => abort.abort() })).resolves.toEqual({ state: 'stopped' });
        expect(getVideo).not.toHaveBeenCalled();
    });
});

describe('putPoster', () => {
    it('PUTs the image with its content type and no auth header', async () => {
        const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }));
        const image = new Blob(['x'], { type: 'image/png' });

        await putPoster('https://storage.test/poster', image, fetchImpl);

        expect(fetchImpl).toHaveBeenCalledWith('https://storage.test/poster', { method: 'PUT', body: image, headers: { 'Content-Type': 'image/png' } });
    });

    it('reports the storage status', async () => {
        const fetchImpl = vi.fn(async () => ({ ok: false, status: 403 }));

        await expect(putPoster('https://storage.test/poster', new Blob(['x'], { type: 'image/png' }), fetchImpl)).rejects.toEqual(new PosterUploadError(403));
    });
});

describe('fetchPickedImage', () => {
    const answer = (blob, ok = true) => vi.fn(async () => ({ ok, blob: async () => blob }));

    it('keeps the type the media host sent', async () => {
        const blob = new Blob(['x'], { type: 'image/webp' });

        await expect(fetchPickedImage({ url: 'https://media.test/a.webp', mimeType: 'image/png' }, answer(blob))).resolves.toBe(blob);
    });

    it('takes the medium type for a generic answer', async () => {
        const image = await fetchPickedImage({ url: 'https://media.test/a', mimeType: 'image/jpeg' }, answer(new Blob(['x'], { type: 'application/octet-stream' })));

        expect(image.type).toBe('image/jpeg');
    });

    it('takes the file extension when the medium names no image type', async () => {
        const image = await fetchPickedImage({ url: 'https://media.test/a.png', mimeType: null, fileExtension: 'png' }, answer(new Blob(['x'])));

        expect(image.type).toBe('image/png');
    });

    it('is null for an HTTP error, a blocked request or a medium without URL', async () => {
        await expect(fetchPickedImage({ url: 'https://media.test/a.png' }, answer(new Blob(['x']), false))).resolves.toBeNull();
        await expect(fetchPickedImage({ url: 'https://media.test/a.png' }, vi.fn(async () => { throw new TypeError('Failed to fetch'); }))).resolves.toBeNull();
        await expect(fetchPickedImage({ url: null }, answer(new Blob(['x'])))).resolves.toBeNull();
    });
});
