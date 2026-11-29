# End-to-end tests

Playwright tests for the administration, the Shopping Experiences editor and the storefront, run against a local
fake VideoOptimizer API (`fake-api/server.mjs`: OpenAPI-shaped fixtures, a storage stub for presigned uploads and a
tiny HLS/MP4). No API token is needed. Google Chrome is required (H.264 playback).

The plugin talks to the fake API only in the `e2e` or `test` environment (`SCALECOMMERCE_VO_E2E_API`, see
`src/Service/E2eApi.php`); `scripts/shop.sh` starts such a shop (PHP's built-in server on :8110, own database) and
the fake API (:4110).

```bash
# from a Shopware project root with the plugin in custom/plugins (database: E2E_DATABASE_URL)
bash custom/plugins/ScaleVideoOptimizer/tests/e2e/scripts/shop.sh start
cd custom/plugins/ScaleVideoOptimizer/tests/e2e && npm ci && npx playwright test
bash ../../../../../custom/plugins/ScaleVideoOptimizer/tests/e2e/scripts/shop.sh stop   # or run it from the project root
```

In the VideoOptimizer dev environment `just e2e` does all of this.

## Live smoke (optional)

`playwright.live.config.ts` runs `live/live-smoke.spec.ts` against the real API: it creates a temporary
"Plugin QA <date> shopware e2e" library, uploads a 360p clip, waits for `ready` and deletes the library again
(leftovers older than an hour are removed first). It needs `VO_E2E_TOKEN` (an organization API token) and a shop
started with `E2E_LIVE=1 VO_E2E_TOKEN=... shop.sh start`. In GitHub Actions the workflow `live-smoke.yml` runs it
nightly and on demand, only when the repository secret `VO_E2E_TOKEN` exists.
