import type {
    ExtensionContext,
    ExtensionFormat,
} from '@scalecommerce/shopcockpit-extension-sdk';
import { rangeForPreset } from '../../administration/src/helper/savings.js';
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue';

import type { VoApi, VoSavings, VoTrafficSavings } from './api';
import { createLatestRequest } from './latestRequest';

/** The periods of the administration's savings card; 30 days by default. */
export const PRESETS = ['all', '7d', '30d', '90d', 'month'] as const;
export type Preset = (typeof PRESETS)[number];
export const DEFAULT_PRESET: Preset = '30d';

/** A label and the formatted value of one row of the savings card. */
export type SavingsRow = [label: string, value: string];

type Formats = Pick<ExtensionFormat, 'fileSize' | 'number' | 'date'>;

/** `rangeForPreset` (plain JS): whole UTC days, or null for "since the start". */
type DayRange = { from: string; to: string } | null;

function finite(value: number | null | undefined): number | null {
    const number =
        value === null || value === undefined ? Number.NaN : Number(value);
    return Number.isFinite(number) ? number : null;
}

/** A size, or "-" when the API gave none (as the administration's `formatBytes`). */
export function formatSize(
    bytes: number | null | undefined,
    format: Formats
): string {
    const value = finite(bytes);
    return value === null || value < 0 ? '-' : format.fileSize(value);
}

/** A percentage with at most one decimal, or "-" (as the administration's `formatPercent`). */
export function formatShare(
    percent: number | null | undefined,
    format: Formats
): string {
    const value = finite(percent);
    return value === null
        ? '-'
        : `${format.number(value, { maximumFractionDigits: 1 })} %`;
}

/**
 * A UTC day of the API (`YYYY-MM-DD`) in the user's date format. Built from its parts as a
 * local date: parsed with `new Date('YYYY-MM-DD')` it would be UTC midnight, which a user west
 * of UTC sees as the day before. Anything else is shown as it came.
 */
export function formatDay(
    day: string | null | undefined,
    format: Formats
): string {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
    if (!match) {
        return day ?? '';
    }
    const [, year, month, date] = match;
    return format.date(new Date(Number(year), Number(month) - 1, Number(date)));
}

/**
 * What VideoOptimizer saves compared to serving the original files, as the administration's
 * `scalecommerce-vo-savings` card shows it: the file-size reduction of the encoded versions and
 * the estimated bandwidth saved, for the organization or the selected library and a period. The
 * periods are UTC days, computed by the administration's `rangeForPreset`, deliberately as the
 * plugin does it and not by the shop's calendar day.
 */
export function useSavings(
    ctx: ExtensionContext,
    api: VoApi,
    libraryId: Ref<string | null>
) {
    const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.savings.${key}`);

    const savings = ref<VoSavings | null>(null);
    // The reason the figures could not be loaded, for the API notice.
    const error = ref<unknown>(null);
    const isLoading = ref(false);
    const preset = ref<Preset>(DEFAULT_PRESET);
    const onlyLibrary = ref(false);
    const requests = createLatestRequest();
    let unmounted = false;

    const compression = computed(() => savings.value?.compression ?? null);
    // The period if one is chosen, else everything since tracking began.
    const traffic = computed<VoTrafficSavings | null>(() => {
        if (!savings.value?.traffic_available) {
            return null;
        }
        return preset.value === 'all'
            ? (savings.value.all_time ?? null)
            : (savings.value.range ?? null);
    });
    const compressionRows = computed<SavingsRow[]>(() => {
        const value = compression.value;
        if (!value) {
            return [];
        }
        return [
            [t('original'), formatSize(value.original_bytes, ctx.format)],
            [t('encoded'), formatSize(value.encoded_bytes, ctx.format)],
            [t('reduced'), formatShare(value.reduced_percent, ctx.format)],
        ];
    });
    const trafficRows = computed<SavingsRow[]>(() => {
        const value = traffic.value;
        if (!value) {
            return [];
        }
        return [
            [t('delivered'), formatSize(value.delivered_bytes, ctx.format)],
            [
                t('estimatedOriginal'),
                formatSize(value.estimated_original_bytes, ctx.format),
            ],
            [t('saved'), formatSize(value.saved_bytes, ctx.format)],
            [t('savedPercent'), formatShare(value.saved_percent, ctx.format)],
        ];
    });
    const period = computed(() => {
        const value = traffic.value;
        if (!value?.from) {
            return '';
        }
        return `${formatDay(value.from, ctx.format)} – ${formatDay(value.to, ctx.format)}`;
    });

    async function load(): Promise<void> {
        const request = requests.next();
        isLoading.value = true;
        error.value = null;
        try {
            const range = rangeForPreset(preset.value) as DayRange;
            const result = await api.getSavings({
                ...(range ?? {}),
                libraryId:
                    onlyLibrary.value && libraryId.value
                        ? libraryId.value
                        : null,
            });
            if (unmounted || !requests.isLatest(request)) {
                return;
            }
            savings.value = result;
        } catch (caught) {
            if (unmounted || !requests.isLatest(request)) {
                return;
            }
            savings.value = null;
            error.value = caught;
        } finally {
            if (!unmounted && requests.isLatest(request)) {
                isLoading.value = false;
            }
        }
    }

    function setPreset(next: Preset): void {
        if (next !== preset.value) {
            preset.value = next;
            void load();
        }
    }

    function setOnlyLibrary(next: boolean): void {
        if (next !== onlyLibrary.value) {
            onlyLibrary.value = next;
            void load();
        }
    }

    watch(libraryId, () => void load());

    onBeforeUnmount(() => {
        unmounted = true;
        requests.cancel();
    });

    void load();

    return {
        savings,
        error,
        isLoading,
        preset,
        onlyLibrary,
        compression,
        traffic,
        compressionRows,
        trafficRows,
        period,
        load,
        setPreset,
        setOnlyLibrary,
    };
}
