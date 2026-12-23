import { test, expect } from '@playwright/test';
import { control, V_ALPHA, V_UNKNOWN } from '../helpers/fake';
import { createContent, setSystemConfig, CATEGORY_URL, DETAIL_URL } from '../helpers/shop';

// The editor spec changes the page: start from the original content.
test.beforeAll(async () => createContent());
test.beforeEach(async () => control({ reset: true }));

test('renders the video markup and one VideoObject JSON-LD per video', async ({ page }) => {
    await page.goto(CATEGORY_URL);
    await expect(page.locator('[data-scalecommerce-vo-player]').first()).toBeAttached();
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    const videoObjects = jsonLd.map((text) => JSON.parse(text)).filter((item) => item['@type'] === 'VideoObject');
    expect(videoObjects.length).toBeGreaterThan(0);
    expect(videoObjects[0].name).toBe('Alpha video');
});

test('switching off the pause/play button marks the videos with data-vo-no-toggle', async ({ page }) => {
    const heroVideo = page.locator('video.scalecommerce-vo-hero__video');
    const heroToggle = page.locator('.scalecommerce-vo-hero__toggle');
    await page.goto(CATEGORY_URL);
    await expect(page.locator('[data-scalecommerce-vo-block]').first()).toBeAttached();
    await expect(page.locator('[data-vo-no-toggle]')).toHaveCount(0);
    // Default: the hero plugin shows its button.
    await heroToggle.scrollIntoViewIfNeeded();
    await expect(heroToggle).toBeVisible();

    await setSystemConfig({ 'ScaleVideoOptimizer.config.playbackToggle': false });
    try {
        await page.goto(CATEGORY_URL);
        // Surfaces (facade, lightbox, chapters), the single video's and the hero's <video>.
        await expect(page.locator('[data-scalecommerce-vo-block][data-vo-no-toggle]').first()).toBeAttached();
        await expect(page.locator('video.scalecommerce-vo-video__player[data-vo-no-toggle]').first()).toBeAttached();
        await expect(heroVideo).toHaveAttribute('data-vo-no-toggle', '');
        // At runtime: the hero plugin attached the source (it plays while visible), the button stays hidden.
        await heroVideo.scrollIntoViewIfNeeded();
        await expect.poll(async () => heroVideo.evaluate((el: HTMLVideoElement) => !el.paused && el.currentTime > 0)).toBe(true);
        await expect(heroToggle).toBeHidden();
    } finally {
        await setSystemConfig({ 'ScaleVideoOptimizer.config.playbackToggle': null });
    }
});

test('a category link of the core link field becomes the URL of the category', async ({ page, request }) => {
    await page.goto(CATEGORY_URL);
    const cta = page.locator('.scalecommerce-vo-media-split__cta');
    await expect(cta).toHaveText('Discover');
    const href = (await cta.getAttribute('href')) ?? '';
    expect(href).not.toContain('124c71d524604ccbad6042edce3ac799');
    expect(href).toMatch(/^https?:\/\//);
    const target = await request.get(href);
    expect(target.status()).toBe(200);
    expect(await target.text()).toContain('Facade split');
});

test('facade click starts playback', async ({ page }) => {
    await page.goto(CATEGORY_URL);
    const facade = page.locator('.scalecommerce-vo-surface__facade[data-vo-action="facade"]').first();
    await facade.scrollIntoViewIfNeeded();
    await facade.click();
    const video = page.locator('.scalecommerce-vo-surface video').first();
    await expect(video).toBeAttached();
    await expect.poll(async () => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0);
});

test('the lightbox player fits into a low window and leaves the close button free (#125)', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto(CATEGORY_URL);
    const trigger = page.locator('.scalecommerce-vo-surface__facade[data-vo-action="lightbox"]').first();
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const stage = (await page.locator('.scalecommerce-vo-lightbox__stage').boundingBox())!;
    expect(stage.y).toBeGreaterThanOrEqual(0);
    expect(stage.y + stage.height).toBeLessThanOrEqual(390);
    const close = (await page.locator('.scalecommerce-vo-lightbox__close').boundingBox())!;
    expect(stage.x + stage.width).toBeLessThanOrEqual(close.x);
});

test('lightbox opens, Escape closes it and the focus returns to the trigger', async ({ page }) => {
    await page.goto(CATEGORY_URL);
    const trigger = page.locator('.scalecommerce-vo-surface__facade[data-vo-action="lightbox"]').first();
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const dialog = page.locator('dialog.scalecommerce-vo-lightbox');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
});

test('a chapter scene seeks the video', async ({ page }) => {
    await page.goto(CATEGORY_URL);
    const root = page.locator('[data-scalecommerce-vo-chapters]').first();
    await root.scrollIntoViewIfNeeded();
    const scene = root.locator('[data-vo-scene]').nth(2);
    await scene.click();
    const video = root.locator('video').first();
    await expect.poll(async () => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(1);
});

test('the mini player pins after the visitor started the video, scrolling back and the close button unpin it', async ({ page }) => {
    await page.goto(CATEGORY_URL);
    const root = page.locator('[data-scalecommerce-vo-mini]').first();
    await root.scrollIntoViewIfNeeded();
    const video = root.locator('video').first();
    // The first play attaches hls.js; the plugin's own actions in the next moment are not the visitor's. Then the
    // visitor takes over (changes the volume), which is what arms the mini player.
    await expect.poll(async () => video.evaluate(async (el: HTMLVideoElement) => { await el.play().catch(() => undefined); return !el.paused; })).toBeTruthy();
    await page.waitForTimeout(2200);
    await video.evaluate((el: HTMLVideoElement) => { el.volume = 0.4; });
    // Scroll just past the player (the page is short, the bottom may still show its edge).
    await root.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().bottom + window.scrollY + 40));
    const box = root.locator('.is-pinned');
    await expect(box).toBeVisible();
    // Scrolling back unpins.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(box).toHaveCount(0);
    // Away again, the close button unpins as well.
    await root.evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().bottom + window.scrollY + 40));
    await expect(box).toBeVisible();
    await box.getByRole('button', { name: /close|schlie/i }).click();
    await expect(box).toHaveCount(0);
});

test('video list card leads to the detail page, an unknown video is "not found"', async ({ page }) => {
    await page.goto(CATEGORY_URL);
    await page.locator('.scalecommerce-vo-video-list__card').first().click();
    await expect(page).toHaveURL(/vo_video=/);
    await expect(page.locator('.scalecommerce-vo-video-detail__title')).toBeVisible();

    const response = await page.goto(`${DETAIL_URL}?vo_video=${V_UNKNOWN}`);
    await expect(page.locator('.scalecommerce-vo-video-detail--missing')).toBeVisible();
    expect(response?.status()).toBeLessThan(500);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    void V_ALPHA;
});
