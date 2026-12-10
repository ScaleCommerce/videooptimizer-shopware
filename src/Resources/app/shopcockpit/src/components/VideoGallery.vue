<script setup lang="ts">
/**
 * A library's videos as tiles, as the administration's `scalecommerce-vo-video-gallery`.
 *
 * `manage` (the Videos tab): a ready tile opens the video detail, the context menu renames and
 * deletes. `select` (choosing a video for a product or a content element): a ready tile is
 * chosen (`select`), the chosen one is marked and named below the tiles.
 *
 * In both modes a creator can add videos (`VideoAdd`): in `manage` as its own card above the
 * tiles, in `select` below them. A new video that becomes ready is announced as `uploaded`.
 */
import {
    SdkAlert,
    SdkBadge,
    SdkButton,
    SdkCard,
    SdkConfirm,
    SdkEmptyState,
    SdkModal,
    SdkTextField,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NSpin } from 'naive-ui';
import { computed, onMounted, ref, toRef } from 'vue';

import { formatMetaLine } from '../../../administration/src/helper/video-meta.js';
import type { VoVideo } from '../api';
import { useVideoOptimizer } from '../context';
import {
    isSelectable,
    posterUrl,
    statusLabelKey,
    statusVariant,
    videoLabel,
} from '../gallery';
import { fill } from '../snippets';
import { useVideoGallery, type GalleryMode } from '../useVideoGallery';
import { useVideoUpload } from '../useVideoUpload';
import VideoAdd from './VideoAdd.vue';
import VideoDetail from './VideoDetail.vue';
import VideoFilter from './VideoFilter.vue';
import VideoTile from './VideoTile.vue';

const props = withDefaults(
    defineProps<{
        libraryId: string | null;
        mode?: GalleryMode;
        selectedUuid?: string | null;
        /** No choosing (the user may not change what the gallery chooses for). */
        readonly?: boolean;
    }>(),
    { mode: 'select', selectedUuid: null, readonly: false }
);
const emit = defineEmits<{
    select: [uuid: string];
    renamed: [uuid: string];
    deleted: [uuid: string];
    uploaded: [uuid: string];
}>();

const { ctx, api } = useVideoOptimizer();
const translate = (key: string) => ctx.i18n.t(key);
const t = (key: string) => translate(`scalecommerce-vo.gallery.${key}`);

const gallery = useVideoGallery(ctx, api, {
    libraryId: toRef(props, 'libraryId'),
    selectedUuid: toRef(props, 'selectedUuid'),
    mode: toRef(props, 'mode'),
});
const { videos, isLoading, isLoadingMore, cursor, deletingUuids } = gallery;

const upload = useVideoUpload(
    ctx,
    api,
    {
        libraryId: toRef(props, 'libraryId'),
        selectedUuid: toRef(props, 'selectedUuid'),
        readonly: toRef(props, 'readonly'),
    },
    {
        reloadList: gallery.loadVideos,
        ready: (uuid) => emit('uploaded', uuid),
    }
);

const filterRef = ref<InstanceType<typeof VideoFilter> | null>(null);
const renameTarget = ref<VoVideo | null>(null);
const renameTitle = ref('');
const deleteTarget = ref<VoVideo | null>(null);
const detailUuid = ref<string | null>(null);

const manage = computed(() => props.mode === 'manage');
const emptyTitle = computed(() =>
    props.libraryId ? t('empty') : t('emptyNoLibrary')
);
const selectedVideo = gallery.selectedVideo;
const selectedStatus = computed(() => {
    const status = selectedVideo.value?.status ?? '';
    const key = statusLabelKey(status);
    return key ? translate(key) : status;
});
const selectedMeta = computed(() =>
    selectedVideo.value ? formatMetaLine(selectedVideo.value, translate) : ''
);

function posterFor(video: VoVideo): string | null {
    return posterUrl(video, {
        broken: !!gallery.brokenPosters.value[video.uuid],
        bust: gallery.posterBust.value[video.uuid],
    });
}

function actionable(video: VoVideo): boolean {
    return manage.value
        ? video.status === 'ready'
        : isSelectable(video, props.readonly);
}

function onActivate(video: VoVideo): void {
    if (!actionable(video)) {
        return;
    }
    if (manage.value) {
        detailUuid.value = video.uuid;
    } else {
        emit('select', video.uuid);
    }
}

function onRename(video: VoVideo): void {
    renameTarget.value = video;
    renameTitle.value = video.title || '';
}

// The field exists only once the dialog has opened.
function focusRenameField(): void {
    document
        .querySelector<HTMLInputElement>(
            '[data-testid="scalecommerce-vo-rename-title"]'
        )
        ?.focus();
}

function closeRename(): void {
    renameTarget.value = null;
    renameTitle.value = '';
}

async function confirmRename(): Promise<void> {
    const video = renameTarget.value;
    const title = renameTitle.value;
    if (!video || !title.trim()) {
        return;
    }
    closeRename();
    if (await gallery.rename(video, title)) {
        emit('renamed', video.uuid);
    }
}

async function confirmDelete(): Promise<void> {
    const video = deleteTarget.value;
    deleteTarget.value = null;
    if (video && (await gallery.remove(video))) {
        emit('deleted', video.uuid);
    }
}

