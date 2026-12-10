<script setup lang="ts">
/**
 * Tags and metadata of a video in the detail dialog, as the administration's
 * `scalecommerce-vo-video-tags` with its tag picker. The state lives in `useVideoTags`.
 *
 * The dialog is a form, so every button here is `type="button"`: Enter in a field must not
 * close the dialog.
 */
import {
    SdkAlert,
    SdkButton,
    SdkTagInput,
    SdkTextField,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { toRef } from 'vue';

import type { VoVideo } from '../api';
import { useVideoOptimizer } from '../context';
import { useVideoTags } from '../useVideoTags';

const props = defineProps<{
    video: VoVideo;
    /**
     * A function, not an event: a save that ends after the dialog closed must still reach the
     * gallery, and Vue drops events of an unmounted component.
     */
    onSaved: (video: Partial<VoVideo>) => void;
}>();

const { ctx, api } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.${key}`);

const form = useVideoTags(ctx, api, toRef(props, 'video'), {
    saved: (video) => props.onSaved(video),
});
const {
    tags,
    rows,
    suggestions,
    isSaving,
    canUpdate,
    problem,
    canSave,
    canAddRow,
} = form;
</script>

<template>
    <div class="scalecommerce-vo-tags" data-testid="scalecommerce-vo-tags">
        <p
            v-if="!canUpdate && !tags.length"
            class="scalecommerce-vo-tags__hint"
        >
            {{ t('tags.empty') }}
        </p>
        <SdkTagInput
            :model-value="tags"
            :label="t('tags.title')"
            :placeholder="t('tags.newPlaceholder')"
            :disabled="!canUpdate"
            test-id="scalecommerce-vo-tags-input"
            @update:model-value="form.setTags"
        />
        <div
            v-if="suggestions.length && canUpdate"
            class="scalecommerce-vo-tags__suggestions"
            data-testid="scalecommerce-vo-tags-suggestions"
        >
            <span class="scalecommerce-vo-tags__suggestions-label">
                {{ t('tags.existing') }}
            </span>
            <button
                v-for="tag in suggestions"
                :key="tag.name"
                type="button"
                class="scalecommerce-vo-tags__suggestion"
                @click="form.pickTag(tag.name)"
            >
                {{ tag.name }} ({{ tag.video_count ?? 0 }})
            </button>
        </div>

        <strong class="scalecommerce-vo-tags__heading">
            {{ t('metadata.title') }}
        </strong>
        <p class="scalecommerce-vo-tags__hint">{{ t('metadata.hint') }}</p>

        <div
            v-for="(row, index) in rows"
            :key="index"
            class="scalecommerce-vo-tags__row"
            :data-testid="`scalecommerce-vo-metadata-row-${index}`"
        >
            <SdkTextField
                v-model="row.key"
                :label="t('metadata.key')"
                :disabled="!canUpdate"
                maxlength="40"
            />
            <SdkTextField
                v-model="row.value"
                :label="t('metadata.value')"
                :disabled="!canUpdate"
                maxlength="64"
            />
            <SdkButton
                v-if="canUpdate"
                type="button"
                variant="secondary"
                size="sm"
                @click="form.removeRow(index)"
            >
                {{ t('metadata.remove') }}
            </SdkButton>
        </div>

        <SdkAlert
            v-if="problem"
            type="error"
            data-testid="scalecommerce-vo-metadata-problem"
        >
            {{ t(`metadata.problem_${problem}`) }}
        </SdkAlert>

        <div v-if="canUpdate" class="scalecommerce-vo-tags__actions">
            <SdkButton
                type="button"
                variant="secondary"
                size="sm"
                :disabled="!canAddRow"
                test-id="scalecommerce-vo-metadata-add"
                @click="form.addRow"
            >
                {{ t('metadata.add') }}
            </SdkButton>
            <SdkButton
                type="button"
                variant="primary"
                size="sm"
                :disabled="!canSave"
                :loading="isSaving"
                test-id="scalecommerce-vo-tags-save"
                @click="form.save"
            >
                {{ t('tags.save') }}
            </SdkButton>
        </div>
    </div>
</template>

<style scoped>
.scalecommerce-vo-tags {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.scalecommerce-vo-tags__hint {
    margin: 0;
    color: var(--theme-text-secondary);
    font-size: 12px;
}

.scalecommerce-vo-tags__heading {
    margin-top: 8px;
}

.scalecommerce-vo-tags__suggestions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 12px;
}

.scalecommerce-vo-tags__suggestions-label {
    color: var(--theme-text-secondary);
}

.scalecommerce-vo-tags__suggestion {
    padding: 2px 8px;
    border: 1px solid var(--theme-border-primary);
    border-radius: 999px;
    background: var(--theme-bg-primary);
    color: var(--theme-text-primary);
    font-size: 12px;
    cursor: pointer;
}

.scalecommerce-vo-tags__suggestion:hover {
    border-color: var(--theme-primary);
    color: var(--theme-primary);
}

.scalecommerce-vo-tags__row {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 12px;
    align-items: end;
}

.scalecommerce-vo-tags__actions {
    display: flex;
    gap: 8px;
}
</style>
