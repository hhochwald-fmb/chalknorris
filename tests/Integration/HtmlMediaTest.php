<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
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
}
