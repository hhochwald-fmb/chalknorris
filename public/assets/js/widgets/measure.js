// Diagramm: Messwerte (Tabelle, direkt im Widget eingebbar) und/oder Funktionsgraphen (y = 2x^2 + 2).
// Achsenbeschriftung und Skalierung frei wählbar. Beim Präsentieren eingegebene Werte bleiben auf diesem
// Gerät gespeichert (localStorage) – wie bei der Anzeigetafel; im Editor landen sie in der Konfiguration.

import { el, icon } from '../core/ui.js';
import { compile } from '../core/expr.js';
import { formatNumber } from './units.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
};
const FN_COLORS = ['#1565c0', '#7b1fa2', '#e8710a'];
const MAX_FUNCS = 3;
const LIVE_KEYS = ['data', 'functions', 'xLabel', 'yLabel', 'scale', 'xMin', 'xMax', 'xStep', 'yMin', 'yMax', 'yStep'];

const num = (s) => {
    const v = Number(String(s ?? '').trim().replace(/\s/g, '').replace(',', '.'));
    return String(s ?? '').trim() === '' ? NaN : v;
};

/** Liest „x; y“, „x<Tab>y“ oder „x y“ pro Zeile → Zeilen als Text (für die Tabelle). */
export function parseRows(text) {
    const rows = [];
    for (const raw of String(text ?? '').split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        const parts = /[;\t]/.test(line) ? line.split(/[;\t]/) : line.split(/\s+/);
        rows.push({ x: (parts[0] ?? '').trim(), y: (parts[1] ?? '').trim() });
    }
    return rows.slice(0, 200);
}
export function parsePoints(text) {
    return parseRows(text).map((r) => ({ x: num(r.x), y: num(r.y) })).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
}
const rowsToData = (rows) => rows.filter((r) => r.x !== '' || r.y !== '').map((r) => `${r.x}; ${r.y}`).join('\n');
const functionsOf = (cfg) => String(cfg.functions ?? '').split('\n').map((f) => f.trim()).filter(Boolean).slice(0, MAX_FUNCS);

