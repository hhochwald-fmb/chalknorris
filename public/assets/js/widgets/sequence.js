// Reihenfolge: Schritte, Ereignisse oder Größen in die richtige Reihenfolge bringen.
// Ziehen oder mit den Pfeilen verschieben, dann prüfen. Eingegeben wird die richtige Reihenfolge.

import { el, icon } from '../core/ui.js';
import { renderMath } from './math.js';
import { soundField, cheer, banner, emptyHint, fill } from './game-kit.js';
import { shuffle } from './common.js';
import Sortable from '../../vendor/sortable/sortable.esm.js';

const itemsOf = (cfg) => String(cfg.items ?? '').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 12);

export default {
    type: 'sequence',
    label: 'Reihenfolge',
    icon: 'list-ordered',
    size: { w: 40, h: 60 },
    defaults: () => ({
        title: 'Bringe die Schritte in die richtige Reihenfolge.',
        items: 'Frage formulieren\nVermutung aufstellen\nVersuch planen\nVersuch durchführen\nBeobachten und messen\nErgebnis auswerten',
        sound: true,
    }),

    render(body, config) {
        let cfg = config;
        let order = []; // Indizes der Einträge in angezeigter Reihenfolge
        let marks = null; // null | Array<boolean> nach „Prüfen“
        let state = 'play'; // play | won | solved
        let sortable = null;

        const wrap = el('div', { class: 'sq' });
        const list = el('ol', { class: 'sq-list no-drag' });
        const foot = el('div', { class: 'sq-foot' });
        body.append(wrap);

        function mix() {
            const n = itemsOf(cfg).length;
            order = shuffle([...Array(n).keys()]);
            for (let i = 0; i < 6 && n > 1 && order.every((v, j) => v === j); i++) order = shuffle(order);
            marks = null;
            state = 'play';
        }

        function move(from, to) {
            if (to < 0 || to >= order.length || state !== 'play') return;
            const [x] = order.splice(from, 1);
            order.splice(to, 0, x);
            marks = null;
            draw();
        }

        function check() {
            marks = order.map((v, i) => v === i);
            if (marks.every(Boolean)) { state = 'won'; cheer(cfg, 'win'); }
            draw();
        }

        function draw() {
            const items = itemsOf(cfg);
            if (items.length < 2) { fill(wrap, emptyHint('Mindestens zwei Einträge in den Einstellungen eintragen')); return; }
            const locked = state !== 'play';
            fill(list, ...order.map((v, i) => {
                const up = el('button', { type: 'button', class: 'sq-arrow', disabled: locked || i === 0, 'aria-label': 'Nach oben' }, icon('chevron-up'));
                const down = el('button', { type: 'button', class: 'sq-arrow', disabled: locked || i === order.length - 1, 'aria-label': 'Nach unten' }, icon('chevron-down'));
                up.addEventListener('click', () => move(i, i - 1));
                down.addEventListener('click', () => move(i, i + 1));
                const mark = marks ? (marks[i] ? 'is-right' : 'is-wrong') : '';
                return el('li', { class: `sq-item ${mark}`, dataset: { v: String(v) } },
                    el('span', { class: 'sq-num' }, String(i + 1)),
                    el('span', { class: 'sq-grip' }, icon('grip-vertical')),
                    el('span', { class: 'sq-text' }, items[v]),
                    el('span', { class: 'sq-arrows' }, up, down));
            }));
            renderMath(list);

            const checkBtn = el('button', { type: 'button', class: 'w-btn w-btn-primary', disabled: locked }, icon('check'), ' Prüfen');
            checkBtn.addEventListener('click', check);
            const solve = el('button', { type: 'button', class: 'w-chip', disabled: locked }, icon('eye'), ' Lösung');
            solve.addEventListener('click', () => { order = items.map((_, i) => i); marks = order.map(() => true); state = 'solved'; draw(); });
            const again = el('button', { type: 'button', class: 'w-chip' }, icon('shuffle'), ' Mischen');
            again.addEventListener('click', () => { mix(); draw(); });
            const right = marks ? marks.filter(Boolean).length : 0;
            fill(foot,
                state === 'won' ? banner('Alles richtig!', 'ok') : marks && state === 'play' ? el('div', { class: 'sq-msg' }, `${right} von ${order.length} an der richtigen Stelle`) : null,
                el('div', { class: 'w-controls' }, locked ? null : checkBtn, locked ? null : solve, again));
            if (sortable) sortable.option('disabled', locked);
            fill(wrap, cfg.title ? el('div', { class: 'sq-title' }, cfg.title) : null, list, foot);
        }

        sortable = new Sortable(list, {
            animation: 150,
            filter: '.sq-arrow',
            preventOnFilter: false,
            onEnd: () => {
                order = [...list.children].map((li) => Number(li.dataset.v));
                marks = null;
                draw();
            },
        });

        mix();
        draw();
        return {
            update(c) {
                const changed = c.items !== cfg.items;
                cfg = c;
                if (changed) mix();
                draw();
            },
            destroy() { sortable?.destroy(); },
        };
    },

    settings: () => [
        { key: 'title', label: 'Aufgabe (optional)', maxlength: 140 },
        { key: 'items', label: 'Einträge in der RICHTIGEN Reihenfolge, einer pro Zeile (höchstens 12)', type: 'textarea', rows: 8 },
        { type: 'hint', text: 'Beim Spielen wird gemischt. Ideen: Schritte eines Versuchs, Zeitstrahl, Größen sortieren (z. B. Planeten nach Abstand zur Sonne). Formeln in $…$ werden dargestellt.' },
        soundField(),
    ],

    thumb(c, r, config, colors) {
        for (let i = 0; i < 4; i++) {
            const y = r.y + r.h * (0.1 + i * 0.21);
            c.fillStyle = colors.accent;
            c.fillRect(r.x + r.w * 0.08, y, r.w * 0.12, r.h * 0.15);
            c.fillStyle = colors.muted;
            c.globalAlpha = 0.5;
            c.fillRect(r.x + r.w * 0.24, y, r.w * 0.68 - (i % 2) * r.w * 0.15, r.h * 0.15);
            c.globalAlpha = 1;
        }
    },
};
