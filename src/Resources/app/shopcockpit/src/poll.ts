/**
 * Following a new video until it is processed, as the administration's `_pollUntilReady`: every
 * 5 s during the first minute, then every 15 s, for about 30 minutes in total. Large or 4K files
 * can take long, so running out is a notice, not an error.
 */

import type { VoVideo } from './api';
import { wait as defaultWait, type Wait } from './wait';

export const POLL_MAX_ATTEMPTS = 128;
const FAST_ATTEMPTS = 12;
const FAST_DELAY_MS = 5000;
const SLOW_DELAY_MS = 15000;
const REASON_MAX_LENGTH = 200;

export type PollOutcome =
    | { state: 'ready'; video: VoVideo }
    | { state: 'failed'; reason: string }
    | { state: 'timeout' }
    | { state: 'stopped' };

/** The pause before attempt `attempt` (counted from 0). */
export function pollDelay(attempt: number): number {
    return attempt < FAST_ATTEMPTS ? FAST_DELAY_MS : SLOW_DELAY_MS;
}

/** The API's reason for a failed video, as plain text of at most 200 characters. */
export function failureReason(error: unknown): string {
    return typeof error === 'string'
        ? error
              .replace(/<[^>]*>/g, '')
              .trim()
              .slice(0, REASON_MAX_LENGTH)
        : '';
}

/**
 * Asks for the video until it is `ready` or `failed`, or the attempts run out. A failing request
 * is logged and the next attempt follows. `signal` stops it (the page was left).
 */
export async function pollUntilDone(
    getVideo: (uuid: string) => Promise<VoVideo>,
    uuid: string,
    { signal, wait = defaultWait }: { signal?: AbortSignal; wait?: Wait } = {}
): Promise<PollOutcome> {
    for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt += 1) {
        await wait(pollDelay(attempt), signal);
        if (signal?.aborted) {
            return { state: 'stopped' };
        }
        try {
            const video = await getVideo(uuid);
            if (signal?.aborted) {
                return { state: 'stopped' };
            }
            if (video.status === 'ready') {
                return { state: 'ready', video };
            }
            if (video.status === 'failed') {
                return { state: 'failed', reason: failureReason(video.error) };
            }
        } catch (error) {
            console.warn(
                '[VideoOptimizer] polling uploaded video status failed, retrying',
                error
            );
        }
    }
    return { state: 'timeout' };
}