/** Ausgleichsgerade: 'origin' → y = m·x, 'linear' → y = m·x + b (kleinste Quadrate). */
export function fitLine(pts, mode) {
    if (mode === 'origin') {
        const sxx = pts.reduce((s, p) => s + p.x * p.x, 0);
        return sxx ? { m: pts.reduce((s, p) => s + p.x * p.y, 0) / sxx, b: 0 } : null;
    }
    if (mode === 'linear' && pts.length >= 2) {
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
function niceTicks(min, max, count = 6) {
    if (!(max > min)) { min -= 1; max += 1; }
    const raw = (max - min) / count;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= raw) ?? 10 * mag;
    return ticksFrom(Math.floor(min / step + 1e-9) * step, Math.ceil(max / step - 1e-9) * step, step);
}
function ticksFrom(lo, hi, step) {
    const ticks = [];
    for (let v = lo; v <= hi + step / 1000; v += step) ticks.push(Number(v.toPrecision(12)));
    return { lo, hi, ticks };
}
/** Manuelle Skala, falls sinnvoll (sonst null → automatisch). */
function manualTicks(min, max, step) {
    const lo = num(min);
    const hi = num(max);
    let st = num(step);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return null;
    if (!(st > 0) || (hi - lo) / st > 60) st = niceTicks(lo, hi).ticks[1] - niceTicks(lo, hi).ticks[0];
    const t = ticksFrom(lo, hi, st);
    t.lo = lo;
    t.hi = hi;
    return t;
}

export default {
    type: 'measure',
    label: 'Diagramm',
    icon: 'chart-scatter',
    size: { w: 52, h: 58 },
    defaults: () => ({
        title: 'Weg-Zeit-Messung', mode: 'data', xLabel: 't in s', yLabel: 's in m',
        data: '0; 0\n1; 1,9\n2; 4,1\n3; 6,0\n4; 8,2\n5; 9,9', functions: '',
        fit: 'origin', connect: false, table: true, fromZero: true, live: true,
        scale: 'auto', xMin: '', xMax: '', xStep: '', yMin: '', yMax: '', yStep: '',
    }),

    render(body, config, ctx) {
        let cfg = config;
        const storeKey = `cn.chart.${ctx.uid}`;
        let local = {};
        if (!ctx.editing) {
            try { local = JSON.parse(localStorage.getItem(storeKey) ?? '{}') ?? {}; } catch { local = {}; }
        }
        let showFit = true;
        let axesOpen = false;
        const S = () => ({ ...cfg, ...local }); // aktueller Stand inkl. Eingaben beim Präsentieren

        const title = el('div', { class: 'ms-title' });
        const plot = el('div', { class: 'ms-plot' });
        const side = el('div', { class: 'ms-side no-drag' });
        const fnBox = el('div', { class: 'ms-fns no-drag' });
        const fitInfo = el('div', { class: 'ms-fit' });
        const chips = el('div', { class: 'ms-chips no-drag' });
        const axes = el('div', { class: 'ms-axes no-drag', hidden: true });
        const root = el('div', { class: 'ms' }, title, el('div', { class: 'ms-main' }, plot, side), fnBox, el('div', { class: 'ms-foot' }, fitInfo, chips), axes);
        body.append(root);
        root.addEventListener('keydown', (ev) => { if (ev.target.matches('input')) ev.stopPropagation(); });

        /** Änderung aus dem Widget: im Editor in die Konfiguration, beim Präsentieren lokal. */
        function setLive(patch) {
            if (ctx.editing) {
                cfg = { ...cfg, ...patch };
                ctx.updateConfig(patch, { coalesce: 'chart' });
            } else {
                local = { ...local, ...patch };
                try { localStorage.setItem(storeKey, JSON.stringify(local)); } catch { /* voll */ }
            }
        }
        const editable = () => ctx.editing || S().live !== false;
        const showsTable = () => S().mode !== 'function' && S().table !== false;
        const showsFns = () => S().mode !== 'data';

        // ---------- Tabelle ----------
        let rows = [];
        function renderTable(focus = null) {
            const s = S();
            side.hidden = !showsTable();
            if (side.hidden) return;
            rows = parseRows(s.data);
            const ro = !editable();
            const head = (key, ph) => {
                const inp = el('input', { class: 'ms-hin', value: s[key] ?? '', placeholder: ph, 'aria-label': key === 'xLabel' ? 'Rechtsachse' : 'Hochachse', readonly: ro, maxlength: 30 });
                inp.addEventListener('input', () => { setLive({ [key]: inp.value }); drawPlot(); });
                return el('th', {}, inp);
            };
            const cell = (r, i, key) => {
                const inp = el('input', { class: 'ms-cin', value: r[key], inputmode: 'decimal', readonly: ro, 'aria-label': `${key} Zeile ${i + 1}`, dataset: { row: i, col: key } });
                inp.addEventListener('input', () => {
                    const isNew = i === rows.length;
                    if (isNew) rows.push({ x: '', y: '' });
                    rows[i][key] = inp.value.trim();
                    setLive({ data: rowsToData(rows) });
                    drawPlot();
                    if (isNew) renderTable({ row: i, col: key });
                });
                inp.addEventListener('keydown', (ev) => {
                    if (ev.key !== 'Enter') return;
                    ev.preventDefault();
                    const next = key === 'x' ? { row: i, col: 'y' } : { row: i + 1, col: 'x' };
                    side.querySelector(`[data-row="${next.row}"][data-col="${next.col}"]`)?.focus();
                });
                return el('td', {}, inp);
            };
            const body2 = rows.map((r, i) => {
                const del = el('button', { type: 'button', class: 'ms-del', 'aria-label': `Zeile ${i + 1} löschen`, title: 'Zeile löschen', hidden: ro }, icon('x'));
                del.addEventListener('click', () => {
                    rows.splice(i, 1);
                    setLive({ data: rowsToData(rows) });
                    renderTable();
                    drawPlot();
                });
                return el('tr', {}, cell(r, i, 'x'), cell(r, i, 'y'), el('td', { class: 'ms-dcell' }, del));
            });
            if (!ro && rows.length < 200) {
                const empty = { x: '', y: '' };
                body2.push(el('tr', { class: 'ms-newrow' }, cell(empty, rows.length, 'x'), cell(empty, rows.length, 'y'), el('td', { class: 'ms-dcell' })));
            }
            side.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, head('xLabel', 'x'), head('yLabel', 'y'), el('th', {}))), el('tbody', {}, ...body2)));
            if (focus) {
                const inp = side.querySelector(`[data-row="${focus.row}"][data-col="${focus.col}"]`);
                if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
            }
        }

        // ---------- Funktionen ----------
        function renderFns() {
            fnBox.hidden = !showsFns();
            if (fnBox.hidden) return;
            const fns = functionsOf(S());
            const list = editable() && fns.length < MAX_FUNCS ? [...fns, ''] : fns;
            fnBox.replaceChildren(...list.map((f, i) => {
                const inp = el('input', { class: 'ms-fin', value: f, placeholder: i === 0 ? 'z. B. 2x^2 + 2' : 'weitere Funktion', readonly: !editable(), 'aria-label': `Funktion ${i + 1}`, spellcheck: 'false' });
                const err = el('span', { class: 'ms-ferr' });
                const check = () => {
                    try { if (inp.value.trim()) compile(inp.value); err.textContent = ''; inp.classList.remove('is-bad'); }
                    catch (e) { err.textContent = e.message; inp.classList.add('is-bad'); }
                };
                inp.addEventListener('input', () => {
                    const all = [...fnBox.querySelectorAll('.ms-fin')].map((x) => x.value.trim());
                    setLive({ functions: all.filter(Boolean).join('\n') });
                    check();
                    drawPlot();
                });
                inp.addEventListener('change', () => renderFns());
                check();
                const dot = el('span', { class: 'ms-fdot' });
                dot.style.background = FN_COLORS[i];
                return el('label', { class: 'ms-frow' }, dot, el('span', { class: 'ms-fy' }, 'y ='), inp, err);
            }));
        }

        // ---------- Achsen-Einstellungen im Widget ----------
        function renderAxes() {
            axes.hidden = !axesOpen;
            if (!axesOpen) return;
            const s = S();
            const field = (key, label) => {
                const inp = el('input', { value: s[key] ?? '', inputmode: 'decimal', 'aria-label': label, placeholder: 'auto' });
                inp.addEventListener('input', () => { setLive({ [key]: inp.value.trim(), scale: 'manual' }); auto.setAttribute('aria-pressed', 'false'); drawPlot(); });
                return el('label', {}, el('span', {}, label), inp);
            };
            const auto = el('button', { type: 'button', class: 'w-chip', 'aria-pressed': String(s.scale !== 'manual') }, icon('wand-sparkles'), ' Automatisch');
            auto.addEventListener('click', () => { setLive({ scale: 'auto', xMin: '', xMax: '', xStep: '', yMin: '', yMax: '', yStep: '' }); renderAxes(); drawPlot(); });
            const close = el('button', { type: 'button', class: 'w-chip' }, icon('check'), ' Fertig');
            close.addEventListener('click', () => { axesOpen = false; renderAxes(); renderChips(); });
            axes.replaceChildren(
                el('div', { class: 'ms-axes-title' }, 'Achsen'),
                el('div', { class: 'ms-axes-grid' },
                    el('b', {}, 'x'), field('xMin', 'von'), field('xMax', 'bis'), field('xStep', 'Schritt'),
                    el('b', {}, 'y'), field('yMin', 'von'), field('yMax', 'bis'), field('yStep', 'Schritt')),
                el('div', { class: 'ms-axes-btns' }, auto, close));
        }

        function renderChips() {
            const s = S();
            const fit = showsTable() || S().mode !== 'function' ? fitLine(parsePoints(s.data), s.fit) : null;
            const list = [];
            if (fit) {
                const b = el('button', { type: 'button', class: 'w-chip' }, icon(showFit ? 'eye-off' : 'eye'), showFit ? ' Gerade aus' : ' Ausgleichsgerade');
                b.addEventListener('click', () => { showFit = !showFit; renderChips(); drawPlot(); });
                list.push(b);
            }
            if (editable()) {
                const a = el('button', { type: 'button', class: 'w-chip', 'aria-pressed': String(axesOpen) }, icon('ruler'), ' Achsen');
                a.addEventListener('click', () => { axesOpen = !axesOpen; renderAxes(); renderChips(); });
                list.push(a);
            }
            if (!ctx.editing && Object.keys(local).length) {
                const r = el('button', { type: 'button', class: 'w-chip', title: 'Eingaben verwerfen und gespeicherte Werte zeigen' }, icon('rotate-ccw'), ' Zurücksetzen');
                r.addEventListener('click', () => {
                    local = {};
                    try { localStorage.removeItem(storeKey); } catch { /* egal */ }
                    renderAll();
                });
                list.push(r);
            }
            chips.replaceChildren(...list);
        }

        // ---------- Zeichnen ----------
        function drawPlot() {
            const s = S();
            title.textContent = s.title || '';
            title.hidden = !s.title;
            const pts = s.mode === 'function' ? [] : parsePoints(s.data);
            const fns = [];
            if (showsFns()) {
                functionsOf(s).forEach((src, i) => { try { fns.push({ f: compile(src), color: FN_COLORS[i] }); } catch { /* Fehler steht am Eingabefeld */ } });
            }
            const fit = s.mode !== 'function' && showFit ? fitLine(pts, s.fit) : null;
            fitInfo.textContent = fit
                ? (s.fit === 'origin' ? `y = ${formatNumber(fit.m, 3)} · x` : `y = ${formatNumber(fit.m, 3)} · x ${fit.b < 0 ? '−' : '+'} ${formatNumber(Math.abs(fit.b), 3)}`)
                : '';

            const w = Math.max(80, plot.clientWidth);
            const h = Math.max(60, plot.clientHeight);
            if (!pts.length && !fns.length) {
                plot.replaceChildren(el('div', { class: 'rn-empty' }, editable() ? (s.mode === 'function' ? 'Funktion unten eingeben' : 'Werte in die Tabelle eintragen') : 'Keine Daten'));
                return;
            }

            // Achsenbereich
            const manual = s.scale === 'manual';
            let X = manual ? manualTicks(s.xMin, s.xMax, s.xStep) : null;
            if (!X) {
                const xs = pts.map((p) => p.x);
                let lo = xs.length ? Math.min(...xs) : (s.fromZero ? 0 : -5);
                let hi = xs.length ? Math.max(...xs) : (s.fromZero ? 10 : 5);
                if (s.fromZero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
                X = niceTicks(lo, hi);
            }
            let Y = manual ? manualTicks(s.yMin, s.yMax, s.yStep) : null;
            if (!Y) {
                const ys = pts.map((p) => p.y);
                for (const { f } of fns) {
                    const vals = [];
                    for (let i = 0; i <= 200; i++) { const v = f(X.lo + ((X.hi - X.lo) * i) / 200); if (Number.isFinite(v)) vals.push(v); }
                    vals.sort((a, b) => a - b);
                    // Ausreißer (Polstellen) nicht in die Skalierung aufnehmen
                    if (vals.length) ys.push(vals[Math.floor(vals.length * 0.03)], vals[Math.ceil(vals.length * 0.97) - 1]);
                }
                let lo = ys.length ? Math.min(...ys) : 0;
                let hi = ys.length ? Math.max(...ys) : 1;
                if (s.fromZero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
                Y = niceTicks(lo, hi);
            }

            const fs = Math.max(10, Math.min(w, h) * 0.05);
            const yTickW = Math.max(...Y.ticks.map((t) => formatNumber(t, 4).length)) * fs * 0.6;
            const pad = { l: yTickW + fs * 0.9, r: fs * 1.2, t: fs * 1.8, b: fs * 2.6 };
            const sx = (v) => pad.l + ((v - X.lo) / (X.hi - X.lo)) * (w - pad.l - pad.r);
            const sy = (v) => h - pad.b - ((v - Y.lo) / (Y.hi - Y.lo)) * (h - pad.t - pad.b);
            const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, width: w, height: h, class: 'ms-svg', role: 'img', 'aria-label': s.title || 'Diagramm' });
            const clipId = `msclip-${ctx.uid}`;
            const defs = svgEl('defs');
            const clip = svgEl('clipPath', { id: clipId });
            clip.append(svgEl('rect', { x: pad.l, y: pad.t, width: Math.max(1, w - pad.l - pad.r), height: Math.max(1, h - pad.t - pad.b) }));
            defs.append(clip);
            svg.append(defs);

            const x0 = Math.max(X.lo, Math.min(X.hi, 0));
            const y0 = Math.max(Y.lo, Math.min(Y.hi, 0));
            for (const t of X.ticks) {
                if (t < X.lo - 1e-9 || t > X.hi + 1e-9) continue;
                svg.append(svgEl('line', { x1: sx(t), x2: sx(t), y1: pad.t, y2: h - pad.b, class: 'ms-grid' }));
                const lbl = svgEl('text', { x: sx(t), y: Math.min(h - pad.b, sy(y0)) + fs * 1.2, 'text-anchor': 'middle', class: 'ms-tick', 'font-size': fs });
                lbl.textContent = formatNumber(t, 4);
                if (!(t === 0 && x0 === 0 && y0 === 0 && X.lo < 0)) svg.append(lbl);
            }
            for (const t of Y.ticks) {
                if (t < Y.lo - 1e-9 || t > Y.hi + 1e-9) continue;
                svg.append(svgEl('line', { x1: pad.l, x2: w - pad.r, y1: sy(t), y2: sy(t), class: 'ms-grid' }));
                if (t === 0 && x0 === X.lo && y0 === 0 && X.lo === 0) continue; // Null im Ursprung steht schon an der x-Achse
                const lbl = svgEl('text', { x: Math.max(pad.l, sx(x0)) - fs * 0.4, y: sy(t) + fs * 0.35, 'text-anchor': 'end', class: 'ms-tick', 'font-size': fs });
                lbl.textContent = formatNumber(t, 4);
                svg.append(lbl);
            }
            // Achsen mit Pfeilspitzen
            const arrow = fs * 0.45;
            svg.append(svgEl('path', { d: `M${pad.l},${sy(y0)}H${w - pad.r + fs * 0.6}m${-arrow},${-arrow * 0.7}l${arrow},${arrow * 0.7}l${-arrow},${arrow * 0.7}`, class: 'ms-axis' }));
            svg.append(svgEl('path', { d: `M${sx(x0)},${h - pad.b}V${pad.t - fs * 0.6}m${-arrow * 0.7},${arrow}l${arrow * 0.7},${-arrow}l${arrow * 0.7},${arrow}`, class: 'ms-axis' }));
            const xl = svgEl('text', { x: w - pad.r + fs * 0.6, y: sy(y0) - fs * 0.5, 'text-anchor': 'end', class: 'ms-label', 'font-size': fs * 1.05 });
            xl.textContent = s.xLabel || 'x';
            const yl = svgEl('text', { x: sx(x0) + fs * 0.5, y: pad.t - fs * 0.6, 'text-anchor': 'start', class: 'ms-label', 'font-size': fs * 1.05 });
            yl.textContent = s.yLabel || 'y';
            svg.append(xl, yl);

            const g = svgEl('g', { 'clip-path': `url(#${clipId})` });
            svg.append(g);
            for (const { f, color } of fns) {
                // Kurve abtasten; bei Polstellen/Lücken neu ansetzen
                const n = Math.max(200, Math.round(w));
                const span = Y.hi - Y.lo;
                let d = '';
                let pen = false;
                for (let i = 0; i <= n; i++) {
                    const x = X.lo + ((X.hi - X.lo) * i) / n;
                    const y = f(x);
                    if (!Number.isFinite(y) || y > Y.hi + span * 3 || y < Y.lo - span * 3) { pen = false; continue; }
                    d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
                    pen = true;
                }
                const path = svgEl('path', { d, class: 'ms-fnline' });
                path.style.stroke = color;
                g.append(path);
            }
            if (s.connect && pts.length > 1) {
                g.append(svgEl('polyline', { points: [...pts].sort((a, b) => a.x - b.x).map((p) => `${sx(p.x)},${sy(p.y)}`).join(' '), class: 'ms-line' }));
            }
            if (fit) {
                g.append(svgEl('line', { x1: sx(X.lo), y1: sy(fit.m * X.lo + fit.b), x2: sx(X.hi), y2: sy(fit.m * X.hi + fit.b), class: 'ms-fitline' }));
            }
            const r = Math.max(3, fs * 0.38);
            for (const p of pts) {
                g.append(svgEl('path', { d: `M${sx(p.x) - r},${sy(p.y) - r}L${sx(p.x) + r},${sy(p.y) + r}M${sx(p.x) - r},${sy(p.y) + r}L${sx(p.x) + r},${sy(p.y) - r}`, class: 'ms-point' }));
            }
            plot.replaceChildren(svg);
        }

        function renderAll() {
            root.dataset.mode = S().mode ?? 'data';
            renderTable();
            renderFns();
            renderAxes();
            renderChips();
            drawPlot();
        }

        let raf = 0;
        const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(drawPlot); });
        ro.observe(plot);
        renderAll();
        return {
            update(c) {
                cfg = c;
                // Nicht neu aufbauen, während im Widget getippt wird
                if (root.contains(document.activeElement) && document.activeElement.matches('input')) { drawPlot(); renderChips(); return; }
                renderAll();
            },
            destroy() { ro.disconnect(); cancelAnimationFrame(raf); },
        };
    },

    settings: () => [
        { key: 'title', label: 'Überschrift (optional)', maxlength: 80 },
        { key: 'mode', label: 'Inhalt', type: 'segmented', options: [{ value: 'data', label: 'Messwerte' }, { value: 'function', label: 'Funktion' }, { value: 'both', label: 'Beides' }] },
        { key: 'xLabel', label: 'Rechtsachse (x), z. B. „t in s“', maxlength: 30 },
        { key: 'yLabel', label: 'Hochachse (y), z. B. „s in m“', maxlength: 30 },
        { key: 'data', label: 'Messwerte: „x; y“ pro Zeile', type: 'textarea', rows: 6, placeholder: '0; 0\n1; 2,1', showIf: (c) => c.mode !== 'function' },
        { type: 'hint', text: 'Werte kannst du auch direkt in die Tabelle im Widget tippen. Aus einer Tabellenkalkulation kopierte Spalten funktionieren hier ebenfalls.', showIf: (c) => c.mode !== 'function' },
        { key: 'functions', label: 'Funktionen (eine pro Zeile, höchstens 3)', type: 'textarea', rows: 3, placeholder: '2x^2 + 2\nsin(x)', showIf: (c) => c.mode !== 'data' },
        { type: 'hint', text: 'Schreibweise: 2x^2 + 2, 0,5x − 1, sqrt(x), sin(x), e^x, ln(x), pi. Mal geht auch ohne Zeichen (2x, 3(x+1)).', showIf: (c) => c.mode !== 'data' },
        { key: 'fit', label: 'Ausgleichsgerade', type: 'segmented', options: [{ value: 'none', label: 'Keine' }, { value: 'origin', label: 'Ursprungsgerade' }, { value: 'linear', label: 'Gerade' }], showIf: (c) => c.mode !== 'function' },
        { key: 'scale', label: 'Skalierung', type: 'segmented', options: [{ value: 'auto', label: 'Automatisch' }, { value: 'manual', label: 'Selbst wählen' }] },
        { key: 'xMin', label: 'x von', inputType: 'text', showIf: (c) => c.scale === 'manual' },
        { key: 'xMax', label: 'x bis', inputType: 'text', showIf: (c) => c.scale === 'manual' },
        { key: 'xStep', label: 'x Schritt (leer = automatisch)', inputType: 'text', showIf: (c) => c.scale === 'manual' },
        { key: 'yMin', label: 'y von', inputType: 'text', showIf: (c) => c.scale === 'manual' },
        { key: 'yMax', label: 'y bis', inputType: 'text', showIf: (c) => c.scale === 'manual' },
        { key: 'yStep', label: 'y Schritt (leer = automatisch)', inputType: 'text', showIf: (c) => c.scale === 'manual' },
        { key: 'fromZero', label: 'Achsen bei 0 beginnen (bei automatischer Skalierung)', type: 'checkbox', showIf: (c) => c.scale !== 'manual' },
        { key: 'table', label: 'Wertetabelle anzeigen', type: 'checkbox', showIf: (c) => c.mode !== 'function' },
        { key: 'connect', label: 'Messpunkte verbinden', type: 'checkbox', showIf: (c) => c.mode !== 'function' },
        { key: 'live', label: 'Beim Präsentieren eingeben erlauben (Werte, Funktionen, Achsen)', type: 'checkbox' },
        { type: 'hint', text: 'Was beim Präsentieren eingegeben wird, bleibt auf diesem Gerät, bis du „Zurücksetzen“ tippst. Gespeichert im Ablauf wird nur, was du hier im Editor einträgst.' },
    ],

    thumb(c, r, config, colors) {
        const pts = config.mode === 'function' ? [] : parsePoints(config.data);
        const ox = r.x + r.w * 0.12;
        const oy = r.y + r.h * 0.88;
        c.strokeStyle = colors.muted;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(ox, r.y + r.h * 0.12);
        c.lineTo(ox, oy);
        c.lineTo(r.x + r.w * 0.92, oy);
        c.stroke();
        if (pts.length) {
            const xs = pts.map((p) => p.x);
            const ys = pts.map((p) => p.y);
            const [x0, x1] = [Math.min(0, ...xs), Math.max(...xs) || 1];
            const [y0, y1] = [Math.min(0, ...ys), Math.max(...ys) || 1];
            c.fillStyle = '#d32f2f';
            for (const p of pts) c.fillRect(ox + ((p.x - x0) / (x1 - x0 || 1)) * r.w * 0.78 - 1.5, oy - ((p.y - y0) / (y1 - y0 || 1)) * r.h * 0.72 - 1.5, 3, 3);
        }
        const src = functionsOf(config)[0];
        if (src && config.mode !== 'data') {
            try {
                const f = compile(src);
                const vals = Array.from({ length: 41 }, (_, i) => f(-5 + i / 4)).filter(Number.isFinite);
                const lo = Math.min(...vals);
                const hi = Math.max(...vals);
                c.strokeStyle = FN_COLORS[0];
                c.lineWidth = 1.5;
                c.beginPath();
                for (let i = 0; i <= 40; i++) {
                    const y = f(-5 + i / 4);
                    if (!Number.isFinite(y)) continue;
                    const px = ox + (i / 40) * r.w * 0.78;
                    const py = oy - ((y - lo) / (hi - lo || 1)) * r.h * 0.72;
                    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
                }
                c.stroke();
            } catch { /* ungültiger Term */ }
        }
    },
};
