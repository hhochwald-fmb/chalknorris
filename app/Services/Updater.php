<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\HttpException;

/**
 * Online-Update nach dem Vorbild von Clipo/Laborbit:
 *  - „Nach Updates suchen“ fragt das neueste GitHub-Release ab,
 *  - „Installieren“ lädt das Paket (Asset chalknorris-*.zip oder Quellcode-ZIP des Tags),
 *  - alternativ ein ZIP von Hand hochladen,
 *  - vorher Backup der betroffenen Programmdateien in storage/backups,
 *  - config/config.php und storage/ werden nie angefasst,
 *  - danach laufen die Datenbank-Migrationen.
 */
final class Updater
{
    // TODO(Entscheidung): Repository-Name angenommen (gleiches Konto wie Clipo); im Admin-Bereich änderbar.
    public const DEFAULT_REPO = 'hhochwald-fmb/chalknorris';
    public const MAX_ZIP = 60 * 1024 * 1024;
    private const HOSTS = ['api.github.com', 'github.com', 'codeload.github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com'];

    /** Wurzel der Installation (in Tests umstellbar). */
    public static string $root = CN_ROOT;

    public static function repo(): string
    {
        $r = trim(Settings::get('update_repo')) ?: self::DEFAULT_REPO;
        return preg_match('#^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$#', $r) ? $r : '';
    }

    public static function isGitCheckout(): bool
    {
        return is_dir(self::$root . '/.git');
    }

    public static function storageDir(string $sub): string
    {
        $d = self::$root . '/storage/' . $sub;
        if (!is_dir($d)) {
            @mkdir($d, 0775, true);
        }
        if (!is_dir($d) || !is_writable($d)) {
            throw new HttpException(500, "Der Ordner storage/$sub ist nicht beschreibbar. Bitte Schreibrechte setzen (chmod 775).");
        }
        return $d;
    }

    // ------------------------------------------------------------------ GitHub

    private static function httpGet(string $url, ?string $saveTo = null): string
    {
        if (parse_url($url, PHP_URL_SCHEME) !== 'https' || !in_array(parse_url($url, PHP_URL_HOST), self::HOSTS, true)) {
            throw new HttpException(422, 'Unerlaubte Update-Adresse.');
        }
        if (!function_exists('curl_init')) {
            throw new HttpException(500, 'Der Server kann keine Updates herunterladen (cURL fehlt). Bitte das ZIP von Hand hochladen.');
        }
        $ch = curl_init($url);
        $fh = $saveTo ? fopen($saveTo, 'wb') : null;
        curl_setopt_array($ch, [
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 5,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_TIMEOUT => 180,
            CURLOPT_USERAGENT => 'ChalkNorris-Updater/' . CN_VERSION,
            CURLOPT_HTTPHEADER => ['Accept: application/vnd.github+json, application/octet-stream'],
            // Bei Downloads die Größe begrenzen
            CURLOPT_NOPROGRESS => false,
            CURLOPT_XFERINFOFUNCTION => static fn ($c, $dlTotal, $dlNow) => $dlNow > self::MAX_ZIP ? 1 : 0,
        ]);
        if ($fh) {
            curl_setopt($ch, CURLOPT_FILE, $fh);
        } else {
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        }
        $res = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $err = curl_error($ch);
        curl_close($ch);
        if ($fh) {
            fclose($fh);
        }
        if ($res === false || $code >= 400) {
            if ($saveTo) {
                @unlink($saveTo);
            }
            throw new HttpException(502, match ($code) {
                404 => 'Nicht gefunden (HTTP 404) – gibt es im Repository „' . self::repo() . '“ schon ein veröffentlichtes Release?',
                403 => 'GitHub hat die Anfrage abgelehnt (HTTP 403, evtl. zu viele Anfragen). Bitte später erneut versuchen.',
                default => 'Verbindung zu GitHub fehlgeschlagen (' . ($err ?: 'HTTP ' . $code) . ').',
            });
        }
        return $fh ? '' : (string) $res;
    }

