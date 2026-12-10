import { beforeEach, describe, expect, it, vi } from 'vitest';
// `vue` resolves to tests/js/stubs/vue.js (vitest.config.js).
import { unmount } from 'vue';
import { messages } from '../../../src/Resources/app/shopcockpit/src/messages.ts';
import { indexText, lastDeliveryText, useWebhook } from '../../../src/Resources/app/shopcockpit/src/useWebhook.ts';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const t = (key) => messages.de[key] ?? key;
// A fixed stand-in for ctx.format.longDateTime, so the tests do not depend on the time zone.
const formatTime = (date) => `<${date.toISOString()}>`;
const BUILT = 1796933201;
const shown = `<${new Date(BUILT * 1000).toISOString()}>`;

const info = (extra = {}) => ({
    url: 'https://shop.example/api/scalecommerce-vo/webhook',
    configured: true,
    lastDelivery: null,
    index: null,
    ...extra,
});

describe('lastDeliveryText', () => {
    it('names the event and the time of the last delivery', () => {
        expect(lastDeliveryText(info({ lastDelivery: { event: 'video.ready', time: BUILT } }), t, formatTime)).toBe(
            `Letzte Zustellung: video.ready, ${shown}`
        );
    });

    it('says when no delivery came yet', () => {
        expect(lastDeliveryText(info(), t, formatTime)).toBe('Noch keine Zustellung empfangen.');
        expect(lastDeliveryText(null, t, formatTime)).toBe('Noch keine Zustellung empfangen.');
    });
});

describe('indexText', () => {
    it('says when the index is not built', () => {
        expect(indexText(info(), t, formatTime)).toMatch(/^Videodetail-Index: noch nicht aufgebaut/);
    });

    it('names count, time, completeness and freshness', () => {
        const built = { built_at: BUILT, count: 3 };

        expect(indexText(info({ index: { ...built, complete: true, fresh: true } }), t, formatTime)).toBe(
            `Videodetail-Index: 3 Videos, aufgebaut ${shown}, vollständig, aktuell.`
        );
        expect(indexText(info({ index: { ...built, complete: false, fresh: false } }), t, formatTime)).toBe(
            `Videodetail-Index: 3 Videos, aufgebaut ${shown}, unvollständig (zu viele Videos für einen Lauf), veraltet (wird bis zur nächsten Aktualisierung ignoriert).`
        );
    });
});

function setup({ roles = ['scalecommerce_vo.editor', 'system.plugin_maintain'], loaded = info() } = {}) {
    const ctx = {
        i18n: { t },
        acl: { can: (privilege) => roles.includes(privilege) },
        notify: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
        format: { longDateTime: (value) => formatTime(value) },
    };
    const api = {
        getWebhookInfo: vi.fn(async () => loaded),
        rebuildIndex: vi.fn(async () => ({ busy: false, index: { built_at: 1796933201, complete: true, count: 5, fresh: true } })),
    };
    const webhook = useWebhook(ctx, api);
    return { ctx, api, webhook };
}

const apiError = (status) => Object.assign(new Error('API'), { statusCode: status, body: { errors: [{ detail: 'x' }] } });

beforeEach(() => {
    unmount();
});

describe('useWebhook', () => {
    it('loads the receiver and offers rebuild and configuration by role', async () => {
        const { webhook } = setup();
        await settle();

        expect(webhook.info.value.url).toBe('https://shop.example/api/scalecommerce-vo/webhook');
        expect(webhook.canRebuildIndex.value).toBe(true);
        expect(webhook.canOpenConfig.value).toBe(true);
        expect(webhook.lastDelivery.value).toBe('Noch keine Zustellung empfangen.');
    });

    it('keeps a load error for the API notice', async () => {
        const api = { getWebhookInfo: vi.fn(async () => { throw apiError(401); }) };
        const failing = useWebhook({ i18n: { t }, acl: { can: () => true }, notify: {}, format: { longDateTime: formatTime } }, api);
        await settle();

        expect(failing.error.value).toMatchObject({ statusCode: 401 });
        expect(failing.info.value).toBeNull();
    });

    it('shows the rebuilt index', async () => {
        const { webhook, ctx } = setup();
        await settle();

        await webhook.rebuildIndex();

        expect(webhook.info.value.index.count).toBe(5);
        expect(ctx.notify.success).toHaveBeenCalledWith('Der Videodetail-Index wurde neu aufgebaut.');
        expect(webhook.rebuilding.value).toBe(false);
    });

    it('says when another rebuild runs', async () => {
        const { webhook, api, ctx } = setup();
        await settle();
        api.rebuildIndex.mockResolvedValue({ busy: true, index: null });

        await webhook.rebuildIndex();

        expect(ctx.notify.info).toHaveBeenCalledWith('Ein anderer Neuaufbau läuft bereits.');
        expect(webhook.info.value.index).toBeNull();
    });

    it('explains a rebuild that outlasts the proxy instead of reporting it as an error', async () => {
        const { webhook, api, ctx } = setup();
        await settle();
        api.rebuildIndex.mockRejectedValue(apiError(504));

        await webhook.rebuildIndex();

        expect(ctx.notify.info).toHaveBeenCalledWith(messages.de['scalecommerce-vo.webhook.indexTimeout']);
        expect(webhook.error.value).toBeNull();
    });

    it('shows any other rebuild error in the API notice', async () => {
        const { webhook, api } = setup();
        await settle();
        api.rebuildIndex.mockRejectedValue(apiError(502));

        await webhook.rebuildIndex();

        expect(webhook.error.value).toMatchObject({ statusCode: 502 });
    });

    it('starts no second rebuild while one runs, and none without the editor role', async () => {
        const { webhook, api } = setup();
        await settle();
        let finish;
        api.rebuildIndex.mockImplementation(() => new Promise((resolve) => (finish = resolve)));

        const first = webhook.rebuildIndex();
        await webhook.rebuildIndex();
        finish({ busy: false, index: null });
        await first;
        expect(api.rebuildIndex).toHaveBeenCalledTimes(1);

        unmount();
        const reader = setup({ roles: [] });
        await reader.webhook.rebuildIndex();
        expect(reader.api.rebuildIndex).not.toHaveBeenCalled();
        expect(reader.webhook.canOpenConfig.value).toBe(false);
    });

    it('copies the URL, or says it could not', async () => {
        const { webhook, ctx } = setup();
        await settle();
        const writeText = vi.fn(async () => {});
        vi.stubGlobal('navigator', { clipboard: { writeText } });

        await webhook.copyUrl();
        expect(writeText).toHaveBeenCalledWith('https://shop.example/api/scalecommerce-vo/webhook');
        expect(ctx.notify.success).toHaveBeenCalledWith('Webhook-URL kopiert.');

        writeText.mockRejectedValue(new Error('denied'));
        await webhook.copyUrl();
        expect(ctx.notify.error).toHaveBeenCalledWith(messages.de['scalecommerce-vo.webhook.copyFailed']);
        vi.unstubAllGlobals();
    });
});
