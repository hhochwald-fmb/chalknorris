// Memory: Paare finden. Mit Hinweis bilden „Begriff | Hinweis“ ein Paar, sonst zwei gleiche Karten.
// Teams spielen abwechselnd; wer ein Paar findet, ist noch einmal dran.

import { el, icon } from '../core/ui.js';
import { renderMath } from './math.js';
import { DEFAULT_TERMS, parseTerms, termsField, teamsFields, soundField, teamsOf, teamColor, awardPoints, cheer, banner, emptyHint, fill } from './game-kit.js';
import { shuffle } from './common.js';

export default {
    type: 'memory',
    label: 'Memory',
    icon: 'layout-grid',
    size: { w: 56, h: 66 },
    defaults: () => ({ words: DEFAULT_TERMS, title: '', pairs: 8, teams: 'Team A\nTeam B', sound: true }),

    render(body, config) {
        let cfg = config;
        let cards = []; // { id, pair, text, kind }
        let open = [];
        let matched = new Map(); // Karten-Id → Team-Index (−1 ohne Teams)
        let scores = [];
        let turn = 0;
        let moves = 0;
        let timer = 0;

        const wrap = el('div', { class: 'mm' });
        const board = el('div', { class: 'mm-board' });
        const head = el('div', { class: 'mm-head' });
        const foot = el('div', { class: 'w-controls mm-ctrl' });
        body.append(wrap);

        const teams = () => teamsOf(cfg);

        function newGame() {
            clearTimeout(timer);
            const n = Math.max(2, Math.min(12, Number(cfg.pairs) || 8));
            const chosen = shuffle(parseTerms(cfg.words)).slice(0, n);
            const list = [];
            chosen.forEach((t, pair) => {
                list.push({ pair, text: t.term, kind: 'term' });
                list.push({ pair, text: t.hint || t.term, kind: t.hint ? 'hint' : 'term' });
            });
            cards = shuffle(list).map((c, id) => ({ ...c, id }));
            open = [];
            matched = new Map();
            scores = teams().map(() => 0);
            turn = 0;
            moves = 0;
        }

        /** Spalten so wählen, dass die Karten möglichst groß werden (Karten etwa 4:3). */
        function layout() {
            const r = board.getBoundingClientRect();
            const n = cards.length;
            if (!n || !r.width || !r.height) return;
            let best = { cols: Math.ceil(Math.sqrt(n)), size: 0 };
            for (let cols = 1; cols <= n; cols++) {
                const rows = Math.ceil(n / cols);
                const size = Math.min(r.width / cols, (r.height / rows) * 1.33);
                if (size > best.size) best = { cols, size };
            }
            board.style.setProperty('--cols', String(best.cols));
            board.style.setProperty('--rows', String(Math.ceil(n / best.cols)));
        }

        function flip(card) {
            if (open.length >= 2 || matched.has(card.id) || open.includes(card.id)) return;
            open.push(card.id);
            if (open.length === 2) {
                moves++;
                const [a, b] = open.map((id) => cards[id]);
                if (a.pair === b.pair) {
                    const team = teams().length ? turn : -1;
                    matched.set(a.id, team);
                    matched.set(b.id, team);
                    open = [];
                    if (team >= 0) { scores[team]++; awardPoints(body, teams()[team], 1); }
                    cheer(cfg, matched.size === cards.length ? 'win' : 'ok');
                } else {
                    timer = setTimeout(closeOpen, 1600);
                }
            }
            draw();
        }

        function closeOpen() {
            clearTimeout(timer);
            if (open.length < 2) return;
            open = [];
            if (teams().length) turn = (turn + 1) % teams().length;
            draw();
        }

        function draw() {
            if (!cards.length) { fill(wrap, emptyHint('Begriffe in den Einstellungen eintragen')); return; }
            const t = teams();
            const doneAll = matched.size === cards.length;

            // Kopf: Teams mit Punkten, wer dran ist
            fill(head, cfg.title ? el('div', { class: 'mm-title' }, cfg.title) : null);
            if (t.length) {
                const bar = el('div', { class: 'mm-teams' });
                t.forEach((name, i) => {
                    const chip = el('div', { class: `mm-team ${i === turn && !doneAll ? 'is-turn' : ''}` }, el('span', {}, name), el('b', {}, String(scores[i] ?? 0)));
                    chip.style.setProperty('--team', teamColor(name, i));
                    bar.append(chip);
                });
                head.append(bar);
            } else {
                head.append(el('div', { class: 'mm-info' }, `${matched.size / 2} von ${cards.length / 2} Paaren · ${moves} Züge`));
            }

            fill(board, ...cards.map((c) => {
                const isOpen = open.includes(c.id) || matched.has(c.id);
                const team = matched.get(c.id);
                const b = el('button', { type: 'button', class: `mm-card ${isOpen ? 'is-open' : ''} ${matched.has(c.id) ? 'is-matched' : ''} ${c.kind === 'hint' ? 'is-hint' : ''}`, 'aria-label': isOpen ? c.text : 'Verdeckte Karte' },
                    isOpen ? el('span', { class: 'mm-text' }, c.text) : icon('circle-help'));
                if (team !== undefined && team >= 0) b.style.setProperty('--team', teamColor(t[team] ?? '', team));
                b.addEventListener('click', () => (open.length === 2 ? closeOpen() : flip(c)));
                return b;
            }));
            renderMath(board);

            let result = null;
            if (doneAll) {
                if (t.length) {
                    const best = Math.max(...scores);
                    const winners = t.filter((_, i) => scores[i] === best);
                    result = banner(winners.length > 1 ? `Unentschieden: ${winners.join(' und ')}` : `${winners[0]} gewinnt!`, 'ok');
                } else {
                    result = banner(`Geschafft in ${moves} Zügen!`, 'ok');
                }
            }
            const again = el('button', { type: 'button', class: 'w-chip' }, icon('shuffle'), ' Neu mischen');
            again.addEventListener('click', () => { newGame(); draw(); layout(); });
            fill(foot, result, again);
            if (!wrap.contains(board)) fill(wrap, head, board, foot);
        }

        const ro = new ResizeObserver(layout);
        ro.observe(board);
        newGame();
        draw();
        layout();
        return {
            update(c) {
                const regen = c.words !== cfg.words || c.pairs !== cfg.pairs || c.teams !== cfg.teams;
                cfg = c;
                if (regen) newGame();
                fill(wrap);
                draw();
                layout();
            },
            destroy() { clearTimeout(timer); ro.disconnect(); },
        };
    },

    settings: (config, env) => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        termsField('memory', env),
        { key: 'pairs', label: 'Paare pro Spiel', type: 'number', min: 2, max: 12, hint: 'Bei mehr Begriffen wird jedes Mal eine andere Auswahl gezogen.' },
        ...teamsFields(),
        soundField(),
        { type: 'hint', text: 'Mit Hinweis bilden Begriff und Hinweis ein Paar (z. B. „Newton | Einheit der Kraft“), ohne Hinweis zwei gleiche Karten. Formeln in $…$ werden dargestellt.' },
    ],

    thumb(c, r, config, colors) {
        const cols = 4;
        const rows = 3;
        const g = Math.min(r.w, r.h) * 0.04;
        const w = (r.w * 0.9 - g * (cols - 1)) / cols;
        const h = (r.h * 0.84 - g * (rows - 1)) / rows;
        for (let i = 0; i < cols * rows; i++) {
            c.fillStyle = i === 2 || i === 9 ? colors.muted : colors.accent;
            c.fillRect(r.x + r.w * 0.05 + (i % cols) * (w + g), r.y + r.h * 0.08 + Math.floor(i / cols) * (h + g), w, h);
        }
    },
};
