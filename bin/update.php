<?php
declare(strict_types=1);

// Update über die Kommandozeile.
//   php bin/update.php              Git-Checkout: git pull + Migrationen; sonst neuestes GitHub-Release installieren
//   php bin/update.php --check      nur nachsehen, ob es eine neue Version gibt
//   php bin/update.php --zip=PFAD   heruntergeladenes Release-ZIP installieren
// Vor dem Überschreiben sichert der Updater die Programmdateien in storage/backups (nicht bei git pull:
// dort ist git selbst die Sicherung). Die Datenbank bitte vorher beim Hoster sichern.

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Services\Updater;

if (PHP_SAPI !== 'cli') {
    exit("Nur über die Kommandozeile.\n");
}
if (!CN_INSTALLED) {
    exit("ChalkNorris ist noch nicht eingerichtet: php bin/setup.php\n");
}

$opts = getopt('', ['check', 'zip:']);
$root = CN_ROOT;

/** Migrationen in einem neuen PHP-Prozess, damit der frisch aktualisierte Code gilt. */
function migrate(string $root): int
{
    passthru(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($root . '/bin/migrate.php'), $code);
    return $code;
}

function fail(string $msg): never
{
    fwrite(STDERR, "✗ $msg\n");
    exit(1);
}

echo 'Installiert: ' . CN_VERSION . "\n";

try {
    if (isset($opts['check'])) {
        $info = Updater::checkLatest();
        echo 'Neueste Version: ' . $info['version'] . ($info['newer'] ? " – Update verfügbar.\n" : " – aktuell.\n");
        exit(0);
    }

    if (isset($opts['zip'])) {
        $r = Updater::applyZip((string) $opts['zip']);
        echo "✓ Version {$r['version']} installiert ({$r['files']} Dateien, Sicherung: {$r['backup']}).\n";
        exit(migrate($root));
    }

    if (Updater::isGitCheckout()) {
        $git = 'git -C ' . escapeshellarg($root);
        $dirty = trim((string) shell_exec("$git status --porcelain --untracked-files=no 2>&1"));
        if ($dirty !== '') {
            fail("Im Programmordner gibt es lokale Änderungen – bitte erst committen oder verwerfen:\n$dirty");
        }
        echo "→ git pull --ff-only\n";
        passthru("$git pull --ff-only", $code);
        if ($code !== 0) {
            fail('git pull ist fehlgeschlagen (siehe oben).');
        }
        $code = migrate($root);
        echo 'Jetzt installiert: ' . trim((string) @file_get_contents($root . '/VERSION')) . "\n";
        echo "Hinweis: Dateien gehören jetzt dem Benutzer, der dieses Skript ausgeführt hat – ggf. Rechte für den Webserver prüfen.\n";
        exit($code);
    }

    $info = Updater::checkLatest();
    if (!$info['newer']) {
        echo "Bereits aktuell ({$info['version']}).\n";
        exit(0);
    }
    echo "→ Lade Version {$info['version']} …\n";
    $zip = Updater::downloadLatest();
    try {
        $r = Updater::applyZip($zip);
    } finally {
        @unlink($zip);
    }
    echo "✓ Version {$r['version']} installiert ({$r['files']} Dateien, Sicherung: {$r['backup']}).\n";
    exit(migrate($root));
} catch (\Throwable $e) {
    fail($e->getMessage());
}
