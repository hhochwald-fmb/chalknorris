// Quiz-Raster (wie „Jeopardy“): Kategorien × Punktwerte. Feld antippen → Frage, Antwort aufdecken,
// Punkte an ein Team geben. Gespielte Felder zeigen die Teamfarbe.

import { el, icon } from '../core/ui.js';
import { renderMath } from './math.js';
import { parseQuiz } from './game-logic.js';
import { teamsFields, soundField, teamsOf, teamColor, awardPoints, cheer, emptyHint, fill } from './game-kit.js';

const DEFAULT_QUESTIONS = [
    '# Kräfte',
    'Einheit der Kraft? | Newton (N)',
    'Womit misst man Kräfte? | Mit dem Kraftmesser',
    'Was passiert mit einem Körper, auf den keine Kraft wirkt? | Er bleibt in Ruhe oder bewegt sich gleichförmig weiter',
    '# Strom',
    'Einheit der Spannung? | Volt (V)',
    'Was braucht ein Stromkreis, damit Strom fließt? | Eine Quelle und einen geschlossenen Weg',
    'Leiter oder Isolator: Holz? | Isolator',
    '# Licht',
    'Wie breitet sich Licht aus? | Geradlinig',
    'Was entsteht hinter einem beleuchteten Gegenstand? | Ein Schatten',
    'Einfallswinkel = …? | Reflexionswinkel',
].join('\n');

