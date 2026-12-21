<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\HelperService;

/** Helfersystem an der Tafel (Lehrkraft): Sitzung öffnen/schließen, Status umschalten, Stand abfragen. */
final class HelperApiController
{
    /** Datensatz zum Widget anlegen bzw. laden – ohne Namen. */
    public function ensure(Request $req): Response
    {
        $screen = Access::screen((int) $req->input('screen_id', 0), false, 'view');
        return $this->state(HelperService::ensure((int) $screen['id'], (string) $req->input('widget_uid', '')));
    }

    public function show(Request $req, string $id): Response
    {
        $board = Access::helper((int) $id);
        $state = HelperService::state($board);
        if ((string) ($req->query['since'] ?? '') === $state['version']) {
            return Response::json(['unchanged' => true, 'version' => $state['version']]);
        }
        return Response::json($state);
    }

    public function open(Request $req, string $id): Response
    {
        [$mode, $tiles] = $this->parseTiles($req);
        HelperService::open(Access::helper((int) $id), $mode, $tiles);
        return $this->fresh($id);
    }

    /** Kacheln während der Sitzung ändern (Liste oder Gruppenzahl geändert). */
    public function tiles(Request $req, string $id): Response
    {
        [$mode, $tiles] = $this->parseTiles($req);
        HelperService::setTiles(Access::helper((int) $id), $mode, $tiles);
        return $this->fresh($id);
    }

    public function close(Request $req, string $id): Response
    {
        HelperService::close(Access::helper((int) $id));
        return $this->fresh($id);
    }

    public function reset(Request $req, string $id): Response
    {
        HelperService::reset(Access::helper((int) $id));
        return $this->fresh($id);
    }

    public function status(Request $req, string $id): Response
    {
        HelperService::setStatus(Access::helper((int) $id), (string) $req->input('tile', ''), (string) $req->input('status', ''));
        return $this->fresh($id);
    }

    public function name(Request $req, string $id): Response
    {
        HelperService::setName(Access::helper((int) $id), (string) $req->input('tile', ''), $req->input('name'));
        return $this->fresh($id);
    }

    /** Kachel für ein anderes Gerät freigeben. */
    public function release(Request $req, string $id): Response
    {
        HelperService::releaseTile(Access::helper((int) $id), (string) $req->input('tile', ''));
        return $this->fresh($id);
    }

    /** @return array{0:string,1:list<array{id:string,label:string}>} */
    private function parseTiles(Request $req): array
    {
        $mode = HelperService::mode($req->input('mode'));
        return [$mode, HelperService::tiles($mode, $req->input('names'), $req->input('count'))];
    }

    private function fresh(string $id): Response
    {
        return $this->state(Access::helper((int) $id));
    }

    private function state(array $board): Response
    {
        return Response::json(HelperService::state($board));
    }
}
