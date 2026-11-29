<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\DataResolver;

use Psr\Log\LoggerInterface;
use ScaleCommerce\VideoOptimizer\DataResolver\Struct\VideoDetailStruct;
use ScaleCommerce\VideoOptimizer\Service\Scenes;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\Content\Cms\Aggregate\CmsSlot\CmsSlotEntity;
use Shopware\Core\Content\Cms\DataResolver\CriteriaCollection;
use Shopware\Core\Content\Cms\DataResolver\Element\AbstractCmsElementResolver;
use Shopware\Core\Content\Cms\DataResolver\Element\ElementDataCollection;
use Shopware\Core\Content\Cms\DataResolver\ResolverContext\ResolverContext;

/**
 * "Video detail": the video whose UUID is in the URL (`?vo_video=<uuid>`, set by the video list), or
 * the default video of the element when the URL carries none. A UUID from the URL is only accepted
 * for videos of the token's organization (and of the element's library, if one is chosen); an invalid,
 * unknown or foreign one shows a neutral "not found" (no title anywhere, no details about why) and no
 * player; the check uses the ownership index first (no API call for a fresh complete index, see
 * VideoOptimizerClient::storefrontVideoOwner()); while the API cannot answer the element says so ("temporarily unavailable") and the page is answered
 * with 503 and Retry-After (EmbedPageCacheSubscriber), never with noindex.
 */
class VideoDetailElementResolver extends AbstractCmsElementResolver
{
    use VideoSurfaceTrait;

    public const PARAMETER = 'vo_video';
    private const UUID_PATTERN = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iD';

    public function __construct(
        private readonly VideoOptimizerClient $client,
        private readonly LoggerInterface $logger,
    ) {
    }

    public function getType(): string
    {
        return 'scalecommerce-vo-video-detail';
    }

    public function collect(CmsSlotEntity $slot, ResolverContext $resolverContext): ?CriteriaCollection
    {
        [$uuid, $fromUrl] = $this->requestedVideo($slot, $resolverContext);
        // A uuid from the URL is not announced before the ownership check: the public embed endpoint
        // would answer for any video and bypass the lookup budget. Its embed is fetched in enrich().
        if ($uuid !== null && !$fromUrl) {
            $this->client->queueEmbed($uuid);
        }

        return null;
    }

    public function enrich(CmsSlotEntity $slot, ResolverContext $resolverContext, ElementDataCollection $result): void
    {
        $struct = new VideoDetailStruct();
        $slot->setData($struct);

        [$uuid, $fromUrl] = $this->requestedVideo($slot, $resolverContext);
        $config = $slot->getFieldConfig();
        // Optional page with the video list, for the way back from "not found".
        $listCategoryId = $config->get('listCategoryId')?->getValue();
        $struct->setListCategoryId(is_string($listCategoryId) && preg_match('/^[0-9a-f]{32}$/iD', $listCategoryId) === 1 ? $listCategoryId : null);
        if ($uuid === null) {
            // A malformed value in the URL must not fall back to the default video.
            $struct->setNotFound($fromUrl);

            return;
        }

        if ($fromUrl) {
            // The embed is public and proves nothing: the video has to belong to the organization of
            // the token (and to the element's library, if one is chosen), checked with the token.
            $owner = $this->client->storefrontVideoOwner($uuid);
            // Whatever the answer, a change of this video (webhook, admin) has to refresh the page.
            $this->client->markVideoRendered($uuid);
            if ($owner['status'] === 'unavailable') {
                $struct->setUnavailable(true);
                $this->client->markTemporarilyUnavailable();

                return;
            }
            $libraryId = $config->get('libraryId')?->getValue();
            if ($owner['status'] !== 'ok' || (is_string($libraryId) && $libraryId !== '' && $owner['library'] !== $libraryId)) {
                $struct->setNotFound(true);

                return;
            }
        }

        $struct->setVideoUuid($uuid);
        $surface = $this->buildVideoSurface($config, $uuid, $this->client, $this->logger);
        $struct->setPlayerMode($surface['playerMode']);
        $struct->setEmbedUrl($surface['embedUrl']);
        $struct->setLayout($surface['layout']);
        if ($surface['error'] && $fromUrl && ($surface['missing'] ?? false)) {
            // The owner check said "yours" (cached for a day), but the video is gone (deleted without a webhook):
            // forget the stale answers and show "not found", which is an answer, not a temporary state.
            $this->client->forgetVideo($uuid);
            $struct->setVideoUuid(null);
            $struct->setNotFound(true);

            return;
        }
        if ($surface['error']) {
            // The video exists, the player data could not be loaded: a temporary problem.
            $struct->setUnavailable($fromUrl);
            $struct->setError(!$fromUrl);
            if ($fromUrl) {
                $this->client->markTemporarilyUnavailable();
            }

            return;
        }
        $embed = $surface['embed'];
        $struct->setEmbed($embed);
        $title = $embed['title'] ?? null;
        $struct->setTitle(is_string($title) && trim($title) !== '' ? trim($title) : null);
        $description = $embed['description'] ?? null;
        $struct->setDescription(is_string($description) && trim($description) !== '' ? trim($description) : null);
        $duration = (int) round((float) ($embed['duration'] ?? 0));
        $struct->setDurationLabel($duration > 0 ? Scenes::formatTime($duration) : null);
    }

    /**
     * The video to show: [uuid or null, whether it came from the URL].
     *
     * @return array{0: ?string, 1: bool}
     */
    private function requestedVideo(CmsSlotEntity $slot, ResolverContext $resolverContext): array
    {
        // all(): get() throws a BadRequestException for ?vo_video[]=x, which would break the page.
        $fromRequest = $resolverContext->getRequest()->query->all()[self::PARAMETER] ?? null;
        if ($fromRequest !== null) {
            return [is_string($fromRequest) && preg_match(self::UUID_PATTERN, $fromRequest) === 1 ? strtolower($fromRequest) : null, true];
        }
        $default = $slot->getFieldConfig()->get('videoUuid')?->getValue();

        return [is_string($default) && $default !== '' ? $default : null, false];
    }
}
