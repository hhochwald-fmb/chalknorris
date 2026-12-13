<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

/** PHP-Session mit sicheren Cookie-Parametern und Inaktivitäts-Timeout (8 h). */
final class Session
{
    public const IDLE_TIMEOUT = 8 * 3600;
    public const COOKIE = 'cn_session';

    public static function start(Request $req): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        session_name(self::COOKIE);
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'secure' => self::secureCookies($req),
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        ini_set('session.use_strict_mode', '1');
        ini_set('session.gc_maxlifetime', (string) self::IDLE_TIMEOUT);
        session_save_path(CN_ROOT . '/storage/cache');
        session_start();

        $last = $_SESSION['_last_activity'] ?? null;
        if ($last !== null && time() - (int) $last > self::IDLE_TIMEOUT) {
            self::destroy();
            session_start();
        }
        $_SESSION['_last_activity'] = time();
    }

    public static function secureCookies(Request $req): bool
    {
        return (bool) Config::get('cookie_secure', true) || $req->isHttps();
    }

    public static function regenerate(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
    }

    public static function get(string $key, mixed $default = null): mixed
    {
        return $_SESSION[$key] ?? $default;
    }

    public static function set(string $key, mixed $value): void
    {
        $_SESSION[$key] = $value;
    }

    public static function forget(string $key): void
    {
        unset($_SESSION[$key]);
    }

    public static function destroy(): void
    {
        $_SESSION = [];
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_destroy();
        }
    }
}
