import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadComponent } from './support/load-component.js';

describe('scalecommerce-vo-webhook (#39)', () => {
    let webhook;
    beforeAll(async () => {
        webhook = await loadComponent(() => import('../../../src/Resources/app/administration/src/component/scalecommerce-vo-webhook/index.js'));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('loads the receiver info', async () => {
        const service = { getWebhookInfo: vi.fn().mockResolvedValue({ data: { url: 'https://shop/x', configured: true, lastDelivery: null } }) };
        const ctx = webhook.context({ scalecommerceVoApiService: service });

        await ctx.load();

        expect(ctx.info.url).toBe('https://shop/x');
        expect(ctx.error).toBeNull();
    });

    it('keeps the error for the notice when the info cannot be loaded', async () => {
        const failure = new Error('x');
        const ctx = webhook.context({ scalecommerceVoApiService: { getWebhookInfo: vi.fn().mockRejectedValue(failure) } });

        await ctx.load();

        expect(ctx.error).toBe(failure);
    });

    it('copies the URL and confirms', async () => {
        const writeText = vi.fn().mockResolvedValue();
        vi.stubGlobal('navigator', { clipboard: { writeText } });
        const ctx = webhook.context({ info: { url: 'https://shop/x' } });

        await ctx.onCopy();

        expect(writeText).toHaveBeenCalledWith('https://shop/x');
        expect(ctx.createNotificationSuccess).toHaveBeenCalledOnce();
    });

    it('asks for a manual copy when the clipboard is not available', async () => {
        vi.stubGlobal('navigator', {});
        const ctx = webhook.context({ info: { url: 'https://shop/x' } });

        await ctx.onCopy();

        expect(ctx.createNotificationError).toHaveBeenCalledOnce();
    });

    it('describes the ownership index and rebuilds it on demand', async () => {
        const index = { built_at: 1000, complete: true, count: 12, fresh: true };
        const service = { rebuildOwnershipIndex: vi.fn().mockResolvedValue({ data: { busy: false, index } }) };
        const ctx = webhook.context({ scalecommerceVoApiService: service, info: { url: 'u', index: null }, error: new Error('old') });
        expect(webhook.definition.computed.indexText.call(ctx)).toContain('indexNone');

        await ctx.onRebuildIndex();

        expect(service.rebuildOwnershipIndex).toHaveBeenCalledOnce();
        expect(ctx.info.index).toEqual(index);
        expect(ctx.error).toBeNull();
        expect(webhook.definition.computed.indexText.call(ctx)).toContain('indexState');
        expect(ctx.rebuilding).toBe(false);
        expect(ctx.createNotificationSuccess).toHaveBeenCalledOnce();
    });

    it('tells when another rebuild is running and keeps the error otherwise', async () => {
        const busy = webhook.context({
            scalecommerceVoApiService: { rebuildOwnershipIndex: vi.fn().mockResolvedValue({ data: { busy: true, index: null } }) },
            info: { url: 'u' },
        });
        await busy.onRebuildIndex();
        expect(busy.createNotificationInfo).toHaveBeenCalledOnce();

        const failure = new Error('x');
        const failing = webhook.context({ scalecommerceVoApiService: { rebuildOwnershipIndex: vi.fn().mockRejectedValue(failure) }, info: { url: 'u' } });
        await failing.onRebuildIndex();
        expect(failing.error).toBe(failure);
        expect(failing.rebuilding).toBe(false);
    });
});
