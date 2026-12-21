<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Join-Codes für Schülergeräte (/v/123456). Abstimmungen und Helfersystem teilen sich die Adresse,
 * daher ist ein Code in beiden Tabellen eindeutig.
 */
final class JoinCode
{
    // TODO(Entscheidung): Code nur aus Ziffern 2–9 (Zahlentastatur am Handy, keine Verwechslung 0/O, 1/I).
    private const ALPHABET = '23456789';

    public static function create(): string
    {
        for ($try = 0; $try < 50; $try++) {
            $code = '';
            for ($i = 0; $i < 6; $i++) {
                $code .= self::ALPHABET[random_int(0, strlen(self::ALPHABET) - 1)];
            }
            if (!self::taken($code)) {
                return $code;
            }
        }
        throw new HttpException(503, 'Es konnte kein freier Code erzeugt werden. Bitte versuche es erneut.');
    }

    public static function taken(string $code): bool
    {
        return Database::value('SELECT 1 FROM polls WHERE join_code = ?', [$code]) !== null
            || Database::value('SELECT 1 FROM helper_boards WHERE join_code = ?', [$code]) !== null;
    }

    public static function valid(string $code): bool
    {
        return (bool) preg_match('/^\d{6}$/', $code);
    }
}
