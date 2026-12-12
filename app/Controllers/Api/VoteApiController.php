<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\Session;
use ChalkNorris\Services\PollService;
use ChalkNorris\Services\VoteLimiter;

/**
 * Öffentliche Schüler-Schnittstelle (ohne Konto). Gerätekennung: zufällige ID aus dem localStorage
 * (Header X-CN-Device) plus Ablage in der Sitzung – wer eines davon löscht, bleibt trotzdem erkannt.
 * Der Pflicht-Header schützt nebenbei vor Cross-Site-Formularen (CSRF), da fremde Seiten ihn nicht setzen können.
 */
final class VoteApiController
{
    public function show(Request $req, string $code): Response
    {
        $poll = $this->pollByCode($code);
        $device = $this->device($req);
        $out = ['status' => $poll['status'], 'question' => null, 'answered' => 0, 'count' => count(PollService::questions($poll))];
        if ($poll['status'] === 'open') {
            $out['question'] = PollService::publicQuestion($poll);
            $out['answered'] = (int) Database::value(
                'SELECT COUNT(*) FROM poll_votes WHERE poll_id = ? AND question_index = ? AND device_hash = ?',
                [$poll['id'], (int) $poll['current_question'], PollService::deviceHash((int) $poll['id'], $device)]
            );
        }
        return Response::json($out);
    }

    public function vote(Request $req, string $code): Response
    {
        $device = $this->device($req);
        if (!VoteLimiter::allow($device, $req->ip())) {
            throw new HttpException(429, 'Zu viele Versuche. Warte kurz und versuch es dann noch einmal.');
        }
        $poll = $this->pollByCode($code);
        $answered = PollService::vote($poll, (int) $req->input('question', -1), $req->input('answer'), PollService::deviceHash((int) $poll['id'], $device));
        return Response::json(['ok' => true, 'answered' => $answered]);
    }

    private function pollByCode(string $code): array
    {
        if (!preg_match('/^\d{6}$/', $code)) {
            throw new HttpException(404, 'Diesen Code gibt es nicht. Prüfe die Ziffern.');
        }
        $poll = Database::one('SELECT * FROM polls WHERE join_code = ?', [$code]);
        if ($poll === null) {
            throw new HttpException(404, 'Diesen Code gibt es nicht. Prüfe die Ziffern.');
        }
        return $poll;
    }

    /** Gerätekennung: zuerst aus der Sitzung, sonst aus dem Header (und dann in der Sitzung merken). */
    private function device(Request $req): string
    {
        $fromSession = Session::get('vote_device');
        if (is_string($fromSession) && $fromSession !== '') {
            return $fromSession;
        }
        $h = (string) $req->header('X-CN-Device');
        if (!preg_match('/^[A-Za-z0-9_-]{16,64}$/', $h)) {
            throw new HttpException(400, 'Bitte lade die Seite neu.');
        }
        Session::set('vote_device', $h);
        return $h;
    }
}
