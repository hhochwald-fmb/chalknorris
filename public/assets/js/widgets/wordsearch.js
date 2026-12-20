// Wortsuchgitter: Begriffe verstecken sich in einem Buchstabengitter. Finden durch Ziehen über die
// Buchstaben oder durch Antippen von erstem und letztem Buchstaben.

import { el, icon } from '../core/ui.js';
import { DEFAULT_TERMS, parseTerms, termsField, soundField, cheer, banner, emptyHint, fill } from './game-kit.js';
import { buildGrid, lineCells } from './game-logic.js';

const same = (x, y) => x.length === y.length && x.every(([r, c], i) => r === y[i][0] && c === y[i][1]);

export default {
    type: 'wordsearch',
    label: 'Wortsuchgitter',
    icon: 'grid-3x3',
    size: { w: 54, h: 66 },
    defaults: () => ({ words: DEFAULT_TERMS, title: '', level: 'medium', list: 'terms', sound: true }),

    render(body, config) {
        let cfg = config;
        let game = null;
        let found = new Set();
        let revealed = false;
        let start = null; // [r, c] erster Buchstabe
        let dragging = false;
        let preview = [];

        const wrap = el('div', { class: 'wsg' });
        const gridEl = el('div', { class: 'wsg-grid no-drag', role: 'grid', 'aria-label': 'Buchstabengitter' });
        const side = el('div', { class: 'wsg-side' });
        body.append(wrap);

        function newGame() {
            game = buildGrid(parseTerms(cfg.words), cfg.level);
            found = new Set();
            revealed = false;
            start = null;
            preview = [];
            buildCells();
        }

        function buildCells() {
            fill(gridEl);
            gridEl.style.setProperty('--n', String(game.size));
            game.grid.forEach((row, r) => row.forEach((ch, c) => {
                gridEl.append(el('div', { class: 'wsg-cell', dataset: { r: String(r), c: String(c) } }, ch));
            }));
        }

        const cellAt = (ev) => {
            const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.wsg-cell');
            return t && gridEl.contains(t) ? [Number(t.dataset.r), Number(t.dataset.c)] : null;
        };

        function paint() {
            const key = (r, c) => r * game.size + c;
            const foundCells = new Set();
            game.words.forEach((w, i) => { if (found.has(i) || revealed) w.cells.forEach(([r, c]) => foundCells.add(key(r, c))); });
            const sel = new Set(preview.map(([r, c]) => key(r, c)));
            if (start) sel.add(key(start[0], start[1]));
            for (const cell of gridEl.children) {
                const k = key(Number(cell.dataset.r), Number(cell.dataset.c));
                cell.classList.toggle('is-found', foundCells.has(k));
                cell.classList.toggle('is-sel', sel.has(k));
            }
        }

        function tryLine(a, b) {
            const cells = lineCells(a, b);
            start = null;
            preview = [];
            if (cells) {
                const i = game.words.findIndex((w, j) => !found.has(j) && (same(w.cells, cells) || same(w.cells, [...cells].reverse())));
                if (i >= 0) {
                    found.add(i);
                    if (found.size === game.words.length) cheer(cfg, 'win');
                    else cheer(cfg);
                    drawSide();
                }
            }
            paint();
        }

        gridEl.addEventListener('pointerdown', (ev) => {
            if (revealed) return;
            const cell = cellAt(ev);
            if (!cell) return;
            ev.preventDefault();
            if (start && (start[0] !== cell[0] || start[1] !== cell[1])) { tryLine(start, cell); return; }
            start = cell;
            dragging = true;
            preview = [cell];
            gridEl.setPointerCapture?.(ev.pointerId);
            paint();
        });
        gridEl.addEventListener('pointermove', (ev) => {
            if (!dragging || !start) return;
            const cell = cellAt(ev);
            if (!cell) return;
            preview = lineCells(start, cell) ?? [start];
            paint();
        });
        const up = (ev) => {
            if (!dragging) return;
            dragging = false;
            const cell = cellAt(ev);
            // gleiche Zelle: als ersten Buchstaben merken und auf den zweiten Tipp warten
            if (!cell || (cell[0] === start[0] && cell[1] === start[1])) { preview = []; paint(); return; }
            tryLine(start, cell);
        };
        gridEl.addEventListener('pointerup', up);
        gridEl.addEventListener('pointercancel', () => { dragging = false; preview = []; paint(); });

        function drawSide() {
            const all = game.words.length;
            const list = el('ul', { class: 'wsg-list' });
            if (cfg.list !== 'none') {
                game.words.forEach((w, i) => {
                    const label = cfg.list === 'hints' && w.hint ? w.hint : w.term;
                    const done = found.has(i) || revealed;
                    list.append(el('li', { class: done ? 'is-done' : '' }, done && cfg.list === 'hints' && w.hint ? `${w.hint} → ${w.term}` : label));
                });
            }
            const newBtn = el('button', { type: 'button', class: 'w-chip' }, icon('refresh-cw'), ' Neues Gitter');
            newBtn.addEventListener('click', () => { newGame(); drawSide(); paint(); });
            const solve = el('button', { type: 'button', class: 'w-chip', disabled: revealed || found.size === all }, icon('eye'), ' Lösung');
            solve.addEventListener('click', () => { revealed = true; start = null; drawSide(); paint(); });
            fill(side,
                cfg.title ? el('div', { class: 'wsg-title' }, cfg.title) : null,
                el('div', { class: 'wsg-count' }, `${revealed ? all : found.size} von ${all} gefunden`),
                found.size === all && all > 0 ? banner('Alle gefunden!', 'ok') : null,
                list,
                game.skipped.length ? el('div', { class: 'wsg-skip' }, `Nicht untergebracht: ${game.skipped.join(', ')}`) : null,
                el('div', { class: 'w-controls wsg-ctrl' }, newBtn, solve),
            );
        }

        function draw() {
            if (!game.words.length) { fill(wrap, emptyHint('Begriffe in den Einstellungen eintragen')); return; }
            fill(wrap, el('div', { class: 'wsg-board' }, gridEl), side);
            drawSide();
            paint();
        }

        newGame();
        draw();
        return {
            update(c) {
                const regen = c.words !== cfg.words || c.level !== cfg.level;
                cfg = c;
                if (regen) newGame();
                draw();
            },
            destroy() {},
        };
    },

    settings: (config, env) => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        termsField('wordsearch', env),
        { key: 'level', label: 'Richtungen', type: 'segmented', options: [{ value: 'easy', label: 'Leicht: → ↓' }, { value: 'medium', label: 'Mittel: + diagonal' }, { value: 'hard', label: 'Schwer: + rückwärts' }] },
        { key: 'list', label: 'Wortliste daneben', type: 'segmented', options: [{ value: 'terms', label: 'Begriffe' }, { value: 'hints', label: 'Nur Hinweise' }, { value: 'none', label: 'Keine' }] },
        soundField(),
        { type: 'hint', text: 'Höchstens 15 Begriffe mit je höchstens 16 Buchstaben. Umlaute stehen im Gitter als AE, OE, UE und ß als SS; Leerzeichen und Bindestriche entfallen.' },
    ],

    thumb(c, r, config, colors) {
        const n = 7;
        const s = Math.min(r.w * 0.6, r.h * 0.86) / n;
        const x0 = r.x + r.w * 0.05;
        const y0 = r.y + (r.h - s * n) / 2;
        c.fillStyle = colors.accent;
        c.globalAlpha = 0.3;
        c.fillRect(x0 + s, y0 + s * 2, s * 5, s);
        c.globalAlpha = 1;
        c.fillStyle = colors.fg;
        c.font = `700 ${s * 0.6}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        const letters = 'MAGNETLUPESCHALLKOMPASSENERGIESPIEGELSTROM';
        for (let i = 0; i < n * n; i++) c.fillText(letters[i % letters.length], x0 + (i % n) * s + s / 2, y0 + Math.floor(i / n) * s + s / 2);
        c.textAlign = 'left';
        c.fillStyle = colors.muted;
        for (let i = 0; i < 5; i++) c.fillRect(r.x + r.w * 0.7, r.y + r.h * (0.2 + i * 0.13), r.w * 0.22, Math.max(1, r.h * 0.05));
    },
};
