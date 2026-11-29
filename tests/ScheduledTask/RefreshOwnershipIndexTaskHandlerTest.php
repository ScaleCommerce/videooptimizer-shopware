<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Tests\ScheduledTask;

use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;
use ScaleCommerce\VideoOptimizer\ScheduledTask\RefreshOwnershipIndexTaskHandler;
use ScaleCommerce\VideoOptimizer\Service\Exception\MissingApiTokenException;
use ScaleCommerce\VideoOptimizer\Service\Exception\VideoOptimizerApiException;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\Framework\DataAbstractionLayer\EntityRepository;

class RefreshOwnershipIndexTaskHandlerTest extends TestCase
{
    private function handler(VideoOptimizerClient $client, LoggerInterface $logger): RefreshOwnershipIndexTaskHandler
    {
        return new RefreshOwnershipIndexTaskHandler($this->createStub(EntityRepository::class), $this->createStub(LoggerInterface::class), $client, $logger);
    }

    public function testNothingHappensWhileTheIndexIsFresh(): void
    {
        $client = $this->createMock(VideoOptimizerClient::class);
        $client->method('isOwnershipIndexDue')->willReturn(false);
        $client->expects(static::never())->method('buildOwnershipIndex');

        $this->handler($client, $this->createStub(LoggerInterface::class))->run();
    }

    public function testAMissingTokenIsSkippedSilently(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('isOwnershipIndexDue')->willReturn(true);
        $client->method('buildOwnershipIndex')->willThrowException(new MissingApiTokenException());
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects(static::never())->method('warning');

        $this->handler($client, $logger)->run();
    }

    public function testARefusedTokenIsLoggedOncePerDay(): void
    {
        $client = $this->createStub(VideoOptimizerClient::class);
        $client->method('isOwnershipIndexDue')->willReturn(true);
        $client->method('buildOwnershipIndex')->willThrowException(new VideoOptimizerApiException(403, 'Forbidden'));
        $client->method('claimIndexWarning')->willReturnOnConsecutiveCalls(true, false);
        $logger = $this->createMock(LoggerInterface::class);
        $logger->expects(static::once())->method('warning');
        $handler = $this->handler($client, $logger);

        $handler->run();
        $handler->run();
    }
}
