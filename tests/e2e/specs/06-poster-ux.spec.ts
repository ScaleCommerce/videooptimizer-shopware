import { test, expect } from '@playwright/test';
import { collectErrors, openModule } from '../helpers/admin';
import { control, fakeState, V_ALPHA } from '../helpers/fake';

test.use({ storageState: '.auth/admin.json' });
test.beforeEach(async () => control({ reset: true }));

test('a YouTube link in the URL import gets the info hint (#113)', async ({ page }) => {
    await openModule(page);
    const form = page.locator('.scalecommerce-vo-gallery__ingest-form');
    await form.getByLabel('Video URL').fill('https://www.youtube.com/watch?v=abc');

    const hint = form.locator('.scalecommerce-vo-gallery__ingest-hint');
    await expect(hint).toContainText('YouTube links point to a web page');
    await expect(form.locator('.mt-banner--attention, .sw-alert--warning')).toHaveCount(0);

    await form.getByLabel('Video URL').fill('https://example.com/clip.mp4');
    await expect(hint).toHaveCount(0);
});

test('the tile menu opens the preview image selection, the frames finish loading (#114)', async ({ page }) => {
    const errors = collectErrors(page);
    await openModule(page);
    const tile = page.locator('.scalecommerce-vo-gallery__card', { hasText: 'Alpha video' });
    await tile.locator('.sw-context-button__button').click();
    await page.getByText('Change preview image', { exact: true }).click();

    const modal = page.locator('.scalecommerce-vo-detail');
    await expect(modal).toBeVisible();
    const frames = modal.locator('.scalecommerce-vo-detail__frame');
    await expect(frames).toHaveCount(3);
    for (const frame of await frames.all()) {
        await expect(frame).toHaveAttribute('aria-busy', 'false');
    }
    await expect(modal.getByRole('button', { name: 'Frame 1', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
});

test('the current player frame becomes the poster as a JPEG (#115)', async ({ page }) => {
    const errors = collectErrors(page);
    await openModule(page);
    await page.getByRole('button', { name: 'Alpha video' }).click();
    const modal = page.locator('.scalecommerce-vo-detail');
    await expect(modal).toBeVisible();

    const video = modal.locator('video');
    await expect(video).toBeVisible();
    await video.evaluate(async (el: HTMLVideoElement) => {
        el.muted = true;
        await el.play();
    });
    const capture = modal.getByRole('button', { name: 'Use current frame as preview image' });
    await expect(capture).toBeEnabled();
    await capture.click();

    await expect
        .poll(async () => (await fakeState()).requests, { timeout: 20_000 })
        .toContain(`POST /videos/${V_ALPHA}/poster/complete`);
    const state = await fakeState();
    expect(state.uploadTypes[`poster-${V_ALPHA}`]).toBe('image/jpeg');
    expect(state.uploads[`poster-${V_ALPHA}`]).toBeGreaterThan(0);
    await expect(page.locator('.sw-notifications, .mt-notification').getByText('Preview image updated.').first()).toBeVisible({ timeout: 20_000 });
    expect(errors).toEqual([]);
});
