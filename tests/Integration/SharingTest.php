<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Controllers\Api\DeckApiController;
use ChalkNorris\Controllers\Api\ShareApiController;
use ChalkNorris\Controllers\Api\TemplateApiController;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\ChalkExchange;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\Mailer;
use ChalkNorris\Services\MediaService;
use ChalkNorris\Tests\DatabaseTestCase;

final class SharingTest extends DatabaseTestCase
{
    private const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    private function user(string $name, string $role = 'teacher'): array
    {
        $id = Database::insert('users', ['name' => $name, 'email' => strtolower($name) . '@example.de', 'password_hash' => 'x', 'status' => 'active', 'role' => $role]);
        return Database::one('SELECT * FROM users WHERE id = ?', [$id]);
    }

    private function as(array $u): void
    {
        Auth::actAs($u);
        Access::flush();
    }

    private function req(array $body = []): Request
    {
        return new Request('POST', '/api/x', [], [], ['CONTENT_TYPE' => 'application/json'], [], (string) json_encode($body));
    }

    private function denied(callable $fn, int $status = 404): void
    {
        try {
            $fn();
            $this->fail("HTTP $status erwartet");
        } catch (HttpException $e) {
            $this->assertSame($status, $e->status, $e->getMessage());
        }
    }

    private function png(int $uid): int
    {
        $tmp = ChalkExchange::tmpFile('t');
        file_put_contents($tmp, base64_decode(self::PNG));
        return (int) MediaService::store($uid, $tmp, 'bild.png')['id'];
    }

