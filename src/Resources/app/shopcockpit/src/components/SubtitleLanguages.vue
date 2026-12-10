<script setup lang="ts">
/**
 * The "Subtitles" tab: the organization's subtitle languages, as the administration's
 * `scalecommerce-vo-subtitle-languages` card. The state lives in `useSubtitleLanguages`.
 */
import {
    SdkButton,
    SdkCard,
    SdkConfirm,
    SdkTextField,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NSpin } from 'naive-ui';

import { useVideoOptimizer } from '../context';
import { fill, plural } from '../snippets';
import {
    MAX_CODE_LENGTH,
    MAX_LABEL_LENGTH,
    useSubtitleLanguages,
} from '../useSubtitleLanguages';
import ApiNotice from './ApiNotice.vue';

const { ctx, api } = useVideoOptimizer();
const t = (key: string) =>
    ctx.i18n.t(`scalecommerce-vo.subtitleLanguages.${key}`);

const list = useSubtitleLanguages(ctx, api);
const {
    languages,
    isLoading,
    loadError,
    code,
    label,
    isSaving,
    deleteTarget,
    deletingCodes,
    canUpdate,
    canDelete,
    canAdd,
} = list;
</script>

<template>
    <SdkCard
        :title="t('title')"
        :subtitle="t('subtitle')"
        data-testid="scalecommerce-vo-subtitle-languages"
    >
        <ApiNotice :error="loadError" />

        <NSpin :show="isLoading">
            <p
                v-if="!isLoading && !loadError && !languages.length"
                class="scalecommerce-vo-languages__hint"
            >
                {{ t('empty') }}
            </p>

            <ul
                v-if="languages.length"
                class="scalecommerce-vo-languages__list"
            >
                <li
                    v-for="language in languages"
                    :key="language.code"
                    class="scalecommerce-vo-languages__item"
                    :data-testid="`scalecommerce-vo-language-${language.code}`"
                >
                    <span class="scalecommerce-vo-languages__name">
                        {{ language.label }}
                    </span>
                    <code>{{ language.code }}</code>
                    <span class="scalecommerce-vo-languages__count">
                        {{ plural(t('videoCount'), language.video_count ?? 0) }}
                    </span>
                    <SdkButton
                        v-if="canDelete"
                        variant="danger"
                        size="sm"
                        :loading="deletingCodes.has(language.code)"
                        :disabled="deletingCodes.has(language.code)"
                        :test-id="`scalecommerce-vo-language-delete-${language.code}`"
                        @click="deleteTarget = language"
                    >
                        {{ t('delete') }}
                    </SdkButton>
                </li>
            </ul>
        </NSpin>

        <div
            v-if="canUpdate && !loadError"
            class="scalecommerce-vo-languages__form"
        >
            <SdkTextField
                v-model="code"
                :label="t('code')"
                :hint="t('codeHelp')"
                :maxlength="MAX_CODE_LENGTH"
                test-id="scalecommerce-vo-language-code"
            />
            <SdkTextField
                v-model="label"
                :label="t('label')"
                :hint="t('labelHelp')"
                :maxlength="MAX_LABEL_LENGTH"
                test-id="scalecommerce-vo-language-label"
            />
            <div>
                <SdkButton
                    variant="primary"
                    :disabled="!canAdd"
                    :loading="isSaving"
                    test-id="scalecommerce-vo-language-add"
                    @click="list.add"
                >
                    {{ t('add') }}
                </SdkButton>
            </div>
        </div>

        <SdkConfirm
            :show="!!deleteTarget"
            :title="t('confirmDeleteTitle')"
            :message="
                fill(t('confirmDeleteText'), {
                    language: deleteTarget?.label || deleteTarget?.code || '',
                })
            "
            :confirm-label="t('delete')"
            :cancel-label="ctx.i18n.t('scalecommerce-vo.library.cancel')"
            variant="danger"
            test-id="scalecommerce-vo-language-delete-dialog"
            @update:show="(open: boolean) => !open && (deleteTarget = null)"
            @confirm="list.confirmDelete"
        />
    </SdkCard>
</template>

<style scoped>
.scalecommerce-vo-languages__hint {
    margin: 0;
    color: var(--theme-text-secondary);
}

.scalecommerce-vo-languages__list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.scalecommerce-vo-languages__item {
    display: grid;
    grid-template-columns: minmax(120px, 1fr) auto auto auto;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    border: 1px solid var(--theme-border-primary);
    border-radius: 8px;
}

.scalecommerce-vo-languages__name {
    font-weight: 600;
}

.scalecommerce-vo-languages__count {
    color: var(--theme-text-secondary);
    font-size: 12px;
}

.scalecommerce-vo-languages__form {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 12px 16px;
    align-items: start;
    margin-top: 16px;
}
</style>
