<script setup lang="ts">
/**
 * The VideoOptimizer page, built like the administration's `scalecommerce-vo-list`: the library
 * selection on top, the selected library's tabs below. Without any library the page opens in
 * create mode, and while the libraries cannot be loaded it shows only the reason.
 */
import {
    SdkAlert,
    SdkButton,
    SdkCard,
    SdkPage,
    SdkSelect,
    SdkTabs,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NSpin } from 'naive-ui';
import { computed, onMounted, ref, watch } from 'vue';

import ApiNotice from '../components/ApiNotice.vue';
import LibraryActions from '../components/LibraryActions.vue';
import LibraryForm from '../components/LibraryForm.vue';
import SavingsCard from '../components/SavingsCard.vue';
import SubtitleLanguages from '../components/SubtitleLanguages.vue';
import VideoGallery from '../components/VideoGallery.vue';
import WebhookCard from '../components/WebhookCard.vue';
import { useVideoOptimizer } from '../context';
import { isMediaManaged } from '../ladder';
import { libraryMeta } from '../libraryForm';
import { useLibraryEditor } from '../useLibraryEditor';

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

const editor = useLibraryEditor(ctx, api);
const {
    libraries,
    selectedId,
    loadError,
    mode,
    activeTab,
    encodings,
    form,
    activeLibrary,
} = editor;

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
const subtitle = computed(() =>
    activeLibrary.value
        ? libraryMeta(activeLibrary.value, {
              videos: t('scalecommerce-vo.library.videoCount'),
              since: t('scalecommerce-vo.library.since'),
              fileSize: (bytes) => ctx.format.fileSize(bytes),
              date: (value) => ctx.format.date(value),
          })
        : undefined
);
const mediaManaged = computed(() => isMediaManaged(activeLibrary.value));
// "New library" needs the creator role; "Cancel" needs a library to return to.
const showCreateToggle = computed(
    () =>
        !loadError.value &&
        (mode.value === 'create' ? !!selectedId.value : editor.canCreate.value)
);
const showSave = computed(
    () =>
        !loadError.value &&
        (mode.value === 'create' ||
            (!!selectedId.value && activeTab.value === 'library'))
);
const showLibraryActions = computed(
    () =>
        mode.value !== 'create' &&
        !!activeLibrary.value &&
        (editor.canUpdate.value || editor.canDelete.value)
);

function onSelectLibrary(value: string | string[] | null): void {
    if (typeof value === 'string') {
        editor.selectLibrary(value);
    }
}

function onToggleCreate(): void {
    if (mode.value === 'create') {
        editor.cancelCreate();
    } else {
        editor.startCreate();
    }
}

// The tab bar is gone while creating, and when it comes back the tab in the URL wins over the
// page's choice. Leaving create mode therefore writes the page's tab (Videos after a create)
// into the URL.
watch(mode, (current, previous) => {
    const route = ctx.router.currentRoute.value;
    if (
        previous === 'create' &&
        current === 'edit' &&
        route.query.tab !== activeTab.value
    ) {
        void ctx.router.replace({
            query: { ...route.query, tab: activeTab.value },
            hash: route.hash,
        });
    }
});

// The administration renders the subtitle languages, the webhook and the savings card with v-if,
// so they are fetched afresh each time their tab is opened (counts, deliveries and figures change
// meanwhile). The tabs keep visited panels mounted, so a new key does the same here.
const tabVisits = ref<Record<string, number>>({});
watch(activeTab, (tab) => {
    tabVisits.value = {
        ...tabVisits.value,
        [tab]: (tabVisits.value[tab] ?? 0) + 1,
    };
});

onMounted(editor.init);
</script>

<template>
    <SdkPage
        :title="t('scalecommerce-vo.list.pageTitle')"
        test-id="scalecommerce-vo"
    >
        <template #actions>
            <SdkButton
                v-if="showCreateToggle"
                variant="secondary"
                :disabled="editor.isBusy.value"
                test-id="scalecommerce-vo-library-new"
                @click="onToggleCreate"
            >
                {{
                    mode === 'create'
                        ? t('scalecommerce-vo.library.cancel')
                        : t('scalecommerce-vo.library.new')
                }}
            </SdkButton>
            <SdkButton
                v-if="showSave"
                variant="primary"
                :loading="editor.isSaving.value"
                :disabled="!editor.canSave.value"
                test-id="scalecommerce-vo-library-save"
                @click="editor.save"
            >
                {{ t('scalecommerce-vo.library.save') }}
            </SdkButton>
        </template>

        <NSpin :show="editor.isBusy.value">
            <div class="scalecommerce-vo-page">
                <ApiNotice v-if="loadError" :error="loadError" />

                <template v-else>
                    <SdkCard
                        :title="t('scalecommerce-vo.library.title')"
                        :subtitle="subtitle"
                    >
                        <template v-if="showLibraryActions" #actions>
                            <LibraryActions
                                :library-name="activeLibrary?.name ?? ''"
                                :can-update="editor.canUpdate.value"
                                :can-delete="editor.canDelete.value"
                                :media-managed="mediaManaged"
                                :is-reprocessing="editor.isReprocessing.value"
                                :force-suggested="
                                    editor.forceSuggestedFor.value ===
                                    selectedId
                                "
                                @reprocess="editor.reprocess"
                                @delete="editor.remove"
                            />
                        </template>

                        <SdkSelect
                            :label="t('scalecommerce-vo.list.selectLibrary')"
                            :options="libraryOptions"
                            :model-value="selectedId"
                            :disabled="mode === 'create'"
                            test-id="scalecommerce-vo-library-select"
                            @update:model-value="onSelectLibrary"
                        />

                        <SdkAlert
                            v-if="!mediaManaged"
                            type="info"
                            class="scalecommerce-vo-page__notice"
                            data-testid="scalecommerce-vo-delivery-only"
                        >
                            {{ t('scalecommerce-vo.library.deliveryOnly') }}
                        </SdkAlert>
                    </SdkCard>

                    <LibraryForm
                        v-if="mode === 'create'"
                        v-model="form"
                        :encodings="encodings"
                        :library="null"
                        :readonly="!editor.canEditForm.value"
                    />

                    <!-- keep-visited: a running upload lives in the Videos panel and must survive a
                         look at another tab, as in the administration (v-show there). -->
                    <SdkTabs
                        v-if="showTabs"
                        v-model="activeTab"
                        :tabs="tabs"
                        :label="t('scalecommerce-vo.list.pageTitle')"
                        query-key="tab"
                        keep-visited
                        test-id="scalecommerce-vo-tabs"
                    >
                        <template #videos>
                            <VideoGallery
                                :library-id="selectedId"
                                mode="manage"
                            />
                        </template>
                        <template #library>
                            <LibraryForm
                                v-model="form"
                                :encodings="encodings"
                                :library="activeLibrary"
                                :readonly="!editor.canEditForm.value"
                            />
                        </template>
                        <template #subtitles>
                            <SubtitleLanguages :key="tabVisits.subtitles" />
                        </template>
                        <template #webhook>
                            <WebhookCard :key="tabVisits.webhook" />
                        </template>
                        <template #savings>
                            <SavingsCard
                                :key="tabVisits.savings"
                                :library-id="selectedId"
                            />
                        </template>
                    </SdkTabs>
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

.scalecommerce-vo-page__notice {
    margin-top: 16px;
}
</style>
