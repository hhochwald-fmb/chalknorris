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
use ChalkNorris\Services\ScreenContent;
use ChalkNorris\Services\TodoSync;

final class ScreenApiController
{
    /** Neuer Screen im Ablauf: {"after_id": 12} oder {"copy_of": 12} */
    public function create(Request $req, string $deckId): Response
    {
        $deck = Access::deck((int) $deckId, false, 'edit');
        $count = (int) Database::value('SELECT COUNT(*) FROM screens WHERE deck_id = ? AND deleted_at IS NULL', [$deck['id']]);
        if ($count >= DeckService::MAX_SCREENS) {
            throw new HttpException(409, 'Ein Ablauf kann höchstens ' . DeckService::MAX_SCREENS . ' Screens enthalten.');
        }
        $from = null;
        $position = $count;
        $copyOf = (int) $req->input('copy_of', 0);
        $afterId = (int) $req->input('after_id', 0);
        if ($copyOf > 0) {
            $from = Access::screen($copyOf);
            $from['title'] = $from['title'] !== '' ? mb_substr($from['title'] . ' (Kopie)', 0, 200) : '';
            $afterId = $copyOf;
        }
        if ($afterId > 0) {
            $after = Access::screen($afterId);
            if ((int) $after['deck_id'] === (int) $deck['id']) {
                $position = (int) $after['position'] + 1;
            }
        }
        $id = Database::transaction(static function () use ($deck, $position, $from) {
            $id = DeckService::addScreen((int) $deck['id'], $position, $from);
            DeckService::renumber((int) $deck['id']);
            return $id;
        });
        if ($from !== null) {
            DeckService::copyThumb((int) $from['id'], $id);
        }
        return Response::json(DeckService::screenToArray(Access::screen($id)), 201);
    }

    public function update(Request $req, string $id): Response
    {
        $screen = Access::screen((int) $id);
        $data = $req->all();
        $set = [];
        $params = [];
        if (array_key_exists('content', $data)) {
            $content = ScreenContent::normalizeContent($data['content']);
            $set[] = 'content = ?';
            $params[] = json_encode($content, JSON_UNESCAPED_UNICODE);
            $set[] = 'search_text = ?';
            $params[] = ScreenContent::searchText($content);
        }
        if (array_key_exists('background', $data)) {
            $set[] = 'background = ?';
            $params[] = json_encode(ScreenContent::normalizeBackground($data['background'], (int) Auth::id()));
        }
        if (array_key_exists('title', $data)) {
            $set[] = 'title = ?';
            $params[] = $req->str('title', 200);
        }
        if (array_key_exists('duration_sec', $data)) {
            $d = $data['duration_sec'];
            $set[] = 'duration_sec = ?';
            $params[] = ($d === null || $d === '' || (int) $d <= 0) ? null : min(86400, (int) $d);
        }
        if (array_key_exists('transition', $data)) {
            $set[] = 'transition = ?';
            $params[] = $data['transition'] === 'fade' ? 'fade' : 'none';
        }
        if (array_key_exists('on_enter', $data)) {
            $action = is_array($data['on_enter']) ? ($data['on_enter']['action'] ?? 'none') : 'none';
            $set[] = 'on_enter = ?';
            $params[] = in_array($action, ['start-timers'], true) ? json_encode(['action' => $action]) : null;
        }
        if ($set) {
            $params[] = $screen['id'];
            Database::run('UPDATE screens SET ' . implode(', ', $set) . ' WHERE id = ?', $params);
            Database::run('UPDATE decks SET updated_at = NOW() WHERE id = ?', [$screen['deck_id']]);
            if (isset($content)) {
                TodoSync::syncScreen((int) $screen['id'], (int) $screen['deck_id'], $content);
            }
        }
        $fresh = Access::screen((int) $id);
        return Response::json(['ok' => true, 'updated_at' => $fresh['updated_at'], 'content' => json_decode((string) $fresh['content'], true)]);
    }

    public function delete(Request $req, string $id): Response
    {
        $screen = Access::screen((int) $id);
        $count = (int) Database::value('SELECT COUNT(*) FROM screens WHERE deck_id = ? AND deleted_at IS NULL', [$screen['deck_id']]);
        if ($count <= 1) {
            throw new HttpException(409, 'Ein Ablauf braucht mindestens einen Screen.');
        }
        Database::run('UPDATE screens SET deleted_at = NOW() WHERE id = ?', [$screen['id']]);
        DeckService::renumber((int) $screen['deck_id']);
        return Response::json(['ok' => true, 'message' => 'Screen in den Papierkorb gelegt.']);
    }

    public function restore(Request $req, string $id): Response
    {
        $screen = Access::screen((int) $id, true);
        if ($screen['deleted_at'] === null) {
            throw new HttpException(409, 'Der Screen liegt nicht im Papierkorb.');
        }
        $pos = (int) Database::value('SELECT COUNT(*) FROM screens WHERE deck_id = ? AND deleted_at IS NULL', [$screen['deck_id']]);
        Database::run('UPDATE screens SET deleted_at = NULL, position = ? WHERE id = ?', [min((int) $screen['position'], $pos), $screen['id']]);
        Database::run('UPDATE screens SET position = position + 1 WHERE deck_id = ? AND deleted_at IS NULL AND id <> ? AND position >= ?', [$screen['deck_id'], $screen['id'], min((int) $screen['position'], $pos)]);
        DeckService::renumber((int) $screen['deck_id']);
        return Response::json(['ok' => true, 'message' => 'Screen wiederhergestellt.', 'screen' => DeckService::screenToArray(Access::screen((int) $id))]);
    }

    public function destroy(Request $req, string $id): Response
    {
        $screen = Access::screen((int) $id, true);
        if ($screen['deleted_at'] === null) {
            throw new HttpException(409, 'Lege den Screen zuerst in den Papierkorb.');
        }
        Database::run('DELETE FROM screens WHERE id = ?', [$screen['id']]);
        DeckService::deleteThumb((int) $screen['id']);
        return Response::json(['ok' => true, 'message' => 'Screen endgültig gelöscht.']);
    }

    /** Vorschaubild (WebP oder PNG, im Browser per Canvas erzeugt) als Rohdaten im Body. */
    public function thumbnail(Request $req, string $id): Response
    {
        $screen = Access::screen((int) $id);
        $data = $req->rawBody();
        if (strlen($data) > 400 * 1024 || strlen($data) < 32) {
            throw new HttpException(413, 'Vorschaubild ungültig oder zu groß.');
        }
        $isWebp = str_starts_with($data, 'RIFF') && substr($data, 8, 4) === 'WEBP';
        $isPng = str_starts_with($data, "\x89PNG\r\n\x1a\n");
        $isJpeg = str_starts_with($data, "\xFF\xD8\xFF");
        if (!$isWebp && !$isPng && !$isJpeg) {
            throw new HttpException(415, 'Vorschaubild muss WebP, PNG oder JPEG sein.');
        }
        file_put_contents(DeckService::thumbPath((int) $screen['id']), $data, LOCK_EX);
        $version = ($isWebp ? 'webp' : ($isPng ? 'png' : 'jpg')) . '-' . time();
        // updated_at nicht verändern, damit Vorschaubilder keine „Änderung“ auslösen
        Database::run('UPDATE screens SET thumbnail_path = ?, updated_at = updated_at WHERE id = ?', [$version, $screen['id']]);
        return Response::json(['ok' => true, 'thumb' => '/thumbs/' . $screen['id'] . '?v=' . $version]);
    }
}
