// PDF: seitenweise Anzeige über das lokal abgelegte PDF.js (public/assets/vendor/pdfjs, Legacy-Build:
// läuft auch in älteren Browsern auf Tafeln/iPads und über http im Schulnetz).
// Im Editor legt das Blättern die Startseite fest, beim Präsentieren blättert man frei.

import { el, icon } from '../core/ui.js';
import { maximizer, pickMedia } from './common.js';

const VENDOR = new URL('../../vendor/pdfjs/', import.meta.url);
let lib = null;
const docs = new Map(); // mediaId → Promise<PDFDocumentProxy>

async function pdfjs() {
    if (!lib) {
        lib = import(new URL('pdf.min.mjs', VENDOR).href).then((m) => {
            m.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', VENDOR).href;
            return m;
        });
    }
    return lib;
}

function loadDoc(mediaId) {
    if (!docs.has(mediaId)) {
        docs.set(mediaId, pdfjs().then((m) => m.getDocument({
            url: `/media/${Number(mediaId)}`,
            standardFontDataUrl: new URL('standard_fonts/', VENDOR).href,
            cMapUrl: new URL('cmaps/', VENDOR).href,
            cMapPacked: true,
            wasmUrl: new URL('wasm/', VENDOR).href,
            isEvalSupported: false,
            enableXfa: false,
            withCredentials: true,
        }).promise).catch((err) => { docs.delete(mediaId); throw err; }));
    }
    return docs.get(mediaId);
}

