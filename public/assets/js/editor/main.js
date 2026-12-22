// Screen-Editor: Bühne, Widget-Leiste, Screen-Leiste, Einstellungen, Hintergründe,
// Rückgängig/Wiederholen, automatisches Speichern (1 s) und Vorschaubilder.

import { lookPicker, openLookPopover } from './look-picker.js';
import { layoutPicker, layoutContent } from './layouts.js';
import { openPopover } from '../core/popover.js';
import Sortable from '../../vendor/sortable/sortable.esm.js';
import { api } from '../core/api.js';
import { el, icon, toast, confirmDialog, promptDialog } from '../core/ui.js';
import { unlockAudio } from '../core/sound.js';
import { Stage, uid } from '../screen/stage.js';
import { PRESETS, GRADIENTS, COLORS, applyBackground } from '../screen/backgrounds.js';
import { ABSTRACTS, PALETTES, abstractImage, abstractIsDark, normalizeAbstract } from '../screen/abstract.js';
import { MOTIONS, SCENES, drawMotionFrame } from '../screen/motion.js';
import { THEMES } from '../screen/themes.js';
import { renderThumbnail } from '../screen/thumbnail.js';
import { DEFAULT_TOOLBAR, getWidget, widgetGroups } from '../widgets/registry.js';
import { pickMedia, formatDuration, parseDuration } from '../widgets/common.js';
import { EditLayer } from './interactions.js';
import { buildSettingsForm } from './settings-form.js';
import { findMasterTodo } from '../screen/playback.js';

const $ = (sel) => document.querySelector(sel);
const deckId = Number(document.body.dataset.deck);

const state = {
    deck: null,
    screens: [],
    index: 0,
    history: new Map(), // screenId → { stack: [], pos }
    dirty: new Set(), // screenIds mit ungespeicherten Änderungen
    deckDirty: false,
    saving: false,
    saveTimer: 0,
    coalesceTimer: 0,
    thumbTimers: new Map(),
    toolbar: DEFAULT_TOOLBAR,
    panel: null, // 'settings' | 'background' | 'more'
};

let stage;
let layer;

// ---------------------------------------------------------------- Start

async function init() {
    unlockAudio();
    try {
        const [deck, prefs] = await Promise.all([api.get(`/api/decks/${deckId}`), api.get('/api/account/preferences')]);
        state.deck = deck;
        state.screens = deck.screens;
        if (Array.isArray(prefs.preferences?.toolbar) && prefs.preferences.toolbar.length) state.toolbar = prefs.preferences.toolbar;
    } catch (err) {
        $('[data-role="canvas"]').replaceChildren(el('div', { class: 'empty-state' }, el('h2', {}, 'Ablauf konnte nicht geladen werden'), el('p', {}, err.message)));
        return;
    }
    api.post(`/api/decks/${deckId}/touch`).catch(() => {});

    stage = new Stage($('[data-role="stage"]'), {
        mode: 'edit',
        env: {
            get screens() { return state.screens; },
            /** Id des offenen Screens (z. B. für „auf diesen Screens zeigen“). */
            get currentScreenId() { return stage?.screen?.id ?? null; },
            /** Widget mit Startkonfiguration einfügen (z. B. gekoppelte Anzeigen aus der Todo-Liste). */
            addWidget: (type, config) => addWidget(type, config),
        },
        hooks: {
            onConfig: (wuid, patch, opts) => {
                markDirty();
                if (opts.coalesce) commitSoon('Bearbeiten');
                else commit('Widget');
                if (state.panel === 'settings' && layer.selected === wuid) refreshSettingsPanel();
            },
            onOpenSettings: (wuid) => { layer.select(wuid); openPanel('settings'); },
            onEvent: () => {},
        },
    });
    layer = new EditLayer(stage, {
        onSelect: (wuid) => {
            if (state.panel === 'settings') {
                if (wuid) refreshSettingsPanel();
                else closePanel();
            }
        },
        onCommit: (reason) => { markDirty(); commit(reason); },
        onAction: widgetAction,
    });

    const q = new URLSearchParams(location.search);
    const startScreen = Number(q.get('screen'));
    const idx = state.screens.findIndex((s) => s.id === startScreen);
    $('[data-role="deck-title"]').value = state.deck.title;
    buildDock();
    buildScreenStrip();
    showScreen(idx >= 0 ? idx : 0);
    fitStage();
    // Fehlende Vorschaubilder nachholen (z. B. nach Import oder KI-Ablauf), gestaffelt
    if (state.deck.permission !== 'view') {
        state.screens.filter((s) => !s.thumb).forEach((s, i) => {
            state.thumbTimers.set(s.id, setTimeout(() => makeThumb(s.id), 1500 + i * 500));
        });
    }
    new ResizeObserver(fitStage).observe($('[data-role="canvas"]'));
    bindTopbar();
    bindKeys();
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(true); });
}

function current() {
    return state.screens[state.index];
}

// ---------------------------------------------------------------- Bühne

function fitStage() {
    const canvas = $('[data-role="canvas"]');
    const r = canvas.getBoundingClientRect();
    const pad = document.body.classList.contains('is-fullscreen') ? 0 : 24;
    const w = Math.max(200, Math.min(r.width - pad * 2, ((r.height - pad * 2) * 16) / 9));
    const s = stage.root.style;
    s.width = `${Math.floor(w)}px`;
    s.height = `${Math.floor((w * 9) / 16)}px`;
    s.setProperty('--stage-w', `${w}px`);
}

function showScreen(index) {
    if (index < 0 || index >= state.screens.length) return;
    syncCurrentContent();
    layer?.select(null);
    state.index = index;
    const screen = current();
    stage.load(screen);
    paintTodoGhost();
    if (state.panel === 'deck') renderDeckPanel();
    if (!state.history.has(screen.id)) state.history.set(screen.id, { stack: [snapshot()], pos: 0 });
    updateNav();
    highlightStrip();
    updateUndoButtons();
    if (state.panel === 'background') renderBackgroundPanel();
    if (state.panel === 'settings') closePanel();
    const url = new URL(location.href);
    url.searchParams.set('screen', String(screen.id));
    history.replaceState(null, '', url);
}

/** Inhalt der Bühne in das Screen-Objekt übernehmen. */
function syncCurrentContent() {
    const screen = current();
    // Nur übernehmen, wenn genau dieser Screen auf der Bühne liegt
    if (screen && stage && stage.screen === screen) screen.content = stage.content();
}

/** Platzhalter für eine Todo-Liste „auf allen Screens“, damit man auf anderen Screens um sie herum planen kann. */
function paintTodoGhost() {
    stage.layer.querySelector('.todo-ghost')?.remove();
    const m = findMasterTodo(state.screens);
    if (!m || !m.config.showEverywhere || m.screenId === current().id) return;
    const w = m.widget;
    const ghost = el('div', { class: 'todo-ghost', 'aria-hidden': 'true' }, icon('list-checks'), el('span', {}, 'Todo-Liste wird hier beim Präsentieren eingeblendet'));
    Object.assign(ghost.style, { left: `${w.x}%`, top: `${w.y}%`, width: `${w.w}%`, height: `${w.h}%` });
    stage.layer.append(ghost);
}

