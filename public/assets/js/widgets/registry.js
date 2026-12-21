// Verzeichnis aller Widgets. Ein neues Widget = neue Datei in widgets/ + Eintrag hier.
//
// Schnittstelle eines Widget-Moduls (default export):
//   type, label, icon, size {w, h} in Prozent der Bühne, defaults() → Konfiguration
//   available() → optional; false blendet das Widget im Editor aus (z. B. Einbetten ohne Whitelist)
//   render(container, config, ctx) → Instanz { update(config), destroy(), serialize()?, start()?, … }
//   settings(config, env) → Liste von Feldbeschreibungen für den Einstellungsdialog
//   choose() → optional, Auswahl vor dem Einfügen: { config, size?, openSettings? } oder null (abgebrochen)
//   thumb(canvas2d, rect, config, themeColors) → optional, zeichnet das Vorschaubild
// ctx: { mode, editing, uid, env, updateConfig(patch), emit(event, detail), openSettings() }
// env: vom Gastgeber (Editor/Präsentation) – z. B. screens, playback (Ablaufsteuerung)

import text from './text.js';
import timer from './timer.js';
import clock from './clock.js';
import trafficlight from './trafficlight.js';
import worksymbols from './worksymbols.js';
import image from './image.js';
import qr from './qr.js';
import randomname from './randomname.js';
import groups from './groups.js';
import todo from './todo.js';
import poll from './poll.js';
import stopwatch from './stopwatch.js';
import visualtimer from './visualtimer.js';
import phasetimer from './phasetimer.js';
import dice from './dice.js';
import scoreboard from './scoreboard.js';
import calendar from './calendar.js';
import countdown from './countdown.js';
import link from './link.js';
import volume from './volume.js';
import webcam from './webcam.js';
import stickers from './stickers.js';
import pdf from './pdf.js';
import video from './video.js';
import drawing from './drawing.js';
import embed from './embed.js';
import htmlfile from './htmlfile.js';
import task from './task.js';
import flashcards from './flashcards.js';
import units from './units.js';
import measure from './measure.js';
import metronome from './metronome.js';
import audio from './audio.js';
import hangman from './hangman.js';
import scramble from './scramble.js';
import wordsearch from './wordsearch.js';
import memory from './memory.js';
import quizgrid from './quizgrid.js';
import sequence from './sequence.js';
import reveal from './reveal.js';
import wheel from './wheel.js';
import helpers from './helpers.js';

export const WIDGETS = [
    text, task, timer, clock, trafficlight, worksymbols, image, qr, randomname, wheel, helpers, groups, todo, poll,
    volume, visualtimer, phasetimer, stopwatch, dice, scoreboard, calendar, countdown, link, stickers, webcam,
    flashcards, units, measure, metronome, pdf, video, audio, drawing, embed, htmlfile,
    hangman, scramble, wordsearch, memory, quizgrid, sequence, reveal,
];

/** Gruppen für „Alle Widgets“ im Editor; innerhalb der Gruppe wird nach Namen sortiert. */
const GROUPS = [
    ['Texte & Aufgaben', ['text', 'task', 'todo', 'worksymbols', 'flashcards']],
    ['Zeit', ['timer', 'visualtimer', 'phasetimer', 'stopwatch', 'clock', 'calendar', 'countdown']],
    ['Klasse & Mitmachen', ['poll', 'helpers', 'randomname', 'wheel', 'groups', 'dice', 'scoreboard', 'trafficlight', 'volume']],
    ['Spiele', ['hangman', 'scramble', 'wordsearch', 'memory', 'quizgrid', 'sequence', 'reveal']],
    ['Bilder & Medien', ['image', 'stickers', 'video', 'audio', 'pdf', 'webcam', 'drawing']],
    ['Fachwerkzeuge', ['measure', 'units', 'metronome']],
    ['Links & Einbetten', ['link', 'qr', 'embed', 'htmlfile']],
];

/** [{ label, widgets }] – nur verfügbare Widgets; nicht zugeordnete landen unter „Weitere“. */
export function widgetGroups() {
    const known = new Set(GROUPS.flatMap(([, types]) => types));
    const rest = WIDGETS.filter((w) => !known.has(w.type)).map((w) => w.type);
    return [...GROUPS, ['Weitere', rest]].map(([label, types]) => ({
        label,
        widgets: WIDGETS.filter((w) => types.includes(w.type) && (!w.available || w.available()))
            .sort((a, b) => a.label.localeCompare(b.label, 'de')),
    })).filter((g) => g.widgets.length);
}

/** Standard-Widgetleiste (vom Nutzer anpassbar). */
export const DEFAULT_TOOLBAR = ['text', 'timer', 'todo', 'poll', 'volume', 'clock', 'trafficlight', 'worksymbols', 'image', 'randomname', 'groups', 'qr'];

const byType = new Map(WIDGETS.map((w) => [w.type, w]));

export function getWidget(type) {
    return byType.get(type) ?? null;
}
