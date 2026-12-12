<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;
use ChalkNorris\Core\Database;

/**
 * Drosselung des öffentlichen Abstimm-Endpunkts im festen Minutenfenster.
 * Gespeichert werden nur HMAC-Hashes (Gerät bzw. IP), keine Klartext-IPs; Cleanup löscht alte Fenster.
 * TODO(Entscheidung): Eine Schule hat oft EINE öffentliche IP – das IP-Limit ist daher großzügig (600/min)
 * und bremst nur Massen-Spam, das Geräte-Limit (30/min) ist das eigentliche Limit.
 */
final class VoteLimiter
{
    public const DEVICE_LIMIT = 30;
    public const IP_LIMIT = 600;

    /** true = erlaubt. Zählt den Aufruf für alle Schlüssel. */
    public static function allow(string $deviceKey, string $ip): bool
    {
        $secret = (string) Config::get('app_secret');
        $ok = true;
        foreach ([
            hash_hmac('sha256', 'vote-dev:' . $deviceKey, $secret) => self::DEVICE_LIMIT,
            hash_hmac('sha256', 'vote-ip:' . $ip, $secret) => self::IP_LIMIT,
        ] as $key => $limit) {
            Database::run(
                'INSERT INTO vote_limits (key_hash, window_start, hits) VALUES (?, NOW(), 1)
                 ON DUPLICATE KEY UPDATE
                   hits = IF(window_start < NOW() - INTERVAL 60 SECOND, 1, hits + 1),
                   window_start = IF(window_start < NOW() - INTERVAL 60 SECOND, NOW(), window_start)',
                [$key]
            );
            if ((int) Database::value('SELECT hits FROM vote_limits WHERE key_hash = ?', [$key]) > $limit) {
                $ok = false;
            }
        }
        return $ok;
    }
}
