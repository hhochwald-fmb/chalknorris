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

export const WIDGETS = [
    text, task, timer, clock, trafficlight, worksymbols, image, qr, randomname, groups, todo, poll,
    volume, visualtimer, phasetimer, stopwatch, dice, scoreboard, calendar, countdown, link, stickers, webcam,
    flashcards, units, measure, metronome, pdf, video, audio, drawing, embed, htmlfile,
];

/** Standard-Widgetleiste (vom Nutzer anpassbar). */
export const DEFAULT_TOOLBAR = ['text', 'timer', 'todo', 'poll', 'volume', 'clock', 'trafficlight', 'worksymbols', 'image', 'randomname', 'groups', 'qr'];

const byType = new Map(WIDGETS.map((w) => [w.type, w]));

export function getWidget(type) {
    return byType.get(type) ?? null;
}
