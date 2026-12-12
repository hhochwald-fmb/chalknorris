// Arbeitsauftrag: Titel, Sozialform, Zeitvorgabe und nummerierte Schritte zum Abhaken.
// Abgehakte Schritte gelten nur für die laufende Anzeige (werden nicht gespeichert).

import { el, icon } from '../core/ui.js';
import { SYMBOLS } from './worksymbols.js';
import { renderMath } from './math.js';

const stepsOf = (cfg) => String(cfg.steps ?? '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 12);

export default {
    type: 'task',
    label: 'Arbeitsauftrag',
    icon: 'clipboard-list',
    size: { w: 36, h: 46 },
    defaults: () => ({ title: 'Arbeitsauftrag', symbol: 'partner', minutes: 10, steps: 'Lies den Text auf S. 42.\nMarkiere die wichtigsten Begriffe.\nBeantworte die Fragen 1–3 im Heft.', checkable: true }),

    render(body, config) {
        let cfg = config;
        let done = new Set();
        const root = el('div', { class: 'task' });
        body.append(root);

        function draw() {
            const sym = SYMBOLS.find((s) => s.value === cfg.symbol);
            const meta = el('div', { class: 'task-meta' },
                sym ? el('span', { class: 'task-chip' }, icon(sym.icon), sym.label) : null,
                cfg.minutes > 0 ? el('span', { class: 'task-chip' }, icon('clock'), `${cfg.minutes} min`) : null);
            const steps = stepsOf(cfg);
            const list = el('ol', { class: 'task-steps' }, ...steps.map((s, i) => {
                const li = el('li', { class: done.has(i) ? 'is-done' : '' },
                    el('span', { class: 'task-num', 'aria-hidden': 'true' }, done.has(i) ? icon('check') : String(i + 1)),
                    el('span', { class: 'task-text' }, s));
                if (cfg.checkable) {
                    li.classList.add('is-checkable');
                    li.setAttribute('role', 'button');
                    li.tabIndex = 0;
                    li.setAttribute('aria-pressed', String(done.has(i)));
                    const toggle = () => { if (done.has(i)) done.delete(i); else done.add(i); draw(); };
                    li.addEventListener('click', toggle);
                    li.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(); } });
                }
                return li;
            }));
            root.replaceChildren(
                el('div', { class: 'task-head' }, el('div', { class: 'task-title' }, cfg.title || 'Arbeitsauftrag'), meta),
                steps.length ? list : el('div', { class: 'rn-empty' }, 'Schritte in den Einstellungen eintragen'));
            renderMath(list);
        }
        draw();
        return {
            update(c) { if (c.steps !== cfg.steps) done = new Set(); cfg = c; draw(); },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'title', label: 'Überschrift', maxlength: 80 },
        { key: 'steps', label: 'Schritte (einer pro Zeile, höchstens 12)', type: 'textarea', rows: 6 },
        { key: 'symbol', label: 'Sozialform', type: 'select', options: [{ value: '', label: '– keine –' }, ...SYMBOLS.map((s) => ({ value: s.value, label: s.label }))] },
        { key: 'minutes', label: 'Zeit in Minuten (0 = ohne)', type: 'number', min: 0, max: 240 },
        { key: 'checkable', label: 'Schritte lassen sich abhaken', type: 'checkbox' },
        { type: 'hint', text: 'Formeln wie $F = m \\cdot a$ werden dargestellt.' },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.fg;
        c.font = `700 ${Math.max(5, r.h * 0.1)}px Inter, sans-serif`;
        c.textBaseline = 'top';
        c.fillText(config.title || 'Arbeitsauftrag', r.x + r.w * 0.08, r.y + r.h * 0.08, r.w * 0.84);
        const n = Math.min(5, stepsOf(config).length);
        for (let i = 0; i < n; i++) {
            const y = r.y + r.h * (0.32 + i * 0.13);
            c.fillStyle = colors.accent;
            c.beginPath();
            c.arc(r.x + r.w * 0.11, y + r.h * 0.03, r.h * 0.035, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = colors.muted;
            c.fillRect(r.x + r.w * 0.2, y, r.w * (0.55 + (i % 2) * 0.15), r.h * 0.05);
        }
    },
};
