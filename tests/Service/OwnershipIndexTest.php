<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Tests\Service;

use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use ScaleCommerce\VideoOptimizer\Service\EmbedRenderState;
use ScaleCommerce\VideoOptimizer\Service\Exception\VideoOptimizerApiException;
use ScaleCommerce\VideoOptimizer\Service\OwnershipIndex;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\System\SystemConfig\SystemConfigService;
use Symfony\Component\Cache\Adapter\ArrayAdapter;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

class OwnershipIndexTest extends TestCase
{
    private const OWN = '11111111-2222-3333-4444-555555555555';
    private const PROCESSING = '22222222-2222-3333-4444-555555555555';
    private const RANDOM = '99999999-2222-3333-4444-555555555555';

    private ArrayAdapter $cache;

    /** @var list<string> */
    private array $urls = [];

    private function config(int $interval = 0, int $site = 0, int $client = 0): SystemConfigService
    {
        $config = $this->createStub(SystemConfigService::class);
        $config->method('getString')->willReturnMap([
            ['ScaleVideoOptimizer.config.apiToken', null, 'vp_test'],
            ['ScaleVideoOptimizer.config.apiBaseUrl', null, 'https://api.videooptimizer.eu/api/v1'],
            ['ScaleVideoOptimizer.config.embedBaseUrl', null, 'https://videooptimizer.eu'],
        ]);
        $config->method('getInt')->willReturnMap([
            [OwnershipIndex::INTERVAL_CONFIG_KEY, null, $interval],
            ['ScaleVideoOptimizer.config.lookupBudgetSite', null, $site],
            ['ScaleVideoOptimizer.config.lookupBudgetClient', null, $client],
        ]);

        return $config;
    }

    /**
     * @param list<array<string, mixed>> $pages responses in order; the last one repeats
     */
    private function client(array $pages = [], ?LoggerInterface $logger = null, ?SystemConfigService $config = null): VideoOptimizerClient
    {
        $this->cache ??= new ArrayAdapter();
        $config ??= $this->config();
        $call = 0;
        $http = new MockHttpClient(function (string $method, string $url) use (&$call, $pages): MockResponse {
            $this->urls[] = $method . ' ' . $url;
            $page = $pages[min($call++, \count($pages) - 1)] ?? ['data' => [], 'pagination' => ['has_more' => false]];
            if (($page['status'] ?? 200) !== 200) {
                return new MockResponse('{"error":"x"}', ['http_code' => $page['status']]);
            }

            return new MockResponse(json_encode($page));
        });

        return new VideoOptimizerClient($http, $config, $this->cache, $logger ?? $this->createStub(LoggerInterface::class), new EmbedRenderState(), ownershipIndex: new OwnershipIndex($this->cache, $config));
    }

