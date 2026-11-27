<?php

namespace Photobooth;

use Photobooth\Utility\FileUtility;
use Photobooth\Utility\ImageUtility;
use Photobooth\Utility\PathUtility;

/**
 * Imports images (e.g. backgrounds) from a connected USB stick on the server side.
 *
 * The browser can't reliably access a USB stick (kiosk mode, missing file dialog,
 * mount point owned by the desktop user), so the stick is detected via lsblk,
 * mounted for www-data via udisksctl (polkit rule from the installer) and the
 * images are copied directly into the target folder.
 *
 * Only images inside a dedicated folder on the stick root are imported
 * (see self::sourceFolders, case-insensitive). Everything else on the stick
 * - especially the "photobooth-pic-sync" folder of the USB sync - is ignored.
 *
 * Used by the admin upload page (manual) and by the udev/systemd triggered
 * console command photobooth:usb:import (automatically when a stick is plugged in).
 */
class UsbImporter
{
    /** Target folders that may be filled from USB */
    public const allowedFolders = [
        'private/images/keyingBackgrounds',
        'private/images/background',
        'private/images/frames',
        'private/images/logo',
        'private/images/placeholder',
        'private/images/cheese',
        'private/images/demo',
    ];

    public const defaultFolder = 'private/images/keyingBackgrounds';

    /** Folder names on the stick root that are imported (lowercase, compared case-insensitive) */
    public const sourceFolders = [
        'hintergruende',
        'hintergründe',
        'hintergrund',
        'backgrounds',
        'background',
    ];

    /** Folders inside the source folder that are never scanned (lowercase) */
    private const ignoredFolders = [
        'system volume information',
        '$recycle.bin',
        'photobooth-pic-sync',
        'deleted',
        'lost+found',
    ];

    private const maxScanDepth = 3;

    /** Written while an import is running. sync-to-drive.js pauses while it exists. */
    public const pidFile = 'var/run/usbimport.pid';
    private const lockFile = 'var/run/usbimport.lock';

    private Logger\NamedLogger $logger;

    /** Devices this instance mounted itself and must unmount again */
    private array $mountedByUs = [];

    /** @var resource|null */
    private $lockHandle = null;

    public function __construct(Logger\NamedLogger $logger)
    {
        $this->logger = $logger;
    }

    public static function isSupported(): bool
    {
        return PHP_OS_FAMILY === 'Linux';
    }

    /**
     * Lists the images found on the connected USB sticks without copying anything.
     */
    public function scan(?string $device = null): array
    {
        if (!$this->acquireLock()) {
            return $this->error('usb_import_busy');
        }

        try {
            $result = $this->collect($device);
        } finally {
            $this->unmountAll();
            $this->releaseLock();
        }

        if ($result['success']) {
            $result['drives'] = $result['publicDrives'];
            unset($result['publicDrives']);
        }

        return $result;
    }

    /**
     * Copies all images found in the source folders of the connected USB sticks into the target folder.
     *
     * @param string|null $device Only handle this block device (e.g. /dev/sda1), null = all USB sticks
     */
    public function import(string $folderName, ?string $device = null): array
    {
        if (!in_array($folderName, self::allowedFolders, true)) {
            return $this->error('usb_import_folder_invalid');
        }

        $targetPath = PathUtility::getAbsolutePath($folderName);
        try {
            FileUtility::createDirectory($targetPath);
        } catch (\Throwable $e) {
            $this->logger->error('USB import: ' . $e->getMessage());
        }
        if (!is_writable($targetPath)) {
            return $this->error('upload_unable_to_write_folder');
        }

        if (!$this->acquireLock()) {
            return $this->error('usb_import_busy');
        }

        try {
            return $this->doImport($folderName, $targetPath, $device);
        } finally {
            $this->unmountAll();
            $this->releaseLock();
        }
    }