    public function testFolderSharingPermissions(): void
    {
        $owner = $this->user('Olga');
        $viewer = $this->user('Vera');
        $editor = $this->user('Emil');
        $stranger = $this->user('Fritz');

        $root = Database::insert('folders', ['user_id' => $owner['id'], 'name' => 'Fachschaft Physik']);
        $sub = Database::insert('folders', ['user_id' => $owner['id'], 'name' => 'Klasse 8', 'parent_id' => $root]);
        $deck = DeckService::create((int) $owner['id'], 'Optik', $sub);
        $screen = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$deck]);

        $this->as($owner);
        $share = new ShareApiController();
        $share->addMember($this->req(['email' => 'VERA@example.de', 'permission' => 'view']), (string) $root);
        $share->addMember($this->req(['email' => 'emil@example.de', 'permission' => 'edit']), (string) $root);
        $this->assertCount(2, Mailer::$sent);
        $this->denied(fn () => $share->addMember($this->req(['email' => 'olga@example.de']), (string) $root), 422);
        $this->denied(fn () => $share->addMember($this->req(['email' => 'niemand@example.de']), (string) $root), 404);

        // Ansehen: Unterordner erbt, präsentieren ja, bearbeiten nein
        $this->as($viewer);
        $this->assertSame('view', Access::deck($deck, false, 'view')['permission']);
        $this->denied(fn () => Access::deck($deck, false, 'edit'));
        $this->denied(fn () => Access::screen($screen));
        $this->denied(fn () => $share->members($this->req(), (string) $root));

        // Bearbeiten: Screen ja, Ablauf löschen/verschieben nein, neuer Ablauf im geteilten Ordner ja
        $this->as($editor);
        $this->assertSame($screen, (int) Access::screen($screen)['id']);
        $this->denied(fn () => Access::deck($deck));
        $this->assertSame($sub, Access::folderIdOrNull($sub));
        $this->denied(fn () => Access::folderIdOrNull($sub, false));
        $own = DeckService::create((int) $editor['id'], 'Emils Stunde', $sub);

        // Besitzerin darf den Ablauf des Mitglieds bearbeiten, aber nicht löschen
        $this->as($owner);
        $this->assertSame('edit', Access::deck($own, false, 'edit')['permission']);
        $this->denied(fn () => Access::deck($own));

        // Fremde sehen nichts
        $this->as($stranger);
        $this->denied(fn () => Access::deck($deck, false, 'view'));
        $this->assertNull(Access::folderPermission($sub));

        // Mitglied verlässt den Ordner
        $this->as($viewer);
        $share->removeMember($this->req(), (string) $root, (string) $viewer['id']);
        Access::flush();
        $this->denied(fn () => Access::deck($deck, false, 'view'));
    }

    public function testForeignMediaIdInOwnScreenIsNotViewable(): void
    {
        $victim = $this->user('Anna');
        $attacker = $this->user('Bert');
        $secret = $this->png((int) $victim['id']);
        $deck = DeckService::create((int) $attacker['id'], 'Trick', null);
        $content = ['theme' => 'light', 'widgets' => [['uid' => 'img001', 'type' => 'image', 'x' => 1, 'y' => 1, 'w' => 20, 'h' => 20, 'config' => ['mediaId' => $secret]]]];
        Database::run('UPDATE screens SET content = ? WHERE deck_id = ?', [json_encode($content), $deck]);

        $this->as($attacker);
        $this->denied(fn () => Access::mediaForView($secret));
        // Export nimmt das fremde Medium ebenfalls nicht mit
        $path = ChalkExchange::export(Database::one('SELECT * FROM decks WHERE id = ?', [$deck]));
        $zip = new \ZipArchive();
        $zip->open($path);
        $this->assertSame([], json_decode((string) $zip->getFromName('chalk.json'), true)['media']);
        $zip->close();
        unlink($path);

        $this->as($victim);
        $this->assertSame($secret, (int) Access::mediaForView($secret)['id']);
    }

    public function testSharedMediaVisibleAndCopiedOnDuplicate(): void
    {
        $owner = $this->user('Olga');
        $viewer = $this->user('Vera');
        $folder = Database::insert('folders', ['user_id' => $owner['id'], 'name' => 'Geteilt']);
        Database::insert('folder_members', ['folder_id' => $folder, 'user_id' => $viewer['id'], 'permission' => 'view']);
        $media = $this->png((int) $owner['id']);
        $deck = DeckService::create((int) $owner['id'], 'Mit Bild', $folder);
        $content = ['theme' => 'light', 'widgets' => [['uid' => 'img001', 'type' => 'image', 'x' => 1, 'y' => 1, 'w' => 20, 'h' => 20, 'config' => ['mediaId' => $media]]]];
        Database::run('UPDATE screens SET content = ? WHERE deck_id = ?', [json_encode($content), $deck]);

        $this->as($viewer);
        $this->assertSame($media, (int) Access::mediaForView($media)['id']);
        $res = json_decode((new DeckApiController())->duplicate($this->req(), (string) $deck)->body, true);
        $copy = Database::one('SELECT * FROM decks WHERE id = ?', [$res['id']]);
        $this->assertSame((int) $viewer['id'], (int) $copy['user_id']);
        $this->assertNull($copy['folder_id']);
        $c = json_decode((string) Database::value('SELECT content FROM screens WHERE deck_id = ?', [$copy['id']]), true);
        $this->assertSame((int) $viewer['id'], (int) Database::value('SELECT user_id FROM media WHERE id = ?', [$c['widgets'][0]['config']['mediaId']]));
    }

    public function testSendCopyAndTemplates(): void
    {
        $admin = $this->user('Admin', 'admin');
        $teacher = $this->user('Tina');
        $deck = DeckService::create((int) $admin['id'], 'Einstieg Optik', null);

        $this->as($admin);
        (new ShareApiController())->sendDeck($this->req(['email' => 'tina@example.de', 'note' => 'Viel Spaß']), (string) $deck);
        $this->assertSame(1, (int) Database::value('SELECT COUNT(*) FROM decks WHERE user_id = ?', [$teacher['id']]));
        $this->assertStringContainsString('Viel Spaß', end(Mailer::$sent)['body']);

        $tpl = new TemplateApiController();
        $id = json_decode($tpl->publish($this->req(['deck_id' => $deck, 'title' => 'Vorlage Optik', 'description' => 'Für Klasse 8']))->body, true)['id'];
        $tdeck = (int) Database::value('SELECT deck_id FROM templates WHERE id = ?', [$id]);
        $this->assertSame(1, (int) Database::value('SELECT is_template FROM decks WHERE id = ?', [$tdeck]));

        $this->as($teacher);
        $list = json_decode($tpl->index($this->req())->body, true);
        $this->assertCount(1, $list['templates']);
        $this->assertFalse($list['canManage']);
        $this->assertSame('view', Access::deck($tdeck, false, 'view')['permission']);
        $this->denied(fn () => Access::deck($tdeck, false, 'edit'));
        $used = json_decode($tpl->use($this->req(), (string) $id)->body, true);
        $this->assertSame('Vorlage Optik', Database::value('SELECT title FROM decks WHERE id = ?', [$used['id']]));
        $this->assertSame(2, (int) Database::value('SELECT COUNT(*) FROM decks WHERE user_id = ? AND is_template = 0', [$teacher['id']]));
    }
}
