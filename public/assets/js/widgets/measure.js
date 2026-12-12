// Messwerte: Wertetabelle und Diagramm (Punkte, optional verbunden) mit Ausgleichsgerade.
// Werte stehen in den Einstellungen („x; y“ pro Zeile, Komma oder Punkt als Dezimalzeichen).

import { el, icon } from '../core/ui.js';
import { formatNumber } from './units.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
};

/** Liest „x; y“, „x<Tab>y“ oder „x y“ pro Zeile. */
export function parsePoints(text) {
    const pts = [];
    for (const raw of String(text ?? '').split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        const parts = /[;\t]/.test(line) ? line.split(/[;\t]/) : line.split(/\s+/);
        if (parts.length < 2) continue;
        const x = Number(parts[0].trim().replace(',', '.'));
        const y = Number(parts[1].trim().replace(',', '.'));
        if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
    }
    return pts.slice(0, 200);
}

/** Ausgleichsgerade: 'origin' → y = m·x, 'linear' → y = m·x + b (kleinste Quadrate). */
export function fitLine(pts, mode) {
    if (pts.length < 2 && mode === 'linear') return null;
    if (mode === 'origin') {
        const sxx = pts.reduce((s, p) => s + p.x * p.x, 0);
        if (!sxx) return null;
        return { m: pts.reduce((s, p) => s + p.x * p.y, 0) / sxx, b: 0 };
    }
    if (mode === 'linear') {
        const n = pts.length;
        const mx = pts.reduce((s, p) => s + p.x, 0) / n;
        const my = pts.reduce((s, p) => s + p.y, 0) / n;
        const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
        if (!sxx) return null;
        const m = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
        return { m, b: my - m * mx };
    }
    return null;
}

/** „Schöne“ Achsenteilung. */
function niceTicks(min, max, count = 5) {
    if (min === max) { min -= 1; max += 1; }
    const raw = (max - min) / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) ?? 10 * mag;
    const lo = Math.floor(min / step) * step;
    const hi = Math.ceil(max / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
    return { lo, hi, ticks };
}