function updateNav() {
    $('[data-role="screen-pos"]').textContent = `Screen ${state.index + 1} von ${state.screens.length}`;
    $('[data-action="prev-screen"]').disabled = state.index === 0;
    $('[data-action="next-screen"]').disabled = state.index >= state.screens.length - 1;
    const pos = $('[data-role="dock-pos"]');
    if (pos) pos.textContent = `${state.index + 1} / ${state.screens.length}`;
    document.querySelectorAll('[data-dock-nav="prev"]').forEach((b) => { b.disabled = state.index === 0; });
    document.querySelectorAll('[data-dock-nav="next"]').forEach((b) => { b.disabled = state.index >= state.screens.length - 1; });
}

// ---------------------------------------------------------------- Verlauf (Rückgängig/Wiederholen)

function snapshot() {
    const s = current();
    return JSON.stringify({ content: stage.content(), background: s.background });
}

function commit() {
    clearTimeout(state.coalesceTimer);
    const h = state.history.get(current().id);
    if (!h) return;
    const snap = snapshot();
    if (h.stack[h.pos] === snap) return;
    h.stack = h.stack.slice(0, h.pos + 1);
    h.stack.push(snap);
    if (h.stack.length > 100) h.stack.shift();
    h.pos = h.stack.length - 1;
    updateUndoButtons();
}

/** Für Texteingaben: mehrere Änderungen zu einem Schritt zusammenfassen. */
function commitSoon() {
    clearTimeout(state.coalesceTimer);
    state.coalesceTimer = setTimeout(commit, 700);
}

function restore(step) {
    commit(); // offene Änderungen sichern
    const h = state.history.get(current().id);
    const next = h.pos + step;
    if (next < 0 || next >= h.stack.length) return;
    h.pos = next;
    const data = JSON.parse(h.stack[h.pos]);
    const sel = layer.selected;
    current().content = data.content;
    current().background = data.background;
    stage.load(current());
    paintTodoGhost();
    if (sel && stage.get(sel)) layer.select(sel);
    else layer.select(null);
    if (state.panel === 'background') renderBackgroundPanel();
    markDirty();
    updateUndoButtons();
}

function updateUndoButtons() {
    const h = state.history.get(current()?.id);
    $('[data-action="undo"]').disabled = !h || h.pos <= 0;
    $('[data-action="redo"]').disabled = !h || h.pos >= h.stack.length - 1;
}

// ---------------------------------------------------------------- Speichern

function markDirty(screenId = current().id) {
    state.dirty.add(screenId);
    setStatus('dirty');
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(save, 1000);
}

function setStatus(s, msg = '') {
    const box = $('[data-role="status"]');
    box.dataset.state = s;
    const text = { dirty: 'Nicht gespeichert', saving: 'Speichert …', saved: 'Gespeichert', error: msg || 'Speichern fehlgeschlagen' }[s];
    box.replaceChildren(icon({ dirty: 'circle-alert', saving: 'refresh-cw', saved: 'circle-check', error: 'triangle-alert' }[s]), el('span', {}, text));
    if (s === 'error') {
        const retry = el('button', { type: 'button', class: 'link-btn' }, 'Erneut versuchen');
        retry.addEventListener('click', save);
        box.append(retry);
    }
}

async function save() {
    clearTimeout(state.saveTimer);
    if (state.saving) {
        state.saveTimer = setTimeout(save, 500);
        return;
    }
    syncCurrentContent();
    const ids = [...state.dirty];
    if (ids.length === 0 && !state.deckDirty) return;
    state.saving = true;
    const deckPending = state.deckDirty;
    setStatus('saving');
    try {
        if (state.deckDirty) {
            state.deckDirty = false;
            await api.patch(`/api/decks/${deckId}`, { title: state.deck.title, description: state.deck.description ?? '', play_mode: state.deck.play_mode, settings: state.deck.settings ?? {} });
        }
        for (const id of ids) {
            const s = state.screens.find((x) => x.id === id);
            state.dirty.delete(id);
            if (!s) continue;
            await api.patch(`/api/screens/${id}`, screenPayload(s));
            scheduleThumb(id);
        }
        setStatus(state.dirty.size ? 'dirty' : 'saved');
    } catch (err) {
        ids.forEach((id) => state.dirty.add(id));
        if (deckPending) state.deckDirty = true;
        setStatus('error', err.status === 0 ? 'Keine Verbindung – Änderungen sind noch nicht gespeichert' : err.message);
    } finally {
        state.saving = false;
    }
}

// Nach erneuter Anmeldung in einem anderen Tab: liegen gebliebene Änderungen speichern
window.addEventListener('cn:session-restored', () => save());

function screenPayload(s) {
    return { content: s.content, background: s.background, title: s.title, duration_sec: s.duration_sec ?? null, transition: s.transition ?? 'none', on_enter: s.on_enter ?? null };
}

/** Beim Verlassen: ausstehende Änderungen per keepalive-Request senden. */
function flushSave(keepalive = false) {
    syncCurrentContent();
    if (!keepalive) return save();
    const token = document.querySelector('meta[name="csrf-token"]')?.content ?? '';
    for (const id of state.dirty) {
        const s = state.screens.find((x) => x.id === id);
        if (!s) continue;
        fetch(`/api/screens/${id}`, {
            method: 'PATCH',
            keepalive: true,
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
            body: JSON.stringify(screenPayload(s)),
        });
    }
    state.dirty.clear();
    return Promise.resolve();
}

function onLeave(ev) {
    if (state.dirty.size || state.saving) {
        flushSave(true);
        ev.preventDefault();
        ev.returnValue = '';
    }
}

// ---------------------------------------------------------------- Vorschaubilder

function scheduleThumb(screenId) {
    clearTimeout(state.thumbTimers.get(screenId));
    state.thumbTimers.set(screenId, setTimeout(() => makeThumb(screenId), 1500));
}

async function makeThumb(screenId) {
    const s = state.screens.find((x) => x.id === screenId);
    if (!s) return;
    try {
        const blob = await renderThumbnail(s);
        if (!blob) return;
        const res = await fetch(`/api/screens/${screenId}/thumbnail`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': blob.type, 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content ?? '' },
            body: blob,
        });
        if (res.ok) {
            s.thumb = (await res.json()).thumb;
            updateStripThumb(s);
        }
    } catch {
        // Vorschaubild ist nicht kritisch
    }
}

// ---------------------------------------------------------------- Widgets

async function addWidget(type, preset = null) {
    const def = getWidget(type);
    if (!def) return;
    // Widgets mit Vorauswahl (z. B. Sticker): erst wählen, dann einfügen
    let chosen = null;
    if (def.choose && !preset) {
        closePanel('more');
        chosen = await def.choose();
        if (!chosen) return;
        preset = chosen.config;
    }
    const { w, h } = chosen?.size ?? def.size;
    const spot = freeSpot(w, h);
    const data = {
        uid: uid(),
        type,
        x: spot.x,
        y: spot.y,
        w, h,
        z: stage.maxZ() + 1,
        locked: false,
        config: { ...def.defaults(), ...(preset ?? {}) },
    };
    stage.addWidget(data);
    layer.select(data.uid);
    markDirty();
    commit('Widget hinzufügen');
    closePanel('more');
    // Widgets, die erst eingerichtet werden müssen
    if (type === 'image') {
        pickMedia({ type: 'image' }).then((m) => {
            if (m) { stage.updateConfig(data.uid, { mediaId: m.id }); markDirty(); commit(); }
        });
    } else if (chosen?.openSettings || ['qr', 'randomname', 'wheel', 'helpers', 'groups'].includes(type)) {
        openPanel('settings');
    }
}

