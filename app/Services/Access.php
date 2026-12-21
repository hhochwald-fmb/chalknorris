<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Zentrale Rechteprüfung für Ordner, Abläufe, Screens, Medien und Klassenlisten.
 *
 * Stufen: 'view' (ansehen/präsentieren/kopieren) < 'edit' (bearbeiten) < 'own' (verschieben, löschen, teilen).
 * Geteilte Ordner: Die Freigabe (folder_members) gilt für den Ordner und alle Unterordner. Die Besitzerin
 * eines geteilten Ordners darf Abläufe, die Mitglieder dort anlegen, bearbeiten (aber nicht löschen).
 * Vorlagen (decks.is_template) darf jede angemeldete Lehrkraft ansehen.
 * Fremde Objekte liefern immer 404 (kein Hinweis darauf, dass es sie gibt).
 */
final class Access
{
    private const RANK = ['view' => 1, 'edit' => 2, 'own' => 3];

    /** @var array<string, ?string> Request-Cache für Ordnerrechte */
    private static array $folderCache = [];

    private static function uid(): int
    {
        $id = Auth::id();
        if ($id === null) {
            throw new HttpException(401, 'Bitte melde dich an.');
        }
        return $id;
    }

    public static function flush(): void
    {
        self::$folderCache = [];
    }

    // ------------------------------------------------------------------ Ordner

    /** Eigener Ordner (verwalten: umbenennen, verschieben, teilen, löschen). */
    public static function folder(int $id, bool $includeDeleted = false): array
    {
        $f = Database::one('SELECT * FROM folders WHERE id = ? AND user_id = ?' . ($includeDeleted ? '' : ' AND deleted_at IS NULL'), [$id, self::uid()]);
        if ($f === null) {
            throw new HttpException(404, 'Ordner nicht gefunden.');
        }
        return $f;
    }

    /**
     * Recht am Ordner: 'own' (eigener Ordner), 'edit'/'view' (über eine Freigabe am Ordner oder
     * einem übergeordneten Ordner) oder null. Gelöschte Ordner zählen nicht.
     */
    public static function folderPermission(int $folderId, ?int $uid = null): ?string
    {
        $uid ??= self::uid();
        $key = $uid . ':' . $folderId;
        if (array_key_exists($key, self::$folderCache)) {
            return self::$folderCache[$key];
        }
        $perm = null;
        $id = $folderId;
        for ($depth = 0; $id !== null && $depth < 30; $depth++) {
            $f = Database::one(
                'SELECT f.id, f.parent_id, f.user_id, f.deleted_at, m.permission
                 FROM folders f LEFT JOIN folder_members m ON m.folder_id = f.id AND m.user_id = ?
                 WHERE f.id = ?',
                [$uid, $id]
            );
            if ($f === null || $f['deleted_at'] !== null) {
                $perm = null;
                break;
            }
            if ((int) $f['user_id'] === $uid) {
                $perm = 'own';
                break;
            }
            if ($f['permission'] !== null) {
                $perm = $f['permission'];
                break;
            }
            $id = $f['parent_id'] === null ? null : (int) $f['parent_id'];
        }
        return self::$folderCache[$key] = $perm;
    }

    /** Recht an einem Ablauf (Zeile aus decks) oder null. */
    public static function deckPermission(array $deck, ?int $uid = null): ?string
    {
        $uid ??= self::uid();
        if ((int) $deck['user_id'] === $uid) {
            return 'own';
        }
        if (!empty($deck['is_template'])) {
            return 'view';
        }
        if ($deck['folder_id'] === null) {
            return null;
        }
        $p = self::folderPermission((int) $deck['folder_id'], $uid);
        // Besitzerin des geteilten Ordners: bearbeiten, aber nicht löschen/verschieben
        return $p === 'own' ? 'edit' : $p;
    }

    private static function allows(?string $have, string $need): bool
    {
        return $have !== null && self::RANK[$have] >= self::RANK[$need];
    }

    // ------------------------------------------------------------------ Abläufe, Screens, Abstimmungen

    public static function deck(int $id, bool $includeDeleted = false, string $need = 'own'): array
    {
        $d = Database::one('SELECT * FROM decks WHERE id = ?' . ($includeDeleted ? '' : ' AND deleted_at IS NULL'), [$id]);
        if ($d === null || !self::allows(self::deckPermission($d), $need)) {
            throw new HttpException(404, 'Ablauf nicht gefunden.');
        }
        $d['permission'] = self::deckPermission($d);
        return $d;
    }

    public static function screen(int $id, bool $includeDeleted = false, string $need = 'edit'): array
    {
        $s = Database::one('SELECT * FROM screens WHERE id = ?' . ($includeDeleted ? '' : ' AND deleted_at IS NULL'), [$id]);
        if ($s !== null) {
            $d = Database::one('SELECT * FROM decks WHERE id = ? AND deleted_at IS NULL', [$s['deck_id']]);
            if ($d !== null && self::allows(self::deckPermission($d), $need)) {
                return $s;
            }
        }
        throw new HttpException(404, 'Screen nicht gefunden.');
    }

