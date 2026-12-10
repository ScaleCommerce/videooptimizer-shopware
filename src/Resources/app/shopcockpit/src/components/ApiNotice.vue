<script setup lang="ts">
/**
 * Explains why VideoOptimizer data could not be loaded (missing or rejected token, missing
 * permission, API unavailable) instead of leaving an empty page; the counterpart of the
 * administration's `scalecommerce-vo-api-notice`.
 */
import { SdkAlert } from '@scalecommerce/shopcockpit-extension-sdk/components';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import { CONFIGURATION_KINDS, classifyApiError } from '../apiError';
import { useVideoOptimizer } from '../context';
import { PRIVILEGE } from '../privileges';
import { EXTENSION_SETTINGS_PATH } from '../routes';

const props = defineProps<{ error: unknown }>();

const { ctx } = useVideoOptimizer();

const info = computed(() =>
    props.error ? classifyApiError(props.error) : null
);

const message = computed(() => {
    if (!info.value) {
        return '';
    }
    const text = ctx.i18n.t(`scalecommerce-vo.apiNotice.${info.value.kind}`);
    return info.value.detail ? `${text} ${info.value.detail}` : text;
});

// The administration links to the plugin's configuration route; ShopCockpit has no route for one
// plugin's dialog, so the link opens the extension settings, where it is one click away.
const showConfigLink = computed(
    () =>
        !!info.value &&
        CONFIGURATION_KINDS.includes(info.value.kind) &&
        ctx.acl.can(PRIVILEGE.pluginMaintain)
);
</script>

<template>
    <SdkAlert
        v-if="info"
        type="warning"
        data-testid="scalecommerce-vo-api-notice"
    >
        {{ message }}
        <RouterLink
            v-if="showConfigLink"
            :to="EXTENSION_SETTINGS_PATH"
            class="scalecommerce-vo-api-notice__link"
            data-testid="scalecommerce-vo-api-notice-config-link"
        >
            {{ ctx.i18n.t('scalecommerce-vo.apiNotice.openConfig') }}
        </RouterLink>
    </SdkAlert>
</template>

<style scoped>
.scalecommerce-vo-api-notice__link {
    display: block;
    margin-top: 4px;
}
</style>
