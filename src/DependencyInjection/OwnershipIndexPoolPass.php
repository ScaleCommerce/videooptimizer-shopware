<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\DependencyInjection;

use ScaleCommerce\VideoOptimizer\Service\OwnershipIndex;
use Symfony\Component\DependencyInjection\Compiler\CompilerPassInterface;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\DependencyInjection\Reference;

/**
 * The ownership index lives in `cache.object`. When that pool is an in-memory array adapter (Shopware sets
 * `framework.cache.app` to `cache.adapter.array` in APP_ENV=dev), the index would be gone after the request,
 * so it goes to a plugin-owned filesystem pool instead. Every persistent adapter (Redis, filesystem) keeps
 * `cache.object`, shared between servers.
 */
class OwnershipIndexPoolPass implements CompilerPassInterface
{
    public const POOL = 'scalecommerce_vo.ownership_index_cache';

    private const ARRAY_ADAPTER = 'cache.adapter.array';

    public function process(ContainerBuilder $container): void
    {
        if (!$container->hasDefinition(OwnershipIndex::class)) {
            return;
        }

        $app = null;
        $pool = null;
        foreach ($container->getExtensionConfig('framework') as $config) {
            $cache = $config['cache'] ?? null;
            if (!\is_array($cache)) {
                continue;
            }
            if (isset($cache['app']) && \is_string($cache['app'])) {
                $app = $cache['app'];
            }
            $adapter = $cache['pools']['cache.object']['adapter'] ?? null;
            if (\is_string($adapter)) {
                $pool = $adapter;
            }
        }
        $effective = $pool === null || $pool === 'cache.app' ? $app : $pool;

        if ($effective === self::ARRAY_ADAPTER) {
            $container->getDefinition(OwnershipIndex::class)->replaceArgument(0, new Reference(self::POOL));
        }
    }
}
