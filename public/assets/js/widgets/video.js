// Video: eigene Datei aus der Mediathek oder ein Link.
// Links: YouTube (youtube-nocookie) und Vimeo (dnt) – nur wenn der Admin sie erlaubt, und erst nach einem
// Klick auf den Platzhalter (vorher keine Verbindung zum Anbieter, auch keine Vorschaubilder).
// Ausnahme: Mit „automatisch starten“ lädt das Portal ohne Klick, sobald der Screen beim Präsentieren erscheint.
// Direktlinks (MP4/WebM) von freigegebenen eigenen Servern wie Clipo spielen im eigenen Player.

import { el, icon } from '../core/ui.js';
import { maximizer, pickMedia } from './common.js';

const meta = (name) => (document.querySelector(`meta[name="${name}"]`)?.content ?? '').split(/\s+/).filter(Boolean);
export const videoPortals = () => meta('cn-video');
export const videoHosts = () => meta('cn-video-hosts');

/** Startzeit aus t=1m30s / t=90 / start=90 in Sekunden. */
function startSeconds(u) {
    const t = u.searchParams.get('t') ?? u.searchParams.get('start') ?? '';
    if (/^\d+$/.test(t)) return Number(t);
    const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    return m ? (Number(m[1] ?? 0) * 3600) + (Number(m[2] ?? 0) * 60) + Number(m[3] ?? 0) : 0;
}

/** Link einordnen: { kind: 'youtube'|'vimeo'|'direct', … } oder { error }. */
export function parseVideoLink(value) {
    let u;
    try { u = new URL(String(value ?? '').trim()); } catch { return { error: 'Das ist kein gültiger Link.' }; }
    if (u.protocol !== 'https:') return { error: 'Nur Links mit https sind möglich.' };
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1);
    else if (['youtube.com', 'youtube-nocookie.com', 'music.youtube.com'].includes(host)) {
        id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/)?.[1] ?? null;
    }
    if (id !== null || host.endsWith('youtube.com')) {
        if (!/^[A-Za-z0-9_-]{11}$/.test(id ?? '')) return { error: 'Diesen YouTube-Link verstehe ich nicht (erwartet z. B. youtube.com/watch?v=… oder youtu.be/…).' };
        if (!videoPortals().includes('youtube')) return { error: 'YouTube ist auf diesem Server nicht freigegeben (Administration → Einstellungen → Videos per Link).' };
        const start = startSeconds(u);
        return { kind: 'youtube', label: 'YouTube', src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1&modestbranding=1${start ? `&start=${start}` : ''}` };
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
        const m = u.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?/);
        if (!m) return { error: 'Diesen Vimeo-Link verstehe ich nicht.' };
        if (!videoPortals().includes('vimeo')) return { error: 'Vimeo ist auf diesem Server nicht freigegeben.' };
        const h = m[2] ?? u.searchParams.get('h');
        return { kind: 'vimeo', label: 'Vimeo', src: `https://player.vimeo.com/video/${m[1]}?dnt=1&autoplay=1${h && /^[0-9a-f]+$/.test(h) ? `&h=${h}` : ''}` };
    }
    const listed = videoHosts().includes(u.hostname.toLowerCase());
    if (listed || videoPortals().includes('any_https')) {
        // Nextcloud-/ownCloud-Freigabelink (…/s/TOKEN) → Datei direkt (…/s/TOKEN/download)
        const share = u.pathname.match(/^(.*\/(?:index\.php\/)?s\/[A-Za-z0-9]+)\/?$/);
        // Nicht eingetragene Server: erst beim Abspielen laden (lazy)
        return { kind: 'direct', label: u.hostname, lazy: !listed, src: share ? `${u.origin}${share[1]}/download` : u.href };
    }
    const allowed = [...videoPortals().filter((p) => p !== 'any_https').map((p) => (p === 'youtube' ? 'YouTube' : 'Vimeo')), ...videoHosts()];
    return { error: allowed.length ? `Von dieser Seite können keine Videos abgespielt werden. Möglich: ${allowed.join(', ')}.` : 'Videos per Link sind auf diesem Server nicht freigegeben – lade die Datei hoch oder frag die Administration.' };
}

/** Spielt im eigenen Player (Datei oder Direktlink)? */
const ownPlayer = (c) => c.source !== 'link' || parseVideoLink(c.url).kind === 'direct';
const isPortal = (c) => c.source === 'link' && ['youtube', 'vimeo'].includes(parseVideoLink(c.url).kind);
const playable = (c) => ownPlayer(c) || isPortal(c);

