<script setup lang="ts">
/**
 * "Add video": upload a file or import it from a URL, as the add card of the administration's
 * `scalecommerce-vo-video-gallery`. The state lives in `useVideoUpload`.
 */
import {
    SdkAlert,
    SdkButton,
    SdkField,
    SdkTextField,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { isVideoPlatformUrl } from '../../../administration/src/helper/video-platform.js';
import { computed, ref } from 'vue';

import { useVideoOptimizer } from '../context';
import { fill } from '../snippets';
import { isVideoFile } from '../upload';
import type { useVideoUpload } from '../useVideoUpload';

const props = defineProps<{
    upload: ReturnType<typeof useVideoUpload>;
    libraryId: string | null;
}>();

const { ctx } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.gallery.${key}`);

const file = ref<File | null>(null);
const uploadTitle = ref('');
// A new key empties the native file input after an upload or a refused file.
const fileInputKey = ref(0);
const ingestUrl = ref('');
const ingestTitle = ref('');

const isUploading = computed(() => props.upload.isUploading.value);
const isIngesting = computed(() => props.upload.isIngesting.value);
const progress = computed(() => props.upload.progress.value);
const isPlatformUrl = computed(() => isVideoPlatformUrl(ingestUrl.value));

function resetFile(): void {
    file.value = null;
    fileInputKey.value += 1;
}

function onFileChange(event: Event): void {
    const chosen = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (chosen && !isVideoFile(chosen)) {
        ctx.notify.error(props.upload.notAVideoText(chosen));
        resetFile();
        return;
    }
    file.value = chosen;
}

async function onUpload(): Promise<void> {
    if (!file.value) {
        return;
    }
    if (await props.upload.upload(file.value, uploadTitle.value)) {
        resetFile();
        uploadTitle.value = '';
    }
}

async function onIngest(): Promise<void> {
    if (await props.upload.ingest(ingestUrl.value, ingestTitle.value)) {
        ingestUrl.value = '';
        ingestTitle.value = '';
    }
}
</script>

<template>
    <div class="scalecommerce-vo-add" data-testid="scalecommerce-vo-add">
        <div class="scalecommerce-vo-add__form">
            <h4 class="scalecommerce-vo-add__heading">
                {{ t('uploadHeading') }}
            </h4>
            <SdkField
                :label="t('chooseFile')"
                control-id="scalecommerce-vo-file"
            >
                <input
                    id="scalecommerce-vo-file"
                    :key="fileInputKey"
                    type="file"
                    accept="video/*"
                    class="scalecommerce-vo-add__file"
                    data-testid="scalecommerce-vo-upload-file"
                    :disabled="isUploading"
                    @change="onFileChange"
                />
            </SdkField>
            <SdkTextField
                v-model="uploadTitle"
                :label="t('uploadTitle')"
                :disabled="isUploading"
                test-id="scalecommerce-vo-upload-title"
            />
            <div class="scalecommerce-vo-add__actions">
                <SdkButton
                    variant="primary"
                    :loading="isUploading"
                    :disabled="!file || isUploading || !libraryId"
                    test-id="scalecommerce-vo-upload"
                    @click="onUpload"
                >
                    {{ t('upload') }}
                </SdkButton>
                <SdkButton
                    v-if="isUploading"
                    variant="secondary"
                    test-id="scalecommerce-vo-upload-cancel"
                    @click="upload.cancelUpload"
                >
                    {{ t('cancel') }}
                </SdkButton>
            </div>
            <div
                v-if="progress"
                class="scalecommerce-vo-add__progress"
                role="status"
                data-testid="scalecommerce-vo-upload-progress"
            >
                <progress :value="progress.done" :max="progress.total" />
                <span>{{ fill(t('uploadProgress'), progress) }}</span>
            </div>
        </div>

        <div class="scalecommerce-vo-add__form">
            <h4 class="scalecommerce-vo-add__heading">
                {{ t('ingestHeading') }}
            </h4>
            <SdkTextField
                v-model="ingestUrl"
                :label="t('ingestUrl')"
                :disabled="isIngesting"
                :hint="t('ingestUrlHelp')"
                placeholder="https://…"
                test-id="scalecommerce-vo-ingest-url"
            />
            <SdkTextField
                v-model="ingestTitle"
                :label="t('uploadTitle')"
                :disabled="isIngesting"
                test-id="scalecommerce-vo-ingest-title"
            />
            <SdkAlert
                v-if="isPlatformUrl"
                type="warning"
                data-testid="scalecommerce-vo-ingest-platform"
            >
                {{ t('ingestPlatform') }}
            </SdkAlert>
            <div class="scalecommerce-vo-add__actions">
                <SdkButton
                    variant="primary"
                    :loading="isIngesting"
                    :disabled="!upload.canIngest(ingestUrl)"
                    test-id="scalecommerce-vo-ingest"
                    @click="onIngest"
                >
                    {{ t('ingest') }}
                </SdkButton>
            </div>
        </div>
    </div>
</template>

<style scoped>
.scalecommerce-vo-add {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 16px 32px;
}

.scalecommerce-vo-add__form {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.scalecommerce-vo-add__heading {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
}

/* The native input takes a dropped file as well; the dashed area shows where. */
.scalecommerce-vo-add__file {
    width: 100%;
    padding: 16px;
    border: 1px dashed var(--theme-border-primary);
    border-radius: 8px;
    cursor: pointer;
}

.scalecommerce-vo-add__actions {
    display: flex;
    gap: 8px;
}

.scalecommerce-vo-add__progress {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 12px;
}

.scalecommerce-vo-add__progress progress {
    flex: 1;
}
</style>
