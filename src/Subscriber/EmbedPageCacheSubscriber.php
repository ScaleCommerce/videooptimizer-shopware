<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Subscriber;

use ScaleCommerce\VideoOptimizer\Service\EmbedRenderState;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\Framework\Adapter\Cache\CacheInvalidator;
use Shopware\Core\Framework\Adapter\Cache\Event\AddCacheTagEvent;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Event\ResponseEvent;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Contracts\EventDispatcher\EventDispatcherInterface;

/**
 * Tags every page with the videos it shows ("scalecommerce-vo-video-<uuid>"), so admin changes to
 * a video invalidate exactly those pages (VideoOptimizerClient::forgetEmbed()); in the HTTP cache
 * via AddCacheTagEvent, on Shopware 6.6 also in the Store API route cache.
 *
 * Also cancels embed lookups that were started for the page but never read, once rendering is done.
 *
 * Keeps a page that was rendered while a video embed lookup failed or returned no playable sources
 * (the element is hidden then) from being cached for long, so the video comes back once the API
 * recovers or the video is ready. Matches the 60 s negative cache of VideoOptimizerClient::getEmbed().
 * A video detail (or list follow-up page) that is temporarily unavailable is answered with 503 and
 * `Retry-After: 60`; the page is not cached longer than 60 s either (the capped lifetime applies to a
 * reverse proxy and to a store that keeps any status, such as the 6.7 soft purge cache; the classic HTTP
 * cache does not store a 503).
 *
 * - HTTP cache / reverse proxy: caps s-maxage/max-age at 60 s. Runs after Shopware's
 *   CacheResponseSubscriber::setResponseCache (-1500) and only shortens lifetimes that are set.
 * - Store API route cache (Shopware 6.6: cached category, landing page and product detail routes
 *   keep the resolved CMS page without TTL): tags the entry and invalidates that tag once the
 *   response is sent. These events are not dispatched on 6.7 and are removed in 6.8, so they are
 *   referenced by name only.
 */
class EmbedPageCacheSubscriber implements EventSubscriberInterface
{
    public const MAX_TTL = 60;

    public const ROUTE_CACHE_TAG = 'scalecommerce-vo-degraded-embed';

    public function __construct(
        private readonly EmbedRenderState $availability,
        private readonly CacheInvalidator $cacheInvalidator,
        private readonly EventDispatcherInterface $dispatcher,
        private readonly ?VideoOptimizerClient $client = null,
    ) {
    }

    public static function getSubscribedEvents(): array
    {
        return [
            KernelEvents::RESPONSE => ['onResponse', -1600],
            KernelEvents::TERMINATE => 'onTerminate',
            'Shopware\\Core\\Content\\Category\\Event\\CategoryRouteCacheTagsEvent' => 'onRouteCacheTags',
            'Shopware\\Core\\Content\\LandingPage\\Event\\LandingPageRouteCacheTagsEvent' => 'onRouteCacheTags',
            'Shopware\\Core\\Content\\Product\\Events\\ProductDetailRouteCacheTagsEvent' => 'onRouteCacheTags',
        ];
    }

    public function onResponse(ResponseEvent $event): void
    {
        if (!$event->isMainRequest()) {
            return;
        }

        // Rendering is done: cancel embed lookups that were started but never read.
        $this->client?->reset();

        // The HTTP cache reads the collected tags when it stores the response, after this listener.
        // AddCacheTagEvent exists from a later 6.6 patch release on; before that, the HTTP cache
        // takes the tags of the Store API route cache (see onRouteCacheTags()).
        $tags = $this->availability->cacheTags();
        if ($tags !== [] && class_exists(AddCacheTagEvent::class)) {
            $this->dispatcher->dispatch(new AddCacheTagEvent(...$tags));
        }

        $response = $event->getResponse();
        // A "not found" answered from the ownership index must not outlive the next refresh for long.
        $cap = $this->availability->lifetimeCap();
        if ($cap !== null) {
            $this->capLifetime($response, $cap);
        }

        if (!$this->availability->isDegraded()) {
            return;
        }

        if ($event->getRequest()->attributes->getBoolean(VideoOptimizerClient::TEMPORARILY_UNAVAILABLE_ATTRIBUTE) && $response->getStatusCode() === Response::HTTP_OK) {
            // A temporary state is not "not found": 503 keeps the page in the search index.
            $response->setStatusCode(Response::HTTP_SERVICE_UNAVAILABLE);
            $response->headers->set('Retry-After', (string) self::MAX_TTL);
        }

        $this->capLifetime($response, self::MAX_TTL);
    }

    /**
     * @param object $event a StoreApiRouteCacheTagsEvent (Shopware 6.6), untyped on purpose
     */
    public function onRouteCacheTags(object $event): void
    {
        if (!method_exists($event, 'addTags')) {
            return;
        }

        $tags = $this->availability->cacheTags();
        if ($tags !== []) {
            $event->addTags($tags);
        }

        // Degraded pages and a "not found" answered from the ownership index (lifetime cap) must not stay in the
        // route cache, which keeps them for up to two days regardless of the response headers.
        if ($this->availability->isDegraded() || $this->availability->lifetimeCap() !== null) {
            $event->addTags([self::ROUTE_CACHE_TAG]);
            $this->availability->markRouteCacheTagged();
        }
    }

    public function onTerminate(): void
    {
        $this->client?->reset();

        if (!$this->availability->isRouteCacheTagged()) {
            return;
        }

        $this->cacheInvalidator->invalidate([self::ROUTE_CACHE_TAG], true);
        $this->availability->reset();
    }

    private function capLifetime(Response $response, int $seconds): void
    {
        $headers = $response->headers;
        foreach (['s-maxage', 'max-age'] as $directive) {
            $value = $headers->getCacheControlDirective($directive);
            if (is_numeric($value) && (int) $value > $seconds) {
                $headers->addCacheControlDirective($directive, (string) $seconds);
            }
        }
    }
}

// Former name (until 1.2.0): an alias, so instances satisfy type hints and instanceof checks on it.
class_alias(EmbedPageCacheSubscriber::class, 'ScaleCommerce\\VideoOptimizer\\Subscriber\\DegradedEmbedCacheSubscriber');