    private function doImport(string $folderName, string $targetPath, ?string $device): array
    {
        $result = $this->collect($device);
        if (!$result['success']) {
            return $result;
        }

        $imported = [];
        $skipped = [];
        $failed = [];

        foreach ($result['drives'] as $drive) {
            foreach ($drive['files'] as $file) {
                $sourceFile = $file['path'];
                $targetName = $this->sanitizeFileName(basename($sourceFile));
                $targetFile = $targetPath . '/' . $targetName;

                if (file_exists($targetFile)) {
                    if (filesize($targetFile) === filesize($sourceFile)) {
                        $skipped[] = $targetName;
                        continue;
                    }
                    $targetName = $this->uniqueFileName($targetPath, $targetName);
                    $targetFile = $targetPath . '/' . $targetName;
                }

                if (@copy($sourceFile, $targetFile)) {
                    @chmod($targetFile, 0644);
                    $imported[] = $targetName;
                    $this->logger->debug('USB import: copied', [$sourceFile, $targetFile]);
                } else {
                    $failed[basename($sourceFile)] = 'usb_import_copy_failed';
                    $this->logger->error('USB import: copy failed', [$sourceFile, $targetFile]);
                }
            }
        }

        return [
            'success' => count($failed) === 0,
            'message' => count($imported) > 0 ? 'usb_import_success' : 'usb_import_nothing_new',
            'folder' => $folderName,
            'drives' => $result['publicDrives'],
            'imported' => $imported,
            'skipped' => $skipped,
            'failed' => $failed,
        ];
    }

    /**
     * Detects and mounts the USB partitions and collects the images in their source folders.
     */
    private function collect(?string $onlyDevice): array
    {
        if (!self::isSupported()) {
            return $this->error('usb_import_unsupported');
        }

        try {
            $partitions = $this->findUsbPartitions($onlyDevice);
        } catch (\Throwable $e) {
            $this->logger->error('USB import: ' . $e->getMessage());
            return $this->error('usb_import_lsblk_failed');
        }

        if (count($partitions) === 0) {
            return $this->error('usb_import_no_drive');
        }

        $drives = [];
        $mountErrors = [];
        foreach ($partitions as $partition) {
            $mountPoint = $this->ensureReadableMount($partition);
            if ($mountPoint === null) {
                $mountErrors[] = $partition['path'];
                continue;
            }

            $files = [];
            $sourceDir = $this->findSourceDirectory($mountPoint);
            if ($sourceDir !== null) {
                $this->scanDirectory($sourceDir, 0, $files);
            }

            $drives[] = [
                'device' => $partition['path'],
                'label' => $partition['label'] ?: basename($partition['path']),
                'mountpoint' => $mountPoint,
                'source' => $sourceDir,
                'files' => array_map(fn ($f) => ['path' => $f, 'name' => basename($f)], $files),
            ];
        }

        if (count($drives) === 0) {
            return $this->error('usb_import_mount_failed', ['devices' => $mountErrors]);
        }

        $publicDrives = $this->publicDrives($drives);

        if (count(array_filter($drives, fn ($d) => $d['source'] !== null)) === 0) {
            return $this->error('usb_import_no_folder', ['drives' => $publicDrives]);
        }

        $total = array_sum(array_map(fn ($d) => count($d['files']), $drives));
        if ($total === 0) {
            return $this->error('usb_import_no_images', ['drives' => $publicDrives]);
        }

        return [
            'success' => true,
            'message' => '',
            'drives' => $drives,
            'publicDrives' => $publicDrives,
            'total' => $total,
        ];
    }

    /**
     * Returns all partitions with a filesystem that belong to a USB device.
     */
    private function findUsbPartitions(?string $onlyDevice): array
    {
        $partitions = [];

        // Right after plug-in the filesystem may not be probed yet - retry a few times.
        for ($try = 0; $try < 10; $try++) {
            $partitions = $this->readUsbPartitions();
            if ($onlyDevice !== null) {
                $partitions = array_values(array_filter($partitions, fn ($p) => $p['path'] === $onlyDevice));
            }
            if (count($partitions) > 0 || $onlyDevice === null) {
                break;
            }
            sleep(1);
        }

        $this->logger->debug('USB import: partitions', $partitions);

        return $partitions;
    }