    /** Abstimmung über Screen → Ablauf. Präsentieren reicht ('view'), damit geteilte Abläufe abstimmen können. */
    public static function poll(int $id, string $need = 'view'): array
    {
        $p = Database::one('SELECT * FROM polls WHERE id = ?', [$id]);
        if ($p !== null) {
            try {
                self::screen((int) $p['screen_id'], false, $need);
                return $p;
            } catch (HttpException) {
                // fällt auf 404 durch
            }
        }
        throw new HttpException(404, 'Abstimmung nicht gefunden.');
    }

    /** Helfersystem über Screen → Ablauf (wie Abstimmungen: Präsentieren reicht). Abgelaufene Sitzungen werden geschlossen. */
    public static function helper(int $id, string $need = 'view'): array
    {
        $b = Database::one('SELECT * FROM helper_boards WHERE id = ?', [$id]);
        if ($b !== null) {
            try {
                self::screen((int) $b['screen_id'], false, $need);
                return HelperService::expire($b);
            } catch (HttpException) {
                // fällt auf 404 durch
            }
        }
        throw new HttpException(404, 'Helfersystem nicht gefunden.');
    }

    // ------------------------------------------------------------------ Medien

    /** Eigenes Medium (verwalten, löschen). */
    public static function media(int $id): array
    {
        $m = Database::one('SELECT * FROM media WHERE id = ? AND user_id = ?', [$id, self::uid()]);
        if ($m === null) {
            throw new HttpException(404, 'Datei nicht gefunden.');
        }
        return $m;
    }

    /**
     * Medium ansehen: eigenes, oder eines, das in einem Screen eines zugänglichen Ablaufs verwendet wird
     * (geteilte Ordner, Vorlagen) – und zwar nur, wenn die Besitzerin des Mediums diesen Ablauf selbst
     * bearbeiten darf. Sonst könnte man eine fremde mediaId in einen eigenen Screen schreiben und die
     * Datei so abrufen.
     * TODO(Entscheidung): Mitglieder mit Bearbeitungsrecht könnten so Medien der Ordnerbesitzerin
     * einbinden; das gilt als vertrauenswürdiger Kreis.
     */
    public static function mediaForView(int $id): array
    {
        $uid = self::uid();
        $m = Database::one('SELECT * FROM media WHERE id = ?', [$id]);
        if ($m === null) {
            throw new HttpException(404, 'Datei nicht gefunden.');
        }
        if ((int) $m['user_id'] === $uid) {
            return $m;
        }
        // JSON-Spalten liefert MySQL mit Leerzeichen („"mediaId": 12“), daher optionale Leerzeichen
        $pattern = '"mediaIds?": ?\\[?([0-9]+, ?)*' . $id . ' ?(,|\\]|\\})';
        $decks = Database::all(
            'SELECT DISTINCT d.* FROM screens s JOIN decks d ON d.id = s.deck_id
             WHERE s.deleted_at IS NULL AND d.deleted_at IS NULL AND (s.content REGEXP ? OR s.background REGEXP ?)
             LIMIT 50',
            [$pattern, $pattern]
        );
        foreach ($decks as $d) {
            if (self::deckPermission($d, $uid) !== null && self::mediaBelongsTo($m, $d)) {
                return $m;
            }
        }
        throw new HttpException(404, 'Datei nicht gefunden.');
    }

    /** Darf die Besitzerin des Mediums den Ablauf bearbeiten (hat sie es also selbst dort einbauen können)? */
    public static function mediaBelongsTo(array $media, array $deck): bool
    {
        return self::allows(self::deckPermission($deck, (int) $media['user_id']), 'edit');
    }

    public static function classList(int $id): array
    {
        $c = Database::one('SELECT * FROM class_lists WHERE id = ? AND user_id = ?', [$id, self::uid()]);
        if ($c === null) {
            throw new HttpException(404, 'Klassenliste nicht gefunden.');
        }
        return $c;
    }

    /**
     * Zielordner für Abläufe prüfen (null = oberste Ebene): eigener Ordner oder geteilter Ordner
     * mit Bearbeitungsrecht.
     */
    public static function folderIdOrNull(mixed $value, bool $allowShared = true): ?int
    {
        if ($value === null || $value === '' || $value === 0 || $value === '0') {
            return null;
        }
        $id = (int) $value;
        $p = self::folderPermission($id);
        if ($p === 'own' || ($allowShared && $p === 'edit')) {
            return $id;
        }
        throw new HttpException(404, 'Ordner nicht gefunden.');
    }
}
