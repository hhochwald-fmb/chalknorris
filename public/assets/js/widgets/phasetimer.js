// Phasen-Timer: großer Timer für den aktuellen Schritt der Todo-Liste (gekoppelt, frei verschiebbar).
// Darstellungen: digital, Ring, Kreis (schrumpfende Scheibe), Balken, analog (Zeitscheibe auf 60-Minuten-Zifferblatt).

import { el, icon } from '../core/ui.js';
import { formatDuration, screenScopeField } from './common.js';
import { watchTodo, firstTodoSteps, todoControl } from '../screen/todo-link.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
};

export const PHASE_FORMATS = [
    { value: 'digital', label: 'Digital' },
    { value: 'ring', label: 'Ring' },
    { value: 'pie', label: 'Kreis' },
    { value: 'bar', label: 'Balken' },
    { value: 'analog', label: 'Analog' },
];

/** Kreissektor ab 12 Uhr im Uhrzeigersinn, Anteil frac, Radius r um (50|50). */
function sector(frac, r) {
    if (frac >= 0.9999) return `M50 ${50 - r} A${r} ${r} 0 1 1 49.99 ${50 - r} Z`;
    if (frac <= 0) return '';
    const a = frac * Math.PI * 2;
    return `M50 50 L50 ${50 - r} A${r} ${r} 0 ${frac > 0.5 ? 1 : 0} 1 ${(50 + Math.sin(a) * r).toFixed(3)} ${(50 - Math.cos(a) * r).toFixed(3)} Z`;
}

function analogFace() {
    const s = svg('svg', { viewBox: '0 0 100 100', class: 'pt-svg', 'aria-hidden': 'true' });
    s.append(svg('circle', { cx: 50, cy: 50, r: 48, class: 'pt-rim' }));
    const pie = svg('path', { class: 'pt-fill' });
    s.append(pie);
    for (let i = 0; i < 60; i++) {
        const major = i % 5 === 0;
        const a = (i / 60) * Math.PI * 2;
        const r1 = major ? 40 : 43;
        s.append(svg('line', { x1: 50 + Math.sin(a) * r1, y1: 50 - Math.cos(a) * r1, x2: 50 + Math.sin(a) * 46, y2: 50 - Math.cos(a) * 46, class: major ? 'pt-tick-major' : 'pt-tick' }));
    }
    for (let m = 0; m < 60; m += 10) {
        const a = (m / 60) * Math.PI * 2;
        const t = svg('text', { x: 50 + Math.sin(a) * 33, y: 50 - Math.cos(a) * 33, class: 'pt-num' });
        t.textContent = String(m);
        s.append(t);
    }
    const hand = svg('line', { x1: 50, y1: 50, x2: 50, y2: 10, class: 'pt-hand' });
    s.append(hand, svg('circle', { cx: 50, cy: 50, r: 3.5, class: 'pt-hub' }));
    return { node: s, set(frac, remSec) {
        // Wie ein Zeitzeiger-Timer: die Scheibe zeigt die verbleibenden Minuten (max. 60)
        const f = Math.max(0, Math.min(1, remSec / 3600));
        pie.setAttribute('d', sector(f, 44));
        const a = f * Math.PI * 2;
        hand.setAttribute('x2', (50 + Math.sin(a) * 38).toFixed(2));
        hand.setAttribute('y2', (50 - Math.cos(a) * 38).toFixed(2));
    } };
}

function ringFace() {
    const s = svg('svg', { viewBox: '0 0 100 100', class: 'pt-svg', 'aria-hidden': 'true' });
    const C = 2 * Math.PI * 42;
    const ring = svg('circle', { cx: 50, cy: 50, r: 42, class: 'pt-ring', 'stroke-dasharray': C.toFixed(2), transform: 'rotate(-90 50 50)' });
    s.append(svg('circle', { cx: 50, cy: 50, r: 42, class: 'pt-track' }), ring);
    return { node: s, set(frac) { ring.setAttribute('stroke-dashoffset', (C * (1 - frac)).toFixed(2)); } };
}

function pieFace() {
    const s = svg('svg', { viewBox: '0 0 100 100', class: 'pt-svg', 'aria-hidden': 'true' });
    const pie = svg('path', { class: 'pt-fill' });
    s.append(svg('circle', { cx: 50, cy: 50, r: 47, class: 'pt-rim' }), pie);
    return { node: s, set(frac) { pie.setAttribute('d', sector(frac, 45)); } };
}

function barFace() {
    const fill = el('div', { class: 'pt-bar-fill' });
    const node = el('div', { class: 'pt-bar', 'aria-hidden': 'true' }, fill);
    return { node, set(frac) { fill.style.transform = `scaleX(${frac})`; } };
}

