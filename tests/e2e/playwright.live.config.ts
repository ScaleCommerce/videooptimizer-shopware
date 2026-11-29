import { defineConfig } from '@playwright/test';

// Optional live smoke against the real VideoOptimizer API (needs VO_E2E_TOKEN; see tests/e2e/README.md).
// The shop runs with E2E_LIVE=1: no fake API, the token goes into the plugin configuration.
export default defineConfig({
    testDir: './live',
    workers: 1,
    timeout: 600_000,
    reporter: 'list',
    use: { baseURL: process.env.E2E_SHOP_URL ?? 'http://127.0.0.1:8110' },
});
