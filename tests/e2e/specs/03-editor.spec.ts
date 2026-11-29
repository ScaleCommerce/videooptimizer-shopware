import { test, expect } from '@playwright/test';
import { collectErrors } from '../helpers/admin';
import { control, fakeState, V_BRAVO } from '../helpers/fake';
import { CATEGORY_URL, PAGE_ID } from '../helpers/shop';

test.use({ storageState: '.auth/admin.json' });

// The Shopping Experiences editor with the e2e page: the elements render, the element configuration offers
// the video gallery of the fake library, a chosen video is saved and the storefront shows it.
test('pick a video in the element configuration, save and see it in the storefront', async ({ page, request }) => {
    await control({ reset: true });
    const errors = collectErrors(page);
    await page.addInitScript(() => localStorage.setItem('sw-admin-locale', 'en-GB'));
    await page.goto(`/admin#/sw/cms/detail/${PAGE_ID}`);

    // The first block is the single video element.
    const block = page.locator('.sw-cms-block').first();
    await expect(block).toBeVisible({ timeout: 30_000 });
    await block.click();
    await block.locator('.sw-cms-slot').first().hover();
    await page.locator('.sw-cms-slot__settings-action').first().click();

    // Content tab: the library select and the gallery with the videos of the fake API.
    const sidebar = page.locator('.sw-sidebar-item__content, .sw-modal').filter({ has: page.locator('.scalecommerce-vo-gallery') }).first();
    // Choose the library first; its videos then appear in the gallery.
    const modal = page.locator('.sw-modal').filter({ has: page.locator('.scalecommerce-vo-element-config__tabs') });
    await modal.getByLabel('Library').click();
    await page.getByText('E2E Library', { exact: true }).click();
    await expect(sidebar.getByRole('button', { name: 'Bravo video' })).toBeVisible({ timeout: 30_000 });
    await sidebar.getByRole('button', { name: 'Bravo video' }).click();
    await expect(sidebar.locator('.scalecommerce-vo-gallery__card.is-selected')).toContainText('Bravo video');

    // Settings tab: the focal point shows up only for a fixed format.
    await modal.getByText('Settings', { exact: true }).click();
    await expect(modal.getByLabel(/Focal point/i)).toHaveCount(0);
    await modal.getByLabel('Format').click();
    await page.getByText('16:9', { exact: false }).first().click();
    await expect(modal.getByLabel(/Focal point/i).first()).toBeVisible();
    await modal.getByRole('button', { name: 'Done' }).click();

    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect.poll(async () => {
        const html = await (await request.get(CATEGORY_URL)).text();
        const options = html.match(/data-scalecommerce-vo-player-options='([^']*)'/);
        return options?.[1].includes(V_BRAVO) ?? false;
    }, { timeout: 30_000 }).toBeTruthy();

    expect(errors.filter((e) => !/ResizeObserver/.test(e))).toEqual([]);
    expect((await fakeState()).requests.some((r: string) => r.includes('/libraries'))).toBeTruthy();
});
