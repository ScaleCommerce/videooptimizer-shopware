#!/usr/bin/env bash
# Prepares and starts the e2e shop and the fake API. Run from the Shopware project root with the plugin in
# custom/plugins/ScaleVideoOptimizer: `bash custom/plugins/ScaleVideoOptimizer/tests/e2e/scripts/shop.sh start|stop`.
#
# The shop runs in the "e2e" environment with its own database (E2E_DATABASE_URL, default shopware_e2e on the
# compose database), PHP's built-in web server on E2E_SHOP_PORT (8110) and the fake API on 4110. Nothing of the
# normal development shop is touched.
set -euo pipefail

PLUGIN_DIR="custom/plugins/ScaleVideoOptimizer"
E2E="$PLUGIN_DIR/tests/e2e"
SHOP_PORT="${E2E_SHOP_PORT:-8110}"
API_PORT="${E2E_API_PORT:-4110}"
RUN_DIR="var/e2e"

export APP_ENV=e2e
export APP_DEBUG=0
export APP_URL="${E2E_APP_URL:-http://127.0.0.1:${SHOP_PORT}}"
export DATABASE_URL="${E2E_DATABASE_URL:-mysql://root:root@database:3306/shopware_e2e}"
export SHOPWARE_ES_ENABLED=0
export SHOPWARE_ES_INDEXING_ENABLED=0
export SHOPWARE_HTTP_CACHE_ENABLED=0
export LOCK_DSN="${LOCK_DSN:-flock}"
export MAILER_DSN="${MAILER_DSN:-null://null}"
if [ "${E2E_LIVE:-0}" != "1" ]; then
    export SCALECOMMERCE_VO_E2E_API="http://127.0.0.1:${API_PORT}/api/v1"
    API_TOKEN="e2e-token"
else
    # Live smoke: the real API (production base-URL hardening applies), token from VO_E2E_TOKEN.
    unset SCALECOMMERCE_VO_E2E_API
    API_TOKEN="${VO_E2E_TOKEN:?VO_E2E_TOKEN is required for E2E_LIVE=1}"
fi

stop() {
    for name in shop api; do
        if [ -f "$RUN_DIR/$name.pid" ]; then
            kill "$(cat "$RUN_DIR/$name.pid")" 2>/dev/null || true
            rm -f "$RUN_DIR/$name.pid"
        fi
    done
}

wait_for() {
    for _ in $(seq 1 60); do
        code="$(curl -s -o /dev/null -w '%{http_code}' "$1" || true)"
        if [ "$code" = "200" ] || [ "${code#30}" != "$code" ]; then return 0; fi
        sleep 1
    done
    echo "Timed out waiting for $1 (last status $code)" >&2
    return 1
}

start() {
    mkdir -p "$RUN_DIR"
    stop
    FAKE_API_PORT="$API_PORT" FAKE_API_PUBLIC="http://127.0.0.1:${API_PORT}" \
        nohup node "$E2E/fake-api/server.mjs" > "$RUN_DIR/api.log" 2>&1 &
    echo $! > "$RUN_DIR/api.pid"

    if ! bin/console system:config:get core.basicInformation.shopName >/dev/null 2>&1; then
        echo "Installing Shopware into the e2e database ..."
        bin/console system:install --create-database --basic-setup --force --shop-locale=en-GB >/dev/null
    fi
    bin/console plugin:refresh >/dev/null
    bin/console plugin:install --activate ScaleVideoOptimizer >/dev/null 2>&1 || bin/console plugin:update ScaleVideoOptimizer >/dev/null 2>&1 || true
    bin/console system:config:set ScaleVideoOptimizer.config.apiToken "$API_TOKEN" >/dev/null
    bin/console system:config:set ScaleVideoOptimizer.config.apiBaseUrl "" >/dev/null 2>&1 || true
    # No first run wizard in the administration.
    bin/console system:config:set core.frw.completedAt "2026-01-01T00:00:00+00:00" >/dev/null
    bin/console theme:compile --active-only >/dev/null
    bin/console assets:install >/dev/null
    bin/console cache:clear >/dev/null

    PHP_CLI_SERVER_WORKERS=4 nohup php -d variables_order=EGPCS -d memory_limit=1G -S "0.0.0.0:${SHOP_PORT}" -t public "$E2E/scripts/router.php" > "$RUN_DIR/shop.log" 2>&1 &
    echo $! > "$RUN_DIR/shop.pid"
    wait_for "http://127.0.0.1:${API_PORT}/__state"
    wait_for "http://127.0.0.1:${SHOP_PORT}/"
    echo "e2e shop on ${APP_URL}, fake API on :${API_PORT}"
}

case "${1:-start}" in
    start) start ;;
    stop) stop ;;
    *) echo "usage: $0 start|stop" >&2; exit 2 ;;
esac
