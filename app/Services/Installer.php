<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\Migrator;

/** Gemeinsame Einrichtungslogik für den Web-Installer und php bin/setup.php. */
final class Installer
{
    public const CONFIG = '/config/config.php';

    /**
     * Voraussetzungen prüfen.
     * @return list<array{label:string, ok:bool, required:bool, hint:string}>
     */
    public static function requirements(): array
    {
        $ext = static fn (string $e, string $label, bool $required, string $hint): array => [
            'label' => $label, 'ok' => extension_loaded($e), 'required' => $required, 'hint' => $hint,
        ];
        $checks = [
            ['label' => 'PHP 8.2 oder neuer (installiert: ' . PHP_VERSION . ')', 'ok' => PHP_VERSION_ID >= 80200, 'required' => true, 'hint' => 'Beim Hoster eine neuere PHP-Version einstellen.'],
            $ext('pdo_mysql', 'PHP-Erweiterung pdo_mysql (Datenbank)', true, 'Beim Hoster aktivieren.'),
            $ext('mbstring', 'PHP-Erweiterung mbstring (Umlaute)', true, 'Beim Hoster aktivieren.'),
            $ext('openssl', 'PHP-Erweiterung openssl (Mailversand, Zufallswerte)', true, 'Beim Hoster aktivieren.'),
            $ext('zip', 'PHP-Erweiterung zip (Export, Import, Updates)', true, 'Beim Hoster aktivieren.'),
            $ext('gd', 'PHP-Erweiterung gd (Bilder verkleinern)', false, 'Ohne gd werden Bilder unverändert gespeichert.'),
            $ext('curl', 'PHP-Erweiterung curl (Online-Updates)', false, 'Ohne curl lassen sich Updates nur als ZIP hochladen.'),
            $ext('fileinfo', 'PHP-Erweiterung fileinfo (Dateityp-Prüfung bei Uploads)', true, 'Beim Hoster aktivieren.'),
        ];
        foreach (['config', 'storage', 'storage/uploads', 'storage/logs', 'storage/cache', 'storage/tmp', 'storage/thumbs', 'storage/backups', 'storage/avatars'] as $dir) {
            $path = CN_ROOT . '/' . $dir;
            if (!is_dir($path)) {
                @mkdir($path, 0770, true);
            }
            $checks[] = [
                'label' => "Ordner $dir/ beschreibbar",
                'ok' => is_dir($path) && is_writable($path),
                'required' => true,
                'hint' => 'Per FTP die Schreibrechte für den Webserver setzen (z. B. 775).',
            ];
        }
        return $checks;
    }

    public static function requirementsMet(): bool
    {
        foreach (self::requirements() as $c) {
            if ($c['required'] && !$c['ok']) {
                return false;
            }
        }
        return true;
    }

