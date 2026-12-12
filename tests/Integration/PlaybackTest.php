<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Controllers\Api\PlaybackApiController;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\TodoSync;
use ChalkNorris\Tests\DatabaseTestCase;

final class PlaybackTest extends DatabaseTestCase
{
    private function user(string $email): array
    {
        $id = Database::insert('users', ['name' => 'Test', 'email' => $email, 'password_hash' => 'x', 'status' => 'active']);
        return Database::one('SELECT * FROM users WHERE id = ?', [$id]);
    }

    private function jsonRequest(string $method, array $body): Request
    {
        return new Request($method, '/api/playback/x/state', [], [], ['CONTENT_TYPE' => 'application/json'], [], (string) json_encode($body));
    }

    private function todoContent(array $steps): array
    {
        return ['theme' => 'light', 'widgets' => [[
            'uid' => 'todo01', 'type' => 'todo', 'x' => 0, 'y' => 0, 'w' => 30, 'h' => 60, 'z' => 1, 'locked' => false,
            'config' => ['mode' => 'auto', 'title' => 'Ablauf', 'steps' => $steps],
        ]]];
    }

    public function testTodoStepsAreMirroredAndLinksValidated(): void
    {
        $u = $this->user('a@example.de');
        $deckId = DeckService::create((int) $u['id'], 'Stunde', null);
        $s1 = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$deckId]);
        $s2 = DeckService::addScreen($deckId, 1);
        $otherDeck = DeckService::create((int) $u['id'], 'Andere', null);
        $foreign = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$otherDeck]);

        TodoSync::syncScreen($s1, $deckId, $this->todoContent([
            ['id' => 'a', 'title' => 'Einstieg', 'duration' => 300, 'screenId' => $s2, 'social' => 'plenum'],
            ['id' => 'b', 'title' => 'Fremder Link', 'duration' => null, 'screenId' => $foreign],
            ['id' => 'c', 'title' => 'Mit Uhrzeit', 'startTime' => '8:05', 'warn' => true],
        ]));

        $steps = Database::all('SELECT * FROM todo_steps ORDER BY position');
        $this->assertCount(3, $steps);
        $this->assertSame($s2, (int) $steps[0]['linked_screen_id']);
        $this->assertSame(300, (int) $steps[0]['duration_sec']);
        $this->assertNull($steps[1]['linked_screen_id'], 'Screen aus anderem Ablauf darf nicht verknüpft werden');
        $this->assertNull($steps[1]['duration_sec']);
        $this->assertSame('08:05:00', $steps[2]['start_time']);
        $this->assertSame(1, (int) $steps[2]['warn_before']);

        // Widget entfernt → Liste weg
        TodoSync::syncScreen($s1, $deckId, ['theme' => 'light', 'widgets' => []]);
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM todo_lists'));
    }

    public function testDuplicateRemapsLinkedScreens(): void
    {
        $u = $this->user('a@example.de');
        $deckId = DeckService::create((int) $u['id'], 'Stunde', null);
        $s1 = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$deckId]);
        $s2 = DeckService::addScreen($deckId, 1);
        $content = $this->todoContent([['id' => 'a', 'title' => 'Sprung', 'duration' => 60, 'screenId' => $s2]]);
        Database::run('UPDATE screens SET content = ? WHERE id = ?', [json_encode($content), $s1]);

        $copy = DeckService::duplicate(Database::one('SELECT * FROM decks WHERE id = ?', [$deckId]), (int) $u['id']);
        $copyScreens = array_map('intval', array_column(Database::all('SELECT id FROM screens WHERE deck_id = ? ORDER BY position', [$copy]), 'id'));
        $copyContent = json_decode((string) Database::value('SELECT content FROM screens WHERE id = ?', [$copyScreens[0]]), true);
        $this->assertSame($copyScreens[1], $copyContent['widgets'][0]['config']['steps'][0]['screenId']);
        $this->assertSame($copyScreens[1], (int) Database::value(
            'SELECT s.linked_screen_id FROM todo_steps s JOIN todo_lists l ON l.id = s.todo_list_id WHERE l.screen_id = ?',
            [$copyScreens[0]]
        ));
    }

    public function testPlaybackStateRoundTripAndAccess(): void
    {
        $owner = $this->user('owner@example.de');
        $other = $this->user('other@example.de');
        $deckId = DeckService::create((int) $owner['id'], 'Stunde', null);
        $api = new PlaybackApiController();

        Auth::actAs($owner);
        $state = ['v' => 1, 'screenIndex' => 2, 'todo' => ['index' => 1, 'stepStart' => 1700000000000]];
        $api->save($this->jsonRequest('PUT', ['device_key' => 'display-abc123', 'state' => $state]), (string) $deckId);
        $res = $api->show($this->jsonRequest('GET', []), (string) $deckId);
        $this->assertSame(2, json_decode($res->body, true)['state']['screenIndex']);

        // Ungültige Gerätekennung
        try {
            $api->save($this->jsonRequest('PUT', ['device_key' => 'x', 'state' => $state]), (string) $deckId);
            $this->fail('Ungültige Gerätekennung wurde angenommen.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->status);
        }

        // Fremder Ablauf
        Auth::actAs($other);
        $this->expectException(HttpException::class);
        $api->show($this->jsonRequest('GET', []), (string) $deckId);
    }
}
