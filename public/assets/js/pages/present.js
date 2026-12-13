// Präsentieren: zeigt einen Ablauf im Vollbild, gesteuert vom PlaybackController.
// Jeder Screen bekommt beim ersten Anzeigen eine eigene Bühne, die danach erhalten bleibt –
// so laufen Timer weiter, wenn man zurückblättert, und Überblenden ist einfach.

import { api } from '../core/api.js';
import { el, icon, toast, setIcon } from '../core/ui.js';
import { unlockAudio } from '../core/sound.js';
import { Stage } from '../screen/stage.js';
import { PlaybackController } from '../screen/playback.js';
import { formatDuration } from '../widgets/common.js';
import { symbolFor } from '../widgets/worksymbols.js';
import { qrSvg } from '../widgets/qr.js';

const $ = (sel) => document.querySelector(sel);
const deckId = Number(document.body.dataset.deck);
const LOCAL_KEY = `cn.play.${deckId}`;
const HIDE_AFTER_MS = 3000;

const stages = new Map(); // Index → { stage, node }
let ctrl;
let deck;
let wakeLock = null;
let wakePending = false;

function deviceKey() {
    let k = localStorage.getItem('cn.device');
    if (!k) {
        k = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
        localStorage.setItem('cn.device', k);
    }
    return k;
}

// ---------------------------------------------------------------- Start

async function init() {
    unlockAudio();
    try {
        deck = await api.get(`/api/decks/${deckId}`);
    } catch (err) {
        $('[data-role="stages"]').replaceChildren(el('div', { class: 'present-error' }, el('h1', {}, 'Ablauf konnte nicht geladen werden'), el('p', {}, err.message)));
        return;
    }
    document.title = `${deck.title} · Präsentieren`;

    // Gespeicherten Stand holen: zuerst dieses Gerät, sonst der letzte Stand am Server
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null'); } catch { saved = null; }
    if (!saved) {
        try {
            const res = await api.get(`/api/playback/${deckId}/state`);
            saved = res.state ?? null;
        } catch { saved = null; }
    }

    const key = deviceKey();
    ctrl = new PlaybackController(deck, {
        saved,
        onShow: showScreen,
        onChange: updateUi,
        persist: (snap, { local, server }) => {
            if (local) localStorage.setItem(LOCAL_KEY, JSON.stringify(snap));
            if (server) pushState(key, snap);
        },
    });
    buildControls();
    buildFollowLayer();
    fitStages();
    window.addEventListener('resize', fitStages);
    ctrl.begin();
    if (ctrl.restored && ctrl.active) toast('Ablauf wird an der letzten Stelle fortgesetzt.', 'ok', { label: 'Neu starten', fn: () => ctrl.restart() });
    setInterval(() => ctrl.tick(), 250);
    bindInput();
    pollRemote();
    document.addEventListener('visibilitychange', updateWakeLock);
    updateUi();
}

/** Stand an den Server – nacheinander, damit ein älterer Stand nie einen neueren überholt. */
let pushBusy = false;
let pushNext = null;
async function pushState(key, snap) {
    if (pushBusy) { pushNext = snap; return; }
    pushBusy = true;
    try {
        await api.put(`/api/playback/${deckId}/state`, { device_key: key, state: snap });
    } catch { /* offline – nächster Stand folgt */ }
    pushBusy = false;
    if (pushNext) {
        const n = pushNext;
        pushNext = null;
        pushState(key, n);
    }
}

// ---------------------------------------------------------------- Bühnen

function stageFor(index) {
    let entry = stages.get(index);
    if (entry) return entry;
    const node = el('div', { class: 'present-stage', dataset: { index: String(index) } });
    $('[data-role="stages"]').append(node);
    const stage = new Stage(node, {
        mode: 'present',
        env: { playback: ctrl, screens: deck.screens },
        hooks: {
            // Laufzeit-Änderungen (z. B. Ampel getippt) werden beim Präsentieren nicht gespeichert
            onConfig: () => {},
            onEvent: () => {},
        },
    });
    stage.load(deck.screens[index]);
    entry = { stage, node };
    stages.set(index, entry);
    sizeStage(node);
    return entry;
}

