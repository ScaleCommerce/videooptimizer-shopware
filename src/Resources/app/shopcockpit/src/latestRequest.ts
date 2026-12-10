/**
 * Only the latest request may write its result. A component starts a request with `next()` and
 * checks `isLatest(id)` after every `await`, before it writes state, in `catch` and in `finally`
 * as well, so neither the result, nor the error, nor the end of a loading state of an older,
 * slower request lands on top of a newer one. `cancel()` makes every running request stale
 * without starting a new one: on unmount, or when the record it was for is gone.
 */
export interface LatestRequest {
    next(): number;
    isLatest(id: number): boolean;
    cancel(): void;
}

export function createLatestRequest(): LatestRequest {
    let current = 0;
    return {
        next: () => {
            current += 1;
            return current;
        },
        isLatest: (id) => id === current,
        cancel: () => {
            current += 1;
        },
    };
}
