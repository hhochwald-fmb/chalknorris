<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\ChalkExchange;
use ChalkNorris\Services\DeckService;

/** Abläufe: anlegen, laden, ändern, duplizieren, Reihenfolge der Screens, Papierkorb. */
final class DeckApiController
{
    public function create(Request $req): Response
    {
        $title = $req->str('title', 200) ?: 'Neuer Ablauf';
        $folder = Access::folderIdOrNull($req->input('folder_id'));
        $id = DeckService::create((int) Auth::id(), $title, $folder);
        return Response::json(['ok' => true, 'id' => $id, 'redirect' => '/edit/' . $id], 201);
    }

    public function show(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        return Response::json(DeckService::deckToArray($deck) + ['permission' => $deck['permission']]);
    }

    public function update(Request $req, string $id): Response
    {
        $data = $req->all();
        // Verschieben nur für eigene Abläufe, sonst reicht Bearbeitungsrecht
        $deck = Access::deck((int) $id, false, array_key_exists('folder_id', $data) ? 'own' : 'edit');
        $set = [];
        $params = [];
        if (array_key_exists('title', $data)) {
            $t = $req->str('title', 200);
            if ($t === '') {
                throw new HttpException(422, 'Bitte gib einen Titel an.', ['title' => 'Bitte gib einen Titel an.']);
            }
            $set[] = 'title = ?';
            $params[] = $t;
        }
        if (array_key_exists('description', $data)) {
            $desc = mb_substr(trim(str_replace("\r\n", "\n", $req->str('description', 2000))), 0, 1000);
            $set[] = 'description = ?';
            $params[] = $desc === '' ? null : $desc;
        }
        if (array_key_exists('folder_id', $data)) {
            $set[] = 'folder_id = ?';
            $params[] = Access::folderIdOrNull($data['folder_id']);
        }
        if (array_key_exists('tags', $data)) {
            $set[] = 'tags = ?';
            $params[] = DeckService::normalizeTags($data['tags']);
        }
        if (array_key_exists('play_mode', $data)) {
            if (!in_array($data['play_mode'], ['manual', 'auto', 'todo', 'loop'], true)) {
                throw new HttpException(422, 'Unbekannter Abspielmodus.');
            }
            $set[] = 'play_mode = ?';
            $params[] = $data['play_mode'];
        }
        if (array_key_exists('lesson_minutes', $data)) {
            $set[] = 'lesson_minutes = ?';
            $params[] = max(5, min(600, (int) $data['lesson_minutes']));
        }
        if (array_key_exists('settings', $data) && is_array($data['settings'])) {
            $json = json_encode($data['settings']);
            if (strlen((string) $json) > 20000) {
                throw new HttpException(413, 'Einstellungen zu groß.');
            }
            $set[] = 'settings = ?';
            $params[] = $json;
        }
        if ($set) {
            $params[] = $deck['id'];
            Database::run('UPDATE decks SET ' . implode(', ', $set) . ' WHERE id = ?', $params);
        }
        return Response::json(['ok' => true, 'deck' => DeckService::deckToArray(Access::deck((int) $id, false, 'view'), false)]);
    }

    /** Wird beim Öffnen im Editor/Präsentieren aufgerufen („Zuletzt benutzt“). */
    public function touch(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        Database::run('UPDATE decks SET last_used_at = NOW(), updated_at = updated_at WHERE id = ?', [$deck['id']]);
        return Response::json(['ok' => true]);
    }

    /** Ablauf als .chalk-Datei herunterladen (ZIP mit chalk.json und Medien). */
    /** Ablauf als Stilbeispiel für die KI-Vorlage (JSON ohne Medien, IDs und Schülernamen). */
    public function aiExample(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        return Response::json(['example' => ChalkExchange::aiExample($deck)]);
    }

    public function export(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        $path = ChalkExchange::export($deck);
        $name = ChalkExchange::fileName((string) $deck['title']);
        return new Response('', 200, [
            'Content-Type' => 'application/zip',
            'Content-Length' => (string) filesize($path),
            'Content-Disposition' => "attachment; filename=\"ablauf.chalk\"; filename*=UTF-8''" . rawurlencode($name),
            'Cache-Control' => 'no-store',
            'X-Content-Type-Options' => 'nosniff',
        ], static function () use ($path): void {
            readfile($path);
            @unlink($path);
        });
    }

