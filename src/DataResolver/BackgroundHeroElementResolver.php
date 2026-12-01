<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\DataResolver;

use Psr\Log\LoggerInterface;
use ScaleCommerce\VideoOptimizer\DataResolver\Struct\BackgroundHeroStruct;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\Content\Cms\Aggregate\CmsSlot\CmsSlotEntity;
use Shopware\Core\Content\Cms\DataResolver\CriteriaCollection;
use Shopware\Core\Content\Cms\DataResolver\Element\AbstractCmsElementResolver;
use Shopware\Core\Content\Cms\DataResolver\Element\ElementDataCollection;
use Shopware\Core\Content\Cms\DataResolver\ResolverContext\ResolverContext;

class BackgroundHeroElementResolver extends AbstractCmsElementResolver
{
    use VideoSurfaceTrait;

    public function __construct(
        private readonly VideoOptimizerClient $client,
        private readonly LoggerInterface $logger,
    ) {
    }

    public function getType(): string
    {
        return 'scalecommerce-vo-background-hero';
    }

    public function collect(CmsSlotEntity $slot, ResolverContext $resolverContext): ?CriteriaCollection
    {
        // Announce the lookup so all videos of the page are fetched concurrently (see enrich()).
        $uuid = $slot->getFieldConfig()->get('video')?->getValue();
        if (is_string($uuid) && $uuid !== '') {
            $this->client->queueEmbed($uuid);
        }

        return null;
    }

    public function enrich(CmsSlotEntity $slot, ResolverContext $resolverContext, ElementDataCollection $result): void
    {
        $struct = new BackgroundHeroStruct();
        $slot->setData($struct);

        $config = $slot->getFieldConfig();
        $string = fn (string $key): ?string => is_string($config->get($key)?->getValue()) ? $config->get($key)->getValue() : null;

        $struct->setEyebrow($string('eyebrow'));
        $struct->setHeadline($string('headline'));
        $struct->setSubline($string('subline'));
        $struct->setCtaLabel($string('ctaLabel'));
        $struct->setCtaUrl($this->safeUrl($string('ctaUrl')));
        $struct->setOverlay(in_array($config->get('overlay')?->getValue(), ['gradient', 'dark', 'none'], true) ? $config->get('overlay')->getValue() : 'gradient');
        $struct->setHeight(in_array($config->get('height')?->getValue(), ['full', 'large', 'medium'], true) ? $config->get('height')->getValue() : 'large');
        $struct->setHeadlineColor($this->hexColor($string('headlineColor')));
        $struct->setTextColor($this->hexColor($string('textColor')));
        $struct->setPriority($this->boolOption($config, 'priority', false));

        $uuid = $config->get('video')?->getValue();
        if (!is_string($uuid) || $uuid === '') {
            return;
        }
        $struct->setVideoUuid($uuid);
        $this->markLibraryRendered($config, $this->client, $uuid);

        try {
            $embed = $this->normalizeEmbed($this->client->getEmbed($uuid));
            if ($this->isPlayable($embed)) {
                $embed['jsonLd'] = $this->buildJsonLd($this->client, $uuid, $embed);
            }
            // Plugin setting off: the template marks the video with data-vo-no-toggle, so the hero plugin leaves out its pause/play button.
            $embed['noToggle'] = !$this->client->playbackToggleEnabled();
            $struct->setEmbed($embed);
        } catch (\Throwable $e) {
            $this->logger->warning('VideoOptimizer embed lookup failed; hiding background video.', [
                'uuid' => $uuid,
                'element' => $this->getType(),
                'error' => $e->getMessage(),
            ]);
            $struct->setError(true);
        }
    }

    private function hexColor(?string $value): ?string
    {
        // Accept 3-, 4-, 6- or 8-digit hex (the 4/8 forms carry an alpha channel,
        // which the mt-colorpicker can emit); anything else is dropped.
        return is_string($value) && preg_match('/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/', $value) ? $value : null;
    }
}
