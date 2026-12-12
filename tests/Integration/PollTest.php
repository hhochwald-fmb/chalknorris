<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Controllers\Api\PollApiController;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeckService;
use ChalkNorris\Services\PollService;
use ChalkNorris\Services\Settings;
use ChalkNorris\Services\VoteLimiter;
use ChalkNorris\Tests\DatabaseTestCase;

final class PollTest extends DatabaseTestCase
{
    private function setUpPoll(array $questions, array $settings = []): array
    {
        $uid = Database::insert('users', ['name' => 'T', 'email' => 't@example.de', 'password_hash' => 'x', 'status' => 'active']);
        $deck = DeckService::create($uid, 'Stunde', null);
        $screen = (int) Database::value('SELECT id FROM screens WHERE deck_id = ?', [$deck]);
        $poll = PollService::ensure($screen, 'poll01', PollService::sanitizeQuestions($questions), PollService::sanitizeSettings($settings));
        PollService::open($poll);
        return Database::one('SELECT * FROM polls WHERE id = ?', [$poll['id']]);
    }

    private function vote(array $poll, string $device, array $answer, ?int $q = null): int
    {
        return PollService::vote($poll, $q ?? (int) $poll['current_question'], $answer, PollService::deviceHash((int) $poll['id'], $device));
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

    public function testSanitizeDropsInvalidQuestions(): void
    {
        $q = PollService::sanitizeQuestions([
            ['type' => 'mc', 'text' => 'Farbe?', 'options' => ['Rot', '', 'Blau', 'Grün', 'Gelb', 'Lila', 'Pink', 'Weiß']],
            ['type' => 'mc', 'text' => 'Nur eine Option', 'options' => ['A']],
            ['type' => 'hack', 'text' => 'x'],
            ['type' => 'smiley', 'faces' => 4],
        ]);
        $this->assertCount(2, $q);
        $this->assertCount(6, $q[0]['options']);
        $this->assertSame(5, $q[1]['faces']);
    }

    public function testOneVotePerDeviceAndCodeFormat(): void
    {
        $poll = $this->setUpPoll([['type' => 'mc', 'text' => 'Farbe?', 'options' => ['Rot', 'Blau']]]);
        $this->assertMatchesRegularExpression('/^[2-9]{6}$/', $poll['join_code']);

        $this->vote($poll, 'device-aaaaaaaaaaaa', ['choice' => 1]);
        $this->expectStatus(409, fn () => $this->vote($poll, 'device-aaaaaaaaaaaa', ['choice' => 0]));
        $this->vote($poll, 'device-bbbbbbbbbbbb', ['choices' => [0]]);

        $r = PollService::results($poll, 0);
        $this->assertSame([1, 1], $r['counts']);
        $this->assertSame(2, $r['total']);
        // Ungültige Antworten
        $this->expectStatus(422, fn () => $this->vote($poll, 'device-cccccccccccc', ['choices' => [0, 1]]));
        $this->expectStatus(422, fn () => $this->vote($poll, 'device-cccccccccccc', ['choice' => 5]));
    }

    public function testWordsAllowThreeEntriesAndFilterAndModeration(): void
    {
        Settings::set('word_filter', "doof\nmist*");
        $poll = $this->setUpPoll([['type' => 'words', 'text' => 'Was fällt dir ein?']], ['moderate' => true]);
        $d = 'device-wwwwwwwwwwww';
        $this->assertSame(1, $this->vote($poll, $d, ['text' => 'Licht']));
        $this->assertSame(2, $this->vote($poll, $d, ['text' => 'licht']));
        $this->expectStatus(422, fn () => $this->vote($poll, $d, ['text' => 'so doof']));
        $this->expectStatus(422, fn () => $this->vote($poll, $d, ['text' => 'Mistkerl']));
        $this->expectStatus(422, fn () => $this->vote($poll, $d, ['text' => str_repeat('x', 26)]));
        $this->assertSame(3, $this->vote($poll, $d, ['text' => 'Schatten']));
        $this->expectStatus(409, fn () => $this->vote($poll, $d, ['text' => 'Spiegel']));

        // Moderation vor Anzeige: erst nach Freigabe sichtbar
        $r = PollService::results($poll, 0);
        $this->assertSame([], $r['words']);
        $this->assertSame(3, $r['pending']);
        foreach ($r['entries'] as $e) {
            PollService::moderate($poll, $e['id'], null, true);
        }
        PollService::moderate($poll, $r['entries'][2]['id'], true, null);
        $r = PollService::results($poll, 0);
        $this->assertSame([['text' => 'Licht', 'count' => 2]], $r['words']);
    }

    public function testQuestionChangeAndClose(): void
    {
        $poll = $this->setUpPoll([
            ['type' => 'tf', 'text' => 'Licht ist schnell.'],
            ['type' => 'scale', 'text' => 'Wie sicher?'],
        ], ['keepResults' => true]);
        PollService::setQuestion($poll, 1);
        $poll = Database::one('SELECT * FROM polls WHERE id = ?', [$poll['id']]);
        $this->expectStatus(409, fn () => $this->vote($poll, 'device-ssssssssssss', ['choice' => 0], 0));
        $this->vote($poll, 'device-ssssssssssss', ['value' => 8]);
        $this->vote($poll, 'device-tttttttttttt', ['value' => 6]);
        $this->assertSame(7.0, PollService::results($poll, 1)['mean']);

        PollService::close($poll);
        $poll = Database::one('SELECT * FROM polls WHERE id = ?', [$poll['id']]);
        $this->expectStatus(409, fn () => $this->vote($poll, 'device-uuuuuuuuuuuu', ['value' => 1]));
        $snap = json_decode($poll['results_snapshot'], true);
        $this->assertSame(2, $snap[1]['results']['total']);
    }

    public function testRateLimitPerDevice(): void
    {
        for ($i = 0; $i < VoteLimiter::DEVICE_LIMIT; $i++) {
            $this->assertTrue(VoteLimiter::allow('device-rrrrrrrrrrrr', '10.0.0.1'));
        }
        $this->assertFalse(VoteLimiter::allow('device-rrrrrrrrrrrr', '10.0.0.1'));
        $this->assertTrue(VoteLimiter::allow('device-otherrrrrrrr', '10.0.0.1'));
        $this->assertSame(0, (int) Database::value("SELECT COUNT(*) FROM vote_limits WHERE key_hash LIKE '%10.0.0.1%'"));
    }

    public function testBoardModeUndoOnlyRemovesDisplayVotes(): void
    {
        $poll = $this->setUpPoll([['type' => 'smiley', 'text' => 'Wie geht es dir?', 'faces' => 3]]);
        $hash = PollService::displayHash();
        PollService::vote($poll, 0, ['choice' => 2], $hash, true);
        PollService::vote($poll, 0, ['choice' => 2], PollService::displayHash(), true); // jede Berührung zählt
        $this->vote($poll, 'geraet-aaaaaaaaaaaaaaaa', ['choice' => 0]);
        $displayId = (int) Database::value('SELECT id FROM poll_votes WHERE device_hash = ?', [$hash]);
        $deviceId = (int) Database::value("SELECT id FROM poll_votes WHERE device_hash NOT LIKE 'display:%'");

        // Stimme eines Schülergeräts lässt sich nicht über die Tafel zurücknehmen
        $this->expectStatus(404, fn () => PollService::undoDisplayVote($poll, $deviceId));
        PollService::undoDisplayVote($poll, $displayId);
        $this->assertSame([1, 0, 1], PollService::results($poll, 0)['counts']);
        $this->expectStatus(404, fn () => PollService::undoDisplayVote($poll, $displayId));

        // nach dem Beenden nicht mehr
        PollService::close($poll);
        $closed = Database::one('SELECT * FROM polls WHERE id = ?', [$poll['id']]);
        $other = (int) Database::value("SELECT id FROM poll_votes WHERE device_hash LIKE 'display:%'");
        $this->expectStatus(409, fn () => PollService::undoDisplayVote($closed, $other));
    }

    public function testForeignPollIsNotFound(): void
    {
        $poll = $this->setUpPoll([['type' => 'tf', 'text' => 'x']]);
        $otherId = Database::insert('users', ['name' => 'O', 'email' => 'o@example.de', 'password_hash' => 'x', 'status' => 'active']);
        Auth::actAs(Database::one('SELECT * FROM users WHERE id = ?', [$otherId]));
        $req = new Request('GET', '/api/polls/x/results', [], [], [], []);
        $this->expectStatus(404, fn () => (new PollApiController())->results($req, (string) $poll['id']));
    }
}
