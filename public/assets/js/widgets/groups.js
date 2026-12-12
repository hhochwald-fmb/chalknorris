// Gruppen machen: n Gruppen oder Gruppen à n Personen aus der Klassenliste.

import { el, icon } from '../core/ui.js';
import { classListField, namesFor, onClassListsChanged, shuffle } from './common.js';

export function makeGroups(names, mode, value) {
    const list = shuffle(names);
    const v = Math.max(1, Math.floor(value));
    const count = mode === 'size' ? Math.max(1, Math.round(list.length / v)) : Math.min(v, Math.max(1, list.length));
    const groups = Array.from({ length: count }, () => []);
    list.forEach((n, i) => groups[i % count].push(n));
    return groups;
}

export default {
    type: 'groups',
    label: 'Gruppen',
    icon: 'users-round',
    size: { w: 46, h: 44 },
    defaults: () => ({ listId: null, names: '', mode: 'count', value: 4, groups: [] }),

    render(body, config, ctx) {
        let cfg = config;
        let names = [];
        const grid = el('div', { class: 'groups-grid' });
        const info = el('div', { class: 'groups-info' });
        const btn = el('button', { type: 'button', class: 'w-btn w-btn-primary w-btn-wide' }, icon('shuffle'), 'Gruppen bilden');
        body.append(el('div', { class: 'groups' }, el('div', { class: 'groups-head' }, info, btn), grid));

        function draw() {
            const modeText = cfg.mode === 'size' ? `Gruppen à ${cfg.value}` : `${cfg.value} Gruppen`;
            info.textContent = names.length ? `${names.length} Namen · ${modeText}` : '';
            btn.disabled = names.length === 0;
            grid.replaceChildren();
            if (names.length === 0) {
                grid.append(el('div', { class: 'rn-empty' }, ctx.editing ? 'Wähle in den Einstellungen eine Klassenliste.' : 'Keine Namen'));
                return;
            }
            const groups = cfg.groups ?? [];
            grid.dataset.count = String(Math.min(groups.length, 8));
            groups.forEach((g, i) => {
                grid.append(el('div', { class: 'group-card' },
                    el('div', { class: 'group-title' }, `Gruppe ${i + 1}`),
                    el('ul', {}, ...g.map((n) => el('li', {}, n)))));
            });
            if (groups.length === 0) grid.append(el('div', { class: 'rn-empty' }, 'Tippe auf „Gruppen bilden“.'));
        }

        async function load() {
            names = await namesFor(cfg);
            draw();
        }

        btn.addEventListener('click', () => {
            const groups = makeGroups(names, cfg.mode, cfg.value);
            cfg = { ...cfg, groups };
            ctx.updateConfig({ groups });
            grid.classList.remove('pop');
            void grid.offsetWidth;
            grid.classList.add('pop');
            draw();
        });

        const off = onClassListsChanged(load);
        load();
        return {
            update(c) { cfg = c; load(); },
            destroy() { off(); },
        };
    },

    settings: () => [
        classListField(),
        { key: 'mode', label: 'Aufteilen in', type: 'segmented', options: [{ value: 'count', label: 'Anzahl Gruppen' }, { value: 'size', label: 'Personen pro Gruppe' }] },
        { key: 'value', label: 'Anzahl', type: 'number', min: 1, max: 30 },
    ],

    thumb(c, r, config, colors) {
        const n = Math.max(1, Math.min(6, (config.groups ?? []).length || config.value || 4));
        const cols = Math.ceil(Math.sqrt(n));
        const rows = Math.ceil(n / cols);
        const gw = r.w / cols; const gh = r.h / rows;
        c.fillStyle = colors.accent;
        for (let i = 0; i < n; i++) {
            c.globalAlpha = 0.25;
            c.fillRect(r.x + (i % cols) * gw + gw * 0.08, r.y + Math.floor(i / cols) * gh + gh * 0.1, gw * 0.84, gh * 0.8);
        }
        c.globalAlpha = 1;
    },
};
