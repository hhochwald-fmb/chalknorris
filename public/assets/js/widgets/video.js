// Video: eigene Datei aus der Mediathek oder ein Link.
// Links: YouTube (youtube-nocookie) und Vimeo (dnt) – nur wenn der Admin sie erlaubt, und erst nach einem
// Klick auf den Platzhalter (vorher keine Verbindung zum Anbieter, auch keine Vorschaubilder).
// Direktlinks (MP4/WebM) von freigegebenen eigenen Servern wie Clipo spielen im eigenen Player.

import { el, icon } from '../core/ui.js';
import { pickMedia } from './common.js';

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
            if (!ctx.editing && cfg.autoplay && video.paused && body.closest('.is-active') && video.preload !== 'none') video.play().catch(() => {});
        }

        /** Platzhalter für YouTube/Vimeo – lädt das Portal erst beim Klick. */
        function placeholder(link) {
            video = null;
            const btn = el('button', { type: 'button', class: 'video-gate no-drag', disabled: ctx.editing },
                el('span', { class: 'video-gate-play' }, icon('play')),
                el('span', { class: 'video-gate-title' }, cfg.title || `${link.label}-Video`),
                el('span', { class: 'video-gate-hint' }, ctx.editing ? 'Wird beim Präsentieren per Klick geladen' : `Abspielen lädt das Video von ${link.kind === 'youtube' ? 'youtube-nocookie.com' : 'vimeo.com'}`));
            btn.addEventListener('click', () => {
                const frame = el('iframe', {
                    class: 'video-frame', src: link.src, title: cfg.title || `${link.label}-Video`,
                    allow: 'autoplay; fullscreen; picture-in-picture; encrypted-media',
                    allowfullscreen: true,
                    // YouTube verlangt einen Referrer (nur die Herkunft, keine Pfade)
                    referrerpolicy: 'strict-origin-when-cross-origin',
                    sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups',
                });
                wrap.replaceChildren(frame);
                addFsButton();
            });
            wrap.replaceChildren(btn);
        }

        // ---- Groß/Vollbild: dasselbe Element wird nur größer dargestellt – kein Neuladen, Wiedergabe und
        // Steuerung (Pause, Lautstärke, Position) bleiben erhalten, auch bei YouTube/Vimeo.
        // Zuverlässig in jedem Browser: das Widget füllt die ganze Tafel (CSS). Zusätzlich wird echtes
        // Browser-Vollbild versucht; lehnt der Browser ab (z. B. Safari), bleibt es bei der Tafelgröße.
        const fsEl = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
        const widgetNode = () => body.closest('.widget');
        let big = false;
        let nativeFull = false; // wir haben das Browser-Vollbild angefordert
        const fsBtn = el('button', { type: 'button', class: 'video-fs no-drag' });
        function setFsButton() {
            fsBtn.replaceChildren(icon(big ? 'minimize' : 'maximize'));
            fsBtn.setAttribute('aria-label', big ? 'Verkleinern' : 'Vollbild');
            fsBtn.title = big ? 'Verkleinern (Esc)' : 'Vollbild';
        }
        function setBig(on) {
            big = on;
            widgetNode()?.classList.toggle('is-maximized', on);
            document.body.classList.toggle('has-maximized', !!document.querySelector('.widget.is-maximized'));
            wrap.classList.toggle('is-full', on);
            setFsButton();
            if (on) wrap.focus({ preventScroll: true }); // Leertaste soll nicht den Knopf auslösen
        }
        function enlarge() {
            setBig(true);
            // Nur wenn die Seite noch nicht im Vollbild ist: sonst reicht die volle Tafel
            if (fsEl()) return;
            const root = document.documentElement;
            const req = root.requestFullscreen ?? root.webkitRequestFullscreen;
            if (!req) return;
            nativeFull = true;
            try {
                const r = req.call(root);
                r?.catch?.(() => { nativeFull = false; });
            } catch { nativeFull = false; }
        }
        function shrink() {
            setBig(false);
            if (nativeFull && fsEl()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
            nativeFull = false;
        }
        const toggleFull = () => (big ? shrink() : enlarge());
        fsBtn.addEventListener('click', (ev) => { ev.stopPropagation(); toggleFull(); });
        // Browser-Vollbild per Esc beendet → auch wieder klein
        const onFsChange = () => { if (big && nativeFull && !fsEl()) { nativeFull = false; setBig(false); } };
        document.addEventListener('fullscreenchange', onFsChange);
        document.addEventListener('webkitfullscreenchange', onFsChange);
        // Esc verkleinert, Leertaste pausiert eigene Videos (die Präsentation blättert solange nicht)
        const onKey = (ev) => {
            if (!big) return;
            if (ev.key === 'Escape') { ev.preventDefault(); shrink(); }
            else if (ev.key === ' ' && video && !(ev.target instanceof Element && ev.target.closest('button, input'))) {
                ev.preventDefault();
                if (video.paused) video.play().catch(() => {}); else video.pause();
            }
        };
        document.addEventListener('keydown', onKey, true);
        wrap.tabIndex = -1;

        /** Knopf einblenden, sobald etwas abspielbar ist (nicht im Editor). */
        function addFsButton() {
            if (ctx.editing) return;
            setFsButton();
            wrap.append(fsBtn);
        }

        function draw(force = false) {
            if (cfg.source === 'link') {
                if (!cfg.url) { shown = ''; message(ctx.editing ? 'Link in den Einstellungen eintragen' : 'Kein Video'); return; }
                const link = parseVideoLink(cfg.url);
                const key = `link|${cfg.url}|${cfg.title}`;
                if (link.error) { shown = ''; message(link.error); return; }
                if (link.kind === 'direct') { shown = key; player(link.src, link.lazy); return; }
                if (shown === key && !force) return; // laufendes Portal-Video nicht neu laden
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
            if (big) shrink();
            if (wrap.querySelector('iframe')) draw(true);
        };
        document.addEventListener('cn:screen-leave', onLeave);

        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() {
                if (big) shrink();
                video?.pause();
                document.removeEventListener('keydown', onKey, true);
                document.removeEventListener('cn:screen-leave', onLeave);
                document.removeEventListener('fullscreenchange', onFsChange);
                document.removeEventListener('webkitfullscreenchange', onFsChange);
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
            { key: 'fit', label: 'Bild', type: 'segmented', options: [{ value: 'contain', label: 'Ganz zeigen' }, { value: 'cover', label: 'Ausfüllen' }], showIf: (c) => c.source !== 'link' || parseVideoLink(c.url).kind === 'direct' },
            { key: 'autoplay', label: 'Beim Präsentieren automatisch starten', type: 'checkbox', showIf: (c) => c.source !== 'link' || parseVideoLink(c.url).kind === 'direct' },
            { key: 'muted', label: 'Ton aus', type: 'checkbox', hint: 'Automatischer Start klappt in vielen Browsern nur ohne Ton.', showIf: (c) => c.source !== 'link' || parseVideoLink(c.url).kind === 'direct' },
            { key: 'loop', label: 'In Schleife abspielen', type: 'checkbox', showIf: (c) => c.source !== 'link' || parseVideoLink(c.url).kind === 'direct' },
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
