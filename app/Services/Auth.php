<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Session;

/** Anmeldestatus der aktuellen Anfrage (Session + „Angemeldet bleiben“-Cookie). */
final class Auth
{
    public const REMEMBER_COOKIE = 'cn_remember';

    private static ?array $user = null;
    private static bool $resolved = false;

    public static function user(): ?array
    {
        if (!self::$resolved) {
            self::$resolved = true;
            $id = Session::get('user_id');
            if (is_int($id)) {
                self::$user = self::loadActive($id);
                if (self::$user === null) {
                    Session::forget('user_id');
                }
            }
        }
        return self::$user;
    }

    public static function id(): ?int
    {
        $u = self::user();
        return $u === null ? null : (int) $u['id'];
    }

    public static function isAdmin(): bool
    {
        return (self::user()['role'] ?? null) === 'admin';
    }

    /** Nur Konten mit Status active dürfen angemeldet sein. */
    private static function loadActive(int $id): ?array
    {
        return Database::one(
            "SELECT id, name, avatar, email, role, status, storage_quota_mb, preferences, last_login_at, created_at
             FROM users WHERE id = ? AND status = 'active'",
            [$id]
        );
    }

    public static function login(array $user, Request $req, bool $remember = false): void
    {
        Session::regenerate();
        Session::set('user_id', (int) $user['id']);
        Database::run('UPDATE users SET last_login_at = NOW() WHERE id = ?', [$user['id']]);
        if ($remember) {
            $raw = Tokens::create((int) $user['id'], 'remember');
            self::setCookie(self::REMEMBER_COOKIE, $raw, time() + Tokens::TTL['remember'], $req);
        }
        self::$user = self::loadActive((int) $user['id']);
        self::$resolved = true;
    }

    public static function logout(Request $req): void
    {
        $raw = $req->cookies[self::REMEMBER_COOKIE] ?? null;
        if (is_string($raw)) {
            Tokens::deleteRaw($raw);
        }
        self::setCookie(self::REMEMBER_COOKIE, '', time() - 3600, $req);
        Session::destroy();
        self::$user = null;
    }

    /** Stellt die Sitzung aus dem „Angemeldet bleiben“-Cookie wieder her (Token wird dabei rotiert). */
    public static function restoreFromCookie(Request $req): void
    {
        if (Session::get('user_id') !== null) {
            return;
        }
        $raw = $req->cookies[self::REMEMBER_COOKIE] ?? null;
        if (!is_string($raw) || $raw === '') {
            return;
        }
        $row = Tokens::find($raw, 'remember');
        Tokens::deleteRaw($raw);
        if ($row === null) {
            self::setCookie(self::REMEMBER_COOKIE, '', time() - 3600, $req);
            return;
        }
        $user = self::loadActive((int) $row['user_id']);
        if ($user !== null) {
            self::login($user, $req, true);
        }
    }

    private static function setCookie(string $name, string $value, int $expires, Request $req): void
    {
        if (PHP_SAPI === 'cli') {
            return;
        }
        setcookie($name, $value, [
            'expires' => $expires,
            'path' => '/',
            'secure' => Session::secureCookies($req),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    /** Für Tests: angemeldeten Nutzer setzen, ohne Session. */
    public static function actAs(?array $user): void
    {
        self::$user = $user;
        self::$resolved = true;
    }

    /** Für Tests. */
    public static function reset(): void
    {
        self::$user = null;
        self::$resolved = false;
    }
}
