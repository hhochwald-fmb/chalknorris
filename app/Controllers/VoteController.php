<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\View;

/** Schüler-Seite zum Abstimmen (ohne Login). */
final class VoteController
{
    public function page(Request $req, string $code = ''): Response
    {
        return Response::html(View::render('vote/index', [
            'title' => 'Abstimmen',
            'code' => preg_match('/^\d{6}$/', $code) ? $code : '',
            'scripts' => ['pages/vote.js'],
            'styles' => ['css/vote.css'],
        ], 'layouts/bare'));
    }
}
