<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;
use ChalkNorris\Core\Database;

/**
 * Login-Drosselung: nach 5 Fehlversuchen 15 Minuten Sperre.
 *
 * TODO(Entscheidung): Schulen haben meist EINE öffentliche IP für alle Geräte. Eine reine IP-Sperre nach
 * 5 Versuchen würde das ganze Kollegium aussperren. Daher:
 *   - Schlüssel „Konto + IP“: Sperre nach 5 Fehlversuchen (schützt das Konto, ohne es von überall sperrbar zu machen)
 *   - Schlüssel „IP“:          Sperre nach 50 Fehlversuchen (bremst Passwort-Spraying über viele Konten)
 * IPs werden nur als HMAC-Hash gespeichert und per Cleanup gelöscht – keine Klartext-IPs in der Datenbank.
 */
final class Throttle
{
    public const ACCOUNT_LIMIT = 5;
    public const IP_LIMIT = 50;
    public const LOCK_SECONDS = 15 * 60;

    /** @return array<string,int> Schlüssel-Hash => Limit */
    public static function keys(string $email, string $ip): array
    {
        $secret = (string) Config::get('app_secret');
        return [
            hash_hmac('sha256', 'acct:' . mb_strtolower(trim($email)) . '|' . $ip, $secret) => self::ACCOUNT_LIMIT,
            hash_hmac('sha256', 'ip:' . $ip, $secret) => self::IP_LIMIT,
        ];
    }

    /** Sekunden bis zur Entsperrung (0 = nicht gesperrt). */
    public static function lockedFor(array $keys): int
    {
        $max = 0;
        foreach (array_keys($keys) as $k) {
            $until = Database::value('SELECT locked_until FROM login_attempts WHERE key_hash = ? AND locked_until > NOW()', [$k]);
            if ($until !== null) {
                $max = max($max, strtotime((string) $until) - time());
            }
        }
        return $max;
    }

    public static function fail(array $keys): void
    {
        foreach ($keys as $k => $limit) {
            // Zähler startet neu, wenn die letzte Sperre abgelaufen ist oder der letzte Fehlversuch > 15 min her ist
            Database::run(
                'INSERT INTO login_attempts (key_hash, attempts) VALUES (?, 1)
                 ON DUPLICATE KEY UPDATE
                   attempts = IF((locked_until IS NOT NULL AND locked_until <= NOW())
                                 OR updated_at < NOW() - INTERVAL 15 MINUTE, 1, attempts + 1),
                   locked_until = IF(locked_until IS NOT NULL AND locked_until <= NOW(), NULL, locked_until)',
                [$k]
            );
            Database::run(
                'UPDATE login_attempts SET locked_until = NOW() + INTERVAL ? SECOND
                 WHERE key_hash = ? AND attempts >= ? AND locked_until IS NULL',
                [self::LOCK_SECONDS, $k, $limit]
            );
        }
    }

    /**
     * Drosselung für Aktionen, die Mails auslösen (Passwort vergessen, Registrierung): zählt jeden Aufruf.
     * Je Adresse höchstens $perEmail, je IP höchstens $perIp Aufrufe, dann 15 Minuten Pause.
     * Liefert false, wenn die Aktion gerade gesperrt ist.
     */
    public static function allowMail(string $scope, string $email, string $ip, int $perEmail = 3, int $perIp = 20): bool
    {
        $secret = (string) Config::get('app_secret');
        $keys = [
            hash_hmac('sha256', $scope . ':mail:' . mb_strtolower(trim($email)), $secret) => $perEmail,
            hash_hmac('sha256', $scope . ':ip:' . $ip, $secret) => $perIp,
        ];
        if (self::lockedFor($keys) > 0) {
            return false;
        }
        self::fail($keys);
        return true;
    }

    /** Nach erfolgreichem Login nur den Konto-Schlüssel zurücksetzen. */
    public static function clear(array $keys): void
    {
        $first = array_key_first($keys);
        if ($first !== null) {
            Database::run('DELETE FROM login_attempts WHERE key_hash = ?', [$first]);
        }
    }
}
