<script setup lang="ts">
/**
 * One video of the gallery: poster with status, title and meta line, in manage mode with the
 * context menu (rename, delete). The title is a real button, so keyboard and screen readers
 * reach the tile's action; the tile's own click is only a mouse convenience.
 */
import {
    SdkBadge,
    SdkButton,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NDropdown } from 'naive-ui';
import { computed } from 'vue';

import { formatMetaLine } from '../../../administration/src/helper/video-meta.js';
import type { VoVideo } from '../api';
import { useVideoOptimizer } from '../context';
import { statusLabelKey, statusVariant, videoLabel } from '../gallery';

const props = defineProps<{
    video: VoVideo;
    poster: string | null;
    /** The tile reacts to a click: a ready video, and in select mode not read-only. */
    actionable: boolean;
    selected: boolean;
    busy: boolean;
    showTags: boolean;
    canUpdate: boolean;
    canDelete: boolean;
}>();
const emit = defineEmits<{
    activate: [];
    rename: [];
    delete: [];
    posterError: [];
}>();

const { ctx } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(key);

const label = computed(() => videoLabel(props.video));
const metaLine = computed(() => formatMetaLine(props.video, t));
const statusText = computed(() => {
    const key = statusLabelKey(props.video.status);
    return key ? t(key) : props.video.status;
});
const menuOptions = computed(() => [
    ...(props.canUpdate
        ? [{ key: 'rename', label: t('scalecommerce-vo.gallery.rename') }]
        : []),
    ...(props.canDelete
        ? [{ key: 'delete', label: t('scalecommerce-vo.gallery.delete') }]
        : []),
]);
const showMenu = computed(() => menuOptions.value.length > 0 && !props.busy);

function onActivate(): void {
    if (props.actionable) {
        emit('activate');
    }
}

function onMenuSelect(key: string): void {
    if (key === 'rename') {
        emit('rename');
    } else if (key === 'delete') {
        emit('delete');
    }
}
</script>

<template>
    <div
        class="scalecommerce-vo-tile"
        :class="{
            'is-actionable': actionable,
            'is-selected': selected,
            'is-busy': busy,
        }"
        :data-testid="`scalecommerce-vo-tile-${video.uuid}`"
        @click="onActivate"
    >
        <div class="scalecommerce-vo-tile__poster">
            <img
                v-if="poster"
                :src="poster"
                alt=""
                @error="emit('posterError')"
            />
            <svg
                v-else
                class="scalecommerce-vo-tile__placeholder"
                viewBox="0 0 24 24"
                aria-hidden="true"
            >
                <path d="M8 5v14l11-7z" fill="currentColor" />
            </svg>
            <span class="scalecommerce-vo-tile__status">
                <SdkBadge
                    :variant="statusVariant(video.status)"
                    :title="statusText"
                >
                    {{ statusText }}
                </SdkBadge>
            </span>
            <span
                v-if="selected"
                class="scalecommerce-vo-tile__check"
                :title="t('scalecommerce-vo.gallery.selected')"
                >✓</span
            >
            <!-- Clicks in the menu must not activate the tile. -->
            <div
                v-if="showMenu"
                class="scalecommerce-vo-tile__actions"
                @click.stop
                @keydown.stop
            >
                <NDropdown
                    trigger="click"
                    :options="menuOptions"
                    @select="onMenuSelect"
                >
                    <SdkButton
                        variant="ghost"
                        size="sm"
                        :test-id="`scalecommerce-vo-tile-menu-${video.uuid}`"
                        >⋯</SdkButton
                    >
                </NDropdown>
            </div>
        </div>
        <button
            type="button"
            class="scalecommerce-vo-tile__title"
            :disabled="!actionable"
            :aria-pressed="selected ? 'true' : undefined"
            :title="label"
            @click.stop="onActivate"
        >
            {{ label }}
        </button>
        <span v-if="metaLine" class="scalecommerce-vo-tile__info">{{
            metaLine
        }}</span>
        <span
            v-if="showTags && video.tags && video.tags.length"
            class="scalecommerce-vo-tile__info"
            >{{ video.tags.join(', ') }}</span
        >
    </div>
</template>

<style scoped>
.scalecommerce-vo-tile {
    display: flex;
    flex-direction: column;
    gap: 8px;
    height: 100%;
    padding: 8px;
    border: 1px solid var(--theme-border-primary);
    border-radius: 8px;
    background: var(--theme-bg-primary);
    cursor: default;
}

.scalecommerce-vo-tile.is-actionable {
    cursor: pointer;
}

.scalecommerce-vo-tile.is-actionable:hover,
.scalecommerce-vo-tile.is-selected {
    border-color: var(--theme-primary);
}

.scalecommerce-vo-tile.is-selected {
    box-shadow: 0 0 0 2px var(--theme-primary-soft-strong);
    background: var(--theme-primary-soft);
}

.scalecommerce-vo-tile.is-busy {
    opacity: 0.5;
    pointer-events: none;
}

.scalecommerce-vo-tile__poster {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    border-radius: 4px;
    background: var(--theme-bg-tertiary);
    color: var(--theme-text-tertiary);
}

.scalecommerce-vo-tile__poster img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.scalecommerce-vo-tile__placeholder {
    width: 32px;
    height: 32px;
}

.scalecommerce-vo-tile__status {
    position: absolute;
    top: 4px;
    left: 4px;
    display: flex;
    max-width: calc(100% - 44px);
}

.scalecommerce-vo-tile__check {
    position: absolute;
    right: 4px;
    bottom: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--theme-primary);
    color: var(--theme-primary-text);
    font-size: 13px;
    font-weight: 700;
}

.scalecommerce-vo-tile__actions {
    position: absolute;
    top: 4px;
    right: 4px;
    border-radius: 4px;
    background: var(--theme-bg-primary);
}

.scalecommerce-vo-tile__title {
    min-width: 0;
    padding: 0;
    overflow: hidden;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
}

.scalecommerce-vo-tile__title:disabled {
    cursor: default;
}

.scalecommerce-vo-tile__title:focus-visible {
    outline: 2px solid var(--theme-primary);
    outline-offset: 2px;
}

.scalecommerce-vo-tile__info {
    color: var(--theme-text-secondary);
    font-size: 12px;
}
</style>