/** Sucht den Platz mit der geringsten Überdeckung durch vorhandene Widgets (bei Gleichstand: Mitte bevorzugt). */
function freeSpot(w, h) {
    const others = [...stage.items.values()].map((i) => i.data);
    let best = { x: 50 - w / 2, y: 50 - h / 2, score: Infinity };
    for (let y = 3; y <= 97 - h; y += 3) {
        for (let x = 2; x <= 98 - w; x += 3) {
            let overlap = 0;
            for (const o of others) {
                const ox = Math.max(0, Math.min(x + w, o.x + o.w) - Math.max(x, o.x));
                const oy = Math.max(0, Math.min(y + h, o.y + o.h) - Math.max(y, o.y));
                overlap += ox * oy;
            }
            const center = Math.hypot(x + w / 2 - 50, y + h / 2 - 50) / 1000;
            const score = overlap + center;
            if (score < best.score) best = { x, y, score };
        }
    }
    return { x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 10) / 10 };
}

async function widgetAction(name, wuid, anchor = null) {
    const item = stage.get(wuid);
    if (!item) return;
    switch (name) {
        case 'settings':
            openPanel('settings');
            break;
        case 'duplicate': {
            const copy = JSON.parse(JSON.stringify(stage.content().widgets.find((w) => w.uid === wuid)));
            copy.uid = uid();
            copy.x = Math.min(100 - copy.w, copy.x + 3);
            copy.y = Math.min(100 - copy.h, copy.y + 3);
            copy.z = stage.maxZ() + 1;
            copy.locked = false;
            stage.addWidget(copy);
            layer.select(copy.uid);
            markDirty();
            commit('Duplizieren');
            break;
        }
        case 'copyto':
            copyMenu(wuid, anchor ?? item.node);
            break;
        case 'look':
            openLookPopover(anchor ?? item.node, item.data.look, (look) => setWidgetLook(wuid, look));
            break;
        case 'back': {
            // Ganz nach hinten: alle anderen eine Ebene nach vorn schieben
            for (const other of stage.items.values()) {
                if (other !== item) { other.data.z = (other.data.z ?? 1) + 1; stage.position(other); }
            }
            item.data.z = 0;
            stage.position(item);
            markDirty();
            commit('Hintergrund-Ebene');
            break;
        }
        case 'front':
            item.data.z = stage.maxZ() + 1;
            stage.position(item);
            markDirty();
            commit('Vordergrund');
            break;
        case 'lock':
            item.data.locked = !item.data.locked;
            layer.refreshChrome();
            markDirty();
            commit('Sperren');
            break;
        case 'delete':
            if (item.data.locked) {
                toast('Das Widget ist gesperrt. Entsperre es zuerst.', 'error');
                return;
            }
            layer.select(null);
            stage.removeWidget(wuid);
            markDirty();
            commit('Löschen');
            toast('Widget gelöscht.', 'ok', { label: 'Rückgängig', fn: () => restore(-1) });
            break;
        default:
            break;
    }
}

// ---------------------------------------------------------------- Seitenpanel

