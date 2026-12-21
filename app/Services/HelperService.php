<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Helfersystem: Kacheln (Vornamen oder Gruppen) mit Status „arbeitet / brauche Hilfe / fertig / kann helfen“.
 *
 * Ohne Sitzung läuft alles nur im Browser der Tafel. Erst „Für iPads öffnen“ legt die Kacheln hier ab;
 * Schülergeräte sehen nur die Kachel-Namen und ihren eigenen Status, nie die der anderen.
 * Ein Gerät wählt genau eine Kachel; bei Vornamen gehört jede Kachel höchstens einem Gerät (die Lehrkraft
 * kann sie an der Tafel freigeben). Gruppen dürfen von mehreren Geräten gewählt werden.
 * Gespeichert wird dafür nur ein HMAC-Hash der zufälligen Geräte-ID je Sitzung, keine IP.
 * Beim Schließen – spätestens nach SESSION_HOURS – werden Kachel-Namen, Gruppennamen, Status und Zuordnungen gelöscht.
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
            Database::run('DELETE FROM helper_claims WHERE board_id = ?', [$board['id']]);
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
            foreach (['helper_states', 'helper_claims'] as $table) {
                foreach (Database::all("SELECT DISTINCT tile_id FROM $table WHERE board_id = ?", [$board['id']]) as $row) {
                    if (!in_array($row['tile_id'], $ids, true)) {
                        Database::run("DELETE FROM $table WHERE board_id = ? AND tile_id = ?", [$board['id'], $row['tile_id']]);
                    }
                }
            }
        });
    }

    /** Sitzung beenden: Namen, Gruppennamen und Status löschen, Code freigeben. */
    public static function close(array $board): void
    {
        Database::transaction(static function () use ($board): void {
            Database::run('DELETE FROM helper_states WHERE board_id = ?', [$board['id']]);
            Database::run('DELETE FROM helper_claims WHERE board_id = ?', [$board['id']]);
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

    // ---------------------------------------------------------------- Geräte ↔ Kacheln

    /** Gerätekennung → Hash je Sitzung (gleiches Gerät, andere Tafel = anderer Hash). */
    public static function deviceHash(int $boardId, string $deviceKey): string
    {
        return hash_hmac('sha256', 'helper:' . $boardId . ':' . $deviceKey, (string) Config::get('app_secret'));
    }

    /** Kachel des Geräts oder null. */
    public static function ownTile(array $board, string $deviceHash): ?string
    {
        $t = Database::value('SELECT tile_id FROM helper_claims WHERE board_id = ? AND device_hash = ?', [$board['id'], $deviceHash]);
        return is_string($t) ? $t : null;
    }

    /**
     * Gerät wählt eine Kachel (eine frühere Wahl dieses Geräts wird ersetzt).
     * Vornamen: schon von einem anderen Gerät gewählt → 409. Die Sperre auf die Tafel-Zeile verhindert,
     * dass zwei Geräte gleichzeitig denselben Namen bekommen.
     */
    public static function claim(array $board, string $tileId, string $deviceHash): void
    {
        self::requireTile($board, $tileId);
        Database::transaction(static function () use ($board, $tileId, $deviceHash): void {
            Database::value('SELECT id FROM helper_boards WHERE id = ? FOR UPDATE', [$board['id']]);
            if ($board['mode'] === 'names') {
                $other = Database::value(
                    'SELECT 1 FROM helper_claims WHERE board_id = ? AND tile_id = ? AND device_hash <> ?',
                    [$board['id'], $tileId, $deviceHash]
                );
                if ($other !== null) {
                    throw new HttpException(409, 'Dieser Name ist schon auf einem anderen Gerät gewählt. Frag deine Lehrkraft, wenn das nicht stimmt.');
                }
            }
            Database::run(
                'INSERT INTO helper_claims (board_id, device_hash, tile_id) VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE tile_id = VALUES(tile_id), created_at = NOW()',
                [$board['id'], $deviceHash, $tileId]
            );
        });
    }

    /** Gerät gibt seine Kachel frei („Nicht du?“). */
    public static function release(array $board, string $deviceHash): void
    {
        Database::run('DELETE FROM helper_claims WHERE board_id = ? AND device_hash = ?', [$board['id'], $deviceHash]);
    }

    /** Lehrkraft gibt eine Kachel an der Tafel frei (falsches Kind, anderes iPad). */
    public static function releaseTile(array $board, string $tileId): void
    {
        self::requireTile($board, $tileId);
        Database::run('DELETE FROM helper_claims WHERE board_id = ? AND tile_id = ?', [$board['id'], $tileId]);
    }

    /** @return array<string,int> Kachel → Anzahl Geräte */
    private static function claims(array $board): array
    {
        $out = [];
        foreach (Database::all('SELECT tile_id, COUNT(*) AS n FROM helper_claims WHERE board_id = ? GROUP BY tile_id', [$board['id']]) as $r) {
            $out[$r['tile_id']] = (int) $r['n'];
        }
        return $out;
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
        $claims = self::claims($board);
        $tiles = array_map(static fn (array $t) => [
            'id' => $t['id'],
            'label' => $t['label'],
            'name' => $states[$t['id']]['name'] ?? null,
            'status' => $states[$t['id']]['status'] ?? 'work',
            'devices' => $claims[$t['id']] ?? 0,
        ], self::tileList($board));
        return [
            'id' => (int) $board['id'],
            'status' => $board['status'],
            'mode' => $board['mode'],
            'code' => $board['status'] === 'open' ? $board['join_code'] : null,
            'tiles' => $tiles,
            'version' => self::version($board, $states, $claims),
        ];
    }

    /**
     * Stand für ein Schülergerät: Kachel-Namen, bei Vornamen „vergeben“ (von einem anderen Gerät gewählt),
     * und nur der eigene Status.
     */
    public static function publicView(array $board, string $deviceHash): array
    {
        if ($board['status'] !== 'open') {
            return ['status' => $board['status'], 'mode' => $board['mode'], 'tiles' => [], 'mine' => null];
        }
        $states = self::states($board);
        $own = self::ownTile($board, $deviceHash);
        $claims = $board['mode'] === 'names' ? self::claims($board) : [];
        $tiles = array_map(static fn (array $t) => [
            'id' => $t['id'],
            'label' => $states[$t['id']]['name'] ?? $t['label'],
            'taken' => $t['id'] !== $own && ($claims[$t['id']] ?? 0) > 0,
        ], self::tileList($board));
        $mine = null;
        if ($own !== null && in_array($own, array_column($tiles, 'id'), true)) {
            $mine = ['id' => $own, 'status' => $states[$own]['status'] ?? 'work', 'name' => $states[$own]['name'] ?? null];
        }
        return ['status' => 'open', 'mode' => $board['mode'], 'tiles' => $tiles, 'mine' => $mine];
    }

    public static function version(array $board, ?array $states = null, ?array $claims = null): string
    {
        $states ??= self::states($board);
        $claims ??= self::claims($board);
        ksort($states);
        ksort($claims);
        return substr(hash('sha256', json_encode([$board['status'], $board['join_code'], $board['mode'], $board['tiles'], $states, $claims])), 0, 16);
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
