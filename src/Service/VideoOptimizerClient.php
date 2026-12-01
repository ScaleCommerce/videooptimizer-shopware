<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Service;

use Psr\Cache\CacheItemPoolInterface;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use ScaleCommerce\VideoOptimizer\Service\Exception\InvalidApiBaseUrlException;
use ScaleCommerce\VideoOptimizer\Service\Exception\InvalidRequestException;
use ScaleCommerce\VideoOptimizer\Service\Exception\MissingApiTokenException;
use ScaleCommerce\VideoOptimizer\Service\Exception\VideoOptimizerApiException;
use Shopware\Core\Framework\Adapter\Cache\CacheInvalidator;
use Shopware\Core\System\SystemConfig\SystemConfigService;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\Mime\Part\DataPart;
use Symfony\Component\Mime\Part\Multipart\FormDataPart;
use Symfony\Contracts\Cache\CacheInterface;
use Symfony\Contracts\Cache\ItemInterface;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;
use Symfony\Contracts\Service\ResetInterface;

class VideoOptimizerClient implements ResetInterface
{
    /**
     * Request attribute: the page of this request shows a URL-driven detail or list page that cannot be answered now.
     */
    public const TEMPORARILY_UNAVAILABLE_ATTRIBUTE = '_scalecommerce_vo_temporarily_unavailable';
    private const DEFAULT_BASE_URL = 'https://api.videooptimizer.eu/api/v1';
    private const DEFAULT_EMBED_BASE_URL = 'https://player.videooptimizer.eu';
    private const PAGE_LIMIT = 100;
    private const CURSOR_PATTERN = '/^[A-Za-z0-9_=+\/.:-]{1,200}$/D';
    private const LIST_FILL_CALLS = 3;
    private const UNCACHED_LOOKUPS_PER_MINUTE = 30;
    private const SITE_BUDGET_CONFIG_KEY = 'ScaleVideoOptimizer.config.lookupBudgetSite';
    private const CLIENT_BUDGET_CONFIG_KEY = 'ScaleVideoOptimizer.config.lookupBudgetClient';
    private const INDEX_MAX_PAGES = 200;
    private const INDEX_MISSING_PAGE_TTL = 300;
    private const INDEX_TIME_BUDGET = 20.0;
    /**
     * Hard end of a build, well below the 120 s lock: each page request is capped by the time remaining and is not
     * retried after a 429 (the build fails and the previous snapshot stays), so a build never runs past it.
     */
    private const INDEX_HARD_DEADLINE = 60.0;
    /**
     * The share of the site-wide pool that a single client (IP, IPv6 per /64) can use per minute.
     */
    private const UNCACHED_LOOKUPS_PER_CLIENT = 10;
    private const OWNER_MISSING_CACHE_TTL = 300;
    /**
     * A verified owner lives as long as the list pages that seed it; webhooks and admin changes drop it earlier.
     */
    private const OWNER_FOUND_CACHE_TTL = 86400;
    private const MAX_PAGES = 100;
    private const MAX_RETRY_AFTER = 5;
    private const EMBED_CACHE_TTL = 3600;
    private const EMBED_FAILURE_CACHE_TTL = 60;
    private const STOREFRONT_LIST_CACHE_TTL = 300;
    private const ADMIN_MAX_DURATION = 30.0;
    /**
     * Total time budget for collecting all pages of a list in one admin request.
     */
    private const LIST_TIME_BUDGET = 20.0;
    private const EMBED_MAX_DURATION = 3.0;
    /**
     * The API does not redirect; a redirect is an error, not something to follow (SSRF, issue #33).
     */
    private const API_MAX_REDIRECTS = 0;
    /**
     * Thumbnails can sit behind a redirect to the CDN; every hop passes the private network guard.
     */
    private const THUMBNAIL_MAX_REDIRECTS = 3;
    private const EMBED_CONCURRENCY = 8;
    private const EMBED_API_UNAVAILABLE_KEY = 'scalecommerce_vo_embed_api_unavailable';

    /**
     * Embed lookups announced by the CMS resolvers' collect() phase, started together on the
     * first getEmbed() of the request.
     *
     * @var array<string, true>
     */
    private array $queuedEmbeds = [];

    /**
     * @var array<string, ResponseInterface>
     */
    private array $inflightEmbeds = [];

    public function __construct(
        private readonly HttpClientInterface $httpClient,
        private readonly SystemConfigService $systemConfig,
        private readonly CacheInterface $cache,
        private readonly LoggerInterface $logger = new NullLogger(),
        private readonly EmbedRenderState $availability = new EmbedRenderState(),
        private readonly ?CacheInvalidator $cacheInvalidator = null,
        private readonly PluginUserAgent $userAgent = new PluginUserAgent(),
        private readonly ?RequestStack $requestStack = null,
        private readonly ?OwnershipIndex $ownershipIndex = null,
    ) {
    }

    public function __destruct()
    {
        // kernel.reset does not run after the first request of a php-fpm worker; unread failed
        // responses would throw when destroyed.
        $this->reset();
    }

