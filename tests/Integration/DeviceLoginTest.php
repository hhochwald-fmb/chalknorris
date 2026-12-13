<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeviceLogin;
use ChalkNorris\Tests\DatabaseTestCase;

/** Anmeldung am Display per Handy (QR-Code). */
final class DeviceLoginTest extends DatabaseTestCase
{
    private function req(string $ip = '10.0.0.1'): Request
    {
        return new Request('POST', '/api/auth/pair', [], [], ['REMOTE_ADDR' => $ip], []);
    }

    private function teacher(): int
    {
        return (int) Database::insert('users', ['name' => 'Lehrkraft', 'email' => 'lk@schule.de', 'password_hash' => AccountService::hash('passwort-123456'), 'status' => 'active']);
    }

    public function testDisplayIsLoggedInAfterApproval(): void
    {
        $id = $this->teacher();
        $_SESSION = [];
        $p = DeviceLogin::create($this->req());
        $this->assertMatchesRegularExpression('/^\d{4}$/', $p['code']);
        // Nur der Hash liegt in der Datenbank
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM login_pairings WHERE token_hash = ?', [$p['token']]));
        $this->assertSame('pending', DeviceLogin::poll($this->req()));

        $this->assertSame($p['code'], DeviceLogin::find($p['token'])['code']);
        DeviceLogin::approve($p['token'], $id, false);
        $this->assertSame('ok', DeviceLogin::poll($this->req()));
        $this->assertSame($id, Auth::id());
        // Einmalig: Kopplung ist weg, der Link gilt nicht mehr
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM login_pairings'));
        $this->assertNull(DeviceLogin::find($p['token']));
    }

    public function testOtherSessionCannotRedeem(): void
    {
        $id = $this->teacher();
        $_SESSION = [];
        $p = DeviceLogin::create($this->req());
        DeviceLogin::approve($p['token'], $id, false);
        // Fremde Sitzung (z. B. Schüler-Gerät, das den QR-Code abfotografiert hat)
        $_SESSION = [];
        Auth::reset();
        $this->assertSame('expired', DeviceLogin::poll($this->req()));
        $this->assertNull(Auth::id());
    }

    public function testApprovedOnlyOnceAndExpires(): void
    {
        $id = $this->teacher();
        $_SESSION = [];
        $p = DeviceLogin::create($this->req());
        DeviceLogin::approve($p['token'], $id, false);
        try {
            DeviceLogin::approve($p['token'], $id, false);
            $this->fail('Zweite Bestätigung darf nicht gehen');
        } catch (HttpException $e) {
            $this->assertSame(410, $e->status);
        }
        $p2 = DeviceLogin::create($this->req());
        Database::run('UPDATE login_pairings SET expires_at = NOW() - INTERVAL 1 SECOND');
        $this->assertNull(DeviceLogin::find($p2['token']));
        $this->assertSame('expired', DeviceLogin::poll($this->req()));
    }

    public function testRejectDeletesPairing(): void
    {
        $_SESSION = [];
        $p = DeviceLogin::create($this->req());
        DeviceLogin::reject($p['token']);
        $this->assertSame('expired', DeviceLogin::poll($this->req()));
    }

    public function testCreationIsThrottledPerIp(): void
    {
        $this->expectException(HttpException::class);
        for ($i = 0; $i < 35; $i++) {
            $_SESSION = [];
            DeviceLogin::create($this->req('10.7.7.7'));
        }
    }
}
