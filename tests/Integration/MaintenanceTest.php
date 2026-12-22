<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\AuditLog;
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

    public function testAuditLogKeepsTwelveMonthsAndForgetsDeletedAccounts(): void
    {
        $old = Database::insert('audit_log', ['action' => 'test.old']);
        Database::run('UPDATE audit_log SET created_at = NOW() - INTERVAL 13 MONTH WHERE id = ?', [$old]);
        $recent = Database::insert('audit_log', ['action' => 'test.recent']);

        $gone = Database::insert('users', ['name' => 'Weg', 'email' => 'weg@example.de', 'password_hash' => 'x', 'status' => 'rejected']);
        $kept = Database::insert('users', ['name' => 'Da', 'email' => 'da@example.de', 'password_hash' => 'x', 'status' => 'active']);
        AuditLog::log(null, 'admin.user_rejected', 'user', $gone, ['email' => 'weg@example.de', 'reason' => 'kein Kollegium']);
        AuditLog::log(null, 'admin.user_approved', 'user', $kept, ['email' => 'da@example.de']);
        Database::run('DELETE FROM users WHERE id = ?', [$gone]);

        $report = Maintenance::cleanup();
        $this->assertGreaterThanOrEqual(1, $report['Aktionsprotokoll: ältere Einträge']);
        $this->assertNull(Database::one('SELECT id FROM audit_log WHERE id = ?', [$old]));
        $this->assertNotNull(Database::one('SELECT id FROM audit_log WHERE id = ?', [$recent]));

        $goneDetails = Database::one("SELECT details FROM audit_log WHERE target_id = ? AND action = 'admin.user_rejected'", [$gone]);
        $this->assertStringNotContainsString('weg@example.de', (string) $goneDetails['details']);
        $this->assertStringNotContainsString('kein Kollegium', (string) $goneDetails['details']);
        $keptDetails = Database::one("SELECT details FROM audit_log WHERE target_id = ? AND action = 'admin.user_approved'", [$kept]);
        $this->assertStringContainsString('da@example.de', (string) $keptDetails['details']);
    }

    public function testDeletingAccountRemovesEmailFromAuditLog(): void
    {
        $id = Database::insert('users', ['name' => 'Lehrkraft', 'email' => 'lk@example.de', 'password_hash' => 'x', 'status' => 'active']);
        AuditLog::log(null, 'admin.user_approved', 'user', $id, ['email' => 'lk@example.de']);
        AccountService::delete($id, $id);
        $rows = Database::all("SELECT details FROM audit_log WHERE target_type = 'user' AND target_id = ?", [$id]);
        $this->assertNotEmpty($rows);
        foreach ($rows as $r) {
            $this->assertStringNotContainsString('lk@example.de', (string) $r['details']);
        }
    }

    public function testLogFilesAreRotatedEveryThirtyDays(): void
    {
        $dir = sys_get_temp_dir() . '/cn-logs-' . bin2hex(random_bytes(4));
        mkdir($dir);
        file_put_contents($dir . '/php-error.log', "alt\n");
        file_put_contents($dir . '/php-error.log.1', "sehr alt\n");
        $t = time();
        $this->assertSame(0, Maintenance::rotateLogs($dir, $t), 'erster Lauf merkt sich nur den Zeitpunkt');
        $this->assertSame(0, Maintenance::rotateLogs($dir, $t + 10 * 86400), 'vor Ablauf von 30 Tagen nichts tun');
        $this->assertSame(1, Maintenance::rotateLogs($dir, $t + 31 * 86400));
        $this->assertFileDoesNotExist($dir . '/php-error.log');
        $this->assertSame("alt\n", file_get_contents($dir . '/php-error.log.1'), 'alte Vorgängerdatei ersetzt');
        // Ohne neue Einträge verschwindet auch die Vorgängerdatei beim nächsten Wechsel
        Maintenance::rotateLogs($dir, $t + 62 * 86400);
        $this->assertFileDoesNotExist($dir . '/php-error.log.1');
        array_map('unlink', array_merge(glob($dir . '/*') ?: [], [$dir . '/.rotated']));
        @rmdir($dir);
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
