<?php
declare(strict_types=1);

// Baut das Installations- und Update-Paket chalknorris-<version>.zip aus dem Arbeitsverzeichnis.
// Aufruf: php bin/build-release.php [Zielordner]   (Standard: storage/tmp)
// Das ZIP an ein GitHub-Release hängen; der Updater bevorzugt dieses Asset vor dem Quellcode-ZIP.

require dirname(__DIR__) . '/app/bootstrap.php';

use ChalkNorris\Services\Updater;

if (PHP_SAPI !== 'cli') {
    exit("Nur über die Kommandozeile.\n");
}

$outDir = rtrim($argv[1] ?? CN_ROOT . '/storage/tmp', '/');
$prefix = 'chalknorris-' . CN_VERSION . '/';
$target = $outDir . '/chalknorris-' . CN_VERSION . '.zip';

$zip = new ZipArchive();
if ($zip->open($target, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
    fwrite(STDERR, "Kann $target nicht anlegen.\n");
    exit(1);
}

$count = 0;
$it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(CN_ROOT, FilesystemIterator::SKIP_DOTS));
foreach ($it as $file) {
    $rel = substr((string) $file, strlen(CN_ROOT) + 1);
    if (basename($rel) === '.DS_Store') {
        continue;
    }
    // Programmdateien wie beim Update, dazu das leere Gerüst von storage/ für Neuinstallationen
    $skeleton = (bool) preg_match('#^storage/[a-z]+/\.gitkeep$#', $rel) || in_array($rel, ['.htaccess', 'storage/.htaccess', 'config/.htaccess'], true);
    if (Updater::allowed($rel) || $skeleton) {
        $zip->addFile((string) $file, $prefix . $rel);
        $count++;
    }
}
$zip->close();
printf("%s (%d Dateien, %.1f MB)\n", $target, $count, filesize($target) / 1048576);