    /** .chalk- oder .json-Datei als neuen Ablauf importieren. */
    public function import(Request $req): Response
    {
        $file = $_FILES['file'] ?? null;
        if (!is_array($file) || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || !is_uploaded_file((string) $file['tmp_name'])) {
            $err = is_array($file) ? ($file['error'] ?? 0) : UPLOAD_ERR_NO_FILE;
            throw new HttpException(422, in_array($err, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'Die Datei ist zu groß für den Server.' : 'Bitte wähle eine .chalk- oder .json-Datei.');
        }
        $folder = Access::folderIdOrNull($req->input('folder_id'));
        $r = ChalkExchange::import((int) Auth::id(), (string) $file['tmp_name'], $folder);
        $msg = sprintf('„%s“ importiert: %d %s', $r['title'], $r['screens'], $r['screens'] === 1 ? 'Screen' : 'Screens');
        if ($r['media']) {
            $msg .= sprintf(', %d %s', $r['media'], $r['media'] === 1 ? 'Medium' : 'Medien');
        }
        if ($r['skipped']) {
            $msg .= sprintf(' (%d Datei(en) übersprungen)', $r['skipped']);
        }
        return Response::json(['ok' => true, 'id' => $r['id'], 'message' => $msg . '.', 'redirect' => '/edit/' . $r['id']], 201);
    }

    public function duplicate(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        if ($deck['permission'] === 'own') {
            $newId = DeckService::duplicate($deck, (int) Auth::id());
            return Response::json(['ok' => true, 'id' => $newId, 'message' => 'Ablauf dupliziert.'], 201);
        }
        // Fremder Ablauf (geteilter Ordner, Vorlage): Kopie mit Medien in die eigene Bibliothek
        $r = ChalkExchange::copyDeck($deck, (int) Auth::id(), null, (string) $deck['title']);
        return Response::json(['ok' => true, 'id' => $r['id'], 'redirect' => '/edit/' . $r['id'], 'message' => 'Kopie in deiner Bibliothek angelegt (ohne Ordner).'], 201);
    }

    /** Reihenfolge der Screens: {"screen_ids": [5, 3, 4]} */
    public function order(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'edit');
        $ids = $req->input('screen_ids');
        if (!is_array($ids)) {
            throw new HttpException(422, 'Ungültige Reihenfolge.');
        }
        $own = array_map('intval', array_column(Database::all('SELECT id FROM screens WHERE deck_id = ? AND deleted_at IS NULL', [$deck['id']]), 'id'));
        $ids = array_map('intval', $ids);
        sort($own);
        $check = $ids;
        sort($check);
        if ($own !== $check) {
            throw new HttpException(409, 'Die Screens haben sich geändert. Bitte lade die Seite neu.');
        }
        Database::transaction(static function () use ($ids) {
            foreach ($ids as $i => $sid) {
                Database::run('UPDATE screens SET position = ? WHERE id = ?', [$i, $sid]);
            }
        });
        return Response::json(['ok' => true]);
    }

    public function delete(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id);
        Database::run('UPDATE decks SET deleted_at = NOW() WHERE id = ?', [$deck['id']]);
        return Response::json(['ok' => true, 'message' => 'Ablauf in den Papierkorb gelegt.']);
    }

    public function restore(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, true);
        if ($deck['deleted_at'] === null) {
            throw new HttpException(409, 'Der Ablauf liegt nicht im Papierkorb.');
        }
        // Liegt der Ordner noch im Papierkorb, auf oberste Ebene zurücklegen
        $folderOk = $deck['folder_id'] === null || Database::value('SELECT id FROM folders WHERE id = ? AND deleted_at IS NULL', [$deck['folder_id']]) !== null;
        Database::run('UPDATE decks SET deleted_at = NULL, folder_id = ? WHERE id = ?', [$folderOk ? $deck['folder_id'] : null, $deck['id']]);
        return Response::json(['ok' => true, 'message' => 'Ablauf wiederhergestellt.']);
    }

    public function destroy(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, true);
        if ($deck['deleted_at'] === null) {
            throw new HttpException(409, 'Lege den Ablauf zuerst in den Papierkorb.');
        }
        $screens = Database::all('SELECT id FROM screens WHERE deck_id = ?', [$deck['id']]);
        Database::run('DELETE FROM decks WHERE id = ?', [$deck['id']]);
        foreach ($screens as $s) {
            DeckService::deleteThumb((int) $s['id']);
        }
        return Response::json(['ok' => true, 'message' => 'Ablauf endgültig gelöscht.']);
    }

    public function emptyTrash(Request $req): Response
    {
        $uid = (int) Auth::id();
        $screens = Database::all(
            'SELECT s.id FROM screens s JOIN decks d ON d.id = s.deck_id WHERE d.user_id = ? AND (s.deleted_at IS NOT NULL OR d.deleted_at IS NOT NULL)',
            [$uid]
        );
        Database::transaction(static function () use ($uid) {
            Database::run('DELETE s FROM screens s JOIN decks d ON d.id = s.deck_id WHERE d.user_id = ? AND s.deleted_at IS NOT NULL', [$uid]);
            Database::run('DELETE FROM decks WHERE user_id = ? AND deleted_at IS NOT NULL', [$uid]);
            Database::run('DELETE FROM folders WHERE user_id = ? AND deleted_at IS NOT NULL', [$uid]);
        });
        foreach ($screens as $s) {
            DeckService::deleteThumb((int) $s['id']);
        }
        return Response::json(['ok' => true, 'message' => 'Papierkorb geleert.']);
    }
}
