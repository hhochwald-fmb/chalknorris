// Kopplung an die Todo-Liste: Arbeitssymbole und Phasen-Timer zeigen den aktuellen Schritt der Liste.
// Quellen melden ihre TodoEngine an: beim Präsentieren die zentrale Liste des Ablaufs (PlaybackController,
// Priorität 10 – gilt auf jedem Screen), im Editor die Todo-Liste des offenen Screens (Priorität 0).
// Gekoppelte Widgets lesen den Zustand regelmäßig (watchTodo) – einfach und robust bei Screenwechseln.

const sources = [];

/** Engine als Quelle anmelden; liefert eine Funktion zum Abmelden. */
export function provideTodo(engine, { priority = 0 } = {}) {
    const entry = { engine, priority };
    sources.push(entry);
    return () => {
        const i = sources.indexOf(entry);
        if (i >= 0) sources.splice(i, 1);
    };
}

/** Aktuelle Quelle: höchste Priorität, bei Gleichstand die zuletzt angemeldete. */
export function currentTodo() {
    let best = null;
    for (const s of sources) if (!best || s.priority >= best.priority) best = s;
    return best?.engine ?? null;
}

/**
 * Zustand als einfaches Objekt:
 *   { linked, started, running, paused, ended, finished, index, step, next, remainingMs, durationMs, count, timed }
 * Ohne laufende Quelle (z. B. im Editor auf einem anderen Screen) dient der erste Schritt der ersten
 * Todo-Liste des Ablaufs als Vorschau (fallbackSteps).
 */
export function todoSnapshot(fallbackSteps = null) {
    const e = currentTodo();
    if (!e) {
        const steps = fallbackSteps ?? [];
        const step = steps[0] ?? null;
        return {
            linked: false, started: false, running: false, paused: false, ended: false, finished: false, timed: true,
            index: -1, step, next: steps[1] ?? null, count: steps.length,
            remainingMs: step?.duration ? step.duration * 1000 : null, durationMs: step?.duration ? step.duration * 1000 : null,
        };
    }
    const started = e.index >= 0;
    const i = started ? e.index : 0;
    const step = e.steps[i] ?? null;
    const durationMs = step ? e.durationMs(i) : null;
    return {
        linked: true,
        started,
        running: e.running && !e.paused,
        paused: e.paused || (!started && e.timed),
        ended: !!e.ended,
        finished: !!e.finished,
        timed: e.timed,
        index: i,
        step,
        next: e.steps[i + 1] ?? null,
        count: e.steps.length,
        durationMs,
        remainingMs: started ? e.remainingMs() : durationMs,
    };
}

/** Steuerung der gekoppelten Liste (Start/Pause, nächster Schritt, Zeit). */
export function todoControl(action, arg) {
    const e = currentTodo();
    if (!e || !e.timed) return false;
    if (action === 'toggle') e.index < 0 || e.finished ? e.start() : e.toggle();
    else if (action === 'next') e.next();
    else if (action === 'prev') e.prev();
    else if (action === 'add') e.addTime(arg);
    else return false;
    return true;
}

/** Erste Todo-Liste eines Ablaufs (für die Vorschau im Editor). */
export function firstTodoSteps(screens) {
    for (const s of screens ?? []) {
        for (const w of s.content?.widgets ?? []) {
            if (w.type === 'todo' && Array.isArray(w.config?.steps)) return w.config.steps;
        }
    }
    return null;
}

/** Ruft fn(snapshot) alle 250 ms und sofort auf; liefert eine Stopp-Funktion. */
export function watchTodo(fn, fallback = () => null) {
    let last = '';
    const run = () => {
        const snap = todoSnapshot(fallback());
        // Nur neu zeichnen, wenn sich etwas Sichtbares geändert hat (Sekundengenauigkeit reicht)
        const key = JSON.stringify([snap.linked, snap.index, snap.running, snap.paused, snap.ended, snap.finished,
            snap.step?.title, snap.step?.social, snap.step?.isBreak, snap.remainingMs === null ? null : Math.ceil(snap.remainingMs / 1000)]);
        if (key !== last) { last = key; fn(snap); }
    };
    run();
    const t = setInterval(run, 250);
    return () => clearInterval(t);
}
