<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Response;

/** Uploads prüfen (finfo, Whitelist, Größe, Kontingent) und Dateien mit Rechteprüfung ausliefern. */
final class MediaService
{
    /** Erlaubte MIME-Typen → [Typ, Dateiendung]. SVG ist bewusst nicht erlaubt. */
    public const MIME = [
        'image/jpeg' => ['image', 'jpg'],
        'image/png' => ['image', 'png'],
        'image/gif' => ['image', 'gif'],
        'image/webp' => ['image', 'webp'],
        'application/pdf' => ['pdf', 'pdf'],
        // Einzelne HTML-Datei (z. B. Claude-Artefakt) – nur abgeschottet ausgeliefert, siehe htmlSandboxCsp()
        'text/html' => ['html', 'html'],
        'video/mp4' => ['video', 'mp4'],
        'video/webm' => ['video', 'webm'],
        'audio/mpeg' => ['audio', 'mp3'],
        'audio/ogg' => ['audio', 'ogg'],
        'audio/wav' => ['audio', 'wav'],
        'audio/x-wav' => ['audio', 'wav'],
        'audio/mp4' => ['audio', 'm4a'],
    ];

    public static function dir(): string
    {
        return CN_ROOT . '/storage/uploads';
    }

    public static function quotaBytes(int $userId): int
    {
        $q = Database::value('SELECT storage_quota_mb FROM users WHERE id = ?', [$userId]);
        $mb = $q === null ? Settings::int('default_quota_mb') : (int) $q;
        return $mb * 1024 * 1024;
    }

    public static function usedBytes(int $userId): int
    {
        return (int) Database::value('SELECT COALESCE(SUM(size_bytes), 0) FROM media WHERE user_id = ?', [$userId]);
    }