function showScreen(index, { transition = 'none', entered = true } = {}) {
    const { stage, node } = stageFor(index);
    for (const [i, e] of stages) {
        if (i === index) continue;
        if (e.node.classList.contains('is-active')) {
            // Verlassener Screen: Videos anhalten (Bühnen bleiben erhalten und würden sonst weiterlaufen)
            e.node.querySelectorAll('video').forEach((v) => v.pause());
            e.node.dispatchEvent(new CustomEvent('cn:screen-leave', { bubbles: true }));
        }
        e.node.classList.remove('is-active', 'fade-in');
    }
    node.classList.toggle('fade-in', transition === 'fade');
    node.classList.add('is-active');
    stage.broadcast('enter'); // Widgets, die beim Erscheinen etwas tun (z. B. Audio automatisch starten)
    if (entered) runOnEnter(stage, deck.screens[index]);
    // Nachbar-Screen schon vorbereiten (schnelleres Blättern)
    if (index + 1 < deck.screens.length) requestIdleOrTimeout(() => stageFor(index + 1));
    updateUi();
}

function requestIdleOrTimeout(fn) {
    if ('requestIdleCallback' in window) window.requestIdleCallback(fn, { timeout: 1000 });
    else setTimeout(fn, 300);
}

/** Aktion beim Betreten eines Screens (z. B. Timer automatisch starten). */
function runOnEnter(stage, screen) {
    const action = screen.on_enter?.action ?? 'none';
    if (action === 'start-timers') {
        for (const item of stage.items.values()) {
            if (item.data.type === 'timer' && item.instance?.start) {
                item.instance.reset?.();
                item.instance.start();
            }
        }
    }
}

/** 16:9 in den Bildschirm einpassen (Letterbox). */
function fitStages() {
    for (const { node } of stages.values()) sizeStage(node);
    if (follow) sizeStage(follow.node);
}

// „Auf allen Screens“: eigene transparente Ebene über der Bühne für die zentrale Todo-Liste und für
// gekoppelte Anzeigen (Arbeitssymbol, Phasen-Timer) mit dieser Option. Sie nutzen dieselbe Engine wie
// die Liste auf ihrem eigenen Screen – Stand und Knöpfe sind identisch. Auf ihrem eigenen Screen wird
// die Kopie ausgeblendet.
let follow = null;

function buildFollowLayer() {
    const m = ctrl.master;
    const list = [];
    if (m?.config.showEverywhere) list.push({ widget: m.widget, screenId: m.screenId, showOn: m.config.showOn });
    for (const s of deck.screens) {
        for (const w of s.content?.widgets ?? []) {
            if (['worksymbols', 'phasetimer'].includes(w.type) && w.config?.showEverywhere && (w.type === 'phasetimer' || w.config.link)) {
                list.push({ widget: w, screenId: s.id, showOn: w.config.showOn });
            }
        }
    }
    if (!list.length) return;
    const node = el('div', { class: 'present-stage present-follow', 'aria-label': 'Begleitende Anzeigen' });
    $('[data-role="stages"]').append(node);
    const stage = new Stage(node, { mode: 'present', env: { playback: ctrl, screens: deck.screens }, hooks: { onConfig: () => {}, onEvent: () => {} } });
    const home = deck.screens.find((s) => s.id === (m?.screenId ?? list[0].screenId));
    stage.setTheme(m?.theme ?? home?.content?.theme ?? 'light');
    for (const x of list) stage.addWidget(JSON.parse(JSON.stringify(x.widget)));
    follow = { stage, node, list };
    sizeStage(node);
}

function updateFollowLayer() {
    if (!follow) return;
    let any = false;
    for (const x of follow.list) {
        // Auf dem eigenen Screen steht das Original; showOn (leer = alle) begrenzt die übrigen Screens
        const cur = ctrl.screen?.id;
        const allowed = !Array.isArray(x.showOn) || x.showOn.length === 0 || x.showOn.includes(cur);
        const show = cur !== x.screenId && allowed;
        const item = follow.stage.items.get(x.widget.uid);
        if (item) item.node.hidden = !show;
        any ||= show;
    }
    follow.node.classList.toggle('is-active', any);
}

function sizeStage(node) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const w = Math.min(W, (H * 16) / 9);
    node.style.width = `${Math.floor(w)}px`;
    node.style.height = `${Math.floor((w * 9) / 16)}px`;
}

// ---------------------------------------------------------------- Steuerleiste und Overlay

const ui = {};

