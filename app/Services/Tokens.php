<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;

/** Einmal-Tokens (Mail-Bestätigung, Passwort-Reset, Angemeldet bleiben, Präsentationslink). Gespeichert wird nur der SHA-256-Hash. */
final class Tokens
{
    public const TTL = [
        'verify' => 24 * 3600,
        'reset' => 3600,
        'remember' => 30 * 86400,
        'present' => null,
    ];

    public static function create(int $userId, string $type, ?array $meta = null, bool $replaceExisting = true): string
    {
        if ($replaceExisting && $type !== 'remember' && $type !== 'present') {
            Database::run('DELETE FROM user_tokens WHERE user_id = ? AND type = ?', [$userId, $type]);
        }
        $raw = bin2hex(random_bytes(32));
        $ttl = self::TTL[$type] ?? 3600;
        Database::insert('user_tokens', [
            'user_id' => $userId,
            'type' => $type,
            'token_hash' => hash('sha256', $raw),
            'expires_at' => $ttl === null ? null : date('Y-m-d H:i:s', time() + $ttl),
            'meta' => $meta ? json_encode($meta) : null,
        ]);
        return $raw;
    }

    /** Liefert die Token-Zeile, wenn gültig (nicht abgelaufen). */
    public static function find(string $raw, string $type): ?array
    {
        if (!preg_match('/^[a-f0-9]{64}$/', $raw)) {
            return null;
        }
        return Database::one(
            'SELECT * FROM user_tokens WHERE token_hash = ? AND type = ? AND (expires_at IS NULL OR expires_at > NOW())',
            [hash('sha256', $raw), $type]
        );
    }

    /** Prüft und löscht das Token; gibt die user_id zurück. */
    public static function consume(string $raw, string $type): ?int
    {
        $row = self::find($raw, $type);
        if ($row === null) {
            return null;
        }
        Database::run('DELETE FROM user_tokens WHERE id = ?', [$row['id']]);
        return (int) $row['user_id'];
    }

    public static function deleteRaw(string $raw): void
    {
        Database::run('DELETE FROM user_tokens WHERE token_hash = ?', [hash('sha256', $raw)]);
    }

    public static function deleteForUser(int $userId, string $type): void
    {
        Database::run('DELETE FROM user_tokens WHERE user_id = ? AND type = ?', [$userId, $type]);
    }
}