export default {
    type: 'phasetimer',
    label: 'Phasen-Timer',
    icon: 'timer-reset',
    size: { w: 30, h: 44 },
    defaults: () => ({ format: 'ring', showTitle: true, showNext: false, showControls: true, warnSeconds: 60 }),

    render(body, config, ctx) {
        let cfg = config;
        let snap = null;
        let face = null;
        let faceFormat = '';
        const title = el('div', { class: 'pt-title' });
        const stage = el('div', { class: 'pt-face' });
        const digits = el('div', { class: 'pt-digits', role: 'timer', 'aria-live': 'off' });
        const next = el('div', { class: 'pt-next' });
        const btn = (ic, label, fn) => {
            const b = el('button', { type: 'button', class: 'pt-btn no-drag', title: label, 'aria-label': label }, icon(ic));
            b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); });
            return b;
        };
        const toggleBtn = btn('play', 'Start/Pause', () => todoControl('toggle'));
        const controls = el('div', { class: 'pt-controls' },
            btn('skip-back', 'Vorheriger Schritt', () => todoControl('prev')),
            toggleBtn,
            btn('skip-forward', 'Nächster Schritt', () => todoControl('next')),
            btn('plus', '1 Minute mehr', () => todoControl('add', 60)));
        const root = el('div', { class: 'pt' }, title, stage, digits, next, controls);
        body.append(root);

        function draw() {
            root.dataset.format = cfg.format;
            if (faceFormat !== cfg.format) {
                faceFormat = cfg.format;
                face = { ring: ringFace, pie: pieFace, bar: barFace, analog: analogFace }[cfg.format]?.() ?? null;
                stage.replaceChildren(...(face ? [face.node] : []));
                stage.hidden = !face;
            }
            const s = snap;
            const has = !!s?.count;
            const rem = s?.remainingMs ?? null;
            const dur = s?.durationMs ?? null;
            const remSec = rem === null ? 0 : Math.ceil(rem / 1000);
            const frac = rem === null || !dur ? (has ? 1 : 0) : Math.max(0, Math.min(1, rem / dur));
            face?.set(frac, Math.max(0, remSec));

            const over = rem !== null && rem < 0;
            root.classList.toggle('is-warn', rem !== null && !over && remSec <= (cfg.warnSeconds ?? 60) && s?.started);
            root.classList.toggle('is-over', over);
            root.classList.toggle('is-paused', !!s?.paused && !!s?.started);

            title.hidden = !cfg.showTitle;
            title.textContent = !has ? 'Keine Todo-Liste' : s.finished ? 'Fertig!' : (s.step?.title || `Schritt ${s.index + 1}`);
            digits.textContent = !has || s.finished ? '–:––' : rem === null ? 'ohne Zeit' : (over ? '+' : '') + formatDuration(Math.abs(remSec));
            next.hidden = !cfg.showNext || !s?.next || s.finished;
            next.textContent = s?.next ? `Danach: ${s.next.title || 'nächster Schritt'}` : '';
            controls.hidden = !cfg.showControls || !s?.linked || !s.timed;
            toggleBtn.replaceChildren(icon(s?.running ? 'pause' : 'play'));
        }

        const stop = watchTodo((x) => { snap = x; draw(); }, () => firstTodoSteps(ctx.env?.screens));
        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() { stop(); },
        };
    },

    settings: (config, env = {}) => [
        { type: 'hint', text: 'Zeigt die Restzeit des aktuellen Schritts der Todo-Liste – Start, Pause und Weiterschalten wirken auf die Liste.' },
        { key: 'format', label: 'Darstellung', type: 'segmented', options: PHASE_FORMATS },
        { key: 'showTitle', label: 'Titel des Schritts anzeigen', type: 'checkbox' },
        { key: 'showNext', label: 'Nächsten Schritt anzeigen', type: 'checkbox' },
        { key: 'showControls', label: 'Knöpfe anzeigen (Start/Pause, Weiter, +1 min)', type: 'checkbox' },
        { key: 'showEverywhere', label: 'Beim Präsentieren auch auf anderen Screens zeigen', type: 'checkbox' },
        screenScopeField(env),
        { key: 'warnSeconds', label: 'Warnfarbe ab Restzeit (Sekunden)', type: 'number', min: 0, max: 600 },
    ],

    thumb(c, r, config, colors) {
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        const rad = Math.min(r.w, r.h) * 0.36;
        c.strokeStyle = colors.accent;
        c.fillStyle = colors.accent;
        if (config.format === 'bar') {
            c.fillRect(r.x + r.w * 0.1, cy - r.h * 0.06, r.w * 0.55, r.h * 0.12);
        } else if (config.format === 'digital') {
            c.fillStyle = colors.fg;
            c.font = `800 ${Math.min(r.w * 0.22, r.h * 0.35)}px Inter, sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('5:00', cx, cy);
        } else if (config.format === 'ring') {
            c.lineWidth = rad * 0.22;
            c.beginPath(); c.arc(cx, cy, rad, -Math.PI / 2, Math.PI); c.stroke();
        } else {
            c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, rad, -Math.PI / 2, Math.PI); c.closePath(); c.fill();
        }
    },
};
