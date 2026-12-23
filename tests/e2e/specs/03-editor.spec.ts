import { test, expect } from '@playwright/test';
import { collectErrors, selectByLabel } from '../helpers/admin';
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
    await selectByLabel(modal, 'Library').click();
    await page.getByText('E2E Library', { exact: true }).click();
    await expect(sidebar.getByRole('button', { name: 'Bravo video' })).toBeVisible({ timeout: 30_000 });
    await sidebar.getByRole('button', { name: 'Bravo video' }).click();
    await expect(sidebar.locator('.scalecommerce-vo-gallery__card.is-selected')).toContainText('Bravo video');

    // Settings tab: the focal point shows up only for a fixed format.
    await modal.getByText('Settings', { exact: true }).click();
    await expect(modal.getByLabel(/Focal point/i)).toHaveCount(0);
    await selectByLabel(modal, 'Format').click();
    await page.getByText('16:9', { exact: false }).first().click();
    await expect(modal.getByLabel(/Focal point/i).first()).toBeVisible();
    // The switches, fourth: "Loop" (6.6 does not link the label, #126).
    const loop = modal.locator('input[type=checkbox]').nth(3);
    await expect(modal.locator('input[type=checkbox]').first()).toBeChecked();
    await expect(loop).not.toBeChecked();
    await loop.click({ force: true });
    await expect(loop).toBeChecked();
    await modal.getByRole('button', { name: 'Done' }).click();

    await page.getByRole('button', { name: 'Save' }).first().click();
    await expect.poll(async () => {
        const html = await (await request.get(CATEGORY_URL)).text();
        const options = html.match(/data-scalecommerce-vo-player-options='([^']*)'/);
        return !!options && options[1].includes(V_BRAVO) && /loop("|&quot;):true/.test(options[1]);
    }, { timeout: 30_000 }).toBeTruthy();

    expect(errors.filter((e) => !/ResizeObserver/.test(e))).toEqual([]);
    expect((await fakeState()).requests.some((r: string) => r.includes('/libraries'))).toBeTruthy();
});

// The button link of the media split uses the core link field: a stored category link shows up as
// category link with the category in the tree field, and nothing is saved.
test('the button link offers the core link field with the stored category', async ({ page }) => {
    await control({ reset: true });
    const errors = collectErrors(page);
    await page.addInitScript(() => localStorage.setItem('sw-admin-locale', 'en-GB'));
    await page.goto(`/admin#/sw/cms/detail/${PAGE_ID}`);

    const block = page.locator('.sw-cms-block').nth(1);
    await expect(block).toBeVisible({ timeout: 30_000 });
    await block.click();
    await block.locator('.sw-cms-slot').first().hover();
    await block.locator('.sw-cms-slot__settings-action').first().click();

    const modal = page.locator('.sw-modal').filter({ has: page.locator('.scalecommerce-vo-element-config__tabs') });
    // The texts and the button sit on the Settings tab of the media split.
    await modal.getByText('Settings', { exact: true }).click();
    const link = modal.getByRole('group', { name: 'Button link' });
    await expect(link).toBeVisible({ timeout: 30_000 });
    await expect(link.getByLabel('Link-Type')).toBeVisible();
    await expect(link.locator('.sw-category-tree-field')).toContainText('scvo-e2e', { timeout: 30_000 });
    await modal.getByRole('button', { name: 'Done' }).click();

    expect(errors.filter((e) => !/ResizeObserver/.test(e))).toEqual([]);
});
