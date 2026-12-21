<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\View;

/** Schüler-Seite (ohne Login): Abstimmen oder Helfersystem – je nachdem, wozu der Code gehört. */
final class VoteController
{
    public function page(Request $req, string $code = ''): Response
    {
        $code = preg_match('/^\d{6}$/', $code) ? $code : '';
        if ($code !== '' && Database::value('SELECT 1 FROM helper_boards WHERE join_code = ?', [$code]) !== null) {
            return Response::html(View::render('vote/helper', [
                'title' => 'Helfersystem',
                'code' => $code,
                'scripts' => ['pages/helper.js'],
                'styles' => ['css/vote.css'],
            ], 'layouts/bare'));
        }
        return Response::html(View::render('vote/index', [
            'title' => 'Abstimmen',
            'code' => $code,
            'scripts' => ['pages/vote.js'],
            'styles' => ['css/vote.css'],
        ], 'layouts/bare'));
    }
}
