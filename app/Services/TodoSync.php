<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;

/**
 * Spiegelt die Todo-Listen eines Screens (Widgets vom Typ „todo“ im Screen-JSON) in die Tabellen
 * todo_lists/todo_steps. Der Editor bearbeitet die Schritte im Widget; relational liegen sie, damit
 * Auswertungen und die Ablaufsteuerung sie direkt abfragen können.
 * TODO(Entscheidung): Quelle der Wahrheit ist das Screen-JSON; die Tabellen werden bei jedem Speichern neu geschrieben.
 */
final class TodoSync
{
    private const MODES = ['list', 'checklist', 'manual', 'auto', 'clock'];
    private const MAX_STEPS = 60;

    public static function syncScreen(int $screenId, int $deckId, array $content): void
    {
        $deckScreens = array_map('intval', array_column(
            Database::all('SELECT id FROM screens WHERE deck_id = ? AND deleted_at IS NULL', [$deckId]),
            'id'
        ));
        $seen = [];
        foreach ($content['widgets'] ?? [] as $w) {
            if (($w['type'] ?? '') !== 'todo') {
                continue;
            }
            $cfg = is_array($w['config'] ?? null) ? $w['config'] : [];
            $mode = in_array($cfg['mode'] ?? null, self::MODES, true) ? $cfg['mode'] : 'auto';
            $settings = json_encode([
                'title' => mb_substr((string) ($cfg['title'] ?? ''), 0, 200),
                'lessonMinutes' => max(5, min(600, (int) ($cfg['lessonMinutes'] ?? 45))),
                'compact' => (bool) ($cfg['compact'] ?? false),
            ], JSON_UNESCAPED_UNICODE);
            $uid = (string) $w['uid'];
            $seen[] = $uid;

            $listId = Database::value('SELECT id FROM todo_lists WHERE screen_id = ? AND widget_uid = ?', [$screenId, $uid]);
            if ($listId === null) {
                $listId = Database::insert('todo_lists', ['screen_id' => $screenId, 'widget_uid' => $uid, 'mode' => $mode, 'settings' => $settings]);
            } else {
                Database::run('UPDATE todo_lists SET mode = ?, settings = ? WHERE id = ?', [$mode, $settings, $listId]);
                Database::run('DELETE FROM todo_steps WHERE todo_list_id = ?', [$listId]);
            }
            $steps = array_slice(is_array($cfg['steps'] ?? null) ? array_values($cfg['steps']) : [], 0, self::MAX_STEPS);
            foreach ($steps as $pos => $st) {
                if (!is_array($st)) {
                    continue;
                }
                $dur = isset($st['duration']) && is_numeric($st['duration']) && (int) $st['duration'] > 0 ? min(86400, (int) $st['duration']) : null;
                $start = is_string($st['startTime'] ?? null) && preg_match('/^(\d{1,2}):(\d{2})$/', $st['startTime'], $m) && (int) $m[1] < 24 && (int) $m[2] < 60
                    ? sprintf('%02d:%02d:00', $m[1], $m[2]) : null;
                $linked = isset($st['screenId']) && in_array((int) $st['screenId'], $deckScreens, true) ? (int) $st['screenId'] : null;
                Database::insert('todo_steps', [
                    'todo_list_id' => $listId,
                    'position' => $pos,
                    'title' => mb_substr(trim((string) ($st['title'] ?? '')), 0, 200),
                    'description' => mb_substr((string) ($st['desc'] ?? ''), 0, 2000) ?: null,
                    'duration_sec' => $dur,
                    'start_time' => $start,
                    'social_form' => mb_substr((string) ($st['social'] ?? ''), 0, 30) ?: null,
                    'linked_screen_id' => $linked,
                    'is_break' => !empty($st['isBreak']) ? 1 : 0,
                    'sound' => mb_substr((string) ($st['sound'] ?? ''), 0, 60) ?: null,
                    'warn_before' => !empty($st['warn']) ? 1 : 0,
                ]);
            }
        }
        // Todo-Listen, deren Widget gelöscht wurde
        if ($seen) {
            $in = implode(',', array_fill(0, count($seen), '?'));
            Database::run("DELETE FROM todo_lists WHERE screen_id = ? AND widget_uid NOT IN ($in)", array_merge([$screenId], $seen));
        } else {
            Database::run('DELETE FROM todo_lists WHERE screen_id = ?', [$screenId]);
        }
    }

    /** Beim Kopieren eines Ablaufs: verknüpfte Screens in Todo-Schritten auf die Kopien umbiegen. */
    public static function remapContent(array $content, array $map): array
    {
        foreach ($content['widgets'] ?? [] as $i => $w) {
            if (($w['type'] ?? '') !== 'todo' || !is_array($w['config']['steps'] ?? null)) {
                continue;
            }
            foreach ($w['config']['steps'] as $k => $st) {
                if (isset($st['screenId'])) {
                    $content['widgets'][$i]['config']['steps'][$k]['screenId'] = $map[(int) $st['screenId']] ?? null;
                }
            }
        }
        return $content;
    }
}
