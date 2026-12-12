// Metronom: Tempo (BPM), Takt mit betonter Eins, Klang, Pendel und Schlag-Anzeige.
// Töne werden per Web Audio vorausgeplant (genaues Timing, auch wenn der Browser kurz hängt).

import { el, icon, setIcon } from '../core/ui.js';
import { audioOut } from '../core/sound.js';

const SOUNDS = [
    { value: 'click', label: 'Klick' },
    { value: 'wood', label: 'Holzblock' },
    { value: 'beep', label: 'Piep' },
    { value: 'drum', label: 'Trommel' },
];
const clampBpm = (v) => Math.max(20, Math.min(260, Math.round(Number(v) || 60)));

/** Italienische Tempobezeichnung (grob). */
function tempoName(bpm) {
    return [[40, 'Grave'], [60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'], [120, 'Moderato'], [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto']].find(([max]) => bpm < max)?.[1] ?? 'Prestissimo';
}

function tick(ctx, out, time, accent, sound, volume) {
    const gain = ctx.createGain();
    gain.connect(out);
    const peak = (accent ? 1 : 0.6) * volume;
    if (sound === 'drum') {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(accent ? 180 : 140, time);
        o.frequency.exponentialRampToValueAtTime(50, time + 0.12);
        gain.gain.setValueAtTime(peak, time);
        gain.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
        o.connect(gain);
        o.start(time);
        o.stop(time + 0.2);
        return;
    }
    const o = ctx.createOscillator();
    const freq = { click: accent ? 2000 : 1400, wood: accent ? 1050 : 800, beep: accent ? 1320 : 880 }[sound] ?? 1400;
    o.type = sound === 'beep' ? 'sine' : sound === 'wood' ? 'triangle' : 'square';
    o.frequency.setValueAtTime(freq, time);
    const len = sound === 'beep' ? 0.08 : sound === 'wood' ? 0.05 : 0.02;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(peak * (sound === 'click' ? 0.5 : 1), time + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + len);
    o.connect(gain);
    o.start(time);
    o.stop(time + len + 0.02);
}