export default {
    type: 'video',
    label: 'Video',
    icon: 'film',
    size: { w: 48, h: 50 },
    defaults: () => ({ source: 'file', mediaId: null, url: '', title: '', loop: false, muted: false, autoplay: false, fit: 'contain' }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('div', { class: 'video-w' });
        body.append(wrap);
        let video = null;
        let shown = ''; // Schlüssel des aktuell aufgebauten Inhalts
        let portal = null; // YouTube-/Vimeo-Link, solange der Platzhalter steht
        const isActive = () => !ctx.editing && !!body.closest('.is-active');

        async function choose() {
            const m = await pickMedia({ type: 'video', title: 'Video auswählen' });
            if (m) {
                cfg = { ...cfg, source: 'file', mediaId: m.id }; // updateConfig ruft update() nicht für das eigene Widget auf
                ctx.updateConfig({ source: 'file', mediaId: m.id });
                draw();
            }
        }

        function message(text, withPick = false) {
            video = null;
            if (max) { max.shrink(); max.button.hidden = true; }
            const b = el('button', { type: 'button', class: 'w-empty', disabled: !(ctx.editing && withPick) }, icon('film'), el('span', {}, text));
            if (withPick) b.addEventListener('click', choose);
            wrap.replaceChildren(b);
        }

        function player(src, lazy = false) {
            if (!video || video.dataset.src !== src) {
                // lazy: fremder Server – vor dem Abspielen keine Verbindung (preload none)
                video = el('video', { class: 'video-el no-drag', src, controls: true, preload: lazy ? 'none' : 'metadata', playsinline: true });
                video.dataset.src = src;
                wrap.replaceChildren(video);
                addFsButton();
            }
            video.loop = !!cfg.loop;
            video.muted = !!cfg.muted;
            video.style.objectFit = cfg.fit === 'cover' ? 'cover' : 'contain';
            if (cfg.autoplay && video.paused && isActive() && video.preload !== 'none') video.play().catch(() => {});
        }

        /** YouTube/Vimeo laden und abspielen (ersetzt den Platzhalter). */
        function openFrame(link) {
            portal = null;
            // Ton aus: Portale kennen dafür eigene Parameter; stumm klappt der automatische Start überall
            const mute = cfg.muted ? (link.kind === 'youtube' ? '&mute=1' : '&muted=1') : '';
            const frame = el('iframe', {
                class: 'video-frame', src: link.src + mute, title: cfg.title || `${link.label}-Video`,
                allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media',
                allowfullscreen: true,
                // YouTube verlangt einen Referrer (nur die Herkunft, keine Pfade)
                referrerpolicy: 'strict-origin-when-cross-origin',
                sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups',
            });
            wrap.replaceChildren(frame);
            addFsButton();
        }

        /** Platzhalter für YouTube/Vimeo – lädt das Portal erst beim Klick. */
        function placeholder(link) {
            video = null;
            if (max) { max.shrink(); max.button.hidden = true; }
            const editHint = cfg.autoplay ? 'Startet beim Präsentieren automatisch' : 'Wird beim Präsentieren per Klick geladen';
            const btn = el('button', { type: 'button', class: 'video-gate no-drag', disabled: ctx.editing },
                el('span', { class: 'video-gate-play' }, icon('play')),
                el('span', { class: 'video-gate-title' }, cfg.title || `${link.label}-Video`),
                el('span', { class: 'video-gate-hint' }, ctx.editing ? editHint : `Abspielen lädt das Video von ${link.kind === 'youtube' ? 'youtube-nocookie.com' : 'vimeo.com'}`));
            btn.addEventListener('click', () => openFrame(link));
            wrap.replaceChildren(btn);
            portal = link; // automatischer Start nur über enter(), nie beim Verlassen des Screens
        }

        // ---- Groß/Vollbild (siehe maximizer): Leertaste pausiert eigene Videos, solange es groß ist
        const max = maximizer(body, {
            onKey: (ev) => {
                if (ev.key !== ' ' || !video || (ev.target instanceof Element && ev.target.closest('button'))) return false;
                if (video.paused) video.play().catch(() => {}); else video.pause();
                return true;
            },
            onChange: (on) => wrap.classList.toggle('is-full', on),
        });
        max.button.hidden = true;
        body.append(max.button);

        /** Knopf einblenden, sobald etwas abspielbar ist (nicht im Editor). */
        function addFsButton() {
            max.button.hidden = !!ctx.editing;
        }

        function draw(force = false) {
            portal = null;
            if (cfg.source === 'link') {
                if (!cfg.url) { shown = ''; message(ctx.editing ? 'Link in den Einstellungen eintragen' : 'Kein Video'); return; }
                const link = parseVideoLink(cfg.url);
                const key = `link|${cfg.url}|${cfg.title}|${cfg.autoplay}|${cfg.muted}`;
                if (link.error) { shown = ''; message(link.error); return; }
                if (link.kind === 'direct') { shown = key; player(link.src, link.lazy); return; }
                if (shown === key && !force) { portal = wrap.querySelector('iframe') ? null : link; return; } // laufendes Portal-Video nicht neu laden
                shown = key;
                placeholder(link);
                return;
            }
            shown = '';
            if (!cfg.mediaId) { message(ctx.editing ? 'Video auswählen' : 'Kein Video', true); return; }
            player(`/media/${Number(cfg.mediaId)}`);
        }

        // Beim Verlassen des Screens: Portal-Video schließen (sonst läuft der Ton weiter)
        const onLeave = (ev) => {
            if (!ev.target.contains(body)) return;
            max.shrink();
            if (wrap.querySelector('iframe')) draw(true);
        };
        document.addEventListener('cn:screen-leave', onLeave);

        draw();
        return {
            update(c) { cfg = c; draw(); },
            /** Screen erscheint beim Präsentieren (auch vorab aufgebaute Screens): automatisch starten. */
            enter() {
                if (ctx.editing || !cfg.autoplay) return;
                if (portal) openFrame(portal);
                else if (video?.paused) video.play().catch(() => {});
            },
            destroy() {
                max.destroy();
                video?.pause();
                document.removeEventListener('cn:screen-leave', onLeave);
            },
        };
    },

    settings: () => {
        const linksAllowed = videoPortals().length > 0 || videoHosts().length > 0;
        const names = [...videoPortals().map((p) => ({ youtube: 'YouTube', vimeo: 'Vimeo', any_https: 'Direktlinks von allen https-Servern' })[p]), ...videoHosts()];
        return [
            { key: 'source', label: 'Quelle', type: 'segmented', options: [{ value: 'file', label: 'Eigene Datei' }, { value: 'link', label: 'Link' }] },
            {
                key: 'mediaId', type: 'custom', showIf: (c) => c.source !== 'link', render(node, current, set) {
                    const b = el('button', { type: 'button', class: 'btn' }, icon('film'), current.mediaId ? 'Anderes Video wählen …' : 'Video wählen …');
                    b.addEventListener('click', async () => {
                        const m = await pickMedia({ type: 'video', title: 'Video auswählen' });
                        if (m) set({ mediaId: m.id });
                    });
                    node.append(b);
                },
            },
            { key: 'url', label: 'Link zum Video', type: 'text', inputType: 'url', placeholder: 'YouTube-, Vimeo- oder Direktlink', showIf: (c) => c.source === 'link' },
            { key: 'title', label: 'Titel auf dem Platzhalter (optional)', type: 'text', showIf: (c) => c.source === 'link' },
            {
                type: 'hint', showIf: (c) => c.source === 'link',
                text: linksAllowed
                    ? `Freigegeben: ${names.join(', ')}. YouTube und Vimeo werden erst geladen, wenn du beim Präsentieren auf den Platzhalter tippst. Direktlinks (z. B. aus Clipo) spielen im eigenen Player.`
                    : 'Videos per Link sind auf diesem Server noch nicht freigegeben (Administration → Einstellungen → Videos per Link).',
            },
            { key: 'fit', label: 'Bild', type: 'segmented', options: [{ value: 'contain', label: 'Ganz zeigen' }, { value: 'cover', label: 'Ausfüllen' }], showIf: ownPlayer },
            { key: 'autoplay', label: 'Beim Präsentieren automatisch starten, wenn der Screen erscheint', type: 'checkbox', showIf: playable },
            {
                type: 'hint', showIf: (c) => c.autoplay && isPortal(c),
                text: 'YouTube bzw. Vimeo wird dann ohne Klick geladen, sobald der Screen erscheint (Verbindung zu youtube-nocookie.com bzw. vimeo.com).',
            },
            { key: 'muted', label: 'Ton aus', type: 'checkbox', showIf: playable },
            { type: 'hint', text: 'Automatischer Start klappt in manchen Browsern (z. B. Safari auf dem iPad) nur mit „Ton aus“.', showIf: (c) => c.autoplay && !c.muted },
            { key: 'loop', label: 'In Schleife abspielen', type: 'checkbox', showIf: ownPlayer },
        ];
    },

    thumb(c, r, config) {
        c.fillStyle = '#111';
        c.fillRect(r.x, r.y, r.w, r.h);
        const s = Math.min(r.w, r.h) * 0.22;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        c.fillStyle = config.source === 'link' && /youtu/.test(config.url ?? '') ? '#e53935' : '#fff';
        c.beginPath();
        c.moveTo(cx - s * 0.5, cy - s * 0.6);
        c.lineTo(cx + s * 0.7, cy);
        c.lineTo(cx - s * 0.5, cy + s * 0.6);
        c.closePath();
        c.fill();
    },
};
