// Ereignis-Countdown: Tage (und kurz vorher Stunden/Minuten) bis zu einem Datum, z. B. Ferien oder Klassenarbeit.

import { el } from '../core/ui.js';

function target(cfg) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cfg.date ?? '')) return null;
    const time = /^\d{2}:\d{2}$/.test(cfg.time ?? '') ? cfg.time : '00:00';
    const d = new Date(`${cfg.date}T${time}:00`);
    return Number.isNaN(d.getTime()) ? null : d;
}

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export default {
    type: 'countdown',
    label: 'Ereignis-Countdown',
    icon: 'calendar-clock',
    size: { w: 30, h: 32 },
    defaults: () => {
        const d = new Date(Date.now() + 14 * 86400000);
        return { title: 'Ferien', date: d.toISOString().slice(0, 10), time: '', unit: 'days' };
    },

    render(body, config, ctx) {
        let cfg = config;
        const title = el('div', { class: 'cd-title' });
        const value = el('div', { class: 'cd-value' });
        const unit = el('div', { class: 'cd-unit' });
        const date = el('div', { class: 'cd-date' });
        body.append(el('div', { class: 'cd' }, title, value, unit, date));

        function draw() {
            const t = target(cfg);
            title.textContent = cfg.title || 'Ereignis';
            if (!t) {
                value.textContent = '–';
                unit.textContent = ctx.editing ? 'Datum in den Einstellungen wählen' : '';
                date.textContent = '';
                return;
            }
            const now = new Date();
            date.textContent = t.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + (cfg.time ? `, ${cfg.time} Uhr` : '');
            const days = Math.round((startOfDay(t) - startOfDay(now)) / 86400000);
            const ms = t - now;
            body.classList.toggle('is-today', days === 0);
            if (cfg.time && ms > 0 && ms < 48 * 3600000) {
                const h = Math.floor(ms / 3600000);
                const m = Math.floor((ms % 3600000) / 60000);
                value.textContent = h > 0 ? `${h} h ${m} min` : `${m} min`;
                unit.textContent = 'noch';
            } else if (days > 0) {
                const weeks = cfg.unit === 'weeks' && days >= 14;
                const n = weeks ? Math.floor(days / 7) : days;
                value.textContent = String(n);
                unit.textContent = weeks ? `${n === 1 ? 'Woche' : 'Wochen'} noch` : `${n === 1 ? 'Tag' : 'Tage'} noch`;
                if (cfg.unit === 'school') {
                    // Schultage: Mo–Fr ohne Wochenenden (Feiertage kennt ChalkNorris nicht)
                    let sd = 0;
                    for (let d = new Date(startOfDay(now).getTime() + 86400000); d < startOfDay(t); d.setDate(d.getDate() + 1)) {
                        if (d.getDay() % 6 !== 0) sd += 1;
                    }
                    value.textContent = String(sd);
                    unit.textContent = `${sd === 1 ? 'Schultag' : 'Schultage'} noch`;
                }
            } else if (days === 0) {
                value.textContent = 'Heute!';
                unit.textContent = '';
            } else {
                value.textContent = String(-days);
                unit.textContent = `${-days === 1 ? 'Tag' : 'Tage'} her`;
            }
        }

        draw();
        const timer = setInterval(draw, 30000);
        return { update(c) { cfg = c; draw(); }, destroy() { clearInterval(timer); } };
    },

    settings: () => [
        { key: 'title', label: 'Ereignis', type: 'text', placeholder: 'z. B. Sommerferien, Klassenarbeit' },
        { key: 'date', label: 'Datum', type: 'text', inputType: 'date' },
        { key: 'time', label: 'Uhrzeit (optional)', type: 'text', inputType: 'time' },
        { key: 'unit', label: 'Zählen in', type: 'segmented', options: [{ value: 'days', label: 'Tagen' }, { value: 'school', label: 'Schultagen' }, { value: 'weeks', label: 'Wochen' }] },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.fg;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `600 ${Math.min(r.h * 0.16, r.w * 0.1)}px Inter, sans-serif`;
        c.fillText(config.title || 'Ereignis', r.x + r.w / 2, r.y + r.h * 0.25);
        c.font = `800 ${Math.min(r.h * 0.4, r.w * 0.3)}px Inter, sans-serif`;
        const t = target(config);
        c.fillText(t ? String(Math.max(0, Math.round((startOfDay(t) - startOfDay(new Date())) / 86400000))) : '–', r.x + r.w / 2, r.y + r.h * 0.62);
        c.textAlign = 'left';
    },
};
