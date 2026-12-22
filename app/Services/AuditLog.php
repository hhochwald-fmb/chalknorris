<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;

/** Protokoll für Admin- und Kontoaktionen (wer, was, wann). Keine IPs. */
final class AuditLog
{
    public static function log(?int $userId, string $action, ?string $targetType = null, ?int $targetId = null, array $details = []): void
    {
        Database::insert('audit_log', [
            'user_id' => $userId,
            'action' => $action,
            'target_type' => $targetType,
            'target_id' => $targetId,
            'details' => $details ? json_encode($details, JSON_UNESCAPED_UNICODE) : null,
        ]);
    }

    /**
     * Personenbezogene Angaben (E-Mail, Ablehnungsgrund) aus Einträgen über gelöschte Konten entfernen.
     * Ohne $userId: alle Einträge, deren Konto nicht mehr existiert (z. B. von der Bereinigung gelöscht).
     */
    public static function forgetDeletedUsers(?int $userId = null): int
    {
        $sql = "UPDATE audit_log l LEFT JOIN users u ON u.id = l.target_id
                SET l.details = JSON_REMOVE(l.details, '$.email', '$.reason')
                WHERE l.target_type = 'user' AND u.id IS NULL
                  AND JSON_CONTAINS_PATH(l.details, 'one', '$.email', '$.reason')";
        $params = [];
        if ($userId !== null) {
            $sql .= ' AND l.target_id = ?';
            $params[] = $userId;
        }
        return Database::run($sql, $params)->rowCount();
    }
}
