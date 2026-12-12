<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;

/** Minimaler SMTP-Client (STARTTLS/SSL, AUTH LOGIN) für reine Text-Mails in UTF-8. */
final class SmtpClient
{
    /** @var resource|null */
    private $socket = null;

    /** @param array|null $cfg Einstellungen wie MailConfig::effective() (null = aktive Einstellungen) */
    public function __construct(private ?array $cfg = null)
    {
        $this->cfg ??= MailConfig::effective();
    }

    public function send(string $to, string $subject, string $body): void
    {
        $host = (string) $this->cfg['host'];
        $port = (int) ($this->cfg['port'] ?: 587);
        $enc = (string) $this->cfg['encryption'];
        $from = (string) $this->cfg['from'];
        $fromName = (string) ($this->cfg['from_name'] ?: 'ChalkNorris');

        $remote = ($enc === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port;
        $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true]]);
        $this->socket = @stream_socket_client($remote, $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
        if (!$this->socket) {
            throw new \RuntimeException("Keine Verbindung zu $host:$port ($errstr). Servername, Port und Verschlüsselung prüfen.");
        }
        stream_set_timeout($this->socket, 15);
        $this->expect(220);
        $ehloHost = parse_url((string) Config::get('base_url'), PHP_URL_HOST) ?: 'localhost';
        $this->cmd("EHLO $ehloHost", 250);
        if ($enc === 'tls') {
            $this->cmd('STARTTLS', 220);
            if (!stream_socket_enable_crypto($this->socket, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT)) {
                throw new \RuntimeException('STARTTLS fehlgeschlagen');
            }
            $this->cmd("EHLO $ehloHost", 250);
        }
        $user = (string) $this->cfg['username'];
        if ($user !== '') {
            $this->cmd('AUTH LOGIN', 334);
            $this->cmd(base64_encode($user), 334);
            $this->cmd(base64_encode((string) $this->cfg['password']), 235, 'Anmeldung am SMTP-Server fehlgeschlagen – Benutzername oder Passwort prüfen.');
        }
        $this->cmd('MAIL FROM:<' . $from . '>', 250);
        $this->cmd('RCPT TO:<' . $to . '>', [250, 251]);
        $this->cmd('DATA', 354);

        $headers = [
            'Date: ' . date('r'),
            'From: ' . $this->encode($fromName) . ' <' . $from . '>',
            'To: <' . $to . '>',
            'Subject: ' . $this->encode($subject),
            'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $ehloHost . '>',
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
        ];
        $data = implode("\r\n", $headers) . "\r\n\r\n" . rtrim(chunk_split(base64_encode($body), 76, "\r\n")) . "\r\n.";
        $this->cmd($data, 250);
        $this->cmd('QUIT', 221);
        fclose($this->socket);
    }

    private function encode(string $s): string
    {
        return preg_match('/[^\x20-\x7E]/', $s) ? '=?UTF-8?B?' . base64_encode($s) . '?=' : $s;
    }

    private function cmd(string $line, int|array $expect, string $hint = ''): void
    {
        fwrite($this->socket, $line . "\r\n");
        $this->expect($expect, $hint);
    }

    private function expect(int|array $codes, string $hint = ''): void
    {
        $codes = (array) $codes;
        $response = '';
        while (($line = fgets($this->socket, 515)) !== false) {
            $response .= $line;
            if (isset($line[3]) && $line[3] === ' ') {
                break;
            }
        }
        $code = (int) substr($response, 0, 3);
        if (!in_array($code, $codes, true)) {
            throw new \RuntimeException(($hint !== '' ? $hint . ' ' : '') . 'Antwort des Servers: ' . (trim($response) ?: 'keine (Zeitüberschreitung)'));
        }
    }
}
