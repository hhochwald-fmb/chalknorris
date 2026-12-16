<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

final class Request
{
    private ?array $json = null;

    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query,
        public readonly array $post,
        public readonly array $server,
        public readonly array $cookies,
        private readonly string $rawBody = ''
    ) {
    }

    public static function fromGlobals(): self
    {
        $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $path = '/' . trim(rawurldecode($path), '/');
        return new self(
            strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'),
            $path,
            $_GET,
            $_POST,
            $_SERVER,
            $_COOKIE,
            (string) file_get_contents('php://input')
        );
    }

    public function header(string $name): ?string
    {
        $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        return $this->server[$key] ?? null;
    }

    public function isJson(): bool
    {
        return str_contains((string) ($this->server['CONTENT_TYPE'] ?? ''), 'application/json');
    }

    public function wantsJson(): bool
    {
        return str_starts_with($this->path, '/api/') || str_contains((string) $this->header('Accept'), 'application/json');
    }

    /** Eingabe aus JSON-Body oder Formular. */
    public function input(string $key, mixed $default = null): mixed
    {
        $data = $this->all();
        return $data[$key] ?? $default;
    }

    public function all(): array
    {
        if ($this->isJson()) {
            if ($this->json === null) {
                $decoded = json_decode($this->rawBody, true);
                $this->json = is_array($decoded) ? $decoded : [];
            }
            return $this->json;
        }
        return $this->post;
    }

    public function str(string $key, int $maxLen = 1000): string
    {
        $v = $this->input($key, '');
        return is_scalar($v) ? mb_substr(trim((string) $v), 0, $maxLen) : '';
    }

    public function rawBody(): string
    {
        return $this->rawBody;
    }

    /** Weiterleitungsziel nach der Anmeldung: nur interne Pfade, optional mit einfachen Parametern (?view=folder&folder=3). */
    public static function safeNext(string $next): string
    {
        return preg_match('#^/(?!/)[\w/\-]*(\?[\w=&\-]*)?$#D', $next) ? $next : '/';
    }

    /** Aktuelle Adresse (Pfad und Parameter) als ?next=… für die Anmeldeseite. */
    public function loginUrl(): string
    {
        $next = self::safeNext($this->path . ($this->query ? '?' . http_build_query($this->query) : ''));
        return $next === '/' ? '/login' : '/login?next=' . rawurlencode($next);
    }

    public function ip(): string
    {
        return (string) ($this->server['REMOTE_ADDR'] ?? '0.0.0.0');
    }

    public function isHttps(): bool
    {
        return (!empty($this->server['HTTPS']) && $this->server['HTTPS'] !== 'off')
            || ($this->server['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    }
}
