[← README](../README.md)

# Development

Run the PHP test suite (PHPUnit 12 or later) from a Shopware installation with the plugin linked under
`custom/plugins`, and the JavaScript tests (Vitest/jsdom, under `tests/js`, not part of the package):

```bash
composer install
vendor/bin/phpunit -c custom/plugins/ScaleVideoOptimizer/phpunit.xml.dist

cd custom/plugins/ScaleVideoOptimizer/tests/js && npm ci && npx vitest run
```

**End-to-end tests** (Playwright, `tests/e2e`, not part of the package) run the administration, the editor and the
storefront in a real browser against a local fake VideoOptimizer API (OpenAPI-shaped fixtures, a storage stub for
uploads and a tiny HLS/MP4 for playback) - no API token needed. The shop runs in the `e2e` environment with its own
database; only there `SCALECOMMERCE_VO_E2E_API` points the plugin at the fake API (the https-only base-URL
hardening is untouched in every other environment). Google Chrome is required. From a Shopware project with the
plugin in `custom/plugins`:

```bash
bash custom/plugins/ScaleVideoOptimizer/tests/e2e/scripts/shop.sh start   # e2e shop on :8110, fake API on :4110
cd custom/plugins/ScaleVideoOptimizer/tests/e2e && npm ci && npx playwright test
```

CI runs them in the `e2e` job. An optional **live smoke** (`.github/workflows/live-smoke.yml`, manual and
nightly) uploads a tiny video to a temporary "Plugin QA" library of the real API and deletes it again; it runs
only when the repository secret `VO_E2E_TOKEN` (an organization API token) exists, otherwise it is skipped.

Rebuild the compiled assets after changing admin or storefront source (and commit the rebuilt output —
`src/Resources/public/administration/` and the storefront `dist/` are versioned):

```bash
bin/build-administration.sh
bin/build-storefront.sh
```

The plugin targets **both Shopware 6.6 and 6.7** from a single codebase; the administration bundle is
built for each (webpack for 6.6, Vite for 6.7). Smoke-test the 6.6 build against a
[dockware](https://dockware.io/) 6.6 image before releasing, since the primary dev installation typically
tracks 6.7.

## Packaging

```bash
shopware-cli extension build custom/plugins/ScaleVideoOptimizer
```
