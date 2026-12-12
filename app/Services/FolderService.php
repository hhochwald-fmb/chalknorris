<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/** Verschachtelte Ordner: Unterbaum ermitteln, Zyklen verhindern, Papierkorb. */
final class FolderService
{
    public const COLORS = ['', 'green', 'teal', 'blue', 'violet', 'pink', 'red', 'orange', 'yellow', 'gray'];

    /** IDs des Ordners und aller Unterordner (auch gelöschte, wenn gewünscht). */
    public static function subtree(int $folderId, int $userId): array
    {
        $all = Database::all('SELECT id, parent_id FROM folders WHERE user_id = ?', [$userId]);
        $children = [];
        foreach ($all as $f) {
            $children[(int) $f['parent_id']][] = (int) $f['id'];
        }
        $ids = [];
        $stack = [$folderId];
        while ($stack) {
            $id = array_pop($stack);
            $ids[] = $id;
            foreach ($children[$id] ?? [] as $c) {
                $stack[] = $c;
            }
        }
        return $ids;
    }

    public static function assertNoCycle(int $folderId, ?int $newParent, int $userId): void
    {
        if ($newParent !== null && in_array($newParent, self::subtree($folderId, $userId), true)) {
            throw new HttpException(409, 'Ein Ordner kann nicht in sich selbst oder einen seiner Unterordner verschoben werden.');
        }
    }

    /** In den Papierkorb: Ordner, Unterordner und enthaltene Abläufe bekommen denselben Zeitstempel. */
    public static function trash(int $folderId, int $userId): void
    {
        $ids = self::subtree($folderId, $userId);
        $now = now();
        $in = implode(',', array_fill(0, count($ids), '?'));
        Database::run("UPDATE folders SET deleted_at = ? WHERE deleted_at IS NULL AND id IN ($in)", array_merge([$now], $ids));
        Database::run("UPDATE decks SET deleted_at = ? WHERE deleted_at IS NULL AND folder_id IN ($in)", array_merge([$now], $ids));
    }

    /** Wiederherstellen: alles mit demselben Löschzeitpunkt zurückholen. */
    public static function restore(array $folder, int $userId): void
    {
        $ids = self::subtree((int) $folder['id'], $userId);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $stamp = $folder['deleted_at'];
        Database::run("UPDATE folders SET deleted_at = NULL WHERE deleted_at = ? AND id IN ($in)", array_merge([$stamp], $ids));
        Database::run("UPDATE decks SET deleted_at = NULL WHERE deleted_at = ? AND folder_id IN ($in)", array_merge([$stamp], $ids));
        // Elternordner inzwischen gelöscht? Dann auf oberste Ebene legen
        if ($folder['parent_id'] !== null) {
            $parentOk = Database::value('SELECT id FROM folders WHERE id = ? AND deleted_at IS NULL', [$folder['parent_id']]);
            if ($parentOk === null) {
                Database::run('UPDATE folders SET parent_id = NULL WHERE id = ?', [$folder['id']]);
            }
        }
    }

    public static function destroy(int $folderId, int $userId): void
    {
        $ids = self::subtree($folderId, $userId);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $screens = Database::all("SELECT s.id FROM screens s JOIN decks d ON d.id = s.deck_id WHERE d.folder_id IN ($in)", $ids);
        Database::run("DELETE FROM decks WHERE folder_id IN ($in)", $ids);
        Database::run('DELETE FROM folders WHERE id = ?', [$folderId]); // Unterordner per CASCADE
        foreach ($screens as $s) {
            DeckService::deleteThumb((int) $s['id']);
        }
    }
}
