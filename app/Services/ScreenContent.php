<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/** Prüft und normalisiert Screen-Inhalte (Widgets) und Hintergründe, bevor sie gespeichert werden. */
final class ScreenContent
{
    public const MAX_WIDGETS = 150;
    public const MAX_BYTES = 512 * 1024;

    public static function emptyContent(): array
    {
        return ['theme' => 'light', 'widgets' => []];
    }

    public static function defaultBackground(): array
    {
        return ['type' => 'preset', 'value' => 'chalkboard'];
    }

    public static function normalizeContent(mixed $content): array
    {
        if (!is_array($content)) {
            throw new HttpException(422, 'Ungültiger Screen-Inhalt.');
        }
        $theme = is_string($content['theme'] ?? null) && preg_match('/^[a-z-]{1,20}$/', $content['theme']) ? $content['theme'] : 'light';
        $widgets = [];
        $seen = [];
        foreach (array_slice(is_array($content['widgets'] ?? null) ? $content['widgets'] : [], 0, self::MAX_WIDGETS) as $w) {
            if (!is_array($w) || !is_string($w['type'] ?? null) || !preg_match('/^[a-z0-9-]{2,30}$/', $w['type'])) {
                continue;
            }
            $uid = is_string($w['uid'] ?? null) && preg_match('/^[A-Za-z0-9_-]{4,40}$/', $w['uid']) ? $w['uid'] : bin2hex(random_bytes(6));
            if (isset($seen[$uid])) {
                $uid = bin2hex(random_bytes(6));
            }
            $seen[$uid] = true;
            $widgets[] = [
                'uid' => $uid,
                'type' => $w['type'],
                'x' => self::num($w['x'] ?? 10, -50, 100),
                'y' => self::num($w['y'] ?? 10, -50, 100),
                'w' => self::num($w['w'] ?? 20, 2, 100),
                'h' => self::num($w['h'] ?? 20, 2, 100),
                'z' => (int) self::num($w['z'] ?? 1, 0, 100000),
                'locked' => (bool) ($w['locked'] ?? false),
                'config' => self::cleanConfig(is_array($w['config'] ?? null) ? $w['config'] : []),
            ];
            $look = self::look($w['look'] ?? null);
            if ($look !== null) {
                $widgets[count($widgets) - 1]['look'] = $look;
            }
        }
        $out = ['theme' => $theme, 'widgets' => $widgets];
        if (strlen((string) json_encode($out)) > self::MAX_BYTES) {
            throw new HttpException(413, 'Der Screen ist zu groß. Entferne einige Widgets oder kürze Texte.');
        }
        return $out;
    }

    /** Aussehen pro Widget (siehe public/assets/js/screen/looks.js); null = Standard. */
    private static function look(mixed $look): ?array
    {
        if (!is_array($look)) {
            return null;
        }
        $style = in_array($look['style'] ?? '', ['card', 'flat', 'outline', 'note', 'chalk', 'clear', 'soft', 'glass', 'gradient', 'bar', 'top', 'pop', 'frame', 'paper', 'dots', 'grid', 'lines', 'shapes', 'arc'], true) ? $look['style'] : 'auto';
        $color = in_array($look['color'] ?? '', ['yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'teal', 'green', 'gray', 'dark'], true) ? $look['color'] : '';
        return $style === 'auto' && $color === '' ? null : ['style' => $style, 'color' => $color];
    }

    private static function num(mixed $v, float $min, float $max): float
    {
        $f = is_numeric($v) ? (float) $v : $min;
        return round(max($min, min($max, $f)), 3);
    }

    /** Konfiguration rekursiv übernehmen; Schlüssel „html“ werden per Whitelist bereinigt. */
    private static function cleanConfig(array $config, int $depth = 0): array
    {
        if ($depth > 6) {
            return [];
        }
        $out = [];
        foreach ($config as $key => $value) {
            if (is_string($key) && !preg_match('/^[A-Za-z0-9_]{1,40}$/', $key)) {
                continue;
            }
            if (is_array($value)) {
                $out[$key] = self::cleanConfig($value, $depth + 1);
            } elseif (is_string($value)) {
                $out[$key] = ($key === 'html' || (is_string($key) && str_ends_with($key, 'Html')))
                    ? HtmlSanitizer::clean($value)
                    : mb_substr($value, 0, 20000);
            } elseif (is_int($value) || is_float($value) || is_bool($value) || $value === null) {
                $out[$key] = $value;
            }
        }
        return $out;
    }

    /** Bewegungen über dem Hintergrund (gezeichnet im Browser, siehe public/assets/js/screen/motion.js) */
    public const MOTIONS = ['snow', 'xmas', 'stars', 'bubbles', 'leaves', 'fireflies'];

    public static function normalizeBackground(mixed $bg, int $userId): array
    {
        $out = self::normalizeBaseBackground($bg, $userId);
        if (is_array($bg) && in_array($bg['fx'] ?? null, self::MOTIONS, true)) {
            $out['fx'] = $bg['fx'];
        }
        return $out;
    }

    private static function normalizeBaseBackground(mixed $bg, int $userId): array
    {
        if (!is_array($bg)) {
            return self::defaultBackground();
        }
        $type = $bg['type'] ?? '';
        $value = is_string($bg['value'] ?? null) ? $bg['value'] : '';
        switch ($type) {
            case 'color':
                return preg_match('/^#[0-9a-f]{6}$/i', $value) ? ['type' => 'color', 'value' => strtolower($value)] : self::defaultBackground();
            case 'gradient':
            case 'preset':
                return preg_match('/^[a-z0-9-]{1,30}$/', $value) ? ['type' => $type, 'value' => $value] : self::defaultBackground();
            case 'abstract':
                // Abstraktes Muster aus zwei Farben (gezeichnet im Browser, siehe public/assets/js/screen/abstract.js)
                $hex = static fn ($c, $d) => is_string($c) && preg_match('/^#[0-9a-f]{6}$/i', $c) ? strtolower($c) : $d;
                return preg_match('/^[a-z0-9-]{1,30}$/', $value)
                    ? ['type' => 'abstract', 'value' => $value, 'c1' => $hex($bg['c1'] ?? null, '#4facfe'), 'c2' => $hex($bg['c2'] ?? null, '#1e3c72')]
                    : self::defaultBackground();
            case 'image':
                $mediaId = (int) ($bg['mediaId'] ?? 0);
                $ok = Database::value("SELECT id FROM media WHERE id = ? AND user_id = ? AND type = 'image'", [$mediaId, $userId]);
                if ($ok === null) {
                    return self::defaultBackground();
                }
                $fit = in_array($bg['fit'] ?? 'cover', ['cover', 'contain'], true) ? $bg['fit'] : 'cover';
                return ['type' => 'image', 'mediaId' => $mediaId, 'fit' => $fit];
            default:
                return self::defaultBackground();
        }
    }

    /** Text für die Suche: Inhalte aus Text-Widgets und Titel/Beschriftungen. */
    public static function searchText(array $content): string
    {
        $parts = [];
        $collect = static function ($value, $key) use (&$parts, &$collect): void {
            if (is_array($value)) {
                array_walk($value, $collect);
            } elseif (is_string($value) && in_array($key, ['html', 'text', 'title', 'label', 'question', 'url', 'caption'], true)) {
                $parts[] = trim(html_entity_decode(strip_tags(str_replace(['<br>', '</p>', '</div>', '</li>'], ' ', $value))));
            }
        };
        foreach ($content['widgets'] ?? [] as $w) {
            $collect($w['config'] ?? [], 'config');
        }
        return mb_substr(implode(' ', array_filter($parts)), 0, 20000);
    }
}