export default {
    type: 'pdf',
    label: 'PDF',
    icon: 'file-text',
    size: { w: 40, h: 76 },
    defaults: () => ({ mediaId: null, page: 1, fit: 'page' }),

    render(body, config, ctx) {
        let cfg = config;
        let page = cfg.page || 1;
        let pages = 0;
        let task = null;
        let resizeTimer = 0;
        let failed = null; // Ladefehler: Meldung bleibt stehen, kein erneutes Zeichnen per Größenänderung

        const canvas = el('canvas', { class: 'pdf-canvas' });
        const view = el('div', { class: 'pdf-view' }, canvas);
        const info = el('span', { class: 'pdf-info' });
        const prev = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Vorherige Seite', title: 'Vorherige Seite' }, icon('chevron-left'));
        const next = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Nächste Seite', title: 'Nächste Seite' }, icon('chevron-right'));
        const bar = el('div', { class: 'pdf-bar' }, prev, info, next);
        const wrap = el('div', { class: 'pdf' }, view, bar);
        body.append(wrap);

        function empty(text) {
            const b = el('button', { type: 'button', class: 'w-empty', disabled: !ctx.editing }, icon('file-text'), el('span', {}, text));
            b.addEventListener('click', choose);
            wrap.replaceChildren(b);
        }

        async function choose() {
            const m = await pickMedia({ type: 'pdf', title: 'PDF auswählen' });
            if (m) {
                // updateConfig meldet die Änderung nur nach außen – eigenen Stand selbst setzen
                cfg = { ...cfg, mediaId: m.id, page: 1 };
                page = 1;
                failed = null;
                ctx.updateConfig({ mediaId: m.id, page: 1 });
                draw();
            }
        }

        async function draw() {
            if (!cfg.mediaId) {
                empty(ctx.editing ? 'PDF auswählen' : 'Kein PDF');
                return;
            }
            if (failed === cfg.mediaId) return;
            let doc;
            try {
                doc = await loadDoc(cfg.mediaId);
            } catch (err) {
                failed = cfg.mediaId;
                console.warn('PDF konnte nicht geladen werden:', err);
                const reason = err?.name === 'PasswordException' ? 'Das PDF ist passwortgeschützt.'
                    : err?.name === 'InvalidPDFException' ? 'Die Datei ist kein gültiges PDF.'
                        : `Der Browser konnte das PDF nicht öffnen (${err?.message || err}).`;
                empty(`PDF konnte nicht geladen werden. ${reason}`);
                return;
            }
            if (!wrap.contains(view)) wrap.replaceChildren(view, bar);
            pages = doc.numPages;
            page = Math.min(Math.max(1, page), pages);
            info.textContent = `${page} / ${pages}`;
            prev.disabled = page <= 1;
            next.disabled = page >= pages;
            bar.hidden = pages <= 1;
            const p = await doc.getPage(page);
            const w = view.clientWidth;
            const h = view.clientHeight;
            if (!w || !h) return;
            const base = p.getViewport({ scale: 1 });
            const scale = cfg.fit === 'width' ? w / base.width : Math.min(w / base.width, h / base.height);
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            const vp = p.getViewport({ scale: scale * dpr });
            task?.cancel();
            canvas.width = Math.floor(vp.width);
            canvas.height = Math.floor(vp.height);
            canvas.style.width = `${Math.floor(vp.width / dpr)}px`;
            canvas.style.height = `${Math.floor(vp.height / dpr)}px`;
            task = p.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp });
            try { await task.promise; } catch { /* abgebrochen */ }
        }

        function go(delta) {
            page = Math.min(Math.max(1, page + delta), pages || 1);
            view.scrollTop = 0;
            if (ctx.editing) ctx.updateConfig({ page });
            draw();
        }

        // Vollbild beim Präsentieren: Pfeiltasten/Bild ↑↓/Leertaste blättern im PDF, solange es groß ist
        const max = ctx.editing ? null : maximizer(body, {
            onKey: (ev) => {
                if (ev.target instanceof Element && ev.target.closest('button')) return false;
                if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(ev.key)) { go(1); return true; }
                if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(ev.key)) { go(-1); return true; }
                return false;
            },
        });
        if (max) body.append(max.button);

        prev.addEventListener('click', () => go(-1));
        next.addEventListener('click', () => go(1));
        const ro = new ResizeObserver(() => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(draw, 150);
        });
        ro.observe(view);
        draw();

        return {
            update(c) {
                const changed = c.mediaId !== cfg.mediaId;
                cfg = c;
                if (changed) { page = cfg.page || 1; failed = null; }
                draw();
            },
            destroy() { max?.destroy(); ro.disconnect(); task?.cancel(); clearTimeout(resizeTimer); },
        };
    },

    settings: () => [
        {
            key: 'mediaId', type: 'custom', render(node, current, set) {
                const b = el('button', { type: 'button', class: 'btn' }, icon('file-text'), current.mediaId ? 'Anderes PDF wählen …' : 'PDF wählen …');
                b.addEventListener('click', async () => {
                    const m = await pickMedia({ type: 'pdf', title: 'PDF auswählen' });
                    if (m) set({ mediaId: m.id, page: 1 });
                });
                node.append(b);
            },
        },
        { key: 'fit', label: 'Größe', type: 'segmented', options: [{ value: 'page', label: 'Ganze Seite' }, { value: 'width', label: 'Seitenbreite (scrollen)' }] },
        { type: 'hint', text: 'Die Seite, die im Editor zu sehen ist, ist die Startseite beim Präsentieren.' },
    ],

    thumb(c, r) {
        const w = Math.min(r.w * 0.6, r.h * 0.6);
        const h = w * 1.41;
        const x = r.x + (r.w - w) / 2;
        const y = r.y + (r.h - Math.min(h, r.h * 0.9)) / 2;
        c.fillStyle = '#fff';
        c.fillRect(x, y, w, Math.min(h, r.h * 0.9));
        c.fillStyle = '#c62828';
        c.fillRect(x + w * 0.15, y + w * 0.15, w * 0.4, w * 0.1);
        c.fillStyle = '#bbb';
        for (let i = 0; i < 5; i++) c.fillRect(x + w * 0.15, y + w * (0.4 + i * 0.16), w * 0.7, w * 0.05);
    },
};
