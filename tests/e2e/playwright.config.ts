import { defineConfig } from '@playwright/test';

// The e2e shop (tests/e2e/scripts/shop.sh) and its fake API; see tests/e2e/README.md.
export const SHOP = process.env.E2E_SHOP_URL ?? 'http://127.0.0.1:8110';
export const FAKE_API = process.env.E2E_FAKE_API_URL ?? 'http://127.0.0.1:4110';

export default defineConfig({
    testDir: './specs',
    // The specs share the shop and the fake API's state: one worker, in order.
    workers: 1,
    fullyParallel: false,
    retries: process.env.CI ? 1 : 0,
    timeout: 60_000,
    expect: { timeout: 10_000 },
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    globalSetup: './helpers/global-setup.ts',
    use: {
        baseURL: SHOP,
        // Google Chrome (H.264 playback); CI runners have it, locally it is the installed Chrome.
        channel: 'chrome',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        viewport: { width: 1440, height: 900 },
    },
});
