<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Controllers\Api\MediaApiController;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Services\ChalkExchange;
use ChalkNorris\Services\MediaService;
use ChalkNorris\Services\Settings;
use ChalkNorris\Tests\DatabaseTestCase;

final class HtmlMediaTest extends DatabaseTestCase
{
    private function file(string $content): string
    {
        $tmp = ChalkExchange::tmpFile('test');
        file_put_contents($tmp, $content);
        return $tmp;
    }

    private function user(): int
    {
        return Database::insert('users', ['name' => 'T', 'email' => 'html@example.de', 'password_hash' => 'x', 'status' => 'active']);
    }

    public function testHtmlUploadNeedsHtmlExtension(): void
    {
        $uid = $this->user();
        $m = MediaService::store($uid, $this->file('<!DOCTYPE html><html><body>Hallo</body></html>'), 'Artefakt.html');
        $this->assertSame('html', $m['type']);
        $this->expectException(HttpException::class);
        MediaService::store($uid, $this->file('<!DOCTYPE html><html><body>x</body></html>'), 'trick.php');
    }

    public function testServedHtmlIsSandboxed(): void
    {
        $file = $this->file('<!DOCTYPE html><html><body>x</body></html>');
        $res = MediaService::serveFile($file, 'text/html', 'a.html');
        $csp = $res->headers['Content-Security-Policy'] ?? '';
        $this->assertStringStartsWith('sandbox allow-scripts', $csp);
        $this->assertStringNotContainsString('allow-same-origin', $csp);
        $this->assertStringContainsString("connect-src 'none'", $csp);
        $this->assertStringNotContainsString('https:', $csp, 'ohne Freigabe keine externen Quellen');

        Settings::set('html_external', '1');
        $this->assertStringContainsString("script-src 'unsafe-inline' 'unsafe-eval' blob: data: https:", MediaService::htmlSandboxCsp());
        $this->assertStringContainsString("connect-src 'none'", MediaService::htmlSandboxCsp());
        @unlink($file);
    }

    public function testMyBackgroundsListsOnlyOwnImagesUsedAsBackground(): void
    {
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
        $me = $this->user();
        $other = (int) Database::insert('users', ['name' => 'O', 'email' => 'bg-other@example.de', 'password_hash' => 'x', 'status' => 'active']);
        $used = MediaService::store($me, $this->file($png), 'tafel.png');
        $unused = MediaService::store($me, $this->file($png), 'foto.png');
        $foreign = MediaService::store($other, $this->file($png), 'fremd.png');

        $deck = DeckService::create($me, 'Hintergründe', null);
        $sid = (int) Database::one('SELECT id FROM screens WHERE deck_id = ?', [$deck])['id'];
        Database::run('UPDATE screens SET background = ? WHERE id = ?', [json_encode(['type' => 'image', 'mediaId' => $used['id']]), $sid]);
        $s2 = DeckService::addScreen($deck, 1);
        Database::run('UPDATE screens SET background = ? WHERE id = ?', [json_encode(['type' => 'image', 'mediaId' => $foreign['id']]), $s2]);

        Auth::actAs(Database::one('SELECT * FROM users WHERE id = ?', [$me]));
        $res = (new MediaApiController())->backgrounds(new Request('GET', '/api/media/backgrounds', [], [], [], []));
        $ids = array_column(json_decode($res->body, true)['media'], 'id');
        $this->assertSame([(int) $used['id']], $ids);
        $this->assertNotContains((int) $unused['id'], $ids);
    }

    public function testUsageFindsWidgetsAndBackgroundsAndRenameKeepsExtension(): void
    {
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
        $me = $this->user();
        $a = MediaService::store($me, $this->file($png), 'a.png');
        $b = MediaService::store($me, $this->file($png), 'b.png');
        $c = MediaService::store($me, $this->file($png), 'c.png');
        $deck = DeckService::create($me, 'Medien', null);
        $sid = (int) Database::one('SELECT id FROM screens WHERE deck_id = ?', [$deck])['id'];
        $content = ['theme' => 'light', 'widgets' => [['uid' => 'w1', 'type' => 'image', 'config' => ['mediaId' => $a['id']]], ['uid' => 'w2', 'type' => 'slides', 'config' => ['mediaIds' => [$b['id']]]]]];
        Database::run('UPDATE screens SET content = ?, background = ? WHERE id = ?', [json_encode($content), json_encode(['type' => 'image', 'mediaId' => $a['id']]), $sid]);

        $usage = MediaService::usage($me);
        $this->assertCount(1, $usage[$a['id']]);
        $this->assertSame('Medien', $usage[$a['id']][0]['deck']);
        $this->assertCount(1, $usage[$b['id']]);
        $this->assertArrayNotHasKey($c['id'], $usage);

        $this->assertSame('Versuch 1.png', MediaService::cleanName('Versuch 1', 'a.png'));
        $this->assertSame('x_y_.png', MediaService::cleanName('x/y>', 'a.png'));
        $this->expectException(\ChalkNorris\Core\HttpException::class);
        MediaService::cleanName(' .. ', 'a.png');
    }
}
