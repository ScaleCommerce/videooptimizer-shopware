<script setup lang="ts">
/**
 * The "Savings" tab, as the administration's `scalecommerce-vo-savings` card. The state lives
 * in `useSavings`.
 */
import {
    SdkCard,
    SdkSelect,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NSpin } from 'naive-ui';
import { computed, toRef } from 'vue';

import { useVideoOptimizer } from '../context';
import { plural } from '../snippets';
import { PRESETS, useSavings, type Preset } from '../useSavings';
import ApiNotice from './ApiNotice.vue';

const props = defineProps<{ libraryId: string | null }>();

const { ctx, api } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.savings.${key}`);

const card = useSavings(ctx, api, toRef(props, 'libraryId'));
const {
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
} = card;

const presetOptions = PRESETS.map((value) => ({
    value,
    label: t(`preset_${value}`),
}));
const scopeOptions = computed(() => [
    { value: 'organization', label: t('scopeOrganization') },
    { value: 'library', label: t('scopeLibrary') },
]);
const compressionHint = computed(() =>
    plural(t('compressionHint'), compression.value?.videos ?? 0)
);

function onPreset(value: string | string[] | null): void {
    if (
        typeof value === 'string' &&
        (PRESETS as readonly string[]).includes(value)
    ) {
        card.setPreset(value as Preset);
    }
}

function onScope(value: string | string[] | null): void {
    if (typeof value === 'string') {
        card.setOnlyLibrary(value === 'library');
    }
}
</script>

<template>
    <SdkCard
        :title="t('title')"
        :subtitle="t('subtitle')"
        data-testid="scalecommerce-vo-savings"
    >
        <ApiNotice :error="error" />

        <div v-if="!error" class="scalecommerce-vo-savings">
            <div class="scalecommerce-vo-savings__filters">
                <SdkSelect
                    :model-value="preset"
                    :options="presetOptions"
                    :label="t('period')"
                    :filterable="false"
                    test-id="scalecommerce-vo-savings-period"
                    @update:model-value="onPreset"
                />
                <SdkSelect
                    v-if="libraryId"
                    :model-value="onlyLibrary ? 'library' : 'organization'"
                    :options="scopeOptions"
                    :label="t('scope')"
                    :filterable="false"
                    test-id="scalecommerce-vo-savings-scope"
                    @update:model-value="onScope"
                />
            </div>

            <NSpin :show="isLoading">
                <p
                    v-if="isLoading && !savings"
                    class="scalecommerce-vo-savings__hint"
                >
                    {{ t('loading') }}
                </p>

                <template v-if="savings">
                    <h4 class="scalecommerce-vo-savings__heading">
                        {{ t('compressionTitle') }}
                    </h4>
                    <p class="scalecommerce-vo-savings__hint">
                        {{ compressionHint }}
                    </p>
                    <dl
                        class="scalecommerce-vo-savings__list"
                        data-testid="scalecommerce-vo-savings-compression"
                    >
                        <template v-for="row in compressionRows" :key="row[0]">
                            <dt>{{ row[0] }}</dt>
                            <dd>{{ row[1] }}</dd>
                        </template>
                    </dl>

                    <h4 class="scalecommerce-vo-savings__heading">
                        {{ t('trafficTitle') }}
                    </h4>
                    <p
                        v-if="!savings.traffic_available"
                        class="scalecommerce-vo-savings__hint"
                        data-testid="scalecommerce-vo-savings-no-traffic"
                    >
                        {{ t('noTraffic') }}
                    </p>
                    <p
                        v-else-if="!traffic"
                        class="scalecommerce-vo-savings__hint"
                        data-testid="scalecommerce-vo-savings-no-range"
                    >
                        {{ t('noRange') }}
                    </p>
                    <template v-else>
                        <p v-if="period" class="scalecommerce-vo-savings__hint">
                            {{ period }}
                        </p>
                        <dl
                            class="scalecommerce-vo-savings__list"
                            data-testid="scalecommerce-vo-savings-traffic"
                        >
                            <template v-for="row in trafficRows" :key="row[0]">
                                <dt>{{ row[0] }}</dt>
                                <dd>{{ row[1] }}</dd>
                            </template>
                        </dl>
                        <p class="scalecommerce-vo-savings__hint">
                            {{ t('estimate') }}
                        </p>
                    </template>
                </template>
            </NSpin>
        </div>
    </SdkCard>
</template>

<style scoped>
.scalecommerce-vo-savings {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.scalecommerce-vo-savings__filters {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0 32px;
}

.scalecommerce-vo-savings__heading {
    margin: 12px 0 4px;
    font-size: 14px;
    font-weight: 600;
}

.scalecommerce-vo-savings__hint {
    margin: 0 0 8px;
    color: var(--theme-text-secondary);
    font-size: 12px;
}

.scalecommerce-vo-savings__list {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 24px;
    margin: 0;
}

.scalecommerce-vo-savings__list dt {
    color: var(--theme-text-secondary);
}

.scalecommerce-vo-savings__list dd {
    margin: 0;
    font-weight: 600;
}
</style>
