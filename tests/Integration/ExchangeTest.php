<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Services\ChalkExchange;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\MediaService;
use ChalkNorris\Tests\DatabaseTestCase;

final class ExchangeTest extends DatabaseTestCase
{
    /** 1×1-PNG */
    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    private function user(string $email): int
    {
        return Database::insert('users', ['name' => 'T', 'email' => $email, 'password_hash' => 'x', 'status' => 'active']);
    }

    private function png(int $uid): int
    {
        $tmp = ChalkExchange::tmpFile('test');
        file_put_contents($tmp, base64_decode(self::PNG));
        return (int) MediaService::store($uid, $tmp, 'pixel.png')['id'];
    }

    private function file(string $content): string
    {
        $tmp = ChalkExchange::tmpFile('test');
        file_put_contents($tmp, $content);
        return $tmp;
    }

    public function testRoundTripKeepsScreensTodoLinksAndMedia(): void
    {
        $a = $this->user('a@example.de');
        $b = $this->user('b@example.de');
        $deckId = DeckService::create($a, 'Optik Einstieg', null);
        $s1 = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$deckId]);
        $s2 = DeckService::addScreen($deckId, 1);
        $media = $this->png($a);
        $content1 = ['theme' => 'light', 'widgets' => [
            ['uid' => 'todo01', 'type' => 'todo', 'x' => 1, 'y' => 1, 'w' => 30, 'h' => 60, 'config' => ['steps' => [
                ['id' => 'a', 'title' => 'Einstieg', 'duration' => 300, 'screenId' => $s1],
                ['id' => 'b', 'title' => 'Versuch', 'duration' => 600, 'screenId' => $s2],
            ]]],
            ['uid' => 'img001', 'type' => 'image', 'x' => 40, 'y' => 1, 'w' => 30, 'h' => 30, 'config' => ['mediaId' => $media]],
            ['uid' => 'rnd001', 'type' => 'randomname', 'x' => 40, 'y' => 40, 'w' => 30, 'h' => 30, 'config' => ['listId' => 7, 'names' => "Anna\nBen", 'drawn' => ['Anna'], 'current' => 'Anna']],
            ['uid' => 'whl001', 'type' => 'wheel', 'x' => 70, 'y' => 40, 'w' => 30, 'h' => 50, 'config' => ['listId' => 8, 'items' => "Aufgabe 1\nJoker", 'drawn' => ['Anna'], 'current' => 'Anna']],
        ]];
        Database::run('UPDATE screens SET content = ?, background = ? WHERE id = ?', [json_encode($content1), json_encode(['type' => 'image', 'mediaId' => $media, 'fit' => 'cover']), $s1]);
        Database::run("UPDATE decks SET play_mode = 'todo', tags = 'Optik' WHERE id = ?", [$deckId]);

        $deck = Database::one('SELECT * FROM decks WHERE id = ?', [$deckId]);
        $path = ChalkExchange::export($deck);
        // Keine Schülernamen in der Exportdatei
        $zip = new \ZipArchive();
        $zip->open($path);
        $json = (string) $zip->getFromName('chalk.json');
        $zip->close();
        $this->assertStringNotContainsString('Anna', $json);
        $this->assertStringNotContainsString('"listId": 7', $json);
        $r = ChalkExchange::import($b, $path, null);
        @unlink($path);

        $this->assertSame(2, $r['screens']);
        $this->assertSame(1, $r['media']);
        $new = Database::one('SELECT * FROM decks WHERE id = ?', [$r['id']]);
        $this->assertSame($b, (int) $new['user_id']);
        $this->assertSame('todo', $new['play_mode']);
        $this->assertSame('Optik', $new['tags']);

        $screens = Database::all('SELECT * FROM screens WHERE deck_id = ? ORDER BY position', [$r['id']]);
        $c = json_decode($screens[0]['content'], true);
        $steps = $c['widgets'][0]['config']['steps'];
        $this->assertSame((int) $screens[0]['id'], $steps[0]['screenId']);
        $this->assertSame((int) $screens[1]['id'], $steps[1]['screenId']);
        // Glücksrad: eigene Felder bleiben, Klassenliste und Ziehungen nicht
        $wheel = $c['widgets'][3]['config'];
        $this->assertSame("Aufgabe 1\nJoker", $wheel['items']);
        $this->assertNull($wheel['listId']);
        $this->assertSame([], $wheel['drawn']);
        $this->assertSame('', $wheel['current']);
        // Medium wurde für B kopiert, Verweise zeigen auf die Kopie
        $newMedia = (int) $c['widgets'][1]['config']['mediaId'];
        $this->assertNotSame($media, $newMedia);
        $this->assertSame($b, (int) Database::value('SELECT user_id FROM media WHERE id = ?', [$newMedia]));
        $this->assertSame($newMedia, json_decode($screens[0]['background'], true)['mediaId']);
        // Todo-Schritte relational gespiegelt
        $this->assertSame(2, (int) Database::value('SELECT COUNT(*) FROM todo_steps ts JOIN todo_lists tl ON tl.id = ts.todo_list_id WHERE tl.screen_id = ? AND ts.linked_screen_id IS NOT NULL', [$screens[0]['id']]));
    }

    public function testCopyKeepsDescription(): void
    {
        $a = $this->user('a@schule.de');
        $b = $this->user('b@schule.de');
        $id = DeckService::create($a, 'Brechung', null);
        Database::run('UPDATE decks SET description = ? WHERE id = ?', ["Klasse 8\nVersuch mit Laser", $id]);
        $deck = Database::one('SELECT * FROM decks WHERE id = ?', [$id]);
        $r = ChalkExchange::copyDeck($deck, $b);
        $this->assertSame("Klasse 8\nVersuch mit Laser", Database::value('SELECT description FROM decks WHERE id = ?', [$r['id']]));
        $this->assertSame("Klasse 8\nVersuch mit Laser", DeckService::deckToArray($deck, false)['description']);
    }

    public function testAiJsonWithCodeFenceMinutesAndScreenNumbers(): void
    {
        $uid = $this->user('a@example.de');
        $json = "Hier ist dein Ablauf:\n```json\n" . json_encode([
            'format' => 'chalknorris-deck', 'version' => 1,
            'deck' => ['title' => 'Brechung', 'play_mode' => 'todo', 'lesson_minutes' => 90],
            'screens' => [
                ['title' => 'Einstieg', 'background' => ['type' => 'preset', 'value' => 'chalkboard'], 'widgets' => [
                    ['type' => 'text', 'config' => ['html' => '<h1>Licht</h1><script>alert(1)</script>']],
                    ['type' => 'todo', 'config' => ['steps' => [
                        ['title' => 'Einstieg', 'minutes' => 5, 'screen' => 1, 'social' => 'plenum'],
                        ['title' => 'Versuch', 'minutes' => 15, 'screen' => 2, 'social' => 'gruppe'],
                    ]]],
                ]],
                ['title' => 'Versuch', 'widgets' => [
                    ['type' => 'timer', 'config' => ['seconds' => 900]],
                    ['type' => 'measure', 'look' => ['style' => 'note', 'color' => 'blue'], 'config' => ['data' => "0; 0\n1; 2"]],
                    ['type' => 'task', 'look' => ['style' => 'glitzer', 'color' => 'neon'], 'config' => ['steps' => "A\nB"]],
                ]],
            ],
        ], JSON_UNESCAPED_UNICODE) . "\n```\nViel Erfolg!";
        $r = ChalkExchange::import($uid, $this->file($json), null);
        $screens = Database::all('SELECT * FROM screens WHERE deck_id = ? ORDER BY position', [$r['id']]);
        $this->assertCount(2, $screens);
        $c = json_decode($screens[0]['content'], true);
        $this->assertStringNotContainsString('<script', $c['widgets'][0]['config']['html']);
        $steps = $c['widgets'][1]['config']['steps'];
        $this->assertSame(300, $steps[0]['duration']);
        // Stundenlänge des Ablaufs (Doppelstunde) landet in der Todo-Liste
        $this->assertSame(90, $c['widgets'][1]['config']['lessonMinutes']);
        $this->assertSame((int) $screens[1]['id'], $steps[1]['screenId']);
        $this->assertGreaterThan(0, $c['widgets'][1]['w']);
        // Neue Widgets und Aussehen kommen an; unbekannte Stile/Farben fallen weg
        $c2 = json_decode($screens[1]['content'], true);
        $this->assertEquals(['style' => 'note', 'color' => 'blue'], $c2['widgets'][1]['look']);
        $this->assertSame('task', $c2['widgets'][2]['type']);
        $this->assertArrayNotHasKey('look', $c2['widgets'][2]);
    }

    public function testRejectsForeignOrBrokenFiles(): void
    {
        $uid = $this->user('a@example.de');
        foreach (['kein json', '{"format":"anders","screens":[{}]}', '{"screens":[]}', '{"version":99,"screens":[{}]}'] as $bad) {
            try {
                ChalkExchange::import($uid, $this->file($bad), null);
                $this->fail('Import hätte scheitern müssen: ' . $bad);
            } catch (HttpException $e) {
                $this->assertSame(422, $e->status);
            }
        }
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM decks'));
    }

    public function testZipSkipsDisallowedMediaAndLyingSizes(): void
    {
        $uid = $this->user('a@example.de');
        $zipPath = ChalkExchange::tmpFile('test');
        $zip = new \ZipArchive();
        $zip->open($zipPath, \ZipArchive::CREATE);
        $zip->addFromString('media/1.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
        $zip->addFromString('media/2.png', base64_decode(self::PNG));
        $zip->addFromString('../../evil.php', '<?php echo 1;');
        $zip->addFromString('chalk.json', json_encode([
            'format' => 'chalknorris-deck', 'version' => 1, 'deck' => ['title' => 'Test'],
            'screens' => [['ref' => 9, 'content' => ['widgets' => [
                ['uid' => 'img001', 'type' => 'image', 'x' => 1, 'y' => 1, 'w' => 20, 'h' => 20, 'config' => ['mediaId' => 1]],
                ['uid' => 'img002', 'type' => 'image', 'x' => 1, 'y' => 1, 'w' => 20, 'h' => 20, 'config' => ['mediaId' => 2]],
            ]]]],
            'media' => [
                ['ref' => 1, 'file' => 'media/1.svg', 'name' => 'x.svg'],
                ['ref' => 2, 'file' => 'media/2.png', 'name' => 'pixel.png'],
                ['ref' => 3, 'file' => '../../evil.php', 'name' => 'evil.php'],
            ],
        ]));
        $zip->close();

        $r = ChalkExchange::import($uid, $zipPath, null);
        $this->assertSame(1, $r['media']);
        $this->assertSame(2, $r['skipped']);
        $this->assertFileDoesNotExist(CN_ROOT . '/evil.php');
        $c = json_decode((string) Database::value('SELECT content FROM screens WHERE deck_id = ?', [$r['id']]), true);
        $this->assertNull($c['widgets'][0]['config']['mediaId']);
        $this->assertIsInt($c['widgets'][1]['config']['mediaId']);
        $this->assertSame('image/png', Database::value('SELECT mime FROM media WHERE user_id = ?', [$uid]));
    }

    public function testAiExampleHasNoIdsMediaOrNames(): void
    {
        $uid = (int) Database::insert('users', ['name' => 'Kim', 'email' => 'kim-ai@example.de', 'password_hash' => 'x', 'status' => 'active', 'role' => 'teacher']);
        $deckId = \ChalkNorris\Services\DeckService::create($uid, 'Stil', null);
        $screens = Database::all('SELECT id FROM screens WHERE deck_id = ?', [$deckId]);
        $sid = (int) $screens[0]['id'];
        $content = ['theme' => 'chalk', 'widgets' => [
            ['uid' => 'a1', 'type' => 'image', 'x' => 2.4, 'y' => 3, 'w' => 30, 'h' => 40, 'look' => ['style' => 'note', 'color' => 'yellow'], 'config' => ['mediaId' => 77, 'caption' => 'Versuchsaufbau']],
            ['uid' => 'a2', 'type' => 'randomname', 'x' => 40, 'y' => 3, 'w' => 20, 'h' => 20, 'config' => ['listId' => 5, 'names' => "Anna\nBen", 'drawn' => ['Anna'], 'current' => 'Ben']],
            ['uid' => 'a3', 'type' => 'todo', 'x' => 66, 'y' => 6, 'w' => 30, 'h' => 86, 'config' => ['title' => 'Ablauf', 'steps' => [
                ['id' => 's1', 'title' => 'Einstieg', 'duration' => 300, 'social' => 'plenum', 'screenId' => $sid, 'warn' => false],
            ]]],
        ]];
        Database::run('UPDATE screens SET content = ?, background = ? WHERE id = ?', [json_encode($content), json_encode(['type' => 'image', 'mediaId' => 77]), $sid]);

        $ex = ChalkExchange::aiExample(Database::one('SELECT * FROM decks WHERE id = ?', [$deckId]));
        $json = json_encode($ex);
        $this->assertStringNotContainsString('Anna', $json);
        $this->assertStringNotContainsString('77', $json);
        $this->assertStringNotContainsString('"uid"', $json);
        $this->assertSame(['type' => 'preset', 'value' => 'chalkboard'], $ex['screens'][0]['background']);
        $w = $ex['screens'][0]['widgets'];
        $this->assertSame(['caption' => 'Versuchsaufbau'], $w[0]['config']);
        $this->assertEquals(['style' => 'note', 'color' => 'yellow'], $w[0]['look']);
        $this->assertSame(2, $w[0]['x']);
        $this->assertSame([['title' => 'Einstieg', 'minutes' => 5, 'social' => 'plenum', 'screen' => 1]], $w[2]['config']['steps']);

        // Das Beispiel lässt sich selbst wieder importieren
        $r = ChalkExchange::import($uid, $this->file($json), null);
        $this->assertGreaterThan(0, $r['id']);
    }
}
