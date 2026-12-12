<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\View;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\Settings;

final class PageController
{
    public function privacy(Request $req): Response
    {
        return View::page('pages/legal', [
            'title' => 'Datenschutzerklärung',
            'text' => Settings::get('privacy_text'),
            'placeholder' => 'pages/privacy_template',
        ]);
    }

    public function imprint(Request $req): Response
    {
        return View::page('pages/legal', [
            'title' => 'Impressum',
            'text' => Settings::get('imprint_text'),
            'placeholder' => 'pages/imprint_template',
        ]);
    }

    public function account(Request $req): Response
    {
        return View::page('pages/account', ['title' => 'Mein Konto', 'user' => Auth::user(), 'scripts' => ['pages/account.js']]);
    }
}
