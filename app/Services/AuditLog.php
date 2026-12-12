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
}
