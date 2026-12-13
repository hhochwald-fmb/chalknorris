<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeckService;

/** Bibliothek: Ordnerbaum, Abläufe mit Vorschaubild, Suche, Sortierung, Papierkorb. */
final class LibraryApiController
{
    public function index(Request $req): Response
    {
        $uid = (int) Auth::id();
        $view = (string) ($req->query['view'] ?? 'all');
        $sort = (string) ($req->query['sort'] ?? 'updated');
        $q = trim((string) ($req->query['q'] ?? ''));
        $tag = trim((string) ($req->query['tag'] ?? ''));
        $folderId = isset($req->query['folder']) && $req->query['folder'] !== '' ? (int) $req->query['folder'] : null;

        $folders = Database::all(
            'SELECT f.id, f.parent_id, f.name, f.color, f.sort_order,
                    (SELECT COUNT(*) FROM decks d WHERE d.folder_id = f.id AND d.deleted_at IS NULL AND d.is_template = 0) AS deck_count,
                    (SELECT COUNT(*) FROM folder_members m WHERE m.folder_id = f.id) AS member_count
             FROM folders f WHERE f.user_id = ? AND f.deleted_at IS NULL ORDER BY f.sort_order, f.name',
            [$uid]
        );
        foreach ($folders as &$f) {
            $f['id'] = (int) $f['id'];
            $f['parent_id'] = $f['parent_id'] === null ? null : (int) $f['parent_id'];
            $f['deck_count'] = (int) $f['deck_count'];
            $f['member_count'] = (int) $f['member_count'];
        }
        unset($f);
        $shared = $this->sharedFolders($uid);

        if ($view === 'trash') {
            return Response::json(['folders' => $folders, 'shared' => $shared] + $this->trash($uid));
        }
        if ($view === 'shared') {
            return Response::json(['folders' => $folders, 'shared' => $shared, 'decks' => [], 'tags' => []]);
        }

        $where = ['d.deleted_at IS NULL', 'd.is_template = 0'];
        $params = [];
        if ($view === 'folder' && $folderId !== null) {
            // Ordneransicht: alle Abläufe im Ordner, auch die von Mitgliedern eines geteilten Ordners
            if (Access::folderPermission($folderId, $uid) === null) {
                throw new HttpException(404, 'Ordner nicht gefunden.');
            }
            $where[] = 'd.folder_id = ?';
            $params[] = $folderId;
        } else {
            $where[] = 'd.user_id = ?';
            $params[] = $uid;
            if ($view === 'folder') {
                $where[] = 'd.folder_id IS NULL';
            }
        }
        if ($view === 'recent') {
            $where[] = 'd.last_used_at IS NOT NULL';
        }
        if ($q !== '') {
            $like = '%' . addcslashes($q, '%_\\') . '%';
            $where[] = '(d.title LIKE ? OR d.description LIKE ? OR d.tags LIKE ? OR EXISTS (SELECT 1 FROM screens s2 WHERE s2.deck_id = d.id AND s2.deleted_at IS NULL AND (s2.title LIKE ? OR s2.search_text LIKE ?)))';
            array_push($params, $like, $like, $like, $like, $like);
        }
        if ($tag !== '') {
            $where[] = 'FIND_IN_SET(?, d.tags) > 0';
            $params[] = $tag;
        }
        $order = match ($sort) {
            'name' => 'd.title ASC',
            'created' => 'd.created_at DESC',
            'used' => 'd.last_used_at IS NULL, d.last_used_at DESC',
            default => 'd.updated_at DESC',
        };
        if ($view === 'recent') {
            $order = 'd.last_used_at DESC';
        }
        $decks = Database::all(
            'SELECT d.*, u.name AS owner_name, (SELECT COUNT(*) FROM screens s WHERE s.deck_id = d.id AND s.deleted_at IS NULL) AS screen_count,
                    (SELECT GREATEST(MAX(s.updated_at), d.updated_at) FROM screens s WHERE s.deck_id = d.id) AS changed_at
             FROM decks d JOIN users u ON u.id = d.user_id WHERE ' . implode(' AND ', $where) . " ORDER BY $order LIMIT " . ($view === 'recent' ? 24 : 500),
            $params
        );
        $out = [];
        foreach ($decks as $d) {
            $item = DeckService::deckToArray($d, false);
            $item['screen_count'] = (int) $d['screen_count'];
            $item['changed_at'] = $d['changed_at'] ?? $d['updated_at'];
            $item['thumbs'] = $this->thumbs((int) $d['id']);
            $item['permission'] = Access::deckPermission($d, $uid);
            $item['owner_name'] = (int) $d['user_id'] === $uid ? null : $d['owner_name'];
            $out[] = $item;
        }
        $allTags = [];
        foreach (Database::all('SELECT tags FROM decks WHERE user_id = ? AND deleted_at IS NULL AND is_template = 0 AND tags IS NOT NULL', [$uid]) as $r) {
            foreach (DeckService::tags($r['tags']) as $t) {
                $allTags[$t] = true;
            }
        }
        $tags = array_keys($allTags);
        natcasesort($tags);
        return Response::json(['folders' => $folders, 'shared' => $shared, 'decks' => $out, 'tags' => array_values($tags)]);
    }

