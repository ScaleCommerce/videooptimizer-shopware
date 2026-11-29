<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Service;

use Psr\Cache\CacheItemPoolInterface;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;
use Shopware\Core\System\SystemConfig\SystemConfigService;
use Symfony\Component\Cache\PruneableInterface;
use Symfony\Component\Lock\LockFactory;
use Symfony\Component\Lock\LockInterface;
use Symfony\Component\Lock\Store\InMemoryStore;

/**
 * Snapshot of the videos of the token's organization (uuid, library, ready), used to verify a video
 * uuid from a URL without a per-uuid API lookup. Stored in the shared cache pool, scoped by the token.
 *
 * Three kinds of entries:
 * - meta (tiny): build time (the start of the build), `complete` flag and video count; read to decide on
 *   freshness without loading the snapshot;
 * - snapshot: a library table plus one integer per video (library index * 2 + ready), so 10,000 videos stay
 *   well below 2 MB; replaced as a whole by a build, never modified otherwise;
 * - deltas: one cache entry per uuid (library, ready or deleted, time) written by webhooks and admin actions.
 *   A delta newer than the snapshot's build start wins over the snapshot, so changes made while a build runs
 *   or between builds are never lost and parallel writes never overwrite each other. Deltas expire on their own.
 *
 * A snapshot that was not built completely (time budget, page cap) can confirm "found" but never "not found".
 */
class OwnershipIndex
{
    public const INTERVAL_CONFIG_KEY = 'ScaleVideoOptimizer.config.ownershipIndexInterval';
    public const DEFAULT_INTERVAL = 15;
    public const MIN_INTERVAL = 5;
    public const MAX_INTERVAL = 1440;

    /**
     * Longer than the worst case of a build (20 s budget plus one slow request).
     */
    private const LOCK_TTL = 120.0;

    private readonly LockFactory $locks;

    public function __construct(
        private readonly CacheItemPoolInterface $cache,
        private readonly SystemConfigService $systemConfig,
        ?LockFactory $locks = null,
        private readonly LoggerInterface $logger = new NullLogger(),
    ) {
        $this->locks = $locks ?? new LockFactory(new InMemoryStore());
    }

    /**
     * Refresh interval in minutes, 5 to 1440 (default 15 when unset or out of range).
     */
    public function intervalMinutes(): int
    {
        $value = $this->systemConfig->getInt(self::INTERVAL_CONFIG_KEY);
        if ($value <= 0) {
            return self::DEFAULT_INTERVAL;
        }

        return max(self::MIN_INTERVAL, min(self::MAX_INTERVAL, $value));
    }

    /**
     * Seconds after which a snapshot counts as missing: twice the refresh interval.
     */
    public function maxAge(): int
    {
        return 2 * $this->intervalMinutes() * 60;
    }

    /**
     * @return array{built_at: int, complete: bool, count: int, fresh: bool}|null null without a snapshot
     */
    public function status(string $scope, ?int $now = null): ?array
    {
        $meta = $this->meta($scope);
        // Meta without its snapshot (or of another build) is not a usable snapshot.
        if ($meta === null || $this->snapshot($scope)['built_at'] !== $meta['built_at']) {
            return null;
        }

        return $meta + ['fresh' => ($now ?? time()) - $meta['built_at'] <= $this->maxAge()];
    }

    /**
     * True when no snapshot exists or the existing one is older than the refresh interval.
     */
    public function isDue(string $scope, ?int $now = null): bool
    {
        $meta = $this->meta($scope);

        // A little slack: the scheduled task runs every five minutes, never skip a due refresh by seconds.
        return $meta === null || ($now ?? time()) - $meta['built_at'] >= $this->intervalMinutes() * 60 - 30;
    }