function openPanel(kind) {
    state.panel = kind;
    const panel = $('[data-role="panel"]');
    panel.hidden = false;
    document.body.classList.add('has-panel');
    if (kind === 'settings') refreshSettingsPanel();
    if (kind === 'background') renderBackgroundPanel();
    if (kind === 'more') renderMorePanel();
    if (kind === 'deck') renderDeckPanel();
    document.querySelectorAll('[data-panel-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.panelToggle === kind)));
    fitStage();
}

function closePanel(onlyKind = null) {
    if (onlyKind && state.panel !== onlyKind) return;
    state.panel = null;
    $('[data-role="panel"]').hidden = true;
    document.body.classList.remove('has-panel');
    document.querySelectorAll('[data-panel-toggle]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    commit();
    fitStage();
}

function panelShell(title, ...content) {
    const close = el('button', { type: 'button', class: 'btn btn-icon btn-ghost', 'aria-label': 'Schließen', title: 'Schließen (Esc)' }, icon('x'));
    close.addEventListener('click', () => closePanel());
    $('[data-role="panel"]').replaceChildren(el('div', { class: 'panel-head' }, el('h2', {}, title), close), el('div', { class: 'panel-body' }, ...content));
}

/** Aussehen setzen (Schnellleiste und Einstellungs-Panel). */
function setWidgetLook(wuid, look) {
    stage.setLook(wuid, look);
    markDirty();
    commitSoon();
}

function refreshSettingsPanel() {
    const item = layer.selected ? stage.get(layer.selected) : null;
    if (!item || !item.def) {
        closePanel();
        return;
    }
    // Panel nicht neu aufbauen, solange darin getippt wird
    const panel = $('[data-role="panel"]');
    if (panel.dataset.uid === item.data.uid && panel.contains(document.activeElement) && document.activeElement !== panel) return;
    panel.dataset.uid = item.data.uid;
    const fields = item.def.settings?.(item.data.config, stage.env) ?? [];
    const form = buildSettingsForm(fields, item.data.config, (patch) => {
        stage.updateConfig(item.data.uid, patch);
        markDirty();
        commitSoon();
    });
    if (fields.length === 0) form.append(el('p', { class: 'hint' }, 'Dieses Widget hat keine weiteren Einstellungen.'));
    const look = el('details', { class: 'look-section', open: true },
        el('summary', {}, icon('palette'), 'Aussehen'),
        lookPicker(item.data.look, (l) => setWidgetLook(item.data.uid, l)));
    panelShell(`${item.def.label} – Einstellungen`, look, form);
}

/** „Meine Hintergründe“: schon benutzte eigene Hintergrundbilder (einmal pro Editor-Sitzung geladen). */
let myBackgrounds = null;
async function loadMyBackgrounds() {
    try {
        myBackgrounds = (await api.get('/api/media/backgrounds')).media ?? [];
    } catch {
        myBackgrounds = [];
    }
    if (state.panel === 'background') renderBackgroundPanel();
}

function renderBackgroundPanel() {
    if (myBackgrounds === null) { myBackgrounds = []; loadMyBackgrounds(); }
    const s = current();
    const bg = s.background ?? {};
    const swatch = (cls, label, active, onClick, setup) => {
        const b = el('button', { type: 'button', class: `bg-swatch ${cls}`, title: label, 'aria-label': label, 'aria-pressed': String(active) });
        setup?.(b);
        b.addEventListener('click', onClick);
        return b;
    };
    const setBg = (next) => {
        // Die Bewegung (Schnee …) bleibt beim Wechsel des Hintergrunds erhalten, außer sie wird ausdrücklich gesetzt
        if (!('fx' in next) && bg.fx) next = { ...next, fx: bg.fx };
        if (!next.fx) delete next.fx;
        if (next.type === 'image' && !myBackgrounds.some((m) => m.id === next.mediaId)) {
            myBackgrounds.unshift({ id: next.mediaId, original_name: '', url: `/media/${Number(next.mediaId)}` });
        }
        s.background = next;
        stage.setBackground(next);
        markDirty();
        commit('Hintergrund');
        renderBackgroundPanel();
    };

    // Bewegte Szenen: Muster plus Bewegung mit einem Klick; Vorschau als Standbild
    const scenes = el('div', { class: 'swatch-grid' }, ...SCENES.map((sc) => swatch('bg-abs bg-scene', sc.label,
        bg.type === 'abstract' && bg.value === sc.bg.value && bg.fx === sc.bg.fx && bg.c1 === sc.bg.c1,
        () => setBg({ ...sc.bg }),
        (b) => {
            b.style.backgroundImage = abstractImage(sc.bg);
            const cv = el('canvas', { width: '160', height: '100', 'aria-hidden': 'true' });
            drawMotionFrame(cv.getContext('2d'), 160, 100, sc.bg.fx, abstractIsDark(sc.bg));
            b.append(cv);
        })));
    const motionRow = el('div', { class: 'segmented segmented-wrap motion-row' }, ...[{ value: '', label: 'Keine' }, ...MOTIONS].map((m) => {
        const b = el('button', { type: 'button', 'aria-pressed': String((bg.fx ?? '') === m.value) }, m.label);
        b.addEventListener('click', () => setBg({ ...bg, fx: m.value || undefined }));
        return b;
    }));

    const presets = el('div', { class: 'swatch-grid' }, ...PRESETS.map((p) => swatch(`bg-${p.value}`, p.label, bg.type === 'preset' && bg.value === p.value, () => setBg({ type: 'preset', value: p.value }))));
    const gradients = el('div', { class: 'swatch-grid' }, ...GRADIENTS.map((g) => swatch(`bg-${g.value}`, g.label, bg.type === 'gradient' && bg.value === g.value, () => setBg({ type: 'gradient', value: g.value }))));
    // Abstrakte Muster: Vorschau in den aktuell gewählten Farben (falls gerade ein Muster aktiv ist)
    const curAbs = bg.type === 'abstract' ? normalizeAbstract(bg) : null;
    const abstracts = el('div', { class: 'swatch-grid' }, ...ABSTRACTS.map((a) => {
        const look = curAbs ? { ...a, c1: curAbs.c1, c2: curAbs.c2 } : a;
        return swatch('bg-abs', a.label, curAbs?.value === a.value,
            () => setBg({ type: 'abstract', value: a.value, c1: look.c1, c2: look.c2 }),
            (b) => { b.style.backgroundImage = abstractImage({ ...look, type: 'abstract' }); });
    }));
    let absColors = null;
    if (curAbs) {
        // Live-Vorschau beim Ziehen im Farbwähler, gespeichert wird beim Loslassen
        const live = (patch) => { s.background = { ...curAbs, ...s.background, ...patch }; stage.setBackground(s.background); };
        const picker = (key, label) => {
            const inp = el('input', { type: 'color', value: curAbs[key], 'aria-label': label, title: label });
            inp.addEventListener('input', () => live({ [key]: inp.value }));
            inp.addEventListener('change', () => setBg({ ...normalizeAbstract(s.background), [key]: inp.value }));
            return inp;
        };
        const swap = el('button', { type: 'button', class: 'btn btn-icon btn-sm', title: 'Farben tauschen', 'aria-label': 'Farben tauschen' }, icon('arrow-left-right'));
        swap.addEventListener('click', () => setBg({ ...curAbs, c1: curAbs.c2, c2: curAbs.c1 }));
        const pals = el('div', { class: 'abs-palettes' }, ...PALETTES.map(([c1, c2]) => {
            const b = el('button', { type: 'button', class: 'abs-pal', title: 'Farbpaar übernehmen', 'aria-label': `Farben ${c1} und ${c2}`, 'aria-pressed': String(curAbs.c1 === c1 && curAbs.c2 === c2) });
            b.style.background = `linear-gradient(135deg, ${c1} 0 50%, ${c2} 50% 100%)`;
            b.addEventListener('click', () => setBg({ ...curAbs, c1, c2 }));
            return b;
        }));
        absColors = el('div', { class: 'abs-colors' },
            el('div', { class: 'abs-pickers' }, el('label', {}, el('span', {}, 'Farbe 1'), picker('c1', 'Farbe 1')), swap, el('label', {}, el('span', {}, 'Farbe 2'), picker('c2', 'Farbe 2'))),
            pals);
    }

    const colors = el('div', { class: 'swatch-grid swatch-grid-small' }, ...COLORS.map((c) => swatch('', c, bg.type === 'color' && bg.value === c, () => setBg({ type: 'color', value: c }), (b) => { b.style.backgroundColor = c; })));
    const custom = el('input', { type: 'color', value: bg.type === 'color' ? bg.value : '#2c5a4c', 'aria-label': 'Eigene Farbe' });
    custom.addEventListener('change', () => setBg({ type: 'color', value: custom.value }));

    const imgBtn = el('button', { type: 'button', class: 'btn btn-block' }, icon('image-plus'), bg.type === 'image' ? 'Anderes Bild wählen …' : 'Eigenes Bild hochladen …');
    imgBtn.addEventListener('click', async () => {
        const m = await pickMedia({ type: 'image', title: 'Hintergrundbild' });
        if (m) setBg({ type: 'image', mediaId: m.id, fit: 'cover' });
    });
    const mine = myBackgrounds.length ? el('div', { class: 'swatch-grid my-bg-grid' }, ...myBackgrounds.map((m) => swatch('bg-mine', m.original_name || 'Eigenes Bild',
        bg.type === 'image' && Number(bg.mediaId) === m.id,
        () => setBg({ type: 'image', mediaId: m.id, fit: bg.type === 'image' ? (bg.fit ?? 'cover') : 'cover' }),
        (b) => { b.style.backgroundImage = `url("/media/${Number(m.id)}")`; }))) : null;
    let fitRow = null;
    if (bg.type === 'image') {
        fitRow = el('div', { class: 'segmented segmented-wrap' }, ...[['cover', 'Füllen'], ['contain', 'Ganz zeigen']].map(([v, l]) => {
            const b = el('button', { type: 'button', 'aria-pressed': String((bg.fit ?? 'cover') === v) }, l);
            b.addEventListener('click', () => setBg({ ...bg, fit: v }));
            return b;
        }));
    }

    const theme = s.content?.theme ?? stage.theme ?? 'light';
    const themes = el('div', { class: 'theme-grid' }, ...THEMES.map((t) => {
        const b = el('button', { type: 'button', class: `theme-option theme-prev-${t.value}`, 'aria-pressed': String(theme === t.value) },
            el('span', { class: 'theme-dot' }, 'Aa'), el('span', {}, t.label));
        b.addEventListener('click', () => {
            stage.setTheme(t.value);
            syncCurrentContent();
            markDirty();
            commit('Theme');
            renderBackgroundPanel();
        });
        return b;
    }));

    panelShell('Hintergrund und Design',
        el('h3', { class: 'panel-sub' }, 'Bewegt'), scenes,
        el('p', { class: 'hint' }, 'Bewegung über jedem Hintergrund:'), motionRow,
        el('h3', { class: 'panel-sub' }, 'Vorlagen'), presets,
        el('h3', { class: 'panel-sub' }, 'Verläufe'), gradients,
        el('h3', { class: 'panel-sub' }, 'Abstrakt – Farben frei wählbar'), abstracts, absColors,
        el('h3', { class: 'panel-sub' }, 'Farbe'), colors, el('label', { class: 'field field-inline' }, el('span', {}, 'Eigene Farbe'), custom),
        el('h3', { class: 'panel-sub' }, 'Bild'),
        mine ? el('p', { class: 'hint my-bg-hint' }, 'Meine Hintergründe') : null, mine, imgBtn, fitRow,
        el('h3', { class: 'panel-sub' }, 'Widget-Design'), themes,
        el('p', { class: 'hint' }, 'Das Design gilt für alle Widgets auf diesem Screen.'));
}

const PLAY_MODES = [
    { value: 'manual', label: 'Manuell', hint: 'Du blätterst selbst (Pfeiltasten, Wischen, Knöpfe).' },
    { value: 'auto', label: 'Automatisch', hint: 'Jeder Screen wird für seine Dauer gezeigt, dann folgt der nächste. Screens ohne Dauer warten auf Klick.' },
    { value: 'todo', label: 'Todo-Liste', hint: 'Die erste Todo-Liste im Ablauf gibt den Takt vor: Startet ein Schritt mit verknüpftem Screen, springt die Anzeige dorthin.' },
    { value: 'loop', label: 'Schleife', hint: 'Wie automatisch, am Ende geht es wieder von vorn (z. B. Pausen- oder Infoscreen).' },
];

const ON_ENTER = [
    { value: 'none', label: 'Nichts' },
    { value: 'start-timers', label: 'Timer starten' },
];

function totalDuration() {
    return state.screens.reduce((sum, x) => sum + (x.duration_sec ?? 0), 0);
}

function renderDeckPanel() {
    const d = state.deck;
    const s = current();
    const setDeck = (patch) => {
        Object.assign(d, patch);
        state.deckDirty = true;
        markDirty();
        renderDeckPanel();
    };
    const setScreen = (patch) => {
        Object.assign(s, patch);
        markDirty(s.id);
        buildScreenStrip();
        renderDeckPanel();
    };

    const mode = el('div', { class: 'mode-list', role: 'radiogroup', 'aria-label': 'Wiedergabe' }, ...PLAY_MODES.map((m) => {
        const b = el('button', { type: 'button', role: 'radio', class: 'mode-option', 'aria-pressed': String((d.play_mode ?? 'manual') === m.value) },
            el('strong', {}, m.label), el('span', {}, m.hint));
        b.addEventListener('click', () => setDeck({ play_mode: m.value }));
        return b;
    }));
    const overlay = el('input', { type: 'checkbox', id: 'deck-overlay' });
    overlay.checked = d.settings?.overlay !== false;
    overlay.addEventListener('change', () => setDeck({ settings: { ...(d.settings ?? {}), overlay: overlay.checked } }));

    // Hinweis, wenn „Todo-Liste“ gewählt ist, aber kein Schritt einen Screen zeigt
    let todoHint = null;
    if ((d.play_mode ?? 'manual') === 'todo') {
        const todos = state.screens.flatMap((x) => (x.content?.widgets ?? []).filter((w) => w.type === 'todo'));
        const linked = todos[0]?.config?.steps?.some((st) => st.screenId);
        if (todos.length === 0) todoHint = 'Es gibt noch keine Todo-Liste in diesem Ablauf. Füge eine über die Widget-Leiste hinzu.';
        else if (!linked) todoHint = 'Noch kein Schritt der Todo-Liste ist mit einem Screen verknüpft. Öffne die Einstellungen der Todo-Liste und wähle bei den Schritten „zeigt Screen …“.';
    }
    const total = totalDuration();
    const withoutTime = state.screens.filter((x) => !x.duration_sec).length;
    const totalText = total > 0 ? `${formatDuration(total)} Minuten` : 'keine Dauern festgelegt';

    // Dieser Screen
    const dur = el('input', { type: 'text', inputmode: 'numeric', id: 'scr-dur', placeholder: 'bis Klick', value: s.duration_sec ? formatDuration(s.duration_sec) : '' });
    const durErr = el('small', { class: 'field-error' });
    dur.addEventListener('change', () => {
        const v = dur.value.trim();
        const sec = v === '' ? null : parseDuration(v);
        if (v !== '' && (sec === null || sec <= 0)) { durErr.textContent = 'Bitte als Minuten:Sekunden eingeben, z. B. 2:30.'; return; }
        setScreen({ duration_sec: sec });
    });
    const trans = el('div', { class: 'segmented segmented-wrap' }, ...[['none', 'Keiner'], ['fade', 'Überblenden']].map(([v, l]) => {
        const b = el('button', { type: 'button', 'aria-pressed': String((s.transition ?? 'none') === v) }, l);
        b.addEventListener('click', () => setScreen({ transition: v }));
        return b;
    }));
    const enter = el('select', { id: 'scr-enter' }, ...ON_ENTER.map((o) => el('option', { value: o.value }, o.label)));
    enter.value = s.on_enter?.action ?? 'none';
    enter.addEventListener('change', () => setScreen({ on_enter: enter.value === 'none' ? null : { action: enter.value } }));

    const present = el('a', { class: 'btn btn-primary btn-block', href: `/present/${deckId}` }, icon('presentation'), 'Präsentieren');
    present.addEventListener('click', async (ev) => { ev.preventDefault(); await save(); location.href = present.href; });

    // Beschreibung: beim Tippen nur speichern, nicht neu zeichnen (Cursor bleibt)
    const desc = el('textarea', { id: 'deck-desc', rows: '3', maxlength: '1000', placeholder: 'Klasse, Ziel, Material, Hinweise …' });
    desc.value = d.description ?? '';
    desc.addEventListener('keydown', (ev) => ev.stopPropagation());
    desc.addEventListener('input', () => {
        d.description = desc.value;
        state.deckDirty = true;
        setStatus('dirty');
        clearTimeout(state.saveTimer);
        state.saveTimer = setTimeout(save, 1000);
    });

    panelShell('Ablauf',
        present,
        el('label', { class: 'field', for: 'deck-desc' }, el('span', {}, 'Beschreibung'), desc, el('small', { class: 'hint' }, 'Erscheint in der Bibliothek unter dem Titel und wird bei der Suche gefunden.')),
        el('h3', { class: 'panel-sub' }, 'Wiedergabe'), mode,
        todoHint ? el('p', { class: 'form-alert panel-info' }, icon('info'), todoHint) : null,
        el('label', { class: 'switch', for: 'deck-overlay' }, overlay, el('span', {}, 'Todo-Schritt als Overlay auf allen Screens zeigen')),
        el('p', { class: 'hint' }, `Gesamtdauer: ${totalText}${withoutTime && total > 0 ? ` (+ ${withoutTime} Screen(s) bis Klick)` : ''}`),
        el('h3', { class: 'panel-sub' }, `Dieser Screen (${state.index + 1})`),
        el('label', { class: 'field', for: 'scr-dur' }, el('span', {}, 'Dauer (Minuten:Sekunden)'), dur, durErr, el('small', { class: 'hint' }, 'Leer = bleibt, bis du weiterblätterst.')),
        el('div', { class: 'field' }, el('span', {}, 'Übergang'), trans),
        el('label', { class: 'field', for: 'scr-enter' }, el('span', {}, 'Beim Betreten'), enter));
}

function renderMorePanel() {
    const cell = (w) => {
        const inBar = state.toolbar.includes(w.type);
        const add = el('button', { type: 'button', class: 'more-item' }, icon(w.icon), el('span', {}, w.label));
        add.addEventListener('click', () => addWidget(w.type));
        const pin = el('button', { type: 'button', class: 'more-pin', 'aria-pressed': String(inBar), title: inBar ? 'Aus der Leiste entfernen' : 'In die Leiste aufnehmen', 'aria-label': `${w.label} ${inBar ? 'aus der Leiste entfernen' : 'in die Leiste aufnehmen'}` }, icon(inBar ? 'star' : 'star-off'));
        pin.addEventListener('click', async () => {
            state.toolbar = inBar ? state.toolbar.filter((t) => t !== w.type) : [...state.toolbar, w.type];
            buildDock();
            // Neu zeichnen, ohne dass die Liste nach oben springt
            const top = document.querySelector('.panel-body')?.scrollTop ?? 0;
            renderMorePanel();
            document.querySelector('.panel-body').scrollTop = top;
            api.put('/api/account/preferences', { toolbar: state.toolbar }).catch((e) => toast(e.message, 'error'));
        });
        return el('div', { class: 'more-cell' }, add, pin);
    };
    panelShell('Alle Widgets',
        el('p', { class: 'hint' }, 'Mit dem Stern legst du fest, welche Widgets unten in deiner Leiste stehen.'),
        ...widgetGroups().flatMap((g) => [
            el('h3', { class: 'panel-sub' }, g.label),
            el('div', { class: 'more-grid' }, ...g.widgets.map(cell)),
        ]));
}

// ---------------------------------------------------------------- Widget-Leiste (Dock)

function buildDock() {
    const dock = $('[data-role="dock"]');
    const items = state.toolbar.map(getWidget).filter((w) => w && (!w.available || w.available())).map((w) => {
        const b = el('button', { type: 'button', class: 'dock-item', title: `${w.label} hinzufügen` }, icon(w.icon), el('span', {}, w.label));
        b.addEventListener('click', () => addWidget(w.type));
        return b;
    });
    const more = el('button', { type: 'button', class: 'dock-item dock-more', dataset: { panelToggle: 'more' }, 'aria-pressed': String(state.panel === 'more') }, icon('layout-grid'), el('span', {}, 'Mehr'));
    more.addEventListener('click', () => (state.panel === 'more' ? closePanel() : openPanel('more')));
    // Blättern im Vollbild (die Kopfleiste ist dort ausgeblendet)
    const prev = el('button', { type: 'button', class: 'dock-item dock-fs-only', dataset: { dockNav: 'prev' }, title: 'Vorheriger Screen (←)' }, icon('chevron-left'), el('span', {}, 'Zurück'));
    const pos = el('span', { class: 'dock-pos dock-fs-only', dataset: { role: 'dock-pos' } });
    const next = el('button', { type: 'button', class: 'dock-item dock-fs-only', dataset: { dockNav: 'next' }, title: 'Nächster Screen (→)' }, icon('chevron-right'), el('span', {}, 'Weiter'));
    prev.addEventListener('click', () => showScreen(state.index - 1));
    next.addEventListener('click', () => showScreen(state.index + 1));
    const navGroup = [prev, pos, next, el('span', { class: 'dock-sep dock-fs-only' })];
    const exitFs = el('button', { type: 'button', class: 'dock-item dock-exit-fs', title: 'Vollbild beenden (F)' }, icon('minimize'), el('span', {}, 'Vollbild aus'));
    exitFs.addEventListener('click', toggleFullscreen);
    const toggle = el('button', { type: 'button', class: 'dock-toggle', 'aria-expanded': 'true' });
    toggle.addEventListener('click', () => setDockCollapsed(!document.body.classList.contains('dock-collapsed')));
    dock.replaceChildren(...navGroup, ...items, el('span', { class: 'dock-sep' }), more, exitFs, toggle);
    updateNav();
    setDockCollapsed(localStorage.getItem('cn.editor.dock') === 'collapsed');
}

/** Widget-Leiste ein-/ausklappen (für iPad und Touch-Displays: mehr Platz für die Bühne). */
function setDockCollapsed(collapsed) {
    document.body.classList.toggle('dock-collapsed', collapsed);
    localStorage.setItem('cn.editor.dock', collapsed ? 'collapsed' : 'open');
    const toggle = document.querySelector('.dock-toggle');
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.title = collapsed ? 'Werkzeuge einblenden' : 'Werkzeuge ausblenden';
        toggle.replaceChildren(icon(collapsed ? 'chevron-up' : 'chevron-down'), el('span', {}, collapsed ? 'Werkzeuge' : 'Ausblenden'));
    }
    requestAnimationFrame(fitStage);
}

// ---------------------------------------------------------------- Screen-Leiste

function buildScreenStrip() {
    const list = $('[data-role="screen-list"]');
    list.replaceChildren(...state.screens.map((s, i) => stripItem(s, i)));
    highlightStrip();
    if (!list.sortable) {
        list.sortable = Sortable.create(list, {
            animation: 150,
            delay: 150,
            delayOnTouchOnly: true,
            handle: '.strip-item',
            onEnd: async (ev) => {
                if (ev.oldIndex === ev.newIndex) return;
                const currentId = current().id;
                const [moved] = state.screens.splice(ev.oldIndex, 1);
                state.screens.splice(ev.newIndex, 0, moved);
                state.index = state.screens.findIndex((s) => s.id === currentId);
                buildScreenStrip();
                updateNav();
                try {
                    await api.patch(`/api/decks/${deckId}/order`, { screen_ids: state.screens.map((s) => s.id) });
                } catch (err) {
                    toast(err.message, 'error');
                }
            },
        });
    }
}

function stripItem(s, i) {
    const preview = el('div', { class: 'strip-thumb' });
    paintStripThumb(preview, s);
    const menuBtn = el('button', { type: 'button', class: 'strip-menu', 'aria-label': `Aktionen für Screen ${i + 1}`, title: 'Aktionen' }, icon('ellipsis'));
    menuBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        screenMenu(s, menuBtn);
    });
    const item = el('div', { class: 'strip-item', role: 'button', tabindex: '0', dataset: { id: String(s.id) }, 'aria-label': `Screen ${i + 1}${s.title ? `: ${s.title}` : ''}` },
        el('span', { class: 'strip-num' }, String(i + 1)), preview,
        el('span', { class: 'strip-title' }, s.title || ' '), menuBtn,
        s.duration_sec ? el('span', { class: 'strip-dur', title: 'Dauer beim automatischen Abspielen' }, icon('timer'), formatDuration(s.duration_sec)) : null);
    item.addEventListener('click', () => showScreen(state.screens.indexOf(s)));
    item.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') showScreen(state.screens.indexOf(s)); });
    return item;
}