    /**
     * Mit mir geteilte Ordner samt Unterordnern. Die freigegebenen Ordner selbst erscheinen als Wurzeln
     * (parent_id null), Unterordner erben das Recht.
     */
    private function sharedFolders(int $uid): array
    {
        $roots = Database::all(
            'SELECT f.id, f.parent_id, f.name, f.color, m.permission, u.name AS owner_name
             FROM folder_members m JOIN folders f ON f.id = m.folder_id JOIN users u ON u.id = f.user_id
             WHERE m.user_id = ? AND f.deleted_at IS NULL AND f.user_id <> ? ORDER BY f.name',
            [$uid, $uid]
        );
        $out = [];
        $seen = [];
        $queue = [];
        foreach ($roots as $r) {
            $id = (int) $r['id'];
            $out[$id] = ['id' => $id, 'parent_id' => null, 'name' => $r['name'], 'color' => $r['color'], 'permission' => $r['permission'], 'owner_name' => $r['owner_name'], 'root' => true];
            $seen[$id] = true;
            $queue[] = $id;
        }
        // Unterordner (Breitensuche, begrenzt)
        for ($i = 0; $i < count($queue) && $i < 500; $i++) {
            $parent = $queue[$i];
            foreach (Database::all('SELECT id, name, color FROM folders WHERE parent_id = ? AND deleted_at IS NULL ORDER BY sort_order, name', [$parent]) as $c) {
                $cid = (int) $c['id'];
                if (isset($seen[$cid])) {
                    continue;
                }
                $seen[$cid] = true;
                $out[$cid] = ['id' => $cid, 'parent_id' => $parent, 'name' => $c['name'], 'color' => $c['color'], 'permission' => $out[$parent]['permission'], 'owner_name' => $out[$parent]['owner_name'], 'root' => false];
                $queue[] = $cid;
            }
        }
        foreach ($out as &$f) {
            $f['deck_count'] = (int) Database::value('SELECT COUNT(*) FROM decks WHERE folder_id = ? AND deleted_at IS NULL AND is_template = 0', [$f['id']]);
        }
        unset($f);
        return array_values($out);
    }

    /** Bis zu 4 Vorschaubilder der ersten Screens. */
    private function thumbs(int $deckId): array
    {
        $rows = Database::all('SELECT id, thumbnail_path, background FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position LIMIT 4', [$deckId]);
        return array_map(static fn ($r) => [
            'screen_id' => (int) $r['id'],
            'url' => $r['thumbnail_path'] ? '/thumbs/' . $r['id'] . '?v=' . rawurlencode((string) $r['thumbnail_path']) : null,
            'background' => $r['background'] ? json_decode($r['background'], true) : null,
        ], $rows);
    }

    private function trash(int $uid): array
    {
        // Nur die „obersten“ gelöschten Ordner (deren Elternordner nicht mit demselben Zeitstempel gelöscht wurde)
        $folders = Database::all(
            'SELECT f.id, f.name, f.color, f.deleted_at FROM folders f
             LEFT JOIN folders p ON p.id = f.parent_id
             WHERE f.user_id = ? AND f.deleted_at IS NOT NULL AND (p.id IS NULL OR p.deleted_at IS NULL OR p.deleted_at <> f.deleted_at)
             ORDER BY f.deleted_at DESC',
            [$uid]
        );
        $decks = Database::all(
            'SELECT d.id, d.title, d.deleted_at, (SELECT COUNT(*) FROM screens s WHERE s.deck_id = d.id AND s.deleted_at IS NULL) AS screen_count
             FROM decks d LEFT JOIN folders f ON f.id = d.folder_id
             WHERE d.user_id = ? AND d.is_template = 0 AND d.deleted_at IS NOT NULL AND (f.id IS NULL OR f.deleted_at IS NULL OR f.deleted_at <> d.deleted_at)
             ORDER BY d.deleted_at DESC',
            [$uid]
        );
        $screens = Database::all(
            'SELECT s.id, s.title, s.position, s.deleted_at, s.thumbnail_path, d.id AS deck_id, d.title AS deck_title
             FROM screens s JOIN decks d ON d.id = s.deck_id
             WHERE d.user_id = ? AND d.deleted_at IS NULL AND s.deleted_at IS NOT NULL ORDER BY s.deleted_at DESC',
            [$uid]
        );
        foreach ($screens as &$s) {
            $s['thumb'] = $s['thumbnail_path'] ? '/thumbs/' . $s['id'] . '?v=' . rawurlencode((string) $s['thumbnail_path']) : null;
            unset($s['thumbnail_path']);
        }
        unset($s);
        return ['trash' => ['folders' => $folders, 'decks' => $decks, 'screens' => $screens]];
    }
}
