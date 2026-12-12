// Webcam: Dokumentenkamera-Ersatz. Das Bild bleibt im Browser – nichts wird gespeichert oder übertragen.

import { el, icon } from '../core/ui.js';

export default {
    type: 'webcam',
    label: 'Webcam',
    icon: 'webcam',
    size: { w: 48, h: 56 },
    defaults: () => ({ mirror: false, fit: 'contain' }),

    render(body, config, ctx) {
        let cfg = config;
        let stream = null;
        let deviceId = localStorage.getItem('cn.webcam.device') || '';
        const video = el('video', { class: 'cam-video', autoplay: true, muted: true, playsinline: true });
        video.muted = true;
        const frozen = el('canvas', { class: 'cam-video', hidden: true });
        const startBtn = el('button', { type: 'button', class: 'w-btn w-btn-primary' }, icon('webcam'), 'Kamera starten');
        const status = el('div', { class: 'vol-status' });
        const empty = el('div', { class: 'cam-empty' }, startBtn, status);
        const freezeBtn = el('button', { type: 'button', class: 'w-btn', title: 'Bild einfrieren', 'aria-label': 'Bild einfrieren' }, icon('pause'));
        const switchBtn = el('button', { type: 'button', class: 'w-btn', title: 'Andere Kamera', 'aria-label': 'Andere Kamera' }, icon('refresh-cw'));
        const mirrorBtn = el('button', { type: 'button', class: 'w-btn', title: 'Spiegeln', 'aria-label': 'Spiegeln' }, icon('flip-horizontal-2'));
        const stopBtn = el('button', { type: 'button', class: 'w-btn', title: 'Kamera aus', 'aria-label': 'Kamera aus' }, icon('x'));
        const bar = el('div', { class: 'cam-bar', hidden: true }, freezeBtn, switchBtn, mirrorBtn, stopBtn);
        body.append(el('div', { class: 'cam' }, video, frozen, empty, bar));

        function draw() {
            const mirror = cfg.mirror !== (localStorage.getItem(`cn.webcam.mirror.${ctx.uid}`) === '1');
            video.classList.toggle('is-mirrored', mirror);
            frozen.classList.toggle('is-mirrored', mirror);
            video.style.objectFit = cfg.fit === 'cover' ? 'cover' : 'contain';
        }

        async function start() {
            status.textContent = '';
            try {
                stream = await navigator.mediaDevices.getUserMedia({ video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1920 } } : { width: { ideal: 1920 } }, audio: false });
            } catch {
                if (deviceId) { deviceId = ''; localStorage.removeItem('cn.webcam.device'); return start(); }
                status.textContent = 'Kein Zugriff auf die Kamera. Erlaube es in der Adressleiste (geht nur über https oder localhost).';
                return;
            }
            video.srcObject = stream;
            empty.hidden = true;
            bar.hidden = false;
            const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
            switchBtn.hidden = devices.length < 2;
        }

        function stop() {
            stream?.getTracks().forEach((t) => t.stop());
            stream = null;
            video.srcObject = null;
            frozen.hidden = true;
            video.hidden = false;
            empty.hidden = false;
            bar.hidden = true;
        }

        freezeBtn.addEventListener('click', () => {
            if (frozen.hidden) {
                frozen.width = video.videoWidth;
                frozen.height = video.videoHeight;
                frozen.getContext('2d').drawImage(video, 0, 0);
                frozen.hidden = false;
                video.hidden = true;
                freezeBtn.replaceChildren(icon('play'));
                freezeBtn.title = 'Live-Bild';
            } else {
                frozen.hidden = true;
                video.hidden = false;
                freezeBtn.replaceChildren(icon('pause'));
                freezeBtn.title = 'Bild einfrieren';
            }
        });
        switchBtn.addEventListener('click', async () => {
            const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
            const current = stream?.getVideoTracks()[0]?.getSettings().deviceId;
            const i = devices.findIndex((d) => d.deviceId === current);
            deviceId = devices[(i + 1) % devices.length]?.deviceId ?? '';
            localStorage.setItem('cn.webcam.device', deviceId);
            stop();
            start();
        });
        mirrorBtn.addEventListener('click', () => {
            const k = `cn.webcam.mirror.${ctx.uid}`;
            localStorage.setItem(k, localStorage.getItem(k) === '1' ? '0' : '1');
            draw();
        });
        startBtn.addEventListener('click', start);
        stopBtn.addEventListener('click', stop);
        if (ctx.editing) startBtn.disabled = true;
        draw();
        return { update(c) { cfg = c; draw(); }, destroy: stop };
    },

    settings: () => [
        { key: 'fit', label: 'Bild', type: 'segmented', options: [{ value: 'contain', label: 'Ganz zeigen' }, { value: 'cover', label: 'Ausfüllen' }] },
        { key: 'mirror', label: 'Gespiegelt starten (für Frontkameras)', type: 'checkbox' },
        { key: '_hint', type: 'hint', text: 'Die Kamera startet beim Präsentieren per Knopf. Das Bild bleibt im Browser und wird nicht gespeichert oder übertragen.' },
    ],

    thumb(c, r) {
        c.fillStyle = '#222';
        c.fillRect(r.x, r.y, r.w, r.h);
        c.fillStyle = '#666';
        c.beginPath();
        c.arc(r.x + r.w / 2, r.y + r.h / 2, Math.min(r.w, r.h) * 0.18, 0, Math.PI * 2);
        c.fill();
    },
};
