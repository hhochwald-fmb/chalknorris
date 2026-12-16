<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

/** PHP-Session mit sicheren Cookie-Parametern und Inaktivitäts-Timeout (8 h). */
final class Session
{
    public const IDLE_TIMEOUT = 8 * 3600;
    public const COOKIE = 'cn_session';
    /** So oft wird der Ablauf des dauerhaften Cookies höchstens verlängert (Sekunden). */
    private const COOKIE_REFRESH = 300;

    private static bool $secure = true;

    public static function start(Request $req): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        self::$secure = self::secureCookies($req);
        session_name(self::COOKIE);
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'secure' => self::$secure,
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
        if (self::get('_persist') === true && time() - (int) self::get('_cookie_at', 0) >= self::COOKIE_REFRESH) {
            self::sendPersistentCookie();
        }
    }

    /**
     * Legt fest, ob die Anmeldung das Beenden des Browsers übersteht (bis IDLE_TIMEOUT nach der letzten Nutzung).
     * Nötig für iPads und Handys: Sie beenden Browser im Hintergrund von selbst, ein reines Sitzungs-Cookie ist dann weg.
     */
    public static function persist(bool $on): void
    {
        self::set('_persist', $on);
        if ($on) {
            self::sendPersistentCookie();
        }
    }

    private static function sendPersistentCookie(): void
    {
        self::set('_cookie_at', time());
        if (PHP_SAPI === 'cli' || session_status() !== PHP_SESSION_ACTIVE) {
            return;
        }
        setcookie(self::COOKIE, (string) session_id(), [
            'expires' => time() + self::IDLE_TIMEOUT,
            'path' => '/',
            'secure' => self::$secure,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
    }

    public static function secureCookies(Request $req): bool
    {
        return (bool) Config::get('cookie_secure', true) || $req->isHttps();
    }

    public static function regenerate(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
            if (self::get('_persist') === true) {
                self::sendPersistentCookie();
            }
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
