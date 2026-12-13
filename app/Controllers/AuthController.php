<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\View;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeviceLogin;
use ChalkNorris\Services\Settings;
use ChalkNorris\Services\Tokens;

/** HTML-Seiten rund um Anmeldung und Registrierung; die Formulare senden an die JSON-API. */
final class AuthController
{
    private function guestPage(string $view, array $data = []): Response
    {
        if (Auth::user() !== null) {
            return Response::redirect('/');
        }
        return Response::html(View::render($view, $data + ['scripts' => ['pages/auth.js']], 'layouts/auth'));
    }

    public function login(Request $req): Response
    {
        $next = (string) ($req->query['next'] ?? '/');
        // Nur interne Pfade als Weiterleitungsziel
        if (!preg_match('#^/(?!/)[\w/\-]*$#', $next)) {
            $next = '/';
        }
        return $this->guestPage('auth/login', [
            'title' => 'Anmelden', 'next' => $next, 'registrationEnabled' => Settings::bool('registration_enabled'),
        ]);
    }

    /** Handy: Bestätigungsseite für die Anmeldung am Display (nur angemeldet, siehe Route). */
    public function pair(Request $req, string $token): Response
    {
        $row = DeviceLogin::find($token);
        return Response::html(View::render('auth/pair', [
            'title' => 'Display anmelden',
            'token' => $token,
            'code' => $row['code'] ?? null,
            'user' => Auth::user(),
            'scripts' => ['pages/auth.js'],
        ], 'layouts/auth'));
    }

    public function register(Request $req): Response
    {
        return $this->guestPage('auth/register', [
            'title' => 'Registrieren',
            'enabled' => Settings::bool('registration_enabled'),
            'domains' => Settings::list('allowed_email_domains'),
        ]);
    }

    public function registered(Request $req): Response
    {
        return $this->guestPage('auth/message', [
            'title' => 'Fast geschafft',
            'icon' => 'mail',
            'message' => 'Wir haben dir eine Mail mit einem Bestätigungslink geschickt. Bitte klicke ihn innerhalb von 24 Stunden an. Danach prüft die Administration deine Anfrage.',
        ]);
    }

    public function verify(Request $req, string $token): Response
    {
        // Bestätigung erst per Klick (POST), damit Link-Scanner in Mailprogrammen sie nicht auslösen
        $valid = Tokens::find($token, 'verify') !== null;
        return $this->guestPage('auth/verify', ['title' => 'E-Mail bestätigen', 'token' => $token, 'valid' => $valid]);
    }

    public function forgot(Request $req): Response
    {
        return $this->guestPage('auth/forgot', ['title' => 'Passwort vergessen']);
    }

    public function reset(Request $req, string $token): Response
    {
        $valid = Tokens::find($token, 'reset') !== null;
        return $this->guestPage('auth/reset', ['title' => 'Neues Passwort', 'token' => $token, 'valid' => $valid]);
    }

    public function logout(Request $req): Response
    {
        Auth::logout($req);
        return Response::redirect('/login');
    }
}
