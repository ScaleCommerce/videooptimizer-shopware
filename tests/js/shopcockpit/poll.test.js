import { afterEach, describe, expect, it, vi } from 'vitest';
import { failureReason, POLL_MAX_ATTEMPTS, pollDelay, pollUntilDone } from '../../../src/Resources/app/shopcockpit/src/poll.ts';

afterEach(() => {
    vi.restoreAllMocks();
});

function recorder() {
    const waits = [];
    return { waits, wait: async (ms) => { waits.push(ms); } };
}

describe('pollDelay', () => {
    it('asks every 5 s during the first minute, then every 15 s', () => {
        expect(pollDelay(0)).toBe(5000);
        expect(pollDelay(11)).toBe(5000);
        expect(pollDelay(12)).toBe(15000);
        expect(pollDelay(127)).toBe(15000);
    });
});

describe('failureReason', () => {
    it('drops HTML, trims and cuts at 200 characters', () => {
        expect(failureReason(' <b>Codec</b> not supported ')).toBe('Codec not supported');
        expect(failureReason('x'.repeat(250))).toHaveLength(200);
    });

    it('is empty without a text', () => {
        expect(failureReason(null)).toBe('');
        expect(failureReason(undefined)).toBe('');
        expect(failureReason({ message: 'x' })).toBe('');
    });
});

describe('pollUntilDone', () => {
    it('waits before each request and ends on ready', async () => {
        const { waits, wait } = recorder();
        const ready = { uuid: 'v', status: 'ready' };
        const getVideo = vi
            .fn()
            .mockResolvedValueOnce({ uuid: 'v', status: 'uploading' })
            .mockResolvedValueOnce({ uuid: 'v', status: 'processing' })
            .mockResolvedValueOnce(ready);

        await expect(pollUntilDone(getVideo, 'v', { wait })).resolves.toEqual({ state: 'ready', video: ready });
        expect(getVideo).toHaveBeenCalledWith('v');
        expect(waits).toEqual([5000, 5000, 5000]);
    });

    it('ends on failed with the cleaned reason', async () => {
        const { wait } = recorder();
        const getVideo = vi.fn().mockResolvedValue({ uuid: 'v', status: 'failed', error: '<i>Broken</i> file' });

        await expect(pollUntilDone(getVideo, 'v', { wait })).resolves.toEqual({ state: 'failed', reason: 'Broken file' });
    });

    it('keeps asking after a failing request', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const { wait } = recorder();
        const getVideo = vi.fn().mockRejectedValueOnce(new Error('504')).mockResolvedValueOnce({ uuid: 'v', status: 'ready' });

        await expect(pollUntilDone(getVideo, 'v', { wait })).resolves.toMatchObject({ state: 'ready' });
        expect(getVideo).toHaveBeenCalledTimes(2);
        expect(console.warn).toHaveBeenCalledTimes(1);
    });

    it('times out after 128 attempts, 12 fast and the rest slow', async () => {
        const { waits, wait } = recorder();
        const getVideo = vi.fn().mockResolvedValue({ uuid: 'v', status: 'processing' });

        await expect(pollUntilDone(getVideo, 'v', { wait })).resolves.toEqual({ state: 'timeout' });
        expect(getVideo).toHaveBeenCalledTimes(POLL_MAX_ATTEMPTS);
        expect(POLL_MAX_ATTEMPTS).toBe(128);
        expect(waits.filter((ms) => ms === 5000)).toHaveLength(12);
        expect(waits.filter((ms) => ms === 15000)).toHaveLength(116);
    });

    it('stops without a request once the page is left', async () => {
        const abort = new AbortController();
        const getVideo = vi.fn();
        const wait = async () => { abort.abort(); };

        await expect(pollUntilDone(getVideo, 'v', { signal: abort.signal, wait })).resolves.toEqual({ state: 'stopped' });
        expect(getVideo).not.toHaveBeenCalled();
    });

    it('drops an answer that arrives after the page was left', async () => {
        const abort = new AbortController();
        const { wait } = recorder();
        const getVideo = vi.fn(async () => {
            abort.abort();
            return { uuid: 'v', status: 'ready' };
        });

        await expect(pollUntilDone(getVideo, 'v', { signal: abort.signal, wait })).resolves.toEqual({ state: 'stopped' });
    });
});
