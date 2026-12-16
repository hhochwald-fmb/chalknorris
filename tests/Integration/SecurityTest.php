<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Session;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\Mailer;
use ChalkNorris\Tests\DatabaseTestCase;

/** Sicherheitskorrekturen aus der Prüfung im Dezember 2026. */
final class SecurityTest extends DatabaseTestCase
{
    private const PW = 'sehr-geheimes-passwort';

    public function testPendingRegistrationCannotBeHijacked(): void
    {
        $id = AccountService::register('Echte Lehrerin', 'opfer@schule.de', self::PW, true, '10.0.0.1');
        $hash = Database::value('SELECT password_hash FROM users WHERE id = ?', [$id]);
        // Jemand anderes registriert dieselbe Adresse mit eigenem Passwort
        $again = AccountService::register('Angreifer', 'opfer@schule.de', 'angreifer-passwort-1', true, '10.0.0.2');
        $this->assertSame($id, $again);
        $row = Database::one('SELECT name, password_hash FROM users WHERE id = ?', [$id]);
        $this->assertSame('Echte Lehrerin', $row['name']);
        $this->assertSame($hash, $row['password_hash']);
    }

    public function testResetMailsAreThrottled(): void
    {
        Database::insert('users', ['name' => 'Ziel', 'email' => 'ziel@schule.de', 'password_hash' => AccountService::hash(self::PW), 'status' => 'active']);
        Mailer::$sent = [];
        for ($i = 0; $i < 10; $i++) {
            AccountService::requestReset('ziel@schule.de', '10.0.0.' . $i);
        }
        $this->assertCount(3, Mailer::$sent);
    }

    public function testRegistrationIsThrottledPerIp(): void
    {
        $this->expectException(HttpException::class);
        for ($i = 0; $i < 25; $i++) {
            AccountService::register('Spam Konto', "spam$i@schule.de", self::PW, true, '10.9.9.9');
        }
    }

    public function testPasswordChangeEndsOtherSessions(): void
    {
        $id = (int) Database::insert('users', ['name' => 'Sitz', 'email' => 'sitz@schule.de', 'password_hash' => AccountService::hash(self::PW), 'status' => 'active']);
        // „Altes Gerät“: Sitzung mit Fingerabdruck des alten Passworts
        $_SESSION = ['user_id' => $id, 'pw_mark' => Auth::passwordMark($id)];
        Auth::reset();
        $this->assertSame($id, Auth::id());

        Database::run('UPDATE users SET password_hash = ? WHERE id = ?', [AccountService::hash('neues-passwort-123'), $id]);
        Auth::reset();
        $this->assertNull(Auth::id());
        $this->assertNull(Session::get('user_id'));
    }

    public function testLoginTargetStaysInternal(): void
    {
        $this->assertSame('/?view=folder&folder=3', Request::safeNext('/?view=folder&folder=3'));
        $this->assertSame('/edit/5', Request::safeNext('/edit/5'));
        foreach (['//evil.example', 'https://evil.example', '/\\evil.example', '/?u=https://evil.example', "/edit/5\n", ''] as $bad) {
            $this->assertSame('/', Request::safeNext($bad), $bad);
        }
        $req = new Request('GET', '/', ['view' => 'folder', 'folder' => '3'], [], [], []);
        $this->assertSame('/login?next=%2F%3Fview%3Dfolder%26folder%3D3', $req->loginUrl());
        $this->assertSame('/login', (new Request('GET', '/', [], [], [], []))->loginUrl());
    }

    public function testDisplayLoginEndsWithBrowser(): void
    {
        $id = (int) Database::insert('users', ['name' => 'Tafel', 'email' => 'tafel@schule.de', 'password_hash' => AccountService::hash(self::PW), 'status' => 'active']);
        $req = new Request('POST', '/api/auth/login', [], [], [], []);
        $_SESSION = [];
        Auth::login(['id' => $id], $req);
        $this->assertTrue(Session::get('_persist'));
        Auth::login(['id' => $id], $req, false, false);
        $this->assertFalse(Session::get('_persist'));
    }
}
