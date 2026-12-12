// Uhr: digital oder analog, 24-Stunden-Format, optional Sekunden und Datum.

import { el } from '../core/ui.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
};

function analogFace() {
    const svg = svgEl('svg', { viewBox: '0 0 200 200', class: 'clock-face', 'aria-hidden': 'true' });
    svg.append(svgEl('circle', { cx: 100, cy: 100, r: 94, class: 'clock-rim' }));
    for (let i = 0; i < 60; i++) {
        const major = i % 5 === 0;
        const a = (i / 60) * Math.PI * 2;
        const r1 = major ? 78 : 85;
        svg.append(svgEl('line', {
            x1: 100 + Math.sin(a) * r1, y1: 100 - Math.cos(a) * r1,
            x2: 100 + Math.sin(a) * 90, y2: 100 - Math.cos(a) * 90,
            class: major ? 'clock-tick-major' : 'clock-tick',
        }));
    }
    for (let h = 1; h <= 12; h++) {
        const a = (h / 12) * Math.PI * 2;
        const t = svgEl('text', { x: 100 + Math.sin(a) * 64, y: 100 - Math.cos(a) * 64, class: 'clock-num' });
        t.textContent = String(h);
        svg.append(t);
    }
    const hour = svgEl('line', { x1: 100, y1: 112, x2: 100, y2: 52, class: 'clock-hour' });
    const minute = svgEl('line', { x1: 100, y1: 116, x2: 100, y2: 26, class: 'clock-minute' });
    const second = svgEl('line', { x1: 100, y1: 122, x2: 100, y2: 20, class: 'clock-second' });
    svg.append(hour, minute, second, svgEl('circle', { cx: 100, cy: 100, r: 4.5, class: 'clock-center' }));
    return { svg, hour, minute, second };
}

export default {
    type: 'clock',
    label: 'Uhr',
    icon: 'clock',
    size: { w: 24, h: 22 },
    defaults: () => ({ mode: 'digital', seconds: false, date: false }),

    render(body, config, ctx) {
        let cfg = config;
        let timer = 0;
        const wrap = el('div', { class: 'clock' });
        body.append(wrap);
        let face = null;
        const digital = el('div', { class: 'clock-digital' });
        const dateLine = el('div', { class: 'clock-date' });

        function build() {
            wrap.replaceChildren();
            wrap.className = `clock clock-${cfg.mode}`;
            if (cfg.mode === 'analog') {
                face = analogFace();
                face.second.style.display = cfg.seconds ? '' : 'none';
                wrap.append(face.svg);
            } else {
                face = null;
                wrap.append(digital);
            }
            if (cfg.date) wrap.append(dateLine);
            draw();
        }

        function draw() {
            const now = new Date();
            if (face) {
                const s = now.getSeconds();
                const m = now.getMinutes() + s / 60;
                const h = (now.getHours() % 12) + m / 60;
                face.hour.setAttribute('transform', `rotate(${h * 30} 100 100)`);
                face.minute.setAttribute('transform', `rotate(${m * 6} 100 100)`);
                face.second.setAttribute('transform', `rotate(${s * 6} 100 100)`);
            } else {
                digital.textContent = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: cfg.seconds ? '2-digit' : undefined, hour12: false });
            }
            if (cfg.date) dateLine.textContent = now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
            // Genau zum nächsten Sekundenwechsel neu zeichnen
            timer = setTimeout(draw, 1000 - (Date.now() % 1000) + 5);
        }

        build();
        return {
            update(c) { cfg = c; clearTimeout(timer); build(); },
            destroy() { clearTimeout(timer); },
        };
    },

    settings: () => [
        { key: 'mode', label: 'Darstellung', type: 'segmented', options: [{ value: 'digital', label: 'Digital' }, { value: 'analog', label: 'Analog' }] },
        { key: 'seconds', label: 'Sekunden anzeigen', type: 'checkbox' },
        { key: 'date', label: 'Datum anzeigen', type: 'checkbox' },
    ],

    thumb(c, r, config, colors) {
        const now = new Date();
        c.fillStyle = colors.fg;
        c.strokeStyle = colors.fg;
        if (config.mode === 'analog') {
            const cx = r.x + r.w / 2; const cy = r.y + r.h / 2; const rad = Math.min(r.w, r.h) * 0.4;
            c.lineWidth = Math.max(1, rad * 0.06);
            c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.stroke();
            const hand = (angle, len) => { c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.sin(angle) * len, cy - Math.cos(angle) * len); c.stroke(); };
            hand(((now.getHours() % 12) + now.getMinutes() / 60) / 12 * Math.PI * 2, rad * 0.5);
            hand(now.getMinutes() / 60 * Math.PI * 2, rad * 0.8);
            return;
        }
        const fs = Math.min(r.h * 0.45, r.w * 0.28);
        c.font = `700 ${fs}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), r.x + r.w / 2, r.y + r.h / 2);
        c.textAlign = 'left';
    },
};
