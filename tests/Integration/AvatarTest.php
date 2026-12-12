<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Avatar;
use ChalkNorris\Tests\DatabaseTestCase;

final class AvatarTest extends DatabaseTestCase
{
    private function user(): int
    {
        return (int) Database::insert('users', ['name' => 'Lena Maria Schmidt', 'email' => 'avatar@example.de', 'password_hash' => 'x', 'status' => 'active']);
    }

    private function row(int $id): array
    {
        return Database::one('SELECT id, name, avatar FROM users WHERE id = ?', [$id]);
    }

    public function testInitialsAndIcon(): void
    {
        $id = $this->user();
        $this->assertSame(['type' => 'initials', 'text' => 'LS'], Avatar::describe($this->row($id)));
        $this->assertSame('Ä', Avatar::initials('ärger'));
        Avatar::setIcon($id, 'rocket', 'teal');
        $this->assertSame(['type' => 'icon', 'icon' => 'rocket', 'color' => 'teal'], Avatar::describe($this->row($id)));
        $this->expectException(HttpException::class);
        Avatar::setIcon($id, '../../etc', 'teal');
    }

    public function testImageIsCroppedReencodedAndCleanedUp(): void
    {
        if (!function_exists('imagecreatetruecolor')) {
            $this->markTestSkipped('GD fehlt');
        }
        $id = $this->user();
        $img = imagecreatetruecolor(300, 120);
        $tmp = tempnam(sys_get_temp_dir(), 'av');
        imagepng($img, $tmp);
        Avatar::setImage($id, $tmp);
        $f = Avatar::file($id);
        $this->assertNotNull($f);
        $this->assertSame([256, 256], array_slice(getimagesize($f['path']), 0, 2));
        $this->assertSame('img', Avatar::describe($this->row($id))['type']);

        // Wechsel zum Icon löscht die Datei
        Avatar::setIcon($id, 'star', 'yellow');
        $this->assertFileDoesNotExist($f['path']);

        // Kontolöschung löscht ein vorhandenes Bild
        imagepng($img, $tmp);
        Avatar::setImage($id, $tmp);
        $f2 = Avatar::file($id);
        AccountService::delete(null, $id);
        $this->assertFileDoesNotExist($f2['path']);
    }

    public function testRejectsNonImages(): void
    {
        $id = $this->user();
        $tmp = tempnam(sys_get_temp_dir(), 'av');
        file_put_contents($tmp, '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
        $this->expectException(HttpException::class);
        Avatar::setImage($id, $tmp);
    }
}
