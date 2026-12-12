// Timer: Countdown mit +/−, Schnellwahl, Wiederholungen und Alarmton.
// Zeitmessung über Zeitstempel (Endzeitpunkt), nie durch Hochzählen – kein Drift.

import { el, icon, setIcon } from '../core/ui.js';
import { playSound, SOUNDS } from '../core/sound.js';
import { formatDuration, parseDuration } from './common.js';

const PRESETS = [60, 180, 300, 600, 900];

export default {
    type: 'timer',
    label: 'Timer',
    icon: 'timer',
    size: { w: 26, h: 40 },
    defaults: () => ({ seconds: 300, repeat: 0, sound: 'gong', showPresets: true, label: '' }),

    render(body, config, ctx) {
        let cfg = config;
        // Laufzeitstatus (nicht gespeichert): läuft, Endzeit, Restzeit bei Pause, aktuelle Runde
        let running = false;
        let endsAt = 0;
        let remainingMs = cfg.seconds * 1000;
        let round = 1;
        let finished = false;
        let raf = 0;

        const label = el('div', { class: 'timer-label' });
        const time = el('button', { type: 'button', class: 'timer-time no-drag', title: 'Zeit eingeben' });
        const progress = el('div', { class: 'timer-progress' }, el('div', { class: 'timer-progress-bar' }));
        const roundInfo = el('div', { class: 'timer-round' });
        const btnMinus = el('button', { type: 'button', class: 'w-btn', title: '1 Minute weniger', 'aria-label': '1 Minute weniger' }, '−1');
        const btnPlay = el('button', { type: 'button', class: 'w-btn w-btn-primary', title: 'Start/Pause', 'aria-label': 'Start' }, icon('play'));
        const btnReset = el('button', { type: 'button', class: 'w-btn', title: 'Zurücksetzen', 'aria-label': 'Zurücksetzen' }, icon('rotate-ccw'));
        const btnPlus = el('button', { type: 'button', class: 'w-btn', title: '1 Minute mehr', 'aria-label': '1 Minute mehr' }, '+1');
        const presets = el('div', { class: 'timer-presets' }, ...PRESETS.map((s) => {
            const b = el('button', { type: 'button', class: 'w-chip' }, `${s / 60} min`);
            b.addEventListener('click', () => setDuration(s));
            return b;
        }));
        const input = el('input', { class: 'timer-input no-drag', type: 'text', inputmode: 'numeric', 'aria-label': 'Zeit in Minuten:Sekunden', hidden: true });
        body.append(el('div', { class: 'timer' }, label, time, input, progress, roundInfo,
            el('div', { class: 'w-controls' }, btnMinus, btnPlay, btnReset, btnPlus), presets));

        const total = () => cfg.seconds * 1000;
        const remaining = () => (running ? endsAt - performance.now() : remainingMs);

        function draw() {
            const ms = remaining();
            const secs = Math.ceil(Math.max(0, ms) / 1000);
            time.textContent = formatDuration(secs);
            const frac = total() > 0 ? Math.min(1, Math.max(0, ms / total())) : 0;
            progress.firstChild.style.transform = `scaleX(${frac})`;
            body.classList.toggle('is-running', running);
            body.classList.toggle('is-finished', finished);
            body.classList.toggle('is-warning', running && ms <= 10000 && ms > 0);
            setIcon(btnPlay, running ? 'pause' : 'play');
            btnPlay.setAttribute('aria-label', running ? 'Pause' : 'Start');
            presets.hidden = !cfg.showPresets || running || remainingMs !== total();
            label.textContent = cfg.label;
            label.hidden = !cfg.label;
            roundInfo.textContent = cfg.repeat > 0 ? `Runde ${round} von ${cfg.repeat + 1}` : '';
            roundInfo.hidden = !(cfg.repeat > 0);
        }

        function tick() {
            if (!running) return;
            if (remaining() <= 0) {
                finish();
                return;
            }
            draw();
            raf = requestAnimationFrame(tick);
        }

        function finish() {
            running = false;
            remainingMs = 0;
            if (cfg.sound !== 'none') playSound(cfg.sound);
            ctx.emit('timer:end', { round });
            if (round <= cfg.repeat) {
                round += 1;
                remainingMs = total();
                start();
                return;
            }
            finished = true;
            draw();
        }

        function start() {
            if (remainingMs <= 0) { remainingMs = total(); round = 1; }
            finished = false;
            running = true;
            endsAt = performance.now() + remainingMs;
            ctx.emit('timer:start', { seconds: Math.round(remainingMs / 1000) });
            tick();
        }

        function pause() {
            remainingMs = Math.max(0, endsAt - performance.now());
            running = false;
            cancelAnimationFrame(raf);
            draw();
        }

        function reset() {
            running = false;
            cancelAnimationFrame(raf);
            remainingMs = total();
            round = 1;
            finished = false;
            draw();
        }

        function adjust(deltaSec) {
            if (running) {
                endsAt = Math.max(performance.now() + 1000, endsAt + deltaSec * 1000);
            } else {
                const next = Math.max(0, remainingMs + deltaSec * 1000);
                if (remainingMs === total()) {
                    setDuration(Math.round(next / 1000));
                    return;
                }
                remainingMs = next;
                finished = false;
            }
            draw();
        }

        function setDuration(sec) {
            sec = Math.max(1, Math.min(24 * 3600, sec));
            ctx.updateConfig({ seconds: sec });
            cfg = { ...cfg, seconds: sec };
            reset();
        }

        btnPlay.addEventListener('click', () => (running ? pause() : start()));
        btnReset.addEventListener('click', reset);
        btnMinus.addEventListener('click', () => adjust(-60));
        btnPlus.addEventListener('click', () => adjust(60));
        time.addEventListener('click', () => {
            if (running) return;
            input.value = formatDuration(Math.round(remainingMs / 1000));
            input.hidden = false;
            time.hidden = true;
            input.focus();
            input.select();
        });
        const commit = () => {
            const s = parseDuration(input.value);
            input.hidden = true;
            time.hidden = false;
            if (s !== null && s > 0) setDuration(s);
        };
        input.addEventListener('keydown', (ev) => {
            ev.stopPropagation();
            if (ev.key === 'Enter') commit();
            if (ev.key === 'Escape') { input.hidden = true; time.hidden = false; }
        });
        input.addEventListener('blur', commit);

        draw();

        return {
            update(c) {
                const durationChanged = c.seconds !== cfg.seconds;
                cfg = c;
                if (durationChanged) reset();
                else draw();
            },
            destroy() { running = false; cancelAnimationFrame(raf); },
            // Steuerung durch die Ablaufsteuerung (Phase 4)
            start, pause, reset,
            state: () => ({ running, remainingMs: remaining(), round }),
        };
    },

    settings: () => [
        { key: 'seconds', label: 'Dauer (Minuten:Sekunden)', type: 'duration' },
        { key: 'label', label: 'Beschriftung (optional)', type: 'text', placeholder: 'z. B. Versuch aufbauen' },
        { key: 'repeat', label: 'Wiederholungen', type: 'number', min: 0, max: 20, hint: 'Wie oft der Timer danach automatisch neu startet.' },
        { key: 'sound', label: 'Alarmton', type: 'select', options: SOUNDS, preview: true },
        { key: 'showPresets', label: 'Schnellwahl (1–20 min) anzeigen', type: 'checkbox' },
    ],

    thumb(c, r, config, colors) {
        const fs = Math.min(r.h * 0.38, r.w * 0.26);
        c.fillStyle = colors.fg;
        c.font = `700 ${fs}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(formatDuration(config.seconds), r.x + r.w / 2, r.y + r.h * 0.45);
        c.fillStyle = colors.accent;
        c.fillRect(r.x + r.w * 0.12, r.y + r.h * 0.72, r.w * 0.76, Math.max(2, r.h * 0.04));
        c.textAlign = 'left';
    },
};
