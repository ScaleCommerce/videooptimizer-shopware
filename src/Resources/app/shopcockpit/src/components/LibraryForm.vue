<script setup lang="ts">
/**
 * The library form of the administration's list page: basic data, the encoding ladder and the
 * quality, with the hints for a changed ladder or quality.
 */
import {
    SdkAlert,
    SdkBadge,
    SdkCard,
    SdkSelect,
    SdkTextarea,
    SdkTextField,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NCheckbox } from 'naive-ui';
import { computed } from 'vue';

import type { VoEncodingOption, VoEncodings, VoLibrary } from '../api';
import { useVideoOptimizer } from '../context';
import {
    isMediaManaged,
    type LadderGroup,
    optionDisabled,
    toggleKey,
} from '../ladder';
import {
    ladderChanged,
    type LibraryForm,
    QUALITIES,
    qualityChanged,
} from '../libraryForm';

const props = defineProps<{
    encodings: VoEncodings;
    /** The library being edited; null while creating one. */
    library: VoLibrary | null;
    /** Read-only without the permission for the current mode. */
    readonly: boolean;
}>();
const form = defineModel<LibraryForm>({ required: true });

const { ctx } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.library.${key}`);

const GROUPS: LadderGroup[] = ['codecs', 'resolutions'];

const mediaManaged = computed(() => isMediaManaged(props.library));
const qualityOptions = computed(() =>
    QUALITIES.map((value) => ({ value, label: t(`quality_${value}`) }))
);
const showLadderHint = computed(() =>
    ladderChanged(form.value, props.encodings, props.library)
);
const showQualityHint = computed(() =>
    qualityChanged(form.value, props.library)
);

function isLocked(option: VoEncodingOption, group: LadderGroup): boolean {
    return (
        props.readonly ||
        optionDisabled(option, group, {
            library: props.library,
            selected: form.value[group],
        })
    );
}

function toggle(group: LadderGroup, key: string): void {
    form.value[group] = toggleKey(form.value[group], key);
}

function onQuality(value: string | string[] | null): void {
    if (typeof value === 'string' && value !== '') {
        form.value.quality = value;
    }
}
</script>

<template>
    <div class="scalecommerce-vo-library-form">
        <SdkCard :title="t('basicDataTitle')">
            <div class="scalecommerce-vo-library-form__columns">
                <SdkTextField
                    v-model="form.name"
                    :label="t('name')"
                    :disabled="readonly"
                    required
                    test-id="scalecommerce-vo-library-name"
                />
                <SdkTextarea
                    v-model="form.description"
                    :label="t('description')"
                    :disabled="readonly"
                    test-id="scalecommerce-vo-library-description"
                />
            </div>
        </SdkCard>

        <SdkCard :title="t('encodingTitle')">
            <div class="scalecommerce-vo-library-form__columns">
                <div
                    v-for="group in GROUPS"
                    :key="group"
                    class="scalecommerce-vo-library-form__ladder"
                    :data-testid="`scalecommerce-vo-ladder-${group}`"
                >
                    <span class="scalecommerce-vo-library-form__label">{{
                        t(group)
                    }}</span>
                    <div
                        v-for="option in encodings[group]"
                        :key="option.key"
                        class="scalecommerce-vo-library-form__option"
                    >
                        <NCheckbox
                            :checked="form[group].includes(option.key)"
                            :disabled="isLocked(option, group)"
                            :data-testid="`scalecommerce-vo-ladder-${group}-${option.key}`"
                            @update:checked="toggle(group, option.key)"
                        >
                            {{ option.label }}
                        </NCheckbox>
                        <SdkBadge
                            v-if="option.access === 'addon'"
                            variant="info"
                        >
                            {{ t('addon') }}
                        </SdkBadge>
                    </div>
                </div>
            </div>

            <div class="scalecommerce-vo-library-form__quality">
                <SdkSelect
                    :label="t('quality')"
                    :options="qualityOptions"
                    :model-value="form.quality"
                    :disabled="readonly || !mediaManaged"
                    :hint="t('qualityHelp')"
                    :clearable="false"
                    :filterable="false"
                    test-id="scalecommerce-vo-library-quality"
                    @update:model-value="onQuality"
                />
                <p class="scalecommerce-vo-library-form__note">
                    {{ t('qualityApplyNote') }}
                </p>
            </div>

            <SdkAlert
                v-if="showLadderHint"
                type="warning"
                data-testid="scalecommerce-vo-ladder-changed"
            >
                {{ t('ladderChangedHint') }}
            </SdkAlert>
            <SdkAlert
                v-if="showQualityHint"
                type="warning"
                data-testid="scalecommerce-vo-quality-changed"
            >
                {{ t('qualityChangedHint') }}
            </SdkAlert>
        </SdkCard>
    </div>
</template>

<style scoped>
.scalecommerce-vo-library-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.scalecommerce-vo-library-form__columns {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 0 32px;
}

.scalecommerce-vo-library-form__ladder {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
}

.scalecommerce-vo-library-form__label {
    font-weight: 600;
}

.scalecommerce-vo-library-form__option {
    display: flex;
    align-items: center;
    gap: 8px;
}

.scalecommerce-vo-library-form__quality {
    max-width: 480px;
    margin-bottom: 16px;
}

.scalecommerce-vo-library-form__note {
    margin: 8px 0 0;
    opacity: 0.75;
}
</style>
