<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\Maintenance;
use ChalkNorris\Services\Settings;

/** Web-Cron für Hoster ohne echten Cronjob: GET /cron/<token> startet die tägliche Bereinigung. */
final class CronController
{
    public function run(Request $req, string $token): Response
    {
        $expected = Settings::get('cron_token');
        if ($expected === '' || !hash_equals($expected, $token)) {
            throw new HttpException(404, 'Seite nicht gefunden.');
        }
        // Höchstens einmal pro Stunde, auch wenn die Adresse öfter aufgerufen wird
        $ran = Maintenance::runIfDue(3600);
        return new Response($ran ? "OK: Bereinigung ausgeführt\n" : "OK: Bereinigung lief in der letzten Stunde bereits\n", 200, [
            'Content-Type' => 'text/plain; charset=utf-8',
            'Cache-Control' => 'no-store',
        ]);
    }
}