    private function readUsbPartitions(): array
    {
        $output = [];
        $exitCode = 0;
        exec('LC_ALL=C lsblk -J -l -b -o NAME,PATH,LABEL,FSTYPE,MOUNTPOINT,TYPE,TRAN,SUBSYSTEMS,PKNAME 2>/dev/null', $output, $exitCode);
        if ($exitCode !== 0) {
            throw new \RuntimeException('lsblk failed with exit code ' . $exitCode);
        }

        $json = json_decode(implode("\n", $output), true);
        if (!is_array($json) || !isset($json['blockdevices'])) {
            throw new \RuntimeException('lsblk returned invalid JSON');
        }

        // Disks connected via USB (transport is only set on the disk itself)
        $usbDisks = [];
        foreach ($json['blockdevices'] as $dev) {
            if (($dev['tran'] ?? '') === 'usb') {
                $usbDisks[$dev['name']] = true;
            }
        }

        $partitions = [];
        foreach ($json['blockdevices'] as $dev) {
            if (empty($dev['fstype']) || in_array($dev['fstype'], ['swap', 'crypto_LUKS', 'LVM2_member'], true)) {
                continue;
            }
            $isUsb = isset($usbDisks[$dev['name']])
                || isset($usbDisks[$dev['pkname'] ?? ''])
                || str_contains((string)($dev['subsystems'] ?? ''), 'usb');
            if (!$isUsb) {
                continue;
            }
            $partitions[] = [
                'path' => $dev['path'] ?? ('/dev/' . $dev['name']),
                'label' => (string)($dev['label'] ?? ''),
                'mountpoint' => (string)($dev['mountpoint'] ?? ''),
            ];
        }

        return $partitions;
    }

    /**
     * Makes sure the partition is mounted somewhere www-data can read.
     *
     * An existing readable mount (e.g. by the USB sync) is reused and never unmounted.
     * A stick auto-mounted by the desktop user (/media/<user>/...) is usually
     * not accessible for the webserver, so it gets re-mounted via udisksctl.
     */
    private function ensureReadableMount(array $partition): ?string
    {
        $device = escapeshellarg($partition['path']);
        $mountPoint = $partition['mountpoint'];

        if ($mountPoint !== '' && is_dir($mountPoint) && is_readable($mountPoint)) {
            return $mountPoint;
        }

        if ($mountPoint !== '') {
            $this->logger->debug('USB import: mount point not readable, re-mounting', [$mountPoint]);
            $this->run('udisksctl unmount --no-user-interaction -b ' . $device);
        }

        [$exitCode, $output] = $this->run('udisksctl mount --no-user-interaction -o ro -b ' . $device);
        if ($exitCode !== 0) {
            // some filesystems/udisks versions reject "-o ro", try default options
            [$exitCode, $output] = $this->run('udisksctl mount --no-user-interaction -b ' . $device);
        }
        if ($exitCode !== 0) {
            $this->logger->error('USB import: mount failed', [$partition['path'], $output]);
            return null;
        }

        // Output: "Mounted /dev/sda1 at /media/www-data/STICK"
        if (!preg_match('/ at (.+?)\.?$/', trim($output), $matches)) {
            $this->logger->error('USB import: unable to parse mount output', [$output]);
            return null;
        }

        $mountPoint = $matches[1];
        $this->mountedByUs[] = $partition['path'];

        return is_readable($mountPoint) ? $mountPoint : null;
    }

    private function unmountAll(): void
    {
        foreach ($this->mountedByUs as $device) {
            $this->run('udisksctl unmount --no-user-interaction -b ' . escapeshellarg($device));
        }
        $this->mountedByUs = [];
    }

    /**
     * Returns the dedicated source folder (e.g. "Hintergruende") on the stick root, or null.
     */
    private function findSourceDirectory(string $mountPoint): ?string
    {
        $entries = @scandir($mountPoint) ?: [];
        foreach ($entries as $entry) {
            if (in_array(mb_strtolower($entry), self::sourceFolders, true) && is_dir($mountPoint . '/' . $entry)) {
                return $mountPoint . '/' . $entry;
            }
        }

        return null;
    }

