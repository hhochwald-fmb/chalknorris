// Karteikarten: Vorderseite antippen → Karte dreht sich und zeigt die Rückseite. Blättern, Mischen.

import { el, icon } from '../core/ui.js';
import { renderMath } from './math.js';

/** „Vorderseite | Rückseite“ pro Zeile. */
export function parseCards(text) {
    return String(text ?? '').split('\n').map((line) => {
        const i = line.indexOf('|');
        return i < 0 ? { front: line.trim(), back: '' } : { front: line.slice(0, i).trim(), back: line.slice(i + 1).trim() };
    }).filter((c) => c.front).slice(0, 60);
}

export default {
    type: 'flashcards',
    label: 'Karteikarten',
    icon: 'layers-2',
    size: { w: 34, h: 38 },
    defaults: () => ({ cards: 'Einheit der Kraft | Newton (N)\nFormel für die Dichte | $\\rho = \\frac{m}{V}$\nWer entdeckte die Gravitation? | Isaac Newton', title: '' }),

    render(body, config) {
        let cfg = config;
        let order = [];
        let pos = 0;
        let flipped = false;
        const card = el('button', { type: 'button', class: 'fc-card', 'aria-label': 'Karte umdrehen' });
        const counter = el('span', { class: 'fc-count' });
        const prev = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Vorherige Karte' }, icon('chevron-left'));
        const next = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Nächste Karte' }, icon('chevron-right'));
        const shuffle = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Mischen', title: 'Mischen' }, icon('shuffle'));
        const title = el('div', { class: 'fc-title' });
        body.append(el('div', { class: 'fc' }, title, card, el('div', { class: 'w-controls fc-nav' }, prev, counter, next, shuffle)));

        const reset = () => { order = parseCards(cfg.cards).map((_, i) => i); pos = 0; flipped = false; };
        function draw() {
            const cards = parseCards(cfg.cards);
            title.textContent = cfg.title || '';
            title.hidden = !cfg.title;
            if (!cards.length) {
                card.replaceChildren(el('span', { class: 'rn-empty' }, 'Karten in den Einstellungen eintragen'));
                counter.textContent = '';
                return;
            }
            pos = Math.min(pos, cards.length - 1);
            const c = cards[order[pos] ?? pos] ?? cards[0];
            card.classList.toggle('is-flipped', flipped);
            card.replaceChildren(
                el('span', { class: 'fc-side' }, flipped ? 'Rückseite' : 'Vorderseite'),
                el('span', { class: 'fc-text' }, flipped ? (c.back || '–') : c.front),
                el('span', { class: 'fc-hint' }, flipped ? '' : 'Antippen zum Umdrehen'));
            counter.textContent = `${pos + 1} / ${cards.length}`;
            prev.disabled = pos === 0;
            next.disabled = pos >= cards.length - 1;
            renderMath(card);
        }
        card.addEventListener('click', () => {
            flipped = !flipped;
            card.classList.remove('fc-turn');
            void card.offsetWidth;
            card.classList.add('fc-turn');
            draw();
        });
        prev.addEventListener('click', () => { pos = Math.max(0, pos - 1); flipped = false; draw(); });
        next.addEventListener('click', () => { pos += 1; flipped = false; draw(); });
        shuffle.addEventListener('click', () => {
            for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
            pos = 0;
            flipped = false;
            draw();
        });
        reset();
        draw();
        return {
            update(c) { const changed = c.cards !== cfg.cards; cfg = c; if (changed) reset(); draw(); },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        { key: 'cards', label: 'Karten: eine pro Zeile, „Vorderseite | Rückseite“', type: 'textarea', rows: 8 },
        { type: 'hint', text: 'Beispiel: „Einheit der Arbeit | Joule (J)“. Formeln in $…$ werden dargestellt.' },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.accent;
        c.globalAlpha = 0.25;
        c.fillRect(r.x + r.w * 0.16, r.y + r.h * 0.12, r.w * 0.72, r.h * 0.56);
        c.globalAlpha = 1;
        c.fillStyle = colors.accent;
        c.fillRect(r.x + r.w * 0.12, r.y + r.h * 0.18, r.w * 0.72, r.h * 0.56);
        c.fillStyle = colors.bg;
        c.font = `700 ${Math.max(5, r.h * 0.09)}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(parseCards(config.cards)[0]?.front ?? '', r.x + r.w * 0.48, r.y + r.h * 0.46, r.w * 0.64);
        c.textAlign = 'left';
    },
};
