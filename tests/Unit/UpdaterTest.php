<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Unit;

use ChalkNorris\Core\HttpException;
use ChalkNorris\Services\Updater;
use PHPUnit\Framework\TestCase;

/** Installiert Pakete in ein temporäres Verzeichnis – nie in die echte Installation. */
final class UpdaterTest extends TestCase
{
    private string $root;

    protected function setUp(): void
    {
        $this->root = CN_ROOT . '/storage/tmp/updtest-' . bin2hex(random_bytes(4));
        mkdir($this->root . '/config', 0775, true);
        mkdir($this->root . '/storage', 0775, true);
        mkdir($this->root . '/app', 0775, true);
        file_put_contents($this->root . '/config/config.php', '<?php return ["geheim" => 1];');
        file_put_contents($this->root . '/app/bootstrap.php', 'ALT');
        Updater::$root = $this->root;
    }

    protected function tearDown(): void
    {
        Updater::$root = CN_ROOT;
        $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($this->root, \FilesystemIterator::SKIP_DOTS), \RecursiveIteratorIterator::CHILD_FIRST);
        foreach ($it as $f) {
            $f->isDir() ? rmdir((string) $f) : unlink((string) $f);
        }
        rmdir($this->root);
    }

    /** Paket aus dem echten Code bauen, wie es GitHub als Quellcode-ZIP liefert. */
    private function package(string $version, array $extra = [], array $skip = []): string
    {
        $path = $this->root . '/../pkg-' . bin2hex(random_bytes(4)) . '.zip';
        $zip = new \ZipArchive();
        $zip->open($path, \ZipArchive::CREATE);
        $prefix = 'konto-chalknorris-1a2b3c4/';
        $zip->addFromString($prefix . 'VERSION', $version . "\n");
        foreach (['app', 'migrations', 'public/assets/js/core'] as $dir) {
            $it = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(CN_ROOT . '/' . $dir, \FilesystemIterator::SKIP_DOTS));
            foreach ($it as $f) {
                $rel = substr((string) $f, strlen(CN_ROOT) + 1);
                if (!in_array($rel, $skip, true)) {
                    $zip->addFile((string) $f, $prefix . $rel);
                }
            }
        }
        $zip->addFile(CN_ROOT . '/public/index.php', $prefix . 'public/index.php');
        foreach ($extra as $name => $content) {
            $zip->addFromString(str_starts_with($name, '/') ? substr($name, 1) : $prefix . $name, $content);
        }
        $zip->close();
        return $path;
    }

    public function testInstallsProgramFilesButNeverConfigOrStorage(): void
    {
        $pkg = $this->package('99.0.0', [
            'config/config.php' => 'ÜBERSCHRIEBEN',
            'storage/uploads/x.php' => 'nein',
            'tests/evil.php' => 'nein',
            '/../evil.php' => 'nein',
        ]);
        $r = Updater::applyZip($pkg);
        unlink($pkg);

        $this->assertSame('99.0.0', $r['version']);
        $this->assertStringContainsString('CN_VERSION', (string) file_get_contents($this->root . '/app/bootstrap.php'));
        $this->assertSame('<?php return ["geheim" => 1];', file_get_contents($this->root . '/config/config.php'));
        $this->assertFileDoesNotExist($this->root . '/storage/uploads/x.php');
        $this->assertFileDoesNotExist($this->root . '/tests/evil.php');
        $this->assertFileExists($this->root . '/public/index.php');
        // Backup enthält die alte Fassung
        $backups = Updater::backups();
        $this->assertCount(1, $backups);
        $zip = new \ZipArchive();
        $zip->open($this->root . '/storage/backups/' . $backups[0]['name']);
        $this->assertSame('ALT', $zip->getFromName('app/bootstrap.php'));
        $zip->close();
    }

    public function testRejectsOlderIncompleteAndForeignPackages(): void
    {
        $cases = [
            [$this->package('0.0.1'), 409],
            [$this->package('99.0.0', [], ['app/Services/Updater.php']), 422],
            [$this->package('kaputt'), 422],
        ];
        foreach ($cases as [$pkg, $status]) {
            try {
                Updater::applyZip($pkg);
                $this->fail('Paket hätte abgelehnt werden müssen');
            } catch (HttpException $e) {
                $this->assertSame($status, $e->status, $e->getMessage());
            } finally {
                unlink($pkg);
            }
        }
        // Nichts wurde angefasst
        $this->assertSame('ALT', file_get_contents($this->root . '/app/bootstrap.php'));
        $this->assertSame([], Updater::backups());
    }

    public function testAllowedPaths(): void
    {
        $this->assertTrue(Updater::allowed('app/Services/Updater.php'));
        $this->assertTrue(Updater::allowed('config/config.example.php'));
        $this->assertFalse(Updater::allowed('config/config.php'));
        $this->assertFalse(Updater::allowed('storage/logs/mail.log'));
        $this->assertFalse(Updater::allowed('app/../config/config.php'));
        $this->assertFalse(Updater::allowed('.git/config'));
        $this->assertFalse(Updater::allowed('/etc/passwd'));
    }
}
