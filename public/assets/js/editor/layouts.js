// Fertige Screen-Vorlagen: mehrere Widgets passend angeordnet. Positionen in Prozent der Bühne.
// Die Widgets bekommen beim Einfügen neue uids; fehlende Konfiguration ergänzt die Bühne aus defaults().

import { el, icon } from '../core/ui.js';
import { getWidget } from '../widgets/registry.js';
import { applyBackground } from '../screen/backgrounds.js';

const w = (type, x, y, width, h, config = {}, look = null) => ({ type, x, y, w: width, h, config, ...(look ? { look } : {}) });

export const LAYOUTS = [
    {
        id: 'intro', label: 'Einstieg', icon: 'sparkles', title: 'Einstieg',
        background: { type: 'preset', value: 'chalkboard' }, theme: 'chalk',
        widgets: [
            w('text', 4, 5, 64, 22, { html: '<h2>Thema der Stunde</h2>', size: 'l', align: 'left', note: 'none' }, { style: 'clear' }),
            w('clock', 72, 5, 24, 22, { mode: 'digital', date: true }),
            w('image', 4, 32, 52, 62, { caption: 'Bild zum Einstieg' }),
            w('text', 60, 32, 36, 40, { html: '<p><b>Was fällt dir auf?</b></p><p>Beschreibe, was du auf dem Bild siehst.</p>', size: 'm' }, { style: 'note', color: 'yellow' }),
            w('worksymbols', 60, 76, 36, 18, { symbol: 'nachdenken' }),
        ],
    },
    {
        id: 'work', label: 'Arbeitsphase', icon: 'clipboard-list', title: 'Arbeitsphase',
        background: { type: 'preset', value: 'whiteboard' }, theme: 'light',
        widgets: [
            w('task', 3, 5, 52, 90, { title: 'Arbeitsauftrag', symbol: 'partner', minutes: 15 }),
            w('timer', 59, 5, 38, 50, { seconds: 900, label: 'Arbeitszeit' }),
            w('worksymbols', 59, 60, 18, 35, { symbol: 'fluestern' }),
            w('trafficlight', 81, 60, 16, 35, { state: 'green', layout: 'horizontal' }),
        ],
    },
    {
        id: 'experiment', label: 'Experiment', icon: 'flask-conical', title: 'Experiment',
        background: { type: 'preset', value: 'grid' }, theme: 'light',
        widgets: [
            w('task', 3, 5, 36, 62, { title: 'Versuch', symbol: 'experiment', minutes: 20, steps: 'Baue den Versuch nach der Skizze auf.\nFühre die Messung durch und notiere die Werte.\nTrage die Werte ins Diagramm ein.\nFormuliere ein Ergebnis in einem Je-desto-Satz.' }),
            w('text', 3, 71, 36, 24, { html: '<p><b>Sicherheit:</b> Erst aufbauen, dann einschalten. Netzgerät nur nach Kontrolle!</p>', size: 's' }, { style: 'note', color: 'red' }),
            w('measure', 42, 5, 55, 58, {}),
            w('stopwatch', 42, 67, 28, 28, { label: 'Messzeit' }),
            w('units', 72, 67, 25, 28, {}),
        ],
    },
    {
        id: 'summary', label: 'Sicherung', icon: 'notebook-pen', title: 'Sicherung',
        background: { type: 'preset', value: 'chalkboard' }, theme: 'chalk',
        widgets: [
            w('text', 4, 5, 92, 14, { html: '<h2>Merke</h2>', size: 'l', note: 'none' }, { style: 'clear' }),
            w('text', 4, 22, 44, 72, { html: '<p>Hier steht der Merksatz.</p><p>$F = m \\cdot a$</p>', size: 'l' }, { style: 'note', color: 'yellow' }),
            w('drawing', 52, 22, 44, 72, { paper: 'transparent' }, { style: 'chalk' }),
        ],
    },
    {
        id: 'review', label: 'Wiederholung', icon: 'layers-2', title: 'Wiederholung',
        background: { type: 'gradient', value: 'ocean' }, theme: 'light',
        widgets: [
            w('flashcards', 3, 5, 46, 60, { title: 'Begriffe' }),
            w('scoreboard', 52, 5, 45, 50, { teams: 'Team Rot\nTeam Blau' }),
            w('randomname', 52, 59, 45, 36, {}),
            w('timer', 3, 69, 46, 26, { seconds: 60, label: 'Antwortzeit', showPresets: false }),
        ],
    },
    {
        id: 'group', label: 'Gruppenarbeit', icon: 'users-round', title: 'Gruppenarbeit',
        background: { type: 'gradient', value: 'mint' }, theme: 'glass',
        widgets: [
            w('groups', 3, 5, 46, 90, { mode: 'count', value: 5 }),
            w('task', 52, 5, 45, 54, { title: 'In der Gruppe', symbol: 'gruppe', minutes: 20, steps: 'Verteilt die Rollen: Zeitwächter, Schreiber, Sprecher.\nBearbeitet die Aufgabe gemeinsam.\nBereitet eine kurze Präsentation vor.' }),
            w('visualtimer', 52, 63, 20, 32, { seconds: 1200, color: 'blue' }),
            w('trafficlight', 76, 63, 21, 32, { state: 'green', layout: 'horizontal', labels: true }),
        ],
    },
    {
        id: 'feedback', label: 'Abstimmung', icon: 'vote', title: 'Feedback',
        background: { type: 'gradient', value: 'lavender' }, theme: 'light',
        widgets: [
            w('text', 4, 5, 92, 14, { html: '<h2>Wie war die Stunde für dich?</h2>', size: 'l', align: 'center', note: 'none' }, { style: 'clear' }),
            w('poll', 14, 22, 72, 73, {}),
        ],
    },
    {
        id: 'break', label: 'Pause', icon: 'coffee', title: 'Pause',
        background: { type: 'gradient', value: 'peach' }, theme: 'light',
        widgets: [
            w('text', 8, 10, 50, 26, { html: '<h2>Pause!</h2>', size: 'xl', align: 'center', note: 'none' }, { style: 'clear' }),
            w('stickers', 18, 40, 30, 50, { emoji: '☕', bounce: true }),
            w('visualtimer', 60, 10, 32, 80, { seconds: 300, color: 'orange' }),
        ],
    },
];

