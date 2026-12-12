// Fernbedienung fürs Handy: schickt Befehle an das Display, das den Ablauf präsentiert,
// und zeigt dessen Stand (aus dem gespeicherten Präsentationsstand, alle 2 s).

import { api } from '../core/api.js';
import { el, icon, toast, confirmDialog, setIcon } from '../core/ui.js';
import { applyBackground } from '../screen/backgrounds.js';
import { formatDuration } from '../widgets/common.js';

const deckId = Number(document.body.dataset.deck);
const root = document.querySelector('[data-role="remote"]');
const POLL_MS = 2000;

let deck;
let state = null;
let stateAt = 0; // Ortszeit, zu der state geholt wurde
const ui = {};

async function send(command, arg = null) {
    if (navigator.vibrate) navigator.vibrate(15);
    try {
        await api.post(`/api/playback/${deckId}/commands`, arg === null ? { command } : { command, arg });
        // Das Display führt den Befehl binnen ~1,5 s aus und speichert sofort
        setTimeout(poll, 1200);
        setTimeout(poll, 2600);
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function poll() {
    try {
        const res = await api.get(`/api/playback/${deckId}/state`);
        state = res.state;
        stateAt = Date.now();
        render();
    } catch { /* nächster Versuch */ }
}

function button(ic, label, fn, cls = '') {
    const b = el('button', { type: 'button', class: `rm-btn ${cls}`, 'aria-label': label, title: label }, icon(ic), cls.includes('rm-wide') ? el('span', {}, label) : null);
    b.addEventListener('click', fn);
    return b;
}

function textButton(text, label, fn) {
    const b = el('button', { type: 'button', class: 'rm-btn rm-small', 'aria-label': label, title: label }, text);
    b.addEventListener('click', fn);
    return b;
}

function build() {
    ui.title = el('h1', {}, deck.title);
    ui.status = el('p', { class: 'rm-status' });
    ui.thumb = el('div', { class: 'rm-thumb' });
    ui.pos = el('div', { class: 'rm-pos' });
    ui.play = button('play', 'Start/Pause', () => send('toggle'), 'rm-play');
    const main = el('div', { class: 'rm-main' },
        button('chevron-left', 'Zurück', () => send('prev'), 'rm-big'), ui.play, button('chevron-right', 'Weiter', () => send('next'), 'rm-big'));

    ui.stepTitle = el('div', { class: 'rm-step-title' });
    ui.stepTime = el('div', { class: 'rm-step-time' });
    ui.todo = el('section', { class: 'rm-card rm-todo', hidden: '' },
        el('h2', {}, icon('list-checks'), 'Todo-Liste'),
        ui.stepTitle, ui.stepTime,
        el('div', { class: 'rm-row' },
            button('skip-back', 'Vorheriger Schritt', () => send('step_prev')),
            textButton('−1', '1 Minute weniger', () => send('add_time', -60)),
            textButton('+1', '1 Minute mehr', () => send('add_time', 60)),
            button('skip-forward', 'Nächster Schritt', () => send('step_next'))));

    ui.screens = el('div', { class: 'rm-screens' }, ...deck.screens.map((s, i) => {
        const t = el('div', { class: 'rm-screen-thumb' });
        applyBackground(t, s.background);
        if (s.thumb) t.append(el('img', { src: s.thumb, alt: '', draggable: 'false' }));
        const b = el('button', { type: 'button', class: 'rm-screen', dataset: { index: String(i) } }, t, el('span', {}, `${i + 1}. ${s.title || 'Screen'}`));
        b.addEventListener('click', () => send('goto', i));
        return b;
    }));

    ui.blank = button('monitor-off', 'Bildschirm schwarz', () => send('blank'), 'rm-wide');
    const restart = button('rotate-ccw', 'Von vorn', async () => {
        if (await confirmDialog('Ablauf auf dem Display von vorn beginnen? Die Todo-Liste wird zurückgesetzt.', { okLabel: 'Von vorn' })) send('restart');
    }, 'rm-wide');

    root.replaceChildren(
        el('header', { class: 'rm-head' }, ui.title, ui.status),
        el('section', { class: 'rm-card rm-now' }, ui.thumb, ui.pos, main),
        ui.todo,
        el('section', { class: 'rm-card' }, el('h2', {}, icon('layers'), 'Screens'), ui.screens),
        el('div', { class: 'rm-row rm-extra' }, ui.blank, restart));
}

function render() {
    if (!deck) return;
    const info = state?.info ?? null;
    const idx = Math.min(state?.screenIndex ?? 0, deck.screens.length - 1);
    const s = deck.screens[idx];
    if (!state) {
        ui.status.textContent = 'Starte die Präsentation am Display – dann geht es hier los.';
    } else {
        const ago = Math.max(0, Math.round((Date.now() - state.savedAt) / 1000));
        ui.status.textContent = info?.blank ? 'Bildschirm ist schwarz' : (ago < 15 ? 'Verbunden' : `Letzter Stand vor ${ago < 90 ? `${ago} s` : `${Math.round(ago / 60)} min`}`);
    }
    ui.pos.textContent = `Screen ${idx + 1} / ${deck.screens.length}${s?.title ? ` · ${s.title}` : ''}`;
    if (ui.thumb.dataset.index !== String(idx)) {
        ui.thumb.dataset.index = String(idx);
        ui.thumb.replaceChildren();
        applyBackground(ui.thumb, s?.background);
        if (s?.thumb) ui.thumb.append(el('img', { src: s.thumb, alt: '' }));
    }
    ui.screens.querySelectorAll('.rm-screen').forEach((b) => b.classList.toggle('is-active', Number(b.dataset.index) === idx));

    const playing = !!info?.playing;
    ui.play.hidden = info ? !info.playable : false;
    setIcon(ui.play, playing ? 'pause' : 'play');
    ui.play.setAttribute('aria-label', playing ? 'Pause' : 'Start');
    ui.blank.classList.toggle('is-on', !!info?.blank);

    ui.todo.hidden = !info?.hasTodo;
    if (info?.step) {
        ui.stepTitle.textContent = `${info.step.index + 1}/${info.step.count} · ${info.step.title}`;
        renderTime();
    } else if (info?.hasTodo) {
        ui.stepTitle.textContent = 'Noch nicht gestartet';
        ui.stepTime.textContent = '';
    }
}

function renderTime() {
    const st = state?.info?.step;
    if (!st || st.remaining === null) { ui.stepTime.textContent = st ? 'ohne Zeitvorgabe' : ''; return; }
    // Restzeit zum Speicherzeitpunkt, fortgeschrieben mit der Zeit seit dem Abholen
    const rest = st.remaining - (st.ticking ? (Date.now() - stateAt) + Math.max(0, stateAt - state.savedAt) : 0);
    ui.stepTime.textContent = rest >= 0 ? formatDuration(Math.ceil(rest / 1000)) : `+${formatDuration(Math.ceil(-rest / 1000))}`;
    ui.stepTime.classList.toggle('is-over', rest < 0);
    ui.stepTime.classList.toggle('is-paused', !st.ticking);
}

async function init() {
    try {
        deck = await api.get(`/api/decks/${deckId}`);
    } catch (err) {
        root.replaceChildren(el('p', { class: 'rm-error' }, err.message));
        return;
    }
    build();
    await poll();
    send('hello');
    setInterval(() => { if (!document.hidden) poll(); }, POLL_MS);
    setInterval(renderTime, 500);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { poll(); send('hello'); } });
}

init();