    /**
     * Announces a video whose embed will be needed while rendering the current page. All
     * announced lookups that are not cached yet start concurrently on the first getEmbed(), so a
     * page with several videos waits for the slowest lookup instead of the sum of all (issue #4).
     */
    public function queueEmbed(string $uuid): void
    {
        if (preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) === 1) {
            $this->queuedEmbeds[$uuid] = true;
        }
    }

    public function reset(): void
    {
        $this->queuedEmbeds = [];
        // Unread responses that failed would throw when destroyed; cancel them explicitly.
        foreach ($this->inflightEmbeds as $response) {
            $response->cancel();
        }
        $this->inflightEmbeds = [];
    }

    public function listLibraries(): array
    {
        return $this->requestAllPages('/libraries');
    }

    public function createLibrary(array $payload): array
    {
        return $this->requestData('POST', '/libraries', ['json' => $payload]);
    }

    public function updateLibrary(string $id, array $payload): array
    {
        $result = $this->requestData('PATCH', '/libraries/' . $this->pathId($id), ['json' => $payload]);
        // E.g. a changed encoding ladder changes the sources of every video in it.
        $this->forgetLibrary($id);

        return $result;
    }

    public function deleteLibrary(string $id): void
    {
        // The library's videos can only be listed before it is gone.
        $uuids = $this->libraryVideoUuids($id);
        $this->request('DELETE', '/libraries/' . $this->pathId($id));
        $this->forgetLibrary($id);
        array_map($this->forgetEmbed(...), $uuids);
        $this->ownershipIndex?->removeLibrary($this->tokenScope(), $id, $uuids);
    }

    /**
     * Requeues the videos of a selfhosted/media-managed library for re-encoding with the library's
     * current settings. Finished renditions are kept unless $force is set, which is needed after
     * changing `encoding_quality`.
     *
     * @return array{queued: int}
     */
    public function reprocessLibrary(string $id, bool $force = false): array
    {
        $result = $this->requestData('POST', '/libraries/' . $this->pathId($id) . '/reprocess', $force ? ['json' => ['force' => true]] : []);
        $this->forgetLibrary($id);
        array_map($this->forgetEmbed(...), $this->libraryVideoUuids($id));

        return $result;
    }

    /**
     * @param list<string> $tags
     * @param array<string, string> $metadata
     */
    public function listVideos(string $libraryId, array $tags = [], array $metadata = []): array
    {
        return $this->requestAllPages('/libraries/' . $this->pathId($libraryId) . '/videos', $this->videoFilterQuery($tags, $metadata));
    }

    /**
     * One page of a library's videos; the administration pages with the cursor instead of loading
     * every video in one request (issue #15).
     *
     * @param list<string> $tags only videos carrying all of these tags
     * @param array<string, string> $metadata only videos whose metadata has exactly these values
     *
     * @return array{items: list<array<string, mixed>>, pagination: array{next_cursor: ?string, has_more: bool}}
     */
    public function listVideosPage(string $libraryId, ?string $cursor, int $limit, array $tags = [], array $metadata = []): array
    {
        $query = ['limit' => max(1, min($limit, self::PAGE_LIMIT))] + $this->videoFilterQuery($tags, $metadata);
        if ($cursor !== null && $cursor !== '') {
            $query['cursor'] = $cursor;
        }
        $response = $this->request('GET', '/libraries/' . $this->pathId($libraryId) . '/videos', ['query' => $query]);

        $items = array_values(array_filter(is_array($response['data'] ?? null) ? $response['data'] : [], 'is_array'));
        $pagination = is_array($response['pagination'] ?? null) ? $response['pagination'] : [];
        $next = is_string($pagination['next_cursor'] ?? null) && $pagination['next_cursor'] !== '' ? $pagination['next_cursor'] : null;
        // The administration sees the current state: keep the ownership index in step (never sets "complete").
        $this->indexVideos($items);

        return [
            'items' => $items,
            'pagination' => [
                'next_cursor' => $next,
                'has_more' => ($pagination['has_more'] ?? false) === true && $next !== null,
            ],
        ];
    }

    /**
     * Lists videos across every library (newest first), optionally filtered to one library.
     * Requires the `library:view` permission on the token.
     */
    public function listAllVideos(?string $libraryId = null, array $tags = [], array $metadata = []): array
    {
        $query = (($libraryId !== null && $libraryId !== '') ? ['library_id' => $libraryId] : []) + $this->videoFilterQuery($tags, $metadata);

        return $this->requestAllPages('/videos', $query);
    }

    /**
     * Lists the codecs and resolutions the organization may enable on a library. Returned as-is
     * ({codecs, resolutions}), NOT wrapped in { data } — so use the low-level request() directly.
     */
    public function listEncodings(): array
    {
        return $this->request('GET', '/encodings');
    }

    /**
     * Creates a video from a public https URL (selfhosted libraries only). Returns immediately with
     * status "processing"; poll getVideo() until "ready"/"failed".
     *
     * @param array<string, mixed> $payload expects library_id, source_url and optional title
     */
    public function ingestVideoUrl(array $payload): array
    {
        $video = $this->requestData('POST', '/videos', ['json' => $payload]);
        $this->indexVideos([$video]);

        return $video;
    }

    public function getVideo(string $uuid): array
    {
        $video = $this->requestData('GET', '/videos/' . $this->pathId($uuid));
        // The administration polls this until a video is ready.
        $this->indexVideos([$video]);

        return $video;
    }

    public function updateVideo(string $uuid, array $payload): array
    {
        $result = $this->requestData('PATCH', '/videos/' . $this->pathId($uuid), ['json' => $payload]);
        $this->forgetEmbed($uuid);

        return $result;
    }

    public function deleteVideo(string $uuid): void
    {
        $this->request('DELETE', '/videos/' . $this->pathId($uuid));
        $this->forgetEmbed($uuid);
        $this->ownershipIndex?->remove($this->tokenScope(), $uuid);
    }

    /**
     * Starts a presigned multipart upload. Returns the upload id plus per-part PUT URLs the browser
     * uploads directly to; the token never leaves the server.
     *
     * @param array<string, mixed> $payload expects libraryId, filename, contentType, fileSize
     */
    public function initiateUpload(array $payload): array
    {
        return $this->requestData('POST', '/videos/upload/initiate', ['json' => $payload]);
    }

    /**
     * Finalizes a presigned multipart upload once every part has been PUT to its presigned URL.
     *
     * @param array<string, mixed> $payload expects libraryId, uuid, key, uploadId, parts[] and optional title
     */
    public function completeUpload(array $payload): array
    {
        $video = $this->requestData('POST', '/videos/upload/complete', ['json' => $payload]);
        // A finished upload is processing until the API says otherwise (the response may carry only the ids).
        $this->indexVideos([$video + ['uuid' => $payload['uuid'] ?? null, 'library_id' => $payload['libraryId'] ?? null, 'status' => 'processing']]);

        return $video;
    }

    /**
     * Public embed payload (theme, sources, poster). No token required. Capped so a slow upstream
     * falls back fast during storefront rendering instead of blocking the response, and never
     * retries on 429 (no sleep() while rendering the storefront). Cached per UUID for 1 hour; a
     * failed lookup is negatively cached for 60s (see below) so an unreachable upstream cannot
     * hammer itself or block storefront rendering on every request.
     */
    public function getEmbed(string $uuid): array
    {
        // The UUID comes from CMS slot config; validate it before it can reach the cache or a URL.
        $this->pathId($uuid);
        $this->availability->markRendered($uuid);
        $this->startQueuedEmbeds();

        // While the API is flagged unavailable, fail fast for videos that are not cached - without
        // asking the API, caching a per-video failure or re-marking the flag (which would keep an
        // outage alive as long as there is traffic). Cached videos are still served.
        if ($this->embedApiUnavailable() && !$this->embedCached($uuid)) {
            $this->discardInflight($uuid);
            $this->availability->markDegraded();

            throw new VideoOptimizerApiException(503, 'VideoOptimizer API temporarily unavailable (cached failure).');
        }

        // Set only when the callback below actually ran (i.e. this call missed the cache), so we
        // can tell "fresh failure" (propagate the real upstream exception) apart from "served from
        // the negative cache" (synthesize a 503 below) even though both paths return the same
        // sentinel shape from cache->get().
        $freshFailure = null;

        $result = $this->cache->get(
            $this->embedCacheKey($uuid),
            function (ItemInterface $item) use ($uuid, &$freshFailure): array {
                $this->tagEmbedItem($item, $uuid);
                try {
                    $inflight = $this->inflightEmbeds[$uuid] ?? null;
                    unset($this->inflightEmbeds[$uuid]);
                    $data = $inflight !== null
                        ? $this->decodeData($inflight, 'GET', $this->embedUrl($uuid))
                        : $this->requestData('GET', '/embed/' . $this->pathId($uuid), ['max_duration' => self::EMBED_MAX_DURATION], false, false);
                } catch (\Throwable $e) {
                    if ($this->indicatesApiUnavailable($e)) {
                        $this->markEmbedApiUnavailable();
                    }
                    // Store the sentinel instead of throwing here - Symfony's CacheInterface::get()
                    // never persists a value when the callback throws, which is exactly what we
                    // don't want for a failure we intend to cache.
                    $freshFailure = $e;
                    $item->expiresAfter(self::EMBED_FAILURE_CACHE_TTL);

                    return ['__scvo_failed' => true, 'message' => $e->getMessage()];
                }

                // No playable sources yet (processing) or at all (failed): cache briefly, so a video
                // that becomes ready shows up within a minute instead of after the full TTL.
                $sources = is_array($data['sources'] ?? null) ? $data['sources'] : [];
                $playable = EmbedSources::hls($sources) !== null || EmbedSources::mp4($sources) !== null;
                $item->expiresAfter($playable ? self::EMBED_CACHE_TTL : self::EMBED_FAILURE_CACHE_TTL);

                return $data;
            }
        );

        // Served from the cache although a lookup was started (another process cached it meanwhile):
        // an unread failed response would throw when destroyed.
        $this->discardInflight($uuid);

        if ($freshFailure !== null) {
            $failure = $freshFailure;
            // The callback holds this variable by reference and the failure's trace holds the callback
            // (zend.exception_ignore_args=Off): clear it so the two cannot keep each other, and the
            // client, alive until the end of the script (issue #25).
            $freshFailure = null;
            $this->availability->markDegraded();

            throw $failure;
        }

        if (($result['__scvo_failed'] ?? false) === true) {
            $this->availability->markDegraded();

            throw new VideoOptimizerApiException(503, 'VideoOptimizer embed temporarily unavailable (cached failure).');
        }

        $sources = is_array($result['sources'] ?? null) ? $result['sources'] : [];
        if (EmbedSources::hls($sources) === null && EmbedSources::mp4($sources) === null) {
            $this->availability->markDegraded();
        }

        return $result;
    }

    /**
     * Plugin setting `jsonLd` (schema.org VideoObject on the storefront), on unless switched off.
     */
    public function jsonLdEnabled(): bool
    {
        return $this->switchOn('ScaleVideoOptimizer.config.jsonLd');
    }

    /**
     * Plugin setting `playbackToggle` (pause/play button on background/hero videos and on players
     * that autoplay without controls), on unless switched off.
     */
    public function playbackToggleEnabled(): bool
    {
        return $this->switchOn('ScaleVideoOptimizer.config.playbackToggle');
    }

    /**
     * True once per video and request, see EmbedRenderState::claimJsonLd().
     */
    public function claimVideoJsonLd(string $uuid): bool
    {
        return $this->availability->claimJsonLd($uuid);
    }

    /**
     * Invalidates the cached getEmbed() result for a video, so a title/poster/thumbnail change or
     * deletion made through the admin is reflected on the storefront without waiting out the TTL.
     * A no-op if nothing is cached for this UUID (e.g. it was never rendered, or already expired).
     */
    public function forgetEmbed(string $uuid): void
    {
        $this->cache->delete($this->embedCacheKey($uuid));
        $this->cache->delete($this->ownerCacheKey($uuid));
        // Called after a successful admin call, so the API is reachable again.
        $this->cache->delete(self::EMBED_API_UNAVAILABLE_KEY);
        // Pages showing this video were tagged while rendering (EmbedPageCacheSubscriber).
        $this->cacheInvalidator?->invalidate([EmbedRenderState::cacheTag($uuid)]);
    }

    /**
     * A video that was shown from a URL turned out to be gone (the embed answered 404 although the owner check
     * said "yours"): forgets the verdict, drops it from the ownership index and invalidates its pages, but keeps
     * the short embed failure marker, so repeated requests to its URL cause no further embed calls.
     */
    public function forgetVideo(string $uuid): void
    {
        $this->cache->delete($this->ownerCacheKey($uuid));
        $this->ownershipIndex?->remove($this->tokenScope(), $uuid);
        $this->cacheInvalidator?->invalidate([EmbedRenderState::cacheTag($uuid)]);
    }

    /**
     * Invalidates the pages that show videos of a library, by the library tag set while rendering
     * (markLibraryRendered()). Independent of the video listing, which can be truncated or fail.
     */
    public function forgetLibrary(string $id): void
    {
        $this->cacheInvalidator?->invalidate([EmbedRenderState::libraryCacheTag($this->pathId($id))]);
    }

    /**
     * Announces the library configured on a rendered element, so the page is tagged with it. With the
     * video's UUID, the cached embed of that video is tagged with the library as well.
     */
    public function markLibraryRendered(string $libraryId, ?string $uuid = null): void
    {
        if (preg_match('/^[A-Za-z0-9_-]+$/D', $libraryId) !== 1) {
            return;
        }
        $validUuid = $uuid !== null && preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) === 1 ? $uuid : null;
        $this->availability->markLibraryRendered($libraryId, $validUuid);
    }

    /**
     * One page of a library's ready videos for the storefront list element: cached for five minutes
     * (tagged with the library and the listed videos, see forgetLibrary()), capped like getEmbed() and
     * never retried while rendering. A page shows only ready videos: while it has fewer than `$limit`
     * and the API has more, further API pages are read (at most three calls, each asking for the
     * missing count only), so it is never empty while older ready videos exist and never longer than
     * `$limit`; the next cursor is exact. A failure is
     * cached briefly and reported as `failed`, never thrown. Only a first page (no cursor) may flag
     * the API as unavailable: a lookup driven by a query string never sets the site-wide fail-fast.
     *
     * @param list<string> $tags only videos carrying all of these tags
     *
     * @return array{items: list<array<string, mixed>>, nextCursor: ?string, failed: bool, badCursor?: bool}
     */
    public function storefrontVideoPage(string $libraryId, ?string $cursor, int $limit, array $tags = []): array
    {
        $limit = max(1, min($limit, self::PAGE_LIMIT));
        $cursor = $cursor !== null && preg_match(self::CURSOR_PATTERN, $cursor) === 1 ? $cursor : null;
        $tags = array_values(array_filter($tags, static fn (string $tag): bool => $tag !== ''));
        $key = 'scalecommerce_vo_list_' . hash('sha256', implode('|', [$libraryId, (string) $cursor, $limit, implode(',', $tags)]));
        $path = '/libraries/' . $this->pathId($libraryId) . '/videos';
        $failed = ['items' => [], 'nextCursor' => null, 'failed' => true];

        if ($this->embedApiUnavailable() && !($this->cache instanceof CacheItemPoolInterface && $this->cache->hasItem($key))) {
            $this->availability->markDegraded();

            return $failed;
        }

        // A page for a cursor from the URL costs the same budget as an unknown video (crafted cursors).
        $listCached = $this->cache instanceof CacheItemPoolInterface && $this->cache->hasItem($key);
        if ($cursor !== null && !$listCached && !$this->allowUncachedLookup()) {
            $this->availability->markDegraded();

            return $failed;
        }

        $result = $this->cache->get($key, function (ItemInterface $item) use ($path, $libraryId, $cursor, $limit, $tags, $failed): array {
            $items = [];
            $next = $cursor;
            try {
                for ($call = 0; $call < self::LIST_FILL_CALLS; ++$call) {
                    // Follow-up calls only ask for what is still missing, so a page never exceeds its size.
                    $query = ['limit' => max(1, $limit - \count($items))] + $this->videoFilterQuery($tags, []);
                    if ($next !== null) {
                        $query['cursor'] = $next;
                    }
                    $response = $this->request('GET', $path, ['query' => $query, 'max_duration' => self::EMBED_MAX_DURATION], true, false);
                    array_push($items, ...array_values(array_filter(
                        $this->listOf(is_array($response['data'] ?? null) ? $response['data'] : []),
                        static fn (array $video): bool => ($video['status'] ?? null) === 'ready' && \is_string($video['uuid'] ?? null),
                    )));
                    $pagination = is_array($response['pagination'] ?? null) ? $response['pagination'] : [];
                    $candidate = $pagination['next_cursor'] ?? null;
                    $next = ($pagination['has_more'] ?? false) === true && \is_string($candidate) && preg_match(self::CURSOR_PATTERN, $candidate) === 1 ? $candidate : null;
                    if ($next === null || \count($items) >= $limit) {
                        break;
                    }
                }
            } catch (\Throwable $e) {
                if ($cursor !== null && $e instanceof VideoOptimizerApiException && $e->getStatusCode() === 400) {
                    // A cursor that passed the pattern but the API rejects is invalid for good, not a temporary state.
                    $item->expiresAfter(self::STOREFRONT_LIST_CACHE_TTL);

                    return ['items' => [], 'nextCursor' => null, 'failed' => false, 'badCursor' => true];
                }
                if ($cursor === null && $this->indicatesApiUnavailable($e)) {
                    $this->markEmbedApiUnavailable();
                }
                $this->logger->warning('VideoOptimizer video list lookup failed.', ['library' => $libraryId, 'error' => $e->getMessage()]);
                $item->expiresAfter(self::EMBED_FAILURE_CACHE_TTL);

                return $failed;
            }
            $item->expiresAfter(self::STOREFRONT_LIST_CACHE_TTL);
            // The listed videos are the token's own: the detail page of a card needs no lookup of its own.
            foreach ($items as $video) {
                $this->seedOwner((string) $video['uuid'], $libraryId);
            }
            try {
                // A change of one of the videos (title, poster) drops the list as well as the pages.
                $item->tag([
                    EmbedRenderState::libraryCacheTag($libraryId),
                    ...array_map(static fn (array $video): string => EmbedRenderState::cacheTag((string) $video['uuid']), $items),
                ]);
            } catch (\LogicException) {
            }

            return ['items' => $items, 'nextCursor' => $next, 'failed' => false];
        });

        if (isset($result['badCursor'])) {
            // Like a cursor that fails the pattern: the first page.
            return $this->storefrontVideoPage($libraryId, null, $limit, $tags);
        }

        if ($result['failed']) {
            $this->availability->markDegraded();
        }

        return $result;
    }

    /**
     * The embed payload of a video if it is already cached - never asks the API. Lets list cards use
     * the responsive posters of videos that were rendered before without one lookup per card.
     *
     * @return array<string, mixed>|null
     */
    public function peekEmbed(string $uuid): ?array
    {
        if (preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) !== 1 || !$this->cache instanceof CacheItemPoolInterface) {
            return null;
        }
        $item = $this->cache->getItem($this->embedCacheKey($uuid));
        $value = $item->isHit() ? $item->get() : null;

        return is_array($value) && ($value['__scvo_failed'] ?? false) !== true ? $value : null;
    }

    /**
     * The page shows a URL-driven video detail or list page that cannot be answered right now: it is
     * answered with 503 and Retry-After instead of a 200 (and never gets noindex).
     */
    public function markTemporarilyUnavailable(): void
    {
        $this->availability->markDegraded();
        // On the request of the page, not in the shared state: ESI fragments (the header) are rendered
        // while the state is still set and must keep their 200.
        $this->requestStack?->getCurrentRequest()?->attributes->set(self::TEMPORARILY_UNAVAILABLE_ATTRIBUTE, true);
    }

    /**
     * Tags the page with a video that is shown without an embed lookup (list cards), so a change of
     * that video invalidates the page.
     */
    public function markVideoRendered(string $uuid): void
    {
        if (preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) === 1) {
            $this->availability->markRendered($uuid);
        }
    }

    /**
     * Checks a video UUID that came from a URL against the organization of the token (authenticated
     * `GET /videos/{uuid}`; the public embed proves nothing): `ok` with the video's library, `missing`
     * for a foreign or unknown video (404 only), `unavailable` when the API cannot answer or refuses
     * (400, 403, 5xx, rate limit). Cached: a found video
     * for the embed TTL, a missing one for five minutes, an outage for one minute. Uncached lookups
     * of unknown videos are limited to 30 per minute for the whole site and 10 per client (beyond that: `unavailable`,
     * temporary, without asking the API and without caching anything), and a lookup like this never sets the site-wide fail-fast flag.
     *
     * @return array{status: 'ok'|'missing'|'unavailable', library: ?string}
     */
    public function storefrontVideoOwner(string $uuid): array
    {
        $key = $this->ownerCacheKey($uuid);
        $path = '/videos/' . $this->pathId($uuid);
        $missing = ['status' => 'missing', 'library' => null];
        $unavailable = ['status' => 'unavailable', 'library' => null];
        $cached = $this->cache instanceof CacheItemPoolInterface && $this->cache->hasItem($key);

        // The ownership index answers without an API call: a ready video is found, and with a complete index an
        // unknown uuid is not found. A video that is not ready yet takes the per-uuid path below (cached,
        // budgeted), so it becomes playable within a minute of being ready even without a webhook, and its
        // library is known for the caller's library check.
        $known = $this->ownershipIndex?->lookup($this->tokenScope(), $uuid);
        if ($known !== null && $known['found'] && $known['ready']) {
            return ['status' => 'ok', 'library' => $known['library']];
        }
        if ($known !== null && !$known['found'] && $known['complete']) {
            // A cached positive answer (seeded by a list page) is newer than a snapshot that does not know the video yet.
            $cachedOwner = $cached && $this->cache instanceof CacheItemPoolInterface ? $this->cache->getItem($key)->get() : null;
            if (!\is_array($cachedOwner) || ($cachedOwner['status'] ?? null) !== 'ok') {
                // A refresh or webhook can make the video appear: the page must not outlive that for long.
                $this->availability->capCacheLifetime(self::INDEX_MISSING_PAGE_TTL);

                return $missing;
            }
        }

        if (!$cached) {
            if ($this->embedApiUnavailable()) {
                $this->availability->markDegraded();

                return $unavailable;
            }
            // Over the budget is a temporary state, not an answer about the video: nothing is cached
            // and the page is short-lived.
            if (!$this->allowUncachedLookup()) {
                $this->availability->markDegraded();

                return $unavailable;
            }
        }

        $result = $this->cache->get($key, function (ItemInterface $item) use ($path, $missing, $unavailable): array {
            try {
                $video = $this->requestData('GET', $path, ['max_duration' => self::EMBED_MAX_DURATION], true, false);
            } catch (VideoOptimizerApiException $e) {
                // Only a 404 is an answer about the video. 400/403 are plan limits, a trial lock, a locked
                // organization or a token without the scope: temporary for the visitor, nothing to cache.
                if ($e->getStatusCode() === 404) {
                    $item->expiresAfter(self::OWNER_MISSING_CACHE_TTL);

                    return $missing;
                }
                $item->expiresAfter(self::EMBED_FAILURE_CACHE_TTL);

                return $unavailable;
            } catch (\Throwable) {
                $item->expiresAfter(self::EMBED_FAILURE_CACHE_TTL);

                return $unavailable;
            }
            $item->expiresAfter(self::OWNER_FOUND_CACHE_TTL);
            $id = $video['library_id'] ?? null;

            return ['status' => 'ok', 'library' => \is_string($id) && $id !== '' ? $id : null];
        });

        if ($result['status'] === 'unavailable') {
            $this->availability->markDegraded();
        }

        return $result;
    }

    /**
     * Public URL of scene thumbnail $index (0..9); the endpoint needs no token and redirects to the CDN.
     */
    public function thumbnailUrl(string $uuid, int $index): string
    {
        return $this->baseUrl() . '/videos/' . $this->pathId($uuid) . '/thumbnails/' . max(0, min(9, $index));
    }

    public function listThumbnails(string $uuid): array
    {
        return $this->requestData('GET', '/videos/' . $this->pathId($uuid) . '/thumbnails');
    }

    /**
     * Fetches a single thumbnail frame's raw image bytes. Per the current OpenAPI spec the frame
     * URLs are public (no token required), but the admin SPA still proxies through here because
     * it should not fetch cross-origin images with unknown CORS.
     *
     * @return array{content: string, contentType: string}
     */
    public function getThumbnailImage(string $uuid, int $index): array
    {
        $url = $this->baseUrl() . '/videos/' . $this->pathId($uuid) . '/thumbnails/' . $index;

        try {
            $response = $this->httpClient->request('GET', $url, [
                'headers' => $this->buildHeaders(true, 'image/*'),
                'max_duration' => self::ADMIN_MAX_DURATION,
                'max_redirects' => self::THUMBNAIL_MAX_REDIRECTS,
            ]);
            $status = $response->getStatusCode();
            if ($status < 200 || $status >= 300) {
                throw $this->statusError($status, $response->getContent(false));
            }

            return [
                'content' => $response->getContent(),
                'contentType' => $response->getHeaders()['content-type'][0] ?? 'image/jpeg',
            ];
        } catch (TransportExceptionInterface $e) {
            throw $this->unreachable('GET', $url, $e);
        }
    }

    /**
     * Savings compared to serving the original files: file-size reduction, CDN traffic and the
     * estimated bandwidth saved. For the whole organization, or one library or video; `from`/`to`
     * (UTC days, YYYY-MM-DD, at most 366 days) add a `range` next to `all_time`.
     *
     * @return array{traffic_available?: bool, compression?: array<string, mixed>, range?: ?array<string, mixed>, all_time?: ?array<string, mixed>}
     */
    public function getSavings(?string $from = null, ?string $to = null, ?string $libraryId = null, ?string $videoUuid = null): array
    {
        $query = [];
        foreach (['from' => $from, 'to' => $to] as $name => $day) {
            if ($day === null || $day === '') {
                continue;
            }
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/D', $day) !== 1 || \DateTimeImmutable::createFromFormat('!Y-m-d', $day) === false || \DateTimeImmutable::createFromFormat('!Y-m-d', $day)->format('Y-m-d') !== $day) {
                throw new InvalidRequestException(sprintf('"%s" must be a date in the form YYYY-MM-DD.', $name));
            }
            $query[$name] = $day;
        }
        if (isset($query['from']) !== isset($query['to'])) {
            throw new InvalidRequestException('"from" and "to" must be sent together.');
        }
        if ($libraryId !== null && $libraryId !== '') {
            $query['library_id'] = $this->pathId($libraryId);
        }
        if ($videoUuid !== null && $videoUuid !== '') {
            $query['video_uuid'] = $this->pathId($videoUuid);
        }

        return $this->requestData('GET', '/savings', $query === [] ? [] : ['query' => $query]);
    }

    /**
     * The organization's tags with the number of videos carrying each, alphabetically.
     *
     * @return list<array{name: string, video_count: int}>
     */
    public function listTags(): array
    {
        return $this->listOf($this->requestData('GET', '/tags'));
    }

    /**
     * The organization's subtitle languages (BCP 47 code, label, video count), in player order.
     *
     * @return list<array<string, mixed>>
     */
    public function listSubtitleLanguages(): array
    {
        return $this->listOf($this->requestData('GET', '/subtitle-languages'));
    }

    /**
     * @return array<string, mixed>
     */
    public function createSubtitleLanguage(string $code, ?string $label = null): array
    {
        $payload = ['code' => $this->languageCode($code)];
        if ($label !== null && trim($label) !== '') {
            $payload['label'] = trim($label);
        }

        return $this->requestData('POST', '/subtitle-languages', ['json' => $payload], retryOnRateLimit: false);
    }

    /**
     * Refused upstream with 409 `subtitle_language_in_use` while videos still carry the language.
     */
    public function deleteSubtitleLanguage(string $code): void
    {
        $this->request('DELETE', '/subtitle-languages/' . rawurlencode($this->languageCode($code)), retryOnRateLimit: false);
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listSubtitles(string $uuid): array
    {
        return $this->listOf($this->requestData('GET', '/videos/' . $this->pathId($uuid) . '/subtitles'));
    }

    /**
     * Uploads or replaces the subtitle of one language (SRT or WebVTT, max. 2 MB).
     *
     * @return array<string, mixed> {subtitle, skipped_cues}
     */
    public function uploadSubtitle(string $uuid, string $filename, string $content, string $language, ?string $kind = null, ?bool $isDefault = null): array
    {
        $fields = ['language' => $this->languageCode($language)];
        // Only what is set: the API keeps the existing kind and default flag of a replaced subtitle.
        if ($isDefault !== null) {
            $fields['is_default'] = $isDefault ? 'true' : 'false';
        }
        if ($kind !== null) {
            $fields['kind'] = $kind;
        }
        $fields['file'] = new DataPart($content, $filename, 'text/plain');
        $form = new FormDataPart($fields);

        $result = $this->requestData('POST', '/videos/' . $this->pathId($uuid) . '/subtitles', [
            'headers' => $form->getPreparedHeaders()->toArray(),
            'body' => $form->bodyToIterable(),
        ], retryOnRateLimit: false);
        $this->forgetEmbed($uuid);

        return $result;
    }

    /**
     * The stored WebVTT file of one language.
     */
    public function downloadSubtitle(string $uuid, string $language): string
    {
        $url = $this->baseUrl() . '/videos/' . $this->pathId($uuid) . '/subtitles/' . rawurlencode($this->languageCode($language));

        try {
            $response = $this->httpClient->request('GET', $url, [
                'headers' => $this->buildHeaders(true, 'text/vtt'),
                'max_duration' => self::ADMIN_MAX_DURATION,
                'max_redirects' => self::API_MAX_REDIRECTS,
            ]);
            $status = $response->getStatusCode();
            if ($status < 200 || $status >= 300) {
                throw $this->statusError($status, $response->getContent(false));
            }

            return $response->getContent();
        } catch (TransportExceptionInterface $e) {
            throw $this->unreachable('GET', $url, $e);
        }
    }

    public function deleteSubtitle(string $uuid, string $language): void
    {
        $this->request('DELETE', '/videos/' . $this->pathId($uuid) . '/subtitles/' . rawurlencode($this->languageCode($language)));
        $this->forgetEmbed($uuid);
    }

    public function selectThumbnail(string $uuid, int $index): array
    {
        $result = $this->requestData('POST', '/videos/' . $this->pathId($uuid) . '/thumbnail', ['json' => ['thumbnailIndex' => $index]]);
        $this->forgetEmbed($uuid);

        return $result;
    }

    /**
     * @param array<string, mixed> $payload expects contentType (image/jpeg|png|webp) and fileSize
     *
     * @return array<string, mixed> {key, uploadUrl}
     */
    public function initiatePosterUpload(string $uuid, array $payload): array
    {
        return $this->requestData('POST', '/videos/' . $this->pathId($uuid) . '/poster/initiate', ['json' => $payload]);
    }

    public function completePosterUpload(string $uuid, string $key): array
    {
        $result = $this->requestData('POST', '/videos/' . $this->pathId($uuid) . '/poster/complete', ['json' => ['key' => $key]]);
        $this->forgetEmbed($uuid);

        return $result;
    }

    /**
     * @param array<string, mixed> $payload expects source (custom|thumbnail) and optional thumbnailIndex
     */
    public function selectPoster(string $uuid, array $payload): array
    {
        $result = $this->requestData('POST', '/videos/' . $this->pathId($uuid) . '/poster/select', ['json' => $payload]);
        $this->forgetEmbed($uuid);

        return $result;
    }

    public function deletePoster(string $uuid): void
    {
        $this->request('DELETE', '/videos/' . $this->pathId($uuid) . '/poster');
        $this->forgetEmbed($uuid);
    }

    /**
     * Public host that serves the hosted embed player, used to build storefront iframe/link URLs.
     */
    public function embedBaseUrl(): string
    {
        if (($e2e = E2eApi::baseUrl()) !== null) {
            return $e2e;
        }
        $base = $this->systemConfig->getString('ScaleVideoOptimizer.config.embedBaseUrl');
        $url = rtrim($base !== '' ? $base : self::DEFAULT_EMBED_BASE_URL, '/');
        $this->assertHttpsUrl($url, 'The VideoOptimizer embed base URL must be an absolute https URL.');

        return $url;
    }

    /**
     * Applies a webhook event to the ownership index: `video.deleted` removes the video, the other events
     * set its ready state (`video.ready`, or the `status` of the payload; `video.failed` is not ready).
     *
     * @param array<string, mixed> $data the video object of the event
     */
    public function updateOwnershipIndex(string $event, array $data): void
    {
        $uuid = $data['uuid'] ?? null;
        if ($this->ownershipIndex === null || !\is_string($uuid) || preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) !== 1) {
            return;
        }
        if ($event === 'video.deleted') {
            $this->ownershipIndex->remove($this->tokenScope(), $uuid);

            return;
        }
        $status = $event === 'video.ready' ? 'ready' : ($event === 'video.failed' ? 'failed' : ($data['status'] ?? null));
        if (\is_string($status)) {
            $this->indexVideos([['uuid' => $uuid, 'library_id' => $data['library_id'] ?? null, 'status' => $status]]);
        }
    }

    /**
     * Builds the ownership index: all videos of the token's organization (`GET /videos`, 100 per page).
     * Bounded by a time budget and a page cap; a truncated snapshot is stored as incomplete (it can confirm
     * a video but never rule one out). Only one build runs at a time; a failure keeps the previous snapshot.
     *
     * @throws VideoOptimizerApiException when the list cannot be read
     * @throws MissingApiTokenException when no token is configured
     *
     * @return array{count: int, complete: bool, seconds: float}|null null when another build is running or the index is not wired
     */
    public function buildOwnershipIndex(int $maxPages = self::INDEX_MAX_PAGES, float $timeBudget = self::INDEX_TIME_BUDGET): ?array
    {
        if ($this->ownershipIndex === null) {
            return null;
        }
        $scope = $this->tokenScope();
        $lock = $this->ownershipIndex->acquireLock($scope);
        if ($lock === null) {
            return null;
        }
        // Changes made while the build runs are recorded as deltas stamped later than this and win over the snapshot.
        // A few seconds of grace: a host with a slightly slower clock must not have its deltas ignored.
        $startedAt = time() - 5;
        $started = microtime(true);
        try {
            $videos = [];
            $cursor = null;
            $complete = false;
            for ($page = 0; $page < $maxPages; ++$page) {
                if ($page > 0 && microtime(true) - $started > $timeBudget) {
                    break;
                }
                $remaining = self::INDEX_HARD_DEADLINE - (microtime(true) - $started);
                if ($remaining < 1.0) {
                    break;
                }
                $response = $this->request('GET', '/videos', ['query' => ['limit' => self::PAGE_LIMIT] + ($cursor !== null ? ['cursor' => $cursor] : []), 'max_duration' => min(self::ADMIN_MAX_DURATION, $remaining)], true, false);
                $pagination = $response['pagination'] ?? null;
                // A malformed 2xx body must not become an (empty, "complete") snapshot: keep the previous one.
                if (!\is_array($response['data'] ?? null) || !array_is_list($response['data']) || !\is_array($pagination) || !\is_bool($pagination['has_more'] ?? null)) {
                    throw new VideoOptimizerApiException(502, 'The VideoOptimizer video list has an unexpected format.');
                }
                foreach ($response['data'] as $video) {
                    if (\is_array($video) && \is_string($video['uuid'] ?? null) && \is_string($video['library_id'] ?? null) && \is_string($video['status'] ?? null)
                        && preg_match('/^[A-Za-z0-9_-]+$/D', $video['uuid']) === 1) {
                        $videos[] = [$video['uuid'], $video['library_id'], $video['status'] === 'ready'];
                    }
                }
                if ($pagination['has_more'] === false) {
                    $complete = true;
                    break;
                }
                $next = \is_string($pagination['next_cursor'] ?? null) && $pagination['next_cursor'] !== '' ? $pagination['next_cursor'] : null;
                if ($next === null || $next === $cursor) {
                    // More pages announced but no usable cursor: what we have is a partial list.
                    break;
                }
                $cursor = $next;
            }
            $count = $this->ownershipIndex->replace($scope, $videos, $complete, $startedAt);
            if ($count === null) {
                $this->logger->warning('VideoOptimizer ownership index could not be stored in the cache (item too large for the cache backend?).', ['videos' => \count($videos)]);
                throw new VideoOptimizerApiException(500, 'The ownership index could not be stored in the cache.');
            }
            if (!$complete && $this->ownershipIndex->claimWarning($scope, 'truncated')) {
                $this->logger->warning('VideoOptimizer ownership index is incomplete: the video list did not fit into the time and page budget. Unknown video uuids are verified one by one.', ['videos' => $count]);
            }

            return ['count' => $count, 'complete' => $complete, 'seconds' => round(microtime(true) - $started, 2)];
        } finally {
            $this->ownershipIndex->releaseLock($lock);
        }
    }

    /**
     * True once per day: a recurring problem of the scheduled refresh is logged once, not every five minutes.
     */
    public function claimIndexWarning(string $kind): bool
    {
        return $this->ownershipIndex?->claimWarning($this->tokenScope(), $kind) ?? false;
    }

    /**
     * @return array{built_at: int, complete: bool, count: int, fresh: bool}|null null without a snapshot
     */
    public function ownershipIndexStatus(): ?array
    {
        return $this->ownershipIndex?->status($this->tokenScope());
    }

    /**
     * True when the ownership index is wired and missing or older than the refresh interval.
     */
    public function isOwnershipIndexDue(): bool
    {
        return $this->ownershipIndex !== null && $this->ownershipIndex->isDue($this->tokenScope());
    }

    /**
     * A bool setting that defaults to on. The admin stores a real boolean, but `system:config:set <key> false` without
     * `--json` stores the string "false": parse the value ("false", "0", "off", "no", 0 switch it off); unset or
     * unparseable keeps the default.
     */
    private function switchOn(string $key): bool
    {
        $value = $this->systemConfig->get($key);
        if ($value === null || $value === '') {
            return true;
        }

        return filter_var($value, \FILTER_VALIDATE_BOOLEAN, \FILTER_NULL_ON_FAILURE) !== false;
    }

    /**
     * Records that a video belongs to the token's organization and library (from a list result).
     */
    private function seedOwner(string $uuid, string $libraryId): void
    {
        if (!$this->cache instanceof CacheItemPoolInterface || preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) !== 1) {
            return;
        }
        $item = $this->cache->getItem($this->ownerCacheKey($uuid));
        $item->set(['status' => 'ok', 'library' => $libraryId]);
        $item->expiresAfter(self::OWNER_FOUND_CACHE_TTL);
        $this->cache->save($item);
    }

    /**
     * Cache key of the ownership answer: scoped by the token (another token, another organization)
     * and dropped by forgetEmbed() when the video changes.
     */
    private function ownerCacheKey(string $uuid): string
    {
        return 'scalecommerce_vo_video_owner_' . $this->tokenScope() . '_' . rawurlencode($uuid);
    }

    private function tokenScope(): string
    {
        try {
            return substr(hash('sha256', $this->token()), 0, 16);
        } catch (\Throwable) {
            return 'notoken';
        }
    }

    /**
     * A lookup budget from the settings (1 to 1000), the built-in default when unset or invalid.
     */
    private function budget(string $key, int $default): int
    {
        $value = $this->systemConfig->getInt($key);

        return $value >= 1 ? min($value, 1000) : $default;
    }

    /**
     * Keeps the ownership index in step with full video objects seen in a response (create, poll, list). Only
     * objects with a uuid, a library and a string status count: other endpoints (poster, thumbnails, ...)
     * answer with other shapes and never touch the index.
     *
     * @param list<mixed> $videos
     */
    private function indexVideos(array $videos): void
    {
        if ($this->ownershipIndex === null) {
            return;
        }
        $entries = [];
        foreach ($videos as $video) {
            if (!\is_array($video)) {
                continue;
            }
            $uuid = $video['uuid'] ?? null;
            $library = $video['library_id'] ?? null;
            if (!\is_string($uuid) || !\is_string($library) || !\is_string($video['status'] ?? null) || $library === ''
                || preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) !== 1) {
                continue;
            }
            $entries[] = [$uuid, $library, $video['status'] === 'ready'];
        }
        if ($entries !== []) {
            $this->ownershipIndex->putMany($this->tokenScope(), $entries);
        }
    }

    /**
     * True for the first 30 uncached lookups per minute and site, of which a single client (IP, IPv6
     * per /64) may use 10: one sender cannot empty the pool for everyone. A client over its share is
     * refused without taking a slot of the pool. Counted in the cache.
     */
    private function allowUncachedLookup(): bool
    {
        if (!$this->cache instanceof CacheItemPoolInterface) {
            return true;
        }
        $minute = intdiv(time(), 60);
        $clientKey = $this->clientKey();
        $client = null;
        $clientCount = 0;
        if ($clientKey !== null) {
            $client = $this->cache->getItem('scalecommerce_vo_lookup_client_' . $clientKey . '_' . $minute);
            $clientCount = $client->isHit() ? (int) $client->get() : 0;
            if ($clientCount >= $this->budget(self::CLIENT_BUDGET_CONFIG_KEY, self::UNCACHED_LOOKUPS_PER_CLIENT)) {
                return false;
            }
        }
        $item = $this->cache->getItem('scalecommerce_vo_lookup_budget_' . $minute);
        $count = $item->isHit() ? (int) $item->get() : 0;
        if ($count >= $this->budget(self::SITE_BUDGET_CONFIG_KEY, self::UNCACHED_LOOKUPS_PER_MINUTE)) {
            return false;
        }
        $item->set($count + 1);
        $item->expiresAfter(120);
        $this->cache->save($item);
        if ($client !== null) {
            $client->set($clientCount + 1);
            $client->expiresAfter(120);
            $this->cache->save($client);
        }

        return true;
    }

    /**
     * Hash of the visitor's IP (trusted-proxy aware; IPv6 reduced to its /64 network), null without a request.
     */
    private function clientKey(): ?string
    {
        $request = $this->requestStack?->getMainRequest();
        if ($request === null) {
            return null;
        }
        $ip = $request->getClientIp() ?? '';
        if (str_contains($ip, ':')) {
            $packed = @inet_pton($ip);
            if ($packed !== false && \strlen($packed) === 16) {
                // ::ffff:a.b.c.d is the IPv4 client a.b.c.d (dual-stack sockets), not a /64 of its own.
                $ip = str_starts_with($packed, str_repeat("\0", 10) . "\xff\xff")
                    ? (string) inet_ntop(substr($packed, 12))
                    : bin2hex(substr($packed, 0, 8));
            }
        }

        return substr(hash('sha256', $ip), 0, 16);
    }

    /**
     * Query parameters of the video list filters: `tags` (comma separated, all must match) and
     * `metadata[key]=value` (exact, case-sensitive).
     *
     * @param list<string> $tags
     * @param array<string, string> $metadata
     *
     * @return array<string, string>
     */
    private function videoFilterQuery(array $tags, array $metadata): array
    {
        $query = [];
        if ($tags !== []) {
            $query['tags'] = implode(',', $tags);
        }
        foreach ($metadata as $key => $value) {
            $query['metadata[' . $key . ']'] = $value;
        }

        return $query;
    }

    /**
     * Language codes are BCP 47 tags (`de`, `en-US`, `de-x-simple`; the API normalizes case and
     * `_`); only those characters can reach a URL path.
     */
    private function languageCode(string $code): string
    {
        $code = trim($code);
        if (preg_match('/^[A-Za-z0-9][A-Za-z0-9_-]{0,34}$/D', $code) !== 1) {
            throw new InvalidRequestException('Invalid subtitle language code.');
        }

        return $code;
    }

    /**
     * @param array<array-key, mixed> $data
     *
     * @return list<array<string, mixed>>
     */
    private function listOf(array $data): array
    {
        return array_values(array_filter($data, 'is_array'));
    }

    /**
     * Videos of a library whose cached pages a library action has to invalidate. Only needed (and
     * only requested) when cache invalidation is wired; a failing listing doesn't stop the action.
     *
     * @return list<string>
     */
    private function libraryVideoUuids(string $id): array
    {
        if ($this->cacheInvalidator === null) {
            return [];
        }
        try {
            $videos = $this->listVideos($id);
        } catch (\Throwable $e) {
            $this->logger->warning('VideoOptimizer library videos could not be listed for cache invalidation.', [
                'library' => $id,
                'error' => $e->getMessage(),
            ]);

            return [];
        }

        return array_values(array_filter(
            array_map(static fn (array $video): mixed => $video['uuid'] ?? null, $videos),
            static fn (mixed $uuid): bool => \is_string($uuid) && preg_match('/^[A-Za-z0-9_-]+$/D', $uuid) === 1,
        ));
    }

    /**
     * Tags the cached embed with its video and (if announced) library, so the CacheInvalidator drops
     * it with the pages. Pools that are not tag-aware refuse tags; the entry then just expires.
     */
    private function tagEmbedItem(ItemInterface $item, string $uuid): void
    {
        $tags = [EmbedRenderState::cacheTag($uuid)];
        $library = $this->availability->libraryOf($uuid);
        if ($library !== null) {
            $tags[] = EmbedRenderState::libraryCacheTag($library);
        }
        try {
            $item->tag($tags);
        } catch (\LogicException) {
        }
    }

    private function embedUrl(string $uuid): string
    {
        return $this->baseUrl() . '/embed/' . $this->pathId($uuid);
    }

    /**
     * Starts all queued, not yet cached embed lookups at once; HttpClient sends them concurrently
     * and getEmbed() consumes each response from $inflightEmbeds.
     */
    private function startQueuedEmbeds(): void
    {
        if ($this->queuedEmbeds === []) {
            return;
        }
        if (!$this->cache instanceof CacheItemPoolInterface || $this->embedApiUnavailable()) {
            $this->queuedEmbeds = [];

            return;
        }

        // At most EMBED_CONCURRENCY lookups at a time, so a large grid does not trip the rate limit;
        // the rest start as earlier ones are consumed.
        foreach (array_keys($this->queuedEmbeds) as $uuid) {
            if (\count($this->inflightEmbeds) >= self::EMBED_CONCURRENCY) {
                break;
            }
            unset($this->queuedEmbeds[$uuid]);
            if (isset($this->inflightEmbeds[$uuid]) || $this->cache->hasItem($this->embedCacheKey($uuid))) {
                continue;
            }
            try {
                $this->inflightEmbeds[$uuid] = $this->httpClient->request('GET', $this->embedUrl($uuid), [
                    'headers' => $this->buildHeaders(false, 'application/json'),
                    'max_duration' => self::EMBED_MAX_DURATION,
                    'max_redirects' => self::API_MAX_REDIRECTS,
                ]);
            } catch (\Throwable) {
                // Falls back to a regular lookup in getEmbed().
            }
        }
    }

    /**
     * Transport errors, server errors and rate limiting mean the API as a whole is unavailable;
     * a 4xx for a single video (e.g. 404 for a deleted one) does not.
     */
    private function indicatesApiUnavailable(\Throwable $e): bool
    {
        if (!$e instanceof VideoOptimizerApiException) {
            return false;
        }

        // Transport errors and timeouts (502), rate limits and gateway/availability errors. A 500
        // for one video is a problem of that video and stays in its own negative cache.
        return \in_array($e->getStatusCode(), [429, 502, 503, 504], true);
    }

    private function embedCached(string $uuid): bool
    {
        return $this->cache instanceof CacheItemPoolInterface && $this->cache->hasItem($this->embedCacheKey($uuid));
    }

    private function discardInflight(string $uuid): void
    {
        if (isset($this->inflightEmbeds[$uuid])) {
            $this->inflightEmbeds[$uuid]->cancel();
            unset($this->inflightEmbeds[$uuid]);
        }
    }

    private function embedApiUnavailable(): bool
    {
        return $this->cache instanceof CacheItemPoolInterface
            && $this->cache->hasItem(self::EMBED_API_UNAVAILABLE_KEY);
    }

    private function markEmbedApiUnavailable(): void
    {
        if (!$this->cache instanceof CacheItemPoolInterface) {
            return;
        }
        $item = $this->cache->getItem(self::EMBED_API_UNAVAILABLE_KEY);
        $item->set(true);
        $item->expiresAfter(self::EMBED_FAILURE_CACHE_TTL);
        $this->cache->save($item);
    }

    private function embedCacheKey(string $uuid): string
    {
        // The UUID comes from CMS slot config; rawurlencode() it so it can never smuggle a PSR-6
        // reserved character ("{}()/\@:") into the cache key.
        return 'scalecommerce_vo_embed_' . rawurlencode($uuid);
    }

    /**
     * Fetches every page of a cursor-paginated list endpoint and returns the merged items.
     */
    private function requestAllPages(string $path, array $extraQuery = []): array
    {
        $items = [];
        $cursor = null;
        $previousCursor = null;
        $started = microtime(true);
        $truncated = false;

        for ($page = 0;; ++$page) {
            if ($page >= self::MAX_PAGES || ($page > 0 && microtime(true) - $started > self::LIST_TIME_BUDGET)) {
                $truncated = true;
                break;
            }

            $query = $extraQuery + ['limit' => self::PAGE_LIMIT];
            if ($cursor !== null) {
                $query['cursor'] = $cursor;
            }

            $response = $this->request('GET', $path, ['query' => $query]);

            $data = $response['data'] ?? null;
            if (is_array($data)) {
                foreach ($data as $item) {
                    if (is_array($item)) {
                        $items[] = $item;
                    }
                }
            }

            $pagination = $response['pagination'] ?? null;
            if (!is_array($pagination) || ($pagination['has_more'] ?? false) !== true) {
                break;
            }

            $cursor = is_string($pagination['next_cursor'] ?? null) ? $pagination['next_cursor'] : null;
            // Stop if the cursor is empty or stuck, so a misbehaving upstream cannot loop forever.
            if ($cursor === null || $cursor === '' || $cursor === $previousCursor) {
                break;
            }
            $previousCursor = $cursor;
        }

        if ($truncated) {
            // The full list did not fit into one admin request; the administration pages through
            // video lists itself (listVideosPage()), this only affects the remaining full listings.
            $this->logger->warning('VideoOptimizer list was truncated.', [
                'path' => $path,
                'items' => count($items),
                'seconds' => round(microtime(true) - $started, 1),
            ]);
        }

        return $items;
    }

    private function requestData(string $method, string $path, array $options = [], bool $withToken = true, bool $retryOnRateLimit = true): array
    {
        $response = $this->request($method, $path, $options, $withToken, $retryOnRateLimit);
        $payload = $response['data'] ?? null;

        return is_array($payload) ? $payload : [];
    }

    private function request(string $method, string $path, array $options = [], bool $withToken = true, bool $retryOnRateLimit = true): array
    {
        $options['headers'] = array_merge($options['headers'] ?? [], $this->buildHeaders($withToken, 'application/json'));
        $options['max_duration'] ??= self::ADMIN_MAX_DURATION;
        $options['max_redirects'] = self::API_MAX_REDIRECTS;

        $url = $this->baseUrl() . $path;

        try {
            for ($attempt = 0;; ++$attempt) {
                $response = $this->httpClient->request($method, $url, $options);

                // Respect Retry-After once; paginated loops can trip the rate limit. Skipped entirely
                // for calls that opt out (e.g. getEmbed() during storefront rendering), where a
                // blocking sleep() would hold the response open.
                if ($response->getStatusCode() === 429 && $attempt === 0 && $retryOnRateLimit) {
                    sleep($this->retryAfterSeconds($response));
                    continue;
                }
                break;
            }
        } catch (TransportExceptionInterface $e) {
            throw $this->unreachable($method, $url, $e);
        }

        return $this->decode($response, $method, $url);
    }

    private function decodeData(ResponseInterface $response, string $method, string $url): array
    {
        $payload = $this->decode($response, $method, $url)['data'] ?? null;

        return is_array($payload) ? $payload : [];
    }

    private function decode(ResponseInterface $response, string $method, string $url): array
    {
        try {
            $status = $response->getStatusCode();
            if ($status < 200 || $status >= 300) {
                throw $this->statusError($status, $response->getContent(false));
            }

            $content = $response->getContent();
        } catch (TransportExceptionInterface $e) {
            throw $this->unreachable($method, $url, $e);
        }

        // An empty success body (204, DELETE, or any endpoint that answers without content) stays an
        // empty result as before; only a body that is present but not a JSON object is an error.
        if ($content === '') {
            return [];
        }
        $decoded = json_decode($content, true);
        if (!is_array($decoded)) {
            // E.g. an HTML maintenance page served with 200 must not be reported as an empty success.
            $this->logger->warning('VideoOptimizer API returned a success status without a JSON body.', [
                'method' => $method,
                'url' => $url,
                'status' => $status,
                'body' => mb_substr($content, 0, 200),
            ]);

            throw VideoOptimizerApiException::badGateway('The VideoOptimizer API returned an invalid response.');
        }

        return $decoded;
    }

    /**
     * API calls do not follow redirects (issue #33). A redirect means the base URL points to the
     * wrong place, which is a bad gateway, not an upstream status for the administration to relay.
     */
    private function statusError(int $status, string $body): VideoOptimizerApiException
    {
        if ($status >= 300 && $status < 400) {
            return VideoOptimizerApiException::badGateway('The VideoOptimizer API answered with a redirect; check the API base URL.');
        }

        return VideoOptimizerApiException::fromResponse($status, $body);
    }

    /**
     * Network, TLS, DNS errors and timeouts (incl. max_duration). The transport message contains
     * the full upstream URL, so it is logged and replaced by a neutral message.
     */
    private function unreachable(string $method, string $url, TransportExceptionInterface $e): VideoOptimizerApiException
    {
        $this->logger->warning('VideoOptimizer API could not be reached.', [
            'method' => $method,
            'url' => $url,
            'error' => $e->getMessage(),
        ]);

        return VideoOptimizerApiException::badGateway('The VideoOptimizer API could not be reached or did not respond in time.', $e);
    }

    /**
     * @return list<string> "Name: Value" header lines, the shape Symfony's HttpClient and our
     *                      own request()/getThumbnailImage() calls agree on. Every request carries
     *                      the plugin's User-Agent, with or without token.
     */
    private function buildHeaders(bool $withToken, string $accept): array
    {
        $headers = [];
        if ($withToken) {
            $headers[] = 'Authorization: Bearer ' . $this->token();
        }
        $headers[] = 'Accept: ' . $accept;
        $headers[] = 'User-Agent: ' . $this->userAgent->value();

        return $headers;
    }

    private function retryAfterSeconds(ResponseInterface $response): int
    {
        $value = $response->getHeaders(false)['retry-after'][0] ?? null;
        if (!is_string($value) || !ctype_digit($value)) {
            return 1;
        }

        return min((int) $value, self::MAX_RETRY_AFTER);
    }

    private function token(): string
    {
        $token = $this->systemConfig->getString('ScaleVideoOptimizer.config.apiToken');
        if ($token === '') {
            throw new MissingApiTokenException();
        }

        return $token;
    }

    private function baseUrl(): string
    {
        // Test mode of the end-to-end tests only (E2eApi): the fake API on a local http URL.
        if (($e2e = E2eApi::baseUrl()) !== null) {
            return $e2e;
        }
        $base = $this->systemConfig->getString('ScaleVideoOptimizer.config.apiBaseUrl');
        $url = rtrim($base !== '' ? $base : self::DEFAULT_BASE_URL, '/');
        $this->assertHttpsUrl($url, 'The VideoOptimizer API base URL must be an absolute https URL.');

        return $url;
    }

    /**
     * Returns an ID for use as a single upstream path segment. Only plain IDs (UUIDs upstream) are
     * allowed: a dot segment would be resolved by HttpClient and re-target the request, and "/",
     * "?" or "#" would change the path or turn it into a query.
     */
    private function pathId(string $id): string
    {
        if (preg_match('/^[A-Za-z0-9_-]+$/D', $id) !== 1) {
            throw new InvalidRequestException('Invalid VideoOptimizer ID.');
        }

        return $id;
    }

    /**
     * Defence in depth for the configurable base URLs: https only, no userinfo, query or fragment
     * (the request path is appended verbatim), and no localhost or private, loopback, link-local
     * or reserved IP literals, so the token and server-side requests cannot be pointed at
     * internal services. The host is checked as the HTTP client will connect to it, i.e. after
     * IDNA normalization (full-width "ＬＯＣＡＬＨＯＳＴ" is "localhost"). Host names are not resolved
     * here: that, and every redirect target, is up to the NoPrivateNetworkHttpClient the shared
     * HTTP client is wrapped in (services.php).
     */
    private function assertHttpsUrl(string $url, string $message): void
    {
        $parts = parse_url($url);
        if ($parts === false) {
            throw new InvalidApiBaseUrlException($message);
        }
        // parse_url() does not normalize scheme case, so "HTTPS://..." must still be accepted.
        $scheme = strtolower((string) ($parts['scheme'] ?? ''));
        $host = $this->connectHost(strtolower((string) ($parts['host'] ?? '')), $message);
        if ($scheme !== 'https' || $host === '') {
            throw new InvalidApiBaseUrlException($message);
        }
        if (isset($parts['user']) || isset($parts['pass']) || isset($parts['query']) || isset($parts['fragment'])) {
            throw new InvalidApiBaseUrlException($message);
        }
        // "localhost." resolves like "localhost"; compare without the trailing dot.
        $host = rtrim($host, '.');
        if ($host === 'localhost' || str_ends_with($host, '.localhost')) {
            throw new InvalidApiBaseUrlException($message);
        }
        $ip = trim($host, '[]');
        if (filter_var($ip, FILTER_VALIDATE_IP) !== false) {
            // Global range only: rejects private, loopback, link-local, reserved and shared (CGNAT).
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_GLOBAL_RANGE) === false) {
                throw new InvalidApiBaseUrlException($message);
            }

            return;
        }
        // Numeric or hex host forms that resolvers still treat as IPv4 ("2130706433", "127.1",
        // "0x7f000001") would slip past the IP check above.
        if (preg_match('/^[0-9.]+$/', $host) === 1 || preg_match('/(^|\.)0x[0-9a-f]*($|\.)/', $host) === 1) {
            throw new InvalidApiBaseUrlException($message);
        }
    }

    /**
     * The host the HTTP client connects to: Symfony's HttpClientTrait::parseUrl() applies
     * idn_to_ascii() (UTS #46) with these flags and keeps the lower-cased input if that fails, so
     * the checks must see the same value.
     */
    private function connectHost(string $host, string $message): string
    {
        if ($host === '' || preg_match('/^[\x20-\x7E]*$/D', $host) === 1 && !str_contains($host, 'xn--')) {
            return $host;
        }
        if (!\defined('INTL_IDNA_VARIANT_UTS46')) {
            // Without intl the HTTP client cannot connect to a non-ASCII host either.
            if (preg_match('/[\x80-\xFF]/', $host) === 1) {
                throw new InvalidApiBaseUrlException($message);
            }

            return $host;
        }
        $ascii = idn_to_ascii($host, \IDNA_DEFAULT | \IDNA_USE_STD3_RULES | \IDNA_CHECK_BIDI | \IDNA_CHECK_CONTEXTJ | \IDNA_NONTRANSITIONAL_TO_ASCII, \INTL_IDNA_VARIANT_UTS46);

        return strtolower($ascii !== false && $ascii !== '' ? $ascii : $host);
    }
}