    /** @return array{version:string, name:string, notes:string, zip_url:string, newer:bool, published:string} */
    public static function checkLatest(): array
    {
        $repo = self::repo();
        if ($repo === '') {
            throw new HttpException(422, 'Kein gültiges Update-Repository eingestellt (Format: konto/projekt).');
        }
        $json = json_decode(self::httpGet("https://api.github.com/repos/$repo/releases/latest"), true);
        if (!is_array($json) || empty($json['tag_name'])) {
            throw new HttpException(502, 'Keine Release-Informationen gefunden.');
        }
        $version = ltrim((string) $json['tag_name'], 'vV');
        $zip = (string) ($json['zipball_url'] ?? '');
        foreach ($json['assets'] ?? [] as $a) {
            if (preg_match('/^chalknorris-.*\.zip$/i', (string) ($a['name'] ?? ''))) {
                $zip = (string) $a['browser_download_url'];
                break;
            }
        }
        return [
            'version' => $version,
            'name' => mb_substr((string) ($json['name'] ?? ''), 0, 200),
            'notes' => mb_substr((string) ($json['body'] ?? ''), 0, 6000),
            'zip_url' => $zip,
            'published' => (string) ($json['published_at'] ?? ''),
            'newer' => version_compare($version, CN_VERSION, '>'),
        ];
    }

    public static function downloadLatest(): string
    {
        $info = self::checkLatest();
        if (!$info['newer']) {
            throw new HttpException(409, 'Es ist bereits die neueste Version installiert.');
        }
        if ($info['zip_url'] === '') {
            throw new HttpException(502, 'Das Release enthält kein Download-Paket.');
        }
        $target = self::storageDir('tmp') . '/update-' . bin2hex(random_bytes(4)) . '.zip';
        self::httpGet($info['zip_url'], $target);
        return $target;
    }

    // ------------------------------------------------------------------ Installieren

    /** Darf ein Update diese Datei (relativer Pfad im Paket) schreiben? */
    public static function allowed(string $rel): bool
    {
        if ($rel === '' || str_contains($rel, '..') || str_contains($rel, '\\') || $rel[0] === '/' || str_contains($rel, "\0") || str_contains($rel, ':')) {
            return false;
        }
        $files = ['VERSION', 'README.md', 'CHANGELOG.md', 'LICENSE', 'CLAUDE.md', 'docker-compose.yml', 'phpunit.xml',
            '.gitignore', 'config/config.example.php'];
        if (in_array($rel, $files, true)) {
            return true;
        }
        foreach (['app/', 'bin/', 'migrations/', 'public/', 'docs/', 'docker/'] as $dir) {
            if (str_starts_with($rel, $dir)) {
                return true;
            }
        }
        return false; // config/config.php, storage/, tests/, .git … nie
    }

    /**
     * Prüft und installiert ein Update-ZIP.
     * @return array{version:string, files:int, backup:string}
     */
    public static function applyZip(string $zipPath, bool $allowSameVersion = false): array
    {
        if (!class_exists(\ZipArchive::class)) {
            throw new HttpException(500, 'Die PHP-Erweiterung „zip“ fehlt auf dem Server.');
        }
        if (!is_file($zipPath) || filesize($zipPath) > self::MAX_ZIP) {
            throw new HttpException(422, 'Update-Datei fehlt oder ist zu groß.');
        }
        $zip = new \ZipArchive();
        if ($zip->open($zipPath, \ZipArchive::RDONLY) !== true) {
            throw new HttpException(422, 'Die Datei ist kein gültiges ZIP-Archiv.');
        }
        try {
            // Wurzel des Pakets: Ordner mit VERSION und app/bootstrap.php (beim GitHub-ZIP z. B. „konto-chalknorris-1a2b3c4/“)
            $prefix = null;
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $n = (string) $zip->getNameIndex($i);
                if (preg_match('#^(.*/)?VERSION$#', $n, $m)) {
                    $p = $m[1] ?? '';
                    if ($zip->locateName($p . 'app/bootstrap.php') !== false && ($prefix === null || strlen($p) < strlen($prefix))) {
                        $prefix = $p;
                    }
                }
            }
            if ($prefix === null) {
                throw new HttpException(422, 'Das ZIP ist kein ChalkNorris-Paket (VERSION oder app/bootstrap.php fehlen).');
            }
            $newVersion = trim((string) $zip->getFromName($prefix . 'VERSION'));
            if (!preg_match('/^\d+\.\d+(\.\d+)?([.-][0-9A-Za-z.-]+)?$/', $newVersion)) {
                throw new HttpException(422, 'Ungültige Versionsangabe im Paket.');
            }
            $cmp = version_compare($newVersion, CN_VERSION);
            if ($cmp < 0 || ($cmp === 0 && !$allowSameVersion)) {
                throw new HttpException(409, $cmp < 0
                    ? "Das Paket ($newVersion) ist älter als die installierte Version (" . CN_VERSION . ').'
                    : "Version $newVersion ist bereits installiert.");
            }

            $entries = [];
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $n = (string) $zip->getNameIndex($i);
                if (!str_starts_with($n, $prefix) || str_ends_with($n, '/')) {
                    continue;
                }
                $rel = substr($n, strlen($prefix));
                if (self::allowed($rel)) {
                    $entries[$i] = $rel;
                }
            }

