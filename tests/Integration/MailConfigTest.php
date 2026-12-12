<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Controllers\Api\AdminApiController;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\MailConfig;
use ChalkNorris\Services\Settings;
use ChalkNorris\Tests\DatabaseTestCase;

final class MailConfigTest extends DatabaseTestCase
{
    private function valid(array $extra = []): array
    {
        return $extra + ['transport' => 'smtp', 'host' => 'smtp.example.de', 'port' => '587', 'encryption' => 'tls', 'username' => 'tafel@example.de', 'password' => 'geheim-123', 'from' => 'tafel@example.de', 'from_name' => 'Tafel'];
    }

    public function testDefaultsComeFromConfigFile(): void
    {
        $this->assertSame('config', MailConfig::effective()['source']);
    }

    public function testSavedSettingsWinAndPasswordIsEncrypted(): void
    {
        MailConfig::save(MailConfig::fromInput($this->valid()));
        $c = MailConfig::effective();
        $this->assertSame('admin', $c['source']);
        $this->assertSame('smtp.example.de', $c['host']);
        $this->assertSame('geheim-123', $c['password']);
        $stored = Settings::get('mail_password');
        $this->assertStringStartsWith('v1:', $stored);
        $this->assertStringNotContainsString('geheim', $stored);
        $this->assertArrayNotHasKey('password', MailConfig::forAdmin());
        $this->assertTrue(MailConfig::forAdmin()['has_password']);
    }

    public function testEmptyPasswordKeepsTheStoredOne(): void
    {
        MailConfig::save(MailConfig::fromInput($this->valid()));
        MailConfig::save(MailConfig::fromInput($this->valid(['password' => '', 'host' => 'mail.example.de'])));
        $this->assertSame('geheim-123', MailConfig::effective()['password']);
        $this->assertSame('mail.example.de', MailConfig::effective()['host']);
    }

    public function testValidationAndHeaderInjection(): void
    {
        $c = MailConfig::fromInput($this->valid(['from_name' => "Tafel\r\nBcc: x@evil.de"]));
        $this->assertStringNotContainsString("\n", $c['from_name']);
        try {
            MailConfig::fromInput($this->valid(['host' => 'smtp example;rm', 'from' => 'kein-mail', 'port' => '0']));
            $this->fail('Ungültige Eingaben müssen abgelehnt werden');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->status);
            $this->assertArrayHasKey('host', $e->errors);
            $this->assertArrayHasKey('from', $e->errors);
            $this->assertArrayHasKey('port', $e->errors);
        }
    }

    public function testUseConfigFileDeletesStoredValues(): void
    {
        MailConfig::save(MailConfig::fromInput($this->valid()));
        MailConfig::useConfigFile();
        $this->assertSame('config', MailConfig::effective()['source']);
        $this->assertSame('', Settings::get('mail_password'));
    }

    public function testGeneralSettingsEndpointHidesMailKeys(): void
    {
        MailConfig::save(MailConfig::fromInput($this->valid()));
        $id = (int) Database::insert('users', ['name' => 'A', 'email' => 'mail-admin@example.de', 'password_hash' => 'x', 'status' => 'active', 'role' => 'admin']);
        Auth::actAs(Database::one('SELECT * FROM users WHERE id = ?', [$id]));
        $res = (new AdminApiController())->settings(new Request('GET', '/api/admin/settings', [], [], [], []));
        $this->assertStringNotContainsString('mail_password', $res->body);
        $this->assertStringNotContainsString('v1:', $res->body);
    }
}
