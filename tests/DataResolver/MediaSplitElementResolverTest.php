<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Tests\DataResolver;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use ScaleCommerce\VideoOptimizer\DataResolver\MediaSplitElementResolver;
use ScaleCommerce\VideoOptimizer\DataResolver\Struct\MediaSplitStruct;
use ScaleCommerce\VideoOptimizer\Service\Exception\InvalidApiBaseUrlException;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\Content\Cms\Aggregate\CmsSlot\CmsSlotEntity;
use Shopware\Core\Content\Cms\DataResolver\Element\ElementDataCollection;
use Shopware\Core\Content\Cms\DataResolver\FieldConfig;
use Shopware\Core\Content\Cms\DataResolver\FieldConfigCollection;
use Shopware\Core\Content\Cms\DataResolver\ResolverContext\ResolverContext;
use Shopware\Core\Framework\Util\HtmlSanitizer;

class MediaSplitElementResolverTest extends TestCase
{
    public function testTypeIsMediaSplit(): void
    {
        $resolver = $this->resolver($this->createStub(VideoOptimizerClient::class));
        static::assertSame('scalecommerce-vo-media-split', $resolver->getType());
    }

    public function testEnrichResolvesVideoAndLayout(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->expects(static::once())->method('getEmbed')->with('uuid-1')->willReturn([
            'sources' => [['src' => 'https://cdn/master.m3u8', 'type' => 'application/vnd.apple.mpegurl', 'codec' => 'hls']],
            'poster' => 'https://cdn/p.jpg',
            'resolution' => '1920x1080',
        ]);
        $client->method('embedBaseUrl')->willReturn('https://videooptimizer.eu');

        $slot = $this->slot([
            'video' => 'uuid-1', 'playerMode' => 'native', 'presentation' => 'facade',
            'side' => 'right', 'eyebrow' => 'Neu', 'headline' => 'Titel', 'text' => '<p>Hi</p>',
            'ctaLabel' => 'Mehr', 'ctaUrl' => '/x',
        ]);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertInstanceOf(MediaSplitStruct::class, $data);
        static::assertSame('uuid-1', $data->getVideoUuid());
        static::assertSame('native', $data->getPlayerMode());
        static::assertSame('facade', $data->getPresentation());
        static::assertSame('right', $data->getSide());
        static::assertSame('Titel', $data->getHeadline());
        static::assertSame('https://cdn/master.m3u8', $data->getEmbed()['hls']);
        static::assertStringStartsWith('https://videooptimizer.eu/embed/uuid-1?', $data->getEmbedUrl());
    }

