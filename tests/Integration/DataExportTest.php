<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Services\ChalkExchange;
use ChalkNorris\Services\DataExport;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\MediaService;
use ChalkNorris\Tests\DatabaseTestCase;

final class DataExportTest extends DatabaseTestCase
{
    private function user(string $email, string $name): int
    {
        return Database::insert('users', ['name' => $name, 'email' => $email, 'password_hash' => 'GEHEIM-HASH', 'status' => 'active']);
    }

    public function testExportContainsOwnDataOnlyAndNoSecrets(): void
    {
        $a = $this->user('a@example.de', 'Anna Lehrerin');
        $b = $this->user('b@example.de', 'Bernd Fremd');
        DeckService::create($a, 'Mein Ablauf', null);
        DeckService::create($b, 'Fremder Ablauf', null);
        Database::insert('class_lists', ['user_id' => $a, 'name' => '7a', 'names' => json_encode(['Mia', 'Tom'])]);
        $tmp = ChalkExchange::tmpFile('test');
        file_put_contents($tmp, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
        MediaService::store($a, $tmp, 'pixel.png');

        $path = DataExport::build($a);
        $zip = new \ZipArchive();
        $this->assertTrue($zip->open($path));
        $json = (string) $zip->getFromName('daten.json');
        $data = json_decode($json, true);
        $names = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $names[] = $zip->getNameIndex($i);
        }
        $zip->close();
        @unlink($path);

        $this->assertSame('a@example.de', $data['konto']['email']);
        $this->assertSame(['Mein Ablauf'], array_column($data['ablaeufe'], 'title'));
        $this->assertSame(['Mia', 'Tom'], $data['klassenlisten'][0]['names']);
        $this->assertContains('ablaeufe/Mein-Ablauf.chalk', $names);
        $this->assertContains('LIESMICH.txt', $names);
        $this->assertCount(1, preg_grep('#^medien/\d+-pixel\.png$#', $names));
        $this->assertStringNotContainsString('GEHEIM-HASH', $json);
        $this->assertStringNotContainsString('password_hash', $json);
        $this->assertStringNotContainsString('Fremd', $json);
    }
}
