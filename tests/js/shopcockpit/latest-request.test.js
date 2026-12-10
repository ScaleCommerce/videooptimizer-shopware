import { describe, expect, it } from 'vitest';
import { createLatestRequest } from '../../../src/Resources/app/shopcockpit/src/latestRequest.ts';

describe('createLatestRequest', () => {
    it('lets only the newest request write', () => {
        const requests = createLatestRequest();
        const older = requests.next();
        const newer = requests.next();

        expect(requests.isLatest(older)).toBe(false);
        expect(requests.isLatest(newer)).toBe(true);
    });

    it('makes every running request stale on cancel', () => {
        const requests = createLatestRequest();
        const running = requests.next();
        requests.cancel();

        expect(requests.isLatest(running)).toBe(false);
    });

    it('keeps separate instances apart', () => {
        const pages = createLatestRequest();
        const other = createLatestRequest();
        const page = pages.next();
        other.next();

        expect(pages.isLatest(page)).toBe(true);
    });
});
