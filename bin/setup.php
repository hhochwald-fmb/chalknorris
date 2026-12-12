<?php
declare(strict_types=1);

// Einrichtung über die Kommandozeile (eigener Server mit SSH). Gleiche Schritte wie der Web-Installer:
// Voraussetzungen → Datenbank → Adresse und Mail → Admin-Konto → config/config.php schreiben.
// Aufruf: php bin/setup.php

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Installer;
use ChalkNorris\Services\Maintenance;

if (PHP_SAPI !== 'cli') {
    exit("Nur über die Kommandozeile.\n");
}
if (CN_INSTALLED) {
    exit("ChalkNorris ist bereits eingerichtet (config/config.php existiert).\nFür Updates: php bin/update.php\n");
}

function ask(string $label, string $default = '', bool $hidden = false): string
{
    echo $label . ($default !== '' ? " [$default]" : '') . ': ';
    $tty = DIRECTORY_SEPARATOR === '/' && function_exists('posix_isatty') && posix_isatty(STDIN);
    if ($hidden && $tty) {
        shell_exec('stty -echo');
    }
    $v = trim((string) fgets(STDIN));
    if ($hidden && $tty) {
        shell_exec('stty echo');
        echo "\n";
    }
    return $v === '' ? $default : $v;
}

echo "ChalkNorris " . CN_VERSION . " – Einrichtung\n\n1. Voraussetzungen\n";
foreach (Installer::requirements() as $c) {
    echo ($c['ok'] ? '  ✓ ' : ($c['required'] ? '  ✗ ' : '  ! ')) . $c['label'] . ($c['ok'] ? '' : " – {$c['hint']}") . "\n";
}
if (!Installer::requirementsMet()) {
    fwrite(STDERR, "\nBitte die mit ✗ markierten Punkte beheben und erneut starten.\n");
    exit(1);
}

echo "\n2. Datenbank (MySQL 8 / MariaDB 10.6)\n";
while (true) {
    $db = [
        'host' => ask('   Server', 'localhost'),
        'port' => (int) ask('   Port', '3306'),
        'name' => ask('   Datenbankname', 'chalknorris'),
        'user' => ask('   Benutzer', 'chalknorris'),
        'password' => ask('   Passwort', '', true),
    ];
    $err = Installer::testDatabase($db);
    if ($err === null) {
        echo "   ✓ Verbindung klappt.\n";
        break;
    }
    echo "   ✗ $err\n";
}

echo "\n3. Adresse und Mail\n";
do {
    $url = rtrim(ask('   Adresse von ChalkNorris (z. B. https://tafel.meine-schule.de)'), '/');
} while (!preg_match('~^https?://[^/\s?#]+(/[^\s?#]*)?$~', $url));
$mail = ['transport' => 'log'];
if (strtolower(ask('   Mails jetzt per SMTP einrichten? (j/n)', 'j')) !== 'n') {
    $mail = [
        'transport' => 'smtp',
        'host' => ask('   SMTP-Server'),
        'port' => (int) ask('   SMTP-Port', '587'),
        'encryption' => ask('   Verschlüsselung (tls/ssl/leer)', 'tls'),
        'username' => ask('   SMTP-Benutzer'),
        'password' => ask('   SMTP-Passwort', '', true),
        'from' => ask('   Absenderadresse'),
        'from_name' => ask('   Absendername', 'ChalkNorris'),
    ];
} else {
    echo "   Mails werden in storage/logs/mail.log geschrieben (später in config/config.php ändern).\n";
}

echo "\n4. Admin-Konto\n";
$name = ask('   Name');
do {
    $email = AccountService::normalizeEmail(ask('   E-Mail'));
} while (!filter_var($email, FILTER_VALIDATE_EMAIL));
do {
    $pw = ask('   Passwort (mind. ' . AccountService::MIN_PASSWORD . ' Zeichen)', '', true);
    $ok = mb_strlen($pw) >= AccountService::MIN_PASSWORD && $pw === ask('   Passwort wiederholen', '', true);
    if (!$ok) {
        echo "   Zu kurz oder nicht gleich – bitte noch einmal.\n";
    }
} while (!$ok);

$config = Installer::buildConfig($db, $mail, $url);
try {
    Installer::install($config, $name !== '' ? $name : 'Admin', $email, $pw, 'setup');
} catch (\Throwable $e) {
    fwrite(STDERR, "\nEinrichtung fehlgeschlagen: " . $e->getMessage() . "\n");
    exit(1);
}

echo "\n✓ ChalkNorris ist eingerichtet: $url\n\n";
echo "Tägliche Bereinigung (Löschfristen) – läuft auch automatisch, zuverlässiger per Cronjob (crontab -e):\n";
echo '  15 3 * * *  php ' . CN_ROOT . "/bin/cleanup.php >> " . CN_ROOT . "/storage/logs/cleanup.log 2>&1\n";
echo "oder als Web-Cron: $url/cron/" . Maintenance::cronToken() . "\n\n";
echo "Webserver: Dokumentenstamm auf " . CN_ROOT . "/public setzen. Rechte: storage/ und config/ für den Webserver beschreibbar.\n";
