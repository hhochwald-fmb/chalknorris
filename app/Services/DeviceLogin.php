<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Session;

/**
 * Anmeldung am Display per Handy, damit im Klassenzimmer niemand das Passwort mitliest.
 *
 * 1. Das Display (nicht angemeldet) fordert eine Kopplung an und zeigt QR-Code + vierstelligen Code.
 *    Die Kopplung gehört zur Sitzung des Displays (ID in der Session), nur diese kann sie einlösen.
 * 2. Die Lehrkraft scannt mit dem Handy, ist dort angemeldet und bestätigt – nachdem sie den Code verglichen hat
 *    (Schutz davor, einen fremden QR-Code untergeschoben zu bekommen).
 * 3. Das Display fragt alle 2 s nach und wird angemeldet. Die Kopplung wird dabei gelöscht.
 *
 * Im QR-Link steht ein Zufallstoken; gespeichert wird nur sein SHA-256-Hash. Gültig 5 Minuten.
 */
final class DeviceLogin
{
    public const TTL = 300;
    private const SESSION_KEY = 'pairing_id';

    /** Neue Kopplung für diese Sitzung (eine alte wird ersetzt). @return array{token:string, code:string, expires:int} */
    public static function create(Request $req): array
    {
        if (!self::allow($req->ip())) {
            throw new HttpException(429, 'Zu viele Versuche. Bitte warte ein paar Minuten.');
        }
        self::discard();
        $raw = bin2hex(random_bytes(32));
        $code = str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT);
        $id = Database::insert('login_pairings', [
            'token_hash' => hash('sha256', $raw),
            'code' => $code,
            'expires_at' => date('Y-m-d H:i:s', time() + self::TTL),
        ]);
        Session::set(self::SESSION_KEY, (int) $id);
        return ['token' => $raw, 'code' => $code, 'expires' => self::TTL];
    }

    /**
     * Display fragt nach: 'pending', 'expired' oder 'ok' (dann ist diese Sitzung jetzt angemeldet).
     */
    public static function poll(Request $req): string
    {
        $id = Session::get(self::SESSION_KEY);
        if (!is_int($id)) {
            return 'expired';
        }
        $row = Database::one('SELECT * FROM login_pairings WHERE id = ? AND expires_at > NOW()', [$id]);
        if ($row === null) {
            self::discard();
            return 'expired';
        }
        if ($row['user_id'] === null) {
            return 'pending';
        }
        self::discard();
        $user = Database::one("SELECT * FROM users WHERE id = ? AND status = 'active'", [(int) $row['user_id']]);
        if ($user === null) {
            return 'expired';
        }
        // Display: ohne „angemeldet lassen“ endet die Anmeldung mit dem Browser
        Auth::login($user, $req, (bool) $row['remember'], (bool) $row['remember']);
        AuditLog::log((int) $user['id'], 'login.device');
        return 'ok';
    }

    /** Offene Kopplung zum Token aus dem QR-Link (für die Bestätigungsseite am Handy). */
    public static function find(string $raw): ?array
    {
        if (!preg_match('/^[a-f0-9]{64}$/', $raw)) {
            return null;
        }
        return Database::one(
            'SELECT * FROM login_pairings WHERE token_hash = ? AND expires_at > NOW() AND user_id IS NULL',
            [hash('sha256', $raw)]
        );
    }

    /** Handy bestätigt (angemeldete Lehrkraft) bzw. lehnt ab. */
    public static function approve(string $raw, int $userId, bool $remember): void
    {
        $row = self::find($raw) ?? throw new HttpException(410, 'Dieser QR-Code ist abgelaufen oder wurde schon benutzt. Lass am Display einen neuen anzeigen.');
        // Bedingung im UPDATE, damit zwei gleichzeitige Bestätigungen nicht beide durchgehen
        $n = Database::run(
            'UPDATE login_pairings SET user_id = ?, remember = ? WHERE id = ? AND user_id IS NULL AND expires_at > NOW()',
            [$userId, $remember ? 1 : 0, $row['id']]
        )->rowCount();
        if ($n !== 1) {
            throw new HttpException(410, 'Dieser QR-Code ist abgelaufen oder wurde schon benutzt.');
        }
    }

    public static function reject(string $raw): void
    {
        $row = self::find($raw);
        if ($row !== null) {
            Database::run('DELETE FROM login_pairings WHERE id = ?', [$row['id']]);
        }
    }

    private static function discard(): void
    {
        $id = Session::get(self::SESSION_KEY);
        if (is_int($id)) {
            Database::run('DELETE FROM login_pairings WHERE id = ?', [$id]);
        }
        Session::forget(self::SESSION_KEY);
    }

    /** Höchstens 30 neue QR-Codes je IP in 15 Minuten (IP nur als HMAC, wie bei der Login-Drosselung). */
    private static function allow(string $ip): bool
    {
        $key = [hash_hmac('sha256', 'pair:ip:' . $ip, (string) Config::get('app_secret')) => 30];
        if (Throttle::lockedFor($key) > 0) {
            return false;
        }
        Throttle::fail($key);
        return true;
    }
}
