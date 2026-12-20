// Anzeigetafel: Punktestand für Teams. Punkte bleiben auf diesem Gerät gespeichert (localStorage),
// damit ein Neuladen nichts zurücksetzt; sie werden nicht am Server gespeichert.

import { el, icon } from '../core/ui.js';

const TEAM_COLORS = ['#1e88e5', '#e53935', '#43a047', '#f9a825', '#8e24aa', '#00897b'];

// Heißt ein Team wie eine Farbe („Rot“, „Team Blau“), bekommt es diese Farbe
const NAMED = [[/rot/i, '#e53935'], [/blau/i, '#1e88e5'], [/gr[üu]n/i, '#43a047'], [/gelb/i, '#f9a825'], [/(lila|violett)/i, '#8e24aa'], [/orange/i, '#f57c00'], [/(pink|rosa)/i, '#d81b60'], [/schwarz/i, '#37474f']];
const colorOf = (name, i) => NAMED.find(([re]) => re.test(name))?.[1] ?? TEAM_COLORS[i % TEAM_COLORS.length];

const teamsOf = (cfg) => String(cfg.teams ?? '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 6);

export default {
    type: 'scoreboard',
    label: 'Anzeigetafel',
    icon: 'trophy',
    size: { w: 40, h: 36 },
    defaults: () => ({ teams: 'Team A\nTeam B', step: 1 }),

    render(body, config, ctx) {
        let cfg = config;
        const key = `cn.score.${ctx.uid}`;
        let scores = {};
        try { scores = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}; } catch { scores = {}; }
        const grid = el('div', { class: 'score-grid' });
        const reset = el('button', { type: 'button', class: 'w-chip' }, icon('rotate-ccw'), ' Zurücksetzen');
        body.append(el('div', { class: 'score' }, grid, el('div', { class: 'w-controls' }, reset)));

        const save = () => { try { localStorage.setItem(key, JSON.stringify(scores)); } catch { /* voll */ } };

        function draw() {
            const teams = teamsOf(cfg);
            const best = Math.max(...teams.map((t) => scores[t] ?? 0));
            grid.dataset.count = String(teams.length);
            grid.replaceChildren(...teams.map((t, i) => {
                const val = el('div', { class: 'score-val' }, String(scores[t] ?? 0));
                const minus = el('button', { type: 'button', class: 'w-btn', 'aria-label': `${t}: ${cfg.step} Punkt(e) abziehen` }, icon('minus'));
                const plus = el('button', { type: 'button', class: 'w-btn w-btn-primary', 'aria-label': `${t}: ${cfg.step} Punkt(e) dazu` }, icon('plus'));
                minus.addEventListener('click', () => { scores[t] = (scores[t] ?? 0) - cfg.step; save(); draw(); });
                plus.addEventListener('click', () => { scores[t] = (scores[t] ?? 0) + cfg.step; save(); draw(); });
                const card = el('div', { class: `score-team ${best > 0 && (scores[t] ?? 0) === best ? 'is-leading' : ''}` },
                    el('div', { class: 'score-name' }, t), val, el('div', { class: 'score-btns' }, minus, plus));
                card.style.setProperty('--team', colorOf(t, i));
                return card;
            }));
            if (!teams.length) grid.append(el('div', { class: 'rn-empty' }, 'Teams in den Einstellungen eintragen'));
        }

        reset.addEventListener('click', () => { scores = {}; save(); draw(); });
        // Punkte aus Spielen auf demselben Screen (Memory, Quiz-Raster): gleicher Teamname
        const onAdd = (ev) => {
            const d = ev.detail ?? {};
            if (!d.root?.contains?.(body)) return;
            const t = teamsOf(cfg).find((x) => x.toLowerCase() === String(d.team ?? '').trim().toLowerCase());
            if (!t) return;
            scores[t] = (scores[t] ?? 0) + (Number(d.points) || 0);
            d.handled = true;
            save();
            draw();
        };
        document.addEventListener('cn:score-add', onAdd);
        draw();
        return { update(c) { cfg = c; draw(); }, destroy() { document.removeEventListener('cn:score-add', onAdd); } };
    },

    settings: () => [
        { key: 'teams', label: 'Teams (eins pro Zeile, höchstens 6)', type: 'textarea', rows: 4 },
        { key: 'step', label: 'Punkte pro Klick', type: 'number', min: 1, max: 100 },
        { key: '_hint', type: 'hint', text: 'Der Punktestand bleibt auf diesem Gerät gespeichert, bis du „Zurücksetzen“ drückst. Memory und Quiz-Raster auf demselben Screen zählen hier mit, wenn die Teams gleich heißen.' },
    ],

    thumb(c, r, config, colors) {
        const teams = teamsOf(config);
        const n = Math.max(1, teams.length);
        teams.forEach((t, i) => {
            const w = r.w / n;
            c.fillStyle = colorOf(t, i);
            c.fillRect(r.x + i * w + w * 0.1, r.y + r.h * 0.15, w * 0.8, r.h * 0.12);
            c.fillStyle = colors.fg;
            c.font = `800 ${Math.min(r.h * 0.4, w * 0.4)}px Inter, sans-serif`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillText('0', r.x + i * w + w / 2, r.y + r.h * 0.6);
        });
        c.textAlign = 'left';
    },
};
