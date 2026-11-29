<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Tests\DependencyInjection;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ScaleCommerce\VideoOptimizer\DependencyInjection\OwnershipIndexPoolPass;
use ScaleCommerce\VideoOptimizer\Service\OwnershipIndex;
use Symfony\Component\DependencyInjection\ContainerBuilder;
use Symfony\Component\DependencyInjection\Extension\Extension;
use Symfony\Component\DependencyInjection\Reference;

class OwnershipIndexPoolPassTest extends TestCase
{
    /**
     * @return iterable<string, array{list<array<string, mixed>>, string}>
     */
    public static function frameworkConfigs(): iterable
    {
        $objectPool = ['pools' => ['cache.object' => ['adapter' => 'cache.app']]];

        yield 'filesystem app cache keeps cache.object' => [[['cache' => ['app' => 'cache.adapter.filesystem'] + $objectPool]], 'cache.object'];
        yield 'dev environment array app cache uses the own pool' => [
            [['cache' => ['app' => 'cache.adapter.filesystem'] + $objectPool], ['cache' => ['app' => 'cache.adapter.array']]],
            OwnershipIndexPoolPass::POOL,
        ];
        yield 'array adapter on the object pool itself' => [[['cache' => ['app' => 'cache.adapter.filesystem', 'pools' => ['cache.object' => ['adapter' => 'cache.adapter.array']]]]], OwnershipIndexPoolPass::POOL];
        yield 'redis object pool keeps cache.object' => [[['cache' => ['app' => 'cache.adapter.array', 'pools' => ['cache.object' => ['adapter' => 'cache.adapter.redis']]]]], 'cache.object'];
        yield 'later config restores a persistent adapter' => [[['cache' => ['app' => 'cache.adapter.array']], ['cache' => ['app' => 'cache.adapter.redis']]], 'cache.object'];
        yield 'no cache config' => [[['secret' => 'x']], 'cache.object'];
    }

    /**
     * @param list<array<string, mixed>> $configs
     */
    #[DataProvider('frameworkConfigs')]
    public function testUsesAPersistentPoolForTheIndex(array $configs, string $expectedPool): void
    {
        $container = new ContainerBuilder();
        $container->registerExtension(new class extends Extension {
            public function load(array $configs, ContainerBuilder $container): void
            {
            }

            public function getAlias(): string
            {
                return 'framework';
            }
        });
        $container->register(OwnershipIndex::class)->setArguments([new Reference('cache.object')]);
        foreach ($configs as $config) {
            $container->loadFromExtension('framework', $config);
        }

        (new OwnershipIndexPoolPass())->process($container);

        $argument = $container->getDefinition(OwnershipIndex::class)->getArgument(0);
        static::assertInstanceOf(Reference::class, $argument);
        static::assertSame($expectedPool, (string) $argument);
    }
}
