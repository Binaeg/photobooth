<?php

namespace Photobooth\Service;

use Photobooth\Enum\FolderEnum;
use Photobooth\Environment;
use Photobooth\Utility\PathUtility;

class PrintManagerService
{
    /**
     * Path to the print database file.
     */
    public string $printDb = '';

    /**
     * Path to the print counter file.
     */
    public string $printCounter = '';

    /**
     * Path to the print lock file.
     */
    public string $printLockFile = '';

    public function __construct()
    {
        $this->printDb = FolderEnum::DATA->absolute() . DIRECTORY_SEPARATOR . 'printed.csv';
        $this->printCounter = FolderEnum::DATA->absolute() . DIRECTORY_SEPARATOR . 'print.count';
        $this->printLockFile = FolderEnum::DATA->absolute() . DIRECTORY_SEPARATOR . 'print.lock';
    }

    /**
     * Add a new entry to the print database.
     *
     * @param string $filename The filename associated with the print.
     * @param string $uniquename The unique name associated with the print.
     */
    public function addToPrintDb(string $filename, string $uniquename): bool
    {
        try {
            $csvData = [];
            $csvData[] = date('Y-m-d');
            $csvData[] = date('H:i:s');
            $csvData[] = $filename;
            $csvData[] = $uniquename;
            $handle = fopen($this->printDb, 'a');
            if (!$handle) {
                throw new \Exception('Failed to open print database.');
            }
            if (fputcsv($handle, $csvData, ',', '"', '\\') === false) {
                throw new \Exception('Failed to write to print database.');
            }
            fclose($handle);
            return true;
        } catch (\Exception $e) {
            return false;
        }
    }

    /**
     * Get the total count of prints from the print database.
     */
    public function getPrintCountFromDB(): ?int
    {
        try {
            if (file_exists($this->printDb) && is_readable($this->printDb)) {
                $handle = fopen($this->printDb, 'r');
                if (!$handle) {
                    throw new \Exception('Failed to open print database.');
                }
                $linecount = 0;
                while (!feof($handle)) {
                    $line = (string) fgets($handle, 4096);
                    $linecount += substr_count($line, PHP_EOL);
                }
                fclose($handle);
                return $linecount;
            }
            return intval(0);
        } catch (\Exception $e) {
            return null;
        }
    }

    /**
     * Get the total count of prints from either the print counter file or the print database.
     */
    public function getPrintCountFromCounter(): ?int
    {
        try {
            if (file_exists($this->printCounter)) {
                $counterContent = file_get_contents($this->printCounter);
                if ($counterContent === false) {
                    throw new \Exception('Failed to read print counter.');
                }
                return (int) $counterContent;
            }
        } catch (\Exception $e) {
            // do nothing
        }

        return $this->getPrintCountFromDB();
    }

    /**
     * Check if printing is currently locked.
     */
    public function isPrintLocked(): bool
    {
        return file_exists($this->printLockFile);
    }

    /**
     * Lock the printing system.
     */
    public function lockPrint(): bool
    {
        try {
            $handle = fopen($this->printLockFile, 'w');
            if (!$handle) {
                throw new \Exception('Failed to lock print.');
            }
            fclose($handle);
            return true;
        } catch (\Exception $e) {
            return false;
        }
    }

    /**
     * Unlock the printing system.
     */
    public function unlockPrint(): bool
    {
        try {
            if (file_exists($this->printLockFile) && unlink($this->printLockFile)) {
                return true;
            }
            throw new \Exception('Failed to unlock printing.');
        } catch (\Exception $e) {
            return false;
        }
    }

    /**
     * Get the number of jobs currently waiting in the CUPS print queue.
     * A non-zero count usually means the printer is stuck (e.g. out of paper).
     */
    public function getPrintQueueJobCount(): int
    {
        if (!Environment::isLinux()) {
            return 0;
        }

        $output = [];
        $returnValue = 0;
        exec('lpstat -o 2>/dev/null', $output, $returnValue);

        return count($output);
    }

    /**
     * Exit code of scripts/paperemptyrestore/check_print_allowed.sh for "paper roll empty".
     */
    public const PAPER_EMPTY_EXIT_CODE = 10;

    /**
     * Check the printer's media level right before a job is sent to CUPS.
     *
     * Runs scripts/paperemptyrestore/check_print_allowed.sh, which reads the
     * CUPS marker attributes via IPP (no direct USB access).
     *
     * @param string $printCommand The configured print command, used to find the queue name (lp -d / lpr -P).
     *
     * @return string|null The message for the guest if the roll is empty, null if printing may go ahead.
     *                     Unknown media levels and any failure of the check return null: when in doubt, print.
     */
    public function getPaperEmptyMessage(string $printCommand): ?string
    {
        if (!Environment::isLinux()) {
            return null;
        }

        $script = PathUtility::getAbsolutePath('scripts/paperemptyrestore/check_print_allowed.sh');
        if (!is_file($script)) {
            return null;
        }

        $cmd = 'bash ' . escapeshellarg($script);
        if (preg_match('/(?:^|\s)-[dP]\s*([^\s\'"]+)/', $printCommand, $matches)) {
            $cmd .= ' ' . escapeshellarg($matches[1]);
        }

        $output = [];
        $returnValue = 0;
        exec($cmd . ' 2>/dev/null', $output, $returnValue);

        if ($returnValue !== self::PAPER_EMPTY_EXIT_CODE) {
            return null;
        }

        $message = trim(implode(' ', $output));

        return $message !== '' ? $message : 'Das Papier ist leer, bitte Rolle wechseln. Die Fotobox kann weiter genutzt werden.';
    }

    /**
     * Remove the print database file.
     */
    public function removePrintDb(): bool
    {
        try {
            if (file_exists($this->printDb) && unlink($this->printDb)) {
                return true;
            }
            throw new \Exception('Failed to remove print database.');
        } catch (\Exception $e) {
            return false;
        }
    }

    /**
     * Remove the print counter file.
     */
    public function removePrintCounter(): bool
    {
        try {
            if (file_exists($this->printCounter) && unlink($this->printCounter)) {
                return true;
            }
            throw new \Exception('Failed to remove print counter.');
        } catch (\Exception $e) {
            return false;
        }
    }

    /**
     * Reset the print system by removing the print database, unlocking print, and removing the print counter.
     */
    public function resetPrint(): void
    {
        try {
            $this->removePrintDb();
            $this->unlockPrint();
            $this->removePrintCounter();
        } catch (\Exception $e) {
            return;
        }
    }

    public static function getInstance(): self
    {
        if (!isset($GLOBALS[self::class])) {
            $GLOBALS[self::class] = new self();
        }

        return $GLOBALS[self::class];
    }
}
