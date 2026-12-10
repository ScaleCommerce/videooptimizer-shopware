<script setup lang="ts">
/**
 * The "Webhook and index" tab, as the administration's `scalecommerce-vo-webhook` card. The
 * state lives in `useWebhook`.
 */
import {
    SdkAlert,
    SdkButton,
    SdkCard,
    SdkTextField,
} from '@scalecommerce/shopcockpit-extension-sdk/components';
import { RouterLink } from 'vue-router';

import { useVideoOptimizer } from '../context';
import { EXTENSION_SETTINGS_PATH } from '../routes';
import { useWebhook } from '../useWebhook';
import ApiNotice from './ApiNotice.vue';

const { ctx, api } = useVideoOptimizer();
const t = (key: string) => ctx.i18n.t(`scalecommerce-vo.webhook.${key}`);

const webhook = useWebhook(ctx, api);
const {
    info,
    error,
    rebuilding,
    canRebuildIndex,
    canOpenConfig,
    lastDelivery,
    index,
} = webhook;
</script>

<template>
    <SdkCard
        :title="t('title')"
        :subtitle="t('subtitle')"
        data-testid="scalecommerce-vo-webhook"
    >
        <ApiNotice :error="error" />

        <div v-if="info" class="scalecommerce-vo-webhook">
            <div class="scalecommerce-vo-webhook__url">
                <SdkTextField
                    :model-value="info.url"
                    :label="t('url')"
                    :hint="t('urlHelp')"
                    readonly
                    test-id="scalecommerce-vo-webhook-url"
                />
                <div>
                    <SdkButton
                        variant="secondary"
                        size="sm"
                        test-id="scalecommerce-vo-webhook-copy"
                        @click="webhook.copyUrl"
                    >
                        {{ t('copy') }}
                    </SdkButton>
                </div>
            </div>

            <SdkAlert
                :type="info.configured ? 'success' : 'warning'"
                data-testid="scalecommerce-vo-webhook-secret"
            >
                {{ info.configured ? t('configured') : t('notConfigured') }}
                <RouterLink
                    v-if="!info.configured && canOpenConfig"
                    :to="EXTENSION_SETTINGS_PATH"
                    data-testid="scalecommerce-vo-webhook-config-link"
                >
                    {{ t('openConfig') }}
                </RouterLink>
            </SdkAlert>

            <p
                class="scalecommerce-vo-webhook__text"
                data-testid="scalecommerce-vo-webhook-last"
            >
                {{ lastDelivery }}
            </p>
            <p
                class="scalecommerce-vo-webhook__text"
                data-testid="scalecommerce-vo-webhook-index"
            >
                {{ index }}
            </p>
            <div v-if="canRebuildIndex">
                <SdkButton
                    variant="secondary"
                    size="sm"
                    :loading="rebuilding"
                    :disabled="rebuilding"
                    test-id="scalecommerce-vo-webhook-rebuild"
                    @click="webhook.rebuildIndex"
                >
                    {{ t('indexRebuild') }}
                </SdkButton>
            </div>
        </div>
    </SdkCard>
</template>

<style scoped>
.scalecommerce-vo-webhook {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.scalecommerce-vo-webhook__url {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 12px;
    align-items: start;
}

.scalecommerce-vo-webhook__url > div {
    padding-top: 24px;
}

.scalecommerce-vo-webhook__text {
    margin: 0;
}
</style>
