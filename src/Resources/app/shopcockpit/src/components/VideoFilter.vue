<script setup lang="ts">
/**
 * The video list's filters, as the administration's `scalecommerce-vo-video-filter`: the
 * organisation's tags (all chosen ones must match) and one metadata key with its exact value.
 * Emits the whole filter on every change; a typed metadata filter waits a moment first.
 */
import {
    SdkButton,
    SdkSelect,
    SdkTextField,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

import type { VoTag } from '../api';
import { useVideoOptimizer } from '../context';
import { createLatestRequest } from '../latestRequest';
import {
    isFilterActive,
    METADATA_FILTER_DELAY_MS,
    metadataFilter,
    type VideoFilter,
} from '../gallery';

const emit = defineEmits<{ change: [filter: VideoFilter] }>();

const { ctx, api } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.filter.${key}`);

const tags = ref<string[]>([]);
const available = ref<VoTag[]>([]);
const metadataKey = ref('');
const metadataValue = ref('');
let timer: ReturnType<typeof setTimeout> | undefined;
let unmounted = false;

const current = computed<VideoFilter>(() => ({
    tags: tags.value,
    metadata: metadataFilter(metadataKey.value, metadataValue.value),
}));
// The tag filter needs tags to choose from, or a chosen one to remove.
const showTags = computed(
    () => available.value.length > 0 || tags.value.length > 0
);
const tagOptions = computed(() => {
    const names = new Set(available.value.map((tag) => tag.name));
    // A chosen tag that no video carries any more can still be removed.
    const chosenOnly = tags.value.filter((name) => !names.has(name));
    return [...available.value.map((tag) => tag.name), ...chosenOnly].map(
        (name) => ({ value: name, label: name })
    );
});

// Every save in the video detail reloads the list; an older answer must not drop a new tag.
const tagRequests = createLatestRequest();

async function loadTags(): Promise<void> {
    const request = tagRequests.next();
    try {
        const result = await api.getTags();
        if (!unmounted && tagRequests.isLatest(request)) {
            available.value = Array.isArray(result) ? result : [];
        }
    } catch {
        // The filter is a convenience; without tags only the metadata filter remains.
    }
}

function emitChange(): void {
    clearTimeout(timer);
    emit('change', current.value);
}

function onTagsChange(value: string | string[] | null): void {
    tags.value = Array.isArray(value) ? value : [];
    emitChange();
}

// Typing a metadata filter must not reload the list on every key.
function onMetadataInput(): void {
    clearTimeout(timer);
    timer = setTimeout(emitChange, METADATA_FILTER_DELAY_MS);
}

function onKeyInput(value: string): void {
    metadataKey.value = value;
    onMetadataInput();
}

function onValueInput(value: string): void {
    metadataValue.value = value;
    onMetadataInput();
}

function onClear(): void {
    tags.value = [];
    metadataKey.value = '';
    metadataValue.value = '';
    emitChange();
}

onMounted(loadTags);
onBeforeUnmount(() => {
    unmounted = true;
    clearTimeout(timer);
});

// A tag created in the video detail is offered right away.
defineExpose({ loadTags });
</script>

<template>
    <div class="scalecommerce-vo-filter" data-testid="scalecommerce-vo-filter">
        <SdkSelect
            v-if="showTags"
            class="scalecommerce-vo-filter__tags"
            :label="t('tags')"
            :options="tagOptions"
            :model-value="tags"
            multiple
            clearable
            test-id="scalecommerce-vo-filter-tags"
            @update:model-value="onTagsChange"
        />
        <!-- The administration's limits; the proxy rejects a longer value with a 400. -->
        <div class="scalecommerce-vo-filter__metadata">
            <SdkTextField
                :label="t('metadataKey')"
                :model-value="metadataKey"
                maxlength="40"
                test-id="scalecommerce-vo-filter-key"
                @update:model-value="onKeyInput"
            />
            <SdkTextField
                :label="t('metadataValue')"
                :model-value="metadataValue"
                maxlength="64"
                test-id="scalecommerce-vo-filter-value"
                @update:model-value="onValueInput"
            />
            <SdkButton
                v-if="isFilterActive(current)"
                variant="secondary"
                size="sm"
                test-id="scalecommerce-vo-filter-clear"
                @click="onClear"
            >
                {{ t('clear') }}
            </SdkButton>
        </div>
    </div>
</template>

<style scoped>
.scalecommerce-vo-filter {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-bottom: 16px;
}

.scalecommerce-vo-filter__metadata {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    align-items: end;
    gap: 12px;
}
</style>
