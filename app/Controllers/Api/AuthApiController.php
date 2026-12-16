<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\DeviceLogin;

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
        $next = Request::safeNext($req->str('next', 300));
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

    /** Frisches CSRF-Token für eine noch offene Seite, deren Sitzung neu aufgebaut wurde (nur gleiche Herkunft lesbar). */
    public function csrf(Request $req): Response
    {
        return Response::json(['csrf' => \ChalkNorris\Core\Csrf::token()]);
    }

    public function me(Request $req): Response
    {
        $u = Auth::user();
        return Response::json(['id' => (int) $u['id'], 'name' => $u['name'], 'email' => $u['email'], 'role' => $u['role']]);
    }

    // ---------------------------------------------------------------- Anmeldung per Handy

    /** Display: QR-Code anfordern. */
    public function pairStart(Request $req): Response
    {
        return Response::json(DeviceLogin::create($req));
    }

    /** Display: schon bestätigt? */
    public function pairPoll(Request $req): Response
    {
        $status = DeviceLogin::poll($req);
        $next = Request::safeNext($req->str('next', 300));
        return Response::json(['status' => $status] + ($status === 'ok' ? ['redirect' => $next] : []));
    }

    /** Handy: Display anmelden. */
    public function pairApprove(Request $req): Response
    {
        DeviceLogin::approve($req->str('token', 100), (int) Auth::id(), (bool) $req->input('remember', false));
        return Response::json(['ok' => true, 'message' => 'Erledigt! Das Display meldet sich in wenigen Sekunden an. Denk daran, dich dort am Ende der Stunde abzumelden.']);
    }

    /** Handy: Anfrage ablehnen (z. B. Code passt nicht). */
    public function pairReject(Request $req): Response
    {
        DeviceLogin::reject($req->str('token', 100));
        return Response::json(['ok' => true, 'message' => 'Abgelehnt. Das Display wird nicht angemeldet.']);
    }
}
