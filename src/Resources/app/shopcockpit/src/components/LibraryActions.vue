<script setup lang="ts">
/**
 * "Reprocess videos" and "Delete" for the selected library, each behind its dialog, as the
 * administration's context menu on the library card offers them.
 */
import {
    SdkButton,
    SdkConfirm,
    SdkModal,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { NCheckbox } from 'naive-ui';
import { ref } from 'vue';

import { useVideoOptimizer } from '../context';
import { fill } from '../snippets';

const props = defineProps<{
    libraryName: string;
    canUpdate: boolean;
    canDelete: boolean;
    /** False for a delivery-only library, which cannot be reprocessed. */
    mediaManaged: boolean;
    isReprocessing: boolean;
    /** The quality was just changed: re-encoding everything is preselected. */
    forceSuggested: boolean;
}>();
const emit = defineEmits<{
    reprocess: [force: boolean];
    delete: [];
}>();

const { ctx } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.library.${key}`);

const showReprocess = ref(false);
const showDelete = ref(false);
const force = ref(false);

function openReprocess(): void {
    force.value = props.forceSuggested;
    showReprocess.value = true;
}

function confirmReprocess(): void {
    showReprocess.value = false;
    emit('reprocess', force.value);
}

function confirmDelete(): void {
    showDelete.value = false;
    emit('delete');
}
</script>

<template>
    <div class="scalecommerce-vo-library-actions">
        <SdkButton
            v-if="canUpdate"
            variant="secondary"
            size="sm"
            :disabled="!mediaManaged || isReprocessing"
            test-id="scalecommerce-vo-library-reprocess"
            @click="openReprocess"
        >
            {{ t('reprocess') }}
        </SdkButton>
        <SdkButton
            v-if="canDelete"
            variant="danger"
            size="sm"
            test-id="scalecommerce-vo-library-delete"
            @click="showDelete = true"
        >
            {{ t('delete') }}
        </SdkButton>

        <SdkModal
            v-model:show="showReprocess"
            :title="t('reprocessConfirmTitle')"
            :description="
                fill(t('reprocessConfirmText'), { name: libraryName })
            "
            :submit-label="t('reprocess')"
            :cancel-label="t('cancel')"
            submit-variant="danger"
            size="sm"
            test-id="scalecommerce-vo-reprocess-dialog"
            @submit="confirmReprocess"
        >
            <NCheckbox
                v-model:checked="force"
                data-testid="scalecommerce-vo-reprocess-force"
            >
                {{ t('reprocessForce') }}
            </NCheckbox>
        </SdkModal>

        <SdkConfirm
            v-model:show="showDelete"
            :title="t('confirmDeleteTitle')"
            :message="fill(t('confirmDeleteText'), { name: libraryName })"
            :confirm-label="t('delete')"
            :cancel-label="t('cancel')"
            variant="danger"
            test-id="scalecommerce-vo-delete-dialog"
            @confirm="confirmDelete"
        />
    </div>
</template>

<style scoped>
.scalecommerce-vo-library-actions {
    display: flex;
    gap: 8px;
}
</style>
