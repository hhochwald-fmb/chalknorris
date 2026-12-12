<?php
declare(strict_types=1);

// Löschfristen (DSGVO). Täglich per Cronjob ausführen, z. B.:
//   15 3 * * *  php /pfad/zu/chalknorris/bin/cleanup.php >> /pfad/zu/chalknorris/storage/logs/cleanup.log 2>&1
// Ohne Cronjob läuft die Bereinigung automatisch einmal täglich bei der nächsten Seitenanfrage
// oder über die Web-Cron-Adresse aus Administration → Updates.

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Services\Maintenance;

if (PHP_SAPI !== 'cli') {
    exit("Nur über die Kommandozeile.\n");
}

echo date('c') . " Cleanup:\n";
foreach (Maintenance::cleanup() as $label => $n) {
    echo sprintf("  %-40s %d\n", $label, $n);
}