function buildControls() {
    const b = (ic, label, fn, cls = '') => {
        const btn = el('button', { type: 'button', class: `pc-btn ${cls}`, title: label, 'aria-label': label }, icon(ic));
        btn.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); showBar(); });
        return btn;
    };
    ui.exit = el('a', { class: 'pc-btn', href: `/edit/${deckId}`, title: 'Präsentation beenden', 'aria-label': 'Präsentation beenden' }, icon('x'));
    ui.prev = b('chevron-left', 'Zurück (←)', () => ctrl.prev());
    ui.play = b('play', 'Start (Leertaste)', () => ctrl.toggle(), 'pc-play');
    ui.next = b('chevron-right', 'Weiter (→)', () => ctrl.next());
    // Todo-Liste von Hand weiterschalten – auch wenn sie auf dem aktuellen Screen nicht zu sehen ist
    ui.stepPrev = b('skip-back', 'Todo: Schritt zurück (↑)', () => stepPrev());
    ui.stepNext = b('skip-forward', 'Todo: nächster Schritt (↓)', () => stepNext());
    ui.pos = el('span', { class: 'pc-pos' });
    ui.rest = el('span', { class: 'pc-rest' });
    ui.progress = el('div', { class: 'pc-progress' }, el('div', { class: 'pc-progress-bar' }));
    ui.restart = b('rotate-ccw', 'Von vorn beginnen', () => ctrl.restart());
    ui.overlayToggle = b('list-checks', 'Todo-Overlay ein/aus', () => {
        overlayOn = !overlayOn;
        localStorage.setItem('cn.present.overlay', overlayOn ? 'on' : 'off');
        updateUi();
    });
    ui.fs = b('maximize', 'Vollbild (F)', toggleFullscreen);
    ui.remote = b('smartphone', 'Fernbedienung (Handy)', showRemoteQr);
    ui.bar = $('[data-role="controls"]');
    ui.bar.replaceChildren(ui.exit, el('span', { class: 'pc-sep' }), ui.prev, ui.play, ui.next,
        ui.stepSep = el('span', { class: 'pc-sep' }), ui.stepPrev, ui.stepNext,
        el('div', { class: 'pc-info' }, el('div', { class: 'pc-text' }, ui.pos, ui.rest), ui.progress),
        ui.restart, ui.overlayToggle, ui.remote, ui.fs);
    ui.overlayToggle.hidden = !ctrl.engine || !!ctrl.master?.config.showEverywhere;
    ui.overlay = $('[data-role="overlay"]');
}

let overlayOn = localStorage.getItem('cn.present.overlay') !== 'off';

function updateUi() {
    if (!ctrl || !ui.bar) return;
    const total = deck.screens.length;
    ui.pos.textContent = `Screen ${ctrl.index + 1} / ${total}`;
    const rest = ctrl.screenRemainingMs();
    ui.rest.textContent = rest !== null ? `noch ${formatDuration(Math.ceil(Math.max(0, rest) / 1000))}` : '';
    ui.progress.firstChild.style.transform = `scaleX(${ctrl.progress()})`;
    ui.prev.disabled = ctrl.index === 0;
    ui.next.disabled = ctrl.index >= total - 1 && ctrl.mode !== 'loop';
    ui.play.hidden = !ctrl.playable;
    const e = ctrl.engine;
    const steps = !!e?.timed;
    ui.stepSep.hidden = !steps;
    ui.stepPrev.hidden = !steps;
    ui.stepNext.hidden = !steps;
    if (steps) {
        ui.stepPrev.disabled = !(e.index > 0);
        ui.stepNext.disabled = e.finished || e.steps.length === 0;
    }
    setIcon(ui.play, ctrl.playing ? 'pause' : 'play');
    ui.play.setAttribute('aria-label', ctrl.playing ? 'Pause (Leertaste)' : 'Start (Leertaste)');
    ui.play.title = ui.play.getAttribute('aria-label');
    ui.overlayToggle.setAttribute('aria-pressed', String(overlayOn));
    updateFollowLayer();
    updateOverlay();
    updateWakeLock();
}

