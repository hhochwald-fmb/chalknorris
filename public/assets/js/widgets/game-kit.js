// Gemeinsame Bausteine der Spiele: Begriffslisten, Teams, Punkte an die Anzeigetafel, Erfolgsmeldung.
// Begriffe stehen wie bei den Karteikarten als „Begriff | Hinweis“ (eine Zeile pro Begriff).

import { el, icon } from '../core/ui.js';
import { playSound } from '../core/sound.js';
import { parseCards } from './flashcards.js';

/** Spiele, die eine Begriffsliste nutzen (Typ → Name). */
export const TERM_GAMES = {
    hangman: 'Galgenmännchen',
    scramble: 'Buchstabensalat',
    wordsearch: 'Wortsuchgitter',
    memory: 'Memory',
};

export const DEFAULT_TERMS = [
    'Magnet | Zieht Eisen an',
    'Thermometer | Misst die Temperatur',
    'Spiegel | Wirft das Licht zurück',
    'Stromkreis | Geschlossener Weg für den Strom',
    'Lupe | Lässt kleine Dinge größer erscheinen',
    'Schall | Breitet sich als Welle in der Luft aus',
    'Energie | Wird nie verbraucht, nur umgewandelt',
    'Kompass | Zeigt nach Norden',
].join('\n');

/** [{ term, hint }] aus „Begriff | Hinweis“ je Zeile. */
export function parseTerms(text, max = 60) {
    return parseCards(text).slice(0, max).map((c) => ({ term: c.front, hint: c.back }));
}

/** Teams aus einer Zeile je Team (höchstens 6); leer = ohne Teams. */
export const teamsOf = (cfg) => String(cfg.teams ?? '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 6);

const TEAM_COLORS = ['#1e88e5', '#e53935', '#43a047', '#f9a825', '#8e24aa', '#00897b'];
const NAMED = [[/rot/i, '#e53935'], [/blau/i, '#1e88e5'], [/gr[üu]n/i, '#43a047'], [/gelb/i, '#f9a825'], [/(lila|violett)/i, '#8e24aa'], [/orange/i, '#f57c00'], [/(pink|rosa)/i, '#d81b60'], [/schwarz/i, '#37474f']];
/** Farbe eines Teams: aus dem Namen („Team Rot“) oder der Reihe nach – wie in der Anzeigetafel. */
export const teamColor = (name, i) => NAMED.find(([re]) => re.test(name))?.[1] ?? TEAM_COLORS[i % TEAM_COLORS.length];

/**
 * Punkte an eine Anzeigetafel auf demselben Screen geben (gleicher Teamname).
 * @returns {boolean} ob eine Anzeigetafel die Punkte übernommen hat
 */
export function awardPoints(body, team, points) {
    const detail = { root: body.closest('.stage') ?? document, team, points, handled: false };
    document.dispatchEvent(new CustomEvent('cn:score-add', { detail }));
    return detail.handled;
}

/** Kurzer Ton bei Erfolg (abschaltbar über cfg.sound === false). */
export function cheer(cfg, kind = 'ok') {
    if (cfg.sound === false) return;
    playSound(kind === 'win' ? 'fanfare' : 'marimba');
}

/** Großes Banner im Spiel, z. B. „Geschafft!“; verschwindet beim nächsten draw(). */
export function banner(text, kind = 'ok') {
    return el('div', { class: `gk-banner is-${kind}`, role: 'status' }, icon(kind === 'ok' ? 'party-popper' : 'circle-x'), el('span', {}, text));
}

/** Wie replaceChildren, aber null/undefined/false werden ausgelassen (sonst erscheint „null“ als Text). */
export const fill = (node, ...kids) => node.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));

/** Leere Anzeige mit Hinweis, wenn noch nichts eingetragen ist. */
export const emptyHint = (text) => el('div', { class: 'rn-empty' }, text);

/**
 * Eingabefeld für die Begriffsliste mit „Übernehmen aus …“ (andere Spiele oder Karteikarten im Ablauf)
 * und „Anderes Spiel mit diesen Begriffen einfügen“.
 */
export function termsField(selfType, env, { label = 'Begriffe: einer pro Zeile, „Begriff | Hinweis“', rows = 8 } = {}) {
    return {
        key: 'words', type: 'custom', render(node, current, set) {
            const id = `gk-terms-${Math.random().toString(36).slice(2, 8)}`;
            const area = el('textarea', { id, rows: String(rows) });
            area.value = current.words ?? '';
            const count = el('small', { class: 'hint' });
            const showCount = () => { count.textContent = `${parseTerms(area.value).length} Begriffe (höchstens 60)`; };
            area.addEventListener('input', () => { set({ words: area.value }); showCount(); });
            showCount();
            node.append(el('label', { class: 'field', for: id }, el('span', {}, label), area, count));

            // Begriffe aus anderen Widgets im Ablauf übernehmen
            const sources = [];
            (env?.screens ?? []).forEach((s, si) => {
                for (const w of s.content?.widgets ?? []) {
                    const text = w.type === 'flashcards' ? w.config?.cards : (TERM_GAMES[w.type] ? w.config?.words : null);
                    if (!text || text === area.value) continue;
                    const name = w.type === 'flashcards' ? 'Karteikarten' : TERM_GAMES[w.type];
                    if (!sources.some((x) => x.text === text)) sources.push({ text, label: `Screen ${si + 1}: ${name} (${parseTerms(text).length})` });
                }
            });
            if (sources.length) {
                const sel = el('select', { 'aria-label': 'Begriffe übernehmen aus' },
                    el('option', { value: '' }, 'Begriffe übernehmen aus …'),
                    ...sources.map((s, i) => el('option', { value: String(i) }, s.label)));
                sel.addEventListener('change', () => {
                    const s = sources[Number(sel.value)];
                    if (!s) return;
                    area.value = s.text;
                    set({ words: s.text });
                    showCount();
                    sel.value = '';
                });
                node.append(el('div', { class: 'field' }, sel));
            }

            // Mit denselben Begriffen ein anderes Spiel einfügen
            if (env?.addWidget) {
                const row = el('div', { class: 'gk-other' }, el('span', { class: 'hint' }, 'Mit diesen Begriffen auch spielen:'));
                for (const [type, name] of Object.entries(TERM_GAMES)) {
                    if (type === selfType) continue;
                    const b = el('button', { type: 'button', class: 'btn btn-sm' }, name);
                    b.addEventListener('click', () => env.addWidget(type, { words: area.value }));
                    row.append(b);
                }
                node.append(row);
            }
        },
    };
}

/** Feld „Teams“ für Spiele mit Punkten. */
export const teamsFields = () => [
    { key: 'teams', label: 'Teams (eins pro Zeile, höchstens 6; leer = ohne Teams)', type: 'textarea', rows: 3 },
    { type: 'hint', text: 'Liegt auf demselben Screen eine Anzeigetafel mit gleichen Teamnamen, zählt sie die Punkte mit.' },
];

export const soundField = () => ({ key: 'sound', label: 'Töne bei Erfolg', type: 'checkbox' });

/** Normalisiert Buchstaben für den Vergleich (Groß-/Kleinschreibung egal, ß bleibt ß). */
export const upper = (ch) => (ch === 'ß' ? 'ß' : ch.toLocaleUpperCase('de-DE'));
