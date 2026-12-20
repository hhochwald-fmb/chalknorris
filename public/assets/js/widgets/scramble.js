// Buchstabensalat: Die Buchstaben eines Begriffs liegen gemischt da und werden der Reihe nach angetippt.
// Tippen auf einen gelegten Buchstaben legt ihn zurück. Ist alles belegt, wird geprüft.

import { el, icon } from '../core/ui.js';
import { DEFAULT_TERMS, parseTerms, termsField, soundField, cheer, banner, emptyHint, upper, fill } from './game-kit.js';
import { shuffle } from './common.js';

export default {
    type: 'scramble',
    label: 'Buchstabensalat',
    icon: 'shuffle',
    size: { w: 46, h: 42 },
    defaults: () => ({ words: DEFAULT_TERMS, title: '', showHint: true, sound: true }),

    render(body, config) {
        let cfg = config;
        let terms = [];
        let order = [];
        let pos = 0;
        let tiles = []; // { id, ch }
        let placed = []; // je Buchstabenplatz: Kachel-Id oder null
        let state = 'play'; // play | wrong | won | solved

        const wrap = el('div', { class: 'sc' });
        body.append(wrap);

        const word = () => terms[order[pos]] ?? null;
        const targetChars = () => [...(word()?.term ?? '')].filter((ch) => ch !== ' ').map(upper);

        function newWord() {
            const target = targetChars();
            let mixed = shuffle(target.map((ch, id) => ({ id, ch })));
            // nicht zufällig schon richtig herum
            for (let i = 0; i < 6 && target.length > 1 && mixed.map((t) => t.ch).join('') === target.join(''); i++) mixed = shuffle(mixed);
            tiles = mixed;
            placed = target.map(() => null);
            state = 'play';
        }

        function reset(reshuffle) {
            terms = parseTerms(cfg.words);
            if (reshuffle || order.length !== terms.length) { order = shuffle(terms.map((_, i) => i)); pos = 0; }
            newWord();
        }

        const tileById = (id) => tiles.find((t) => t.id === id);

        function check() {
            if (placed.some((p) => p === null)) { state = 'play'; return; }
            const ok = placed.map((id) => tileById(id).ch).join('') === targetChars().join('');
            state = ok ? 'won' : 'wrong';
            if (ok) cheer(cfg, 'win');
        }

        function place(id) {
            if (state === 'won' || state === 'solved') return;
            const free = placed.indexOf(null);
            if (free < 0 || placed.includes(id)) return;
            placed[free] = id;
            check();
            draw();
        }

        function unplace(i) {
            if (state === 'won' || state === 'solved' || placed[i] === null) return;
            placed[i] = null;
            state = 'play';
            draw();
        }

        /** Tipp: ab dem ersten falschen Platz leeren und dort den richtigen Buchstaben legen. */
        function hint() {
            const target = targetChars();
            let k = placed.findIndex((id, i) => id === null || tileById(id).ch !== target[i]);
            if (k < 0) return;
            for (let i = k; i < placed.length; i++) placed[i] = null;
            const t = tiles.find((x) => x.ch === target[k] && !placed.includes(x.id));
            if (t) placed[k] = t.id;
            check();
            draw();
        }

        function draw() {
            const w = word();
            if (!w) { fill(wrap, emptyHint('Begriffe in den Einstellungen eintragen')); return; }
            const done = state === 'won' || state === 'solved';

            // Plätze mit Lücken an den Leerzeichen
            const slots = el('div', { class: `sc-slots ${state === 'wrong' ? 'is-wrong' : ''} ${state === 'won' ? 'is-won' : ''}` });
            let k = 0;
            const target = targetChars();
            for (const ch of w.term) {
                if (ch === ' ') { slots.append(el('span', { class: 'sc-gap' })); continue; }
                const i = k++;
                const id = placed[i];
                const letter = state === 'solved' ? target[i] : (id === null ? '' : tileById(id).ch);
                const b = el('button', { type: 'button', class: `sc-slot ${letter ? 'is-filled' : ''}`, disabled: !letter || done, 'aria-label': letter ? `${letter} zurücklegen` : 'leerer Platz' }, letter);
                b.addEventListener('click', () => unplace(i));
                slots.append(b);
            }

            const pool = el('div', { class: 'sc-pool' });
            for (const t of tiles) {
                const used = placed.includes(t.id) || state === 'solved';
                const b = el('button', { type: 'button', class: `sc-tile ${used ? 'is-used' : ''}`, disabled: used || done, 'aria-label': `Buchstabe ${t.ch}` }, t.ch);
                b.addEventListener('click', () => place(t.id));
                pool.append(b);
            }

            const tip = el('button', { type: 'button', class: 'w-chip', disabled: done }, icon('lightbulb'), ' Tipp');
            tip.addEventListener('click', hint);
            const clear = el('button', { type: 'button', class: 'w-chip', disabled: done }, icon('eraser'), ' Leeren');
            clear.addEventListener('click', () => { placed = placed.map(() => null); state = 'play'; draw(); });
            const solve = el('button', { type: 'button', class: 'w-chip', disabled: done }, icon('eye'), ' Lösung');
            solve.addEventListener('click', () => { state = 'solved'; draw(); });
            const next = el('button', { type: 'button', class: 'w-chip' }, icon('skip-forward'), terms.length > 1 ? ` Weiter (${pos + 1}/${terms.length})` : ' Neu mischen');
            next.addEventListener('click', () => { pos = (pos + 1) % terms.length; if (pos === 0) order = shuffle(order); newWord(); draw(); });

            fill(wrap,
                cfg.title ? el('div', { class: 'sc-title' }, cfg.title) : null,
                cfg.showHint && w.hint ? el('div', { class: 'sc-hint' }, icon('lightbulb'), el('span', {}, w.hint)) : null,
                slots,
                state === 'won' ? banner('Richtig!', 'ok') : state === 'wrong' ? el('div', { class: 'sc-msg' }, 'Noch nicht richtig – tippe auf einen Buchstaben, um ihn zurückzulegen.') : pool,
                el('div', { class: 'w-controls' }, tip, clear, solve, next),
            );
        }

        reset(true);
        draw();
        return {
            update(c) { const changed = c.words !== cfg.words; cfg = c; if (changed) reset(true); draw(); },
            destroy() {},
        };
    },

    settings: (config, env) => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        termsField('scramble', env),
        { key: 'showHint', label: 'Hinweis zum Begriff zeigen', type: 'checkbox' },
        soundField(),
        { type: 'hint', text: 'Bei Begriffen aus mehreren Wörtern bleiben die Lücken sichtbar. Groß- und Kleinschreibung zählt nicht.' },
    ],

    thumb(c, r, config, colors) {
        const letters = [...'SALAT'];
        const s = Math.min(r.w / 7, r.h / 3.2);
        letters.forEach((ch, i) => {
            const x = r.x + (r.w - letters.length * s * 1.15) / 2 + i * s * 1.15;
            const y = r.y + r.h * 0.3 + (i % 2 ? s * 0.25 : -s * 0.1);
            c.fillStyle = colors.accent;
            c.fillRect(x, y, s, s);
            c.fillStyle = colors.bg;
            c.font = `800 ${s * 0.6}px Inter, sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText(ch, x + s / 2, y + s / 2);
        });
        c.textAlign = 'left';
    },
};
