// Stoppuhr: zählt hoch, mit Runden. Zeitmessung über Zeitstempel (kein Drift).

import { el, icon, setIcon } from '../core/ui.js';

function fmt(ms, tenths) {
    const t = Math.max(0, Math.floor(ms / 100));
    const s = Math.floor(t / 10);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    const base = h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
    return tenths ? `${base},${t % 10}` : base;
}

export default {
    type: 'stopwatch',
    label: 'Stoppuhr',
    icon: 'timer',
    size: { w: 26, h: 40 },
    defaults: () => ({ tenths: true, laps: true, label: '' }),

    render(body, config) {
        let cfg = config;
        let running = false;
        let startedAt = 0;
        let elapsed = 0;
        let laps = [];
        let raf = 0;

        const label = el('div', { class: 'timer-label' });
        const time = el('div', { class: 'timer-time sw-time' });
        const btnPlay = el('button', { type: 'button', class: 'w-btn w-btn-primary', 'aria-label': 'Start' }, icon('play'));
        const btnLap = el('button', { type: 'button', class: 'w-btn', title: 'Runde', 'aria-label': 'Runde' }, icon('flag'));
        const btnReset = el('button', { type: 'button', class: 'w-btn', title: 'Zurücksetzen', 'aria-label': 'Zurücksetzen' }, icon('rotate-ccw'));
        const lapList = el('ol', { class: 'sw-laps' });
        body.append(el('div', { class: 'timer sw' }, label, time, el('div', { class: 'w-controls' }, btnReset, btnPlay, btnLap), lapList));

        const now = () => (running ? elapsed + performance.now() - startedAt : elapsed);

        function draw() {
            time.textContent = fmt(now(), cfg.tenths);
            label.textContent = cfg.label;
            label.hidden = !cfg.label;
            setIcon(btnPlay, running ? 'pause' : 'play');
            btnPlay.setAttribute('aria-label', running ? 'Pause' : 'Start');
            btnLap.hidden = !cfg.laps;
            btnLap.disabled = !running;
            body.classList.toggle('is-running', running);
        }

        function drawLaps() {
            lapList.hidden = !cfg.laps || laps.length === 0;
            lapList.replaceChildren(...laps.map((l, i) => el('li', {},
                el('span', {}, `Runde ${i + 1}`), el('span', {}, fmt(l.split, cfg.tenths)), el('span', { class: 'sw-total' }, fmt(l.total, cfg.tenths)))).reverse());
        }

        function loop() {
            draw();
            if (running) raf = requestAnimationFrame(loop);
        }

        btnPlay.addEventListener('click', () => {
            if (running) {
                elapsed = now();
                running = false;
                cancelAnimationFrame(raf);
                draw();
            } else {
                running = true;
                startedAt = performance.now();
                loop();
            }
        });
        btnLap.addEventListener('click', () => {
            const total = now();
            const prev = laps.length ? laps[laps.length - 1].total : 0;
            laps.push({ total, split: total - prev });
            drawLaps();
        });
        btnReset.addEventListener('click', () => {
            running = false;
            cancelAnimationFrame(raf);
            elapsed = 0;
            laps = [];
            draw();
            drawLaps();
        });

        draw();
        drawLaps();
        return {
            update(c) { cfg = c; draw(); drawLaps(); },
            destroy() { running = false; cancelAnimationFrame(raf); },
        };
    },

    settings: () => [
        { key: 'label', label: 'Beschriftung (optional)', type: 'text', placeholder: 'z. B. Fallzeit' },
        { key: 'tenths', label: 'Zehntelsekunden anzeigen', type: 'checkbox' },
        { key: 'laps', label: 'Runden-Knopf anzeigen', type: 'checkbox' },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.fg;
        c.font = `700 ${Math.min(r.h * 0.34, r.w * 0.22)}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(config.tenths ? '0:00,0' : '0:00', r.x + r.w / 2, r.y + r.h * 0.45);
        c.textAlign = 'left';
    },
};
