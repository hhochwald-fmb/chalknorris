// Kalender: heutiges Datum groß oder als Monatsblatt (Woche beginnt Montag, KW nach ISO 8601).

import { el } from '../core/ui.js';

const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function isoWeek(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
}

export default {
    type: 'calendar',
    label: 'Kalender',
    icon: 'calendar-days',
    size: { w: 26, h: 40 },
    defaults: () => ({ mode: 'day', week: true }),

    render(body, config) {
        let cfg = config;
        const wrap = el('div', { class: 'cal' });
        body.append(wrap);
        let shown = '';

        function draw() {
            const now = new Date();
            const stamp = `${cfg.mode}|${cfg.week}|${now.toDateString()}`;
            if (stamp === shown) return;
            shown = stamp;
            wrap.className = `cal cal-${cfg.mode}`;
            if (cfg.mode === 'month') {
                const first = new Date(now.getFullYear(), now.getMonth(), 1);
                const offset = (first.getDay() + 6) % 7;
                const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                const cells = [...WEEKDAYS.map((d) => el('span', { class: 'cal-wd' }, d))];
                for (let i = 0; i < offset; i++) cells.push(el('span', {}));
                for (let d = 1; d <= days; d++) {
                    const wd = (offset + d - 1) % 7;
                    cells.push(el('span', { class: `cal-d ${d === now.getDate() ? 'is-today' : ''} ${wd >= 5 ? 'is-weekend' : ''}` }, String(d)));
                }
                wrap.replaceChildren(
                    el('div', { class: 'cal-head' }, now.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })),
                    el('div', { class: 'cal-grid' }, ...cells));
            } else {
                wrap.replaceChildren(
                    el('div', { class: 'cal-weekday' }, now.toLocaleDateString('de-DE', { weekday: 'long' })),
                    el('div', { class: 'cal-day' }, String(now.getDate())),
                    el('div', { class: 'cal-month' }, now.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })),
                    cfg.week ? el('div', { class: 'cal-week' }, `Kalenderwoche ${isoWeek(now)}`) : null);
            }
        }

        draw();
        const timer = setInterval(draw, 60000);
        return { update(c) { cfg = c; shown = ''; draw(); }, destroy() { clearInterval(timer); } };
    },

    settings: () => [
        { key: 'mode', label: 'Darstellung', type: 'segmented', options: [{ value: 'day', label: 'Heute' }, { value: 'month', label: 'Monat' }] },
        { key: 'week', label: 'Kalenderwoche anzeigen', type: 'checkbox', showIf: (c) => c.mode === 'day' },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.accent;
        c.fillRect(r.x + r.w * 0.2, r.y + r.h * 0.12, r.w * 0.6, r.h * 0.16);
        c.fillStyle = colors.fg;
        c.font = `800 ${Math.min(r.h * 0.42, r.w * 0.4)}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(new Date().getDate()), r.x + r.w / 2, r.y + r.h * 0.6);
        c.textAlign = 'left';
    },
};
