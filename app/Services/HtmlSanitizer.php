<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

/**
 * Whitelist-Bereinigung für Rich Text aus dem Text-Widget.
 * Erlaubt nur einfache Formatierung; Farben/Größen ausschließlich als Klassen aus einer festen Palette
 * (Inline-Styles wären wegen der CSP ohnehin wirkungslos).
 */
final class HtmlSanitizer
{
    private const TAGS = ['b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'br', 'p', 'div', 'span', 'sub', 'sup', 'h2', 'h3'];
    private const DROP = ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'link', 'meta', 'img', 'video', 'audio', 'form', 'input', 'button', 'textarea', 'select'];
    private const CLASS_RE = '/^(tc|hl|fs|ta|ff|fz)-[a-z0-9]{1,12}$/';
    // Zusätzlich an <span>: ic-<name> = Icon aus dem lokalen Sprite (das SVG ergänzt erst der Browser)

    public static function clean(string $html, int $maxLen = 50000): string
    {
        $html = mb_substr($html, 0, $maxLen);
        if (trim($html) === '') {
            return '';
        }
        $doc = new \DOMDocument();
        $prev = libxml_use_internal_errors(true);
        $doc->loadHTML('<?xml encoding="UTF-8"><div id="__root">' . $html . '</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD | LIBXML_NONET);
        libxml_clear_errors();
        libxml_use_internal_errors($prev);

        $root = $doc->getElementById('__root');
        if ($root === null) {
            return '';
        }
        self::walk($root);
        $out = '';
        foreach ($root->childNodes as $child) {
            $out .= $doc->saveHTML($child);
        }
        return $out;
    }

    private static function walk(\DOMNode $node): void
    {
        // Rückwärts, weil Knoten ersetzt/entfernt werden
        for ($i = $node->childNodes->length - 1; $i >= 0; $i--) {
            $child = $node->childNodes->item($i);
            if ($child instanceof \DOMText) {
                continue;
            }
            if (!$child instanceof \DOMElement) {
                $node->removeChild($child);
                continue;
            }
            $tag = strtolower($child->tagName);
            if (in_array($tag, self::DROP, true)) {
                $node->removeChild($child);
                continue;
            }
            self::walk($child);
            if (!in_array($tag, self::TAGS, true)) {
                // Unbekanntes Element auspacken, Inhalt behalten
                while ($child->firstChild) {
                    $node->insertBefore($child->firstChild, $child);
                }
                $node->removeChild($child);
                continue;
            }
            $classes = [];
            foreach (preg_split('/\s+/', $child->getAttribute('class')) ?: [] as $c) {
                if (preg_match(self::CLASS_RE, $c) || ($tag === 'span' && preg_match('/^ic-[a-z0-9-]{1,40}$/', $c))) {
                    $classes[] = $c;
                }
            }
            while ($child->attributes->length > 0) {
                $child->removeAttribute($child->attributes->item(0)->nodeName);
            }
            if ($classes) {
                $child->setAttribute('class', implode(' ', $classes));
            }
        }
    }
}
