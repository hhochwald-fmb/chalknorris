// Ampel: Rot/Gelb/Grün per Tippen. Der Zustand wird mit dem Screen gespeichert.

import { el } from '../core/ui.js';

const LIGHTS = [
    { value: 'red', label: 'Rot' },
    { value: 'yellow', label: 'Gelb' },
    { value: 'green', label: 'Grün' },
];

export default {
    type: 'trafficlight',
    label: 'Ampel',
    icon: 'traffic-cone',
    size: { w: 11, h: 40 },
    defaults: () => ({ state: 'red', layout: 'vertical', labels: false, labelRed: 'Stopp', labelYellow: 'Gleich geht’s los', labelGreen: 'Los' }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('div', { class: 'traffic' });
        body.append(wrap);
        const buttons = LIGHTS.map((l) => {
            const b = el('button', { type: 'button', class: `traffic-light light-${l.value}`, 'aria-label': `Ampel ${l.label}` });
            b.addEventListener('click', () => {
                const state = cfg.state === l.value ? null : l.value;
                cfg = { ...cfg, state };
                ctx.updateConfig({ state });
                ctx.emit('trafficlight:change', { state });
                draw();
            });
            return b;
        });
        const caption = el('div', { class: 'traffic-caption' });
        wrap.append(el('div', { class: 'traffic-housing' }, ...buttons), caption);

        function draw() {
            wrap.className = `traffic traffic-${cfg.layout}`;
            buttons.forEach((b, i) => {
                const on = cfg.state === LIGHTS[i].value;
                b.classList.toggle('is-on', on);
                b.setAttribute('aria-pressed', String(on));
            });
            const text = { red: cfg.labelRed, yellow: cfg.labelYellow, green: cfg.labelGreen }[cfg.state] ?? '';
            caption.textContent = text;
            caption.hidden = !cfg.labels || !text;
        }
        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'layout', label: 'Ausrichtung', type: 'segmented', options: [{ value: 'vertical', label: 'Senkrecht' }, { value: 'horizontal', label: 'Waagerecht' }] },
        { key: 'labels', label: 'Beschriftung anzeigen', type: 'checkbox' },
        { key: 'labelRed', label: 'Text bei Rot', type: 'text', showIf: (c) => c.labels },
        { key: 'labelYellow', label: 'Text bei Gelb', type: 'text', showIf: (c) => c.labels },
        { key: 'labelGreen', label: 'Text bei Grün', type: 'text', showIf: (c) => c.labels },
    ],

    thumb(c, r, config) {
        const vertical = config.layout !== 'horizontal';
        const colors = { red: '#e53935', yellow: '#fbc02d', green: '#43a047' };
        c.fillStyle = '#222';
        c.fillRect(r.x + r.w * 0.1, r.y + r.h * 0.05, r.w * 0.8, r.h * 0.9);
        LIGHTS.forEach((l, i) => {
            const cx = vertical ? r.x + r.w / 2 : r.x + r.w * (0.25 + i * 0.25);
            const cy = vertical ? r.y + r.h * (0.22 + i * 0.28) : r.y + r.h / 2;
            const rad = Math.min(r.w, r.h) * (vertical ? 0.3 : 0.18);
            c.fillStyle = config.state === l.value ? colors[l.value] : '#444';
            c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.fill();
        });
    },
};