            // Vollständigkeit prüfen, damit ein kaputtes Paket die Installation nicht lahmlegt
            $required = [
                'app/bootstrap.php' => 'CN_VERSION',
                'app/routes.php' => '$r->',
                'app/Core/Migrator.php' => 'function run',
                'app/Services/Updater.php' => 'function applyZip',
                'public/index.php' => 'bootstrap.php',
                'migrations/001_schema.sql' => 'CREATE TABLE',
            ];
            foreach ($required as $req => $marker) {
                $content = $zip->getFromName($prefix . $req);
                if ($content === false || !str_contains($content, $marker)) {
                    throw new HttpException(422, "Das Paket ist unvollständig oder beschädigt ($req fehlt) – nichts wurde verändert.");
                }
            }
            if (count($entries) < 30) {
                throw new HttpException(422, 'Das Paket enthält zu wenige Dateien – ist es wirklich ein vollständiges ChalkNorris-Release?');
            }

            // Schreibrechte prüfen, bevor irgendetwas verändert wird
            foreach ($entries as $rel) {
                $target = self::$root . '/' . $rel;
                $dir = dirname($target);
                while (!is_dir($dir)) {
                    $dir = dirname($dir);
                }
                if ((file_exists($target) && !is_writable($target)) || !is_writable($dir)) {
                    throw new HttpException(500, "Keine Schreibrechte für $rel – Update abgebrochen, nichts wurde verändert.");
                }
            }

            $backup = self::backupFiles(array_values($entries));

            foreach ($entries as $i => $rel) {
                $target = self::$root . '/' . $rel;
                if (!is_dir(dirname($target))) {
                    mkdir(dirname($target), 0775, true);
                }
                $data = $zip->getFromIndex($i);
                if ($data === false || file_put_contents($target, $data, LOCK_EX) === false) {
                    throw new HttpException(500, "Fehler beim Schreiben von $rel. Ein Backup liegt in storage/backups/$backup.");
                }
            }
        } finally {
            $zip->close();
        }
        if (function_exists('opcache_reset')) {
            @opcache_reset();
        }
        return ['version' => $newVersion, 'files' => count($entries), 'backup' => $backup];
    }

    private static function backupFiles(array $relPaths): string
    {
        $name = 'backup-' . CN_VERSION . '-' . date('Ymd-His') . '-' . bin2hex(random_bytes(2)) . '.zip';
        $zip = new \ZipArchive();
        if ($zip->open(self::storageDir('backups') . '/' . $name, \ZipArchive::CREATE) !== true) {
            throw new HttpException(500, 'Backup konnte nicht angelegt werden – Update abgebrochen.');
        }
        foreach ($relPaths as $rel) {
            if (is_file(self::$root . '/' . $rel)) {
                $zip->addFile(self::$root . '/' . $rel, $rel);
            }
        }
        if (!$zip->close()) {
            throw new HttpException(500, 'Backup konnte nicht gespeichert werden – Update abgebrochen.');
        }
        return $name;
    }

    /** @return array<int, array{name:string, size:int, date:string}> */
    public static function backups(): array
    {
        $files = glob(self::$root . '/storage/backups/backup-*.zip') ?: [];
        usort($files, static fn ($a, $b) => filemtime($b) <=> filemtime($a));
        return array_map(static fn ($f) => ['name' => basename($f), 'size' => (int) filesize($f), 'date' => date('c', (int) filemtime($f))], array_slice($files, 0, 20));
    }
}
