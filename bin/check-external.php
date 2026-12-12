<?php
declare(strict_types=1);

// Prüfung „alles lokal“: sucht in Templates, CSS und JS nach http(s)-URLs außerhalb der eigenen Domain.
// Exit-Code 1 bei Treffern – geeignet für CI und vor jedem Commit.
// Aufruf: php bin/check-external.php

$root = dirname(__DIR__);
$dirs = [$root . '/app/Views', $root . '/public'];
$extensions = ['php', 'html', 'css', 'js', 'mjs', 'svg', 'json'];

// Erlaubt: XML-Namespaces (keine Requests) und die eigene Basis-URL
$allowed = [
    '#^https?://www\.w3\.org/(2000/svg|1999/xlink|1999/xhtml|XML/1998/namespace)#',
];
$configFile = $root . '/config/config.php';
if (is_file($configFile)) {
    $base = (require $configFile)['base_url'] ?? '';
    $host = parse_url((string) $base, PHP_URL_HOST);
    if ($host) {
        $allowed[] = '#^https?://' . preg_quote($host, '#') . '([:/]|$)#';
    }
}
// Videoportale: nur aktiv, wenn der Admin sie freigibt, und erst nach Klick der Lehrkraft geladen
$allowed[] = '#^https://www\.youtube-nocookie\.com/embed/\$\{#';
$allowed[] = '#^https://player\.vimeo\.com/video/\$\{#';
// Platzhalter in Kommentaren/Beispielen
$allowed[] = '#^https?://([a-z0-9-]+\.)*example(-[a-z]+)*\.(de|com|org)#';
$allowed[] = '#^https?://localhost([:/]|$)#';

// Nur in mitgelieferten Bibliotheken (public/assets/vendor): Adressen, die nie geladen werden.
// Jede Ergänzung hier prüfen – es darf nichts dabei sein, das einen Request auslöst.
$vendorAllowed = [
    '#^https?://www\.w3\.org/#',                      // XML-/MathML-Namensräume
    '#^https?://www\.xfa\.org/schema/#',              // PDF.js: XFA-Namensräume
    '#^https?://ns\.adobe\.com/#',                    // PDF.js: XMP/XDP-Namensräume
    '#^https://foo\.bar$#',                            // PDF.js: Dummy-Basis für new URL()
    '#^https?://\$\{[a-z]\}$#',                      // PDF.js: Link-Text zu URL ergänzen (kein Abruf)
    '#^https://github\.com/KaTeX/KaTeX/wiki/#',        // KaTeX: Hinweis in einer Fehlermeldung
];

$hits = [];
foreach ($dirs as $dir) {
    if (!is_dir($dir)) {
        continue;
    }
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS));
    foreach ($it as $file) {
        if (!in_array(strtolower($file->getExtension()), $extensions, true)) {
            continue;
        }
        $lines = file($file->getPathname()) ?: [];
        foreach ($lines as $no => $line) {
            // Kommentare lösen keine Requests aus: reine Kommentarzeilen und Zeilenend-Kommentare (" // …") ignorieren
            if (preg_match('#^\s*(//|/\*|\*|<!--|\#)#', $line)) {
                continue;
            }
            $line = preg_replace('#\s//\s.*$#', '', $line);
            if (!preg_match_all('#https?://[^\s"\'<>)`]+#i', $line, $m)) {
                continue;
            }
            $isVendor = str_contains($file->getPathname(), '/public/assets/vendor/');
            foreach ($m[0] as $url) {
                foreach ($isVendor ? [...$allowed, ...$vendorAllowed] : $allowed as $re) {
                    if (preg_match($re, $url)) {
                        continue 2;
                    }
                }
                $hits[] = sprintf('%s:%d  %s', substr($file->getPathname(), strlen($root) + 1), $no + 1, $url);
            }
        }
    }
}

if ($hits) {
    echo "✗ Externe URLs gefunden (" . count($hits) . "):\n  " . implode("\n  ", $hits) . "\n";
    exit(1);
}
echo "✓ Keine externen Ressourcen gefunden.\n";
