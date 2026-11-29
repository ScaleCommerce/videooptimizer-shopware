<?php declare(strict_types=1);

namespace ScaleCommerce\VideoOptimizer\Command;

use ScaleCommerce\VideoOptimizer\Service\VideoOptimizerClient;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/**
 * Builds the ownership index (all videos of the token's organization) or shows its state.
 */
#[AsCommand(name: 'scalecommerce:vo:index', description: 'Builds the VideoOptimizer ownership index (or shows its state with --status)')]
class OwnershipIndexCommand extends Command
{
    public function __construct(private readonly VideoOptimizerClient $client)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('status', null, InputOption::VALUE_NONE, 'Only show the state of the index, do not rebuild it');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);

        if ($input->getOption('status')) {
            $status = $this->client->ownershipIndexStatus();
            if ($status === null) {
                $io->writeln('No ownership index yet. Run scalecommerce:vo:index to build it.');

                return Command::SUCCESS;
            }
            $io->writeln(sprintf('Videos: %d', $status['count']));
            $io->writeln(sprintf('Built at: %s (%d s ago)', date('Y-m-d H:i:s', $status['built_at']), time() - $status['built_at']));
            $io->writeln('Complete: ' . ($status['complete'] ? 'yes' : 'no'));
            $io->writeln('Fresh: ' . ($status['fresh'] ? 'yes' : 'no (older than twice the interval, ignored by the storefront)'));
            $io->writeln('Refresh due: ' . ($this->client->isOwnershipIndexDue() ? 'yes' : 'no'));

            return Command::SUCCESS;
        }

        try {
            $result = $this->client->buildOwnershipIndex();
        } catch (\Throwable $e) {
            $io->error('The ownership index could not be built: ' . $e->getMessage());

            return Command::FAILURE;
        }
        if ($result === null) {
            $io->warning('Another build is running (or the index is not available); nothing done.');

            return Command::FAILURE;
        }
        $io->success(sprintf('Indexed %d videos in %.1f s%s.', $result['count'], $result['seconds'], $result['complete'] ? '' : ' (incomplete: time or page budget reached)'));

        return Command::SUCCESS;
    }
}
