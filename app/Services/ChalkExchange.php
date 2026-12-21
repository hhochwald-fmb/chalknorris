<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Austauschformat für Abläufe: .chalk-Datei (ZIP mit chalk.json + Medien) oder reines JSON
 * (z. B. von einer KI erzeugt). Beschreibung des Formats: docs/import-format.md.
 *
 * Beim Import wird nichts aus dem Archiv blind übernommen: Inhalte laufen durch dieselbe
 * Normalisierung wie im Editor, Medien durch dieselben Prüfungen wie Uploads, Dateien werden
 * nur über die im JSON genannten Namen gelesen (kein Entpacken, keine Pfade aus dem Archiv).
 */
final class ChalkExchange
{
    public const FORMAT = 'chalknorris-deck';
    public const VERSION = 1;
    public const MAX_MEDIA = 200;
    public const MAX_JSON_BYTES = 20 * 1024 * 1024;
    private const MAX_THUMB_BYTES = 2 * 1024 * 1024;

    // ------------------------------------------------------------------ Export

    /** Baut die .chalk-Datei und liefert den Pfad einer temporären Datei. */
    public static function export(array $deck): string
    {
        $screens = Database::all('SELECT * FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position, id', [$deck['id']]);
        $mediaIds = [];
        $outScreens = [];
        foreach ($screens as $s) {
            $content = self::scrubPersonal(json_decode((string) $s['content'], true) ?: ScreenContent::emptyContent(), true);
            $bg = json_decode((string) $s['background'], true) ?: ScreenContent::defaultBackground();
            self::collectMediaIds($content, $mediaIds);
            self::collectMediaIds($bg, $mediaIds);
            $outScreens[] = [
                'ref' => (int) $s['id'],
                'title' => $s['title'],
                'duration_sec' => $s['duration_sec'] === null ? null : (int) $s['duration_sec'],
                'transition' => $s['transition'],
                'on_enter' => $s['on_enter'] ? json_decode((string) $s['on_enter'], true) : null,
                'background' => $bg,
                'content' => $content,
            ];
        }

        $tmp = self::tmpFile('export');
        $zip = new \ZipArchive();
        if ($zip->open($tmp, \ZipArchive::CREATE | \ZipArchive::OVERWRITE) !== true) {
            throw new HttpException(500, 'Die Exportdatei konnte nicht angelegt werden.');
        }
        // Nur Medien, die rechtmäßig im Ablauf stecken (Besitzerin darf ihn bearbeiten); fremde IDs werden ignoriert
        $media = [];
        if ($mediaIds) {
            $in = implode(',', array_fill(0, count($mediaIds), '?'));
            $rows = Database::all("SELECT * FROM media WHERE id IN ($in)", array_keys($mediaIds));
            foreach ($rows as $m) {
                if (!Access::mediaBelongsTo($m, $deck)) {
                    continue;
                }
                $path = MediaService::dir() . '/' . basename((string) $m['path']);
                if (!is_file($path)) {
                    continue;
                }
                $ext = MediaService::MIME[$m['mime']][1] ?? 'bin';
                $file = 'media/' . (int) $m['id'] . '.' . $ext;
                $zip->addFile($path, $file);
                $media[] = ['ref' => (int) $m['id'], 'type' => $m['type'], 'name' => $m['original_name'], 'mime' => $m['mime'], 'file' => $file];
            }
        }
        foreach ($screens as $s) {
            $thumb = DeckService::thumbPath((int) $s['id']);
            if ($s['thumbnail_path'] && is_file($thumb)) {
                $zip->addFile($thumb, 'thumbs/' . (int) $s['id'] . '.img');
                foreach ($outScreens as &$os) {
                    if ($os['ref'] === (int) $s['id']) {
                        $os['thumb'] = ['file' => 'thumbs/' . (int) $s['id'] . '.img', 'format' => explode('-', (string) $s['thumbnail_path'])[0]];
                    }
                }
                unset($os);
            }
        }

        $doc = [
            'format' => self::FORMAT,
            'version' => self::VERSION,
            'app_version' => CN_VERSION,
            'exported_at' => date('c'),
            'deck' => [
                'title' => $deck['title'],
                'description' => $deck['description'] ?? null,
                'play_mode' => $deck['play_mode'],
                'lesson_minutes' => (int) $deck['lesson_minutes'],
                'tags' => DeckService::tags($deck['tags']),
                'settings' => $deck['settings'] ? json_decode((string) $deck['settings'], true) : new \stdClass(),
            ],
            'screens' => $outScreens,
            'media' => $media,
        ];
        $zip->addFromString('chalk.json', (string) json_encode($doc, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        $zip->close();
        return $tmp;
    }

    /**
     * Ablauf als Kopie in ein (anderes) Konto übernehmen – über Export/Import, damit Medien mitkopiert
     * und Schülernamen entfernt werden. Für „Kopie senden“, Kopien aus geteilten Ordnern und Vorlagen.
     */
    public static function copyDeck(array $deck, int $toUser, ?int $folderId = null, ?string $title = null): array
    {
        $path = self::export($deck);
        try {
            $r = self::import($toUser, $path, $folderId);
        } finally {
            @unlink($path);
        }
        if ($title !== null) {
            Database::run('UPDATE decks SET title = ? WHERE id = ?', [mb_substr($title, 0, 200), $r['id']]);
            $r['title'] = $title;
        }
        return $r;
    }

    /** Dateiname für den Download, z. B. „Optik-Einstieg.chalk“. */
    /** Schlüssel, die im KI-Beispiel nichts zu suchen haben (interne IDs, Medien, Klassenlisten, Laufzustand). */
    private const AI_DROP_KEYS = ['id', 'uid', 'pollId', 'mediaId', 'mediaIds', 'listId', 'drawn', 'current', 'screenId', 'locked', 'z'];

    /**
     * Ablauf als Stilbeispiel für die KI-Vorlage: gleiches Format wie die Anleitung (Widgets direkt am
     * Screen, Minuten statt Sekunden, Screen-Nummern statt IDs), ohne Medien, IDs und Schülernamen.
     */
    public static function aiExample(array $deck): array
    {
        $screens = Database::all('SELECT id, title, background, content FROM screens WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position, id', [$deck['id']]);
        $number = [];
        foreach ($screens as $i => $s) {
            $number[(int) $s['id']] = $i + 1;
        }
        $out = [];
        foreach ($screens as $s) {
            $content = self::scrubPersonal(json_decode((string) $s['content'], true) ?: ScreenContent::emptyContent(), true);
            $bg = json_decode((string) $s['background'], true) ?: ScreenContent::defaultBackground();
            if (($bg['type'] ?? '') === 'image') {
                $bg = ['type' => 'preset', 'value' => 'chalkboard']; // eigenes Hintergrundbild kann die KI nicht übernehmen
            }
            $widgets = [];
            foreach ($content['widgets'] ?? [] as $w) {
                if (!is_array($w)) {
                    continue;
                }
                $cfg = is_array($w['config'] ?? null) ? $w['config'] : [];
                if (($w['type'] ?? '') === 'todo') {
                    $cfg['steps'] = array_map(static function ($st) use ($number) {
                        $o = ['title' => (string) ($st['title'] ?? '')];
                        if (!empty($st['duration'])) {
                            $min = round((int) $st['duration'] / 60, 1);
                            $o['minutes'] = $min == (int) $min ? (int) $min : $min;
                        }
                        foreach (['social', 'desc'] as $k) {
                            if (!empty($st[$k])) {
                                $o[$k] = $st[$k];
                            }
                        }
                        if (isset($st['screenId'], $number[(int) $st['screenId']])) {
                            $o['screen'] = $number[(int) $st['screenId']];
                        }
                        foreach (['warn', 'isBreak'] as $k) {
                            if (!empty($st[$k])) {
                                $o[$k] = true;
                            }
                        }
                        return $o;
                    }, array_values(array_filter($cfg['steps'] ?? [], 'is_array')));
                }
                $item = [
                    'type' => (string) ($w['type'] ?? ''),
                    'x' => (int) round((float) ($w['x'] ?? 0)), 'y' => (int) round((float) ($w['y'] ?? 0)),
                    'w' => (int) round((float) ($w['w'] ?? 10)), 'h' => (int) round((float) ($w['h'] ?? 10)),
                    'config' => self::dropKeys($cfg),
                ];
                if (is_array($w['look'] ?? null)) {
                    $item['look'] = $w['look']; // Aussehen (Stil/Farbe) gehört zum Stil des Beispiels
                }
                $widgets[] = $item;
            }
            $out[] = ['title' => $s['title'], 'background' => $bg, 'theme' => $content['theme'] ?? 'light', 'widgets' => $widgets];
        }
        return [
            'format' => self::FORMAT,
            'version' => self::VERSION,
            'deck' => ['title' => $deck['title'], 'play_mode' => $deck['play_mode'], 'lesson_minutes' => (int) $deck['lesson_minutes'], 'tags' => DeckService::tags($deck['tags'])],
            'screens' => $out,
        ];
    }

    private static function dropKeys(mixed $node): mixed
    {
        if (!is_array($node)) {
            return $node;
        }
        $res = [];
        foreach ($node as $k => $v) {
            if (is_string($k) && in_array($k, self::AI_DROP_KEYS, true)) {
                continue;
            }
            $res[$k] = self::dropKeys($v);
        }
        return $res;
    }

    public static function fileName(string $title): string
    {
        $base = trim((string) preg_replace('/[^\p{L}\p{N}]+/u', '-', $title), '-');
        return (mb_substr($base, 0, 60) ?: 'Ablauf') . '.chalk';
    }

    /**
     * Personenbezogenes aus Widgets entfernen: Klassenlisten-Verweise gehören zum eigenen Konto,
     * Namen und Ziehungen/Gruppen sollen eine Exportdatei nie verlassen.
     * $export = true: auch eingetippte Namen und Ergebnisse löschen; beim Import nur fremde Listen-IDs.
     * TODO(Entscheidung): Beim Glücksrad bleiben die eigenen Felder („items“) erhalten – meist Aufgaben oder Themen.
     * Gezogene Felder und das Ergebnis werden wie beim Zufallsnamen gelöscht.
     */
    private static function scrubPersonal(array $content, bool $export): array
    {
        foreach ($content['widgets'] ?? [] as $i => $w) {
            if (!is_array($w) || !is_array($w['config'] ?? null) || !in_array($w['type'] ?? '', ['randomname', 'groups', 'wheel', 'helpers'], true)) {
                continue;
            }
            $content['widgets'][$i]['config']['listId'] = null;
            if ($export) {
                foreach (['names' => '', 'drawn' => [], 'current' => '', 'groups' => []] as $k => $empty) {
                    if (array_key_exists($k, $w['config'])) {
                        $content['widgets'][$i]['config'][$k] = $empty;
                    }
                }
            }
        }
        return $content;
    }

    /** Alle Werte unter Schlüsseln „mediaId“ bzw. „mediaIds“ sammeln (rekursiv). */
    private static function collectMediaIds(mixed $node, array &$ids): void
    {
        if (!is_array($node)) {
            return;
        }
        foreach ($node as $k => $v) {
            if ($k === 'mediaId' && is_numeric($v) && (int) $v > 0) {
                $ids[(int) $v] = true;
            } elseif ($k === 'mediaIds' && is_array($v)) {
                foreach ($v as $id) {
                    if (is_numeric($id) && (int) $id > 0) {
                        $ids[(int) $id] = true;
                    }
                }
            } elseif (is_array($v)) {
                self::collectMediaIds($v, $ids);
            }
        }
    }

    /** mediaId-Werte über die Zuordnung alter → neuer IDs ersetzen; Unbekanntes wird null. */
    private static function remapMediaIds(mixed $node, array $map): mixed
    {
        if (!is_array($node)) {
            return $node;
        }
        foreach ($node as $k => $v) {
            if ($k === 'mediaId') {
                $node[$k] = is_numeric($v) ? ($map[(int) $v] ?? null) : null;
            } elseif ($k === 'mediaIds' && is_array($v)) {
                $node[$k] = array_values(array_filter(array_map(static fn ($id) => is_numeric($id) ? ($map[(int) $id] ?? null) : null, $v)));
            } elseif (is_array($v)) {
                $node[$k] = self::remapMediaIds($v, $map);
            }
        }
        return $node;
    }

    // ------------------------------------------------------------------ Import

    /**
     * Importiert eine .chalk- oder .json-Datei als neuen Ablauf.
     * @return array{id:int, title:string, screens:int, media:int, skipped:int}
     */
    public static function import(int $userId, string $path, ?int $folderId): array
    {
        $zip = null;
        $head = (string) file_get_contents($path, false, null, 0, 4);
        if ($head === "PK\x03\x04") {
            $zip = new \ZipArchive();
            if ($zip->open($path, \ZipArchive::RDONLY) !== true) {
                throw new HttpException(422, 'Die Datei ist beschädigt oder kein ChalkNorris-Export.');
            }
            $stat = $zip->statName('chalk.json');
            if ($stat === false || $stat['size'] > self::MAX_JSON_BYTES) {
                throw new HttpException(422, 'In der Datei fehlt die Beschreibung (chalk.json).');
            }
            $json = (string) $zip->getFromName('chalk.json');
        } else {
            if (filesize($path) > self::MAX_JSON_BYTES) {
                throw new HttpException(413, 'Die Datei ist zu groß.');
            }
            $json = (string) file_get_contents($path);
        }
        $doc = self::parseJson($json);

        try {
            return self::importDoc($userId, $doc, $zip, $folderId);
        } finally {
            $zip?->close();
        }
    }

    /** JSON lesen; Codeblöcke aus KI-Antworten (```json … ```) werden toleriert. */
    public static function parseJson(string $json): array
    {
        $json = trim(preg_replace('/^\xEF\xBB\xBF/', '', $json) ?? '');
        if (preg_match('/```(?:json)?\s*(\{.*\})\s*```/s', $json, $m)) {
            $json = $m[1];
        } elseif (!str_starts_with($json, '{') && ($p = strpos($json, '{')) !== false) {
            $json = substr($json, $p, (int) strrpos($json, '}') - $p + 1);
        }
        $doc = json_decode($json, true);
        if (!is_array($doc)) {
            throw new HttpException(422, 'Die Datei enthält kein gültiges JSON (' . json_last_error_msg() . ').');
        }
        if (($doc['format'] ?? self::FORMAT) !== self::FORMAT) {
            throw new HttpException(422, 'Das ist keine ChalkNorris-Datei.');
        }
        if ((int) ($doc['version'] ?? 1) > self::VERSION) {
            throw new HttpException(422, 'Diese Datei stammt aus einer neueren ChalkNorris-Version. Bitte zuerst aktualisieren.');
        }
        if (!is_array($doc['screens'] ?? null) || count($doc['screens']) === 0) {
            throw new HttpException(422, 'Die Datei enthält keine Screens.');
        }
        if (count($doc['screens']) > DeckService::MAX_SCREENS) {
            throw new HttpException(422, 'Zu viele Screens (maximal ' . DeckService::MAX_SCREENS . ').');
        }
        return $doc;
    }

    private static function importDoc(int $userId, array $doc, ?\ZipArchive $zip, ?int $folderId): array
    {
        $deckIn = is_array($doc['deck'] ?? null) ? $doc['deck'] : [];
        $title = mb_substr(trim((string) ($deckIn['title'] ?? $doc['title'] ?? '')), 0, 200) ?: 'Importierter Ablauf';

        // 1) Medien prüfen und speichern (außerhalb der Transaktion: Dateien; bei Fehler wieder weg)
        $mediaMap = [];
        $newMedia = [];
        $skipped = 0;
        if ($zip !== null && is_array($doc['media'] ?? null)) {
            $entries = array_slice($doc['media'], 0, self::MAX_MEDIA);
            $total = 0;
            foreach ($entries as $m) {
                $stat = is_array($m) && is_string($m['file'] ?? null) ? $zip->statName($m['file']) : false;
                $total += $stat ? (int) $stat['size'] : 0;
            }
            if (MediaService::usedBytes($userId) + $total > MediaService::quotaBytes($userId)) {
                throw new HttpException(413, 'Für die Medien in dieser Datei reicht dein Speicherkontingent nicht.');
            }
            try {
                foreach ($entries as $m) {
                    $ref = is_array($m) && is_numeric($m['ref'] ?? null) ? (int) $m['ref'] : 0;
                    $file = is_array($m) && is_string($m['file'] ?? null) ? $m['file'] : '';
                    $stat = $file !== '' ? $zip->statName($file) : false;
                    if ($ref <= 0 || $stat === false || $stat['size'] > Settings::int('max_upload_mb') * 1024 * 1024) {
                        $skipped++;
                        continue;
                    }
                    $tmp = self::tmpFile('media');
                    if (!self::extractTo($zip, $file, $tmp, (int) $stat['size'])) {
                        @unlink($tmp);
                        $skipped++;
                        continue;
                    }
                    try {
                        $row = MediaService::store($userId, $tmp, (string) ($m['name'] ?? basename($file)));
                        $mediaMap[$ref] = (int) $row['id'];
                        $newMedia[] = (int) $row['id'];
                    } catch (HttpException $e) {
                        @unlink($tmp);
                        if ($e->status === 413) {
                            throw $e;
                        }
                        $skipped++; // z. B. nicht erlaubter Dateityp
                    }
                }
            } catch (\Throwable $e) {
                self::dropMedia($newMedia);
                throw $e;
            }
        }

        // 2) Ablauf und Screens anlegen
        try {
            $result = Database::transaction(static function () use ($userId, $doc, $deckIn, $title, $folderId, $mediaMap, $zip) {
                $mode = in_array($deckIn['play_mode'] ?? '', ['manual', 'auto', 'todo', 'loop'], true) ? $deckIn['play_mode'] : 'manual';
                $settings = is_array($deckIn['settings'] ?? null) ? $deckIn['settings'] : [];
                $settingsJson = json_encode($settings ?: new \stdClass());
                $deckId = Database::insert('decks', [
                    'user_id' => $userId,
                    'folder_id' => $folderId,
                    'title' => $title,
                    'description' => is_string($deckIn['description'] ?? null) && trim($deckIn['description']) !== '' ? mb_substr(trim($deckIn['description']), 0, 1000) : null,
                    'play_mode' => $mode,
                    'lesson_minutes' => max(5, min(600, (int) ($deckIn['lesson_minutes'] ?? 45))),
                    'tags' => DeckService::normalizeTags($deckIn['tags'] ?? null),
                    'settings' => strlen((string) $settingsJson) > 20000 ? '{}' : $settingsJson,
                ]);
                $screenMap = [];
                $created = [];
                foreach (array_values($doc['screens']) as $i => $s) {
                    if (!is_array($s)) {
                        continue;
                    }
                    $content = ScreenContent::normalizeContent(self::scrubPersonal(self::remapMediaIds(self::lenientContent($s, max(5, min(600, (int) ($deckIn['lesson_minutes'] ?? 45)))), $mediaMap), false));
                    $bg = ScreenContent::normalizeBackground(self::remapMediaIds($s['background'] ?? null, $mediaMap), $userId);
                    $dur = $s['duration_sec'] ?? null;
                    $action = is_array($s['on_enter'] ?? null) ? ($s['on_enter']['action'] ?? '') : '';
                    $id = Database::insert('screens', [
                        'deck_id' => $deckId,
                        'position' => count($created),
                        'title' => mb_substr(trim((string) ($s['title'] ?? '')), 0, 200),
                        'duration_sec' => is_numeric($dur) && (int) $dur > 0 ? min(86400, (int) $dur) : null,
                        'transition' => ($s['transition'] ?? '') === 'fade' ? 'fade' : 'none',
                        'on_enter' => $action === 'start-timers' ? json_encode(['action' => $action]) : null,
                        'background' => json_encode($bg),
                        'content' => json_encode($content, JSON_UNESCAPED_UNICODE),
                        'search_text' => ScreenContent::searchText($content),
                    ]);
                    // Verweise in Todo-Schritten: über „ref“ (Export) oder über die Nummer (1, 2, 3 …)
                    $ref = is_numeric($s['ref'] ?? null) ? (int) $s['ref'] : $i + 1;
                    $screenMap[$ref] = $id;
                    $created[] = ['id' => $id, 'content' => $content, 'thumb' => $s['thumb'] ?? null];
                }
                foreach ($created as $c) {
                    $content = TodoSync::remapContent($c['content'], $screenMap);
                    Database::run('UPDATE screens SET content = ? WHERE id = ?', [json_encode($content, JSON_UNESCAPED_UNICODE), $c['id']]);
                    TodoSync::syncScreen($c['id'], $deckId, $content);
                    if ($zip !== null) {
                        self::importThumb($zip, $c['id'], $c['thumb']);
                    }
                }
                return ['id' => $deckId, 'title' => $title, 'screens' => count($created)];
            });
        } catch (\Throwable $e) {
            self::dropMedia($newMedia);
            throw $e;
        }
        return $result + ['media' => count($newMedia), 'skipped' => $skipped];
    }

    /**
     * Inhalt eines Screens: entweder „content“ wie im Export oder vereinfacht „widgets“ direkt
     * am Screen (KI-Format). Fehlende Positionen werden in einem einfachen Raster verteilt.
     */
    private static function lenientContent(array $s, int $lessonMinutes = 45): array
    {
        $content = is_array($s['content'] ?? null) ? $s['content'] : ['widgets' => $s['widgets'] ?? [], 'theme' => $s['theme'] ?? 'light'];
        $widgets = is_array($content['widgets'] ?? null) ? array_values($content['widgets']) : [];
        foreach ($widgets as $i => &$w) {
            if (!is_array($w)) {
                continue;
            }
            $w['config'] = is_array($w['config'] ?? null) ? $w['config'] : [];
            if (!isset($w['x'], $w['y'])) {
                $w['x'] = 4 + ($i % 2) * 48;
                $w['y'] = 6 + intdiv($i, 2) * 45;
                $w['w'] ??= 44;
                $w['h'] ??= 40;
            }
            $w['z'] ??= $i + 1;
            // Todo-Schritte: Dauer darf auch in Minuten kommen
            if (($w['type'] ?? '') === 'todo' && is_array($w['config']['steps'] ?? null)) {
                // Stundenlänge des Ablaufs übernehmen (sonst warnt die Liste bei Doppelstunden mit 45 min)
                if (!is_numeric($w['config']['lessonMinutes'] ?? null)) {
                    $w['config']['lessonMinutes'] = $lessonMinutes;
                }
                foreach ($w['config']['steps'] as &$st) {
                    if (is_array($st) && !isset($st['duration']) && is_numeric($st['minutes'] ?? null)) {
                        $st['duration'] = (int) round((float) $st['minutes'] * 60);
                    }
                    if (is_array($st) && isset($st['screen']) && !isset($st['screenId']) && is_numeric($st['screen'])) {
                        $st['screenId'] = (int) $st['screen'];
                    }
                }
                unset($st);
            }
        }
        unset($w);
        $content['widgets'] = $widgets;
        return $content;
    }

    private static function importThumb(\ZipArchive $zip, int $screenId, mixed $thumb): void
    {
        if (!is_array($thumb) || !is_string($thumb['file'] ?? null)) {
            return;
        }
        $format = in_array($thumb['format'] ?? '', ['webp', 'png', 'jpg'], true) ? $thumb['format'] : null;
        $stat = $zip->statName($thumb['file']);
        if ($format === null || $stat === false || $stat['size'] > self::MAX_THUMB_BYTES) {
            return;
        }
        $target = DeckService::thumbPath($screenId);
        if (!self::extractTo($zip, $thumb['file'], $target, (int) $stat['size'])) {
            return;
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($target) ?: '';
        if (!in_array($mime, ['image/webp', 'image/png', 'image/jpeg'], true)) {
            @unlink($target);
            return;
        }
        Database::run('UPDATE screens SET thumbnail_path = ? WHERE id = ?', [$format . '-' . time(), $screenId]);
    }

    /** Eintrag als Stream kopieren und dabei die angegebene Größe hart begrenzen (Schutz vor ZIP-Bomben). */
    private static function extractTo(\ZipArchive $zip, string $name, string $target, int $expected): bool
    {
        $in = $zip->getStream($name);
        if ($in === false) {
            return false;
        }
        $out = fopen($target, 'wb');
        $written = 0;
        while (!feof($in)) {
            $chunk = fread($in, 65536);
            if ($chunk === false) {
                break;
            }
            $written += strlen($chunk);
            if ($written > $expected) {
                fclose($in);
                fclose($out);
                @unlink($target);
                return false;
            }
            fwrite($out, $chunk);
        }
        fclose($in);
        fclose($out);
        return $written === $expected;
    }

    private static function dropMedia(array $ids): void
    {
        foreach ($ids as $id) {
            $m = Database::one('SELECT * FROM media WHERE id = ?', [$id]);
            if ($m) {
                MediaService::delete($m);
            }
        }
    }

    public static function tmpFile(string $prefix): string
    {
        $dir = CN_ROOT . '/storage/tmp';
        if (!is_dir($dir)) {
            mkdir($dir, 0770, true);
        }
        return $dir . '/' . $prefix . '-' . bin2hex(random_bytes(8));
    }
}