    /**
     * Looks a video up in a fresh snapshot, deltas first.
     *
     * @return array{found: bool, library: ?string, ready: bool, complete: bool}|null null when there is no
     *                                                                                fresh snapshot (stale counts as missing)
     */
    public function lookup(string $scope, string $uuid, ?int $now = null): ?array
    {
        $meta = $this->meta($scope);
        if ($meta === null || ($now ?? time()) - $meta['built_at'] > $this->maxAge()) {
            return null;
        }
        $delta = $this->delta($scope, $uuid);
        if ($delta !== null && $delta['at'] >= $meta['built_at']) {
            return $delta['deleted']
                ? ['found' => false, 'library' => null, 'ready' => false, 'complete' => true]
                : ['found' => true, 'library' => $delta['library'], 'ready' => $delta['ready'], 'complete' => $meta['complete']];
        }
        $snapshot = $this->snapshot($scope);
        if ($snapshot['built_at'] !== $meta['built_at']) {
            // Meta and snapshot come from different builds (half-written pair): no usable snapshot.
            return null;
        }
        $entry = $snapshot['videos'][$uuid] ?? null;
        if ($entry === null) {
            return ['found' => false, 'library' => null, 'ready' => false, 'complete' => $meta['complete']];
        }

        return [
            'found' => true,
            'library' => $snapshot['libraries'][$entry >> 1] ?? null,
            'ready' => ($entry & 1) === 1,
            'complete' => $meta['complete'],
        ];
    }

    /**
     * Replaces the snapshot. `$builtAt` is the START of the build: deltas written since then still win.
     *
     * @param iterable<array{0: string, 1: string, 2: bool}> $videos [uuid, library id, ready]
     *
     * @return int|null the number of videos, null when the cache refused the snapshot
     */
    public function replace(string $scope, iterable $videos, bool $complete, ?int $builtAt = null): ?int
    {
        $libraries = [];
        $map = [];
        foreach ($videos as [$uuid, $library, $ready]) {
            $libraryIndex = $libraries[$library] ??= \count($libraries);
            $map[$uuid] = ($libraryIndex << 1) | ($ready ? 1 : 0);
        }
        $builtAt ??= time();
        // Snapshot first; only when it is stored the meta (the freshness marker) follows. A meta that does not
        // match the snapshot's build time (a half-written pair) counts as no snapshot.
        $data = $this->cache->getItem($this->key($scope, 'data'));
        $data->set(['built_at' => $builtAt, 'libraries' => array_keys($libraries), 'videos' => $map]);
        if (!$this->cache->save($data)) {
            return null;
        }
        $meta = $this->cache->getItem($this->key($scope, 'meta'));
        $meta->set(['built_at' => $builtAt, 'complete' => $complete, 'count' => \count($map)]);
        if (!$this->cache->save($meta)) {
            return null;
        }
        // Deltas that this build merged are not listed (a cache cannot enumerate keys); they are older than
        // built_at, which lookup() ignores, and expire on their own. A filesystem pool keeps expired files
        // until they are pruned, so every build removes them.
        if ($this->cache instanceof PruneableInterface) {
            $this->cache->prune();
        }

        return \count($map);
    }

    /**
     * Records changed videos as deltas (one entry per uuid), skipping those that did not change. Works without
     * a snapshot: a delta newer than the next build's start is honoured by it.
     *
     * @param list<array{0: string, 1: string, 2: bool}> $videos [uuid, library id, ready]
     */
    public function putMany(string $scope, array $videos, ?int $now = null): void
    {
        $snapshot = null;
        $meta = $this->meta($scope);
        $deltas = [];
        foreach ($videos as [$uuid, $libraryId, $ready]) {
            $delta = $this->delta($scope, $uuid);
            if ($delta !== null && $meta !== null && $delta['at'] < $meta['built_at']) {
                // Superseded by the snapshot: compare against that, or a change back to this value would be dropped.
                $delta = null;
            }
            if ($delta !== null && !$delta['deleted'] && $delta['library'] === $libraryId && $delta['ready'] === $ready) {
                continue;
            }
            if ($delta === null && $meta !== null) {
                $snapshot ??= $this->snapshot($scope);
                $entry = $snapshot['videos'][$uuid] ?? null;
                if ($entry !== null && ($snapshot['libraries'][$entry >> 1] ?? null) === $libraryId && (($entry & 1) === 1) === $ready) {
                    continue;
                }
            }
            $deltas[$uuid] = ['library' => $libraryId, 'ready' => $ready, 'deleted' => false, 'at' => $now ?? time()];
        }
        $this->writeDeltas($scope, $deltas);
    }

    public function put(string $scope, string $uuid, string $libraryId, bool $ready): void
    {
        $this->putMany($scope, [[$uuid, $libraryId, $ready]]);
    }

