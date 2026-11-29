<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\ScheduledTask;

use Shopware\Core\Framework\MessageQueue\ScheduledTask\ScheduledTask;

/**
 * Runs every five minutes (the smallest refresh interval); the handler only rebuilds the ownership
 * index when it is older than the interval from the plugin settings.
 */
class RefreshOwnershipIndexTask extends ScheduledTask
{
    public static function getTaskName(): string
    {
        return 'scalecommerce_vo.refresh_ownership_index';
    }

    public static function getDefaultInterval(): int
    {
        return 300;
    }
}
