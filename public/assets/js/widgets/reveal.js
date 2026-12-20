// Bild aufdecken: Ein Bild liegt unter nummerierten Feldern, die nach und nach verschwinden.
// Wer erkennt zuerst, was es ist? Felder antippen oder zufällig aufdecken lassen.

import { el, icon } from '../core/ui.js';
import { pickMedia } from './common.js';
import { soundField, cheer, fill } from './game-kit.js';

export default {
    type: 'reveal',
    label: 'Bild aufdecken',
    icon: 'eye',
    size: { w: 44, h: 58 },
    defaults: () => ({ mediaId: null, solution: '', cols: 5, rows: 4, numbers: true, sound: true }),

    render(body, config, ctx) {
        let cfg = config;
        let open = new Set();
        let showSolution = false;

        const wrap = el('div', { class: 'rv' });
        body.append(wrap);

        const cols = () => Math.max(2, Math.min(10, Number(cfg.cols) || 5));
        const rows = () => Math.max(2, Math.min(8, Number(cfg.rows) || 4));
        const total = () => cols() * rows();

        async function choose() {
            const m = await pickMedia({ type: 'image', title: 'Bild zum Aufdecken auswählen' });
            if (m) { cfg = { ...cfg, mediaId: m.id }; ctx.updateConfig({ mediaId: m.id }); open = new Set(); draw(); }
        }

        function uncover(i) {
            open.add(i);
            if (open.size === total()) cheer(cfg);
            draw();
        }

        function draw() {
            if (!cfg.mediaId) {
                const b = el('button', { type: 'button', class: 'w-empty', disabled: !ctx.editing }, icon('image-plus'), el('span', {}, ctx.editing ? 'Bild auswählen' : 'Kein Bild'));
                b.addEventListener('click', choose);
                fill(wrap, b);
                return;
            }
            const tiles = el('div', { class: 'rv-tiles' });
            tiles.style.setProperty('--cols', String(cols()));
            tiles.style.setProperty('--rows', String(rows()));
            for (let i = 0; i < total(); i++) {
                const b = el('button', { type: 'button', class: `rv-tile ${open.has(i) ? 'is-open' : ''}`, disabled: open.has(i), 'aria-label': `Feld ${i + 1} aufdecken` }, cfg.numbers ? String(i + 1) : '');
                b.addEventListener('click', () => uncover(i));
                tiles.append(b);
            }
            const pic = el('div', { class: 'rv-pic' }, el('img', { src: `/media/${Number(cfg.mediaId)}`, alt: '', draggable: 'false' }), tiles);

            const hidden = [...Array(total()).keys()].filter((i) => !open.has(i));
            const rnd = el('button', { type: 'button', class: 'w-chip', disabled: !hidden.length }, icon('dices'), ' Zufälliges Feld');
            rnd.addEventListener('click', () => { if (hidden.length) uncover(hidden[Math.floor(Math.random() * hidden.length)]); });
            const all = el('button', { type: 'button', class: 'w-chip', disabled: !hidden.length }, icon('eye'), ' Alles aufdecken');
            all.addEventListener('click', () => { open = new Set([...Array(total()).keys()]); showSolution = true; draw(); });
            const sol = cfg.solution && !showSolution ? el('button', { type: 'button', class: 'w-chip' }, icon('lightbulb'), ' Lösung') : null;
            sol?.addEventListener('click', () => { showSolution = true; draw(); });
            const again = el('button', { type: 'button', class: 'w-chip' }, icon('rotate-ccw'), ' Neu');
            again.addEventListener('click', () => { open = new Set(); showSolution = false; draw(); });

            fill(wrap,
                pic,
                showSolution && cfg.solution ? el('div', { class: 'rv-solution' }, cfg.solution) : null,
                el('div', { class: 'w-controls rv-ctrl' }, el('span', { class: 'rv-count' }, `${open.size} / ${total()}`), rnd, all, sol, again),
            );
        }

        draw();
        return {
            update(c) {
                const changed = c.mediaId !== cfg.mediaId || c.cols !== cfg.cols || c.rows !== cfg.rows;
                cfg = c;
                if (changed) { open = new Set(); showSolution = false; }
                draw();
            },
            destroy() {},
        };
    },

    settings: () => [
        {
            key: 'mediaId', type: 'custom', render(node, current, set) {
                const b = el('button', { type: 'button', class: 'btn btn-block' }, icon('image'), current.mediaId ? 'Anderes Bild wählen …' : 'Bild wählen …');
                b.addEventListener('click', async () => {
                    const m = await pickMedia({ type: 'image', title: 'Bild zum Aufdecken auswählen' });
                    if (m) set({ mediaId: m.id });
                });
                node.append(b);
            },
        },
        { key: 'solution', label: 'Lösung (wird erst auf Knopfdruck gezeigt)', maxlength: 120 },
        { key: 'cols', label: 'Felder nebeneinander', type: 'number', min: 2, max: 10 },
        { key: 'rows', label: 'Felder untereinander', type: 'number', min: 2, max: 8 },
        { key: 'numbers', label: 'Felder nummerieren (z. B. „Feld 7, bitte!“)', type: 'checkbox' },
        soundField(),
        { type: 'hint', text: 'Das Bild füllt die ganze Fläche; Ränder können abgeschnitten werden.' },
    ],

    thumb(c, r, config, colors) {
        const cols = 5;
        const rows = 4;
        const w = (r.w * 0.9) / cols;
        const h = (r.h * 0.84) / rows;
        const open = new Set([6, 7, 12]);
        for (let i = 0; i < cols * rows; i++) {
            c.fillStyle = open.has(i) ? colors.muted : colors.accent;
            c.globalAlpha = open.has(i) ? 0.35 : 1;
            c.fillRect(r.x + r.w * 0.05 + (i % cols) * w + 1, r.y + r.h * 0.08 + Math.floor(i / cols) * h + 1, w - 2, h - 2);
        }
        c.globalAlpha = 1;
    },
};
