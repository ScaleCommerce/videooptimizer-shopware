<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Service;

/**
 * Test mode for the end-to-end tests (tests/e2e): points the plugin at a local fake API. It is honoured
 * only when the kernel runs in the `e2e` or `test` environment (APP_ENV) and SCALECOMMERCE_VO_E2E_API
 * holds an absolute http(s) URL without userinfo, query or fragment. In every other environment this
 * class answers "off" and the base-URL hardening (https only, no localhost or private networks, guarded
 * HTTP client) applies unchanged; the setting cannot be enabled by plugin configuration.
 */
final class E2eApi
{
    public static function baseUrl(): ?string
    {
        $env = $_SERVER['APP_ENV'] ?? $_ENV['APP_ENV'] ?? getenv('APP_ENV');
        if (!\in_array($env, ['e2e', 'test'], true)) {
            return null;
        }
        $url = $_SERVER['SCALECOMMERCE_VO_E2E_API'] ?? $_ENV['SCALECOMMERCE_VO_E2E_API'] ?? getenv('SCALECOMMERCE_VO_E2E_API');
        if (!\is_string($url) || $url === '') {
            return null;
        }
        $parts = parse_url($url);
        if ($parts === false || !\in_array($parts['scheme'] ?? '', ['http', 'https'], true) || ($parts['host'] ?? '') === ''
            || isset($parts['user']) || isset($parts['pass']) || isset($parts['query']) || isset($parts['fragment'])) {
            return null;
        }

        return rtrim($url, '/');
    }

    /**
     * Whether a request URL targets the fake API (the private-network guard stands aside for it).
     */
    public static function isFakeApiUrl(string $url): bool
    {
        $base = self::baseUrl();

        return $base !== null && ($url === $base || str_starts_with($url, $base . '/'));
    }
}
