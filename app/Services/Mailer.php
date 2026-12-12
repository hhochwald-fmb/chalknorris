<?php
declare(strict_types=1);

namespace ChalkNorris\Services;


/**
 * Versendet Text-Mails über den SMTP-Server der Schule oder schreibt sie (Entwicklung) in storage/logs/mail.log.
 * TODO(Entscheidung): Eigener schlanker SMTP-Client statt PHPMailer, damit die App ohne Composer-Pakete läuft.
 */
final class Mailer
{
    /** Für Tests: zuletzt versendete Mails. */
    public static array $sent = [];

    public static function send(string $to, string $subject, string $body): bool
    {
        $to = trim($to);
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
            return false;
        }
        $subject = str_replace(["\r", "\n"], ' ', $subject);
        self::$sent[] = ['to' => $to, 'subject' => $subject, 'body' => $body];

        $cfg = MailConfig::effective();
        $transport = $cfg['transport'];
        if ($transport === 'log') {
            $entry = sprintf("==== %s ====\nAn: %s\nBetreff: %s\n\n%s\n\n", date('c'), $to, $subject, $body);
            file_put_contents(CN_ROOT . '/storage/logs/mail.log', $entry, FILE_APPEND | LOCK_EX);
            return true;
        }
        if ($transport === 'null') {
            return true;
        }
        try {
            (new SmtpClient($cfg))->send($to, $subject, $body);
            return true;
        } catch (\Throwable $e) {
            error_log('Mailversand fehlgeschlagen: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Testmail mit den übergebenen Einstellungen (noch nicht gespeichert). Liefert null bei Erfolg,
     * sonst eine verständliche Fehlermeldung.
     */
    public static function test(array $cfg, string $to): ?string
    {
        $subject = 'ChalkNorris: Testmail';
        $body = "Hallo,\n\ndiese Testmail zeigt, dass der Mailversand von ChalkNorris funktioniert.\n\n"
            . 'Server: ' . ($cfg['transport'] === 'log' ? 'keiner (Mails landen in storage/logs/mail.log)' : $cfg['host'] . ':' . $cfg['port'])
            . "\nGesendet: " . date('d.m.Y, H:i') . " Uhr\n\n-- \nChalkNorris · " . url('/') . "\n";
        if ($cfg['transport'] === 'log') {
            $entry = sprintf("==== %s ====\nAn: %s\nBetreff: %s\n\n%s\n\n", date('c'), $to, $subject, $body);
            file_put_contents(CN_ROOT . '/storage/logs/mail.log', $entry, FILE_APPEND | LOCK_EX);
            return null;
        }
        try {
            (new SmtpClient($cfg))->send($to, $subject, $body);
            return null;
        } catch (\Throwable $e) {
            return $e->getMessage();
        }
    }

    /** Mail aus Vorlage app/Views/mail/<name>.php: erste Zeile = Betreff. */
    public static function sendTemplate(string $to, string $template, array $data = []): bool
    {
        $text = \ChalkNorris\Core\View::partial('mail/' . $template, $data);
        [$subject, $body] = array_pad(explode("\n", ltrim($text), 2), 2, '');
        return self::send($to, trim($subject), trim($body) . "\n\n-- \nChalkNorris · " . url('/') . "\n");
    }
}