export default {
    type: 'quizgrid',
    label: 'Quiz-Raster',
    icon: 'award',
    size: { w: 60, h: 64 },
    defaults: () => ({ questions: DEFAULT_QUESTIONS, title: '', step: 100, teams: 'Team A\nTeam B', sound: true }),

    render(body, config) {
        let cfg = config;
        let done = new Map(); // "k-i" → Team-Index (−1: niemand/erledigt)
        let scores = [];
        let current = null; // { k, i, showAnswer }
        let confirmReset = false;

        const wrap = el('div', { class: 'qz' });
        body.append(wrap);

        const teams = () => teamsOf(cfg);
        const step = () => Math.max(1, Number(cfg.step) || 100);
        const reset = () => { done = new Map(); scores = teams().map(() => 0); current = null; };

        function finish(team) {
            const { k, i } = current;
            const pts = (i + 1) * step();
            done.set(`${k}-${i}`, team);
            if (team >= 0) {
                scores[team] = (scores[team] ?? 0) + pts;
                awardPoints(body, teams()[team], pts);
                cheer(cfg);
            }
            current = null;
            draw();
        }

        function draw() {
            const cats = parseQuiz(cfg.questions);
            if (!cats.length) { fill(wrap, emptyHint('Fragen in den Einstellungen eintragen')); return; }
            const t = teams();
            const rows = Math.max(...cats.map((c) => c.items.length));

            const grid = el('div', { class: 'qz-grid' });
            grid.style.setProperty('--cols', String(cats.length));
            grid.style.setProperty('--rows', String(rows));
            cats.forEach((c) => grid.append(el('div', { class: 'qz-cat' }, c.name)));
            for (let i = 0; i < rows; i++) {
                cats.forEach((c, k) => {
                    if (!c.items[i]) { grid.append(el('div', { class: 'qz-none' })); return; }
                    const key = `${k}-${i}`;
                    const team = done.get(key);
                    const b = el('button', { type: 'button', class: `qz-cell ${team !== undefined ? 'is-done' : ''}`, 'aria-label': `${c.name}, ${(i + 1) * step()} Punkte` },
                        team !== undefined ? (team >= 0 ? el('span', { class: 'qz-who' }, t[team] ?? '') : icon('check')) : String((i + 1) * step()));
                    if (team !== undefined && team >= 0) b.style.setProperty('--team', teamColor(t[team] ?? '', team));
                    b.addEventListener('click', () => { current = { k, i, showAnswer: team !== undefined }; draw(); });
                    grid.append(b);
                });
            }

            const scoreBar = t.length ? el('div', { class: 'qz-scores' }, ...t.map((name, i) => {
                const chip = el('div', { class: 'qz-score' }, el('span', {}, name), el('b', {}, String(scores[i] ?? 0)));
                chip.style.setProperty('--team', teamColor(name, i));
                return chip;
            })) : null;

            const resetBtn = el('button', { type: 'button', class: `w-chip ${confirmReset ? 'is-warn' : ''}` }, icon('rotate-ccw'), confirmReset ? ' Wirklich neu starten?' : ' Neu starten');
            resetBtn.addEventListener('click', () => {
                if (!confirmReset) { confirmReset = true; draw(); setTimeout(() => { if (confirmReset) { confirmReset = false; draw(); } }, 3000); return; }
                confirmReset = false;
                reset();
                draw();
            });

            const parts = [
                cfg.title ? el('div', { class: 'qz-title' }, cfg.title) : null,
                grid,
                el('div', { class: 'qz-foot' }, scoreBar, el('div', { class: 'w-controls' }, resetBtn)),
            ];

            // Geöffnete Frage als Ebene über dem Raster
            if (current) {
                const c = cats[current.k];
                const item = c?.items[current.i];
                if (!item) { current = null; } else {
                    const pts = (current.i + 1) * step();
                    const close = el('button', { type: 'button', class: 'w-btn qz-close', 'aria-label': 'Zurück zum Raster' }, icon('x'));
                    close.addEventListener('click', () => { current = null; draw(); });
                    const actions = el('div', { class: 'w-controls' });
                    const already = done.has(`${current.k}-${current.i}`);
                    if (!current.showAnswer) {
                        const show = el('button', { type: 'button', class: 'w-btn w-btn-primary w-btn-wide' }, icon('eye'), ' Antwort zeigen');
                        show.addEventListener('click', () => { current.showAnswer = true; draw(); });
                        actions.append(show);
                    } else if (!already) {
                        t.forEach((name, i) => {
                            const b = el('button', { type: 'button', class: 'w-btn qz-give' }, `${name} +${pts}`);
                            b.style.setProperty('--team', teamColor(name, i));
                            b.addEventListener('click', () => finish(i));
                            actions.append(b);
                        });
                        const none = el('button', { type: 'button', class: 'w-btn' }, t.length ? 'Niemand' : 'Erledigt');
                        none.addEventListener('click', () => finish(-1));
                        actions.append(none);
                    }
                    parts.push(el('div', { class: 'qz-overlay' },
                        close,
                        el('div', { class: 'qz-meta' }, `${c.name} · ${pts} Punkte`),
                        el('div', { class: 'qz-q' }, item.q),
                        current.showAnswer ? el('div', { class: 'qz-a' }, item.a || '–') : null,
                        actions));
                }
            }
            fill(wrap, ...parts);
            renderMath(wrap);
        }

        reset();
        draw();
        return {
            update(c) {
                const changed = c.questions !== cfg.questions || c.teams !== cfg.teams || c.step !== cfg.step;
                cfg = c;
                if (changed) reset();
                draw();
            },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        { key: 'questions', label: 'Fragen: „# Kategorie“, darunter je Zeile „Frage | Antwort“', type: 'textarea', rows: 12 },
        { type: 'hint', text: 'Höchstens 6 Kategorien mit je 6 Fragen, von leicht nach schwer. Formeln in $…$ werden dargestellt.' },
        { key: 'step', label: 'Punkte der ersten Reihe', type: 'number', min: 1, max: 1000, hint: 'Jede Reihe darunter zählt ein Vielfaches (100, 200, 300 …).' },
        ...teamsFields(),
        soundField(),
    ],

    thumb(c, r, config, colors) {
        const cats = Math.max(1, Math.min(6, parseQuiz(config.questions).length || 3));
        const rows = 4;
        const g = Math.min(r.w, r.h) * 0.03;
        const w = (r.w * 0.9 - g * (cats - 1)) / cats;
        const h = (r.h * 0.84 - g * (rows - 1)) / rows;
        for (let k = 0; k < cats; k++) {
            for (let i = 0; i < rows; i++) {
                c.fillStyle = i === 0 ? colors.fg : colors.accent;
                c.globalAlpha = i === 0 ? 0.8 : 1;
                c.fillRect(r.x + r.w * 0.05 + k * (w + g), r.y + r.h * 0.08 + i * (h + g), w, h);
            }
        }
        c.globalAlpha = 1;
    },
};
