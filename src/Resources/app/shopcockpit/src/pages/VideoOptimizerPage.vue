<script setup lang="ts">
/**
 * The VideoOptimizer page, built like the administration's `scalecommerce-vo-list`: the library
 * selection on top, the selected library's tabs below. Without any library the page opens in
 * create mode, and while the libraries cannot be loaded it shows only the reason.
 */
import {
    SdkCard,
    SdkPage,
    SdkSelect,
    SdkTabs,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NSpin } from 'naive-ui';
import { computed, onMounted, ref } from 'vue';

import ApiNotice from '../components/ApiNotice.vue';
import { useVideoOptimizer } from '../context';
import { useLibraries } from '../useLibraries';

type Mode = 'edit' | 'create';

const TAB_KEYS = [
    'videos',
    'library',
    'subtitles',
    'webhook',
    'savings',
] as const;
const TAB_LABEL_KEYS: Record<(typeof TAB_KEYS)[number], string> = {
    videos: 'scalecommerce-vo.list.tabVideos',
    library: 'scalecommerce-vo.list.tabLibrary',
    subtitles: 'scalecommerce-vo.list.tabSubtitles',
    webhook: 'scalecommerce-vo.list.tabWebhook',
    savings: 'scalecommerce-vo.list.tabSavings',
};

const { ctx, api } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(key);

const { libraries, selectedId, isLoading, loadError, load } = useLibraries(api);
const mode = ref<Mode>('edit');
const activeTab = ref<string>('videos');

const libraryOptions = computed(() =>
    libraries.value.map((library) => ({
        value: library.id,
        label: library.name,
    }))
);
const showTabs = computed(
    () => !loadError.value && mode.value !== 'create' && !!selectedId.value
);
const tabs = computed(() =>
    TAB_KEYS.map((key) => ({ key, label: t(TAB_LABEL_KEYS[key]) }))
);

async function loadLibraries(): Promise<void> {
    await load();
    // Without any library there is nothing to edit: offer the "new library" form.
    if (!loadError.value && !selectedId.value) {
        mode.value = 'create';
    }
}

function onSelectLibrary(value: string | string[] | null): void {
    if (typeof value !== 'string') {
        return;
    }
    selectedId.value = value;
    mode.value = 'edit';
}

onMounted(loadLibraries);
</script>

<template>
    <SdkPage
        :title="t('scalecommerce-vo.list.pageTitle')"
        test-id="scalecommerce-vo"
    >
        <NSpin :show="isLoading">
            <div class="scalecommerce-vo-page">
                <ApiNotice v-if="loadError" :error="loadError" />

                <template v-else>
                    <SdkCard :title="t('scalecommerce-vo.library.title')">
                        <SdkSelect
                            :label="t('scalecommerce-vo.list.selectLibrary')"
                            :options="libraryOptions"
                            :model-value="selectedId"
                            :disabled="mode === 'create'"
                            test-id="scalecommerce-vo-library-select"
                            @update:model-value="onSelectLibrary"
                        />
                    </SdkCard>

                    <SdkTabs
                        v-if="showTabs"
                        v-model="activeTab"
                        :tabs="tabs"
                        :label="t('scalecommerce-vo.list.pageTitle')"
                        query-key="tab"
                        test-id="scalecommerce-vo-tabs"
                    />
                </template>
            </div>
        </NSpin>
    </SdkPage>
</template>

<style scoped>
.scalecommerce-vo-page {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-height: 120px;
}
</style>
