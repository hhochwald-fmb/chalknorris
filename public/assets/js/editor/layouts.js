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
    // ---- weitere Vorlagen ----
    {
        id: 'title', label: 'Titelfolie', icon: 'heading', title: 'Thema',
        background: { type: 'abstract', value: 'waves', c1: '#4facfe', c2: '#1e3c72' }, theme: 'glass',
        widgets: [
            w('text', 8, 12, 84, 46, { html: '<h2>Thema der Stunde</h2><p>Untertitel oder Leitfrage</p>', size: 'xl', align: 'center', note: 'none' }, { style: 'clear' }),
            w('clock', 38, 64, 24, 20, { mode: 'digital', date: true }),
        ],
    },
    {
        id: 'welcome', label: 'Ankommen', icon: 'door-open', title: 'Ankommen',
        background: { type: 'abstract', value: 'blobs', c1: '#fde2e4', c2: '#a18cd1' }, theme: 'light',
        widgets: [
            w('text', 4, 6, 56, 22, { html: '<h2>Guten Morgen! 👋</h2>', size: 'l', note: 'none' }, { style: 'clear' }),
            w('clock', 66, 6, 30, 30, { mode: 'analog' }),
            w('task', 4, 32, 56, 62, { title: 'Bevor es losgeht', symbol: 'still', minutes: 3, steps: 'Hefter und Federmäppchen auf den Tisch.\nHausaufgabe aufschlagen.\nHandy in die Tasche.' }),
            w('calendar', 66, 40, 30, 54, { mode: 'day', week: true }),
        ],
    },
    {
        id: 'question', label: 'Leitfrage', icon: 'circle-help', title: 'Leitfrage',
        background: { type: 'abstract', value: 'aurora', c1: '#2c7a7b', c2: '#7f5af0' }, theme: 'dark',
        widgets: [
            w('text', 8, 10, 84, 34, { html: '<h2>Warum …?</h2>', size: 'xl', align: 'center', note: 'none' }, { style: 'clear' }),
            w('text', 8, 52, 40, 40, { html: '<p><b>Meine Vermutung</b></p><p>Ich glaube, dass …, weil …</p>', size: 'm' }, { style: 'note', color: 'yellow' }),
            w('worksymbols', 52, 52, 18, 40, { symbol: 'nachdenken' }),
            w('visualtimer', 74, 52, 18, 40, { seconds: 120, color: 'purple' }),
        ],
    },
    {
        id: 'compare', label: 'Vergleich', icon: 'columns-2', title: 'Vergleich',
        background: { type: 'preset', value: 'whiteboard' }, theme: 'light',
        widgets: [
            w('text', 4, 4, 92, 14, { html: '<h2>A und B im Vergleich</h2>', size: 'l', align: 'center', note: 'none' }, { style: 'clear' }),
            w('text', 4, 21, 44, 74, { html: '<h3>A</h3><ul><li>…</li><li>…</li></ul>', size: 'm' }, { style: 'card', color: 'blue' }),
            w('text', 52, 21, 44, 74, { html: '<h3>B</h3><ul><li>…</li><li>…</li></ul>', size: 'm' }, { style: 'card', color: 'orange' }),
        ],
    },
    {
        id: 'brainstorm', label: 'Brainstorming', icon: 'cloud', title: 'Brainstorming',
        background: { type: 'abstract', value: 'bokeh', c1: '#355c7d', c2: '#c06c84' }, theme: 'glass',
        widgets: [
            w('poll', 4, 5, 62, 90, { questions: [{ type: 'words', text: 'Was fällt dir zum Thema ein?' }] }),
            w('worksymbols', 70, 5, 26, 40, { symbol: 'einzel' }),
            w('timer', 70, 50, 26, 45, { seconds: 180, label: 'Sammelzeit', showPresets: false }),
        ],
    },
    {
        id: 'video', label: 'Video-Impuls', icon: 'clapperboard', title: 'Video',
        background: { type: 'preset', value: 'blackboard' }, theme: 'dark',
        widgets: [
            w('video', 3, 5, 62, 90, {}),
            w('task', 68, 5, 29, 90, { title: 'Beim Zuschauen', symbol: 'zuhoeren', steps: 'Achte auf …\nNotiere zwei Beobachtungen.\nFormuliere eine Frage.' }),
        ],
    },
    {
        id: 'worksheet', label: 'Arbeitsblatt', icon: 'file-text', title: 'Arbeitsblatt',
        background: { type: 'preset', value: 'grid' }, theme: 'light',
        widgets: [
            w('pdf', 3, 4, 60, 92, {}),
            w('timer', 66, 4, 31, 42, { seconds: 900, label: 'Bearbeitungszeit' }),
            w('worksymbols', 66, 50, 15, 46, { symbol: 'einzel' }),
            w('trafficlight', 84, 50, 13, 46, { state: 'green', layout: 'vertical' }),
        ],
    },
    {
        id: 'stations', label: 'Stationen', icon: 'map-pinned', title: 'Stationenlernen',
        background: { type: 'abstract', value: 'lowpoly', c1: '#43cea2', c2: '#185a9d' }, theme: 'glass',
        widgets: [
            w('task', 3, 5, 44, 90, { title: 'Stationen', symbol: 'gruppe', minutes: 10, steps: 'Station 1: …\nStation 2: …\nStation 3: …\nStation 4: …\nLaufzettel abhaken!' }),
            w('timer', 50, 5, 47, 50, { seconds: 600, label: 'Wechsel in' }),
            w('groups', 50, 59, 30, 36, { mode: 'count', value: 4 }),
            w('trafficlight', 83, 59, 14, 36, { state: 'green', layout: 'vertical' }),
        ],
    },
    {
        id: 'functions', label: 'Funktionsgraph', icon: 'chart-spline', title: 'Funktionen',
        background: { type: 'preset', value: 'grid' }, theme: 'light',
        widgets: [
            w('measure', 3, 5, 60, 90, { title: 'Funktionen', mode: 'function', functions: 'x^2\n2x + 1', data: '', xLabel: 'x', yLabel: 'y', scale: 'manual', xMin: '-4', xMax: '4', xStep: '1', yMin: '-2', yMax: '10', yStep: '2' }),
            w('task', 66, 5, 31, 60, { title: 'Untersuche', symbol: 'rechnen', steps: 'Lies die Schnittpunkte ab.\nWo ist die Steigung am größten?\nVerändere einen Parameter und beschreibe.' }),
            w('text', 66, 69, 31, 26, { html: '<p>$f(x) = a \\cdot x^2 + c$</p>', size: 'm', align: 'center' }, { style: 'note', color: 'blue' }),
        ],
    },
    {
        id: 'simulation', label: 'Simulation', icon: 'monitor-play', title: 'Simulation',
        background: { type: 'abstract', value: 'topo', c1: '#1f4a3f', c2: '#9be7c4' }, theme: 'chalk',
        widgets: [
            w('link', 4, 6, 44, 30, { label: 'Simulation öffnen' }),
            w('qr', 4, 40, 26, 54, { label: 'Auf dem Tablet öffnen' }),
            w('task', 52, 6, 44, 88, { title: 'Probier aus', symbol: 'computer', minutes: 10, steps: 'Öffne die Simulation.\nVerändere eine Größe und beobachte.\nHalte dein Ergebnis in einem Satz fest.' }),
        ],
    },
    {
        id: 'quiz', label: 'Quiz', icon: 'trophy', title: 'Quiz',
        background: { type: 'abstract', value: 'stripes', c1: '#f6d365', c2: '#fda085' }, theme: 'light',
        widgets: [
            w('text', 4, 5, 58, 46, { html: '<h2>Frage 1</h2><p>…?</p>', size: 'l' }, { style: 'card' }),
            w('scoreboard', 66, 5, 30, 46, { teams: 'Team A\nTeam B\nTeam C' }),
            w('dice', 4, 56, 28, 39, { count: 1, sum: false }),
            w('randomname', 35, 56, 27, 39, {}),
            w('timer', 66, 56, 30, 39, { seconds: 30, label: 'Antwortzeit', showPresets: false }),
        ],
    },
    {
        id: 'quiet', label: 'Stillarbeit', icon: 'volume-x', title: 'Stillarbeit',
        background: { type: 'abstract', value: 'hills', c1: '#ffd89b', c2: '#3b7d5a' }, theme: 'glass',
        widgets: [
            w('worksymbols', 6, 10, 26, 50, { symbol: 'still' }),
            w('visualtimer', 37, 10, 26, 50, { seconds: 1200, color: 'green' }),
            w('text', 68, 10, 26, 50, { html: '<p><b>Fertig?</b></p><p>Kontrolliere mit dem Lösungsblatt am Pult.</p>', size: 'm' }, { style: 'note', color: 'green' }),
        ],
    },
    {
        id: 'exit', label: 'Abschluss', icon: 'flag', title: 'Abschluss',
        background: { type: 'abstract', value: 'circles', c1: '#fef6e4', c2: '#f582ae' }, theme: 'light',
        widgets: [
            w('text', 4, 5, 46, 40, { html: '<h3>Das nehme ich mit</h3><ul><li>…</li><li>…</li></ul>', size: 'm' }, { style: 'note', color: 'yellow' }),
            w('text', 4, 50, 46, 45, { html: '<h3>Hausaufgabe</h3><p>S. …, Nr. …</p>', size: 'm' }, { style: 'card' }),
            w('poll', 54, 5, 42, 90, { questions: [{ type: 'smiley', text: 'Wie gut hast du heute alles verstanden?', faces: 5 }] }),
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
                const config = { ...(def?.defaults() ?? {}), ...x.config };
                // Abstimmungsfragen brauchen eigene Ids
                if (Array.isArray(x.config.questions)) config.questions = x.config.questions.map((q) => ({ ...q, id: `q${Math.random().toString(36).slice(2, 9)}` }));
                return { uid: uidFn(), type: x.type, x: x.x, y: x.y, w: x.w, h: x.h, z: i + 1, locked: false, config, ...(x.look ? { look: x.look } : {}) };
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
