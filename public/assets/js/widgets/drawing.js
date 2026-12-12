// Zeichnung: Freihand mit Farben, Strichstärken, Radierer, Rückgängig; als PNG speicherbar.
// Im Editor Gezeichnetes wird im Screen gespeichert (Striche als Koordinaten 0–1000).
// Beim Präsentieren kommt Neues nur dazu und verschwindet beim Neuladen bzw. mit „Zurücksetzen“.

import { el, icon, toast } from '../core/ui.js';

const COLORS = ['#1d1d1d', '#ffffff', '#e53935', '#1e88e5', '#43a047', '#f9a825', '#8e24aa'];
const WIDTHS = [{ v: 4, label: 'Fein' }, { v: 10, label: 'Mittel' }, { v: 22, label: 'Dick' }];
const MAX_CHARS = 200000; // Platz im Screen (Gesamtgrenze 512 KB)

/** Striche kompakt: { c: Farbe, w: Breite (‰ der Breite), e: Radierer, p: "x,y x,y …" }. */
function parse(stroke) {
    const pts = String(stroke.p ?? '').split(' ').map((s) => s.split(',').map(Number)).filter((a) => a.length === 2 && a.every(Number.isFinite));
    return { c: stroke.c, w: stroke.w, e: !!stroke.e, pts };
}

