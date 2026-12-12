<?php
declare(strict_types=1);

// Legt beim Setup den ersten Admin an (oder macht ein bestehendes Konto zum aktiven Admin).
// Aufruf interaktiv:  php bin/create-admin.php
// oder:               php bin/create-admin.php --name="Vorname Nachname" --email=admin@schule.de --password=...

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Services\AccountService;

if (PHP_SAPI !== 'cli') {
    exit("Nur über die Kommandozeile.\n");
}

$opts = getopt('', ['name:', 'email:', 'password:']);

function ask(string $label, bool $hidden = false): string
{
    echo $label . ': ';
    if ($hidden && DIRECTORY_SEPARATOR === '/' && posix_isatty(STDIN)) {
        shell_exec('stty -echo');
        $v = trim((string) fgets(STDIN));
        shell_exec('stty echo');
        echo "\n";
        return $v;
    }
    return trim((string) fgets(STDIN));
}

$name = $opts['name'] ?? ask('Name');
$email = AccountService::normalizeEmail($opts['email'] ?? ask('E-Mail'));
$password = $opts['password'] ?? ask('Passwort (mind. 12 Zeichen)', true);

if (mb_strlen(trim($name)) < 2 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    fwrite(STDERR, "Name oder E-Mail ungültig.\n");
    exit(1);
}
if (mb_strlen($password) < AccountService::MIN_PASSWORD) {
    fwrite(STDERR, "Das Passwort muss mindestens " . AccountService::MIN_PASSWORD . " Zeichen lang sein.\n");
    exit(1);
}

echo AccountService::ensureAdmin($name, $email, $password, 'cli')
    ? "Admin $email angelegt.\n"
    : "Bestehendes Konto $email ist jetzt aktiver Admin.\n";
