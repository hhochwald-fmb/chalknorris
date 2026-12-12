// Würfel: 1–6 Würfel mit Augen, Summe optional. Zufall über crypto.getRandomValues.

import { el, icon } from '../core/ui.js';

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

function roll() {
    const a = new Uint32Array(1);
    // Ablehnungsverfahren gegen Modulo-Verzerrung
    do { crypto.getRandomValues(a); } while (a[0] >= 4294967292);
    return (a[0] % 6) + 1;
}

function face(n) {
    const f = el('div', { class: 'dice-face', role: 'img', 'aria-label': `Augenzahl ${n}` });
    for (let i = 1; i <= 9; i++) f.append(el('span', { class: PIPS[n].includes(i) ? 'pip' : 'pip is-off' }));
    return f;
}

export default {
    type: 'dice',
    label: 'Würfel',
    icon: 'dices',
    size: { w: 28, h: 34 },
    defaults: () => ({ count: 1, sum: true }),

    render(body, config) {
        let cfg = config;
        let values = Array.from({ length: cfg.count }, () => 6);
        const row = el('button', { type: 'button', class: 'dice-row', 'aria-label': 'Würfeln' });
        const sum = el('div', { class: 'dice-sum' });
        const btn = el('button', { type: 'button', class: 'w-btn w-btn-primary' }, icon('dices'), 'Würfeln');
        body.append(el('div', { class: 'dice' }, row, sum, el('div', { class: 'w-controls' }, btn)));

        function draw(animate = false) {
            row.replaceChildren(...values.map(face));
            row.dataset.count = String(values.length);
            if (animate) {
                row.classList.remove('is-rolling');
                void row.offsetWidth; // Animation neu starten
                row.classList.add('is-rolling');
            }
            sum.textContent = values.length > 1 ? `Summe: ${values.reduce((a, b) => a + b, 0)}` : '';
            sum.hidden = !(cfg.sum && values.length > 1);
        }

        function doRoll() {
            values = Array.from({ length: cfg.count }, roll);
            draw(true);
        }

        row.addEventListener('click', doRoll);
        btn.addEventListener('click', doRoll);
        draw();
        return {
            update(c) {
                cfg = c;
                if (values.length !== cfg.count) values = Array.from({ length: cfg.count }, (_, i) => values[i] ?? 6);
                draw();
            },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'count', label: 'Anzahl Würfel', type: 'segmented', options: [1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) })) },
        { key: 'sum', label: 'Summe anzeigen', type: 'checkbox', showIf: (c) => c.count > 1 },
    ],

    thumb(c, r, config, colors) {
        const n = Math.min(config.count, 3);
        const s = Math.min(r.h * 0.5, (r.w * 0.8) / n);
        for (let i = 0; i < n; i++) {
            const x = r.x + (r.w - n * s * 1.1) / 2 + i * s * 1.1;
            const y = r.y + (r.h - s) / 2;
            c.fillStyle = '#fff';
            c.fillRect(x, y, s, s);
            c.fillStyle = '#222';
            c.beginPath();
            c.arc(x + s / 2, y + s / 2, s * 0.09, 0, Math.PI * 2);
            c.fill();
        }
        c.fillStyle = colors.fg;
    },
};
