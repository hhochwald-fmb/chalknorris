<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Auth;

final class AuthApiController
{
    public function register(Request $req): Response
    {
        AccountService::register(
            $req->str('name', 200),
            $req->str('email', 200),
            (string) $req->input('password', ''),
            (bool) $req->input('privacy', false),
            $req->ip()
        );
        return Response::json(['ok' => true, 'redirect' => '/registered'], 201);
    }

    public function verify(Request $req): Response
    {
        $user = AccountService::verifyEmail($req->str('token', 100));
        return Response::json([
            'ok' => true,
            'status' => $user['status'],
            'message' => $user['status'] === 'active'
                ? 'Deine Adresse ist bestätigt. Du kannst dich anmelden.'
                : 'Danke! Deine Adresse ist bestätigt. Sobald die Administration dein Konto freigeschaltet hat, bekommst du eine Mail.',
        ]);
    }

    public function login(Request $req): Response
    {
        $user = AccountService::attemptLogin($req->str('email', 200), (string) $req->input('password', ''), $req->ip());
        Auth::login($user, $req, (bool) $req->input('remember', false));
        $next = $req->str('next', 300);
        if (!preg_match('#^/(?!/)[\w/\-]*$#', $next)) {
            $next = '/';
        }
        return Response::json(['ok' => true, 'redirect' => $next, 'csrf' => \ChalkNorris\Core\Csrf::token()]);
    }

    public function logout(Request $req): Response
    {
        Auth::logout($req);
        return Response::json(['ok' => true, 'redirect' => '/login']);
    }

    public function forgot(Request $req): Response
    {
        AccountService::requestReset($req->str('email', 200), $req->ip());
        return Response::json(['ok' => true, 'message' => 'Falls ein Konto mit dieser Adresse existiert, haben wir dir einen Link geschickt.']);
    }

    public function reset(Request $req): Response
    {
        AccountService::resetPassword($req->str('token', 100), (string) $req->input('password', ''));
        return Response::json(['ok' => true, 'message' => 'Dein Passwort wurde geändert. Du kannst dich jetzt anmelden.', 'redirect' => '/login']);
    }

    public function me(Request $req): Response
    {
        $u = Auth::user();
        return Response::json(['id' => (int) $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role']]);
    }
}
