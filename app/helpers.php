<?php
declare(strict_types=1);

use ChalkNorris\Core\Config;
use ChalkNorris\Core\Csrf;

/** HTML-Escaping für Views. */
function e(mixed $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Absolute URL zur eigenen Instanz. */
function url(string $path = '/'): string
{
    return rtrim((string) Config::get('base_url', ''), '/') . '/' . ltrim($path, '/');
}

/** Asset-Pfad mit Cache-Busting über Dateizeitstempel. */
/**
 * Version aller JS-Module (jüngste Änderungszeit unter assets/js und assets/vendor).
 * Module importieren einander relativ; steckt die Version im Pfad (/assets/v123/js/…),
 * bekommen auch alle importierten Module automatisch neue URLs. Ein ?v= am Einstiegsskript reicht dafür nicht.
 */
function js_version(): string
{
    static $v = null;
    if ($v === null) {
        $max = 0;
        foreach (['js', 'vendor'] as $dir) {
            $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(CN_ROOT . '/public/assets/' . $dir, FilesystemIterator::SKIP_DOTS));
            foreach ($it as $f) {
                $max = max($max, $f->getMTime());
            }
        }
        $v = (string) $max;
    }
    return $v;
}

/** URL eines JS-Moduls mit Version im Pfad. */
function module_url(string $path): string
{
    return '/assets/v' . js_version() . '/' . ltrim($path, '/');
}

function asset(string $path): string
{
    $file = CN_ROOT . '/public/assets/' . ltrim($path, '/');
    $v = is_file($file) ? (string) filemtime($file) : '0';
    return '/assets/' . ltrim($path, '/') . '?v=' . $v;
}

/** SVG-Icon aus dem lokalen Sprite. */
function icon(string $name, string $class = 'icon'): string
{
    return '<svg class="' . e($class) . '" aria-hidden="true" focusable="false"><use href="' . e(asset('icons/sprite.svg')) . '#i-' . e($name) . '"></use></svg>';
}

function csrf_field(): string
{
    return '<input type="hidden" name="_csrf" value="' . e(Csrf::token()) . '">';
}

function now(): string
{
    return date('Y-m-d H:i:s');
}

/** Avatar einer Person (Bild, Icon oder Initialen) als HTML; Farben nur über Klassen (CSP). */
function avatar_html(array $user, string $size = 'sm'): string
{
    $a = \ChalkNorris\Services\Avatar::describe($user);
    $cls = 'avatar avatar-' . e($size);
    return match ($a['type']) {
        'img' => '<img class="' . $cls . '" src="' . e($a['url']) . '" alt="" width="64" height="64">',
        'icon' => '<span class="' . $cls . ' avatar-c-' . e($a['color']) . '" aria-hidden="true">' . icon($a['icon']) . '</span>',
        default => '<span class="' . $cls . ' avatar-initials" aria-hidden="true">' . e($a['text']) . '</span>',
    };
}