export default {
    type: 'metronome',
    label: 'Metronom',
    icon: 'audio-waveform',
    size: { w: 30, h: 46 },
    defaults: () => ({ bpm: 90, beats: 4, accent: true, sound: 'wood', volume: 80, pendulum: true }),

    render(body, config, ctx) {
        let cfg = config;
        let bpm = clampBpm(cfg.bpm);
        let running = false;
        let timer = 0;
        let raf = 0;
        let nextTime = 0;
        let beat = 0;
        let startTime = 0;
        const queue = []; // geplante Schläge {time, beat} für die Anzeige
        let taps = [];

        const arm = el('div', { class: 'mt-arm' }, el('span', { class: 'mt-weight' }));
        const pend = el('div', { class: 'mt-pend' }, arm, el('span', { class: 'mt-base' }));
        const dots = el('div', { class: 'mt-dots' });
        const bpmVal = el('span', { class: 'mt-bpm' });
        const name = el('span', { class: 'mt-name' });
        const minus = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Langsamer' }, icon('minus'));
        const plus = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Schneller' }, icon('plus'));
        const play = el('button', { type: 'button', class: 'w-btn w-btn-primary mt-play', 'aria-label': 'Start' });
        const tap = el('button', { type: 'button', class: 'w-btn mt-tap', title: 'Im Takt antippen, um das Tempo zu übernehmen' }, 'Tap');
        body.append(el('div', { class: 'mt' }, pend, dots,
            el('div', { class: 'mt-tempo' }, minus, el('div', { class: 'mt-bpmbox' }, bpmVal, el('span', { class: 'mt-unit' }, 'BPM'), name), plus),
            el('div', { class: 'w-controls' }, tap, play)));

        function drawStatic() {
            bpmVal.textContent = String(bpm);
            name.textContent = tempoName(bpm);
            const n = Math.max(1, Math.min(12, Number(cfg.beats) || 4));
            if (dots.children.length !== n) dots.replaceChildren(...Array.from({ length: n }, (_, i) => el('span', { class: `mt-dot${i === 0 && cfg.accent ? ' is-accent' : ''}` })));
            dots.querySelectorAll('.mt-dot').forEach((d, i) => d.classList.toggle('is-accent', i === 0 && !!cfg.accent));
            pend.hidden = !cfg.pendulum;
            setIcon(play, running ? 'square' : 'play');
            play.setAttribute('aria-label', running ? 'Stopp' : 'Start');
            arm.style.transform = running ? arm.style.transform : 'rotate(0deg)';
        }

        function schedule() {
            const { ctx: a, out } = audioOut();
            const n = Math.max(1, Math.min(12, Number(cfg.beats) || 4));
            while (nextTime < a.currentTime + 0.12) {
                tick(a, out, nextTime, cfg.accent && beat % n === 0, cfg.sound, (Number(cfg.volume) || 80) / 100);
                queue.push({ time: nextTime, beat: beat % n });
                nextTime += 60 / bpm;
                beat++;
            }
        }

        function animate() {
            const { ctx: a } = audioOut();
            const now = a.currentTime;
            let current = null;
            while (queue.length && queue[0].time <= now) current = queue.shift();
            if (current) {
                dots.querySelectorAll('.mt-dot').forEach((d, i) => d.classList.toggle('is-on', i === current.beat));
            }
            // Pendel: ein Ausschlag pro Schlag, am Schlag ganz außen
            const phase = ((now - startTime) * bpm) / 60;
            arm.style.transform = `rotate(${(Math.cos(Math.PI * phase) * 28).toFixed(2)}deg)`;
            raf = requestAnimationFrame(animate);
        }

        function start() {
            const { ctx: a } = audioOut();
            running = true;
            beat = 0;
            queue.length = 0;
            startTime = nextTime = a.currentTime + 0.06;
            schedule();
            timer = setInterval(schedule, 25);
            raf = requestAnimationFrame(animate);
            drawStatic();
        }
        function stop() {
            running = false;
            clearInterval(timer);
            cancelAnimationFrame(raf);
            queue.length = 0;
            dots.querySelectorAll('.mt-dot').forEach((d) => d.classList.remove('is-on'));
            drawStatic();
        }
        const setBpm = (v) => {
            bpm = clampBpm(v);
            ctx.updateConfig({ bpm }, { coalesce: 'metronome' });
            cfg = { ...cfg, bpm };
            drawStatic();
        };

        play.addEventListener('click', () => (running ? stop() : start()));
        minus.addEventListener('click', () => setBpm(bpm - (bpm > 120 ? 4 : 2)));
        plus.addEventListener('click', () => setBpm(bpm + (bpm >= 120 ? 4 : 2)));
        tap.addEventListener('click', () => {
            const t = performance.now();
            taps = taps.filter((x) => t - x < 3000);
            taps.push(t);
            if (taps.length >= 3) {
                const gaps = taps.slice(1).map((x, i) => x - taps[i]);
                setBpm(60000 / (gaps.reduce((s, g) => s + g, 0) / gaps.length));
            }
        });
        // Screen verlassen → Metronom aus
        const onLeave = (ev) => { if (running && ev.target.contains(body)) stop(); };
        document.addEventListener('cn:screen-leave', onLeave);

        drawStatic();
        return {
            update(c) { cfg = c; bpm = clampBpm(c.bpm); drawStatic(); },
            destroy() { stop(); document.removeEventListener('cn:screen-leave', onLeave); },
        };
    },

    settings: () => [
        { key: 'bpm', label: 'Tempo (Schläge pro Minute)', type: 'number', min: 20, max: 260 },
        { key: 'beats', label: 'Schläge pro Takt', type: 'segmented', options: [2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: n, label: String(n) })) },
        { key: 'accent', label: 'Erster Schlag betont', type: 'checkbox' },
        { key: 'sound', label: 'Klang', type: 'segmented', options: SOUNDS },
        { key: 'volume', label: 'Lautstärke (%)', type: 'number', min: 5, max: 100 },
        { key: 'pendulum', label: 'Pendel anzeigen', type: 'checkbox' },
        { type: 'hint', text: '„Tap“: mehrmals im gewünschten Tempo antippen. Beim Verlassen des Screens stoppt das Metronom.' },
    ],

    thumb(c, r, config, colors) {
        const cx = r.x + r.w / 2;
        c.strokeStyle = colors.fg;
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(cx, r.y + r.h * 0.6);
        c.lineTo(cx + r.w * 0.12, r.y + r.h * 0.12);
        c.stroke();
        c.fillStyle = colors.accent;
        c.font = `800 ${Math.max(5, r.h * 0.16)}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(config.bpm ?? 90), cx, r.y + r.h * 0.8);
        c.textAlign = 'left';
    },
};
