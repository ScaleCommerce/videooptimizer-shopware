import { test, expect } from '@playwright/test';
import { collectErrors, openModule } from '../helpers/admin';
import { control, fakeState, V_ALPHA } from '../helpers/fake';

test.use({ storageState: '.auth/admin.json' });
test.beforeEach(async () => control({ reset: true }));

test('library list to video detail: save a tag', async ({ page }) => {
    const errors = collectErrors(page);
    await openModule(page);

    await page.getByRole('button', { name: 'Alpha video' }).click();
    const modal = page.locator('.scalecommerce-vo-detail');
    await expect(modal).toBeVisible();

    const tagField = modal.locator('.sw-multi-tag-select input').first();
    await tagField.fill('e2e-tag');
    await tagField.press('Enter');
    await modal.getByRole('button', { name: /^(Save|Speichern)/ }).click();

    await expect.poll(async () => (await fakeState()).videos.find((v: any) => v.uuid === V_ALPHA).tags).toContain('e2e-tag');
    expect(errors).toEqual([]);
});

test('rename a video from the tile menu', async ({ page }) => {
    await openModule(page);
    const tile = page.locator('.scalecommerce-vo-gallery__card', { hasText: 'Bravo video' });
    await tile.locator('.sw-context-button__button').click();
    await page.getByText('Rename', { exact: true }).click();
    const input = page.locator('.sw-modal input').first();
    await input.fill('Bravo renamed');
    await page.locator('.sw-modal').getByRole('button', { name: 'Rename' }).click();

    await expect.poll(async () => (await fakeState()).videos.find((v: any) => v.title === 'Bravo renamed')).toBeTruthy();
});

test('upload sends the parts to the stubbed storage and completes', async ({ page }) => {
    await openModule(page);
    const add = page.locator('.scalecommerce-vo-gallery__add');
    await add.locator('input[type=file]').setInputFiles({ name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2 * 1024 * 1024, 1) });
    await expect(add.getByText('clip.mp4')).toBeVisible();
    await add.getByRole('button', { name: 'Upload', exact: true }).click();

    await expect.poll(async () => (await fakeState()).requests).toContain('POST /videos/upload/complete');
    const state = await fakeState();
    expect(Object.values(state.uploads)[0]).toBe(2 * 1024 * 1024);
    await expect(page.locator('.sw-notifications, .mt-notification').getByText(/upload/i).first()).toBeVisible();
});

test('a rejected token shows one banner and no actions', async ({ page }) => {
    await control({ rejectToken: true });
    try {
        await openModule(page);
        await expect(page.locator('.scalecommerce-vo-api-notice')).toHaveCount(1);
        await expect(page.locator('.scalecommerce-vo-api-notice')).toContainText(/token/i);
        await expect(page.locator('.scalecommerce-vo-list__tabs')).toHaveCount(0);
        await expect(page.locator('.scalecommerce-vo-gallery__add')).toHaveCount(0);
    } finally {
        await control({ rejectToken: false });
    }
});