    public function remove(string $scope, string $uuid, ?int $now = null): void
    {
        $this->writeDeltas($scope, [$uuid => ['library' => null, 'ready' => false, 'deleted' => true, 'at' => $now ?? time()]]);
    }

    /**
     * Marks every video of a library as deleted (the library was deleted): those of the snapshot and the given
     * uuids (videos that exist only as deltas, listed by the caller before the deletion).
     *
     * @param list<string> $uuids
     */
    public function removeLibrary(string $scope, string $libraryId, array $uuids = []): void
    {
        $snapshot = $this->snapshot($scope);
        $libraryIndex = array_search($libraryId, $snapshot['libraries'], true);
        $deltas = [];
        foreach ($uuids as $uuid) {
            $deltas[$uuid] = ['library' => null, 'ready' => false, 'deleted' => true, 'at' => time()];
        }
        if ($libraryIndex !== false) {
            foreach ($snapshot['videos'] as $uuid => $entry) {
                if (($entry >> 1) === $libraryIndex) {
                    $deltas[(string) $uuid] = ['library' => null, 'ready' => false, 'deleted' => true, 'at' => time()];
                }
            }
        }
        $this->writeDeltas($scope, $deltas);
    }

    /**
     * Only one build at a time (platform lock, shared between servers); the lock expires after two minutes, so
     * a crashed build cannot block forever. Only the owner can release it.
     */
    public function acquireLock(string $scope): ?LockInterface
    {
        $lock = $this->locks->createLock('scalecommerce_vo_index_' . $scope, self::LOCK_TTL, false);

        return $lock->acquire(false) ? $lock : null;
    }

    public function releaseLock(?LockInterface $lock): void
    {
        $lock?->release();
    }

    /**
     * True once per day and kind: used to log a recurring problem (truncated build, refused token) once.
     */
    public function claimWarning(string $scope, string $kind): bool
    {
        $item = $this->cache->getItem($this->key($scope, 'warned_' . $kind));
        if ($item->isHit()) {
            return false;
        }
        $item->set(1)->expiresAfter(86400);
        $this->cache->save($item);

        return true;
    }

    /**
     * @return array{built_at: int, complete: bool, count: int}|null
     */
    private function meta(string $scope): ?array
    {
        $item = $this->cache->getItem($this->key($scope, 'meta'));
        $value = $item->isHit() ? $item->get() : null;
        if (!\is_array($value) || !isset($value['built_at'], $value['complete'], $value['count'])) {
            return null;
        }

        return $value;
    }

    /**
     * @return array{built_at: int, libraries: list<string>, videos: array<string, int>}
     */
    private function snapshot(string $scope): array
    {
        $item = $this->cache->getItem($this->key($scope, 'data'));
        $value = $item->isHit() ? $item->get() : null;
        if (!\is_array($value) || !isset($value['libraries'], $value['videos'])) {
            return ['built_at' => -1, 'libraries' => [], 'videos' => []];
        }

        return $value;
    }

    /**
     * @return array{library: ?string, ready: bool, deleted: bool, at: int}|null
     */
    private function delta(string $scope, string $uuid): ?array
    {
        $item = $this->cache->getItem($this->key($scope, 'delta_' . $uuid));
        $value = $item->isHit() ? $item->get() : null;

        return \is_array($value) && isset($value['at']) ? $value : null;
    }

    /**
     * Writes a list of deltas with one commit.
     *
     * @param array<string, array{library: ?string, ready: bool, deleted: bool, at: int}> $deltas by uuid
     */
    private function writeDeltas(string $scope, array $deltas): void
    {
        foreach ($deltas as $uuid => $delta) {
            $item = $this->cache->getItem($this->key($scope, 'delta_' . $uuid));
            $item->set($delta);
            // Superseded by the next build, which starts later; kept as long as a snapshot can be fresh.
            $item->expiresAfter($this->maxAge() + 3600);
            $this->cache->saveDeferred($item);
        }
        if ($deltas !== [] && !$this->cache->commit()) {
            $this->logger->warning('VideoOptimizer ownership index changes could not be stored in the cache.', ['videos' => \count($deltas)]);
        }
    }

    private function key(string $scope, string $part): string
    {
        // Cache keys must not contain reserved characters; uuids are validated by the callers.
        return 'scalecommerce_vo_index_' . $part . '_' . $scope;
    }
}
