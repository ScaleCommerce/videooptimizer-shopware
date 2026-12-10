<script setup lang="ts">
/**
 * The video detail dialog of the administration's `scalecommerce-vo-video-detail`: player,
 * preview image from the frames, own poster from a file or the media library. The state lives
 * in `useVideoDetail`; the dialog is mounted only while it is open.
 */
import {
    SdkButton,
    SdkField,
    SdkMediaPicker,
    SdkModal,
    type SdkPickedMedia,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { computed, ref } from 'vue';

import { useVideoOptimizer } from '../context';
import { POSTER_CONTENT_TYPES } from '../poster';
import { useVideoDetail } from '../useVideoDetail';
import VideoSubtitles from './VideoSubtitles.vue';
import VideoTags from './VideoTags.vue';

const props = defineProps<{
    uuid: string;
    /**
     * The poster, tags or metadata of this video changed. A function, not an event, so a save
     * that ends after the dialog closed still refreshes the tile: Vue drops events of an
     * unmounted component.
     */
    onUpdated: (uuid: string) => void;
}>();
const emit = defineEmits<{ close: [] }>();

const { ctx, api } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.detail.${key}`);

const detail = useVideoDetail(ctx, api, props.uuid, {
    updated: () => props.onUpdated(props.uuid),
});
const {
    video,
    thumbnails,
    frameSrc,
    playerEl,
    playerError,
    canPlay,
    canUpdate,
    poster,
    hasCustomPoster,
    activeFrame,
    metaLine,
    busy,
    statusText,
} = detail;

const title = computed(() =>
    video.value ? video.value.title || video.value.uuid : ''
);
// A new key empties the native file input, so the same file can be chosen again.
const fileInputKey = ref(0);
// The picker is only a way to choose an image; it never keeps one.
const pickedMediaId = ref<string | null>(null);

function onFileChange(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    fileInputKey.value += 1;
    if (file) {
        void detail.uploadPoster(file);
    }
}

// Only the implicit submit of a text field; the field's own Enter handling (adding a tag) runs
// before this, on the field itself.
function preventSubmit(event: KeyboardEvent): void {
    if (event.target instanceof HTMLInputElement) {
        event.preventDefault();
    }
}

function onMediaSelect(media: SdkPickedMedia | null): void {
    pickedMediaId.value = null;
    void detail.posterFromMedia(media);
}
</script>

<template>
    <SdkModal
        :show="true"
        :title="title"
        :submit-label="t('done')"
        :show-cancel="false"
        size="xl"
        test-id="scalecommerce-vo-detail"
        @update:show="(open: boolean) => !open && emit('close')"
        @submit="emit('close')"
    >
        <div v-if="video" class="scalecommerce-vo-detail">
            <div class="scalecommerce-vo-detail__poster">
                <video
                    v-if="canPlay && !playerError"
                    ref="playerEl"
                    controls
                    playsinline
                    preload="metadata"
                    :poster="poster ?? undefined"
                    :aria-label="title"
                    data-testid="scalecommerce-vo-detail-player"
                />
                <img v-else-if="poster" :src="poster" :alt="title" />
                <p
                    v-if="playerError"
                    class="scalecommerce-vo-detail__player-error"
                    role="status"
                    data-testid="scalecommerce-vo-detail-player-error"
                >
                    {{ t('playerUnavailable') }}
                </p>
            </div>
            <p class="scalecommerce-vo-detail__meta">{{ metaLine }}</p>

            <strong>{{ t('previewImage') }}</strong>
            <div class="scalecommerce-vo-detail__frames">
                <button
                    v-for="thumb in thumbnails"
                    :key="thumb.index"
                    type="button"
                    class="scalecommerce-vo-detail__frame"
                    :class="{ 'is-active': activeFrame === thumb.index }"
                    :aria-pressed="activeFrame === thumb.index"
                    :aria-label="`${t('frame')} ${thumb.index + 1}`"
                    :disabled="busy || !canUpdate"
                    :data-testid="`scalecommerce-vo-detail-frame-${thumb.index}`"
                    @click="detail.pickFrame(thumb.index)"
                >
                    <img
                        v-if="frameSrc[thumb.index]"
                        :src="frameSrc[thumb.index]"
                        alt=""
                    />
                    <span
                        v-else
                        class="scalecommerce-vo-detail__frame-loading"
                    />
                </button>
            </div>

            <div v-if="canUpdate" class="scalecommerce-vo-detail__custom">
                <SdkField
                    :label="t('uploadCustom')"
                    control-id="scalecommerce-vo-detail-file"
                >
                    <input
                        id="scalecommerce-vo-detail-file"
                        :key="fileInputKey"
                        type="file"
                        :accept="POSTER_CONTENT_TYPES.join(',')"
                        class="scalecommerce-vo-detail__file"
                        data-testid="scalecommerce-vo-detail-poster-file"
                        :disabled="busy"
                        @change="onFileChange"
                    />
                </SdkField>
                <SdkMediaPicker
                    v-model="pickedMediaId"
                    :label="t('fromMedia')"
                    :mime-types="POSTER_CONTENT_TYPES"
                    :disabled="busy"
                    test-id="scalecommerce-vo-detail-media"
                    @select="onMediaSelect"
                />
                <div v-if="hasCustomPoster">
                    <SdkButton
                        type="button"
                        variant="danger"
                        size="sm"
                        :disabled="busy"
                        test-id="scalecommerce-vo-detail-remove-poster"
                        @click="detail.removeCustomPoster"
                    >
                        {{ t('removeCustom') }}
                    </SdkButton>
                </div>
            </div>

            <p
                v-if="statusText"
                class="scalecommerce-vo-detail__status"
                role="status"
                data-testid="scalecommerce-vo-detail-status"
            >
                {{ statusText }}
            </p>

            <!-- Enter in a field would submit the dialog's form, which closes it with unsaved input. -->
            <VideoTags
                :video="video"
                :on-saved="detail.applySaved"
                @keydown.enter="preventSubmit"
            />

            <VideoSubtitles :uuid="uuid" />
        </div>
    </SdkModal>
</template>

<style scoped>
.scalecommerce-vo-detail {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.scalecommerce-vo-detail__poster {
    position: relative;
    background: #000;
    border-radius: 8px;
    overflow: hidden;
    aspect-ratio: 16 / 9;
}

.scalecommerce-vo-detail__poster video,
.scalecommerce-vo-detail__poster img {
    width: 100%;
    height: 100%;
    object-fit: contain;
}

.scalecommerce-vo-detail__player-error {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    margin: 0;
    padding: 8px 12px;
    background: rgba(0, 0, 0, 0.6);
    color: #fff;
    font-size: 13px;
}

.scalecommerce-vo-detail__meta {
    margin: 0;
    color: var(--theme-text-secondary);
    font-size: 12px;
}

.scalecommerce-vo-detail__frames {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 8px;
}

.scalecommerce-vo-detail__frame {
    padding: 0;
    border: 2px solid transparent;
    border-radius: 6px;
    background: var(--theme-bg-secondary);
    aspect-ratio: 16 / 9;
    overflow: hidden;
    cursor: pointer;
}

.scalecommerce-vo-detail__frame:disabled {
    cursor: default;
}

.scalecommerce-vo-detail__frame.is-active {
    border-color: var(--theme-primary);
}

.scalecommerce-vo-detail__frame img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.scalecommerce-vo-detail__frame-loading {
    display: block;
    width: 100%;
    height: 100%;
    background: var(--theme-bg-tertiary);
}

.scalecommerce-vo-detail__custom {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px 24px;
    align-items: start;
}

.scalecommerce-vo-detail__file {
    width: 100%;
    padding: 12px;
    border: 1px dashed var(--theme-border-primary);
    border-radius: 8px;
    cursor: pointer;
}

.scalecommerce-vo-detail__status {
    margin: 0;
    color: var(--theme-text-secondary);
    font-size: 13px;
}
</style>
