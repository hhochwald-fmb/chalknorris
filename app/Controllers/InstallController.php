<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\Csrf;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\Session;
use ChalkNorris\Core\View;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Installer;
use ChalkNorris\Services\Maintenance;

/**
 * Web-Installer: nur erreichbar, solange config/config.php fehlt (siehe public/index.php).
 * Schritte: 1 Voraussetzungen · 2 Datenbank · 3 Adresse und Mail · 4 Admin-Konto → Fertig.
 * Eingaben liegen bis zum Abschluss in der Sitzung; config.php wird erst ganz am Ende geschrieben.
 */
// TODO(Entscheidung): Bis zur Einrichtung kann jeder, der die Adresse kennt, den Installer ausführen
// (wie bei WordPress & Co.). Deshalb in der Anleitung: direkt nach dem Hochladen einrichten.
final class InstallController
{
    public function handle(Request $req): Response
    {
        Session::start($req);
        // Alles außer der Startseite auf den Installer umleiten (statische Assets liefert der Webserver selbst)
        if ($req->path !== '/') {
            return Response::redirect('/');
        }
        $state = Session::get('install', ['step' => 1, 'reached' => 1]);
        $errors = [];

        if ($req->method === 'POST') {
            if (!Csrf::check($req)) {
                $errors['_'] = 'Die Sitzung ist abgelaufen. Bitte noch einmal absenden.';
            } else {
                $result = $this->post($req, $state, $errors);
                if ($result instanceof Response) {
                    return $result;
                }
            }
        } elseif (isset($req->query['step'])) {
            $state['step'] = max(1, min((int) $req->query['step'], (int) $state['reached']));
        }
        Session::set('install', $state);

        return Response::html(View::render('install/index', [
            'title' => 'Einrichtung',
            'state' => $state,
            'step' => (int) $state['step'],
            'errors' => $errors,
            'old' => $req->method === 'POST' ? $req->post : [],
            'requirements' => Installer::requirements(),
            'requirementsMet' => Installer::requirementsMet(),
            'defaultUrl' => ($req->isHttps() ? 'https://' : 'http://') . preg_replace('/[^A-Za-z0-9.:\[\]-]/', '', (string) ($req->server['HTTP_HOST'] ?? 'localhost')),
            'https' => $req->isHttps(),
        ], 'layouts/install'));
    }

    private function post(Request $req, array &$state, array &$errors): ?Response
    {
        $in = static fn (string $k, string $d = ''): string => trim((string) ($req->post[$k] ?? $d));
        $go = static function (int $step) use (&$state): void {
            $state['step'] = $step;
            $state['reached'] = max((int) $state['reached'], $step);
        };

        switch ($in('action')) {
            case 'requirements':
                if (Installer::requirementsMet()) {
                    $go(2);
                }
                return null;

            case 'database':
                $db = ['host' => $in('db_host', 'localhost'), 'port' => (int) $in('db_port', '3306') ?: 3306, 'name' => $in('db_name'), 'user' => $in('db_user'), 'password' => (string) ($req->post['db_password'] ?? '')];
                if ($db['host'] === '' || $db['user'] === '') {
                    $errors['_'] = 'Bitte Server, Datenbankname und Benutzer angeben.';
                    return null;
                }
                $err = Installer::testDatabase($db);
                if ($err !== null) {
                    $errors['_'] = $err;
                    return null;
                }
                $state['db'] = $db;
                $go(3);
                return null;

            case 'site':
                $url = rtrim($in('base_url'), '/');
                $transport = $in('mail_transport') === 'log' ? 'log' : 'smtp';
                $mail = [
                    'transport' => $transport, 'host' => $in('mail_host'), 'port' => (int) $in('mail_port', '587') ?: 587,
                    'encryption' => $in('mail_encryption', 'tls'), 'username' => $in('mail_username'),
                    'password' => (string) ($req->post['mail_password'] ?? ''), 'from' => $in('mail_from'), 'from_name' => $in('mail_from_name', 'ChalkNorris'),
                ];
                if (!preg_match('~^https?://[^/\s?#]+(/[^\s?#]*)?$~', $url)) {
                    $errors['base_url'] = 'Bitte die vollständige Adresse angeben, z. B. https://tafel.meine-schule.de';
                }
                if ($transport === 'smtp' && ($mail['host'] === '' || !filter_var($mail['from'], FILTER_VALIDATE_EMAIL))) {
                    $errors['mail'] = 'Für den Mailversand Server und Absenderadresse angeben – oder „Später einrichten“ wählen.';
                }
                if ($errors) {
                    return null;
                }
                $state['base_url'] = $url;
                $state['mail'] = $mail;
                $go(4);
                return null;

            case 'admin':
                if (empty($state['db']) || empty($state['base_url'])) {
                    $state['step'] = 1;
                    return null;
                }
                $name = $in('name');
                $email = AccountService::normalizeEmail($in('email'));
                $pw = (string) ($req->post['password'] ?? '');
                if (mb_strlen($name) < 2) {
                    $errors['name'] = 'Bitte deinen Namen angeben.';
                }
                if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
                    $errors['email'] = 'Bitte eine gültige E-Mail-Adresse angeben.';
                }
                if (mb_strlen($pw) < AccountService::MIN_PASSWORD) {
                    $errors['password'] = 'Mindestens ' . AccountService::MIN_PASSWORD . ' Zeichen.';
                } elseif ($pw !== (string) ($req->post['password2'] ?? '')) {
                    $errors['password2'] = 'Die Passwörter stimmen nicht überein.';
                }
                if ($errors) {
                    return null;
                }
                $config = Installer::buildConfig($state['db'], $state['mail'] ?? ['transport' => 'log'], (string) $state['base_url']);
                try {
                    Installer::install($config, $name, $email, $pw, 'installer');
                } catch (\Throwable $e) {
                    error_log((string) $e);
                    $errors['_'] = 'Die Einrichtung ist fehlgeschlagen: ' . $e->getMessage();
                    return null;
                }
                Session::destroy();
                return Response::html(View::render('install/done', [
                    'title' => 'Eingerichtet',
                    'baseUrl' => $config['base_url'],
                    'cronUrl' => $config['base_url'] . '/cron/' . Maintenance::cronToken(),
                    'cronLine' => '15 3 * * *  php ' . CN_ROOT . '/bin/cleanup.php',
                    'https' => str_starts_with($config['base_url'], 'https://'),
                ], 'layouts/install'));
        }
        return null;
    }
}
