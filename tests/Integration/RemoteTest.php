<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Controllers\Api\PlaybackApiController;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Tests\DatabaseTestCase;

final class RemoteTest extends DatabaseTestCase
{
    private function user(string $name): array
    {
        $id = Database::insert('users', ['name' => $name, 'email' => strtolower($name) . '@example.de', 'password_hash' => 'x', 'status' => 'active', 'role' => 'teacher']);
        return Database::one('SELECT * FROM users WHERE id = ?', [$id]);
    }

    private function as(array $u): void
    {
        Auth::actAs($u);
        Access::flush();
    }

    private function post(array $body): Request
    {
        return new Request('POST', '/api/x', [], [], ['CONTENT_TYPE' => 'application/json'], [], (string) json_encode($body));
    }

    private function get(array $query = []): Request
    {
        return new Request('GET', '/api/x', $query, [], [], []);
    }

    private function httpStatus(callable $fn): int
    {
        try {
            $fn();
            return 200;
        } catch (HttpException $e) {
            return $e->status;
        }
    }

    public function testCommandsQueueAndValidation(): void
    {
        $owner = $this->user('Olga');
        $deck = DeckService::create((int) $owner['id'], 'Optik', null);
        $c = new PlaybackApiController();
        $this->as($owner);

        $c->command($this->post(['command' => 'next']), (string) $deck);
        // Erste Abfrage ohne after: nur Position, alte Befehle werden nicht nachgeholt
        $first = json_decode($c->commands($this->get(), (string) $deck)->body, true);
        $this->assertSame([], $first['commands']);

        $c->command($this->post(['command' => 'goto', 'arg' => 2]), (string) $deck);
        $c->command($this->post(['command' => 'add_time', 'arg' => -60]), (string) $deck);
        $res = json_decode($c->commands($this->get(['after' => (string) $first['last']]), (string) $deck)->body, true);
        $this->assertSame([['command' => 'goto', 'arg' => 2], ['command' => 'add_time', 'arg' => -60]], $res['commands']);
        $again = json_decode($c->commands($this->get(['after' => (string) $res['last']]), (string) $deck)->body, true);
        $this->assertSame([], $again['commands']);

        $this->assertSame(422, $this->httpStatus(fn () => $c->command($this->post(['command' => 'eval']), (string) $deck)));
        $this->assertSame(422, $this->httpStatus(fn () => $c->command($this->post(['command' => 'add_time', 'arg' => 99999]), (string) $deck)));
        // Argument bei Befehlen ohne Wert wird ignoriert
        $c->command($this->post(['command' => 'next', 'arg' => 5]), (string) $deck);
        $this->assertNull(Database::value('SELECT arg FROM remote_commands ORDER BY id DESC LIMIT 1'));

        // Fremde dürfen weder senden noch mitlesen
        $this->as($this->user('Fritz'));
        $this->assertSame(404, $this->httpStatus(fn () => $c->command($this->post(['command' => 'next']), (string) $deck)));
        $this->assertSame(404, $this->httpStatus(fn () => $c->commands($this->get(['after' => '0']), (string) $deck)));
    }
}
