// QR-Code aus einem Link oder Text – lokal erzeugt (qrcode-generator, MIT), kein externer Dienst.

import qrcode from '../../vendor/qrcode/qrcode.mjs';
import { el, icon } from '../core/ui.js';

const NS = 'http://www.w3.org/2000/svg';

/** Erzeugt die Module eines QR-Codes (Fehlerkorrektur M). */
export function qrMatrix(text) {
    const qr = qrcode(0, 'M');
    qr.addData(unescape(encodeURIComponent(text))); // UTF-8
    qr.make();
    const n = qr.getModuleCount();
    return { n, dark: (r, c) => qr.isDark(r, c) };
}

/** QR-Code als SVG-Element (skaliert verlustfrei). */
export function qrSvg(text) {
    const { n, dark } = qrMatrix(text);
    let d = '';
    for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
            if (dark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
        }
    }
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${n + 4} ${n + 4}`);
    svg.setAttribute('class', 'qr-svg');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('role', 'img');
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('width', String(n + 4));
    bg.setAttribute('height', String(n + 4));
    bg.setAttribute('fill', '#fff');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', '#000');
    svg.append(bg, path);
    return svg;
}

export default {
    type: 'qr',
    label: 'QR-Code',
    icon: 'qr-code',
    size: { w: 20, h: 40 },
    defaults: () => ({ text: '', label: '', showText: true }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('div', { class: 'qr' });
        body.append(wrap);

        function draw() {
            wrap.replaceChildren();
            const text = (cfg.text ?? '').trim();
            if (!text) {
                const b = el('button', { type: 'button', class: 'w-empty', disabled: !ctx.editing }, icon('qr-code'), el('span', {}, ctx.editing ? 'Link eingeben' : 'Kein Link'));
                b.addEventListener('click', () => ctx.openSettings());
                wrap.append(b);
                return;
            }
            if (cfg.label) wrap.append(el('div', { class: 'qr-label' }, cfg.label));
            try {
                const svg = qrSvg(text);
                svg.setAttribute('aria-label', `QR-Code: ${text}`);
                wrap.append(el('div', { class: 'qr-code' }, svg));
            } catch {
                wrap.append(el('div', { class: 'widget-missing' }, 'Text zu lang für einen QR-Code.'));
            }
            if (cfg.showText) wrap.append(el('div', { class: 'qr-text' }, text.replace(/^https?:\/\//, '')));
        }
        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'text', label: 'Link oder Text', type: 'textarea', rows: 3, placeholder: 'z. B. Adresse einer Lernplattform' },
        { key: 'label', label: 'Überschrift (optional)', type: 'text' },
        { key: 'showText', label: 'Link unter dem Code anzeigen', type: 'checkbox' },
    ],

    thumb(c, r, config) {
        if (!config.text) return;
        try {
            const { n, dark } = qrMatrix(config.text);
            const size = Math.min(r.w, r.h) * 0.8;
            const cell = size / (n + 4);
            const ox = r.x + (r.w - size) / 2; const oy = r.y + (r.h - size) / 2;
            c.fillStyle = '#fff';
            c.fillRect(ox, oy, size, size);
            c.fillStyle = '#000';
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (dark(i, j)) c.fillRect(ox + (j + 2) * cell, oy + (i + 2) * cell, cell + 0.3, cell + 0.3);
        } catch { /* zu lang */ }
    },
};
