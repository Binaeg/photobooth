<?php

declare(strict_types=1);

namespace Photobooth\Command;

use Photobooth\Service\LoggerService;
use Photobooth\UsbImporter;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Triggered once per plugged-in USB partition by the udev rule
 * /etc/udev/rules.d/99-photobooth-usb-import.rules via
 * photobooth-usb-import@.service (both installed by install-photobooth.sh).
 */
#[AsCommand(name: 'photobooth:usb:import', description: 'Imports images from the background folder of a USB stick')]
class UsbImportCommand extends Command
{
    protected function configure()
    {
        $this
            ->addArgument('device', InputArgument::OPTIONAL, 'Block device, e.g. /dev/sda1 (default: all USB sticks)')
            ->addOption('folder', 'f', InputOption::VALUE_REQUIRED, 'Target folder', UsbImporter::defaultFolder)
            ->addOption('dry-run', null, InputOption::VALUE_NONE, 'Only list the images that would be imported');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $loggerService = LoggerService::getInstance();
        $loggerService->addLogger('usbimport');
        $logger = $loggerService->getLogger('usbimport');

        $device = $input->getArgument('device');
        $device = is_string($device) && $device !== '' ? $device : null;
        $folder = (string)$input->getOption('folder');

        $importer = new UsbImporter($logger);
        $result = $input->getOption('dry-run') ? $importer->scan($device) : $importer->import($folder, $device);

        $logger->info('USB import finished', [
            'device' => $device,
            'message' => $result['message'],
            'imported' => $result['imported'] ?? [],
            'skipped' => count($result['skipped'] ?? []),
            'failed' => $result['failed'] ?? [],
        ]);
        $output->writeln((string)json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        // "no folder" / "no images" is a normal case (e.g. a pure sync stick), not an error
        $expected = ['usb_import_no_folder', 'usb_import_no_images', 'usb_import_nothing_new', 'usb_import_success'];

        return $result['success'] || in_array($result['message'], $expected, true) ? Command::SUCCESS : Command::FAILURE;
    }
}
