<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\AuditLog;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\ChalkExchange;

/**
 * Vorlagen: Admin veröffentlicht einen Ablauf als eingefrorene Kopie (decks.is_template = 1);
 * alle Lehrkräfte können daraus einen eigenen Ablauf anlegen.
 */
final class TemplateApiController
{
    public function index(Request $req): Response
    {
        $rows = Database::all(
            'SELECT t.id, t.title, t.description, t.deck_id, t.created_at, u.name AS published_by_name,
                    (SELECT COUNT(*) FROM screens s WHERE s.deck_id = t.deck_id AND s.deleted_at IS NULL) AS screen_count
             FROM templates t JOIN decks d ON d.id = t.deck_id AND d.deleted_at IS NULL
             LEFT JOIN users u ON u.id = t.published_by ORDER BY t.title'
        );
        $out = [];
        foreach ($rows as $r) {
            $thumbs = Database::all('SELECT id, thumbnail_path, background FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position LIMIT 1', [$r['deck_id']]);
            $t = $thumbs[0] ?? null;
            $out[] = [
                'id' => (int) $r['id'],
                'deck_id' => (int) $r['deck_id'],
                'title' => $r['title'],
                'description' => (string) $r['description'],
                'screen_count' => (int) $r['screen_count'],
                'published_by' => $r['published_by_name'],
                'thumb' => $t && $t['thumbnail_path'] ? '/thumbs/' . $t['id'] . '?v=' . rawurlencode((string) $t['thumbnail_path']) : null,
                'background' => $t && $t['background'] ? json_decode($t['background'], true) : null,
            ];
        }
        return Response::json(['templates' => $out, 'canManage' => Auth::isAdmin()]);
    }

    private function texts(Request $req): array
    {
        $title = $req->str('title', 200);
        if ($title === '') {
            throw new HttpException(422, 'Bitte gib einen Titel an.', ['title' => 'Bitte gib einen Titel an.']);
        }
        return [$title, mb_substr(trim($req->str('description', 1000)), 0, 1000)];
    }

    /** Admin: Ablauf als Vorlage veröffentlichen (Kopie mit Medien, ohne Schülernamen). */
    public function publish(Request $req): Response
    {
        $deck = Access::deck((int) $req->input('deck_id', 0), false, 'view');
        [$title, $desc] = $this->texts($req);
        $copy = ChalkExchange::copyDeck($deck, (int) Auth::id(), null, $title);
        Database::run('UPDATE decks SET is_template = 1, folder_id = NULL WHERE id = ?', [$copy['id']]);
        $id = Database::insert('templates', ['deck_id' => $copy['id'], 'title' => $title, 'description' => $desc ?: null, 'published_by' => Auth::id()]);
        AuditLog::log(Auth::id(), 'admin.template_published', 'template', $id, ['title' => $title]);
        return Response::json(['ok' => true, 'id' => $id, 'message' => 'Als Vorlage veröffentlicht. Alle Lehrkräfte sehen sie unter „Vorlagen“.'], 201);
    }

    public function update(Request $req, string $id): Response
    {
        $t = $this->find((int) $id);
        [$title, $desc] = $this->texts($req);
        Database::run('UPDATE templates SET title = ?, description = ? WHERE id = ?', [$title, $desc ?: null, $t['id']]);
        Database::run('UPDATE decks SET title = ? WHERE id = ?', [$title, $t['deck_id']]);
        return Response::json(['ok' => true, 'message' => 'Vorlage gespeichert.']);
    }

    public function delete(Request $req, string $id): Response
    {
        $t = $this->find((int) $id);
        // Die eingefrorene Kopie gehört zur Vorlage und verschwindet mit ihr (Papierkorb des Admins)
        Database::run('DELETE FROM templates WHERE id = ?', [$t['id']]);
        Database::run('UPDATE decks SET deleted_at = NOW(), is_template = 0 WHERE id = ?', [$t['deck_id']]);
        AuditLog::log(Auth::id(), 'admin.template_deleted', 'template', (int) $t['id'], ['title' => $t['title']]);
        return Response::json(['ok' => true, 'message' => 'Vorlage entfernt.']);
    }

    /** Neuen eigenen Ablauf aus einer Vorlage anlegen. */
    public function use(Request $req, string $id): Response
    {
        $t = $this->find((int) $id);
        $deck = Database::one('SELECT * FROM decks WHERE id = ? AND deleted_at IS NULL', [$t['deck_id']]);
        if ($deck === null) {
            throw new HttpException(404, 'Vorlage nicht gefunden.');
        }
        $folder = Access::folderIdOrNull($req->input('folder_id'));
        $r = ChalkExchange::copyDeck($deck, (int) Auth::id(), $folder, (string) $t['title']);
        return Response::json(['ok' => true, 'id' => $r['id'], 'redirect' => '/edit/' . $r['id'], 'message' => 'Ablauf aus Vorlage angelegt.'], 201);
    }

    private function find(int $id): array
    {
        $t = Database::one('SELECT * FROM templates WHERE id = ?', [$id]);
        if ($t === null) {
            throw new HttpException(404, 'Vorlage nicht gefunden.');
        }
        return $t;
    }
}