    protected function setUp(): void
    {
        $this->cache = new ArrayAdapter();
        $this->urls = [];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function listPages(): array
    {
        return [
            ['data' => [['uuid' => self::OWN, 'library_id' => 'lib-1', 'status' => 'ready'], 'junk'], 'pagination' => ['has_more' => true, 'next_cursor' => 'c2']],
            ['data' => [['uuid' => self::PROCESSING, 'library_id' => 'lib-2', 'status' => 'processing']], 'pagination' => ['has_more' => false, 'next_cursor' => null]],
        ];
    }

    private function built(): VideoOptimizerClient
    {
        $client = $this->client($this->listPages());
        $client->buildOwnershipIndex();
        $this->urls = [];

        return $client;
    }

    public function testBuildPagesThroughAllLibrariesAndStoresTheSnapshot(): void
    {
        $client = $this->client($this->listPages());

        $result = $client->buildOwnershipIndex();

        static::assertSame(2, $result['count']);
        static::assertTrue($result['complete']);
        static::assertCount(2, $this->urls);
        static::assertStringContainsString('/videos?', $this->urls[0]);
        static::assertStringNotContainsString('library_id', $this->urls[0]);
        static::assertStringContainsString('limit=100', $this->urls[0]);
        static::assertStringContainsString('cursor=c2', $this->urls[1]);
        $status = $client->ownershipIndexStatus();
        static::assertSame(2, $status['count']);
        static::assertTrue($status['complete']);
    }

    public function testABuildPrunesExpiredEntriesOfAPruneablePool(): void
    {
        $this->cache = new class extends ArrayAdapter implements \Symfony\Component\Cache\PruneableInterface {
            public int $pruned = 0;

            public function prune(): bool
            {
                ++$this->pruned;

                return true;
            }
        };
        (new OwnershipIndex($this->cache, $this->config()))->replace('scope', [['u1', 'l1', true]], true);

        static::assertSame(1, $this->cache->pruned);
    }

    public function testATruncatedBuildIsIncompleteAndWarnsOnce(): void
    {
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects(static::once())->method('warning');
        $client = $this->client($this->listPages(), $logger);

        $first = $client->buildOwnershipIndex(1);
        $second = $this->client($this->listPages(), $logger)->buildOwnershipIndex(1);

        static::assertFalse($first['complete']);
        static::assertFalse($second['complete']);
        static::assertSame(1, $first['count']);
        static::assertFalse($client->ownershipIndexStatus()['complete']);
    }

    public function testTheTimeBudgetTruncatesTheBuild(): void
    {
        $client = $this->client($this->listPages());

        $result = $client->buildOwnershipIndex(200, -1.0);

        static::assertFalse($result['complete']);
        static::assertSame(1, $result['count']);
    }

    public function testAFailedBuildKeepsThePreviousSnapshotAndReleasesTheLock(): void
    {
        $client = $this->built();
        $failing = $this->client([['status' => 503]]);

        try {
            $failing->buildOwnershipIndex();
            static::fail('expected an exception');
        } catch (VideoOptimizerApiException) {
        }

        static::assertSame(2, $failing->ownershipIndexStatus()['count']);
        static::assertSame(2, $this->client($this->listPages())->buildOwnershipIndex()['count']);
    }

    public function testOnlyOneBuildRunsAtATimeAndOnlyTheOwnerReleasesTheLock(): void
    {
        $locks = new \Symfony\Component\Lock\LockFactory(new \Symfony\Component\Lock\Store\InMemoryStore());
        $index = new OwnershipIndex($this->cache, $this->config(), $locks);
        $scope = substr(hash('sha256', 'vp_test'), 0, 16);
        $first = $index->acquireLock($scope);
        static::assertNotNull($first);
        static::assertNull($index->acquireLock($scope));

        $index->releaseLock(null);
        static::assertNull($index->acquireLock($scope));

        $index->releaseLock($first);
        static::assertNotNull($index->acquireLock($scope));
    }

    public function testAnOwnReadyVideoIsFoundWithoutAnApiCall(): void
    {
        $client = $this->built();

        $owner = $client->storefrontVideoOwner(self::OWN);

        static::assertSame(['status' => 'ok', 'library' => 'lib-1'], $owner);
        static::assertSame([], $this->urls);
    }

    public function testAVideoThatIsNotReadyTakesTheBudgetedPerUuidPathWithItsLibrary(): void
    {
        $this->built();
        $client = $this->client([['data' => ['uuid' => self::PROCESSING, 'library_id' => 'lib-2', 'status' => 'ready']]]);

        static::assertSame(['status' => 'ok', 'library' => 'lib-2'], $client->storefrontVideoOwner(self::PROCESSING));
        static::assertCount(1, $this->urls);
    }

    public function testAnIndexMissCapsThePageLifetime(): void
    {
        $state = new EmbedRenderState();
        $this->built();
        $client = new VideoOptimizerClient(new MockHttpClient(), $this->config(), $this->cache, new \Psr\Log\NullLogger(), $state, ownershipIndex: new OwnershipIndex($this->cache, $this->config()));

        static::assertSame('missing', $client->storefrontVideoOwner(self::RANDOM)['status']);
        static::assertSame(300, $state->lifetimeCap());
        static::assertFalse($state->isDegraded());
    }

    public function testAnUnknownUuidIsNotFoundWithoutAnApiCallForACompleteSnapshot(): void
    {
        $client = $this->built();

        static::assertSame(['status' => 'missing', 'library' => null], $client->storefrontVideoOwner(self::RANDOM));
        static::assertSame([], $this->urls);
    }

    public function testAPositiveAnswerSeededByAListPageBeatsACompleteSnapshotThatDoesNotKnowTheVideoYet(): void
    {
        $client = $this->built();
        $item = $this->cache->getItem('scalecommerce_vo_video_owner_' . substr(hash('sha256', 'vp_test'), 0, 16) . '_' . self::RANDOM);
        $item->set(['status' => 'ok', 'library' => 'lib-7']);
        $this->cache->save($item);

        static::assertSame(['status' => 'ok', 'library' => 'lib-7'], $client->storefrontVideoOwner(self::RANDOM));
        static::assertSame([], $this->urls);
    }

    public function testAnIncompleteSnapshotConfirmsButFallsBackToTheLookupForUnknownUuids(): void
    {
        $client = $this->client($this->listPages());
        $client->buildOwnershipIndex(1);
        $this->urls = [];

        static::assertSame('ok', $client->storefrontVideoOwner(self::OWN)['status']);
        static::assertSame([], $this->urls);

        $client->storefrontVideoOwner(self::RANDOM);
        static::assertCount(1, $this->urls);
        static::assertStringContainsString('/videos/' . self::RANDOM, $this->urls[0]);
    }

    public function testAStaleOrMissingSnapshotFallsBackToTheLookup(): void
    {
        $client = $this->client([['uuid' => self::RANDOM, 'library_id' => 'lib-9']]);
        $client->storefrontVideoOwner(self::RANDOM);
        static::assertCount(1, $this->urls, 'no snapshot');

        $index = new OwnershipIndex($this->cache, $this->config());
        $scope = substr(hash('sha256', 'vp_test'), 0, 16);
        $index->replace($scope, [[self::OWN, 'lib-1', true]], true, time() - 2 * 15 * 60 - 5);
        static::assertNull($index->lookup($scope, self::OWN));
        $this->urls = [];
        $client->storefrontVideoOwner('33333333-2222-3333-4444-555555555555');
        static::assertCount(1, $this->urls, 'stale snapshot');
    }

    public function testWebhookEventsUpdateTheIndex(): void
    {
        $client = $this->built();

        $client->updateOwnershipIndex('video.ready', ['uuid' => self::PROCESSING, 'library_id' => 'lib-2']);
        static::assertSame('ok', $client->storefrontVideoOwner(self::PROCESSING)['status']);

        $client->updateOwnershipIndex('video.ready', ['uuid' => self::RANDOM, 'library_id' => 'lib-3']);
        static::assertSame(['status' => 'ok', 'library' => 'lib-3'], $client->storefrontVideoOwner(self::RANDOM));

        $client->updateOwnershipIndex('video.failed', ['uuid' => self::OWN, 'library_id' => 'lib-1']);
        $scope = substr(hash('sha256', 'vp_test'), 0, 16);
        static::assertFalse((new OwnershipIndex($this->cache, $this->config()))->lookup($scope, self::OWN)['ready']);

        $client->updateOwnershipIndex('video.deleted', ['uuid' => self::RANDOM]);
        static::assertSame('missing', $client->storefrontVideoOwner(self::RANDOM)['status']);
        static::assertSame([], $this->urls);
        static::assertSame([], $this->urls);
    }

    public function testAdminActionsUpdateTheIndex(): void
    {
        $this->built();
        $client = $this->client([
            ['data' => ['uuid' => self::RANDOM, 'library_id' => 'lib-1', 'status' => 'processing']],
            ['data' => ['uuid' => self::RANDOM, 'library_id' => 'lib-1', 'status' => 'ready']],
            ['data' => []],
        ]);

        $index = new OwnershipIndex($this->cache, $this->config());
        $scope = substr(hash('sha256', 'vp_test'), 0, 16);

        $client->ingestVideoUrl(['library_id' => 'lib-1', 'source_url' => 'https://example.com/a.mp4']);
        static::assertSame(['found' => true, 'library' => 'lib-1', 'ready' => false, 'complete' => true], $index->lookup($scope, self::RANDOM));
        $client->getVideo(self::RANDOM);
        static::assertTrue($index->lookup($scope, self::RANDOM)['ready']);
        $client->deleteVideo(self::RANDOM);
        static::assertFalse($index->lookup($scope, self::RANDOM)['found']);
        static::assertCount(3, $this->urls);
    }

    public function testDeletingALibraryRemovesItsVideos(): void
    {
        $this->built();
        $client = $this->client([['data' => []]]);

        $client->deleteLibrary('lib-1');

        static::assertSame('missing', $client->storefrontVideoOwner(self::OWN)['status']);
        $index = new OwnershipIndex($this->cache, $this->config());
        static::assertTrue($index->lookup(substr(hash('sha256', 'vp_test'), 0, 16), self::PROCESSING)['found']);
    }

    public function testASnapshotIsScopedByTheToken(): void
    {
        $this->built();
        $index = new OwnershipIndex($this->cache, $this->config());

        static::assertNull($index->status('another-token-scope'));
    }

    public function testTenThousandVideosStayWellBelowTwoMegabytes(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        $videos = [];
        for ($i = 0; $i < 10000; ++$i) {
            $videos[] = [sprintf('%08x-2222-3333-4444-555555555555', $i), 'library-' . ($i % 5), $i % 3 !== 0];
        }
        $index->replace('s', $videos, true);

        static::assertLessThan(1024 * 1024, \strlen(serialize($this->cache->getItem('scalecommerce_vo_index_data_s')->get())));
    }

    public function testIntervalIsValidatedAndFreshnessIsTwiceTheInterval(): void
    {
        foreach ([[0, 15], [-3, 15], [1, 5], [60, 60], [99999, 1440]] as [$configured, $expected]) {
            static::assertSame($expected, (new OwnershipIndex($this->cache, $this->config($configured)))->intervalMinutes());
        }
        static::assertSame(2 * 15 * 60, (new OwnershipIndex($this->cache, $this->config()))->maxAge());
    }

    public function testIsDueOncePastTheInterval(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        static::assertTrue($index->isDue('s'));
        $index->replace('s', [], true, 1000);
        static::assertFalse($index->isDue('s', 1000 + 10 * 60));
        static::assertTrue($index->isDue('s', 1000 + 15 * 60));
    }

    public function testTheLookupBudgetsComeFromTheSettings(): void
    {
        $client = $this->client([['uuid' => self::RANDOM, 'library_id' => 'l']], null, $this->config(0, 2, 0));
        $results = [];
        foreach (['aaaaaaaa', 'bbbbbbbb', 'cccccccc'] as $prefix) {
            $results[] = $client->storefrontVideoOwner($prefix . '-2222-3333-4444-555555555555')['status'];
        }

        static::assertSame(['ok', 'ok', 'unavailable'], $results);
        static::assertCount(2, $this->urls);
    }

    public function testResponsesWithoutAStatusNeverTouchTheIndex(): void
    {
        $this->built();
        $client = $this->client([['data' => ['success' => true]], ['data' => ['uuid' => self::RANDOM, 'library_id' => 'lib-1']]]);
        $index = new OwnershipIndex($this->cache, $this->config());
        $scope = substr(hash('sha256', 'vp_test'), 0, 16);

        $client->getVideo(self::RANDOM);
        $client->getVideo(self::RANDOM);

        static::assertFalse($index->lookup($scope, self::RANDOM)['found']);
    }

    public function testAnUploadCompletedWithoutAStatusIsIndexedAsProcessing(): void
    {
        $this->built();
        $client = $this->client([['data' => ['uuid' => self::RANDOM]]]);
        $index = new OwnershipIndex($this->cache, $this->config());

        $client->completeUpload(['libraryId' => 'lib-1', 'uuid' => self::RANDOM]);

        static::assertSame(['found' => true, 'library' => 'lib-1', 'ready' => false, 'complete' => true], $index->lookup(substr(hash('sha256', 'vp_test'), 0, 16), self::RANDOM));
    }

    public function testChangesDuringABuildAreNotLost(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        $index->replace('s', [[self::OWN, 'lib-1', true]], true, 1000);
        $index->remove('s', self::OWN, 1500);
        $index->put('s', self::RANDOM, 'lib-1', true);

        // A build that started at 1400 stores a snapshot that still contains OWN; the delta (1500) wins.
        $index->replace('s', [[self::OWN, 'lib-1', true]], true, 1400);

        static::assertFalse($index->lookup('s', self::OWN, 1600)['found']);
        static::assertTrue($index->lookup('s', self::RANDOM, 1600)['found'] ?? false);
    }

    public function testADeltaOlderThanTheBuildIsSupersededByTheSnapshot(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        $index->remove('s', self::OWN, 1000);

        $index->replace('s', [[self::OWN, 'lib-1', true]], true, 1100);

        static::assertTrue($index->lookup('s', self::OWN, 1200)['found']);
    }

    public function testUnchangedEntriesWriteNoDeltaAndChangedOnesDo(): void
    {
        $this->built();
        $client = $this->client([['data' => ['uuid' => self::OWN, 'library_id' => 'lib-1', 'status' => 'ready']], ['data' => ['uuid' => self::OWN, 'library_id' => 'lib-1', 'status' => 'processing']]]);
        $scope = substr(hash('sha256', 'vp_test'), 0, 16);

        $client->getVideo(self::OWN);
        static::assertFalse($this->cache->hasItem('scalecommerce_vo_index_delta_' . self::OWN . '_' . $scope));

        $client->getVideo(self::OWN);
        static::assertTrue($this->cache->hasItem('scalecommerce_vo_index_delta_' . self::OWN . '_' . $scope));
    }

    /**
     * @return iterable<string, array{array<string, mixed>}>
     */
    public static function malformedPages(): iterable
    {
        yield 'no data' => [['pagination' => ['has_more' => false]]];
        yield 'data is an object' => [['data' => ['a' => 1], 'pagination' => ['has_more' => false]]];
        yield 'no pagination' => [['data' => []]];
        yield 'has_more not a boolean' => [['data' => [], 'pagination' => ['has_more' => 'no']]];
    }

    #[\PHPUnit\Framework\Attributes\DataProvider('malformedPages')]
    public function testAMalformedPageAbortsTheBuildAndKeepsThePreviousSnapshot(array $page): void
    {
        $this->built();
        $client = $this->client([$page]);

        try {
            $client->buildOwnershipIndex();
            static::fail('expected an exception');
        } catch (VideoOptimizerApiException) {
        }

        static::assertSame(2, $client->ownershipIndexStatus()['count']);
    }

    public function testHasMoreWithoutAUsableCursorStopsIncomplete(): void
    {
        $client = $this->client([['data' => [['uuid' => self::OWN, 'library_id' => 'l', 'status' => 'ready']], 'pagination' => ['has_more' => true, 'next_cursor' => null]]]);

        $result = $client->buildOwnershipIndex();

        static::assertFalse($result['complete']);
        static::assertCount(1, $this->urls);
    }

    public function testAnEmbedThatTurnsOutGoneIsForgottenAndCausesOneEmbedCallOnly(): void
    {
        $client = $this->built();
        $http = new MockHttpClient(function (string $method, string $url): MockResponse {
            $this->urls[] = $url;

            return new MockResponse('{"error":"gone"}', ['http_code' => 404]);
        });
        $state = new EmbedRenderState();
        $client = new VideoOptimizerClient($http, $this->config(), $this->cache, new \Psr\Log\NullLogger(), $state, ownershipIndex: new OwnershipIndex($this->cache, $this->config()));

        static::assertSame('ok', $client->storefrontVideoOwner(self::OWN)['status']);
        try {
            $client->getEmbed(self::OWN);
        } catch (VideoOptimizerApiException) {
        }
        $client->forgetVideo(self::OWN);

        static::assertSame('missing', $client->storefrontVideoOwner(self::OWN)['status']);
        try {
            $client->getEmbed(self::OWN);
        } catch (VideoOptimizerApiException) {
        }
        static::assertCount(1, $this->urls, 'one embed call, the failure marker is kept');
    }

    public function testAMetaFromAnotherBuildThanTheSnapshotCountsAsNoSnapshot(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        $index->replace('s', [[self::OWN, 'lib-1', true]], true, 1000);
        // A second build stored its meta but its snapshot never arrived (or the other way round).
        $meta = $this->cache->getItem('scalecommerce_vo_index_meta_s');
        $meta->set(['built_at' => 1100, 'complete' => true, 'count' => 1]);
        $this->cache->save($meta);

        static::assertNull($index->lookup('s', self::OWN, 1200));
    }

    public function testAFailedSnapshotSaveWritesNoMetaAndFailsTheBuild(): void
    {
        $pool = new class extends ArrayAdapter {
            public function save(\Psr\Cache\CacheItemInterface $item): bool
            {
                return !str_contains($item->getKey(), 'index_data') && parent::save($item);
            }
        };
        $index = new OwnershipIndex($pool, $this->config());

        static::assertNull($index->replace('s', [[self::OWN, 'lib-1', true]], true, 1000));
        static::assertNull($index->status('s'));
    }

    public function testALibraryDeleteWritesItsDeltasInOneCommit(): void
    {
        $commits = new \stdClass();
        $commits->n = 0;
        $pool = new class($commits) extends ArrayAdapter {
            public function __construct(private readonly \stdClass $commits)
            {
                parent::__construct();
            }

            public function commit(): bool
            {
                ++$this->commits->n;

                return parent::commit();
            }
        };
        $index = new OwnershipIndex($pool, $this->config());
        $index->replace('s', [[self::OWN, 'lib-1', true], [self::PROCESSING, 'lib-1', true], [self::RANDOM, 'lib-2', true]], true, 1000);

        $index->removeLibrary('s', 'lib-1');

        static::assertSame(1, $commits->n);
        static::assertFalse($index->lookup('s', self::OWN, 1100)['found'] ?? true);
    }

    public function testAWebhookAfterABuildIsNotDroppedByAnOlderDeltaWithTheSameValue(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        $index->putMany('s', [[self::OWN, 'lib-1', true]], 400);
        $index->replace('s', [[self::OWN, 'lib-1', false]], true, 700);

        $index->putMany('s', [[self::OWN, 'lib-1', true]], 1000);

        static::assertTrue($index->lookup('s', self::OWN, 1000)['ready']);
    }

    public function testALibraryDeleteAlsoRemovesVideosThatExistOnlyAsDeltas(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        $index->replace('s', [[self::OWN, 'lib-1', true]], true, time());
        $index->put('s', self::RANDOM, 'lib-1', true);

        $index->removeLibrary('s', 'lib-1', [self::RANDOM]);

        static::assertFalse($index->lookup('s', self::RANDOM)['found']);
        static::assertFalse($index->lookup('s', self::OWN)['found']);
    }

    public function testStatusReportsNoSnapshotWhenTheSnapshotIsMissing(): void
    {
        $index = new OwnershipIndex($this->cache, $this->config());
        $index->replace('s', [], true, 1000);
        $this->cache->deleteItem('scalecommerce_vo_index_data_s');

        static::assertNull($index->status('s'));
    }
}
