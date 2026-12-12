// Zeitlogik der Todo-Liste (ohne Darstellung).
// Zeitmessung nur über Zeitstempel (Date.now(), überlebt ein Neuladen): Startzeit des Schritts + Dauer.
// Es wird nie hochgezählt; tick() prüft nur, ob ein Schritt abgelaufen ist.
//
// Modi: list (nur Anzeige), checklist (abhaken), manual (Lehrkraft startet jeden Schritt),
//       auto (läuft selbständig durch), clock (feste Startzeiten nach Systemuhr).
// Ereignisse an Listener: step:start, step:warn, step:end, list:end, change

export const TODO_MODES = [
    { value: 'list', label: 'Liste' },
    { value: 'checklist', label: 'Checkliste' },
    { value: 'manual', label: 'Zeitplan manuell' },
    { value: 'auto', label: 'Zeitplan automatisch' },
    { value: 'clock', label: 'Nach Uhrzeit' },
];

const WARN_MS = 60000;

/** "08:10" → Zeitstempel heute */
function timeToday(hhmm, now) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
    if (!m) return null;
    const d = new Date(now);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    return d.getTime();
}

export function emptyTodoState() {
    return { index: -1, stepStart: 0, pausedAt: null, extra: {}, done: [], listStart: null, ended: false, finished: false, warned: false };
}

export class TodoEngine {
    /**
     * @param {Array} steps  [{id, title, desc, duration (s|null), social, screenId, isBreak, sound, warn, startTime}]
     * @param {object} opts  mode, lessonMinutes, state (gespeicherter Zustand), now (für Tests)
     */
    constructor(steps, { mode = 'auto', lessonMinutes = 45, state = null, now = () => Date.now() } = {}) {
        this.steps = steps;
        this.mode = mode;
        this.lessonMinutes = lessonMinutes;
        this.now = now;
        this.listeners = new Set();
        this.s = { ...emptyTodoState(), ...(state ?? {}) };
        // Gespeicherter Zustand passt nicht mehr zu den Schritten (z. B. Schritt gelöscht)
        if (this.s.index >= steps.length) this.s = emptyTodoState();
    }