/** Inhalt (content, background, title) für einen neuen Screen aus einer Vorlage. uidFn erzeugt neue Ids. */
export function layoutContent(layout, uidFn) {
    return {
        title: layout.title,
        background: layout.background,
        content: {
            theme: layout.theme,
            widgets: layout.widgets.map((x, i) => {
                const def = getWidget(x.type);
                return { uid: uidFn(), type: x.type, x: x.x, y: x.y, w: x.w, h: x.h, z: i + 1, locked: false, config: { ...(def?.defaults() ?? {}), ...x.config }, ...(x.look ? { look: x.look } : {}) };
            }),
        },
    };
}

/** Auswahl „Leerer Screen“ + Vorlagen mit kleiner Vorschau. onPick(layout | null). */
export function layoutPicker(onPick) {
    const card = (layout) => {
        const prev = el('div', { class: 'layout-prev', 'aria-hidden': 'true' });
        if (layout) {
            applyBackground(prev, layout.background);
            prev.classList.add(`theme-${layout.theme}`);
            for (const x of layout.widgets) {
                const box = el('span', { class: 'layout-box' });
                Object.assign(box.style, { left: `${x.x}%`, top: `${x.y}%`, width: `${x.w}%`, height: `${x.h}%` });
                prev.append(box);
            }
        } else {
            prev.classList.add('is-empty');
            prev.append(icon('plus'));
        }
        const b = el('button', { type: 'button', class: 'layout-card' }, prev, el('span', { class: 'layout-name' }, layout ? icon(layout.icon) : null, layout?.label ?? 'Leerer Screen'));
        b.addEventListener('click', () => onPick(layout));
        return b;
    };
    return el('div', { class: 'layout-picker' },
        el('div', { class: 'look-label' }, 'Neuer Screen'),
        el('div', { class: 'layout-grid' }, card(null), ...LAYOUTS.map(card)));
}
