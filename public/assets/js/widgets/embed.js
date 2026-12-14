// Einbetten: iframe nur für Domains auf der Admin-Whitelist (Standard: leer = Widget nicht verfügbar).
// Die CSP (frame-src) lässt ohnehin nur diese Domains zu; hier zusätzlich eine verständliche Meldung.

import { el, icon } from '../core/ui.js';
import { safeUrl } from './link.js';
import { maximizer } from './common.js';

export function embedWhitelist() {
    return (document.querySelector('meta[name="cn-embed"]')?.content ?? '').split(/\s+/).filter(Boolean);
}

function allowed(url) {
    const u = safeUrl(url);
    if (!u || !u.startsWith('https:')) return null;
    const host = new URL(u).hostname.toLowerCase();
    // Genau die eingetragene Domain (wie die CSP frame-src), keine Subdomains
    return embedWhitelist().includes(host) ? u : null;
}

export default {
    type: 'embed',
    label: 'Einbetten',
    icon: 'square-function',
    size: { w: 56, h: 64 },
    available: () => embedWhitelist().length > 0,
    defaults: () => ({ url: '' }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('div', { class: 'embed-w' });
        body.append(wrap);
        let frame = null;
        // Vollbild beim Präsentieren (CSS-Vergrößerung auf die Tafel, siehe maximizer)
        const max = ctx.editing ? null : maximizer(body);
        if (max) { max.button.hidden = true; body.append(max.button); }

        function draw() {
            const url = allowed(cfg.url);
            if (!url) {
                frame = null;
                if (max) { max.shrink(); max.button.hidden = true; }
                const list = embedWhitelist();
                wrap.replaceChildren(el('div', { class: 'rn-empty' },
                    !cfg.url ? (ctx.editing ? 'Adresse in den Einstellungen eintragen' : 'Nichts eingebettet')
                        : list.length ? `Diese Seite darf nicht eingebettet werden. Erlaubt: ${list.join(', ')}` : 'Einbetten ist auf diesem Server ausgeschaltet.'));
                return;
            }
            if (frame?.src === url) return;
            frame = el('iframe', {
                class: 'embed-frame', src: url, loading: 'lazy', referrerpolicy: 'no-referrer',
                sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups',
                allow: 'fullscreen', title: 'Eingebettete Seite',
            });
            // Im Editor nicht bedienbar, damit Ziehen und Auswählen funktionieren
            if (ctx.editing) frame.classList.add('is-inert');
            wrap.replaceChildren(frame);
            if (max) max.button.hidden = false;
        }

        // Beim Verlassen des Screens wieder klein
        const onLeave = (ev) => { if (ev.target.contains(body)) max?.shrink(); };
        document.addEventListener('cn:screen-leave', onLeave);

        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() { max?.destroy(); document.removeEventListener('cn:screen-leave', onLeave); },
        };
    },

    settings: () => [
        { key: 'url', label: 'Adresse (https)', type: 'text', inputType: 'url', placeholder: 'Adresse einer freigegebenen Seite' },
        { type: 'hint', text: `Erlaubte Domains (legt die Administration fest): ${embedWhitelist().join(', ') || 'keine'}. Die eingebettete Seite lädt Inhalte von diesem Anbieter – das kann Daten an ihn übertragen.` },
    ],

    thumb(c, r, config, colors) {
        c.strokeStyle = colors.fg;
        c.lineWidth = Math.max(1, r.w * 0.01);
        c.strokeRect(r.x + r.w * 0.1, r.y + r.h * 0.15, r.w * 0.8, r.h * 0.7);
        c.fillStyle = colors.accent;
        c.fillRect(r.x + r.w * 0.1, r.y + r.h * 0.15, r.w * 0.8, r.h * 0.1);
    },
};
