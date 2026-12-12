<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\PollService;

/** Steuerung einer Abstimmung durch die Lehrkraft (Display/Editor). */
final class PollApiController
{
    /** Abstimmung zum Widget anlegen bzw. Fragen aktualisieren; liefert den Stand. */
    public function ensure(Request $req): Response
    {
        $screen = Access::screen((int) $req->input('screen_id', 0), false, 'view');
        $questions = PollService::sanitizeQuestions($req->input('questions'));
        $settings = PollService::sanitizeSettings($req->input('settings'));
        $poll = PollService::ensure((int) $screen['id'], (string) $req->input('widget_uid', ''), $questions, $settings);
        return $this->state($poll);
    }

    public function results(Request $req, string $id): Response
    {
        $poll = Access::poll((int) $id);
        $version = PollService::version($poll);
        if ((string) ($req->query['since'] ?? '') === $version) {
            return Response::json(['unchanged' => true, 'version' => $version]);
        }
        return $this->state($poll, $version);
    }

    public function open(Request $req, string $id): Response
    {
        PollService::open(Access::poll((int) $id));
        return $this->fresh($id);
    }

    public function close(Request $req, string $id): Response
    {
        PollService::close(Access::poll((int) $id));
        return $this->fresh($id);
    }

    public function reset(Request $req, string $id): Response
    {
        PollService::reset(Access::poll((int) $id));
        return $this->fresh($id);
    }

    public function question(Request $req, string $id): Response
    {
        PollService::setQuestion(Access::poll((int) $id), (int) $req->input('index', 0));
        return $this->fresh($id);
    }

    public function visibility(Request $req, string $id): Response
    {
        PollService::setResultsVisible(Access::poll((int) $id), (bool) $req->input('visible', true));
        return $this->fresh($id);
    }

    /** Stimme am Display: jede Berührung zählt (eigener Zufalls-Hash je Stimme). */
    public function displayVote(Request $req, string $id): Response
    {
        $poll = Access::poll((int) $id);
        $hash = PollService::displayHash();
        PollService::vote($poll, (int) $req->input('question', -1), $req->input('answer'), $hash, true);
        // ID zurückgeben, damit der Tafel-Modus den Tipp rückgängig machen kann
        $voteId = (int) Database::value('SELECT id FROM poll_votes WHERE poll_id = ? AND device_hash = ?', [$poll['id'], $hash]);
        return $this->state(Access::poll((int) $id), null, ['voteId' => $voteId]);
    }

    /** Tafel-Modus: letzten Tipp am Display zurücknehmen. */
    public function undoDisplayVote(Request $req, string $id, string $voteId): Response
    {
        PollService::undoDisplayVote(Access::poll((int) $id), (int) $voteId);
        return $this->fresh($id);
    }

    public function moderate(Request $req, string $id, string $voteId): Response
    {
        $poll = Access::poll((int) $id);
        $flag = static function (mixed $v): ?bool {
            return $v === null ? null : (bool) $v;
        };
        $data = $req->all();
        PollService::moderate($poll, (int) $voteId, $flag($data['hidden'] ?? null), $flag($data['approved'] ?? null));
        return $this->fresh($id);
    }

    private function fresh(string $id): Response
    {
        return $this->state(Access::poll((int) $id));
    }

    private function state(array $poll, ?string $version = null, array $extra = []): Response
    {
        $index = (int) $poll['current_question'];
        return Response::json($extra + [
            'id' => (int) $poll['id'],
            'version' => $version ?? PollService::version($poll),
            'status' => $poll['status'],
            'code' => $poll['status'] === 'open' ? $poll['join_code'] : null,
            'current' => $index,
            'count' => count(PollService::questions($poll)),
            'resultsVisible' => (bool) $poll['results_visible'],
            'results' => PollService::results($poll, $index),
        ]);
    }
}
