<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Tests\Service;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ScaleCommerce\VideoOptimizer\Service\E2eApi;

final class E2eApiTest extends TestCase
{
    private ?string $env;
    private ?string $api;

    protected function setUp(): void
    {
        $this->env = $_SERVER['APP_ENV'] ?? null;
        $this->api = $_SERVER['SCALECOMMERCE_VO_E2E_API'] ?? null;
    }

    protected function tearDown(): void
    {
        $this->restore('APP_ENV', $this->env);
        $this->restore('SCALECOMMERCE_VO_E2E_API', $this->api);
    }

    private function restore(string $key, ?string $value): void
    {
        if ($value === null) {
            unset($_SERVER[$key], $_ENV[$key]);
            putenv($key);
        } else {
            $_SERVER[$key] = $value;
        }
    }

    private function set(?string $env, ?string $api): void
    {
        foreach (['APP_ENV' => $env, 'SCALECOMMERCE_VO_E2E_API' => $api] as $key => $value) {
            unset($_ENV[$key]);
            putenv($key);
            if ($value === null) {
                unset($_SERVER[$key]);
            } else {
                $_SERVER[$key] = $value;
            }
        }
    }

    #[DataProvider('productionLikeEnvironments')]
    public function testIsOffOutsideTheTestEnvironments(?string $env): void
    {
        $this->set($env, 'http://127.0.0.1:4110');

        self::assertNull(E2eApi::baseUrl());
        self::assertFalse(E2eApi::isFakeApiUrl('http://127.0.0.1:4110/api/v1/libraries'));
    }

    /**
     * @return iterable<string, array{?string}>
     */
    public static function productionLikeEnvironments(): iterable
    {
        yield 'prod' => ['prod'];
        yield 'dev' => ['dev'];
        yield 'unset' => [null];
    }

    public function testIsOffWithoutTheUrl(): void
    {
        $this->set('e2e', null);

        self::assertNull(E2eApi::baseUrl());
    }

    #[DataProvider('invalidUrls')]
    public function testRejectsUnusableUrls(string $url): void
    {
        $this->set('e2e', $url);

        self::assertNull(E2eApi::baseUrl());
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function invalidUrls(): iterable
    {
        yield 'no scheme' => ['127.0.0.1:4110'];
        yield 'ftp' => ['ftp://127.0.0.1/'];
        yield 'userinfo' => ['http://user:pw@127.0.0.1:4110'];
        yield 'query' => ['http://127.0.0.1:4110?x=1'];
    }

    #[DataProvider('e2eEnvironments')]
    public function testHonoursTheUrlInTheTestEnvironments(string $env): void
    {
        $this->set($env, 'http://127.0.0.1:4110/');

        self::assertSame('http://127.0.0.1:4110', E2eApi::baseUrl());
        self::assertTrue(E2eApi::isFakeApiUrl('http://127.0.0.1:4110/api/v1/videos'));
        self::assertFalse(E2eApi::isFakeApiUrl('http://127.0.0.1:41100/api'));
        self::assertFalse(E2eApi::isFakeApiUrl('http://127.0.0.1:8000/'));
    }

    /**
     * @return iterable<string, array{string}>
     */
    public static function e2eEnvironments(): iterable
    {
        yield 'e2e' => ['e2e'];
        yield 'test' => ['test'];
    }
}
