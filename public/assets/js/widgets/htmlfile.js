// HTML-Datei: eine hochgeladene, einzelne HTML-Seite (z. B. ein heruntergeladenes Claude-Artefakt).
// Läuft doppelt abgeschottet: iframe-sandbox ohne allow-same-origin und CSP „sandbox“ vom Server
// (MediaService::htmlSandboxCsp) – kein Zugriff auf Sitzung, Daten oder API von ChalkNorris.

import { el, icon } from '../core/ui.js';
import { maximizer, pickMedia } from './common.js';

const externalAllowed = () => document.querySelector('meta[name="cn-html-external"]')?.content === '1';

export default {
    type: 'htmlfile',
    label: 'HTML-Datei',
    icon: 'file-code',
    size: { w: 60, h: 70 },
    defaults: () => ({ mediaId: null, name: '' }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('div', { class: 'embed-w htmlfile-w' });
        body.append(wrap);
        let shown = null;
        // Vollbild beim Präsentieren (CSS-Vergrößerung auf die Tafel, siehe maximizer); Scrollen bleibt in der Seite
        const max = ctx.editing ? null : maximizer(body);
        if (max) { max.button.hidden = true; body.append(max.button); }

        async function choose() {
            const m = await pickMedia({ type: 'html', title: 'HTML-Datei auswählen' });
            if (m) {
                cfg = { ...cfg, mediaId: m.id, name: m.original_name }; // updateConfig ruft update() nicht für das eigene Widget auf
                ctx.updateConfig({ mediaId: m.id, name: m.original_name });
                draw();
            }
        }

        function draw(force = false) {
            if (!cfg.mediaId) {
                shown = null;
                if (max) { max.shrink(); max.button.hidden = true; }
                const b = el('button', { type: 'button', class: 'w-empty', disabled: !ctx.editing }, icon('file-code'),
                    el('span', {}, ctx.editing ? 'HTML-Datei auswählen (z. B. Claude-Artefakt)' : 'Keine Datei'));
                b.addEventListener('click', choose);
                wrap.replaceChildren(b);
                return;
            }
            const src = `/media/${Number(cfg.mediaId)}`;
            if (shown === src && !force) return;
            shown = src;
            const frame = el('iframe', {
                class: 'embed-frame', src, title: cfg.name || 'HTML-Datei', loading: 'lazy', referrerpolicy: 'no-referrer',
                sandbox: 'allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock',
                allow: 'fullscreen',
            });
            // Im Editor nicht bedienbar, damit Ziehen und Auswählen funktionieren
            if (ctx.editing) frame.classList.add('is-inert');
            wrap.replaceChildren(frame);
            if (max) max.button.hidden = false;
        }

        // Beim Verlassen des Screens neu laden (stoppt Ton/Animationen, beginnt beim nächsten Mal von vorn)
        const onLeave = (ev) => {
            if (!ev.target.contains(body)) return;
            max?.shrink();
            if (shown) draw(true);
        };
        document.addEventListener('cn:screen-leave', onLeave);

        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() { max?.destroy(); document.removeEventListener('cn:screen-leave', onLeave); },
        };
    },

    settings: () => [
        {
            key: 'mediaId', type: 'custom', render(node, current, set) {
                const b = el('button', { type: 'button', class: 'btn' }, icon('file-code'), current.mediaId ? 'Andere Datei wählen …' : 'HTML-Datei wählen …');
                b.addEventListener('click', async () => {
                    const m = await pickMedia({ type: 'html', title: 'HTML-Datei auswählen' });
                    if (m) set({ mediaId: m.id, name: m.original_name });
                });
                node.append(b, current.name ? el('small', { class: 'hint' }, ` ${current.name}`) : '');
            },
        },
        {
            type: 'hint',
            text: 'Claude-Artefakt: im Artefakt-Fenster „Herunterladen“ wählen und die .html-Datei hier hochladen. '
                + 'Die Datei läuft abgeschottet und kann keine Daten von ChalkNorris lesen oder senden. '
                + (externalAllowed()
                    ? 'Bibliotheken aus dem Internet (CDN) darf sie nachladen.'
                    : 'Bibliotheken aus dem Internet (z. B. React, Tailwind aus einem CDN) sind auf diesem Server gesperrt – solche Dateien bleiben leer. Die Administration kann sie freigeben; oder bitte Claude um eine Version „ohne externe Bibliotheken, alles in einer Datei“.'),
        },
    ],

    thumb(c, r, config, colors) {
        c.strokeStyle = colors.fg;
        c.lineWidth = Math.max(1, r.w * 0.012);
        c.strokeRect(r.x + r.w * 0.1, r.y + r.h * 0.15, r.w * 0.8, r.h * 0.7);
        c.fillStyle = colors.accent;
        c.font = `${Math.round(r.h * 0.28)}px sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('</>', r.x + r.w / 2, r.y + r.h / 2);
    },
};