/** Overlay oben rechts: aktueller Todo-Schritt mit Countdown – nur, wenn die Liste nicht selbst zu sehen ist. */
function updateOverlay() {
    const e = ctrl.engine;
    const masterVisible = ctrl.master && ctrl.screen?.id === ctrl.master.screenId;
    const enabled = deck.settings?.overlay !== false && overlayOn && !follow;
    const step = e?.current;
    const show = enabled && e && step && !masterVisible && (e.running || e.mode === 'clock') && !e.finished;
    ui.overlay.hidden = !show;
    if (!show) return;
    const rest = e.remainingMs();
    const sym = step.isBreak ? symbolFor('pause') : step.social ? symbolFor(step.social) : null;
    const next = e.steps[e.index + 1];
    const frac = rest !== null && e.durationMs(e.index) ? Math.max(0, Math.min(1, rest / e.durationMs(e.index))) : null;
    const bar = el('div', { class: 'ov-progress' }, el('div', { class: 'ov-progress-bar' }));
    if (frac !== null) bar.firstChild.style.transform = `scaleX(${frac})`;
    ui.overlay.classList.toggle('is-ended', e.ended || (rest !== null && rest <= 0));
    ui.overlay.classList.toggle('is-paused', e.paused);
    ui.overlay.replaceChildren(
        el('div', { class: 'ov-row' },
            sym ? el('span', { class: 'ov-icon', title: sym.label }, icon(sym.icon)) : null,
            el('span', { class: 'ov-title' }, step.title || 'Schritt'),
            rest !== null ? el('span', { class: 'ov-time' }, e.paused ? icon('pause') : null, formatDuration(Math.ceil(rest / 1000))) : null),
        frac !== null ? bar : null,
        next ? el('div', { class: 'ov-next' }, `Danach: ${next.title}`) : null);
}

// Leiste nach 3 s ohne Bewegung ausblenden
let hideTimer = 0;
function showBar() {
    document.body.classList.remove('controls-hidden');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
        if (!ui.bar.matches(':hover') && !ui.bar.querySelector(':focus-visible')) document.body.classList.add('controls-hidden');
        else showBar();
    }, HIDE_AFTER_MS);
}

// ---------------------------------------------------------------- Eingaben

function bindInput() {
    document.addEventListener('pointermove', showBar);
    document.addEventListener('pointerdown', showBar);
    showBar();

    document.addEventListener('keydown', (ev) => {
        if (ev.target instanceof Element && ev.target.closest('input, textarea, [contenteditable="true"]')) return;
        // Ein Widget (z. B. Video) ist im Vollbild: nicht blättern, Tasten gehören dem Widget
        if (widgetFullscreen()) return;
        switch (ev.key) {
            case 'ArrowRight': case 'PageDown': ev.preventDefault(); ctrl.next(); break;
            case 'ArrowLeft': case 'PageUp': ev.preventDefault(); ctrl.prev(); break;
            case ' ': ev.preventDefault(); ctrl.toggle(); break;
            case 'ArrowDown': ev.preventDefault(); stepNext(); break;
            case 'ArrowUp': ev.preventDefault(); stepPrev(); break;
            case 'f': case 'F': toggleFullscreen(); break;
            case 'b': case 'B': case '.': toggleBlank(); break;
            case 'Home': ctrl.show(0); break;
            case 'End': ctrl.show(deck.screens.length - 1); break;
            default: return;
        }
        showBar();
    });

    // Wischen zum Blättern (nicht auf Bedienelementen der Widgets)
    let start = null;
    const area = $('[data-role="stages"]');
    area.addEventListener('pointerdown', (ev) => {
        if (ev.target.closest('button, input, select, textarea, a, [contenteditable="true"]')) { start = null; return; }
        start = { x: ev.clientX, y: ev.clientY, t: performance.now() };
    });
    area.addEventListener('pointerup', (ev) => {
        if (!start || widgetFullscreen()) return;
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        const fast = performance.now() - start.t < 700;
        start = null;
        if (fast && Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.6) {
            if (dx < 0) ctrl.next(); else ctrl.prev();
        }
    });
}

/** Nächster Todo-Schritt; vor dem Start startet das die Liste. */
function stepNext() {
    const e = ctrl.engine;
    if (!e?.timed || e.finished) return;
    e.next(); // vor dem Start: startet die Liste
}

function stepPrev() {
    ctrl.engine?.prev();
}

// ---------------------------------------------------------------- Fernbedienung

const REMOTE_FAST_MS = 1500;
const REMOTE_IDLE_MS = 8000; // ohne Handy selten nachsehen; „hello“ vom Handy schaltet auf schnell
let remoteLast = null;
let remoteFastUntil = 0;
let remoteTimer = 0;

let remoteBusy = false;

