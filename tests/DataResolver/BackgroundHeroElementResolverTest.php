<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Tests\DataResolver;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use ScaleCommerce\VideoOptimizer\DataResolver\BackgroundHeroElementResolver;
use ScaleCommerce\VideoOptimizer\DataResolver\Struct\BackgroundHeroStruct;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\Content\Cms\Aggregate\CmsSlot\CmsSlotEntity;
use Shopware\Core\Content\Cms\DataResolver\Element\ElementDataCollection;
use Shopware\Core\Content\Cms\DataResolver\FieldConfig;
use Shopware\Core\Content\Cms\DataResolver\FieldConfigCollection;
use Shopware\Core\Content\Cms\DataResolver\ResolverContext\ResolverContext;

class BackgroundHeroElementResolverTest extends TestCase
{
    public function testTypeIsBackgroundHero(): void
    {
        $resolver = $this->resolver($this->createStub(VideoOptimizerClient::class));
        static::assertSame('scalecommerce-vo-background-hero', $resolver->getType());
    }

    public function testEnrichResolvesVideoAndFields(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->expects(static::once())->method('getEmbed')->with('uuid-1')->willReturn([
            'sources' => [['src' => 'https://cdn/master.m3u8', 'type' => 'application/vnd.apple.mpegurl', 'codec' => 'hls']],
            'poster' => 'https://cdn/p.jpg',
            'resolution' => '1920x1080',
        ]);

        $slot = $this->slot([
            'video' => 'uuid-1', 'eyebrow' => 'Neu', 'headline' => 'Titel',
            'subline' => "Zeile 1\nZeile 2", 'ctaLabel' => 'Mehr', 'ctaUrl' => '/x',
            'overlay' => 'dark', 'height' => 'full',
            'headlineColor' => '#ff0000', 'textColor' => '#abc', 'priority' => true,
        ]);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertInstanceOf(BackgroundHeroStruct::class, $data);
        static::assertSame('uuid-1', $data->getVideoUuid());
        static::assertSame('https://cdn/master.m3u8', $data->getEmbed()['hls']);
        static::assertSame('https://cdn/p.jpg', $data->getEmbed()['poster']);
        static::assertSame('Titel', $data->getHeadline());
        static::assertSame("Zeile 1\nZeile 2", $data->getSubline());
        static::assertSame('dark', $data->getOverlay());
        static::assertSame('full', $data->getHeight());
        static::assertSame('#ff0000', $data->getHeadlineColor());
        static::assertSame('#abc', $data->getTextColor());
        static::assertTrue($data->getPriority());
        static::assertFalse($data->hasError());
    }

    public function testHeroCarriesJsonLd(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willReturn(['sources' => [['src' => 'https://cdn/master.m3u8', 'codec' => 'hls']], 'title' => 'Hero', 'poster' => 'https://cdn/p.jpg', 'uploadDate' => '2026-03-01T10:00:00Z']);
        $client->method('jsonLdEnabled')->willReturn(true);
        $client->method('claimVideoJsonLd')->willReturn(true);
        $client->method('embedBaseUrl')->willReturn('https://player.example');

        $slot = $this->slot(['video' => 'uuid-1']);
        $this->resolver($client)->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        static::assertSame('Hero', json_decode($slot->getData()->getEmbed()['jsonLd'], true)['name']);
    }

    public function testHeroMarksThePauseButtonAsSwitchedOffOnlyWhenTheSettingIsOff(): void
    {
        foreach ([[true, false], [false, true]] as [$enabled, $noToggle]) {
            $client = $this->createStub(VideoOptimizerClient::class);
            $client->method('getEmbed')->willReturn(['sources' => [['src' => 'https://cdn/master.m3u8', 'codec' => 'hls']]]);
            $client->method('playbackToggleEnabled')->willReturn($enabled);

            $slot = $this->slot(['video' => 'uuid-1']);
            $this->resolver($client)->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

            static::assertSame($noToggle, $slot->getData()->getEmbed()['noToggle']);
        }
    }

    public function testEnrichMarksTheConfiguredLibrary(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->method('getEmbed')->willReturn([]);
        $client->expects(static::once())->method('markLibraryRendered')->with('lib-1', 'uuid-1');

        $this->resolver($client)->enrich($this->slot(['video' => 'uuid-1', 'libraryId' => 'lib-1']), $this->createStub(ResolverContext::class), new ElementDataCollection());
    }

    public function testInvalidOverlayHeightAndColorsFallBack(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willReturn(['sources' => [], 'poster' => null, 'resolution' => null]);

        $slot = $this->slot([
            'video' => 'uuid-9', 'overlay' => 'rainbow', 'height' => 'gigantic',
            'headlineColor' => 'red', 'textColor' => 'javascript:alert(1)',
        ]);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertSame('gradient', $data->getOverlay());
        static::assertSame('large', $data->getHeight());
        static::assertNull($data->getHeadlineColor());
        static::assertNull($data->getTextColor());
        static::assertFalse($data->getPriority());
    }

