import { chromium, type FullConfig } from '@playwright/test';
import { control } from './fake';
import { ADMIN_PASSWORD, ADMIN_USER, createContent } from './shop';

// Resets the fake API, creates the e2e content and stores a logged-in admin session for the admin specs.
export default async function globalSetup(config: FullConfig): Promise<void> {
    await control({ reset: true });
    await createContent();

    const baseURL = config.projects[0].use.baseURL!;
    const browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ baseURL });
    await page.goto('/admin');
    await page.locator('#sw-field--username').fill(ADMIN_USER);
    await page.locator('#sw-field--password').fill(ADMIN_PASSWORD);
    await page.locator('.sw-login__login-action, button[type=submit]').first().click();
    await page.locator('.sw-desktop, .sw-admin-menu, .sw-page').first().waitFor({ timeout: 60_000 });
    await page.context().storageState({ path: '.auth/admin.json' });
    await browser.close();
}
