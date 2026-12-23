<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Subscriber;

use ScaleCommerce\VideoOptimizer\DataResolver\Struct\ProductVideoStruct;
use ScaleCommerce\VideoOptimizer\Service\ProductVideoSlide;
use Shopware\Core\Content\Cms\SalesChannel\Struct\ImageSliderStruct;
use Shopware\Storefront\Page\Product\ProductPageLoadedEvent;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;

/**
 * Adds the video of the product (and of the selected variant, which inherits the parent's) as a slide to
 * the image gallery of the product detail page: at the position chosen for the product, else as the last one.
 */
class ProductVideoSubscriber implements EventSubscriberInterface
{
    public const PAGE_EXTENSION = 'scalecommerceVoProductVideo';

    public function __construct(private readonly ProductVideoSlide $slide)
    {
    }

    public static function getSubscribedEvents(): array
    {
        return [ProductPageLoadedEvent::class => 'onProductPageLoaded'];
    }

    public function onProductPageLoaded(ProductPageLoadedEvent $event): void
    {
        $page = $event->getPage();
        $galleries = [];
        try {
            $cmsPage = $page->getCmsPage();
        } catch (\Error) {
            // The page property stays uninitialised when no layout was loaded.
            return;
        }
        foreach ($cmsPage?->getElementsOfType('image-gallery') ?? [] as $slot) {
            $data = $slot->getData();
            // Only galleries fed by the product's media (mapped `sliderItems`), not a gallery whose
            // images were chosen by hand.
            $source = $slot->getFieldConfig()->get('sliderItems');
            if ($data instanceof ImageSliderStruct && $data->getSliderItems() !== null && $source?->isMapped() === true && $source->getValue() === 'product.media') {
                $galleries[] = $data;
            }
        }
        if ($galleries === []) {
            return;
        }

        $customFields = $page->getProduct()->getTranslation('customFields');
        $customFields = is_array($customFields) ? $customFields : null;
        $item = $this->slide->create($customFields);
        if ($item === null) {
            return;
        }
        // The JSON-LD is rendered once by the page template, not by the (cloned) gallery slides.
        $position = $this->slide->position($customFields);
        $extension = $item->getMedia()?->getExtension(ProductVideoSlide::EXTENSION);
        if ($extension instanceof ProductVideoStruct) {
            $extension->setFirst($position === 1);
            $page->addExtension(self::PAGE_EXTENSION, $extension);
        }
        foreach ($galleries as $gallery) {
            $items = array_values($gallery->getSliderItems() ?? []);
            // Past the last image the video is simply the last slide.
            array_splice($items, $position === null ? \count($items) : $position - 1, 0, [clone $item]);
            $gallery->setSliderItems($items);
        }
    }
}
