<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Tests\Subscriber;

use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use ScaleCommerce\VideoOptimizer\DataResolver\Struct\ProductVideoStruct;
use ScaleCommerce\VideoOptimizer\Service\ProductVideoSlide;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use ScaleCommerce\VideoOptimizer\Subscriber\ProductVideoSubscriber;
use Shopware\Core\Content\Cms\Aggregate\CmsBlock\CmsBlockCollection;
use Shopware\Core\Content\Cms\Aggregate\CmsBlock\CmsBlockEntity;
use Shopware\Core\Content\Cms\Aggregate\CmsSection\CmsSectionCollection;
use Shopware\Core\Content\Cms\Aggregate\CmsSection\CmsSectionEntity;
use Shopware\Core\Content\Cms\Aggregate\CmsSlot\CmsSlotCollection;
use Shopware\Core\Content\Cms\Aggregate\CmsSlot\CmsSlotEntity;
use Shopware\Core\Content\Cms\CmsPageEntity;
use Shopware\Core\Content\Cms\DataResolver\FieldConfig;
use Shopware\Core\Content\Cms\DataResolver\FieldConfigCollection;
use Shopware\Core\Content\Cms\SalesChannel\Struct\ImageSliderItemStruct;
use Shopware\Core\Content\Cms\SalesChannel\Struct\ImageSliderStruct;
use Shopware\Core\Content\Media\MediaEntity;
use Shopware\Core\Content\Media\MediaType\ImageType;
use Shopware\Core\Content\Product\SalesChannel\SalesChannelProductEntity;
use Shopware\Core\System\SalesChannel\SalesChannelContext;
use Shopware\Core\System\SystemConfig\SystemConfigService;
use Shopware\Storefront\Page\Product\ProductPage;
use Shopware\Storefront\Page\Product\ProductPageLoadedEvent;
use Symfony\Component\HttpFoundation\Request;

class ProductVideoSubscriberTest extends TestCase
{
    public function testSubscribesToTheProductPage(): void
    {
        static::assertSame([ProductPageLoadedEvent::class], array_keys(ProductVideoSubscriber::getSubscribedEvents()));
    }

    public function testAppendsTheVideoAsTheLastSlideOfTheProductGallery(): void
    {
        $gallery = $this->gallery();
        $this->handle($this->event([$gallery], [ProductVideoSlide::FIELD => 'vid-1']));

        $items = $gallery->getSliderItems();
        static::assertCount(2, $items);
        static::assertNull($items[0]->getMedia()->getExtension(ProductVideoSlide::EXTENSION));
        static::assertNotNull($items[1]->getMedia()->getExtension(ProductVideoSlide::EXTENSION));
    }

    /**
     * @return iterable<string, array{mixed, int, bool}>
     */
    public static function positions(): iterable
    {
        yield 'first' => [1, 0, true];
        yield 'after the first image' => [2, 1, false];
        yield 'as a string' => ['2', 1, false];
        yield 'past the last image' => [9, 3, false];
        yield 'last on purpose' => [0, 3, false];
        yield 'none stored' => [null, 3, false];
        yield 'negative' => [-1, 3, false];
        yield 'not a number' => [['x'], 3, false];
    }

    /**
     * #122: like an MP4 among the product's media the video can be any slide, also the first.
     */
    #[\PHPUnit\Framework\Attributes\DataProvider('positions')]
    public function testTheVideoTakesTheChosenPosition(mixed $position, int $expected, bool $first): void
    {
        $gallery = $this->gallery(3);
        $this->handle($this->event([$gallery], [ProductVideoSlide::FIELD => 'vid-1', ProductVideoSlide::FIELD_POSITION => $position]));

        $items = $gallery->getSliderItems();
        static::assertCount(4, $items);
        $video = $items[$expected]->getMedia()->getExtension(ProductVideoSlide::EXTENSION);
        static::assertInstanceOf(ProductVideoStruct::class, $video);
        static::assertSame($first, $video->isFirst());
    }

    public function testTheVideoIsTheOnlySlideOfAProductWithoutImages(): void
    {
        $gallery = $this->gallery(0);
        $this->handle($this->event([$gallery], [ProductVideoSlide::FIELD => 'vid-1', ProductVideoSlide::FIELD_POSITION => 3]));

        static::assertCount(1, $gallery->getSliderItems());
    }

    public function testHandsTheVideoToThePageOnceForTheJsonLd(): void
    {
        $event = $this->event([$this->gallery(), $this->gallery()], [ProductVideoSlide::FIELD => 'vid-1']);
        $this->handle($event);

        $extension = $event->getPage()->getExtension(ProductVideoSubscriber::PAGE_EXTENSION);
        static::assertInstanceOf(ProductVideoStruct::class, $extension);
        static::assertSame('vid-1', $extension->getVideoUuid());
    }

