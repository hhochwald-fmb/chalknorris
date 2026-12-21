<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Helfersystem: Kacheln (Vornamen oder Gruppen) mit Status „arbeitet / brauche Hilfe / fertig / kann helfen“.
 *
 * Ohne Sitzung läuft alles nur im Browser der Tafel. Erst „Für iPads öffnen“ legt die Kacheln hier ab;
 * Schülergeräte sehen nur die Kachel-Namen und ihren eigenen Status, nie die der anderen.
 * Beim Schließen – spätestens nach SESSION_HOURS – werden Kachel-Namen, Gruppennamen und alle Status gelöscht.
 * Gespeichert wird keine Geräte-ID und keine IP; jedes Gerät darf jede Kachel umschalten.
 * TODO(Entscheidung): Keine Bindung Gerät ↔ Kachel – einfacher bei geteilten iPads, Missbrauch sieht man an der Tafel.
 */
final class HelperService
{
    public const STATUSES = ['work', 'help', 'done', 'helper'];
    public const MAX_TILES = 40;
    public const MAX_GROUPS = 12;
    public const LABEL_MAX = 40;
    public const NAME_MAX = 20;
    public const SESSION_HOURS = 4;

    /** Widget ↔ Datensatz (ohne Namen, solange keine Sitzung offen ist). */
    public static function ensure(int $screenId, string $widgetUid): array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{1,40}$/', $widgetUid)) {
            throw new HttpException(422, 'Ungültiges Widget.');
        }
        Database::run(
            "INSERT INTO helper_boards (screen_id, widget_uid, tiles) VALUES (?, ?, '[]')
             ON DUPLICATE KEY UPDATE id = id",
            [$screenId, $widgetUid]
        );
        $board = Database::one('SELECT * FROM helper_boards WHERE screen_id = ? AND widget_uid = ?', [$screenId, $widgetUid]);
        return self::expire($board);
    }

    /**
     * Kacheln aus den Angaben des Widgets. Vornamen: Kennung aus Name und Vorkommen, damit ein Status
     * beim Ändern der Liste beim richtigen Kind bleibt. Gruppen: g1 … gN.
     * @return list<array{id:string,label:string}>
     */
    public static function tiles(string $mode, mixed $names, mixed $count): array
    {
        if ($mode === 'groups') {
            $n = max(1, min(self::MAX_GROUPS, is_numeric($count) ? (int) $count : 6));
            return array_map(static fn (int $i) => ['id' => 'g' . $i, 'label' => 'Gruppe ' . $i], range(1, $n));
        }
        $out = [];
        $seen = [];
        foreach (is_array($names) ? $names : [] as $name) {
            $label = is_scalar($name) ? self::clean((string) $name, self::LABEL_MAX) : '';
            if ($label === '' || count($out) >= self::MAX_TILES) {
                continue;
            }
            $seen[$label] = ($seen[$label] ?? 0) + 1;
            $out[] = ['id' => 'n' . substr(hash('sha256', $label . '#' . $seen[$label]), 0, 12), 'label' => $label];
        }
        return $out;
    }

    public static function mode(mixed $mode): string
    {
        return $mode === 'groups' ? 'groups' : 'names';
    }

    /** Sitzung öffnen: Kacheln ablegen, alle Status auf „arbeitet“. */
    public static function open(array $board, string $mode, array $tiles): void
    {
        if ($tiles === []) {
            throw new HttpException(422, 'Trage zuerst Namen ein oder wähle eine Klassenliste.');
        }
        $code = $board['status'] === 'open' && $board['join_code'] ? $board['join_code'] : JoinCode::create();
        Database::transaction(static function () use ($board, $mode, $tiles, $code): void {
            Database::run('DELETE FROM helper_states WHERE board_id = ?', [$board['id']]);
            Database::run(
                "UPDATE helper_boards SET status = 'open', mode = ?, tiles = ?, join_code = ?, opened_at = NOW(), closed_at = NULL WHERE id = ?",
                [$mode, json_encode($tiles, JSON_UNESCAPED_UNICODE), $code, $board['id']]
            );
        });
    }

    /** Kacheln während der Sitzung ändern (z. B. Liste bearbeitet); Status weggefallener Kacheln verschwinden. */
    public static function setTiles(array $board, string $mode, array $tiles): void
    {
        self::requireOpen($board);
        Database::transaction(static function () use ($board, $mode, $tiles): void {
            Database::run('UPDATE helper_boards SET mode = ?, tiles = ? WHERE id = ?', [$mode, json_encode($tiles, JSON_UNESCAPED_UNICODE), $board['id']]);
            $ids = array_column($tiles, 'id');
            foreach (Database::all('SELECT tile_id FROM helper_states WHERE board_id = ?', [$board['id']]) as $row) {
                if (!in_array($row['tile_id'], $ids, true)) {
                    Database::run('DELETE FROM helper_states WHERE board_id = ? AND tile_id = ?', [$board['id'], $row['tile_id']]);
                }
            }
        });
    }

    /** Sitzung beenden: Namen, Gruppennamen und Status löschen, Code freigeben. */
    public static function close(array $board): void
    {
        Database::transaction(static function () use ($board): void {
            Database::run('DELETE FROM helper_states WHERE board_id = ?', [$board['id']]);
            Database::run(
                "UPDATE helper_boards SET status = 'closed', tiles = '[]', join_code = NULL, closed_at = NOW() WHERE id = ?",
                [$board['id']]
            );
        });
    }

    /** Vergessene Sitzung nach SESSION_HOURS schließen (bei jedem Zugriff geprüft). */
    public static function expire(array $board): array
    {
        if ($board['status'] === 'open' && $board['opened_at'] !== null
            && strtotime((string) $board['opened_at']) < time() - self::SESSION_HOURS * 3600) {
            self::close($board);
            return Database::one('SELECT * FROM helper_boards WHERE id = ?', [$board['id']]);
        }
        return $board;
    }

    public static function setStatus(array $board, string $tileId, string $status): void
    {
        self::requireTile($board, $tileId);
        if (!in_array($status, self::STATUSES, true)) {
            throw new HttpException(422, 'Ungültiger Status.');
        }
        Database::run(
            'INSERT INTO helper_states (board_id, tile_id, status) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = VALUES(status)',
            [$board['id'], $tileId, $status]
        );
    }

    /** Gruppenname setzen (leer = wieder „Gruppe N“). Wortfilter wie bei Abstimmungen. */
    public static function setName(array $board, string $tileId, mixed $name): ?string
    {
        self::requireTile($board, $tileId);
        if ($board['mode'] !== 'groups') {
            throw new HttpException(422, 'Namen gibt es nur bei Gruppen.');
        }
        $clean = is_string($name) ? self::clean($name, self::NAME_MAX) : '';
        if ($clean !== '' && PollService::filtered($clean)) {
            throw new HttpException(422, 'Bitte wählt einen anderen Namen.');
        }
        $value = $clean === '' ? null : $clean;
        Database::run(
            'INSERT INTO helper_states (board_id, tile_id, name) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name)',
            [$board['id'], $tileId, $value]
        );
        return $value;
    }

    /** Alle wieder auf „arbeitet“ (Gruppennamen bleiben). */
    public static function reset(array $board): void
    {
        self::requireOpen($board);
        Database::run("UPDATE helper_states SET status = 'work' WHERE board_id = ?", [$board['id']]);
    }

    // ---------------------------------------------------------------- Auslesen

    /** @return list<array{id:string,label:string}> */
    public static function tileList(array $board): array
    {
        $t = json_decode((string) $board['tiles'], true);
        return is_array($t) ? $t : [];
    }

    /** @return array<string,array{status:string,name:?string}> */
    private static function states(array $board): array
    {
        $out = [];
        foreach (Database::all('SELECT tile_id, status, name FROM helper_states WHERE board_id = ?', [$board['id']]) as $r) {
            $out[$r['tile_id']] = ['status' => $r['status'], 'name' => $r['name']];
        }
        return $out;
    }

    /** Stand für die Tafel: alle Kacheln mit Status. */
    public static function state(array $board): array
    {
        $states = self::states($board);
        $tiles = array_map(static fn (array $t) => [
            'id' => $t['id'],
            'label' => $t['label'],
            'name' => $states[$t['id']]['name'] ?? null,
            'status' => $states[$t['id']]['status'] ?? 'work',
        ], self::tileList($board));
        return [
            'id' => (int) $board['id'],
            'status' => $board['status'],
            'mode' => $board['mode'],
            'code' => $board['status'] === 'open' ? $board['join_code'] : null,
            'tiles' => $tiles,
            'version' => self::version($board, $states),
        ];
    }

    /** Stand für ein Schülergerät: Kachel-Namen und nur der eigene Status. */
    public static function publicView(array $board, ?string $tileId): array
    {
        if ($board['status'] !== 'open') {
            return ['status' => $board['status'], 'mode' => $board['mode'], 'tiles' => [], 'mine' => null];
        }
        $states = self::states($board);
        $tiles = array_map(static fn (array $t) => ['id' => $t['id'], 'label' => $states[$t['id']]['name'] ?? $t['label']], self::tileList($board));
        $mine = null;
        if ($tileId !== null && in_array($tileId, array_column($tiles, 'id'), true)) {
            $mine = ['id' => $tileId, 'status' => $states[$tileId]['status'] ?? 'work', 'name' => $states[$tileId]['name'] ?? null];
        }
        return ['status' => 'open', 'mode' => $board['mode'], 'tiles' => $tiles, 'mine' => $mine];
    }

    public static function version(array $board, ?array $states = null): string
    {
        $states ??= self::states($board);
        ksort($states);
        return substr(hash('sha256', json_encode([$board['status'], $board['join_code'], $board['mode'], $board['tiles'], $states])), 0, 16);
    }

    // ---------------------------------------------------------------- Hilfen

    private static function requireOpen(array $board): void
    {
        if ($board['status'] !== 'open') {
            throw new HttpException(409, 'Das Helfersystem ist gerade nicht geöffnet.');
        }
    }

    private static function requireTile(array $board, string $tileId): void
    {
        self::requireOpen($board);
        if (!in_array($tileId, array_column(self::tileList($board), 'id'), true)) {
            throw new HttpException(404, 'Diesen Namen gibt es nicht mehr. Wähle noch einmal.');
        }
    }

    /** Leerzeichen zusammenfassen, Steuerzeichen entfernen, kürzen. */
    private static function clean(string $v, int $max): string
    {
        $v = preg_replace('/[\x00-\x1F\x7F]/u', '', $v) ?? '';
        $v = trim(preg_replace('/\s+/u', ' ', $v) ?? '');
        return mb_substr($v, 0, $max);
    }
}
