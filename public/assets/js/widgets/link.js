// Hyperlink: Knopf, der einen Link in einem neuen Tab öffnet (nur http/https).

import { el, icon } from '../core/ui.js';

export function safeUrl(value) {
    try {
        const u = new URL(String(value ?? '').trim());
        return ['http:', 'https:'].includes(u.protocol) ? u.href : null;
    } catch {
        return null;
    }
}

export default {
    type: 'link',
    label: 'Hyperlink',
    icon: 'external-link',
    size: { w: 26, h: 16 },
    defaults: () => ({ url: '', label: 'Link öffnen', showUrl: false }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('div', { class: 'link-w' });
        body.append(wrap);

        function draw() {
            const url = safeUrl(cfg.url);
            if (!url) {
                wrap.replaceChildren(el('div', { class: 'rn-empty' }, ctx.editing ? 'Link in den Einstellungen eintragen' : 'Kein Link'));
                return;
            }
            const host = new URL(url).hostname;
            // Im Editor nicht navigieren (Klick wählt das Widget aus)
            const a = ctx.editing
                ? el('span', { class: 'w-btn w-btn-primary link-btn' }, icon('external-link'), cfg.label || host)
                : el('a', { class: 'w-btn w-btn-primary link-btn', href: url, target: '_blank', rel: 'noopener noreferrer' }, icon('external-link'), cfg.label || host);
            wrap.replaceChildren(a, cfg.showUrl ? el('div', { class: 'link-url' }, host) : null);
        }

        draw();
        return { update(c) { cfg = c; draw(); }, destroy() {} };
    },

    settings: () => [
        { key: 'url', label: 'Adresse', type: 'text', inputType: 'url', placeholder: 'Adresse mit https am Anfang' },
        { key: 'label', label: 'Beschriftung', type: 'text', placeholder: 'z. B. Simulation öffnen' },
        { key: 'showUrl', label: 'Domain unter dem Knopf anzeigen', type: 'checkbox' },
        { key: '_hint', type: 'hint', text: 'Der Link öffnet sich beim Präsentieren in einem neuen Tab. Nur Webadressen (http oder https).' },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.accent;
        const h = Math.min(r.h * 0.6, r.w * 0.25);
        c.fillRect(r.x + r.w * 0.1, r.y + (r.h - h) / 2, r.w * 0.8, h);
    },
};
