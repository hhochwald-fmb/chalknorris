<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\View;
use ChalkNorris\Services\Access;
use ChalkNorris\Services\Auth;

final class LibraryController
{
    public function index(Request $req): Response
    {
        if (Auth::user() === null) {
            return Response::redirect($req->loginUrl());
        }
        return View::page('library/index', [
            'title' => 'Bibliothek',
            'user' => Auth::user(),
            'scripts' => ['pages/library.js'],
        ]);
    }

    public function editor(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        if ($deck['permission'] === 'view') {
            // Nur-Ansehen-Freigabe: statt Editor direkt präsentieren
            return Response::redirect('/present/' . (int) $deck['id']);
        }
        return Response::html(View::render('editor/index', [
            'title' => $deck['title'],
            'deckId' => (int) $deck['id'],
            'user' => Auth::user(),
            'scripts' => ['editor/main.js'],
        ], 'layouts/bare'));
    }

    /** Fernbedienung fürs Handy: steuert ein Display, das diesen Ablauf präsentiert. */
    public function remote(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        return Response::html(View::render('present/remote', [
            'title' => 'Fernbedienung · ' . $deck['title'],
            'deckId' => (int) $deck['id'],
            'user' => Auth::user(),
            'scripts' => ['pages/remote.js'],
            'styles' => ['css/remote.css'],
        ], 'layouts/bare'));
    }

    /** Präsentieren eines Ablaufs (Vollbild, gesteuert vom PlaybackController). */
    public function present(Request $req, string $id): Response
    {
        $deck = Access::deck((int) $id, false, 'view');
        return Response::html(View::render('present/index', [
            'title' => $deck['title'],
            'deckId' => (int) $deck['id'],
            'user' => Auth::user(),
            'scripts' => ['pages/present.js'],
            'styles' => ['css/present.css'],
        ], 'layouts/bare'));
    }
}