    /** @param array $file Eintrag aus $_FILES */
    public static function upload(int $userId, array $file): array
    {
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            $msg = match ($file['error'] ?? 0) {
                UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE => 'Die Datei ist zu groß.',
                UPLOAD_ERR_NO_FILE => 'Es wurde keine Datei ausgewählt.',
                default => 'Der Upload ist fehlgeschlagen.',
            };
            throw new HttpException(422, $msg);
        }
        return self::store($userId, (string) $file['tmp_name'], (string) $file['name'], is_uploaded_file((string) $file['tmp_name']));
    }

    /**
     * Datei prüfen (Größe, Kontingent, finfo-Whitelist) und unter Zufallsnamen ablegen.
     * $uploaded: echte HTTP-Uploads werden mit move_uploaded_file verschoben, sonst umbenannt (Import, Tests).
     */
    public static function store(int $userId, string $tmpPath, string $originalName, bool $uploaded = false): array
    {
        $size = (int) filesize($tmpPath);
        $max = Settings::int('max_upload_mb') * 1024 * 1024;
        if ($size > $max) {
            throw new HttpException(413, 'Die Datei ist zu groß (maximal ' . Settings::int('max_upload_mb') . ' MB).');
        }
        if (self::usedBytes($userId) + $size > self::quotaBytes($userId)) {
            throw new HttpException(413, 'Dein Speicherkontingent ist erschöpft. Lösche nicht mehr benötigte Medien.');
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($tmpPath) ?: '';
        if (!isset(self::MIME[$mime])) {
            throw new HttpException(415, 'Dieser Dateityp ist nicht erlaubt. Erlaubt sind Bilder (JPG, PNG, GIF, WebP), PDF, MP4/WebM, MP3/OGG/WAV und HTML-Dateien.');
        }
        if ($mime === 'text/html' && !preg_match('/\.html?$/i', $originalName)) {
            throw new HttpException(415, 'HTML-Dateien müssen auf .html enden.');
        }
        [$type, $ext] = self::MIME[$mime];
        $name = bin2hex(random_bytes(16)) . '.' . $ext;
        if (!is_dir(self::dir())) {
            mkdir(self::dir(), 0770, true);
        }
        $target = self::dir() . '/' . $name;
        $moved = $uploaded ? move_uploaded_file($tmpPath, $target) : rename($tmpPath, $target);
        if (!$moved) {
            throw new HttpException(500, 'Die Datei konnte nicht gespeichert werden.');
        }
        $original = mb_substr(preg_replace('/[^\p{L}\p{N} ._()-]/u', '_', basename($originalName)) ?: 'datei', 0, 200);
        $id = Database::insert('media', [
            'user_id' => $userId, 'type' => $type, 'original_name' => $original,
            'path' => $name, 'size_bytes' => $size, 'mime' => $mime,
        ]);
        return self::row((int) $id);
    }

    public static function row(int $id): array
    {
        $m = Database::one('SELECT id, type, original_name, size_bytes, mime, created_at FROM media WHERE id = ?', [$id]);
        $m['url'] = '/media/' . $id;
        return $m;
    }

    /** Anzeigename bereinigen (wie beim Upload); die Dateiendung bleibt erhalten. */
    public static function cleanName(string $name, string $old): string
    {
        $name = trim(preg_replace('/[^\p{L}\p{N} ._()-]/u', '_', $name) ?? '');
        if ($name === '' || trim($name, '._ ') === '') {
            throw new HttpException(422, 'Bitte gib einen Namen ein.', ['name' => 'Bitte gib einen Namen ein.']);
        }
        $ext = pathinfo($old, PATHINFO_EXTENSION);
        if ($ext !== '' && strcasecmp(pathinfo($name, PATHINFO_EXTENSION), $ext) !== 0) {
            $name .= '.' . $ext;
        }
        return mb_substr($name, 0, 200);
    }

    /**
     * Wo werden die eigenen Medien verwendet? mediaId => Liste der Screens [deck_id, deck, screen_id, screen].
     * Durchsucht Screens nicht gelöschter Abläufe; aufgeführt werden nur Abläufe, die die Person sehen darf
     * (andere zählen unter „hidden“). Ein Durchlauf für alle Medien, keine eigene Verweistabelle.
     */
    public static function usage(int $userId, ?int $onlyId = null): array
    {
        $own = array_map('intval', array_column(Database::all('SELECT id FROM media WHERE user_id = ?' . ($onlyId ? ' AND id = ?' : ''), $onlyId ? [$userId, $onlyId] : [$userId]), 'id'));
        if ($own === []) {
            return [];
        }
        $own = array_flip($own);
        $rows = Database::all(
            "SELECT s.id, s.title, s.content, s.background, d.id AS deck_id, d.title AS deck_title, d.user_id, d.folder_id, d.is_template, d.deleted_at
               FROM screens s JOIN decks d ON d.id = s.deck_id
              WHERE s.deleted_at IS NULL AND d.deleted_at IS NULL
                AND (s.content LIKE '%\"mediaId%' OR s.background LIKE '%\"mediaId%')
              ORDER BY d.title, s.position"
        );
        $out = [];
        $visible = [];
        foreach ($rows as $r) {
            $ids = [];
            self::collectIds(json_decode((string) $r['content'], true), $ids);
            self::collectIds(json_decode((string) $r['background'], true), $ids);
            foreach (array_unique($ids) as $id) {
                if (!isset($own[$id])) {
                    continue;
                }
                $deckId = (int) $r['deck_id'];
                $visible[$deckId] ??= Access::deckPermission($r, $userId) !== null;
                $out[$id][] = $visible[$deckId]
                    ? ['deck_id' => $deckId, 'deck' => $r['deck_title'], 'screen_id' => (int) $r['id'], 'screen' => $r['title']]
                    : ['hidden' => true];
            }
        }
        return $out;
    }

    /** Alle Werte von mediaId/mediaIds in einer verschachtelten Struktur einsammeln. */
    private static function collectIds(mixed $node, array &$ids): void
    {
        if (!is_array($node)) {
            return;
        }
        foreach ($node as $k => $v) {
            if ($k === 'mediaId' && is_numeric($v)) {
                $ids[] = (int) $v;
            } elseif ($k === 'mediaIds' && is_array($v)) {
                foreach ($v as $x) {
                    if (is_numeric($x)) {
                        $ids[] = (int) $x;
                    }
                }
            } elseif (is_array($v)) {
                self::collectIds($v, $ids);
            }
        }
    }

    public static function delete(array $media): void
    {
        Database::run('DELETE FROM media WHERE id = ?', [$media['id']]);
        $path = self::dir() . '/' . basename((string) $media['path']);
        if (is_file($path)) {
            unlink($path);
        }
    }

    /**
     * Abschottung für hochgeladenes HTML: eigene, „herkunftslose“ Umgebung (sandbox ohne allow-same-origin).
     * Die Seite kann weder Cookies/Sitzung noch die API von ChalkNorris nutzen und keine Daten senden (connect-src 'none').
     * Externe Skripte/Styles/Bilder (CDNs) nur, wenn die Administration es erlaubt.
     */
    public static function htmlSandboxCsp(): string
    {
        $ext = Settings::get('html_external') === '1' ? ' https:' : '';
        return implode('; ', [
            'sandbox allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock',
            "default-src 'none'",
            "script-src 'unsafe-inline' 'unsafe-eval' blob: data:$ext",
            "style-src 'unsafe-inline' data:$ext",
            "img-src data: blob:$ext",
            "font-src data:$ext",
            'media-src data: blob:',
            'worker-src blob:',
            "connect-src 'none'",
            "frame-src 'none'",
            "form-action 'none'",
            "base-uri 'none'",
            "frame-ancestors 'self'",
        ]);
    }

    /** Datei ausliefern, mit HTTP-Range-Unterstützung (Safari braucht das für Videos). */
    public static function serveFile(string $path, string $mime, string $downloadName = ''): Response
    {
        if (!is_file($path)) {
            throw new HttpException(404, 'Datei nicht gefunden.');
        }
        $size = filesize($path);
        $start = 0;
        $end = $size - 1;
        $status = 200;
        $range = $_SERVER['HTTP_RANGE'] ?? '';
        if (preg_match('/^bytes=(\d*)-(\d*)$/', $range, $m) && ($m[1] !== '' || $m[2] !== '')) {
            if ($m[1] === '') {
                $start = max(0, $size - (int) $m[2]);
            } else {
                $start = (int) $m[1];
                $end = $m[2] === '' ? $end : min($end, (int) $m[2]);
            }
            if ($start > $end || $start >= $size) {
                return new Response('', 416, ['Content-Range' => "bytes */$size"]);
            }
            $status = 206;
        }
        $length = $end - $start + 1;
        $headers = [
            'Content-Type' => $mime,
            'Content-Length' => (string) $length,
            'Accept-Ranges' => 'bytes',
            'Cache-Control' => 'private, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline' . ($downloadName !== '' ? "; filename*=UTF-8''" . rawurlencode($downloadName) : ''),
        ];
        if ($mime === 'text/html') {
            // Auch bei direktem Aufruf nie mit den Rechten von ChalkNorris ausführen
            $headers['Content-Security-Policy'] = self::htmlSandboxCsp();
            $headers['Content-Type'] = 'text/html; charset=utf-8';
            $headers['Cross-Origin-Opener-Policy'] = 'same-origin';
            $headers['Referrer-Policy'] = 'no-referrer';
            $headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';
        }
        if ($status === 206) {
            $headers['Content-Range'] = "bytes $start-$end/$size";
        }
        return new Response('', $status, $headers, static function () use ($path, $start, $length): void {
            $fh = fopen($path, 'rb');
            fseek($fh, $start);
            $left = $length;
            while ($left > 0 && !feof($fh)) {
                $chunk = fread($fh, (int) min(65536, $left));
                echo $chunk;
                $left -= strlen($chunk);
                flush();
            }
            fclose($fh);
        });
    }
}
