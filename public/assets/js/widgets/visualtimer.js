// Visueller Timer: farbige Scheibe, die mit der Zeit kleiner wird – auch für Kinder, die noch keine Uhr lesen.

import { el, icon, setIcon } from '../core/ui.js';
import { playSound, SOUNDS } from '../core/sound.js';
import { formatDuration } from './common.js';

const NS = 'http://www.w3.org/2000/svg';
const COLORS = [
    { value: 'red', label: 'Rot', hex: '#e53935' },
    { value: 'orange', label: 'Orange', hex: '#f57c00' },
    { value: 'blue', label: 'Blau', hex: '#1e88e5' },
    { value: 'green', label: 'Grün', hex: '#43a047' },
    { value: 'purple', label: 'Lila', hex: '#8e24aa' },
];
const hexOf = (c) => (COLORS.find((x) => x.value === c) ?? COLORS[0]).hex;

/** Kreissektor von 12 Uhr im Uhrzeigersinn, Anteil frac (0..1), Radius 46 um (50|50). */
function sector(frac) {
    if (frac >= 0.9999) return 'M50 4 A46 46 0 1 1 49.99 4 Z';
    if (frac <= 0) return '';
    const a = frac * Math.PI * 2;
    const x = 50 + Math.sin(a) * 46;
    const y = 50 - Math.cos(a) * 46;
    return `M50 50 L50 4 A46 46 0 ${frac > 0.5 ? 1 : 0} 1 ${x.toFixed(3)} ${y.toFixed(3)} Z`;
}

export default {
    type: 'visualtimer',
    label: 'Visueller Timer',
    icon: 'hourglass',
    size: { w: 24, h: 46 },
    defaults: () => ({ seconds: 300, color: 'red', sound: 'gong', digits: true, label: '' }),

    render(body, config, ctx) {
        let cfg = config;
        let running = false;
        let endsAt = 0;
        let remainingMs = cfg.seconds * 1000;
        let raf = 0;

        const svg = document.createElementNS(NS, 'svg');
        svg.setAttribute('viewBox', '0 0 100 100');
        svg.setAttribute('class', 'vt-face');
        const rim = document.createElementNS(NS, 'circle');
        rim.setAttribute('cx', '50'); rim.setAttribute('cy', '50'); rim.setAttribute('r', '48'); rim.setAttribute('class', 'vt-rim');
        const pie = document.createElementNS(NS, 'path');
        pie.setAttribute('class', 'vt-pie');
        svg.append(rim, pie);
        const label = el('div', { class: 'timer-label' });
        const digits = el('div', { class: 'vt-digits' });
        const btnPlay = el('button', { type: 'button', class: 'w-btn w-btn-primary', 'aria-label': 'Start' }, icon('play'));
        const btnReset = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Zurücksetzen', title: 'Zurücksetzen' }, icon('rotate-ccw'));
        const faceBtn = el('button', { type: 'button', class: 'vt-face-btn', 'aria-label': 'Start/Pause' }, svg);
        body.append(el('div', { class: 'vt' }, label, faceBtn, digits, el('div', { class: 'w-controls' }, btnReset, btnPlay)));

        const total = () => cfg.seconds * 1000;
        const remaining = () => (running ? endsAt - performance.now() : remainingMs);

        function draw() {
            const ms = Math.max(0, remaining());
            pie.setAttribute('d', sector(total() > 0 ? ms / total() : 0));
            pie.style.fill = hexOf(cfg.color);
            digits.textContent = formatDuration(Math.ceil(ms / 1000));
            digits.hidden = !cfg.digits;
            label.textContent = cfg.label;
            label.hidden = !cfg.label;
            setIcon(btnPlay, running ? 'pause' : 'play');
            btnPlay.setAttribute('aria-label', running ? 'Pause' : 'Start');
            body.classList.toggle('is-finished', !running && ms <= 0);
        }

        function tick() {
            if (!running) return;
            if (remaining() <= 0) {
                running = false;
                remainingMs = 0;
                if (cfg.sound !== 'none') playSound(cfg.sound);
                ctx.emit('timer:end', {});
                draw();
                return;
            }
            draw();
            raf = requestAnimationFrame(tick);
        }

        function toggle() {
            if (running) {
                remainingMs = Math.max(0, endsAt - performance.now());
                running = false;
                cancelAnimationFrame(raf);
                draw();
                return;
            }
            if (remainingMs <= 0) remainingMs = total();
            running = true;
            endsAt = performance.now() + remainingMs;
            tick();
        }

        function reset() {
            running = false;
            cancelAnimationFrame(raf);
            remainingMs = total();
            draw();
        }

        btnPlay.addEventListener('click', toggle);
        faceBtn.addEventListener('click', toggle);
        btnReset.addEventListener('click', reset);
        draw();

        return {
            update(c) {
                const changed = c.seconds !== cfg.seconds;
                cfg = c;
                if (changed) reset(); else draw();
            },
            destroy() { running = false; cancelAnimationFrame(raf); },
            start: () => { if (!running) toggle(); },
            pause: () => { if (running) toggle(); },
            reset,
        };
    },

    settings: () => [
        { key: 'seconds', label: 'Dauer (Minuten:Sekunden)', type: 'duration' },
        { key: 'color', label: 'Farbe', type: 'segmented', options: COLORS.map(({ value, label }) => ({ value, label })) },
        { key: 'label', label: 'Beschriftung (optional)', type: 'text', placeholder: 'z. B. Aufräumen' },
        { key: 'digits', label: 'Restzeit als Zahl anzeigen', type: 'checkbox' },
        { key: 'sound', label: 'Alarmton', type: 'select', options: SOUNDS, preview: true },
    ],

    thumb(c, r, config) {
        const rad = Math.min(r.w, r.h) * 0.38;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        c.fillStyle = hexOf(config.color);
        c.beginPath();
        c.moveTo(cx, cy);
        c.arc(cx, cy, rad, -Math.PI / 2, Math.PI);
        c.closePath();
        c.fill();
    },
};