    public function testEmbedModeWithFacadeStillResolvesPosterForPreview(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->expects(static::once())->method('getEmbed')->with('uuid-2')->willReturn([
            'sources' => [['src' => 'https://cdn/v.mp4', 'type' => 'video/mp4', 'size' => 1]],
            'poster' => 'https://cdn/poster.jpg',
            'resolution' => '1920x1080',
        ]);

        $slot = $this->slot(['video' => 'uuid-2', 'playerMode' => 'embed', 'presentation' => 'facade']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertSame('embed', $data->getPlayerMode());
        static::assertNotNull($data->getEmbed());
        static::assertSame('https://cdn/poster.jpg', $data->getEmbed()['poster']);
        static::assertFalse($data->hasError());
    }

    public function testEmbedModeWithDirectCallsUpstreamAndFlagsErrorWhenItThrows(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->expects(static::once())->method('getEmbed')->with('uuid-3')
            ->willThrowException(new \RuntimeException('video gone'));

        $slot = $this->slot(['video' => 'uuid-3', 'playerMode' => 'embed', 'presentation' => 'direct']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertSame('embed', $data->getPlayerMode());
        static::assertNull($data->getEmbed());
        // A deleted/missing upstream video must hide the element entirely, even in embed+direct
        // mode - the iframe would otherwise render a bare 404.
        static::assertTrue($data->hasError());
    }

    public function testEmbedModeWithFacadeSetsErrorOnUpstreamFailure(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willThrowException(new \RuntimeException('upstream down'));

        $slot = $this->slot(['video' => 'uuid-4', 'playerMode' => 'embed', 'presentation' => 'lightbox']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertSame('embed', $data->getPlayerMode());
        static::assertNull($data->getEmbed());
        // The upstream call now verifies the video still exists in every embed presentation -
        // a deleted video must hide the element instead of rendering a broken facade/iframe.
        static::assertTrue($data->hasError());
    }

    public function testInvalidEmbedBaseUrlSetsErrorWithoutCrashingThePage(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->method('embedBaseUrl')->willThrowException(new InvalidApiBaseUrlException());
        $client->expects(static::never())->method('getEmbed');

        // Covers VideoSurfaceTrait::buildVideoSurface()'s catch around buildEmbedUrl() - a
        // misconfigured embedBaseUrl must become a per-element error, not a 500 for the whole page.
        $slot = $this->slot(['video' => 'uuid-5']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        $data = $slot->getData();
        static::assertTrue($data->hasError());
        static::assertSame('', $data->getEmbedUrl());
        static::assertNull($data->getEmbed());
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

    public function testTextIsSanitizedAgainstScriptAndEventHandlerInjection(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $slot = $this->slot(['text' => '<p>ok</p><img src=x onerror=alert(1)><script>x</script>']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        // The resolver test uses a real HtmlSanitizer constructed with no configured element sets,
        // so it strips all tags (not just dangerous ones) - there is no field-set config in a unit
        // test. That's fine here: the point is that onerror/<script> cannot survive either way.
        $text = $slot->getData()->getText();
        static::assertStringNotContainsString('onerror', $text);
        static::assertStringNotContainsString('<script>', $text);
        static::assertStringContainsString('ok', $text);
    }

    public function testNullTextStaysNull(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $slot = $this->slot(['headline' => 'x']);
        $resolver = $this->resolver($client);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        static::assertNull($slot->getData()->getText());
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

    public function testInvalidEmbedBaseUrlLogsAWarning(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('embedBaseUrl')->willThrowException(new InvalidApiBaseUrlException('bad url'));

        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects(static::once())->method('warning')->with(
            static::isString(),
            ['uuid' => 'uuid-5', 'element' => 'scalecommerce-vo-media-split', 'error' => 'bad url']
        );

        $slot = $this->slot(['video' => 'uuid-5']);
        $resolver = $this->resolver($client, $logger);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());
    }

    public function testEmbedLookupFailureLogsAWarning(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willThrowException(new \RuntimeException('video gone'));

        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects(static::once())->method('warning')->with(
            static::isString(),
            ['uuid' => 'uuid-3', 'element' => 'scalecommerce-vo-media-split', 'error' => 'video gone']
        );

        $slot = $this->slot(['video' => 'uuid-3', 'playerMode' => 'embed', 'presentation' => 'direct']);
        $resolver = $this->resolver($client, $logger);
        $resolver->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());
    }

    public function testFormatOptionsReachTheStruct(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willReturn(['sources' => [['src' => 'https://cdn/v.mp4', 'type' => 'video/mp4', 'codec' => 'h264', 'label' => '720p']]]);
        $client->method('embedBaseUrl')->willReturn('https://videooptimizer.eu');

        $slot = $this->slot(['video' => 'uuid-1', 'format' => '1-1', 'focalX' => 10, 'focalY' => 90]);
        $this->resolver($client)->enrich($slot, $this->createStub(ResolverContext::class), new ElementDataCollection());

        static::assertSame('1 / 1', $slot->getData()->getLayout()['aspect']);
        static::assertSame('10% 90%', $slot->getData()->getLayout()['position']);
    }

    private function resolver(VideoOptimizerClient $client, ?LoggerInterface $logger = null): MediaSplitElementResolver
    {
        return new MediaSplitElementResolver($client, new HtmlSanitizer(), $logger ?? new NullLogger());
    }

    private function slot(array $config): CmsSlotEntity
    {
        $slot = new CmsSlotEntity();
        $slot->setUniqueIdentifier('slot-1');
        $slot->setType('scalecommerce-vo-media-split');
        $collection = new FieldConfigCollection();
        foreach ($config as $name => $value) {
            $collection->add(new FieldConfig($name, FieldConfig::SOURCE_STATIC, $value));
        }
        $slot->setFieldConfig($collection);
        return $slot;
    }
}
