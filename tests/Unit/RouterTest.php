<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Unit;

use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\Router;
use PHPUnit\Framework\TestCase;

final class RouterTest extends TestCase
{
    private function req(string $method, string $path): Request
    {
        return new Request($method, $path, [], [], [], []);
    }

    public function testMatchesParams(): void
    {
        $r = new Router();
        $r->get('/api/users/{id}/x/{code}', fn ($req, $id, $code) => new Response("$id:$code"));
        $this->assertSame('42:AB3', $r->dispatch($this->req('GET', '/api/users/42/x/AB3'))->body);
    }

    public function testIdMustBeNumeric(): void
    {
        $r = new Router();
        $r->get('/api/users/{id}', fn () => new Response('x'));
        $this->expectExceptionCode(404);
        $r->dispatch($this->req('GET', '/api/users/abc'));
    }

    public function testPostWithoutCsrfIsRejected(): void
    {
        $r = new Router();
        $r->post('/api/x', fn () => new Response('x'));
        try {
            $r->dispatch($this->req('POST', '/api/x'));
            $this->fail('CSRF-Prüfung fehlt');
        } catch (HttpException $e) {
            $this->assertSame(419, $e->status);
        }
    }

    public function testWrongMethodGives405(): void
    {
        $r = new Router();
        $r->post('/api/x', fn () => new Response('x'));
        $this->expectExceptionCode(405);
        $r->dispatch($this->req('GET', '/api/x'));
    }
}
