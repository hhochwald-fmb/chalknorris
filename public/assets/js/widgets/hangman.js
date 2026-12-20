// Galgenmännchen: Begriff erraten, Buchstaben auf einer großen Tastatur antippen (oder tippen).
// Bild wahlweise klassischer Galgen oder ein Schneemann, der bei jedem Fehler weiter schmilzt.

import { el, icon } from '../core/ui.js';
import { DEFAULT_TERMS, parseTerms, termsField, soundField, cheer, banner, emptyHint, upper, fill } from './game-kit.js';
import { shuffle } from './common.js';

const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'Ä', 'Ö', 'Ü', 'ß'];
const isKey = (ch) => KEYS.includes(upper(ch));
const NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs, cls = '') {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (cls) n.setAttribute('class', cls);
    return n;
}

// Galgen: Teile kommen nacheinander dazu
const GALLOWS = [
    () => svgEl('line', { x1: 8, y1: 112, x2: 72, y2: 112 }),
    () => svgEl('line', { x1: 24, y1: 112, x2: 24, y2: 10 }),
    () => svgEl('line', { x1: 24, y1: 10, x2: 70, y2: 10 }),
    () => svgEl('line', { x1: 24, y1: 30, x2: 44, y2: 10 }),
    () => svgEl('line', { x1: 70, y1: 10, x2: 70, y2: 24 }),
    () => svgEl('circle', { cx: 70, cy: 33, r: 9 }),
    () => svgEl('line', { x1: 70, y1: 42, x2: 70, y2: 72 }),
    () => svgEl('line', { x1: 70, y1: 50, x2: 58, y2: 63 }),
    () => svgEl('line', { x1: 70, y1: 50, x2: 82, y2: 63 }),
    () => svgEl('line', { x1: 70, y1: 72, x2: 60, y2: 92 }),
    () => svgEl('line', { x1: 70, y1: 72, x2: 80, y2: 92 }),
];

// Schneemann: Teile verschwinden nacheinander, am Ende bleibt eine Pfütze
const SNOWMAN = [
    ['hat', () => [svgEl('rect', { x: 41, y: 9, width: 18, height: 13, rx: 1 }, 'hm-dark'), svgEl('line', { x1: 36, y1: 22, x2: 64, y2: 22 }, 'hm-dark-line')]],
    ['scarf', () => [svgEl('rect', { x: 39, y: 41, width: 22, height: 5, rx: 2 }, 'hm-red'), svgEl('rect', { x: 54, y: 44, width: 5, height: 12, rx: 2 }, 'hm-red')]],
    ['armL', () => [svgEl('line', { x1: 36, y1: 60, x2: 18, y2: 48 }, 'hm-branch')]],
    ['armR', () => [svgEl('line', { x1: 64, y1: 60, x2: 82, y2: 48 }, 'hm-branch')]],
    ['buttons', () => [56, 64, 72].map((y) => svgEl('circle', { cx: 50, cy: y, r: 1.8 }, 'hm-dot'))],
    ['nose', () => [svgEl('path', { d: 'M50 33 L62 35 L50 37 Z' }, 'hm-orange')]],
    ['eyes', () => [svgEl('circle', { cx: 46, cy: 29, r: 1.6 }, 'hm-dot'), svgEl('circle', { cx: 54, cy: 29, r: 1.6 }, 'hm-dot')]],
    ['head', () => [svgEl('circle', { cx: 50, cy: 32, r: 10 }, 'hm-snow')]],
    ['middle', () => [svgEl('circle', { cx: 50, cy: 62, r: 15 }, 'hm-snow')]],
    ['base', () => [svgEl('circle', { cx: 50, cy: 94, r: 20 }, 'hm-snow')]],
];
const SNOW_ORDER = ['base', 'middle', 'head', 'eyes', 'nose', 'buttons', 'armL', 'armR', 'scarf', 'hat']; // Zeichenreihenfolge

