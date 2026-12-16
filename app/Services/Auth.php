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
                // Passwort inzwischen geändert (z. B. nach Diebstahl des Geräts)? Dann gilt diese Sitzung nicht mehr.
                $mark = Session::get('pw_mark');
                if (self::$user !== null && is_string($mark) && !hash_equals(self::passwordMark($id), $mark)) {
                    self::$user = null;
                }
                if (self::$user === null) {
                    Session::forget('user_id');
                    Session::forget('pw_mark');
                } elseif (!is_string($mark)) {
                    // Sitzungen aus älteren Versionen nachrüsten
                    Session::set('pw_mark', self::passwordMark($id));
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

    /**
     * @param bool $persist Anmeldung übersteht das Beenden des Browsers (8 h ab letzter Nutzung);
     *                      false für Displays im Klassenzimmer (QR-Anmeldung)
     */
    public static function login(array $user, Request $req, bool $remember = false, bool $persist = true): void
    {
        Session::forget('_persist');
        Session::regenerate();
        Session::persist($persist);
        Session::set('user_id', (int) $user['id']);
        Session::set('pw_mark', self::passwordMark((int) $user['id']));
        Database::run('UPDATE users SET last_login_at = NOW() WHERE id = ?', [$user['id']]);
        if ($remember) {
            $raw = Tokens::create((int) $user['id'], 'remember');
            self::setCookie(self::REMEMBER_COOKIE, $raw, time() + Tokens::TTL['remember'], $req);
        }
        self::$user = self::loadActive((int) $user['id']);
        self::$resolved = true;
    }

    /**
     * Kurzer Fingerabdruck des Passwort-Hashes (HMAC). Ändert sich das Passwort, passen alte Sitzungen nicht mehr.
     * Der Hash selbst landet nie in der Sitzung.
     */
    public static function passwordMark(int $userId): string
    {
        $hash = (string) Database::value('SELECT password_hash FROM users WHERE id = ?', [$userId]);
        return substr(hash_hmac('sha256', $hash, (string) \ChalkNorris\Core\Config::get('app_secret')), 0, 24);
    }

    /** Nach eigener Passwortänderung: diese Sitzung behalten (neue ID), alle anderen werden ungültig. */
    public static function refreshPasswordMark(): void
    {
        $id = self::id();
        if ($id !== null) {
            Session::regenerate();
            Session::set('pw_mark', self::passwordMark($id));
        }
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