function paintStripThumb(box, s) {
    box.replaceChildren();
    applyBackground(box, s.background);
    if (s.thumb) {
        const img = el('img', { src: s.thumb, alt: '', draggable: 'false' });
        img.addEventListener('error', () => img.remove());
        box.append(img);
    }
}

function updateStripThumb(s) {
    const box = document.querySelector(`.strip-item[data-id="${s.id}"] .strip-thumb`);
    if (box) paintStripThumb(box, s);
}

function highlightStrip() {
    document.querySelectorAll('.strip-item').forEach((n) => n.classList.toggle('is-current', Number(n.dataset.id) === current()?.id));
    document.querySelector('.strip-item.is-current')?.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------- Widgets zwischen Screens kopieren
// Zwischenablage im localStorage: funktioniert auch zwischen Abläufen und Browser-Tabs.

const CLIP_KEY = 'cn.clipboard';

function widgetSnapshot(wuid) {
    const w = stage.content().widgets.find((x) => x.uid === wuid);
    return w ? JSON.parse(JSON.stringify(w)) : null;
}

function clipboardWidget() {
    try {
        const c = JSON.parse(localStorage.getItem(CLIP_KEY) ?? 'null');
        return c?.widget?.type ? c.widget : null;
    } catch { return null; }
}

function updatePasteButton() {
    const w = clipboardWidget();
    document.querySelectorAll('[data-action="paste"]').forEach((b) => {
        b.hidden = !w;
        if (w) b.title = `${getWidget(w.type)?.label ?? 'Widget'} einfügen (Strg+V)`;
    });
}

function copyToClipboard(wuid) {
    const w = widgetSnapshot(wuid);
    if (!w) return;
    localStorage.setItem(CLIP_KEY, JSON.stringify({ v: 1, at: Date.now(), widget: w }));
    updatePasteButton();
    toast('Widget kopiert. Auf einem anderen Screen (auch in einem anderen Ablauf) mit Strg+V oder dem Einfügen-Knopf oben einfügen.');
}

/** Kopie für einen Ziel-Screen: neue uid, ganz vorn, entsperrt; liegt dort schon eines an derselben Stelle, leicht versetzt. */
function prepareCopy(w, targetWidgets) {
    const c = JSON.parse(JSON.stringify(w));
    c.uid = uid();
    c.locked = false;
    c.z = Math.max(0, ...targetWidgets.map((x) => x.z ?? 1)) + 1;
    while (targetWidgets.some((x) => Math.abs(x.x - c.x) < 1 && Math.abs(x.y - c.y) < 1)) {
        if (c.x + c.w + 3 > 100 || c.y + c.h + 3 > 100) break;
        c.x += 3;
        c.y += 3;
    }
    return c;
}

function pasteWidget() {
    const w = clipboardWidget();
    if (!w) return;
    if (!getWidget(w.type)) { toast('Dieses Widget gibt es hier nicht.', 'error'); return; }
    const c = prepareCopy(w, stage.content().widgets);
    stage.addWidget(c);
    layer.select(c.uid);
    markDirty();
    commit('Einfügen');
}

/** Direkt in andere Screens dieses Ablaufs kopieren (ohne dorthin zu wechseln). */
function copyToScreens(wuid, targets) {
    syncCurrentContent();
    const w = widgetSnapshot(wuid);
    if (!w || targets.length === 0) return;
    for (const s of targets) {
        s.content = s.content ?? {};
        const list = s.content.widgets ?? [];
        s.content.widgets = [...list, prepareCopy(w, list)];
        // Verlauf des Ziel-Screens fortschreiben, damit Rückgängig dort die Kopie entfernt
        const h = state.history.get(s.id);
        if (h) {
            h.stack = h.stack.slice(0, h.pos + 1);
            h.stack.push(JSON.stringify({ content: s.content, background: s.background }));
            h.pos = h.stack.length - 1;
        }
        markDirty(s.id);
    }
    const one = targets.length === 1 ? targets[0] : null;
    toast(one ? `Kopiert nach Screen ${state.screens.indexOf(one) + 1}.` : `Kopiert auf ${targets.length} Screens.`, 'ok',
        one ? { label: 'Anzeigen', fn: () => showScreen(state.screens.indexOf(one)) } : null);
}

function copyMenu(wuid, anchor) {
    document.querySelector('.popup-menu')?.remove();
    const item = (label, ic, fn) => {
        const b = el('button', { type: 'button' }, icon(ic), el('span', { class: 'copy-label' }, label));
        b.addEventListener('click', () => { menu.remove(); fn(); });
        return b;
    };
    const others = state.screens.filter((s) => s !== current());
    const menu = el('div', { class: 'menu-list popup-menu copy-menu', role: 'menu', 'aria-label': 'Widget kopieren nach' },
        el('div', { class: 'menu-head' }, 'Kopieren nach …'),
        ...others.map((s) => {
            const i = state.screens.indexOf(s);
            return item(`${i + 1} · ${s.title || `Screen ${i + 1}`}`, 'monitor', () => copyToScreens(wuid, [s]));
        }),
        others.length > 1 ? item('Alle anderen Screens', 'layers', () => copyToScreens(wuid, others)) : null,
        el('div', { class: 'menu-sep' }),
        item('Zwischenablage – für einen anderen Ablauf (Strg+C)', 'clipboard-paste', () => copyToClipboard(wuid)));
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 260))}px`;
    menu.style.top = `${Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8)}px`;
    const close = (ev) => {
        if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('pointerdown', close, true); }
    };
    setTimeout(() => document.addEventListener('pointerdown', close, true));
}

function screenMenu(s, anchor) {
    document.querySelector('.popup-menu')?.remove();
    const item = (label, ic, fn, danger = false) => {
        const b = el('button', { type: 'button', class: danger ? 'is-danger' : '' }, icon(ic), label);
        b.addEventListener('click', () => { menu.remove(); fn(); });
        return b;
    };
    const menu = el('div', { class: 'menu-list popup-menu', role: 'menu' },
        item('Umbenennen', 'pencil', () => renameScreen(s)),
        item('Dauer und Übergang', 'timer', () => { showScreen(state.screens.indexOf(s)); openPanel('deck'); }),
        item('Duplizieren', 'copy', () => addScreen({ copy_of: s.id })),
        item('Neuer Screen danach', 'plus', () => addScreen({ after_id: s.id })),
        item('Löschen', 'trash-2', () => deleteScreen(s), true));
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.min(r.left, window.innerWidth - 240)}px`;
    menu.style.top = `${r.bottom + 4}px`;
    const close = (ev) => {
        if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('pointerdown', close, true); }
    };
    setTimeout(() => document.addEventListener('pointerdown', close, true));
}

