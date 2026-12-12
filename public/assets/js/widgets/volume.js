// Lautstärke: Mikrofonpegel im Browser mit Warnschwelle. Audio verlässt nie das Gerät –
// es wird nur der Pegel berechnet, nichts aufgenommen, gespeichert oder übertragen.

import { el, icon } from '../core/ui.js';
import { playSound } from '../core/sound.js';

const FACES = { calm: '🙂', loud: '😐', tooLoud: '🙉' };

export default {
    type: 'volume',
    label: 'Lautstärke',
    icon: 'volume-2',
    size: { w: 30, h: 44 },
    defaults: () => ({ threshold: 60, sensitivity: 5, sound: false, style: 'bar' }),

    render(body, config, ctx) {
        let cfg = config;
        let stream = null;
        let audio = null;
        let raf = 0;
        let level = 0; // geglättet 0..100
        let overSince = 0;
        let lastAlarm = 0;

        const fill = el('div', { class: 'vol-fill' });
        const mark = el('div', { class: 'vol-mark' });
        const meter = el('div', { class: 'vol-meter' }, fill, mark);
        const faceEl = el('div', { class: 'vol-face', 'aria-hidden': 'true' });
        const status = el('div', { class: 'vol-status' });
        const startBtn = el('button', { type: 'button', class: 'w-btn w-btn-primary' }, icon('mic'), 'Mikrofon starten');
        const stopBtn = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Mikrofon aus', title: 'Mikrofon aus', hidden: true }, icon('x'));
        body.append(el('div', { class: 'vol' }, faceEl, meter, status, el('div', { class: 'w-controls' }, startBtn, stopBtn)));

        function draw() {
            fill.style.transform = `scaleY(${level / 100})`;
            mark.style.bottom = `${cfg.threshold}%`;
            const tooLoud = level >= cfg.threshold;
            const loud = level >= cfg.threshold * 0.7;
            body.classList.toggle('is-loud', loud && !tooLoud);
            body.classList.toggle('is-too-loud', tooLoud);
            faceEl.textContent = tooLoud ? FACES.tooLoud : loud ? FACES.loud : FACES.calm;
            faceEl.hidden = cfg.style !== 'face';
            meter.hidden = cfg.style === 'face';
        }

        function loop() {
            const { analyser, data } = audio;
            analyser.getFloatTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
            const rms = Math.sqrt(sum / data.length);
            // Pegel in dB, auf 0..100 abgebildet; Empfindlichkeit verschiebt den Bereich
            const db = 20 * Math.log10(Math.max(rms, 1e-6));
            const target = Math.max(0, Math.min(100, (db + 30 + cfg.sensitivity * 4) * 2.2));
            level += (target - level) * (target > level ? 0.35 : 0.06);
            const now = performance.now();
            if (level >= cfg.threshold) {
                overSince = overSince || now;
                if (cfg.sound && now - overSince > 1500 && now - lastAlarm > 8000) {
                    playSound('chime');
                    lastAlarm = now;
                }
            } else {
                overSince = 0;
            }
            draw();
            raf = requestAnimationFrame(loop);
        }

        async function start() {
            status.textContent = '';
            try {
                stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false });
            } catch {
                status.textContent = 'Kein Zugriff aufs Mikrofon. Erlaube es in der Adressleiste (geht nur über https oder localhost).';
                return;
            }
            const ac = new AudioContext();
            const src = ac.createMediaStreamSource(stream);
            const analyser = ac.createAnalyser();
            analyser.fftSize = 2048;
            src.connect(analyser); // nicht an die Lautsprecher – nur messen
            audio = { ac, analyser, data: new Float32Array(analyser.fftSize) };
            startBtn.hidden = true;
            stopBtn.hidden = false;
            status.textContent = 'Nur auf diesem Gerät – nichts wird aufgenommen.';
            loop();
        }

        function stop() {
            cancelAnimationFrame(raf);
            stream?.getTracks().forEach((t) => t.stop());
            audio?.ac.close();
            stream = null;
            audio = null;
            level = 0;
            startBtn.hidden = false;
            stopBtn.hidden = true;
            status.textContent = '';
            draw();
        }

        startBtn.addEventListener('click', start);
        stopBtn.addEventListener('click', stop);
        if (ctx.editing) startBtn.disabled = true;
        draw();
        return { update(c) { cfg = c; draw(); }, destroy: stop };
    },

    settings: () => [
        { key: 'style', label: 'Anzeige', type: 'segmented', options: [{ value: 'bar', label: 'Balken' }, { value: 'face', label: 'Gesicht' }] },
        { key: 'threshold', label: 'Warnschwelle (0–100)', type: 'number', min: 10, max: 100, hint: 'Ab hier wird die Anzeige rot.' },
        { key: 'sensitivity', label: 'Empfindlichkeit (1–10)', type: 'number', min: 1, max: 10, hint: 'Höher = reagiert schon auf leisere Geräusche.' },
        { key: 'sound', label: 'Hinweiston, wenn es länger zu laut ist', type: 'checkbox' },
        { key: '_hint', type: 'hint', text: 'Das Mikrofon wird erst beim Präsentieren per Knopf gestartet. Der Ton wird nur im Browser gemessen, nie aufgenommen oder übertragen.' },
    ],

    thumb(c, r, config) {
        const w = r.w * 0.3;
        const x = r.x + (r.w - w) / 2;
        const h = r.h * 0.8;
        const y = r.y + r.h * 0.1;
        const grd = c.createLinearGradient(0, y + h, 0, y);
        grd.addColorStop(0, '#43a047');
        grd.addColorStop(0.6, '#fbc02d');
        grd.addColorStop(1, '#e53935');
        c.fillStyle = grd;
        c.fillRect(x, y + h * 0.4, w, h * 0.6);
        c.fillStyle = '#222';
        c.fillRect(x - w * 0.2, y + h * (1 - config.threshold / 100), w * 1.4, Math.max(2, h * 0.02));
    },
};
