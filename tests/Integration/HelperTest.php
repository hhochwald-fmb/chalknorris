<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Controllers\Api\HelperApiController;
use ChalkNorris\Controllers\Api\HelperPublicController;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\HelperService;
use ChalkNorris\Services\Maintenance;
use ChalkNorris\Services\PollService;
use ChalkNorris\Services\Settings;
use ChalkNorris\Tests\DatabaseTestCase;

final class HelperTest extends DatabaseTestCase
{
    private function board(): array
    {
        $uid = Database::insert('users', ['name' => 'T', 'email' => 't@example.de', 'password_hash' => 'x', 'status' => 'active']);
        $deck = DeckService::create($uid, 'Stunde', null);
        $screen = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$deck]);
        return HelperService::ensure($screen, 'help01');
    }

    private function fresh(array $board): array
    {
        return Database::one('SELECT * FROM helper_boards WHERE id = ?', [$board['id']]);
    }

    private function expectStatus(int $status, callable $fn): void
    {
        try {
            $fn();
            $this->fail("HTTP $status erwartet");
        } catch (HttpException $e) {
            $this->assertSame($status, $e->status, $e->getMessage());
        }
    }

    public function testNoNamesStoredWithoutSession(): void
    {
        $b = $this->board();
        $this->assertSame('draft', $b['status']);
        $this->assertSame('[]', $b['tiles']);
        $this->assertNull($b['join_code']);
        $this->assertSame($b['id'], HelperService::ensure((int) $b['screen_id'], 'help01')['id'], 'derselbe Datensatz');
    }

    public function testTilesForNamesAndGroups(): void
    {
        $t = HelperService::tiles('names', ['Anna', ' Ben ', '', 'Anna', "Cem\n"], null);
        $this->assertSame(['Anna', 'Ben', 'Anna', 'Cem'], array_column($t, 'label'));
        $this->assertCount(4, array_unique(array_column($t, 'id')), 'doppelte Namen bekommen eigene Kennungen');
        // Kennung hängt am Namen, nicht an der Position
        $t2 = HelperService::tiles('names', ['Ben', 'Anna'], null);
        $this->assertSame($t[1]['id'], $t2[0]['id']);
        $this->assertCount(HelperService::MAX_TILES, HelperService::tiles('names', array_map(fn ($i) => "K$i", range(1, 60)), null));
        $g = HelperService::tiles('groups', null, 99);
        $this->assertCount(HelperService::MAX_GROUPS, $g);
        $this->assertSame(['id' => 'g1', 'label' => 'Gruppe 1'], $g[0]);
    }

    public function testSessionLifecycleDeletesEverything(): void
    {
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna', 'Ben', 'Cem'], null);
        HelperService::open($b, 'names', $tiles);
        $b = $this->fresh($b);
        $this->assertSame('open', $b['status']);
        $this->assertMatchesRegularExpression('/^[2-9]{6}$/', $b['join_code']);

        HelperService::setStatus($b, $tiles[0]['id'], 'help');
        HelperService::setStatus($b, $tiles[1]['id'], 'done');
        $state = HelperService::state($b);
        $this->assertSame(['help', 'done', 'work'], array_column($state['tiles'], 'status'));

        // Schülergerät sieht nur Namen und den eigenen Status
        $dev = HelperService::deviceHash((int) $b['id'], 'geraet-ben-123456');
        HelperService::claim($b, $tiles[1]['id'], $dev);
        $pub = HelperService::publicView($b, $dev);
        $this->assertSame(['Anna', 'Ben', 'Cem'], array_column($pub['tiles'], 'label'));
        $this->assertArrayNotHasKey('status', $pub['tiles'][0]);
        $this->assertSame('done', $pub['mine']['status']);
        $this->assertNull(HelperService::publicView($b, HelperService::deviceHash((int) $b['id'], 'anderes-geraet-1234'))['mine']);

        $this->expectStatus(422, fn () => HelperService::setStatus($b, $tiles[0]['id'], 'party'));
        $this->expectStatus(404, fn () => HelperService::setStatus($b, 'gibtsnicht', 'help'));

        HelperService::reset($b);
        $this->assertSame(['work', 'work', 'work'], array_column(HelperService::state($b)['tiles'], 'status'));

        HelperService::close($b);
        $b = $this->fresh($b);
        $this->assertSame('closed', $b['status']);
        $this->assertSame('[]', $b['tiles']);
        $this->assertNull($b['join_code']);
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM helper_states'));
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM helper_claims'));
        $this->expectStatus(409, fn () => HelperService::setStatus($b, $tiles[0]['id'], 'help'));
    }

    public function testReopenResetsStatus(): void
    {
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna'], null);
        HelperService::open($b, 'names', $tiles);
        HelperService::setStatus($this->fresh($b), $tiles[0]['id'], 'help');
        $code = $this->fresh($b)['join_code'];
        HelperService::open($this->fresh($b), 'names', $tiles);
        $this->assertSame($code, $this->fresh($b)['join_code'], 'offene Sitzung behält ihren Code');
        $this->assertSame('work', HelperService::state($this->fresh($b))['tiles'][0]['status']);
        $this->expectStatus(422, fn () => HelperService::open($this->fresh($b), 'names', []));
    }

    public function testChangingTilesKeepsMatchingStatus(): void
    {
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna', 'Ben'], null);
        HelperService::open($b, 'names', $tiles);
        $b = $this->fresh($b);
        HelperService::setStatus($b, $tiles[0]['id'], 'help');
        HelperService::setStatus($b, $tiles[1]['id'], 'done');
        HelperService::setTiles($b, 'names', HelperService::tiles('names', ['Cem', 'Anna'], null));
        $state = HelperService::state($this->fresh($b));
        $this->assertSame(['Cem', 'Anna'], array_column($state['tiles'], 'label'));
        $this->assertSame(['work', 'help'], array_column($state['tiles'], 'status'));
        $this->assertSame(1, (int) Database::value('SELECT COUNT(*) FROM helper_states'), 'Status von Ben gelöscht');
    }

    public function testGroupNamesAreCleanedAndFiltered(): void
    {
        Settings::set('word_filter', "doof\nblöd*");
        $b = $this->board();
        HelperService::open($b, 'groups', HelperService::tiles('groups', null, 3));
        $b = $this->fresh($b);
        $this->assertSame('Die Forscher', HelperService::setName($b, 'g1', "  Die \n Forscher  "));
        $this->assertSame(20, mb_strlen((string) HelperService::setName($b, 'g2', str_repeat('Ä', 30))));
        $this->expectStatus(422, fn () => HelperService::setName($b, 'g3', 'Die Blödmänner'));
        $this->assertNull(HelperService::setName($b, 'g2', '   '), 'leer = wieder Gruppe 2');
        $dev = HelperService::deviceHash((int) $b['id'], 'geraet-gruppe-12345');
        HelperService::claim($b, 'g1', $dev);
        $pub = HelperService::publicView($b, $dev);
        $this->assertSame(['Die Forscher', 'Gruppe 2', 'Gruppe 3'], array_column($pub['tiles'], 'label'));
        $this->assertSame('Die Forscher', $pub['mine']['name']);

        // Namen gibt es nur bei Gruppen
        $c = $this->board2();
        HelperService::open($c, 'names', HelperService::tiles('names', ['Anna'], null));
        $c = $this->fresh($c);
        $this->expectStatus(422, fn () => HelperService::setName($c, HelperService::tileList($c)[0]['id'], 'X'));
    }

    private function board2(): array
    {
        $screen = (int) Database::value('SELECT id FROM screens LIMIT 1');
        return HelperService::ensure($screen, 'help02');
    }

    public function testExpiredSessionIsClosed(): void
    {
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna'], null);
        HelperService::open($b, 'names', $tiles);
        HelperService::setStatus($this->fresh($b), $tiles[0]['id'], 'help');
        Database::run('UPDATE helper_boards SET opened_at = NOW() - INTERVAL 5 HOUR WHERE id = ?', [$b['id']]);
        $b = HelperService::expire($this->fresh($b));
        $this->assertSame('closed', $b['status']);
        $this->assertSame('[]', $b['tiles']);
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM helper_states'));
    }

    public function testCleanupClosesForgottenSessions(): void
    {
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna'], null);
        HelperService::open($b, 'names', $tiles);
        HelperService::setStatus($this->fresh($b), $tiles[0]['id'], 'help');
        Database::run('UPDATE helper_boards SET opened_at = NOW() - INTERVAL 5 HOUR WHERE id = ?', [$b['id']]);
        $report = Maintenance::cleanup();
        $this->assertSame(1, $report['Helfersystem: Status']);
        $this->assertSame(1, $report['Helfersystem: Sitzungen']);
        $b = $this->fresh($b);
        $this->assertSame('closed', $b['status']);
        $this->assertStringNotContainsString('Anna', $b['tiles']);
    }

    public function testJoinCodesAreUniqueAcrossPollsAndHelpers(): void
    {
        $b = $this->board();
        HelperService::open($b, 'names', HelperService::tiles('names', ['Anna'], null));
        $code = $this->fresh($b)['join_code'];
        $poll = PollService::ensure((int) $b['screen_id'], 'poll01', PollService::sanitizeQuestions([['type' => 'tf', 'text' => 'Ok?']]), []);
        PollService::open($poll);
        $pollCode = Database::value('SELECT join_code FROM polls WHERE id = ?', [$poll['id']]);
        $this->assertNotSame($code, $pollCode);
        $this->assertTrue(\ChalkNorris\Services\JoinCode::taken($code));
        $this->assertTrue(\ChalkNorris\Services\JoinCode::taken($pollCode));
    }

    public function testVersionChangesWithStatus(): void
    {
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna'], null);
        HelperService::open($b, 'names', $tiles);
        $b = $this->fresh($b);
        $v1 = HelperService::version($b);
        HelperService::setStatus($b, $tiles[0]['id'], 'help');
        $v2 = HelperService::version($b);
        HelperService::setStatus($b, $tiles[0]['id'], 'done');
        $this->assertNotSame($v1, $v2);
        $this->assertNotSame($v2, HelperService::version($b));
    }

    public function testOtherTeachersCannotControlBoard(): void
    {
        $b = $this->board();
        $other = Database::insert('users', ['name' => 'O', 'email' => 'o@example.de', 'password_hash' => 'x', 'status' => 'active']);
        Auth::actAs(Database::one('SELECT * FROM users WHERE id = ?', [$other]));
        $req = new Request('POST', '/x', [], ['tile' => 'g1', 'status' => 'help'], [], []);
        $this->expectStatus(404, fn () => (new HelperApiController())->status($req, (string) $b['id']));
        $this->expectStatus(404, fn () => (new HelperApiController())->open($req, (string) $b['id']));
    }

    public function testPublicEndpoint(): void
    {
        unset($_SESSION['vote_device']);
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna', 'Ben'], null);
        HelperService::open($b, 'names', $tiles);
        $code = $this->fresh($b)['join_code'];
        $ctl = new HelperPublicController();
        $dev = ['HTTP_X_CN_DEVICE' => str_repeat('a', 32), 'REMOTE_ADDR' => '10.0.0.1'];

        // Ohne Geräte-Header: abgelehnt (Schutz vor fremden Formularen)
        $this->expectStatus(400, fn () => $ctl->show(new Request('GET', '/x', [], [], [], []), $code));
        $this->expectStatus(404, fn () => $ctl->show(new Request('GET', '/x', [], [], $dev, []), '999999'));

        // Status erst nach der Wahl eines Namens
        $this->expectStatus(409, fn () => $ctl->update(new Request('POST', '/x', [], ['status' => 'help'], $dev, []), $code));
        $ctl->update(new Request('POST', '/x', [], ['claim' => $tiles[1]['id']], $dev, []), $code);
        // Status gilt immer der eigenen Kachel, auch wenn eine fremde mitgeschickt wird
        $res = $ctl->update(new Request('POST', '/x', [], ['tile' => $tiles[0]['id'], 'status' => 'helper'], $dev, []), $code);
        $data = json_decode($res->body, true);
        $this->assertSame($tiles[1]['id'], $data['mine']['id']);
        $this->assertSame('helper', $data['mine']['status']);
        $this->assertSame(['work', 'helper'], array_column(HelperService::state($this->fresh($b))['tiles'], 'status'));

        HelperService::close($this->fresh($b));
        $this->expectStatus(404, fn () => $ctl->show(new Request('GET', '/x', [], [], $dev, []), $code));
        unset($_SESSION['vote_device']);
    }

    public function testOneNamePerDeviceAndOneDevicePerName(): void
    {
        $b = $this->board();
        $tiles = HelperService::tiles('names', ['Anna', 'Ben'], null);
        HelperService::open($b, 'names', $tiles);
        $b = $this->fresh($b);
        [$anna, $ben] = array_column($tiles, 'id');
        $d1 = HelperService::deviceHash((int) $b['id'], 'ipad-eins-1234567');
        $d2 = HelperService::deviceHash((int) $b['id'], 'ipad-zwei-1234567');

        HelperService::claim($b, $anna, $d1);
        HelperService::claim($b, $anna, $d1); // erneut: kein Fehler
        $this->expectStatus(409, fn () => HelperService::claim($b, $anna, $d2));
        $pub = HelperService::publicView($b, $d2);
        $this->assertSame([true, false], array_column($pub['tiles'], 'taken'), 'Anna für iPad 2 vergeben');
        $this->assertSame([false, false], array_column(HelperService::publicView($b, $d1)['tiles'], 'taken'), 'eigener Name nicht „vergeben“');

        // Gerät wechselt den Namen: der alte wird frei
        HelperService::claim($b, $ben, $d1);
        $this->assertSame($ben, HelperService::ownTile($b, $d1));
        HelperService::claim($b, $anna, $d2);
        $this->assertSame([1, 1], array_column(HelperService::state($b)['tiles'], 'devices'));

        // Lehrkraft gibt Ben frei, Gerät gibt Anna frei
        HelperService::releaseTile($b, $ben);
        $this->assertNull(HelperService::ownTile($b, $d1));
        HelperService::release($b, $d2);
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM helper_claims'));
        // Gespeichert ist nur der Hash, nicht die Geräte-ID
        HelperService::claim($b, $anna, $d1);
        $this->assertSame($d1, Database::value('SELECT device_hash FROM helper_claims'));
        $this->assertStringNotContainsString('ipad-eins', (string) Database::value('SELECT device_hash FROM helper_claims'));
    }

    public function testGroupsAllowSeveralDevices(): void
    {
        $b = $this->board();
        HelperService::open($b, 'groups', HelperService::tiles('groups', null, 2));
        $b = $this->fresh($b);
        foreach (['a', 'b', 'c'] as $k) {
            HelperService::claim($b, 'g1', HelperService::deviceHash((int) $b['id'], "geraet-$k-123456789"));
        }
        $this->assertSame([3, 0], array_column(HelperService::state($b)['tiles'], 'devices'));
        $this->assertSame([false, false], array_column(HelperService::publicView($b, 'x')['tiles'], 'taken'));
    }

    public function testCleanupRemovesClaims(): void
    {
        $b = $this->board();
        HelperService::open($b, 'names', HelperService::tiles('names', ['Anna'], null));
        $b = $this->fresh($b);
        HelperService::claim($b, HelperService::tileList($b)[0]['id'], HelperService::deviceHash((int) $b['id'], 'geraet-123456789'));
        Database::run('UPDATE helper_boards SET opened_at = NOW() - INTERVAL 5 HOUR WHERE id = ?', [$b['id']]);
        $this->assertSame(1, Maintenance::cleanup()['Helfersystem: Gerätezuordnungen']);
    }
}