    public function testAlphaHexColorsAreAccepted(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willReturn(['sources' => [], 'poster' => null, 'resolution' => null]);

        $slot = $this->slot([
            'video' => 'uuid-a', 'headlineColor' => '#ff000080', 'textColor' => '#abcd',
        ]);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertSame('#ff000080', $data->getHeadlineColor());
        static::assertSame('#abcd', $data->getTextColor());
    }

    public function testEnrichWithoutVideoRendersNothingHarmlessly(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->expects(static::never())->method('getEmbed');
        $slot = $this->slot(['headline' => 'x']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());
        static::assertNull($slot->getData()->getVideoUuid());
    }

    public function testEmbedFetchFailureSetsError(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willThrowException(new \RuntimeException('down'));
        $slot = $this->slot(['video' => 'uuid-2']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertSame('uuid-2', $data->getVideoUuid());
        static::assertNull($data->getEmbed());
        static::assertTrue($data->hasError());
    }

    #[DataProvider('ctaUrlProvider')]
    public function testCtaUrlSchemeAllowlist(?string $input, ?string $expected): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $slot = $this->slot(['ctaUrl' => $input]);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        static::assertSame($expected, $slot->getData()->getCtaUrl());
    }

    public static function ctaUrlProvider(): iterable
    {
        yield 'javascript scheme is rejected' => ['javascript:alert(1)', null];
        yield 'data scheme is rejected' => ['data:text/html,x', null];
        yield 'uppercase javascript scheme is rejected' => ['JAVASCRIPT:alert(1)', null];
        yield 'newline-obfuscated javascript scheme is rejected' => ["java\nscript:alert(1)", null];
        yield 'https url passes' => ['https://example.com/x?y=1', 'https://example.com/x?y=1'];
        yield 'relative path passes' => ['/checkout', '/checkout'];
        yield 'mailto passes' => ['mailto:a@b.de', 'mailto:a@b.de'];
        yield 'category link of the core link field passes' => ['124c71d524604ccbad6042edce3ac799/navigation/0190f0a7c5e17a7cb35d2a4c3f2b1e9d#', '124c71d524604ccbad6042edce3ac799/navigation/0190f0a7c5e17a7cb35d2a4c3f2b1e9d#'];
        yield 'product link of the core link field passes' => ['124c71d524604ccbad6042edce3ac799/detail/0190f0a7c5e17a7cb35d2a4c3f2b1e9d#', '124c71d524604ccbad6042edce3ac799/detail/0190f0a7c5e17a7cb35d2a4c3f2b1e9d#'];
        yield 'media link of the core link field passes' => ['124c71d524604ccbad6042edce3ac799/mediaId/0190f0a7c5e17a7cb35d2a4c3f2b1e9d#', '124c71d524604ccbad6042edce3ac799/mediaId/0190f0a7c5e17a7cb35d2a4c3f2b1e9d#'];
        yield 'placeholder with an unknown route is rejected' => ['124c71d524604ccbad6042edce3ac799/account/logout#', null];
        yield 'placeholder with a malformed id is rejected' => ['124c71d524604ccbad6042edce3ac799/navigation/abc#', null];
        yield 'placeholder inside another url is rejected' => ['/x?124c71d524604ccbad6042edce3ac799/navigation/0190f0a7c5e17a7cb35d2a4c3f2b1e9d#', null];
        yield 'placeholder without the closing hash is rejected' => ['124c71d524604ccbad6042edce3ac799/navigation/0190f0a7c5e17a7cb35d2a4c3f2b1e9d', null];
    }

    public function testEmbedFetchFailureLogsAWarning(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willThrowException(new \RuntimeException('down'));

        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects(static::once())->method('warning')->with(
            static::isString(),
            ['uuid' => 'uuid-2', 'element' => 'scalecommerce-vo-background-hero', 'error' => 'down']
        );

        $slot = $this->slot(['video' => 'uuid-2']);
        $resolver = $this->resolver($client, $logger);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());
    }

    private function resolver(VideoOptimizerClient $client, ?LoggerInterface $logger = null): BackgroundHeroElementResolver
    {
        return new BackgroundHeroElementResolver($client, $logger ?? new NullLogger());
    }

    private function slot(array $config): CmsSlotEntity
    {
        $slot = new CmsSlotEntity();
        $slot->setUniqueIdentifier('slot-1');
        $slot->setType('scalecommerce-vo-background-hero');
        $collection = new FieldConfigCollection();
        foreach ($config as $name => $value) {
            $collection->add(new FieldConfig($name, FieldConfig::SOURCE_STATIC, $value));
        }
        $slot->setFieldConfig($collection);
        return $slot;
    }
}