/** Bild für einen Anteil der verbrauchten Versuche (0…1). */
function picture(kind, frac, fresh = false) {
    const svg = svgEl('svg', { viewBox: '0 0 100 120', 'aria-hidden': 'true' }, `hm-pic hm-${kind}`);
    if (kind === 'snowman') {
        const gone = Math.round(frac * SNOWMAN.length);
        const removed = new Set(SNOWMAN.slice(0, gone).map(([k]) => k));
        // Sonne wird größer, je mehr fehlt
        if (gone > 0) svg.append(svgEl('circle', { cx: 88, cy: 14, r: 4 + gone * 0.9 }, 'hm-sun'));
        svg.append(svgEl('line', { x1: 4, y1: 114, x2: 96, y2: 114 }, 'hm-ground'));
        if (gone >= SNOWMAN.length) svg.append(svgEl('ellipse', { cx: 50, cy: 112, rx: 30, ry: 4 }, 'hm-puddle'));
        const parts = new Map(SNOWMAN);
        for (const k of SNOW_ORDER) if (!removed.has(k)) svg.append(...parts.get(k)());
        return svg;
    }
    // Noch fehlende Teile blass vorgezeichnet, damit das Bild nicht leer startet
    const shown = Math.round(frac * GALLOWS.length);
    GALLOWS.forEach((f, i) => {
        const n = f();
        if (i >= shown) n.setAttribute('class', 'hm-ghost');
        else if (fresh && i === shown - 1) n.setAttribute('class', 'hm-new');
        svg.append(n);
    });
    return svg;
}

