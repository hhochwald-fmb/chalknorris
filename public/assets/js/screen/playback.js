// Zentrale Ablaufsteuerung beim Präsentieren. Einzige Stelle, die Screens wechselt.
//
// Wiedergabemodi des Ablaufs (deck.play_mode):
//   manual – Blättern per Hand
//   auto   – jeder Screen läuft für seine Dauer, Screens ohne Dauer warten auf Klick
//   loop   – wie auto, am Ende wieder von vorn
//   todo   – die erste Todo-Liste des Ablaufs ist Taktgeber: startet ein Schritt mit verknüpftem
//            Screen, springt die Anzeige dorthin
// Die Todo-Liste wird in jedem Modus von hier geführt (eine Engine für alle Screens), damit sie beim
// Blättern weiterläuft und im Overlay angezeigt werden kann.
//
// Zustand: localStorage (sofort) + Server (alle 5 s und bei jedem Wechsel), damit ein Neuladen
// oder Browser-Neustart an derselben Stelle fortsetzt. Zeit nur über Zeitstempel.

import { provideTodo } from './todo-link.js';
import { TodoEngine } from './todo-engine.js';
import { normalizeSteps, stepSound } from '../widgets/todo.js';
import { playSound } from '../core/sound.js';

const SYNC_MS = 5000;
const STALE_MS = 8 * 3600 * 1000; // älterer Stand → neu beginnen (z. B. nächste Unterrichtsstunde)

/** Erste Todo-Liste des Ablaufs (bevorzugt eine mit Zeitplan). */
export function findMasterTodo(screens) {
    let first = null;
    for (const s of screens) {
        for (const w of s.content?.widgets ?? []) {
            if (w.type !== 'todo') continue;
            const hit = { uid: w.uid, screenId: s.id, config: w.config ?? {}, widget: w, theme: s.content?.theme ?? 'light' };
            if (['auto', 'manual', 'clock'].includes(w.config?.mode ?? 'auto')) return hit;
            first ??= hit;
        }
    }
    return first;
}

export class PlaybackController {
    /**
     * @param {object} deck  Ablauf inkl. screens
     * @param {object} opts  saved (gespeicherter Zustand), onShow(index, {transition, entered}), onChange(), persist(state)
     */
    constructor(deck, { saved = null, onShow = () => {}, onChange = () => {}, persist = () => {}, now = () => Date.now() } = {}) {
        this.deck = deck;
        this.screens = deck.screens;
        this.mode = deck.play_mode ?? 'manual';
        this.onShow = onShow;
        this.onChange = onChange;
        this.persist = persist;
        this.now = now;
        this.master = findMasterTodo(this.screens);

        const fresh = !saved || (now() - (saved.savedAt ?? 0)) > STALE_MS || (saved.masterUid ?? null) !== (this.master?.uid ?? null);
        const t = now();
        this.s = fresh
            ? { screenIndex: 0, screenStart: t, screenPausedAt: t, running: false }
            : { screenIndex: Math.min(saved.screenIndex ?? 0, this.screens.length - 1), screenStart: saved.screenStart, screenPausedAt: saved.screenPausedAt ?? null, running: !!saved.running };
        this.restored = !fresh;

        this.engine = null;
        if (this.master) {
            const cfg = this.master.config;
            this.engine = new TodoEngine(normalizeSteps(cfg.steps), {
                mode: cfg.mode ?? 'auto',
                lessonMinutes: cfg.lessonMinutes ?? deck.lesson_minutes ?? 45,
                state: fresh ? null : saved.todo,
                now,
            });
            this.engine.on((name, d) => this.onTodo(name, d));
            // Gekoppelte Widgets (Arbeitssymbole, Phasen-Timer) folgen auf jedem Screen dieser Liste
            provideTodo(this.engine, { priority: 10 });
        }
        this.lastSync = 0;
        this.syncTimer = 0;
    }

    // ------------------------------------------------------------ Abfragen

    get index() { return this.s.screenIndex; }
    get screen() { return this.screens[this.s.screenIndex]; }
    get autoAdvance() { return this.mode === 'auto' || this.mode === 'loop'; }

    /** Läuft gerade etwas (für Wake Lock und Anzeige)? */
    get active() {
        return (this.autoAdvance && this.s.running) || (this.engine?.running && !this.engine.paused) || this.engine?.mode === 'clock';
    }

    /** Hat der Start-Knopf eine Wirkung? */
    get playable() {
        return this.autoAdvance || !!(this.engine && this.engine.timed);
    }

    get playing() {
        if (this.autoAdvance) return this.s.running;
        return !!(this.engine?.running && !this.engine.paused && !this.engine.ended);
    }

    /** Restzeit des aktuellen Screens in ms (null = ohne Dauer bzw. kein automatischer Wechsel). */
    screenRemainingMs() {
        const d = this.screen?.duration_sec;
        if (!this.autoAdvance || !d) return null;
        return d * 1000 - ((this.s.screenPausedAt ?? this.now()) - this.s.screenStart);
    }

    /** Gesamtfortschritt 0..1 (Todo-Liste, sonst Position im Ablauf). */
    progress() {
        if (this.engine && this.engine.timed && this.engine.index >= 0) return this.engine.plan().progress;
        if (this.screens.length <= 1) return 1;
        return this.s.screenIndex / (this.screens.length - 1);
    }