    private function scanDirectory(string $dir, int $depth, array &$files): void
    {
        $entries = @scandir($dir);
        if ($entries === false) {
            return;
        }

        foreach ($entries as $entry) {
            // skip ".", "..", hidden files and macOS resource forks ("._foo.jpg")
            if ($entry === '' || $entry[0] === '.') {
                continue;
            }
            $path = $dir . '/' . $entry;

            if (is_dir($path)) {
                if ($depth < self::maxScanDepth && !in_array(mb_strtolower($entry), self::ignoredFolders, true)) {
                    $this->scanDirectory($path, $depth + 1, $files);
                }
                continue;
            }

            if (!is_file($path) || !is_readable($path)) {
                continue;
            }

            $extension = strtolower(pathinfo($entry, PATHINFO_EXTENSION));
            if (!in_array($extension, ImageUtility::supportedFileExtensionsSelect, true)) {
                continue;
            }

            $mime = @mime_content_type($path);
            if ($mime !== false && !in_array($mime, ImageUtility::supportedMimeTypesSelect, true)) {
                continue;
            }

            $files[] = $path;
        }
    }

    /**
     * Serializes imports (one stick can trigger several partition events) and
     * writes the pid file that tells sync-to-drive.js to pause.
     */
    private function acquireLock(): bool
    {
        $handle = @fopen(PathUtility::getAbsolutePath(self::lockFile), 'c');
        if ($handle === false) {
            $this->logger->error('USB import: unable to open lock file');
            return false;
        }

        // wait max. 60s for a running import to finish
        $waited = 0;
        while (!flock($handle, LOCK_EX | LOCK_NB)) {
            if ($waited >= 60) {
                fclose($handle);
                return false;
            }
            sleep(1);
            $waited++;
        }

        $this->lockHandle = $handle;
        @file_put_contents(PathUtility::getAbsolutePath(self::pidFile), (string)getmypid());

        return true;
    }

    private function releaseLock(): void
    {
        @unlink(PathUtility::getAbsolutePath(self::pidFile));
        if ($this->lockHandle !== null) {
            flock($this->lockHandle, LOCK_UN);
            fclose($this->lockHandle);
            $this->lockHandle = null;
        }
    }

    private function sanitizeFileName(string $fileName): string
    {
        $fileName = preg_replace('/\s+/', '_', $fileName);
        return preg_replace('/[^A-Za-z0-9._\-äöüÄÖÜß]/u', '', $fileName) ?: ('usb_' . time() . '.jpg');
    }

    private function uniqueFileName(string $dir, string $fileName): string
    {
        $name = pathinfo($fileName, PATHINFO_FILENAME);
        $extension = pathinfo($fileName, PATHINFO_EXTENSION);
        $i = 1;
        do {
            $candidate = $name . '_' . $i . '.' . $extension;
            $i++;
        } while (file_exists($dir . '/' . $candidate));

        return $candidate;
    }

    private function publicDrives(array $drives): array
    {
        return array_map(fn ($d) => [
            'label' => $d['label'],
            'device' => $d['device'],
            'folder' => $d['source'] !== null ? basename($d['source']) : null,
            'count' => count($d['files']),
            'files' => array_column($d['files'], 'name'),
        ], $drives);
    }

    /**
     * @return array{0:int,1:string}
     */
    private function run(string $command): array
    {
        $output = [];
        $exitCode = 0;
        exec('LC_ALL=C ' . $command . ' 2>&1', $output, $exitCode);
        $this->logger->debug('USB import: ' . $command, ['exit' => $exitCode, 'output' => $output]);

        return [$exitCode, implode("\n", $output)];
    }

    private function error(string $message, array $extra = []): array
    {
        return array_merge([
            'success' => false,
            'message' => $message,
            'drives' => [],
            'imported' => [],
            'skipped' => [],
            'failed' => [],
        ], $extra);
    }
}
