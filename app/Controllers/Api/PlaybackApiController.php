<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;

/**
 * Laufzustand beim Präsentieren (aktueller Screen, Todo-Schritt, Startzeiten, Pausen).
 * Das Display spiegelt ihn alle 5 s und bei jedem Wechsel hierher; nach einem Browser-Neustart
 * oder auf einem anderen Gerät wird so an derselben Stelle fortgesetzt.
 */
final class PlaybackApiController
{
    private const MAX_BYTES = 65536;
    /** Erlaubte Fernbedienungs-Befehle → zulässiger Bereich für arg (null = ohne). */
    private const COMMANDS = [
        'hello' => null, 'next' => null, 'prev' => null, 'toggle' => null, 'restart' => null,
        'goto' => [0, 999], 'step_next' => null, 'step_prev' => null, 'add_time' => [-600, 600], 'blank' => null,
    ];
    private const MAX_AGE_SEC = 30; // ältere Befehle werden nicht mehr ausgeführt

    public function show(Request $req, string $deckId): Response
    {
        $deck = Access::deck((int) $deckId, false, 'view');
        $row = Database::one('SELECT device_key, state, updated_at FROM playback_states WHERE deck_id = ? ORDER BY updated_at DESC LIMIT 1', [$deck['id']]);
        return Response::json([
            'state' => $row ? json_decode($row['state'], true) : null,
            'updated_at' => $row['updated_at'] ?? null,
        ]);
    }

    public function save(Request $req, string $deckId): Response
    {
        $deck = Access::deck((int) $deckId, false, 'view');
        $key = (string) $req->input('device_key', '');
        if (!preg_match('/^[A-Za-z0-9_-]{8,64}$/', $key)) {
            throw new HttpException(422, 'Ungültige Gerätekennung.');
        }
        $state = $req->input('state');
        if (!is_array($state)) {
            throw new HttpException(422, 'Ungültiger Zustand.');
        }
        $json = json_encode($state, JSON_UNESCAPED_UNICODE);
        if ($json === false || strlen($json) > self::MAX_BYTES) {
            throw new HttpException(413, 'Zustand zu groß.');
        }
        Database::run(
            'INSERT INTO playback_states (deck_id, device_key, state) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE state = VALUES(state), updated_at = NOW()',
            [$deck['id'], $key, $json]
        );
        Database::run('UPDATE decks SET last_used_at = NOW(), updated_at = updated_at WHERE id = ?', [$deck['id']]);
        return Response::json(['ok' => true]);
    }

    /** Display holt neue Befehle (ohne after: nur die aktuelle Position, nichts Altes nachholen). */
    public function commands(Request $req, string $deckId): Response
    {
        $deck = Access::deck((int) $deckId, false, 'view');
        if (!isset($req->query['after'])) {
            return Response::json(['last' => (int) Database::value('SELECT COALESCE(MAX(id), 0) FROM remote_commands WHERE deck_id = ?', [$deck['id']]), 'commands' => []]);
        }
        $rows = Database::all(
            'SELECT id, command, arg FROM remote_commands WHERE deck_id = ? AND id > ? AND created_at > NOW() - INTERVAL ' . self::MAX_AGE_SEC . ' SECOND ORDER BY id LIMIT 50',
            [$deck['id'], (int) $req->query['after']]
        );
        $last = (int) $req->query['after'];
        $out = [];
        foreach ($rows as $r) {
            $last = (int) $r['id'];
            $out[] = ['command' => $r['command'], 'arg' => $r['arg'] === null ? null : (int) $r['arg']];
        }
        return Response::json(['last' => $last, 'commands' => $out]);
    }

    public function command(Request $req, string $deckId): Response
    {
        $deck = Access::deck((int) $deckId, false, 'view');
        $cmd = (string) $req->input('command', '');
        if (!array_key_exists($cmd, self::COMMANDS)) {
            throw new HttpException(422, 'Unbekannter Befehl.');
        }
        $arg = null;
        if (self::COMMANDS[$cmd] !== null) {
            $arg = (int) $req->input('arg', 0);
            [$min, $max] = self::COMMANDS[$cmd];
            if ($arg < $min || $arg > $max) {
                throw new HttpException(422, 'Ungültiger Wert.');
            }
        }
        $recent = (int) Database::value('SELECT COUNT(*) FROM remote_commands WHERE deck_id = ? AND created_at > NOW() - INTERVAL 1 MINUTE', [$deck['id']]);
        if ($recent >= 120) {
            throw new HttpException(429, 'Zu viele Befehle – bitte kurz warten.');
        }
        Database::insert('remote_commands', ['deck_id' => $deck['id'], 'command' => $cmd, 'arg' => $arg]);
        return Response::json(['ok' => true]);
    }

    public function reset(Request $req, string $deckId): Response
    {
        $deck = Access::deck((int) $deckId, false, 'view');
        Database::run('DELETE FROM playback_states WHERE deck_id = ?', [$deck['id']]);
        return Response::json(['ok' => true]);
    }
}
