import { test, expect } from '@playwright/test';
import { collectErrors, expectNoRawKeys, openModule } from '../helpers/admin';

test.use({ storageState: '.auth/admin.json' });

for (const locale of ['en-GB', 'de-DE'] as const) {
    test(`module loads without console errors or raw translation keys (${locale})`, async ({ page }) => {
        const errors = collectErrors(page);
        await openModule(page, locale);

        // Library card, tabs and the videos of the fake library.
        await expect(page.locator('.sw-tabs-item, .mt-tabs__item').first()).toBeVisible();
        await expect(page.getByText('Alpha video').first()).toBeVisible();
        await expectNoRawKeys(page);

        // Every tab shows its own content (not an empty page) without raw keys.
        const content: Record<string, string> = {
            videos: '.scalecommerce-vo-gallery__add',
            library: '.scalecommerce-vo-list__ladder-group',
            subtitles: '.scalecommerce-vo-subtitle-languages',
            webhook: '.scalecommerce-vo-webhook',
            savings: '.scalecommerce-vo-savings',
        };
        const tabs = page.locator('.scalecommerce-vo-list__tabs .sw-tabs-item');
        expect(await tabs.count()).toBe(5);
        for (const [index, selector] of Object.values(content).entries()) {
            await tabs.nth(index).click();
            await expect(page.locator('.sw-page__content ' + selector).first()).toBeVisible();
            await expectNoRawKeys(page);
        }
        // Back to the first tab: its content returns.
        await tabs.nth(0).click();
        await expect(page.locator(content.videos).first()).toBeVisible();
        expect(errors).toEqual([]);
    });
}
