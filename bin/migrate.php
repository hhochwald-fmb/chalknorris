<?php
declare(strict_types=1);

// Führt alle noch nicht ausgeführten SQL-Migrationen aus migrations/ in Reihenfolge aus.
// Aufruf: php bin/migrate.php

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Core\Migrator;

if (PHP_SAPI !== 'cli') {
    exit("Nur über die Kommandozeile.\n");
}

$ran = Migrator::run(static function (string $name): void {
    echo "→ $name\n";
});
echo $ran === [] ? "Datenbank ist aktuell.\n" : count($ran) . " Migration(en) ausgeführt.\n";
