// Audio: eigene Audiodatei aus der Mediathek abspielen (mp3, m4a, ogg, wav) – z. B. Hörverstehen, Musik, Geräusche.
// Großer Play-Knopf, Fortschritt zum Antippen, Wiederholen. Beim Verlassen des Screens wird angehalten.

import { el, icon, setIcon } from '../core/ui.js';
import { pickMedia } from './common.js';

const fmt = (s) => {
    if (!Number.isFinite(s)) return '–:––';
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

export default {
    type: 'audio',
    label: 'Audio',
    icon: 'music',
    size: { w: 30, h: 26 },
    defaults: () => ({ mediaId: null, title: '', loop: false, autoplay: false, volume: 100 }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('div', { class: 'au' });
        body.append(wrap);
        let audio = null;
        let raf = 0;

        async function choose() {
            const m = await pickMedia({ type: 'audio', title: 'Audiodatei auswählen' });
            if (!m) return;
            const patch = { mediaId: m.id, title: cfg.title || m.original_name.replace(/\.[a-z0-9]+$/i, '') };
            cfg = { ...cfg, ...patch };
            ctx.updateConfig(patch);
            draw();
        }

        function draw() {
            cancelAnimationFrame(raf);
            audio?.pause();
            if (!cfg.mediaId) {
                audio = null;
                const b = el('button', { type: 'button', class: 'w-empty', disabled: !ctx.editing }, icon('music'), el('span', {}, ctx.editing ? 'Audiodatei auswählen' : 'Keine Audiodatei'));
                b.addEventListener('click', choose);
                wrap.replaceChildren(b);
                return;
            }
            audio = new Audio(`/media/${Number(cfg.mediaId)}`);
            audio.preload = 'metadata';
            audio.loop = !!cfg.loop;
            audio.volume = Math.max(0, Math.min(1, (Number(cfg.volume) || 100) / 100));
            const play = el('button', { type: 'button', class: 'w-btn w-btn-primary au-play', 'aria-label': 'Abspielen' }, icon('play'));
            const back = el('button', { type: 'button', class: 'w-btn', 'aria-label': '10 Sekunden zurück', title: '10 s zurück' }, icon('rotate-ccw'));
            const bar = el('div', { class: 'au-bar no-drag', role: 'slider', 'aria-label': 'Position', tabindex: '0' }, el('span', { class: 'au-fill' }));
            const time = el('span', { class: 'au-time' }, '0:00 / –:––');
            wrap.replaceChildren(
                el('div', { class: 'au-title' }, icon('music'), el('span', {}, cfg.title || 'Audio')),
                el('div', { class: 'au-row' }, back, play, el('div', { class: 'au-prog' }, bar, time)));

            const fill = bar.firstChild;
            const paint = () => {
                const d = audio.duration;
                fill.style.width = `${Number.isFinite(d) && d > 0 ? (audio.currentTime / d) * 100 : 0}%`;
                time.textContent = `${fmt(audio.currentTime)} / ${fmt(d)}`;
                bar.setAttribute('aria-valuenow', String(Math.round(audio.currentTime)));
                if (!audio.paused) raf = requestAnimationFrame(paint);
            };
            audio.addEventListener('loadedmetadata', paint);
            audio.addEventListener('play', () => { setIcon(play, 'pause'); play.setAttribute('aria-label', 'Pause'); wrap.classList.add('is-playing'); paint(); });
            audio.addEventListener('pause', () => { setIcon(play, 'play'); play.setAttribute('aria-label', 'Abspielen'); wrap.classList.remove('is-playing'); paint(); });
            audio.addEventListener('ended', paint);
            audio.addEventListener('error', () => { time.textContent = 'Datei nicht abspielbar'; });
            play.addEventListener('click', () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()));
            back.addEventListener('click', () => { audio.currentTime = Math.max(0, audio.currentTime - 10); paint(); });
            const seek = (ev) => {
                const r = bar.getBoundingClientRect();
                if (Number.isFinite(audio.duration)) audio.currentTime = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * audio.duration;
                paint();
            };
            bar.addEventListener('pointerdown', (ev) => { ev.stopPropagation(); seek(ev); });
            bar.addEventListener('keydown', (ev) => {
                if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
                    ev.preventDefault();
                    ev.stopPropagation();
                    audio.currentTime = Math.max(0, audio.currentTime + (ev.key === 'ArrowRight' ? 5 : -5));
                    paint();
                }
            });
            if (ctx.editing) {
                const swap = el('button', { type: 'button', class: 'w-chip au-swap' }, 'Andere Datei …');
                swap.addEventListener('click', choose);
                wrap.append(swap);
            }
        }

        // Screen betreten/verlassen
        const onLeave = (ev) => { if (audio && ev.target.contains(body)) { audio.pause(); } };
        document.addEventListener('cn:screen-leave', onLeave);
        draw();

        return {
            update(c) {
                const reload = c.mediaId !== cfg.mediaId || c.title !== cfg.title;
                cfg = c;
                if (reload) draw();
                else if (audio) { audio.loop = !!c.loop; audio.volume = Math.max(0, Math.min(1, (Number(c.volume) || 100) / 100)); }
            },
            /** Ablaufsteuerung: Screen wird gezeigt. */
            enter() { if (!ctx.editing && cfg.autoplay && audio?.paused) { audio.currentTime = 0; audio.play().catch(() => {}); } },
            destroy() { cancelAnimationFrame(raf); audio?.pause(); document.removeEventListener('cn:screen-leave', onLeave); },
        };
    },

    settings: () => [
        {
            key: 'mediaId', type: 'custom', render(node, current, set) {
                const b = el('button', { type: 'button', class: 'btn btn-block' }, icon('music'), current.mediaId ? 'Andere Audiodatei wählen …' : 'Audiodatei wählen …');
                b.addEventListener('click', async () => {
                    const m = await pickMedia({ type: 'audio', title: 'Audiodatei auswählen' });
                    if (m) set({ mediaId: m.id, title: current.title || m.original_name.replace(/\.[a-z0-9]+$/i, '') });
                });
                node.append(b);
            },
        },
        { key: 'title', label: 'Titel', maxlength: 80 },
        { key: 'volume', label: 'Lautstärke (%)', type: 'number', min: 5, max: 100 },
        { key: 'loop', label: 'In Schleife abspielen', type: 'checkbox' },
        { key: 'autoplay', label: 'Beim Präsentieren automatisch starten, wenn der Screen erscheint', type: 'checkbox' },
        { type: 'hint', text: 'Erlaubt sind MP3, M4A, OGG und WAV. Beim Verlassen des Screens wird angehalten.' },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.accent;
        c.beginPath();
        c.arc(r.x + r.w * 0.2, r.y + r.h * 0.62, Math.min(r.w, r.h) * 0.14, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = colors.muted;
        c.fillRect(r.x + r.w * 0.38, r.y + r.h * 0.6, r.w * 0.52, Math.max(2, r.h * 0.05));
        c.fillStyle = colors.fg;
        c.font = `700 ${Math.max(5, r.h * 0.14)}px Inter, sans-serif`;
        c.textBaseline = 'middle';
        c.fillText(config.title || 'Audio', r.x + r.w * 0.08, r.y + r.h * 0.26, r.w * 0.84);
    },
};