    on(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    emit(name, detail = {}) {
        for (const fn of this.listeners) fn(name, detail);
    }

    changed() {
        this.emit('change');
    }

    // ------------------------------------------------------------ Abfragen

    get timed() { return this.mode === 'manual' || this.mode === 'auto'; }
    get index() { return this.mode === 'clock' ? this.clockIndex() : this.s.index; }
    get current() { return this.steps[this.index] ?? null; }
    get running() { return this.timed && this.s.index >= 0 && !this.s.finished; }
    get paused() { return this.running && this.s.pausedAt !== null; }
    get finished() { return this.s.finished; }
    get ended() { return this.s.ended; }

    isDone(i) {
        if (this.mode === 'clock') return i < this.clockIndex();
        return this.s.done.includes(this.steps[i]?.id);
    }

    /** Dauer eines Schritts in ms inkl. „+1 min“, null = ohne Zeit. */
    durationMs(i) {
        const step = this.steps[i];
        if (!step || !step.duration) return null;
        return step.duration * 1000 + (this.s.extra[step.id] ?? 0);
    }

    elapsedMs() {
        if (this.s.index < 0) return 0;
        return (this.s.pausedAt ?? this.now()) - this.s.stepStart;
    }

    /** Restzeit des aktuellen Schritts in ms (negativ = überzogen), null = ohne Zeit. */
    remainingMs() {
        if (this.mode === 'clock') {
            const i = this.clockIndex();
            if (i < 0) return null;
            const end = this.clockEnd(i);
            return end === null ? null : end - this.now();
        }
        const d = this.durationMs(this.s.index);
        return d === null ? null : d - this.elapsedMs();
    }

    clockIndex() {
        const now = this.now();
        let idx = -1;
        this.steps.forEach((st, i) => {
            const t = timeToday(st.startTime, now);
            if (t !== null && t <= now) idx = i;
        });
        if (idx >= 0) {
            const end = this.clockEnd(idx);
            if (end !== null && end <= now && idx === this.steps.length - 1) return this.steps.length; // alles vorbei
        }
        return idx;
    }

    clockEnd(i) {
        const now = this.now();
        const nextStart = timeToday(this.steps[i + 1]?.startTime, now);
        if (nextStart !== null) return nextStart;
        const start = timeToday(this.steps[i]?.startTime, now);
        return start !== null && this.steps[i].duration ? start + this.steps[i].duration * 1000 : null;
    }

    /** Planung: Restzeit gesamt, voraussichtliches Ende, Fortschritt, Überziehung der Stunde. */
    plan() {
        const now = this.now();
        if (this.mode === 'clock') {
            const lastEnd = this.steps.length ? this.clockEnd(this.steps.length - 1) : null;
            const firstStart = timeToday(this.steps[0]?.startTime, now);
            const total = lastEnd && firstStart ? lastEnd - firstStart : 0;
            const progress = total > 0 ? Math.min(1, Math.max(0, (now - firstStart) / total)) : 0;
            return { endAt: lastEnd, remainingTotal: lastEnd ? Math.max(0, lastEnd - now) : null, progress, overBy: 0, lessonEnd: null };
        }
        let rest = 0;
        let total = 0;
        let doneMs = 0;
        this.steps.forEach((st, i) => {
            const d = this.durationMs(i) ?? 0;
            total += d;
            if (i < this.s.index || (this.s.finished && i <= this.s.index)) doneMs += d;
            else if (i > this.s.index) rest += d;
        });
        let currentRest = 0;
        if (this.s.index >= 0 && !this.s.finished) {
            const r = this.remainingMs();
            currentRest = r === null ? 0 : Math.max(0, r);
            const d = this.durationMs(this.s.index);
            if (d !== null) doneMs += Math.min(d, this.elapsedMs());
        }
        if (this.s.index < 0) rest = total;
        const remainingTotal = this.s.finished ? 0 : rest + currentRest;
        const endAt = now + remainingTotal;
        const start = this.s.listStart ?? now;
        const lessonEnd = start + this.lessonMinutes * 60000;
        return {
            endAt,
            remainingTotal,
            progress: total > 0 ? Math.min(1, doneMs / total) : 0,
            overBy: Math.max(0, endAt - lessonEnd),
            lessonEnd,
        };
    }

    // ------------------------------------------------------------ Steuerung

    /** Start bzw. Fortsetzen. */
    start() {
        if (!this.timed || this.steps.length === 0) return;
        if (this.s.finished) this.reset();
        if (this.s.index < 0) {
            this.s.listStart = this.now();
            this.begin(0);
        } else if (this.s.pausedAt !== null) {
            this.s.stepStart += this.now() - this.s.pausedAt;
            this.s.pausedAt = null;
        } else if (this.s.ended) {
            this.next();
            return;
        }
        this.changed();
    }

    pause() {
        if (!this.running || this.s.pausedAt !== null) return;
        this.s.pausedAt = this.now();
        this.changed();
    }

    toggle() {
        if (this.running && !this.paused && !this.s.ended) this.pause();
        else this.start();
    }

    begin(i, startAt = this.now(), catchUp = false) {
        this.s.index = i;
        this.s.stepStart = startAt;
        this.s.pausedAt = null;
        this.s.ended = false;
        this.s.warned = false;
        this.emit('step:start', { index: i, step: this.steps[i], catchUp });
    }

    complete(i, catchUp = false) {
        const id = this.steps[i]?.id;
        if (id && !this.s.done.includes(id)) this.s.done.push(id);
        this.emit('step:end', { index: i, step: this.steps[i], catchUp });
    }

    /** Nächster Schritt (überspringen bzw. nach Ablauf weiter). */
    next(startAt = this.now(), catchUp = false) {
        if (!this.timed || this.s.index < 0 || this.s.finished) {
            if (this.timed && this.s.index < 0) this.start();
            return;
        }
        if (!this.isDone(this.s.index)) this.complete(this.s.index, catchUp);
        if (this.s.index + 1 < this.steps.length) {
            this.begin(this.s.index + 1, startAt, catchUp);
        } else {
            this.s.finished = true;
            this.s.ended = false;
            this.s.pausedAt = null;
            this.emit('list:end', { catchUp });
        }
        this.changed();
    }

    prev() {
        if (!this.timed || this.s.index <= 0) return;
        const i = this.s.finished ? this.s.index : this.s.index - 1;
        this.s.finished = false;
        this.s.done = this.s.done.filter((id) => this.steps.findIndex((st) => st.id === id) < i);
        this.begin(i);
        this.changed();
    }

    /** „+1 min“ / „−1 min“ am laufenden Schritt; alle folgenden verschieben sich mit. */
    addTime(sec) {
        if (!this.running || this.durationMs(this.s.index) === null) return;
        const id = this.steps[this.s.index].id;
        let extra = (this.s.extra[id] ?? 0) + sec * 1000;
        // Nicht unter 5 s Restzeit kürzen
        const minExtra = this.elapsedMs() + 5000 - this.steps[this.s.index].duration * 1000;
        if (sec < 0) extra = Math.max(extra, Math.min(minExtra, this.s.extra[id] ?? 0));
        this.s.extra[id] = extra;
        if (this.s.ended && this.remainingMs() > 0) this.s.ended = false;
        if (this.remainingMs() > WARN_MS) this.s.warned = false;
        this.changed();
    }

    /** Checkliste: Schritt abhaken. */
    toggleDone(i) {
        const id = this.steps[i]?.id;
        if (!id) return;
        if (this.s.done.includes(id)) this.s.done = this.s.done.filter((x) => x !== id);
        else this.s.done.push(id);
        this.changed();
    }

    reset() {
        this.s = emptyTodoState();
        this.changed();
    }

    /** Regelmäßig aufrufen (z. B. alle 250 ms). Holt nach einem Neuladen verpasste Schritte nach. */
    tick() {
        if (this.mode === 'clock') {
            const i = this.clockIndex();
            if (i !== this.s.index) {
                const prev = this.s.index;
                this.s.index = i;
                if (prev >= 0 && prev < this.steps.length) this.emit('step:end', { index: prev, step: this.steps[prev] });
                if (i >= 0 && i < this.steps.length) this.emit('step:start', { index: i, step: this.steps[i] });
                if (i >= this.steps.length) this.emit('list:end', {});
                this.changed();
            }
            return;
        }
        if (!this.running || this.s.pausedAt !== null || this.s.ended) return;
        let guard = this.steps.length + 1;
        while (guard-- > 0 && this.running && !this.s.ended) {
            const d = this.durationMs(this.s.index);
            if (d === null) return; // ohne Zeit: wartet auf Klick
            const rest = d - this.elapsedMs();
            const step = this.steps[this.s.index];
            if (rest > 0) {
                if (step.warn && !this.s.warned && rest <= WARN_MS && d > WARN_MS) {
                    this.s.warned = true;
                    this.emit('step:warn', { index: this.s.index, step });
                    this.changed();
                }
                return;
            }
            // Abgelaufen. Lag das Ende mehr als 2 s zurück, wird nachgeholt (ohne Töne).
            const catchUp = rest < -2000;
            if (this.mode === 'auto') {
                this.next(this.s.stepStart + d, catchUp);
            } else {
                this.complete(this.s.index, catchUp);
                this.s.ended = true;
                this.changed();
            }
        }
    }

    serialize() {
        return JSON.parse(JSON.stringify(this.s));
    }
}
