<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;

/** Abläufe (Decks) und ihre Screens: anlegen, kopieren, in JSON umwandeln. */
final class DeckService
{
    public const MAX_SCREENS = 100;

    public static function create(int $userId, string $title, ?int $folderId): int
    {
        return Database::transaction(static function () use ($userId, $title, $folderId) {
            $deckId = Database::insert('decks', [
                'user_id' => $userId,
                'folder_id' => $folderId,
                'title' => $title,
                'settings' => json_encode(new \stdClass()),
            ]);
            self::addScreen($deckId, 0);
            return $deckId;
        });
    }

    public static function addScreen(int $deckId, int $position, ?array $from = null): int
    {
        Database::run('UPDATE screens SET position = position + 1 WHERE deck_id = ? AND position >= ?', [$deckId, $position]);
        $id = Database::insert('screens', [
            'deck_id' => $deckId,
            'position' => $position,
            'title' => $from['title'] ?? '',
            'duration_sec' => $from['duration_sec'] ?? null,
            'transition' => $from['transition'] ?? 'none',
            'on_enter' => $from['on_enter'] ?? null,
            'background' => $from['background'] ?? json_encode(ScreenContent::defaultBackground()),
            'content' => $from['content'] ?? json_encode(ScreenContent::emptyContent()),
            'search_text' => $from['search_text'] ?? '',
            'thumbnail_path' => null,
        ]);
        if ($from !== null && isset($from['content'])) {
            TodoSync::syncScreen($id, $deckId, json_decode((string) $from['content'], true) ?: []);
        }
        return $id;
    }

    /** Positionen lückenlos 0..n-1 machen. */
    public static function renumber(int $deckId): void
    {
        $ids = Database::all('SELECT id FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position, id', [$deckId]);
        foreach ($ids as $i => $row) {
            Database::run('UPDATE screens SET position = ? WHERE id = ?', [$i, $row['id']]);
        }
    }

    public static function duplicate(array $deck, int $userId, ?string $title = null, ?int $folderId = -1): int
    {
        return Database::transaction(static function () use ($deck, $userId, $title, $folderId) {
            $newId = Database::insert('decks', [
                'user_id' => $userId,
                'folder_id' => $folderId === -1 ? $deck['folder_id'] : $folderId,
                'title' => $title ?? mb_substr($deck['title'] . ' (Kopie)', 0, 200),
                'play_mode' => $deck['play_mode'],
                'lesson_minutes' => $deck['lesson_minutes'],
                'tags' => $deck['tags'],
                'settings' => $deck['settings'],
            ]);
            $screens = Database::all('SELECT * FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position', [$deck['id']]);
            $map = [];
            foreach ($screens as $i => $s) {
                $sid = self::addScreen($newId, $i, $s);
                $map[(int) $s['id']] = $sid;
                self::copyThumb((int) $s['id'], $sid);
            }
            // Verknüpfte Screens in Todo-Schritten auf die Kopien umbiegen
            foreach ($map as $sid) {
                $content = json_decode((string) Database::value('SELECT content FROM screens WHERE id = ?', [$sid]), true) ?: [];
                if (!str_contains(json_encode($content), '"todo"')) {
                    continue;
                }
                $content = TodoSync::remapContent($content, $map);
                Database::run('UPDATE screens SET content = ? WHERE id = ?', [json_encode($content, JSON_UNESCAPED_UNICODE), $sid]);
                TodoSync::syncScreen($sid, $newId, $content);
            }
            return $newId;
        });
    }

    public static function thumbPath(int $screenId): string
    {
        return CN_ROOT . '/storage/thumbs/' . $screenId . '.img';
    }

    public static function copyThumb(int $from, int $to): void
    {
        $src = self::thumbPath($from);
        if (is_file($src)) {
            copy($src, self::thumbPath($to));
            $v = Database::value('SELECT thumbnail_path FROM screens WHERE id = ?', [$from]);
            Database::run('UPDATE screens SET thumbnail_path = ? WHERE id = ?', [$v, $to]);
        }
    }

    public static function deleteThumb(int $screenId): void
    {
        $p = self::thumbPath($screenId);
        if (is_file($p)) {
            unlink($p);
        }
    }

    public static function screenToArray(array $s): array
    {
        return [
            'id' => (int) $s['id'],
            'deck_id' => (int) $s['deck_id'],
            'position' => (int) $s['position'],
            'title' => $s['title'],
            'duration_sec' => $s['duration_sec'] === null ? null : (int) $s['duration_sec'],
            'transition' => $s['transition'],
            'on_enter' => $s['on_enter'] ? json_decode($s['on_enter'], true) : null,
            'background' => $s['background'] ? json_decode($s['background'], true) : ScreenContent::defaultBackground(),
            'content' => $s['content'] ? json_decode($s['content'], true) : ScreenContent::emptyContent(),
            'thumb' => $s['thumbnail_path'] ? '/thumbs/' . $s['id'] . '?v=' . rawurlencode((string) $s['thumbnail_path']) : null,
            'updated_at' => $s['updated_at'],
        ];
    }

    public static function deckToArray(array $d, bool $withScreens = true): array
    {
        $out = [
            'id' => (int) $d['id'],
            'title' => $d['title'],
            'description' => $d['description'] ?? null,
            'folder_id' => $d['folder_id'] === null ? null : (int) $d['folder_id'],
            'play_mode' => $d['play_mode'],
            'lesson_minutes' => (int) $d['lesson_minutes'],
            'tags' => self::tags($d['tags']),
            'settings' => $d['settings'] ? json_decode($d['settings'], true) : new \stdClass(),
            'last_used_at' => $d['last_used_at'],
            'created_at' => $d['created_at'],
            'updated_at' => $d['updated_at'],
        ];
        if ($withScreens) {
            $screens = Database::all('SELECT * FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position, id', [$d['id']]);
            $out['screens'] = array_map([self::class, 'screenToArray'], $screens);
        }
        return $out;
    }

    /** Schlagwörter: kommagetrennt gespeichert, als Liste geliefert. */
    public static function tags(?string $raw): array
    {
        if ($raw === null || trim($raw) === '') {
            return [];
        }
        return array_values(array_unique(array_filter(array_map('trim', explode(',', $raw)), static fn ($t) => $t !== '')));
    }

    public static function normalizeTags(mixed $tags): ?string
    {
        if (is_string($tags)) {
            $tags = explode(',', $tags);
        }
        if (!is_array($tags)) {
            return null;
        }
        $clean = [];
        foreach ($tags as $t) {
            $t = mb_substr(trim(str_replace(',', ' ', (string) $t)), 0, 40);
            if ($t !== '' && !in_array(mb_strtolower($t), array_map('mb_strtolower', $clean), true)) {
                $clean[] = $t;
            }
        }
        return $clean ? mb_substr(implode(',', array_slice($clean, 0, 15)), 0, 500) : null;
    }
}