    public function testNoPageExtensionWithoutAProductVideo(): void
    {
        $event = $this->event([$this->gallery()], null);
        $this->handle($event);

        static::assertNull($event->getPage()->getExtension(ProductVideoSubscriber::PAGE_EXTENSION));
    }

    public function testGalleriesWithoutProductMediaAreLeftAlone(): void
    {
        $manual = new ImageSliderStruct();
        $manual->setSliderItems(null);
        $this->handle($this->event([$manual], [ProductVideoSlide::FIELD => 'vid-1']));

        static::assertNull($manual->getSliderItems());
    }

    public function testManuallyFilledGalleriesAreLeftAlone(): void
    {
        $gallery = $this->gallery();
        $this->handle($this->event([$gallery], [ProductVideoSlide::FIELD => 'vid-1'], true, false));

        static::assertCount(1, $gallery->getSliderItems());
    }

    public function testNothingChangesWithoutAProductVideo(): void
    {
        $gallery = $this->gallery();
        $this->handle($this->event([$gallery], ['other' => 'x']));
        $this->handle($this->event([$gallery], null));

        static::assertCount(1, $gallery->getSliderItems());
    }

    /**
     * "Off for this language" is stored as an empty string: the language merge keeps it (it only skips null),
     * so it wins over the default language's video, and the storefront shows no slide.
     */
    public function testAnEmptyStringSwitchesTheVideoOffForTheLanguage(): void
    {
        $gallery = $this->gallery();

        $this->handle($this->event([$gallery], [ProductVideoSlide::FIELD => '', ProductVideoSlide::FIELD_LIBRARY => 'lib-1']));

        static::assertCount(1, $gallery->getSliderItems());
    }

    public function testAPageWithoutAnyCmsPageIsFine(): void
    {
        $this->handle($this->event([], [ProductVideoSlide::FIELD => 'vid-1'], false));

        $this->addToAssertionCount(1);
    }

    private function gallery(int $images = 1): ImageSliderStruct
    {
        $gallery = new ImageSliderStruct();
        for ($i = 1; $i <= $images; ++$i) {
            $media = new MediaEntity();
            $media->setId('m' . $i);
            $media->setUniqueIdentifier('m' . $i);
            $media->setMediaType(new ImageType());
            $item = new ImageSliderItemStruct();
            $item->setMedia($media);
            $gallery->addSliderItem($item);
        }

        return $gallery;
    }

    private function handle(ProductPageLoadedEvent $event): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('getEmbed')->willReturn(['sources' => [['src' => 'https://cdn/v.mp4', 'type' => 'video/mp4', 'codec' => 'h264', 'label' => '720p']], 'poster' => 'https://cdn/p.jpg']);
        $client->method('embedBaseUrl')->willReturn('https://videooptimizer.eu');
        $config = $this->createStub(SystemConfigService::class);
        (new ProductVideoSubscriber(new ProductVideoSlide($client, $config, new NullLogger())))->onProductPageLoaded($event);
    }

    /**
     * @param list<ImageSliderStruct> $galleries
     * @param array<string, mixed>|null $customFields
     */
    private function event(array $galleries, ?array $customFields, bool $withCms = true, bool $mapped = true): ProductPageLoadedEvent
    {
        $slots = [];
        foreach ($galleries as $index => $data) {
            $slot = new CmsSlotEntity();
            $slot->setUniqueIdentifier('slot' . $index);
            $slot->setType('image-gallery');
            $slot->setSlot('left');
            $slot->setData($data);
            $slot->setFieldConfig(new FieldConfigCollection([new FieldConfig('sliderItems', $mapped ? FieldConfig::SOURCE_MAPPED : FieldConfig::SOURCE_STATIC, $mapped ? 'product.media' : [])]));
            $slots[] = $slot;
        }
        $block = new CmsBlockEntity();
        $block->setUniqueIdentifier('block');
        $block->setSlots(new CmsSlotCollection($slots));
        $section = new CmsSectionEntity();
        $section->setUniqueIdentifier('section');
        $section->setBlocks(new CmsBlockCollection([$block]));
        $cms = new CmsPageEntity();
        $cms->setUniqueIdentifier('page');
        $cms->setSections(new CmsSectionCollection([$section]));

        $product = new SalesChannelProductEntity();
        $product->setUniqueIdentifier('p1');
        $product->setTranslated(['customFields' => $customFields]);
        $page = new ProductPage();
        $page->setProduct($product);
        if ($withCms) {
            $page->setCmsPage($cms);
        }

        return new ProductPageLoadedEvent($page, $this->createStub(SalesChannelContext::class), new Request());
    }
}
