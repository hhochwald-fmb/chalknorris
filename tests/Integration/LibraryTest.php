<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\FolderService;
use ChalkNorris\Services\ScreenContent;
use ChalkNorris\Tests\DatabaseTestCase;

final class LibraryTest extends DatabaseTestCase
{
    private function user(string $email): array
    {
        $id = Database::insert('users', [
            'name' => 'Test', 'email' => $email, 'password_hash' => 'x', 'status' => 'active',
        ]);
        return Database::one('SELECT * FROM users WHERE id = ?', [$id]);
    }

    private function folder(int $uid, string $name, ?int $parent = null): int
    {
        return Database::insert('folders', ['user_id' => $uid, 'name' => $name, 'parent_id' => $parent]);
    }

    public function testNormalizeContentCleansWidgets(): void
    {
        $c = ScreenContent::normalizeContent([
            'theme' => 'chalk',
            'widgets' => [
                ['uid' => 'abc123', 'type' => 'text', 'x' => 500, 'y' => -999, 'w' => 0, 'h' => 30,
                    'config' => ['html' => '<b>ok</b><script>x</script>', 'size' => 'l']],
                ['type' => 'BÖSE TYP'],
                'kein array',
            ],
        ]);
        $this->assertSame('chalk', $c['theme']);
        $this->assertCount(1, $c['widgets']);
        $w = $c['widgets'][0];
        $this->assertSame(100.0, (float) $w['x']);
        $this->assertSame(-50.0, (float) $w['y']);
        $this->assertSame(2.0, (float) $w['w']);
        $this->assertSame('<b>ok</b>', $w['config']['html']);
        $this->assertStringContainsString('ok', ScreenContent::searchText($c));
    }

    public function testNormalizeContentRejectsNonArray(): void
    {
        $this->expectException(HttpException::class);
        ScreenContent::normalizeContent('Unsinn');
    }

    public function testFolderTrashAndRestoreIncludesSubfoldersAndDecks(): void
    {
        $u = $this->user('a@example.de');
        $uid = (int) $u['id'];
        $root = $this->folder($uid, 'Physik');
        $sub = $this->folder($uid, 'Optik', $root);
        $deck = DeckService::create($uid, 'Linsen', $sub);

        FolderService::trash($root, $uid);
        $this->assertNotNull(Database::value('SELECT deleted_at FROM folders WHERE id = ?', [$sub]));
        $this->assertNotNull(Database::value('SELECT deleted_at FROM decks WHERE id = ?', [$deck]));

        $folder = Database::one('SELECT * FROM folders WHERE id = ?', [$root]);
        FolderService::restore($folder, $uid);
        $this->assertNull(Database::value('SELECT deleted_at FROM folders WHERE id = ?', [$sub]));
        $this->assertNull(Database::value('SELECT deleted_at FROM decks WHERE id = ?', [$deck]));
    }

    public function testFolderCycleIsRejected(): void
    {
        $uid = (int) $this->user('a@example.de')['id'];
        $root = $this->folder($uid, 'A');
        $sub = $this->folder($uid, 'B', $root);
        $this->expectException(HttpException::class);
        FolderService::assertNoCycle($root, $sub, $uid);
    }

    public function testDuplicateCopiesAllScreens(): void
    {
        $uid = (int) $this->user('a@example.de')['id'];
        $deckId = DeckService::create($uid, 'Original', null);
        DeckService::addScreen($deckId, 1);
        $deck = Database::one('SELECT * FROM decks WHERE id = ?', [$deckId]);

        $copy = DeckService::duplicate($deck, $uid);
        $this->assertSame('Original (Kopie)', Database::value('SELECT title FROM decks WHERE id = ?', [$copy]));
        $this->assertSame(2, (int) Database::value('SELECT COUNT(*) FROM screens WHERE deck_id = ?', [$copy]));
    }

    public function testForeignObjectsAreNotFound(): void
    {
        $owner = $this->user('owner@example.de');
        $other = $this->user('other@example.de');
        $folder = $this->folder((int) $owner['id'], 'Privat');
        $deck = DeckService::create((int) $owner['id'], 'Geheim', $folder);
        $screen = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$deck]);

        Auth::actAs($other);
        foreach ([fn () => Access::folder($folder), fn () => Access::deck($deck), fn () => Access::screen($screen)] as $check) {
            try {
                $check();
                $this->fail('Fremdes Objekt war zugänglich.');
            } catch (HttpException $e) {
                $this->assertSame(404, $e->status);
            }
        }

        Auth::actAs($owner);
        $this->assertSame('Geheim', Access::deck($deck)['title']);
    }
}
