<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

use ChalkNorris\Services\Settings;

/** Strenge Sicherheits-Header inkl. CSP – nur eigene Domain. */
final class SecurityHeaders
{
    public static function apply(Request $req): void
    {
        $frameSrc = "'self'";
        $mediaSrc = "'self' blob:";
        try {
            // Einbettungen nur für Domains auf der Admin-Whitelist
            foreach (Settings::domains('embed_whitelist') as $domain) {
                $frameSrc .= ' https://' . $domain;
            }
            // Videoportale (erst nach Klick geladen) und eigene Videoserver für Direktlinks
            if (Settings::get('video_youtube') === '1') {
                $frameSrc .= ' https://www.youtube-nocookie.com';
            }
            if (Settings::get('video_vimeo') === '1') {
                $frameSrc .= ' https://player.vimeo.com';
            }
            if (Settings::get('video_any_https') === '1') {
                $mediaSrc .= ' https:';
            } else {
                foreach (Settings::domains('video_hosts') as $domain) {
                    $mediaSrc .= ' https://' . $domain;
                }
            }
        } catch (\Throwable) {
            // DB noch nicht bereit (z. B. vor der Migration) – Standard-CSP genügt
        }

        $csp = implode('; ', [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self'",
            "img-src 'self' data: blob:",
            "media-src $mediaSrc",
            "font-src 'self'",
            "connect-src 'self'",
            "frame-src $frameSrc",
            "worker-src 'self' blob:",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'self'",
        ]);
        header('Content-Security-Policy: ' . $csp);
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: same-origin');
        header('X-Frame-Options: SAMEORIGIN');
        header('Permissions-Policy: microphone=(self), camera=(self), geolocation=(), payment=(), usb=()');
        header('Cross-Origin-Opener-Policy: same-origin');
        if ($req->isHttps()) {
            header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
        }
    }
}
