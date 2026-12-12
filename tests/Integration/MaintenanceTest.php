<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Services\Installer;
use ChalkNorris\Services\Maintenance;
use ChalkNorris\Services\Settings;
use ChalkNorris\Tests\DatabaseTestCase;

final class MaintenanceTest extends DatabaseTestCase
{
    public function testAutomaticCleanupRunsOncePerInterval(): void
    {
        Database::run("DELETE FROM settings WHERE `key` = 'cleanup_last_run'");
        Settings::flush();
        $this->assertTrue(Maintenance::runIfDue(), 'erster Lauf ohne Eintrag');
        $this->assertFalse(Maintenance::runIfDue(), 'zweiter Lauf direkt danach');
        Database::run("UPDATE settings SET value = ? WHERE `key` = 'cleanup_last_run'", [(string) (time() - 90000)]);
        $this->assertTrue(Maintenance::runIfDue(), 'nach über 24 h wieder fällig');
    }

    public function testCleanupDeletesOnlyExpiredAccounts(): void
    {
        $old = Database::insert('users', ['name' => 'Alt', 'email' => 'alt@example.de', 'password_hash' => 'x', 'status' => 'pending_email']);
        $new = Database::insert('users', ['name' => 'Neu', 'email' => 'neu@example.de', 'password_hash' => 'x', 'status' => 'pending_email']);
        Database::run('UPDATE users SET updated_at = NOW() - INTERVAL 40 DAY WHERE id = ?', [$old]);
        $report = Maintenance::cleanup();
        $this->assertSame(1, $report['Unbestätigte/abgelehnte Konten']);
        $this->assertNull(Database::one('SELECT id FROM users WHERE id = ?', [$old]));
        $this->assertNotNull(Database::one('SELECT id FROM users WHERE id = ?', [$new]));
    }

    public function testCronTokenIsStable(): void
    {
        $t = Maintenance::cronToken();
        $this->assertMatchesRegularExpression('/^[a-f0-9]{32}$/', $t);
        Settings::flush();
        $this->assertSame($t, Maintenance::cronToken());
    }

    public function testGeneratedConfigIsValidPhp(): void
    {
        $cfg = Installer::buildConfig(
            ['host' => 'localhost', 'port' => 3306, 'name' => 'cn', 'user' => 'u', 'password' => "pa'ss\\wort"],
            ['transport' => 'smtp', 'host' => 'smtp.example.de', 'port' => 465, 'encryption' => 'ssl', 'from' => 'a@example.de'],
            'https://tafel.example.de/'
        );
        $file = sys_get_temp_dir() . '/cn-config-' . bin2hex(random_bytes(4)) . '.php';
        file_put_contents($file, Installer::configPhp($cfg));
        $loaded = require $file;
        unlink($file);
        $this->assertSame("pa'ss\\wort", $loaded['db']['password']);
        $this->assertSame('https://tafel.example.de', $loaded['base_url']);
        $this->assertTrue($loaded['cookie_secure']);
        $this->assertSame('ssl', $loaded['mail']['encryption']);
        $this->assertSame(64, strlen($loaded['app_secret']));
    }
}
