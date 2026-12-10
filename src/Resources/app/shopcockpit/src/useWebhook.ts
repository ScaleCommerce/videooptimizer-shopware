import type { ExtensionContext } from '@scalecommerce/shopcockpit-extension-sdk';
import { computed, onBeforeUnmount, ref } from 'vue';

import type { VoApi, VoWebhookInfo } from './api';
import { toAdminError } from './apiError';
import { PRIVILEGE } from './privileges';
import { fill } from './snippets';

/** ShopCockpit's proxy gave up waiting for the answer (it waits 30 s for a JSON call). */
const GATEWAY_TIMEOUT = 504;

type Translate = (key: string) => string;
type FormatTime = (value: Date) => string;

/** "Last delivery: {event}, {time}", or that none came yet. */
export function lastDeliveryText(
    info: VoWebhookInfo | null,
    t: Translate,
    formatTime: FormatTime
): string {
    const last = info?.lastDelivery;
    if (!last) {
        return t('scalecommerce-vo.webhook.noDelivery');
    }
    return fill(t('scalecommerce-vo.webhook.lastDelivery'), {
        event: last.event,
        time: formatTime(new Date(last.time * 1000)),
    });
}

/** The index state: not built, or count, time, complete or not, fresh or stale. */
export function indexText(
    info: VoWebhookInfo | null,
    t: Translate,
    formatTime: FormatTime
): string {
    const index = info?.index;
    if (!index) {
        return t('scalecommerce-vo.webhook.indexNone');
    }
    return fill(
        t(
            index.complete
                ? 'scalecommerce-vo.webhook.indexState'
                : 'scalecommerce-vo.webhook.indexStateIncomplete'
        ),
        {
            count: index.count,
            time: formatTime(new Date(index.built_at * 1000)),
            fresh: t(
                index.fresh
                    ? 'scalecommerce-vo.webhook.indexFresh'
                    : 'scalecommerce-vo.webhook.indexStale'
            ),
        }
    );
}

/**
 * The webhook receiver of the plugin and the ownership index, as the administration's
 * `scalecommerce-vo-webhook` shows them: the URL to enter in VideoOptimizer, whether the secret
 * is set, the last delivery, the index state and its rebuild. The secret itself is never shown.
 */
export function useWebhook(ctx: ExtensionContext, api: VoApi) {
    const t = (key: string) => ctx.i18n.t(key);
    const formatTime = (value: Date) => ctx.format.longDateTime(value);

    const info = ref<VoWebhookInfo | null>(null);
    // The reason the data could not be loaded or the rebuild failed, for the API notice.
    const error = ref<unknown>(null);
    const rebuilding = ref(false);
    let unmounted = false;

    const canRebuildIndex = computed(() => ctx.acl.can(PRIVILEGE.editor));
    const canOpenConfig = computed(() => ctx.acl.can(PRIVILEGE.pluginMaintain));
    const lastDelivery = computed(() =>
        lastDeliveryText(info.value, t, formatTime)
    );
    const index = computed(() => indexText(info.value, t, formatTime));

    async function load(): Promise<void> {
        try {
            const result = await api.getWebhookInfo();
            if (!unmounted) {
                info.value = result;
                error.value = null;
            }
        } catch (caught) {
            if (!unmounted) {
                error.value = caught;
            }
        }
    }

    async function rebuildIndex(): Promise<void> {
        if (rebuilding.value || !canRebuildIndex.value) {
            return;
        }
        rebuilding.value = true;
        try {
            const result = await api.rebuildIndex();
            if (unmounted) {
                return;
            }
            if (result.busy) {
                ctx.notify.info(t('scalecommerce-vo.webhook.indexBusy'));
            } else {
                info.value = info.value
                    ? { ...info.value, index: result.index }
                    : info.value;
                error.value = null;
                ctx.notify.success(t('scalecommerce-vo.webhook.indexRebuilt'));
            }
        } catch (caught) {
            if (unmounted) {
                return;
            }
            // The build may take up to 90 s; the proxy stops waiting after 30 s. Whether the build
            // then finishes in the shop is not known here, so the notice sends the user back to
            // look rather than reporting a failure that may not be one.
            if (toAdminError(caught).response?.status === GATEWAY_TIMEOUT) {
                ctx.notify.info(t('scalecommerce-vo.webhook.indexTimeout'));
            } else {
                error.value = caught;
            }
        } finally {
            if (!unmounted) {
                rebuilding.value = false;
            }
        }
    }

    async function copyUrl(): Promise<void> {
        if (!info.value) {
            return;
        }
        try {
            await navigator.clipboard.writeText(info.value.url);
            ctx.notify.success(t('scalecommerce-vo.webhook.copied'));
        } catch {
            ctx.notify.error(t('scalecommerce-vo.webhook.copyFailed'));
        }
    }

    onBeforeUnmount(() => {
        unmounted = true;
    });

    void load();

    return {
        info,
        error,
        rebuilding,
        canRebuildIndex,
        canOpenConfig,
        lastDelivery,
        index,
        rebuildIndex,
        copyUrl,
    };
}
