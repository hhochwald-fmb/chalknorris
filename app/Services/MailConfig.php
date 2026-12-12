<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;
use ChalkNorris\Core\HttpException;

/**
 * Mail-Einstellungen: entweder aus config/config.php (Standard) oder – wenn im Admin-Bereich gespeichert –
 * aus der Tabelle settings. Das SMTP-Passwort liegt dort verschlüsselt (AES-256-GCM, Schlüssel aus app_secret)
 * und wird nie an den Browser zurückgegeben.
 */
final class MailConfig
{
    public const TRANSPORTS = ['smtp', 'log'];
    public const ENCRYPTIONS = ['tls', 'ssl', ''];

    /** Aktive Einstellungen (inkl. Passwort im Klartext – nur serverseitig verwenden). */
    public static function effective(): array
    {
        if (Settings::get('mail_source') === 'admin') {
            return [
                'source' => 'admin',
                'transport' => Settings::get('mail_transport') ?: 'smtp',
                'host' => Settings::get('mail_host'),
                'port' => Settings::int('mail_port') ?: 587,
                'encryption' => Settings::get('mail_encryption'),
                'username' => Settings::get('mail_username'),
                'password' => self::decrypt(Settings::get('mail_password')),
                'from' => Settings::get('mail_from'),
                'from_name' => Settings::get('mail_from_name') ?: 'ChalkNorris',
            ];
        }
        return [
            'source' => 'config',
            'transport' => (string) Config::get('mail.transport', 'log'),
            'host' => (string) Config::get('mail.host', ''),
            'port' => (int) Config::get('mail.port', 587),
            'encryption' => (string) Config::get('mail.encryption', 'tls'),
            'username' => (string) Config::get('mail.username', ''),
            'password' => (string) Config::get('mail.password', ''),
            'from' => (string) Config::get('mail.from', ''),
            'from_name' => (string) Config::get('mail.from_name', 'ChalkNorris'),
        ];
    }

    /** Für die Oberfläche: ohne Passwort, nur ob eines gesetzt ist. */
    public static function forAdmin(): array
    {
        $c = self::effective();
        $c['has_password'] = $c['password'] !== '';
        unset($c['password']);
        return $c;
    }

    /**
     * Eingaben prüfen und zu vollständigen Einstellungen ergänzen. Leeres Passwort = bisheriges behalten
     * (sofern nicht clear_password). Wirft 422 mit Feldfehlern.
     */
    public static function fromInput(array $in): array
    {
        $errors = [];
        $transport = in_array($in['transport'] ?? '', self::TRANSPORTS, true) ? $in['transport'] : 'smtp';
        $host = trim((string) ($in['host'] ?? ''));
        $port = (int) ($in['port'] ?? 0);
        $enc = in_array($in['encryption'] ?? '', self::ENCRYPTIONS, true) ? $in['encryption'] : 'tls';
        $user = trim((string) ($in['username'] ?? ''));
        $from = trim((string) ($in['from'] ?? ''));
        $fromName = trim(str_replace(["\r", "\n"], ' ', (string) ($in['from_name'] ?? ''))) ?: 'ChalkNorris';
        if ($transport === 'smtp') {
            if (!preg_match('/^[A-Za-z0-9.-]{1,253}$/', $host)) {
                $errors['host'] = 'Bitte den Namen des SMTP-Servers angeben, z. B. smtp.example.de.';
            }
            if ($port < 1 || $port > 65535) {
                $errors['port'] = 'Port zwischen 1 und 65535, meist 587 (TLS) oder 465 (SSL).';
            }
            if (!filter_var($from, FILTER_VALIDATE_EMAIL)) {
                $errors['from'] = 'Bitte eine gültige Absenderadresse angeben.';
            }
        }
        if ($errors) {
            throw new HttpException(422, 'Bitte die markierten Felder prüfen.', $errors);
        }
        $password = (string) ($in['password'] ?? '');
        if ($password === '' && empty($in['clear_password'])) {
            $password = self::effective()['password'];
        }
        return [
            'transport' => $transport, 'host' => $host, 'port' => $port ?: 587, 'encryption' => $enc,
            'username' => mb_substr($user, 0, 200), 'password' => mb_substr($password, 0, 500),
            'from' => $from, 'from_name' => mb_substr($fromName, 0, 100),
        ];
    }

    public static function save(array $c): void
    {
        Settings::set('mail_transport', $c['transport']);
        Settings::set('mail_host', $c['host']);
        Settings::set('mail_port', (string) $c['port']);
        Settings::set('mail_encryption', $c['encryption']);
        Settings::set('mail_username', $c['username']);
        Settings::set('mail_password', $c['password'] === '' ? '' : self::encrypt($c['password']));
        Settings::set('mail_from', $c['from']);
        Settings::set('mail_from_name', $c['from_name']);
        Settings::set('mail_source', 'admin');
    }

    /** Zurück zu config/config.php; gespeicherte Werte (inkl. Passwort) werden gelöscht. */
    public static function useConfigFile(): void
    {
        foreach (['mail_transport', 'mail_host', 'mail_port', 'mail_encryption', 'mail_username', 'mail_password', 'mail_from', 'mail_from_name'] as $k) {
            Settings::set($k, '');
        }
        Settings::set('mail_source', 'config');
    }

    private static function key(): string
    {
        $secret = (string) Config::get('app_secret', '');
        if (strlen($secret) < 16) {
            throw new HttpException(500, 'In config/config.php fehlt app_secret – ohne ihn kann das Passwort nicht sicher gespeichert werden.');
        }
        return hash_hmac('sha256', 'chalknorris-mail-password', $secret, true);
    }

    public static function encrypt(string $plain): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plain, 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, $iv, $tag);
        return 'v1:' . base64_encode($iv . $tag . $cipher);
    }

    public static function decrypt(string $stored): string
    {
        if ($stored === '' || !str_starts_with($stored, 'v1:')) {
            return '';
        }
        $raw = base64_decode(substr($stored, 3), true);
        if ($raw === false || strlen($raw) < 28) {
            return '';
        }
        $plain = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', self::key(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
        return $plain === false ? '' : $plain; // anderer app_secret → Passwort neu eingeben
    }
}