export default {
    type: 'drawing',
    label: 'Zeichnung',
    icon: 'brush',
    size: { w: 44, h: 56 },
    defaults: () => ({ strokes: [], paper: 'transparent' }),

    render(body, config, ctx) {
        let cfg = config;
        let saved = (cfg.strokes ?? []).map(parse);
        let live = []; // beim Präsentieren dazugekommen
        let color = cfg.paper === 'dark' ? '#ffffff' : COLORS[0];
        let width = WIDTHS[1].v;
        let eraser = false;
        let current = null;

        const canvas = el('canvas', { class: 'draw-canvas no-drag' });
        const g = canvas.getContext('2d');
        const swatches = COLORS.map((c) => {
            const b = el('button', { type: 'button', class: 'draw-swatch', 'aria-label': `Farbe ${c}` });
            b.style.background = c;
            b.addEventListener('click', () => { color = c; eraser = false; syncTools(); });
            return b;
        });
        const widthBtns = WIDTHS.map((w) => {
            const b = el('button', { type: 'button', class: 'draw-width', 'aria-label': `Strich ${w.label}`, title: w.label }, el('span'));
            b.firstChild.style.width = b.firstChild.style.height = `${Math.max(4, w.v * 0.9)}px`;
            b.addEventListener('click', () => { width = w.v; syncTools(); });
            return b;
        });
        const eraserBtn = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Radierer', title: 'Radierer' }, icon('eraser'));
        const undoBtn = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Rückgängig', title: 'Rückgängig' }, icon('undo-2'));
        const clearBtn = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Alles löschen', title: ctx.editing ? 'Alles löschen' : 'Zurücksetzen' }, icon('trash-2'));
        const saveBtn = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Als Bild speichern', title: 'Als Bild speichern (PNG)' }, icon('file-down'));
        eraserBtn.addEventListener('click', () => { eraser = !eraser; syncTools(); });
        const tools = el('div', { class: 'draw-tools no-drag' }, ...swatches, el('span', { class: 'draw-sep' }), ...widthBtns, el('span', { class: 'draw-sep' }), eraserBtn, undoBtn, clearBtn, saveBtn);
        const wrap = el('div', { class: 'draw' }, canvas, tools);
        body.append(wrap);

        function syncTools() {
            swatches.forEach((b, i) => b.setAttribute('aria-pressed', String(!eraser && COLORS[i] === color)));
            widthBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(WIDTHS[i].v === width)));
            eraserBtn.setAttribute('aria-pressed', String(eraser));
            wrap.classList.toggle('is-erasing', eraser);
        }

        function paper() {
            wrap.dataset.paper = cfg.paper || 'transparent';
        }

        function resize() {
            const r = canvas.getBoundingClientRect();
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            const w = Math.max(1, Math.round(r.width * dpr));
            const h = Math.max(1, Math.round(r.height * dpr));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
            }
            redraw();
        }

        function strokePath(s) {
            const sx = canvas.width / 1000;
            const sy = canvas.height / 1000;
            g.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
            g.strokeStyle = s.c;
            g.fillStyle = s.c;
            g.lineWidth = (s.w / 1000) * canvas.width;
            g.lineCap = 'round';
            g.lineJoin = 'round';
            const [p0, ...rest] = s.pts;
            if (!p0) return;
            if (!rest.length) {
                g.beginPath();
                g.arc(p0[0] * sx, p0[1] * sy, g.lineWidth / 2, 0, Math.PI * 2);
                g.fill();
                return;
            }
            g.beginPath();
            g.moveTo(p0[0] * sx, p0[1] * sy);
            for (const p of rest) g.lineTo(p[0] * sx, p[1] * sy);
            g.stroke();
        }

        function redraw() {
            g.globalCompositeOperation = 'source-over';
            g.clearRect(0, 0, canvas.width, canvas.height);
            [...saved, ...live].forEach(strokePath);
            if (current) strokePath(current);
            g.globalCompositeOperation = 'source-over';
        }

        function point(ev) {
            const r = canvas.getBoundingClientRect();
            return [Math.round(((ev.clientX - r.left) / r.width) * 1000), Math.round(((ev.clientY - r.top) / r.height) * 1000)];
        }

        canvas.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            canvas.setPointerCapture(ev.pointerId);
            // Strichbreite in ‰ der Widgetbreite (Bezug: 600 px), damit sie bei jeder Größe gleich wirkt
            const w = Math.round(((eraser ? width * 2.5 : width) / 600) * 1000);
            current = { c: color, w: Math.max(2, Math.min(120, w)), e: eraser, pts: [point(ev)] };
            redraw();
        });
        canvas.addEventListener('pointermove', (ev) => {
            if (!current) return;
            const p = point(ev);
            const last = current.pts[current.pts.length - 1];
            if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) < 3) return; // Punkte ausdünnen
            current.pts.push(p);
            redraw();
        });
        const end = () => {
            if (!current) return;
            if (ctx.editing) saved.push(current); else live.push(current);
            current = null;
            redraw();
            if (ctx.editing) persist();
        };
        canvas.addEventListener('pointerup', end);
        canvas.addEventListener('pointercancel', end);

        function persist() {
            const strokes = saved.map((s) => ({ c: s.c, w: s.w, ...(s.e ? { e: 1 } : {}), p: s.pts.map((p) => p.join(',')).join(' ') }));
            if (JSON.stringify(strokes).length > MAX_CHARS) {
                toast('Die Zeichnung ist zu groß zum Speichern. Lösche ein paar Striche oder speichere sie als Bild.', 'error');
                return;
            }
            ctx.updateConfig({ strokes });
        }

        undoBtn.addEventListener('click', () => {
            if (live.length) live.pop();
            else if (ctx.editing && saved.length) { saved.pop(); persist(); }
            redraw();
        });
        clearBtn.addEventListener('click', () => {
            live = [];
            if (ctx.editing) { saved = []; persist(); }
            redraw();
        });
        saveBtn.addEventListener('click', () => {
            // Auf Papierfarbe exportieren (sonst durchsichtig)
            const out = document.createElement('canvas');
            out.width = canvas.width;
            out.height = canvas.height;
            const o = out.getContext('2d');
            const bg = { white: '#ffffff', dark: '#1f3a32', grid: '#ffffff' }[cfg.paper];
            if (bg) { o.fillStyle = bg; o.fillRect(0, 0, out.width, out.height); }
            o.drawImage(canvas, 0, 0);
            out.toBlob((blob) => {
                if (!blob) return;
                const a = el('a', { href: URL.createObjectURL(blob), download: `Zeichnung-${new Date().toISOString().slice(0, 10)}.png` });
                document.body.append(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            }, 'image/png');
        });

        const ro = new ResizeObserver(resize);
        ro.observe(canvas);
        paper();
        syncTools();

        return {
            update(c) {
                cfg = c;
                if (!current) saved = (cfg.strokes ?? []).map(parse);
                paper();
                redraw();
            },
            destroy() { ro.disconnect(); },
        };
    },

    settings: () => [
        { key: 'paper', label: 'Papier', type: 'segmented', options: [{ value: 'transparent', label: 'Durchsichtig' }, { value: 'white', label: 'Weiß' }, { value: 'grid', label: 'Kariert' }, { value: 'dark', label: 'Tafel' }] },
        { type: 'hint', text: 'Was du im Editor zeichnest, wird gespeichert. Beim Präsentieren Gezeichnetes kommt nur dazu – „Löschen“ setzt auf den gespeicherten Stand zurück. Der Knopf mit dem Pfeil speichert die Zeichnung als PNG-Bild.' },
    ],

    thumb(c, r, config) {
        for (const s of (config.strokes ?? []).slice(0, 300).map(parse)) {
            if (s.e || s.pts.length < 2) continue;
            c.strokeStyle = s.c;
            c.lineWidth = Math.max(1, (s.w / 1000) * r.w);
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(r.x + (s.pts[0][0] / 1000) * r.w, r.y + (s.pts[0][1] / 1000) * r.h);
            for (const p of s.pts.slice(1)) c.lineTo(r.x + (p[0] / 1000) * r.w, r.y + (p[1] / 1000) * r.h);
            c.stroke();
        }
    },
};