async function pollRemote() {
    if (remoteBusy) return;
    remoteBusy = true;
    clearTimeout(remoteTimer);
    try {
        const res = await api.get(`/api/playback/${deckId}/commands${remoteLast === null ? '' : `?after=${remoteLast}`}`);
        remoteLast = res.last;
        res.commands.forEach(runRemote);
    } catch { /* offline o. Ä. – nächster Versuch */ }
    remoteBusy = false;
    const delay = document.hidden ? 20000 : (Date.now() < remoteFastUntil ? REMOTE_FAST_MS : REMOTE_IDLE_MS);
    remoteTimer = setTimeout(pollRemote, delay);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && remoteLast !== null) pollRemote(); });

function runRemote({ command, arg }) {
    remoteFastUntil = Date.now() + 30 * 60000;
    const e = ctrl.engine;
    switch (command) {
        case 'hello': toast('Fernbedienung verbunden.'); break;
        case 'next': ctrl.next(); break;
        case 'prev': ctrl.prev(); break;
        case 'toggle': ctrl.toggle(); break;
        case 'restart': ctrl.restart(); break;
        case 'goto': ctrl.show(arg); break;
        case 'step_next': e?.next(); break;
        case 'step_prev': e?.prev(); break;
        case 'add_time': e?.addTime(arg); break;
        case 'blank': toggleBlank(); return;
        default: return;
    }
    ctrl.save(true);
}

function toggleBlank() {
    ctrl.blank = !ctrl.blank;
    document.body.classList.toggle('is-blank', ctrl.blank);
    ctrl.save(true);
}

function isLocalHost() {
    return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.hostname.endsWith('.localhost');
}

function showRemoteQr() {
    document.querySelector('.remote-qr')?.remove();
    const url = `${location.origin}/remote/${deckId}`;
    const close = el('button', { type: 'button', class: 'pc-btn', 'aria-label': 'Schließen' }, icon('x'));
    const box = el('div', { class: 'remote-qr', role: 'dialog', 'aria-label': 'Fernbedienung' },
        el('div', { class: 'remote-qr-card' }, close,
            el('h2', {}, 'Mit dem Handy steuern'),
            el('div', { class: 'remote-qr-code' }, qrSvg(url)),
            el('p', {}, 'QR-Code mit dem Handy scannen und dort mit deinem Konto anmelden. Dann kannst du blättern, die Todo-Liste steuern und den Bildschirm schwarz schalten.'),
            el('p', { class: 'remote-qr-url' }, url),
            isLocalHost() ? el('p', { class: 'remote-qr-warn' }, 'Achtung: „localhost“ kann das Handy nicht erreichen. Öffne ChalkNorris auf diesem Rechner über seine Netzwerkadresse (Adresse wie 192.168.…:8090 statt localhost:8090) – Handy und Rechner müssen im selben WLAN sein.') : null));
    const remove = () => { box.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); remove(); } };
    close.addEventListener('click', remove);
    box.addEventListener('click', (ev) => { if (ev.target === box) remove(); });
    document.addEventListener('keydown', onKey, true);
    document.body.append(box);
    remoteFastUntil = Date.now() + 5 * 60000; // gleich nach dem Scannen flott reagieren
}

const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
const widgetFullscreen = () => !!fullscreenElement()?.closest?.('.widget') || !!document.querySelector('.widget.is-maximized');

function toggleFullscreen() {
    const root = document.documentElement;
    if (fullscreenElement()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
    else (root.requestFullscreen ?? root.webkitRequestFullscreen)?.call(root);
}
document.addEventListener('fullscreenchange', () => ui.fs?.replaceChildren(icon(fullscreenElement() ? 'minimize' : 'maximize')));
document.addEventListener('webkitfullscreenchange', () => ui.fs?.replaceChildren(icon(fullscreenElement() ? 'minimize' : 'maximize')));

// ---------------------------------------------------------------- Bildschirm wach halten

async function updateWakeLock() {
    const want = ctrl?.active && document.visibilityState === 'visible';
    if (!('wakeLock' in navigator) || wakePending) return;
    wakePending = true;
    try {
        if (want && !wakeLock) {
            wakeLock = await navigator.wakeLock.request('screen');
            wakeLock.addEventListener('release', () => { wakeLock = null; });
        } else if (!want && wakeLock) {
            const w = wakeLock;
            wakeLock = null;
            await w.release();
        }
    } catch {
        wakeLock = null; // z. B. Energiesparmodus – kein Fehler für die Lehrkraft
    } finally {
        wakePending = false;
    }
}

init();