async function renameScreen(s) {
    const title = await promptDialog('Screen umbenennen', { value: s.title, label: 'Titel', placeholder: 'z. B. Einstieg' });
    if (title === null) return;
    s.title = title;
    markDirty(s.id);
    buildScreenStrip();
}

async function addScreen(body = {}, layout = null) {
    try {
        await save();
        const screen = await api.post(`/api/decks/${deckId}/screens`, body.copy_of || body.after_id ? body : { after_id: current().id });
        if (layout) {
            Object.assign(screen, layoutContent(layout, uid));
            state.dirty.add(screen.id);
        }
        const pos = screen.position;
        state.screens.splice(pos, 0, screen);
        state.screens.forEach((x, i) => { x.position = i; });
        buildScreenStrip();
        showScreen(pos);
        if (layout) await save();
        else if (!screen.thumb) scheduleThumb(screen.id);
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function deleteScreen(s) {
    if (state.screens.length <= 1) {
        toast('Ein Ablauf braucht mindestens einen Screen.', 'error');
        return;
    }
    try {
        await save();
        await api.del(`/api/screens/${s.id}`);
        const idx = state.screens.indexOf(s);
        state.screens.splice(idx, 1);
        state.dirty.delete(s.id);
        buildScreenStrip();
        state.index = -1;
        showScreen(Math.min(idx, state.screens.length - 1));
        toast('Screen gelöscht.', 'ok', {
            label: 'Rückgängig',
            fn: async () => {
                const res = await api.post(`/api/screens/${s.id}/restore`);
                const deck = await api.get(`/api/decks/${deckId}`);
                state.screens = deck.screens;
                buildScreenStrip();
                state.index = -1;
                showScreen(state.screens.findIndex((x) => x.id === res.screen.id));
            },
        });
    } catch (err) {
        toast(err.message, 'error');
    }
}

// ---------------------------------------------------------------- Kopfleiste

function bindTopbar() {
    const title = $('[data-role="deck-title"]');
    title.addEventListener('input', () => {
        state.deck.title = title.value.trim() || 'Ohne Titel';
        document.title = `${state.deck.title} · ChalkNorris`;
        state.deckDirty = true;
        setStatus('dirty');
        clearTimeout(state.saveTimer);
        state.saveTimer = setTimeout(save, 1000);
    });
    title.addEventListener('keydown', (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') title.blur();
    });
    const on = (action, fn) => document.querySelectorAll(`[data-action="${action}"]`).forEach((b) => b.addEventListener('click', fn));
    on('undo', () => restore(-1));
    on('paste', pasteWidget);
    updatePasteButton();
    window.addEventListener('storage', (ev) => { if (ev.key === CLIP_KEY) updatePasteButton(); });
    on('redo', () => restore(1));
    on('prev-screen', () => showScreen(state.index - 1));
    on('next-screen', () => showScreen(state.index + 1));
    on('add-screen', (ev) => {
        const close = openPopover(ev.currentTarget, layoutPicker((layout) => { close(); addScreen({}, layout); }), { label: 'Neuer Screen', className: 'layout-popover' });
    });
    on('background', () => (state.panel === 'background' ? closePanel() : openPanel('background')));
    on('fullscreen', toggleFullscreen);
    on('deck-settings', () => (state.panel === 'deck' ? closePanel() : openPanel('deck')));
    on('present', async (ev) => { ev.preventDefault(); await save(); location.href = `/present/${deckId}`; });
    on('shortcuts', showShortcuts);
    on('back', async (ev) => {
        ev.preventDefault();
        await save();
        location.href = ev.currentTarget.href;
    });
    const onFsChange = () => setFullscreenClass(!!fullscreenElement());
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
}

const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

function setFullscreenClass(on) {
    document.body.classList.toggle('is-fullscreen', on);
    requestAnimationFrame(fitStage);
}

function toggleFullscreen() {
    const root = document.documentElement;
    if (fullscreenElement()) {
        (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
    } else if (document.body.classList.contains('is-fullscreen')) {
        setFullscreenClass(false); // Fokusmodus ohne Fullscreen-API beenden
    } else {
        const req = root.requestFullscreen ?? root.webkitRequestFullscreen;
        if (!req) { setFullscreenClass(true); return; }
        Promise.resolve(req.call(root)).catch(() => setFullscreenClass(true));
    }
}

const SHORTCUTS = [
    ['Entf / ⌫', 'Ausgewähltes Widget löschen'],
    ['Strg + D', 'Widget duplizieren'],
    ['Strg + C / Strg + V', 'Widget kopieren / auf einem anderen Screen einfügen'],
    ['E oder Enter', 'Einstellungen des Widgets'],
    ['Pfeiltasten', 'Widget verschieben (mit Umschalt: größere Schritte)'],
    ['Strg + Z', 'Rückgängig'],
    ['Strg + Umschalt + Z', 'Wiederholen'],
    ['Strg + S', 'Sofort speichern'],
    ['Bild ↑ / Bild ↓', 'Vorheriger / nächster Screen'],
    ['F', 'Vollbild'],
    ['H', 'Hintergrund und Design'],
    ['K', 'Diese Übersicht'],
    ['Esc', 'Auswahl aufheben / Panel schließen'],
    ['Doppelklick auf Text', 'Text bearbeiten'],
];

function showShortcuts() {
    const dlg = el('dialog', { class: 'dialog' },
        el('form', { method: 'dialog', class: 'form' },
            el('h2', {}, 'Tastenkürzel'),
            el('table', { class: 'table shortcuts' }, el('tbody', {}, ...SHORTCUTS.map(([k, d]) => el('tr', {}, el('td', {}, el('kbd', {}, k)), el('td', {}, d))))),
            el('div', { class: 'dialog-actions' }, el('button', { value: 'ok', class: 'btn btn-primary' }, 'Schließen'))));
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
}

function bindKeys() {
    document.addEventListener('keydown', (ev) => {
        const t = ev.target;
        if (t.closest?.('input, textarea, select, [contenteditable="true"], dialog')) return;
        const mod = ev.ctrlKey || ev.metaKey;
        const key = ev.key.toLowerCase();
        if (mod && key === 'z') { ev.preventDefault(); restore(ev.shiftKey ? 1 : -1); return; }
        if (mod && key === 'y') { ev.preventDefault(); restore(1); return; }
        if (mod && key === 's') { ev.preventDefault(); save(); return; }
        if (mod && key === 'd') { ev.preventDefault(); if (layer.selected) widgetAction('duplicate', layer.selected); return; }
        if (mod && key === 'c' && layer.selected && !window.getSelection()?.toString()) { ev.preventDefault(); copyToClipboard(layer.selected); return; }
        if (mod && key === 'v' && clipboardWidget()) { ev.preventDefault(); pasteWidget(); return; }
        if (mod || ev.altKey) return;
        switch (ev.key) {
            case 'Delete':
            case 'Backspace':
                if (layer.selected) { ev.preventDefault(); widgetAction('delete', layer.selected); }
                break;
            case 'Escape':
                if (state.panel) closePanel();
                else layer.select(null);
                break;
            case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
                const step = ev.shiftKey ? 2 : 0.5;
                const dx = ev.key === 'ArrowLeft' ? -step : ev.key === 'ArrowRight' ? step : 0;
                const dy = ev.key === 'ArrowUp' ? -step : ev.key === 'ArrowDown' ? step : 0;
                if (layer.nudge(dx, dy)) { ev.preventDefault(); markDirty(); commitSoon(); }
                // Kein Widget ausgewählt: Pfeile blättern (auch Präsentations-Klicker senden Pfeile)
                else if (dx !== 0) { ev.preventDefault(); showScreen(state.index + Math.sign(dx)); }
                break;
            }
            case 'PageUp': ev.preventDefault(); showScreen(state.index - 1); break;
            case 'PageDown': ev.preventDefault(); showScreen(state.index + 1); break;
            case 'Enter':
            case 'e': case 'E':
                if (layer.selected) { ev.preventDefault(); openPanel('settings'); }
                break;
            case 'f': case 'F': toggleFullscreen(); break;
            case 'h': case 'H': state.panel === 'background' ? closePanel() : openPanel('background'); break;
            case 'k': case 'K': showShortcuts(); break;
            default: break;
        }
    });
}

init();
