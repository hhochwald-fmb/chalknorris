<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;

/** Schlüssel-Wert-Einstellungen aus der Tabelle settings (mit Request-Cache). */
final class Settings
{
    private static ?array $cache = null;

    public const DEFAULTS = [
        'registration_enabled' => '1',
        'allowed_email_domains' => '',
        'default_quota_mb' => '500',
        'max_upload_mb' => '50',
        'embed_whitelist' => '',
        // Videos per Link: YouTube (youtube-nocookie) und Vimeo (dnt) nach Klick, Direktlinks von eigenen Servern
        'video_youtube' => '0',
        'video_vimeo' => '0',
        'video_hosts' => '',
        'video_any_https' => '0', // Direktlinks von jedem https-Server (lädt erst beim Abspielen)
        'html_external' => '0', // HTML-Dateien dürfen Skripte/Styles/Bilder von https-Servern (CDNs) nachladen
        'word_filter' => '',
        'privacy_text' => '',
        'imprint_text' => '',
        'update_repo' => '',
        // Tägliche Bereinigung: Zeitpunkt des letzten Laufs (Unix-Zeit) und geheimer Schlüssel für die Web-Cron-Adresse
        'cleanup_last_run' => '0',
        'cron_token' => '',
        // E-Mail-Versand (MailConfig): 'config' = config/config.php, 'admin' = die Werte unten; Passwort verschlüsselt
        'mail_source' => 'config',
        'mail_transport' => '',
        'mail_host' => '',
        'mail_port' => '',
        'mail_encryption' => '',
        'mail_username' => '',
        'mail_password' => '',
        'mail_from' => '',
        'mail_from_name' => '',
    ];

    public static function all(): array
    {
        if (self::$cache === null) {
            $rows = Database::all('SELECT `key`, value FROM settings');
            self::$cache = self::DEFAULTS;
            foreach ($rows as $r) {
                self::$cache[$r['key']] = (string) $r['value'];
            }
        }
        return self::$cache;
    }

    public static function get(string $key): string
    {
        return self::all()[$key] ?? (self::DEFAULTS[$key] ?? '');
    }

    public static function bool(string $key): bool
    {
        return self::get($key) === '1';
    }

    public static function int(string $key): int
    {
        return (int) self::get($key);
    }

    /** Gültige Domains aus einer Listen-Einstellung (gleiche Regel für CSP und Oberfläche). */
    public static function domains(string $key): array
    {
        return array_values(array_filter(self::list($key), static fn ($d) => (bool) preg_match('/^[a-z0-9.-]+\.[a-z]{2,}$/i', $d)));
    }

    /** Liste aus komma- oder zeilengetrenntem Wert, kleingeschrieben. */
    public static function list(string $key): array
    {
        $parts = preg_split('/[\s,;]+/', mb_strtolower(self::get($key))) ?: [];
        return array_values(array_filter(array_map('trim', $parts), static fn ($p) => $p !== ''));
    }

    public static function set(string $key, string $value): void
    {
        Database::run(
            'INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)',
            [$key, $value]
        );
        self::$cache = null;
    }

    public static function flush(): void
    {
        self::$cache = null;
    }
}