    /** Engine für ein Todo-Widget – nur die Taktgeber-Liste bekommt die gemeinsame Engine. */
    todoEngine(uid) {
        return this.master && uid === this.master.uid ? this.engine : null;
    }

    // ------------------------------------------------------------ Steuerung

    begin() {
        this.onShow(this.s.screenIndex, { transition: 'none', entered: !this.restored });
        this.save(true);
    }

    show(index, { entered = true, startAt = this.now() } = {}) {
        if (index < 0 || index >= this.screens.length) return;
        const changed = index !== this.s.screenIndex;
        this.s.screenIndex = index;
        this.s.screenStart = startAt;
        if (!this.s.running) this.s.screenPausedAt = this.now();
        else this.s.screenPausedAt = null;
        if (changed || entered) this.onShow(index, { transition: this.screen.transition ?? 'none', entered });
        this.save(true);
        this.onChange();
    }

    showScreenId(id) {
        const i = this.screens.findIndex((s) => s.id === id);
        if (i >= 0 && i !== this.s.screenIndex) this.show(i);
    }

    next() {
        if (this.s.screenIndex < this.screens.length - 1) this.show(this.s.screenIndex + 1);
        else if (this.mode === 'loop') this.show(0);
    }

    prev() {
        if (this.s.screenIndex > 0) this.show(this.s.screenIndex - 1);
    }

    play() {
        if (this.autoAdvance && !this.s.running) {
            this.s.running = true;
            if (this.s.screenPausedAt !== null) this.s.screenStart += this.now() - this.s.screenPausedAt;
            this.s.screenPausedAt = null;
        }
        if (this.engine?.timed && (this.mode === 'todo' || !this.autoAdvance)) this.engine.start();
        this.save(true);
        this.onChange();
    }

    pause() {
        if (this.autoAdvance && this.s.running) {
            this.s.running = false;
            this.s.screenPausedAt = this.now();
        }
        if (this.engine?.timed && (this.mode === 'todo' || !this.autoAdvance)) this.engine.pause();
        this.save(true);
        this.onChange();
    }

    toggle() {
        if (this.playing) this.pause();
        else this.play();
    }

    /** Alles auf Anfang. */
    restart() {
        const t = this.now();
        this.s = { screenIndex: 0, screenStart: t, screenPausedAt: t, running: false };
        this.engine?.reset();
        this.onShow(0, { transition: 'none', entered: true });
        this.save(true);
        this.onChange();
    }

    onTodo(name, d) {
        if (name === 'change') {
            this.save();
            this.onChange();
            return;
        }
        if (name === 'step:start' && d.step?.screenId) this.showScreenId(d.step.screenId);
        if (d.catchUp) return;
        if (name === 'step:end') { const s = stepSound(d.step, this.master.config); if (s) playSound(s); }
        if (name === 'step:warn') playSound('chime');
        if (name === 'list:end') playSound('bell');
    }

    /** Regelmäßig aufrufen (alle 250 ms). */
    tick() {
        this.engine?.tick();
        if (this.autoAdvance && this.s.running) {
            // Nach einem Neuladen verpasste Screens nachholen, Startzeiten lückenlos fortschreiben
            let guard = this.screens.length * 2;
            while (guard-- > 0) {
                const d = this.screen?.duration_sec;
                if (!d) break;
                const end = this.s.screenStart + d * 1000;
                if (end > this.now()) break;
                const last = this.s.screenIndex >= this.screens.length - 1;
                if (last && this.mode !== 'loop') {
                    this.s.running = false;
                    this.s.screenPausedAt = end;
                    this.save(true);
                    break;
                }
                this.show(last ? 0 : this.s.screenIndex + 1, { startAt: end });
            }
        }
        if (this.now() - this.lastSync > SYNC_MS && this.active) this.save(true);
        this.onChange();
    }

    // ------------------------------------------------------------ Speichern

    snapshot() {
        return {
            v: 1,
            savedAt: this.now(),
            screenIndex: this.s.screenIndex,
            screenId: this.screen?.id ?? null,
            screenStart: this.s.screenStart,
            screenPausedAt: this.s.screenPausedAt,
            running: this.s.running,
            masterUid: this.master?.uid ?? null,
            todo: this.engine ? this.engine.serialize() : null,
            info: this.info(),
        };
    }

    /** Kurzfassung für die Fernbedienung (Restzeit bezogen auf savedAt). */
    info() {
        const e = this.engine;
        const step = e && e.index >= 0 && e.current ? {
            index: e.index,
            count: e.steps.length,
            title: e.current.title ?? '',
            remaining: e.remainingMs(),
            ticking: e.mode === 'clock' || (e.running && !e.paused),
        } : null;
        return { playing: this.playing, playable: this.playable, blank: !!this.blank, step, hasTodo: !!e };
    }

    /** Lokal sofort, am Server gebündelt (höchstens alle 5 s bzw. sofort bei force). */
    save(force = false) {
        const snap = this.snapshot();
        this.persist(snap, { local: true });
        clearTimeout(this.syncTimer);
        const due = force || this.now() - this.lastSync > SYNC_MS;
        if (due) {
            this.lastSync = this.now();
            this.persist(snap, { server: true });
        } else {
            this.syncTimer = setTimeout(() => this.save(true), SYNC_MS);
        }
    }
}
