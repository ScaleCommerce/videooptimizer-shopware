import { test, expect, type Page } from '@playwright/test';
import { control } from '../helpers/fake';
import { selectByLabel } from '../helpers/admin';
import { createProduct, productCustomFields, PRODUCT_ID, PRODUCT_URL } from '../helpers/shop';

// The product video in Shopware's product image gallery (#48, #122).
const VIDEO = '[data-scalecommerce-vo-gallery-video]';

test.beforeEach(async () => control({ reset: true }));

/** The slides of the gallery on the page in order, without the slider's copies. */
async function slides(page: Page): Promise<string[]> {
    await expect(page.locator('.gallery-slider-item-container.tns-slide-active').first()).toBeVisible();
    return page.locator('.gallery-slider-item-container:not(.tns-slide-cloned)').evaluateAll(
        (items, video) => items.filter((item) => !item.closest('.modal')).map((item) => (item.querySelector(video) ? 'video' : 'image')),
        VIDEO,
    );
}

test('the product video is the last slide unless a position is stored', async ({ page }) => {
    await createProduct(null);
    await page.goto(PRODUCT_URL);
    expect(await slides(page)).toEqual(['image', 'image', 'video']);

    await createProduct(2);
    await page.goto(PRODUCT_URL);
    expect(await slides(page)).toEqual(['image', 'video', 'image']);
});

test('as the first slide it is in view at once and plays on click', async ({ page }) => {
    await createProduct(1);
    await page.goto(PRODUCT_URL);
    expect(await slides(page)).toEqual(['video', 'image', 'image']);
    const slide = page.locator('.gallery-slider-item-container.tns-slide-active').first();
    await expect(slide.locator('img').first()).toHaveAttribute('loading', 'eager');
    await slide.locator('[data-vo-action]').click();
    await expect.poll(async () => slide.locator('video').evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0);
});

test('the zoom modal plays the video and stops it when it is closed', async ({ page }) => {
    await createProduct(2);
    await page.goto(PRODUCT_URL);
    await slides(page);
    // The cookie bar would cover the thumbnails of the modal.
    await page.locator('.cookie-permission-container .js-cookie-permission-button button').first().click();
    await expect(page.locator('.cookie-permission-container')).toBeHidden();
    await page.locator('.gallery-slider-item-container.tns-slide-active img').first().click();
    const modal = page.locator('.modal.show');
    await expect(modal.locator('.tns-slide-active').first()).toBeVisible();
    await modal.locator('.gallery-slider-thumbnails-item').nth(1).click();
    await modal.locator(`.tns-slide-active ${VIDEO} [data-vo-action]`).click();
    const video = page.locator(`.js-zoom-modal ${VIDEO} video`);
    await expect.poll(async () => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0);

    await modal.locator('.btn-close').first().click();
    await expect.poll(async () => video.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
});

test.describe('administration', () => {
    test.use({ storageState: '.auth/admin.json' });

    test('the product video card stores the chosen position', async ({ page }) => {
        await createProduct(null);
        await page.goto(`/admin#/sw/product/detail/${PRODUCT_ID}/base`);
        const card = page.locator('.scalecommerce-vo-product-video-card');
        await card.scrollIntoViewIfNeeded();
        await selectByLabel(card, 'Position in the image gallery').click();
        await page.locator('.mt-select-result').filter({ hasText: 'First' }).click();
        await page.locator('.sw-product-detail__save-action, .sw-product-detail__save-button-group button').first().click();
        await expect.poll(async () => (await productCustomFields()).scalecommerce_vo_product_video_position).toBe(1);
    });
});