export default {
    type: 'hangman',
    label: 'Galgenmännchen',
    icon: 'spell-check',
    size: { w: 50, h: 56 },
    defaults: () => ({ words: DEFAULT_TERMS, title: '', picture: 'gallows', lives: 10, hint: 'button', sound: true }),

    render(body, config) {
        let cfg = config;
        let terms = [];
        let order = [];
        let pos = 0;
        let guessed = new Set();
        let errors = 0;
        let showHint = false;
        let solved = false;
        let drawnErrors = 0; // für die Animation nur beim neuen Fehler

        const wrap = el('div', { class: 'hm', tabindex: '0' });
        body.append(wrap);

        const word = () => terms[order[pos]] ?? null;
        const lives = () => Math.max(3, Math.min(15, Number(cfg.lives) || 10));
        const letters = () => [...(word()?.term ?? '')].filter(isKey).map(upper);
        const won = () => letters().length > 0 && letters().every((l) => guessed.has(l));
        const lost = () => errors >= lives();

        function newRound(reshuffle = false) {
            terms = parseTerms(cfg.words);
            if (reshuffle || order.length !== terms.length) { order = shuffle(terms.map((_, i) => i)); pos = 0; }
            guessed = new Set();
            errors = 0;
            showHint = false;
            solved = false;
        }

        function guess(key) {
            if (!word() || won() || lost() || solved || guessed.has(key)) return;
            guessed.add(key);
            if (!letters().includes(key)) errors++;
            if (won()) cheer(cfg, 'win');
            draw();
        }

        function draw() {
            const hadFocus = wrap.contains(document.activeElement);
            render();
            drawnErrors = errors;
            if (hadFocus && !wrap.contains(document.activeElement)) wrap.focus({ preventScroll: true });
        }

        function render() {
            const w = word();
            wrap.className = `hm pic-${cfg.picture === 'snowman' ? 'snowman' : 'gallows'}`;
            if (!w) { fill(wrap, emptyHint('Begriffe in den Einstellungen eintragen')); return; }
            const over = won() || lost() || solved;

            const slots = el('div', { class: 'hm-word', 'aria-label': 'Gesuchter Begriff' });
            for (const ch of w.term) {
                if (ch === ' ') { slots.append(el('span', { class: 'hm-gap' })); continue; }
                if (!isKey(ch)) { slots.append(el('span', { class: 'hm-slot is-fixed' }, ch)); continue; }
                const known = guessed.has(upper(ch));
                slots.append(el('span', { class: `hm-slot ${known ? 'is-known' : ''} ${!known && over ? 'is-missed' : ''}` }, known || over ? upper(ch) : ''));
            }

            const keyboard = el('div', { class: 'hm-keys' });
            for (const k of KEYS) {
                const used = guessed.has(k);
                const hit = used && letters().includes(k);
                const b = el('button', { type: 'button', class: `hm-key ${used ? (hit ? 'is-hit' : 'is-miss') : ''}`, disabled: used || over, 'aria-label': `Buchstabe ${k}` }, k);
                b.addEventListener('click', () => guess(k));
                keyboard.append(b);
            }

            const hintText = w.hint && (cfg.hint === 'always' || showHint) ? el('div', { class: 'hm-hint' }, icon('lightbulb'), el('span', {}, w.hint)) : null;
            const hintBtn = w.hint && cfg.hint === 'button' && !showHint && !over ? el('button', { type: 'button', class: 'w-chip' }, icon('lightbulb'), ' Tipp') : null;
            hintBtn?.addEventListener('click', () => { showHint = true; draw(); });
            const solve = el('button', { type: 'button', class: 'w-chip', disabled: over }, icon('eye'), ' Lösung');
            solve.addEventListener('click', () => { solved = true; draw(); });
            const next = el('button', { type: 'button', class: 'w-chip' }, icon('skip-forward'), terms.length > 1 ? ` Nächstes Wort (${pos + 1}/${terms.length})` : ' Neu');
            next.addEventListener('click', () => { pos = (pos + 1) % terms.length; if (pos === 0) order = shuffle(order); newRound(); draw(); });

            const status = won() ? banner('Richtig!', 'ok') : lost() ? banner('Leider verloren', 'bad') : null;
            const lifeText = el('div', { class: 'hm-lives' }, `${lives() - errors} ${lives() - errors === 1 ? 'Versuch' : 'Versuche'} übrig`);

            fill(wrap,
                el('div', { class: 'hm-left' }, picture(cfg.picture === 'snowman' ? 'snowman' : 'gallows', errors / lives(), errors !== drawnErrors), lifeText),
                el('div', { class: 'hm-main' },
                    cfg.title ? el('div', { class: 'hm-title' }, cfg.title) : null,
                    hintText, slots, status ?? keyboard,
                    el('div', { class: 'w-controls hm-ctrl' }, hintBtn, solve, next)),
            );
        }

        // Tastatur am Gerät (wenn das Widget den Fokus hat)
        wrap.addEventListener('keydown', (ev) => {
            if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.key.length !== 1) return;
            const k = upper(ev.key);
            // Buchstaben gehören dem Spiel, nicht den Präsentations-Kürzeln (F = Vollbild, B = schwarz)
            if (KEYS.includes(k)) { ev.preventDefault(); ev.stopPropagation(); guess(k); }
        });

        newRound(true);
        draw();
        return {
            update(c) {
                const changed = c.words !== cfg.words;
                cfg = c;
                if (changed) newRound(true);
                draw();
            },
            destroy() {},
        };
    },

    settings: (config, env) => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        termsField('hangman', env),
        { key: 'picture', label: 'Bild', type: 'segmented', options: [{ value: 'gallows', label: 'Galgen' }, { value: 'snowman', label: 'Schmelzender Schneemann' }] },
        { key: 'lives', label: 'Fehlversuche', type: 'number', min: 3, max: 15 },
        { key: 'hint', label: 'Hinweis zum Begriff', type: 'segmented', options: [{ value: 'button', label: 'Auf Knopfdruck' }, { value: 'always', label: 'Immer zeigen' }, { value: 'never', label: 'Nie' }] },
        soundField(),
        { type: 'hint', text: 'Die Reihenfolge der Begriffe wird gemischt. Leerzeichen, Ziffern und Bindestriche sind gleich sichtbar.' },
    ],

    thumb(c, r, config, colors) {
        c.strokeStyle = colors.fg;
        c.lineWidth = Math.max(1, r.h * 0.025);
        const x = r.x + r.w * 0.1;
        const y = r.y + r.h * 0.12;
        const h = r.h * 0.6;
        c.beginPath();
        c.moveTo(x, y + h); c.lineTo(x + r.w * 0.2, y + h);
        c.moveTo(x + r.w * 0.06, y + h); c.lineTo(x + r.w * 0.06, y); c.lineTo(x + r.w * 0.2, y); c.lineTo(x + r.w * 0.2, y + h * 0.15);
        c.stroke();
        c.fillStyle = colors.accent;
        for (let i = 0; i < 6; i++) c.fillRect(r.x + r.w * (0.38 + i * 0.09), r.y + r.h * 0.5, r.w * 0.06, Math.max(1, r.h * 0.03));
        c.fillStyle = colors.muted;
        for (let i = 0; i < 14; i++) c.fillRect(r.x + r.w * (0.38 + (i % 7) * 0.08), r.y + r.h * (0.66 + Math.floor(i / 7) * 0.12), r.w * 0.06, r.h * 0.09);
    },
};
