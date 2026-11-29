<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\ScheduledTask;

use Psr\Log\LoggerInterface;
use ScaleCommerce\VideoOptimizer\Service\Exception\MissingApiTokenException;
use ScaleCommerce\VideoOptimizer\Service\Exception\VideoOptimizerApiException;
use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Shopware\Core\Framework\DataAbstractionLayer\EntityRepository;
use Shopware\Core\Framework\MessageQueue\ScheduledTask\ScheduledTaskHandler;

class RefreshOwnershipIndexTaskHandler extends ScheduledTaskHandler
{
    public function __construct(
        EntityRepository $scheduledTaskRepository,
        LoggerInterface $exceptionLogger,
        private readonly VideoOptimizerClient $client,
        private readonly LoggerInterface $logger,
    ) {
        parent::__construct($scheduledTaskRepository, $exceptionLogger);
    }

    public function run(): void
    {
        if (!$this->client->isOwnershipIndexDue()) {
            return;
        }
        try {
            $this->client->buildOwnershipIndex();
        } catch (MissingApiTokenException) {
            // Not configured yet: nothing to refresh, nothing to report.
        } catch (\Throwable $e) {
            // The previous snapshot stays. A token without `library:view` fails every run: log that once a day.
            $forbidden = $e instanceof VideoOptimizerApiException && $e->getStatusCode() === 403;
            if (!$forbidden || $this->client->claimIndexWarning('forbidden')) {
                $this->logger->warning('VideoOptimizer ownership index could not be refreshed' . ($forbidden ? ' (the API token needs the library:view permission).' : '.'), ['error' => $e->getMessage()]);
            }
        }
    }
}
