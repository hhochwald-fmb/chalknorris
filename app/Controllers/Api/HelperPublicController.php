<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\Session;
use ChalkNorris\Services\HelperService;
use ChalkNorris\Services\JoinCode;
use ChalkNorris\Services\VoteLimiter;

/**
 * Helfersystem auf Schülergeräten (ohne Konto). Die zufällige Geräte-ID ordnet ein Gerät seiner Kachel zu
 * (gespeichert nur als HMAC-Hash je Sitzung) und dient der Drosselung.
 * Pflicht-Header X-CN-Device schützt wie beim Abstimmen vor Cross-Site-Formularen.
 */
final class HelperPublicController
{
    public function show(Request $req, string $code): Response
    {
        $board = $this->board($code);
        return Response::json(HelperService::publicView($board, HelperService::deviceHash((int) $board['id'], $this->device($req))));
    }

    /**
     * Eine Aktion je Anfrage: { claim: Kachel } wählen, { release: true } freigeben,
     * { status } bzw. { name } für die eigene Kachel.
     */
    public function update(Request $req, string $code): Response
    {
        $device = $this->device($req);
        if (!VoteLimiter::allow($device, $req->ip())) {
            throw new HttpException(429, 'Zu viele Versuche. Warte kurz und versuch es dann noch einmal.');
        }
        $board = $this->board($code);
        $hash = HelperService::deviceHash((int) $board['id'], $device);
        if ($req->input('claim') !== null) {
            HelperService::claim($board, (string) $req->input('claim'), $hash);
        } elseif ($req->input('release') !== null) {
            HelperService::release($board, $hash);
        } else {
            $tile = HelperService::ownTile($board, $hash);
            if ($tile === null) {
                throw new HttpException(409, 'Wähle zuerst deinen Namen.');
            }
            if ($req->input('status') !== null) {
                HelperService::setStatus($board, $tile, (string) $req->input('status'));
            }
            if ($req->input('name') !== null) {
                HelperService::setName($board, $tile, $req->input('name'));
            }
        }
        $board = Database::one('SELECT * FROM helper_boards WHERE id = ?', [$board['id']]);
        return Response::json(HelperService::publicView($board, $hash));
    }

    private function board(string $code): array
    {
        $board = JoinCode::valid($code) ? Database::one('SELECT * FROM helper_boards WHERE join_code = ?', [$code]) : null;
        if ($board === null) {
            throw new HttpException(404, 'Diesen Code gibt es nicht. Prüfe die Ziffern.');
        }
        $board = HelperService::expire($board);
        if ($board['status'] !== 'open') {
            throw new HttpException(410, 'Das Helfersystem ist beendet.');
        }
        return $board;
    }

    /** Gerätekennung wie beim Abstimmen: Sitzung, sonst Header. */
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