    /** Datenbankverbindung testen; legt die Datenbank an, falls sie fehlt und der Benutzer das darf. Liefert Fehlertext oder null. */
    public static function testDatabase(array $db): ?string
    {
        if (!preg_match('/^[A-Za-z0-9_$-]{1,64}$/', (string) ($db['name'] ?? ''))) {
            return 'Der Datenbankname darf nur Buchstaben, Ziffern, _ und - enthalten.';
        }
        $opts = [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION, \PDO::ATTR_TIMEOUT => 5];
        $base = sprintf('mysql:host=%s;port=%d;charset=utf8mb4', $db['host'], (int) $db['port']);
        try {
            $pdo = new \PDO($base . ';dbname=' . $db['name'], (string) $db['user'], (string) $db['password'], $opts);
        } catch (\PDOException $e) {
            if (!str_contains($e->getMessage(), '1049')) {
                return self::dbError($e);
            }
            // Datenbank existiert noch nicht: anlegen versuchen (Name ist oben geprüft)
            try {
                $pdo = new \PDO($base, (string) $db['user'], (string) $db['password'], $opts);
                $pdo->exec('CREATE DATABASE `' . $db['name'] . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
            } catch (\PDOException $e2) {
                return 'Die Datenbank „' . $db['name'] . '“ gibt es nicht und sie konnte nicht angelegt werden. Bitte beim Hoster anlegen.';
            }
            return null;
        }
        $version = (string) $pdo->query('SELECT VERSION()')->fetchColumn();
        $isMaria = stripos($version, 'mariadb') !== false;
        $num = (string) preg_replace('/^(\d+\.\d+).*/', '$1', $version);
        if (($isMaria && version_compare($num, '10.6', '<')) || (!$isMaria && version_compare($num, '8.0', '<'))) {
            return "Die Datenbank ist zu alt ($version). Nötig: MySQL 8 oder MariaDB 10.6.";
        }
        $tables = (int) $pdo->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'users'")->fetchColumn();
        // Tabellen ohne Konten (abgebrochene Einrichtung) dürfen weiterverwendet werden
        if ($tables > 0 && (int) $pdo->query('SELECT COUNT(*) FROM users')->fetchColumn() > 0) {
            return 'In dieser Datenbank ist bereits ChalkNorris eingerichtet. Für eine Neuinstallation eine leere Datenbank verwenden – '
                . 'oder config/config.php von der alten Installation hochladen.';
        }
        return null;
    }

    private static function dbError(\PDOException $e): string
    {
        $m = $e->getMessage();
        return match (true) {
            str_contains($m, '1045') => 'Benutzername oder Passwort der Datenbank stimmen nicht.',
            str_contains($m, '2002'), str_contains($m, '2005') => 'Der Datenbankserver ist unter dieser Adresse nicht erreichbar.',
            str_contains($m, '1044') => 'Der Benutzer hat keine Rechte auf diese Datenbank.',
            default => 'Verbindung fehlgeschlagen: ' . $m,
        };
    }

    /** Vollständige Konfiguration aus den Eingaben zusammensetzen. */
    public static function buildConfig(array $db, array $mail, string $baseUrl): array
    {
        $https = str_starts_with($baseUrl, 'https://');
        return [
            'env' => 'production',
            'base_url' => rtrim($baseUrl, '/'),
            'app_secret' => bin2hex(random_bytes(32)),
            'timezone' => 'Europe/Berlin',
            'db' => [
                'host' => (string) $db['host'],
                'port' => (int) $db['port'],
                'name' => (string) $db['name'],
                'user' => (string) $db['user'],
                'password' => (string) $db['password'],
            ],
            'mail' => [
                'transport' => ($mail['transport'] ?? 'smtp') === 'log' ? 'log' : 'smtp',
                'host' => (string) ($mail['host'] ?? ''),
                'port' => (int) ($mail['port'] ?? 587),
                'encryption' => in_array($mail['encryption'] ?? 'tls', ['tls', 'ssl', ''], true) ? (string) ($mail['encryption'] ?? 'tls') : 'tls',
                'username' => (string) ($mail['username'] ?? ''),
                'password' => (string) ($mail['password'] ?? ''),
                'from' => (string) ($mail['from'] ?? ''),
                'from_name' => (string) (($mail['from_name'] ?? '') ?: 'ChalkNorris'),
            ],
            // Session-Cookie nur über HTTPS senden
            'cookie_secure' => $https,
        ];
    }

    public static function configPhp(array $config): string
    {
        return "<?php\n// Angelegt vom ChalkNorris-Installer am " . date('d.m.Y H:i') . ".\n"
            . "// Gehört nicht ins Git. Werte siehe config/config.example.php.\n"
            . 'return ' . var_export($config, true) . ";\n";
    }

    /**
     * Einrichtung ausführen: Tabellen anlegen, Admin anlegen, Konfiguration schreiben.
     * config.php wird zuletzt geschrieben – schlägt vorher etwas fehl, bleibt der Installer erreichbar.
     */
    public static function install(array $config, string $adminName, string $adminEmail, string $adminPassword, string $via): void
    {
        $file = CN_ROOT . self::CONFIG;
        if (is_file($file)) {
            throw new \RuntimeException('ChalkNorris ist bereits eingerichtet (config/config.php existiert).');
        }
        Config::replace($config);
        Database::setPdo(null);
        Migrator::run();
        Settings::flush();
        AccountService::ensureAdmin($adminName, $adminEmail, $adminPassword, $via);
        Maintenance::cronToken();
        Settings::set('cleanup_last_run', (string) time());

        $tmp = $file . '.tmp-' . bin2hex(random_bytes(4));
        if (@file_put_contents($tmp, self::configPhp($config), LOCK_EX) === false || !@rename($tmp, $file)) {
            @unlink($tmp);
            throw new \RuntimeException('config/config.php konnte nicht geschrieben werden – bitte Schreibrechte für den Ordner config/ prüfen.');
        }
        @chmod($file, 0640);
    }
}