// Named by the dialog, as it may report after it closed (a save that ended later).
function onDetailUpdated(uuid: string): void {
    // A tag created in the dialog is offered by the filter right away.
    void filterRef.value?.loadTags();
    void gallery.refreshVideo(uuid);
}

onMounted(gallery.loadVideos);
</script>

<template>
    <div class="scalecommerce-vo-gallery-wrap">
        <SdkCard
            v-if="manage && upload.canCreate.value"
            :title="t('addHeading')"
            data-testid="scalecommerce-vo-gallery-add"
        >
            <VideoAdd :upload="upload" :library-id="libraryId" />
        </SdkCard>

        <component
            :is="manage ? SdkCard : 'div'"
            v-bind="
                manage
                    ? { title: translate('scalecommerce-vo.list.videosTitle') }
                    : {}
            "
            class="scalecommerce-vo-gallery"
            data-testid="scalecommerce-vo-gallery"
        >
            <VideoFilter
                :key="libraryId ?? ''"
                ref="filterRef"
                @change="gallery.setFilter"
            />

            <NSpin :show="isLoading">
                <div class="scalecommerce-vo-gallery__grid">
                    <VideoTile
                        v-for="video in videos"
                        :key="video.uuid"
                        :video="video"
                        :poster="posterFor(video)"
                        :actionable="actionable(video)"
                        :selected="!manage && video.uuid === selectedUuid"
                        :busy="deletingUuids.has(video.uuid)"
                        :show-tags="manage"
                        :can-update="manage && gallery.canUpdate.value"
                        :can-delete="manage && gallery.canDelete.value"
                        @activate="onActivate(video)"
                        @rename="onRename(video)"
                        @delete="deleteTarget = video"
                        @poster-error="gallery.markPosterBroken(video.uuid)"
                    />
                </div>

                <SdkEmptyState
                    v-if="!isLoading && !videos.length"
                    :title="emptyTitle"
                    compact
                />
            </NSpin>

            <template v-if="!manage">
                <VideoAdd
                    v-if="upload.canCreate.value"
                    class="scalecommerce-vo-gallery__add-panel"
                    :upload="upload"
                    :library-id="libraryId"
                />
                <SdkAlert
                    v-if="gallery.selectedMissing.value"
                    type="error"
                    class="scalecommerce-vo-gallery__missing"
                    data-testid="scalecommerce-vo-gallery-missing"
                >
                    {{ t('selectedMissing') }}
                </SdkAlert>
                <div
                    v-if="selectedVideo"
                    class="scalecommerce-vo-gallery__selection"
                    data-testid="scalecommerce-vo-gallery-selection"
                >
                    <strong>{{ videoLabel(selectedVideo) }}</strong>
                    <span
                        v-if="selectedMeta"
                        class="scalecommerce-vo-gallery__info"
                        >{{ selectedMeta }}</span
                    >
                    <SdkBadge :variant="statusVariant(selectedVideo.status)">
                        {{ selectedStatus }}
                    </SdkBadge>
                </div>
            </template>

            <div v-if="cursor" class="scalecommerce-vo-gallery__more">
                <SdkButton
                    variant="secondary"
                    :loading="isLoadingMore"
                    test-id="scalecommerce-vo-gallery-more"
                    @click="gallery.loadMore"
                >
                    {{ t('loadMore') }}
                </SdkButton>
            </div>

            <SdkModal
                :show="!!renameTarget"
                :title="t('rename')"
                :submit-label="t('rename')"
                :cancel-label="t('cancel')"
                :submit-disabled="!renameTitle.trim()"
                size="sm"
                test-id="scalecommerce-vo-rename-dialog"
                @update:show="(open: boolean) => !open && closeRename()"
                @opened="focusRenameField"
                @submit="confirmRename"
            >
                <SdkTextField
                    v-model="renameTitle"
                    :label="t('renamePrompt')"
                    test-id="scalecommerce-vo-rename-title"
                />
            </SdkModal>

            <SdkConfirm
                :show="!!deleteTarget"
                :title="t('confirmDeleteTitle')"
                :message="
                    fill(t('confirmDeleteText'), {
                        title: deleteTarget ? videoLabel(deleteTarget) : '',
                    })
                "
                :confirm-label="t('delete')"
                :cancel-label="t('cancel')"
                variant="danger"
                test-id="scalecommerce-vo-video-delete-dialog"
                @update:show="(open: boolean) => !open && (deleteTarget = null)"
                @confirm="confirmDelete"
            />

            <VideoDetail
                v-if="detailUuid"
                :uuid="detailUuid"
                :on-updated="onDetailUpdated"
                @close="detailUuid = null"
            />
        </component>
    </div>
</template>

<style scoped>
.scalecommerce-vo-gallery-wrap {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.scalecommerce-vo-gallery__add-panel {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--theme-border-primary);
}

.scalecommerce-vo-gallery__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 16px;
    min-height: 80px;
}

.scalecommerce-vo-gallery__missing {
    margin-top: 8px;
}

.scalecommerce-vo-gallery__selection {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
    padding: 12px 16px;
    border: 1px solid var(--theme-border-primary);
    border-radius: 8px;
}

.scalecommerce-vo-gallery__info {
    color: var(--theme-text-secondary);
    font-size: 12px;
}

.scalecommerce-vo-gallery__more {
    display: flex;
    justify-content: center;
    margin-top: 16px;
}
</style>
