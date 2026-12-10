import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// `vue` resolves to tests/js/stubs/vue.js (vitest.config.js).
import { unmount } from 'vue';
import { messages } from '../../../src/Resources/app/shopcockpit/src/messages.ts';
import { DEFAULT_PRESET, formatDay, formatShare, formatSize, useSavings } from '../../../src/Resources/app/shopcockpit/src/useSavings.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const ORIGINAL_TZ = process.env.TZ;

// Stand-ins for ctx.format that show which value they got, in local time.
const format = {
    fileSize: (bytes) => `${bytes} B`,
    number: (value, options) => `${value}|${options?.maximumFractionDigits}`,
    date: (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
};

const figures = (extra = {}) => ({
    compression: { videos: 2, original_bytes: 1000, encoded_bytes: 250, reduced_percent: 75 },
    traffic_available: true,
    range: { from: '2026-11-11', to: '2026-12-10', delivered_bytes: 100, estimated_original_bytes: 400, saved_bytes: 300, saved_percent: 75 },
    all_time: { delivered_bytes: 1000, estimated_original_bytes: 5000, saved_bytes: 4000, saved_percent: 80 },
    ...extra,
});

function setup({ libraryId = 'lib-a', answer = figures() } = {}) {
    const ctx = {
        i18n: { t: (key) => messages.de[key] ?? key },
        format,
        notify: { error: vi.fn() },
    };
    const api = { getSavings: vi.fn(async () => answer) };
    const library = { value: libraryId };
    const card = useSavings(ctx, api, library);
    return { ctx, api, card, library };
}

beforeEach(() => {
    unmount();
});

afterEach(() => {
    process.env.TZ = ORIGINAL_TZ;
    vi.useRealTimers();
});

describe('formatSize and formatShare', () => {
    it('format through ShopCockpit and show "-" without a value', () => {
        expect(formatSize(1536, format)).toBe('1536 B');
        expect(formatSize(null, format)).toBe('-');
        expect(formatSize(-1, format)).toBe('-');
        expect(formatShare(75.25, format)).toBe('75.25|1 %');
        expect(formatShare(undefined, format)).toBe('-');
    });
});

describe('formatDay', () => {
    it('shows the API day as that day in any time zone', () => {
        for (const zone of ['America/Los_Angeles', 'Europe/Berlin', 'Pacific/Auckland']) {
            process.env.TZ = zone;
            expect(formatDay('2026-12-10', format)).toBe('2026-12-10');
        }
    });

    it('shows anything else as it came', () => {
        expect(formatDay('next week', format)).toBe('next week');
        expect(formatDay(null, format)).toBe('');
    });
});

describe('useSavings', () => {
    it('asks for the last 30 UTC days of the organization by default', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
        const { api, card } = setup();
        await settle();

        expect(DEFAULT_PRESET).toBe('30d');
        expect(api.getSavings).toHaveBeenCalledWith({ from: '2026-11-11', to: '2026-12-10', libraryId: null });
        expect(card.compressionRows.value).toEqual([
            ['Originaldateien', '1000 B'],
            ['Größte ausgelieferte Version', '250 B'],
            ['Größenreduktion', '75|1 %'],
        ]);
        expect(card.period.value).toBe('2026-11-11 – 2026-12-10');
    });

    it('counts UTC days, not the local calendar day, west and east of UTC', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        // 02:30 UTC on 10 December: still 9 December in New York, already afternoon in Auckland.
        vi.setSystemTime(new Date('2026-12-10T02:30:00Z'));
        for (const zone of ['America/New_York', 'Pacific/Auckland']) {
            process.env.TZ = zone;
            unmount();
            const { api } = setup();
            await settle();

            expect(api.getSavings).toHaveBeenLastCalledWith({ from: '2026-11-11', to: '2026-12-10', libraryId: null });
        }
    });

    it('asks for this month from its first UTC day', async () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-01T00:30:00Z'));
        process.env.TZ = 'America/Los_Angeles';
        const { api, card } = setup();
        await settle();

        card.setPreset('month');
        await settle();

        expect(api.getSavings).toHaveBeenLastCalledWith({ from: '2026-12-01', to: '2026-12-01', libraryId: null });
    });

    it('asks without a period since the start and shows all_time then', async () => {
        const { api, card } = setup();
        await settle();

        card.setPreset('all');
        await settle();

        expect(api.getSavings).toHaveBeenLastCalledWith({ libraryId: null });
        expect(card.trafficRows.value[0]).toEqual(['Über das CDN ausgeliefert', '1000 B']);
        expect(card.period.value).toBe('');
    });

    it('narrows to the selected library', async () => {
        const { api, card } = setup();
        await settle();

        card.setOnlyLibrary(true);
        await settle();

        expect(api.getSavings.mock.calls.at(-1)[0].libraryId).toBe('lib-a');
    });

    it('says when there is no CDN traffic, or none for the period', async () => {
        const without = setup({ answer: figures({ traffic_available: false }) });
        await settle();
        expect(without.card.traffic.value).toBeNull();

        unmount();
        const empty = setup({ answer: figures({ range: null }) });
        await settle();
        expect(empty.card.savings.value.traffic_available).toBe(true);
        expect(empty.card.traffic.value).toBeNull();
    });

    it('lets only the newest answer write', async () => {
        const { api, card } = setup();
        await settle();
        let answerOld;
        api.getSavings
            .mockImplementationOnce(() => new Promise((resolve) => (answerOld = resolve)))
            .mockResolvedValueOnce(figures({ compression: { videos: 9 } }));

        card.setPreset('7d');
        card.setPreset('90d');
        await settle();
        answerOld(figures({ compression: { videos: 1 } }));
        await settle();

        expect(card.compression.value.videos).toBe(9);
        expect(card.isLoading.value).toBe(false);
    });

    it('keeps an error for the API notice', async () => {
        const { api, card } = setup();
        await settle();
        api.getSavings.mockRejectedValue(Object.assign(new Error('API'), { statusCode: 502, body: {} }));

        card.setPreset('7d');
        await settle();

        expect(card.error.value).toMatchObject({ statusCode: 502 });
        expect(card.savings.value).toBeNull();
    });
});
