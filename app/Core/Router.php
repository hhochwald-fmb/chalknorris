<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

use ChalkNorris\Services\Auth;

/**
 * Schlanker Router. Muster wie /api/users/{id}; {id} passt auf Ziffern, {code} auf [A-Za-z0-9].
 * Optionen je Route: auth (null|'user'|'admin'), csrf (Standard: true für alles außer GET/HEAD).
 */
final class Router
{
    private array $routes = [];

    public function get(string $pattern, callable|array $handler, array $opts = []): void
    {
        $this->add('GET', $pattern, $handler, $opts);
    }

    public function post(string $pattern, callable|array $handler, array $opts = []): void
    {
        $this->add('POST', $pattern, $handler, $opts);
    }

    public function put(string $pattern, callable|array $handler, array $opts = []): void
    {
        $this->add('PUT', $pattern, $handler, $opts);
    }

    public function patch(string $pattern, callable|array $handler, array $opts = []): void
    {
        $this->add('PATCH', $pattern, $handler, $opts);
    }

    public function delete(string $pattern, callable|array $handler, array $opts = []): void
    {
        $this->add('DELETE', $pattern, $handler, $opts);
    }

    public function add(string $method, string $pattern, callable|array $handler, array $opts = []): void
    {
        $regex = preg_replace_callback('#\{(\w+)\}#', static function ($m) {
            return $m[1] === 'id' || str_ends_with($m[1], 'Id')
                ? '(?P<' . $m[1] . '>\d+)'
                : '(?P<' . $m[1] . '>[A-Za-z0-9_-]+)';
        }, $pattern);
        $this->routes[] = [$method, '#^' . $regex . '$#', $handler, $opts];
    }

    public function dispatch(Request $req): Response
    {
        $allowed = [];
        foreach ($this->routes as [$method, $regex, $handler, $opts]) {
            if (!preg_match($regex, $req->path, $m)) {
                continue;
            }
            if ($method !== $req->method && !($method === 'GET' && $req->method === 'HEAD')) {
                $allowed[] = $method;
                continue;
            }
            $params = array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY);
            $this->applyGuards($req, $opts);
            if (is_array($handler)) {
                [$class, $action] = $handler;
                $handler = [new $class(), $action];
            }
            return $handler($req, ...array_values($params));
        }
        if ($allowed) {
            throw new HttpException(405, 'Methode nicht erlaubt.');
        }
        throw new HttpException(404, 'Seite nicht gefunden.');
    }

    private function applyGuards(Request $req, array $opts): void
    {
        $needsCsrf = $opts['csrf'] ?? !in_array($req->method, ['GET', 'HEAD'], true);
        if ($needsCsrf && !Csrf::check($req)) {
            throw new HttpException(419, 'Sitzung abgelaufen. Bitte lade die Seite neu.');
        }
        $auth = $opts['auth'] ?? null;
        if ($auth !== null) {
            $user = Auth::user();
            if ($user === null) {
                throw new HttpException(401, 'Bitte melde dich an.');
            }
            if ($auth === 'admin' && $user['role'] !== 'admin') {
                throw new HttpException(403, 'Dafür brauchst du Admin-Rechte.');
            }
        }
    }
}
