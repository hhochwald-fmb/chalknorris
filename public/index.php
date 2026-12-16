<?php
declare(strict_types=1);

// Front-Controller: alle Anfragen außer statischen Assets landen hier.

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Core\Config;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\Router;
use ChalkNorris\Core\SecurityHeaders;
use ChalkNorris\Core\Session;
use ChalkNorris\Core\View;
use ChalkNorris\Services\Auth;

$req = Request::fromGlobals();
SecurityHeaders::apply($req);

// Noch nicht eingerichtet: alle Anfragen gehen an den Web-Installer
if (!CN_INSTALLED) {
    (new ChalkNorris\Controllers\InstallController())->handle($req)->send();
    exit;
}

try {
    Session::start($req);
    Auth::restoreFromCookie($req);
    $router = new Router();
    (require CN_ROOT . '/app/routes.php')($router);
    $res = $router->dispatch($req);
} catch (HttpException $e) {
    if ($req->wantsJson()) {
        // code: Apache macht aus dem Status 419 teils 500, der Browser erkennt den Fall daher am Code
        $code = match ($e->status) { 401 => 'login', 419 => 'csrf', default => null };
        $res = Response::json(['error' => $e->getMessage(), 'errors' => (object) $e->errors] + ($code ? ['code' => $code] : []), $e->status);
    } elseif ($e->status === 401) {
        $res = Response::redirect($req->loginUrl());
    } else {
        $res = View::page('pages/error', ['title' => 'Fehler', 'status' => $e->status, 'message' => $e->getMessage()], $e->status);
    }
} catch (\Throwable $e) {
    error_log((string) $e);
    $msg = Config::isDev() ? $e->getMessage() . ' (' . basename($e->getFile()) . ':' . $e->getLine() . ')' : 'Interner Fehler. Bitte versuche es später erneut.';
    $res = $req->wantsJson()
        ? Response::json(['error' => $msg], 500)
        : View::page('pages/error', ['title' => 'Fehler', 'status' => 500, 'message' => $msg], 500);
}

$res->send();

// Tägliche Bereinigung auch ohne Cronjob: nach der Antwort, höchstens einmal pro Tag
if (function_exists('fastcgi_finish_request')) {
    fastcgi_finish_request();
}
try {
    ChalkNorris\Services\Maintenance::runIfDue();
} catch (\Throwable $e) {
    error_log('Automatische Bereinigung fehlgeschlagen: ' . $e->getMessage());
}
