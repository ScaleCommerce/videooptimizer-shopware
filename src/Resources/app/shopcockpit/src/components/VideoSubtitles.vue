<script setup lang="ts">
/**
 * The subtitles of a video in the detail dialog, as the administration's
 * `scalecommerce-vo-subtitles`. The state lives in `useVideoSubtitles`.
 *
 * The dialog is a form, so every button here is `type="button"`.
 */
import {
    SdkAlert,
    SdkButton,
    SdkConfirm,
    SdkField,
    SdkSelect,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NCheckbox } from 'naive-ui';
import { computed } from 'vue';

import { useVideoOptimizer } from '../context';
import { fill, plural } from '../snippets';
import { useVideoSubtitles } from '../useVideoSubtitles';

const props = defineProps<{ uuid: string }>();

const { ctx, api } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.subtitles.${key}`);

const list = useVideoSubtitles(ctx, api, props.uuid);
const {
    subtitles,
    languages,
    isLoading,
    loadError,
    language,
    kind,
    isDefault,
    fileInputKey,
    isUploading,
    uploadError,
    deleteTarget,
    deletingLanguages,
    canUpdate,
    options,
    replaces,
    canUpload,
} = list;

const kindOptions = computed(() => [
    { value: 'subtitles', label: t('kindSubtitles') },
    { value: 'captions', label: t('kindCaptions') },
]);

function meta(subtitle: (typeof subtitles.value)[number]): string {
    const parts = [
        t(`kind_${subtitle.kind}`),
        plural(t('cues'), subtitle.cue_count ?? 0),
    ];
    if (subtitle.is_default) {
        parts.push(t('default'));
    }
    if (subtitle.origin === 'embedded') {
        parts.push(t('embedded'));
    }
    return parts.join(' · ');
}

function onFileChange(event: Event): void {
    list.chooseFile((event.target as HTMLInputElement).files?.[0] ?? null);
}

// The language is required: clearing the select keeps the one chosen.
function onLanguage(value: string | string[] | null): void {
    if (typeof value === 'string' && value) {
        language.value = value;
    }
}

function onKind(value: string | string[] | null): void {
    kind.value = typeof value === 'string' && value ? value : null;
}
</script>

<template>
    <div
        class="scalecommerce-vo-subtitles"
        data-testid="scalecommerce-vo-subtitles"
    >
        <strong>{{ t('title') }}</strong>

        <p
            v-if="loadError"
            class="scalecommerce-vo-subtitles__hint"
            role="status"
        >
            {{ loadError }}
        </p>
        <p
            v-else-if="!isLoading && !subtitles.length"
            class="scalecommerce-vo-subtitles__hint"
        >
            {{ t('empty') }}
        </p>

        <ul v-if="subtitles.length" class="scalecommerce-vo-subtitles__list">
            <li
                v-for="subtitle in subtitles"
                :key="subtitle.language"
                class="scalecommerce-vo-subtitles__item"
                :data-testid="`scalecommerce-vo-subtitle-${subtitle.language}`"
            >
                <span class="scalecommerce-vo-subtitles__name">
                    {{ list.languageLabel(subtitle.language) }} ({{
                        subtitle.language
                    }})
                </span>
                <span class="scalecommerce-vo-subtitles__meta">
                    {{ meta(subtitle) }}
                </span>
                <SdkButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    :test-id="`scalecommerce-vo-subtitle-download-${subtitle.language}`"
                    @click="list.download(subtitle)"
                >
                    {{ t('download') }}
                </SdkButton>
                <SdkButton
                    v-if="canUpdate"
                    type="button"
                    variant="danger"
                    size="sm"
                    :loading="deletingLanguages.has(subtitle.language)"
                    :disabled="deletingLanguages.has(subtitle.language)"
                    :test-id="`scalecommerce-vo-subtitle-delete-${subtitle.language}`"
                    @click="deleteTarget = subtitle"
                >
                    {{ t('delete') }}
                </SdkButton>
            </li>
        </ul>

        <template v-if="canUpdate">
            <p
                v-if="!isLoading && !loadError && !languages.length"
                class="scalecommerce-vo-subtitles__hint"
                data-testid="scalecommerce-vo-subtitles-no-languages"
            >
                {{ t('noLanguages') }}
            </p>

            <div
                v-else-if="languages.length"
                class="scalecommerce-vo-subtitles__form"
            >
                <SdkSelect
                    :model-value="language"
                    :options="options"
                    :label="t('language')"
                    :filterable="false"
                    test-id="scalecommerce-vo-subtitle-language"
                    @update:model-value="onLanguage"
                />
                <SdkSelect
                    :model-value="kind"
                    :options="kindOptions"
                    :label="t('kind')"
                    :placeholder="t('kindKeep')"
                    :filterable="false"
                    clearable
                    test-id="scalecommerce-vo-subtitle-kind"
                    @update:model-value="onKind"
                />
                <NCheckbox
                    v-model:checked="isDefault"
                    data-testid="scalecommerce-vo-subtitle-default"
                >
                    {{ t('makeDefault') }}
                </NCheckbox>
                <div class="scalecommerce-vo-subtitles__upload">
                    <SdkField
                        :label="t('chooseFile')"
                        control-id="scalecommerce-vo-subtitle-file"
                    >
                        <input
                            id="scalecommerce-vo-subtitle-file"
                            :key="fileInputKey"
                            type="file"
                            accept=".vtt,.srt"
                            class="scalecommerce-vo-subtitles__file"
                            data-testid="scalecommerce-vo-subtitle-file"
                            :disabled="isUploading"
                            @change="onFileChange"
                        />
                    </SdkField>
                    <div>
                        <SdkButton
                            type="button"
                            variant="primary"
                            size="sm"
                            :disabled="!canUpload"
                            :loading="isUploading"
                            test-id="scalecommerce-vo-subtitle-upload"
                            @click="list.upload"
                        >
                            {{ t('upload') }}
                        </SdkButton>
                    </div>
                </div>
                <SdkAlert
                    v-if="uploadError"
                    type="error"
                    data-testid="scalecommerce-vo-subtitle-upload-error"
                >
                    {{ uploadError }}
                </SdkAlert>
                <p
                    v-if="replaces"
                    class="scalecommerce-vo-subtitles__hint"
                    data-testid="scalecommerce-vo-subtitle-replaces"
                >
                    {{ t('replaces') }}
                </p>
            </div>
        </template>

        <SdkConfirm
            :show="!!deleteTarget"
            :title="t('confirmDeleteTitle')"
            :message="
                fill(t('confirmDeleteText'), {
                    language: deleteTarget
                        ? list.languageLabel(deleteTarget.language)
                        : '',
                })
            "
            :confirm-label="t('delete')"
            :cancel-label="ctx.i18n.t('scalecommerce-vo.library.cancel')"
            variant="danger"
            test-id="scalecommerce-vo-subtitle-delete-dialog"
            @update:show="(open: boolean) => !open && (deleteTarget = null)"
            @confirm="list.confirmDelete"
        />
    </div>
</template>

<style scoped>
.scalecommerce-vo-subtitles {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 8px;
}

.scalecommerce-vo-subtitles__hint {
    margin: 0;
    color: var(--theme-text-secondary);
    font-size: 12px;
}

.scalecommerce-vo-subtitles__list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.scalecommerce-vo-subtitles__item {
    display: grid;
    grid-template-columns: auto 1fr auto auto;
    align-items: center;
    gap: 12px;
    padding: 6px 10px;
    border: 1px solid var(--theme-border-primary);
    border-radius: 8px;
}

.scalecommerce-vo-subtitles__name {
    font-weight: 600;
}

.scalecommerce-vo-subtitles__meta {
    color: var(--theme-text-secondary);
    font-size: 12px;
}

.scalecommerce-vo-subtitles__form {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px 16px;
    align-items: start;
}

.scalecommerce-vo-subtitles__upload {
    display: flex;
    flex-direction: column;
    gap: 8px;
    grid-column: 1 / -1;
}

.scalecommerce-vo-subtitles__file {
    width: 100%;
    padding: 12px;
    border: 1px dashed var(--theme-border-primary);
    border-radius: 8px;
    cursor: pointer;
}
</style>