export default {
    type: 'measure',
    label: 'Messwerte',
    icon: 'chart-scatter',
    size: { w: 46, h: 50 },
    defaults: () => ({ title: 'Weg-Zeit-Messung', xLabel: 't in s', yLabel: 's in m', data: '0; 0\n1; 1,9\n2; 4,1\n3; 6,0\n4; 8,2\n5; 9,9', fit: 'origin', connect: false, table: true, fromZero: true }),

    render(body, config) {
        let cfg = config;
        let showFit = true;
        const svgBox = el('div', { class: 'ms-plot' });
        const tableBox = el('div', { class: 'ms-table' });
        const title = el('div', { class: 'ms-title' });
        const fitBtn = el('button', { type: 'button', class: 'w-chip ms-fitbtn' });
        const fitInfo = el('div', { class: 'ms-fit' });
        const root = el('div', { class: 'ms' }, title, el('div', { class: 'ms-main' }, svgBox, tableBox), el('div', { class: 'ms-foot' }, fitInfo, fitBtn));
        body.append(root);

        fitBtn.addEventListener('click', () => { showFit = !showFit; draw(); });

        function draw() {
            const pts = parsePoints(cfg.data);
            title.textContent = cfg.title || '';
            title.hidden = !cfg.title;
            root.classList.toggle('has-table', !!cfg.table);
            tableBox.hidden = !cfg.table;
            tableBox.replaceChildren(el('table', {},
                el('thead', {}, el('tr', {}, el('th', {}, cfg.xLabel || 'x'), el('th', {}, cfg.yLabel || 'y'))),
                el('tbody', {}, ...pts.map((p) => el('tr', {}, el('td', {}, formatNumber(p.x, 4)), el('td', {}, formatNumber(p.y, 4)))))));

            const fit = cfg.fit !== 'none' ? fitLine(pts, cfg.fit) : null;
            fitBtn.hidden = !fit;
            fitBtn.replaceChildren(icon(showFit ? 'eye-off' : 'eye'), showFit ? ' Gerade ausblenden' : ' Ausgleichsgerade');
            fitInfo.textContent = fit && showFit
                ? (cfg.fit === 'origin' ? `y = ${formatNumber(fit.m, 3)} · x` : `y = ${formatNumber(fit.m, 3)} · x ${fit.b < 0 ? '−' : '+'} ${formatNumber(Math.abs(fit.b), 3)}`)
                : '';

            const w = Math.max(80, svgBox.clientWidth);
            const h = Math.max(60, svgBox.clientHeight);
            const fs = Math.max(10, Math.min(w, h) * 0.055);
            const pad = { l: fs * 3.4, r: fs * 1.2, t: fs * 1.6, b: fs * 3 };
            const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: 'ms-svg', role: 'img', 'aria-label': cfg.title || 'Diagramm' });
            if (!pts.length) {
                svgBox.replaceChildren(el('div', { class: 'rn-empty' }, 'Messwerte in den Einstellungen eintragen'));
                return;
            }
            const xs = pts.map((p) => p.x);
            const ys = pts.map((p) => p.y);
            const X = niceTicks(cfg.fromZero ? Math.min(0, ...xs) : Math.min(...xs), Math.max(...xs));
            const Y = niceTicks(cfg.fromZero ? Math.min(0, ...ys) : Math.min(...ys), Math.max(...ys));
            const sx = (v) => pad.l + ((v - X.lo) / (X.hi - X.lo)) * (w - pad.l - pad.r);
            const sy = (v) => h - pad.b - ((v - Y.lo) / (Y.hi - Y.lo)) * (h - pad.t - pad.b);

            for (const t of X.ticks) {
                svg.append(svgEl('line', { x1: sx(t), x2: sx(t), y1: pad.t, y2: h - pad.b, class: 'ms-grid' }));
                const lbl = svgEl('text', { x: sx(t), y: h - pad.b + fs * 1.2, 'text-anchor': 'middle', class: 'ms-tick', 'font-size': fs });
                lbl.textContent = formatNumber(t, 4);
                svg.append(lbl);
            }
            for (const t of Y.ticks) {
                svg.append(svgEl('line', { x1: pad.l, x2: w - pad.r, y1: sy(t), y2: sy(t), class: 'ms-grid' }));
                if (t === 0 && X.lo === 0 && Y.lo === 0) continue; // die Null im Ursprung steht schon an der x-Achse
                const lbl = svgEl('text', { x: pad.l - fs * 0.4, y: sy(t) + fs * 0.35, 'text-anchor': 'end', class: 'ms-tick', 'font-size': fs });
                lbl.textContent = formatNumber(t, 4);
                svg.append(lbl);
            }
            // Achsen
            svg.append(svgEl('line', { x1: pad.l, x2: w - pad.r, y1: sy(Math.max(Y.lo, Math.min(Y.hi, 0))), y2: sy(Math.max(Y.lo, Math.min(Y.hi, 0))), class: 'ms-axis' }));
            svg.append(svgEl('line', { x1: sx(Math.max(X.lo, Math.min(X.hi, 0))), x2: sx(Math.max(X.lo, Math.min(X.hi, 0))), y1: pad.t, y2: h - pad.b, class: 'ms-axis' }));
            const xl = svgEl('text', { x: w - pad.r, y: h - fs * 0.5, 'text-anchor': 'end', class: 'ms-label', 'font-size': fs * 1.05 });
            xl.textContent = cfg.xLabel || 'x';
            const yl = svgEl('text', { x: pad.l, y: fs * 1.05, 'text-anchor': 'start', class: 'ms-label', 'font-size': fs * 1.05 });
            yl.textContent = cfg.yLabel || 'y';
            svg.append(xl, yl);

            if (cfg.connect && pts.length > 1) {
                const sorted = [...pts].sort((a, b) => a.x - b.x);
                svg.append(svgEl('polyline', { points: sorted.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' '), class: 'ms-line' }));
            }
            if (fit && showFit) {
                const clip = (v) => Math.max(Y.lo, Math.min(Y.hi, v));
                // Gerade nur im sichtbaren Bereich zeichnen
                let x1 = X.lo;
                let x2 = X.hi;
                if (fit.m !== 0) {
                    const xa = (Y.lo - fit.b) / fit.m;
                    const xb = (Y.hi - fit.b) / fit.m;
                    x1 = Math.max(X.lo, Math.min(xa, xb));
                    x2 = Math.min(X.hi, Math.max(xa, xb));
                }
                svg.append(svgEl('line', { x1: sx(x1), y1: sy(clip(fit.m * x1 + fit.b)), x2: sx(x2), y2: sy(clip(fit.m * x2 + fit.b)), class: 'ms-fitline' }));
            }
            const r = Math.max(3, fs * 0.38);
            for (const p of pts) {
                // Messpunkte als Kreuze (wie im Heft)
                svg.append(svgEl('path', { d: `M${sx(p.x) - r},${sy(p.y) - r}L${sx(p.x) + r},${sy(p.y) + r}M${sx(p.x) - r},${sy(p.y) + r}L${sx(p.x) + r},${sy(p.y) - r}`, class: 'ms-point' }));
            }
            svgBox.replaceChildren(svg);
        }

        const ro = new ResizeObserver(() => draw());
        ro.observe(svgBox);
        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() { ro.disconnect(); },
        };
    },

    settings: () => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        { key: 'xLabel', label: 'Rechtsachse (x), z. B. „t in s“', maxlength: 30 },
        { key: 'yLabel', label: 'Hochachse (y), z. B. „s in m“', maxlength: 30 },
        { key: 'data', label: 'Messwerte: „x; y“ pro Zeile', type: 'textarea', rows: 8, placeholder: '0; 0\n1; 2,1' },
        { type: 'hint', text: 'Aus einer Tabellenkalkulation kopierte Spalten funktionieren auch (Tab getrennt).' },
        { key: 'fit', label: 'Ausgleichsgerade', type: 'segmented', options: [{ value: 'none', label: 'Keine' }, { value: 'origin', label: 'Ursprungsgerade' }, { value: 'linear', label: 'Gerade' }] },
        { key: 'table', label: 'Wertetabelle daneben anzeigen', type: 'checkbox' },
        { key: 'connect', label: 'Punkte verbinden', type: 'checkbox' },
        { key: 'fromZero', label: 'Achsen bei 0 beginnen', type: 'checkbox' },
    ],

    thumb(c, r, config, colors) {
        const pts = parsePoints(config.data);
        if (!pts.length) return;
        const xs = pts.map((p) => p.x);
        const ys = pts.map((p) => p.y);
        const [x0, x1] = [Math.min(0, ...xs), Math.max(...xs) || 1];
        const [y0, y1] = [Math.min(0, ...ys), Math.max(...ys) || 1];
        const px = (v) => r.x + r.w * 0.12 + ((v - x0) / (x1 - x0 || 1)) * r.w * 0.78;
        const py = (v) => r.y + r.h * 0.88 - ((v - y0) / (y1 - y0 || 1)) * r.h * 0.72;
        c.strokeStyle = colors.muted;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(r.x + r.w * 0.12, r.y + r.h * 0.12);
        c.lineTo(r.x + r.w * 0.12, r.y + r.h * 0.88);
        c.lineTo(r.x + r.w * 0.92, r.y + r.h * 0.88);
        c.stroke();
        c.fillStyle = colors.accent;
        for (const p of pts) c.fillRect(px(p.x) - 1.5, py(p.y) - 1.5, 3, 3);
    },
};
