// Glücksrad: eigene Felder oder eine Klassenliste, dreht animiert aus und bleibt auf einem zufälligen Feld stehen.
// Gezogene Felder können bleiben, ausgegraut oder entfernt werden. Zufall über crypto.getRandomValues.

import { el, icon, toast } from '../core/ui.js';
import { playSound } from '../core/sound.js';
import { classLists, namesFor, onClassListsChanged, openClassListManager, shuffle } from './common.js';
import {
    WHEEL_MAX, easeOut, indexAt, inkFor, parseItems, remainingIndices, segmentColors, shortLabel, targetRotation,
} from './wheel-logic.js';

const NS = 'http://www.w3.org/2000/svg';
const R = 100;

export const WHEEL_DESIGNS = {
    bunt: { label: 'Bunt', colors: ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'], line: '#ffffff' },
    pastell: { label: 'Pastell', colors: ['#f8bbd0', '#ffe0b2', '#fff59d', '#c8e6c9', '#bbdefb', '#d1c4e9'], line: '#ffffff' },
    regenbogen: {
        label: 'Regenbogen',
        colors: ['#e53935', '#f4511e', '#fb8c00', '#fdd835', '#c0ca33', '#43a047', '#00897b', '#00acc1', '#1e88e5', '#3949ab', '#8e24aa', '#d81b60'],
        line: '#ffffff',
    },
    meer: { label: 'Meer', colors: ['#0d47a1', '#1976d2', '#42a5f5', '#00838f', '#26a69a', '#80cbc4'], line: '#ffffff' },
    kreide: { label: 'Kreide', colors: ['#24584a', '#2f6b5b', '#1d4a3e'], line: '#f7f3e8', ink: '#f7f3e8', dashed: true },
    kontrast: { label: 'Kontrast', colors: ['#111111', '#ffd400'], line: '#ffd400' },
};
const design = (name) => WHEEL_DESIGNS[name] ?? WHEEL_DESIGNS.bunt;
const SPEEDS = { short: { ms: 3000, turns: 3 }, normal: { ms: 5500, turns: 5 }, long: { ms: 9000, turns: 8 } };

const svgEl = (tag, attrs = {}) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
};

/** Zufallszahl in [0, 1) aus crypto.getRandomValues. */
function rnd() {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0] / 4294967296;
}

/** Punkt auf dem Kreis (Winkel im Uhrzeigersinn ab 12 Uhr). */
const at = (deg, r) => {
    const a = (deg * Math.PI) / 180;
    return [(Math.sin(a) * r).toFixed(3), (-Math.cos(a) * r).toFixed(3)];
};

function segmentPath(i, n) {
    if (n === 1) return `M0 ${-R} A${R} ${R} 0 1 1 -0.01 ${-R} Z`;
    const s = 360 / n;
    const [x1, y1] = at(i * s, R);
    const [x2, y2] = at((i + 1) * s, R);
    return `M0 0 L${x1} ${y1} A${R} ${R} 0 ${s > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
}

export default {
    type: 'wheel',
    label: 'Glücksrad',
    icon: 'target',
    size: { w: 40, h: 62 },
    defaults: () => ({
        listId: null, items: '', removeDrawn: 'off', design: 'bunt', speed: 'normal', sound: true, showResult: true, drawn: [], current: '',
    }),

    render(body, config, ctx) {
        let cfg = config;
        let items = [];
        let visible = []; // [{ label, gray }] – die Felder, die gerade auf dem Rad stehen
        let rotation = 0;
        let raf = 0;
        let lastTick = -1;
        let lastTickAt = 0;
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

        const svg = svgEl('svg', { viewBox: '-112 -118 224 230', class: 'wh-svg', 'aria-hidden': 'true' });
        const rotor = svgEl('g', { class: 'wh-rotor' });
        const pointer = svgEl('path', { d: 'M-11 -116 L11 -116 L0 -92 Z', class: 'wh-pointer' });
        const hub = svgEl('circle', { r: 13, class: 'wh-hub' });
        svg.append(svgEl('circle', { r: R + 4, class: 'wh-rim' }), rotor, hub, pointer);

        const wheelBtn = el('button', { type: 'button', class: 'wh-wheel', 'aria-label': 'Glücksrad drehen' }, svg);
        const result = el('div', { class: 'wh-result', hidden: true, role: 'status' });
        const status = el('div', { class: 'sr-only', 'aria-live': 'polite' });
        const info = el('div', { class: 'wh-info' });
        const btnSpin = el('button', { type: 'button', class: 'w-btn w-btn-primary' }, icon('rotate-cw'), 'Drehen');
        const btnReset = el('button', { type: 'button', class: 'w-btn', title: 'Alle Felder zurück aufs Rad', 'aria-label': 'Zurücksetzen' }, icon('rotate-ccw'));
        const empty = el('div', { class: 'rn-empty', hidden: true });
        body.append(el('div', { class: 'wh' }, wheelBtn, empty, result, status, el('div', { class: 'wh-bar' }, info, el('div', { class: 'w-controls' }, btnReset, btnSpin))));

        const removing = () => cfg.removeDrawn === 'remove' || cfg.removeDrawn === 'gray';
        const pool = () => (removing() ? remainingIndices(items, cfg.drawn ?? []) : items.map((_, i) => i));

        /** Felder auf dem Rad neu aufbauen (nicht während des Drehens). */
        function build() {
            const left = new Set(pool());
            visible = cfg.removeDrawn === 'remove'
                ? items.filter((_, i) => left.has(i)).map((label) => ({ label, gray: false }))
                : items.map((label, i) => ({ label, gray: !left.has(i) }));
            const d = design(cfg.design);
            const n = visible.length;
            const colors = segmentColors(n, d.colors);
            // Schriftgröße nach Feldbreite; Zeichenzahl nach Platz vom Rand bis kurz vor die Mitte
            const font = Math.max(5, Math.min(15, ((2 * Math.PI * R * 0.62) / Math.max(n, 1)) * 0.5));
            const maxChars = Math.max(3, Math.floor((R * 0.74) / (font * 0.56)));
            rotor.replaceChildren(...visible.map((v, i) => {
                const g = svgEl('g', { class: v.gray ? 'wh-seg is-gray' : 'wh-seg' });
                const fill = v.gray ? '#9e9e9e' : colors[i];
                g.append(svgEl('path', {
                    d: segmentPath(i, n), fill, stroke: d.line, 'stroke-width': n > 40 ? 0.6 : 1.4, ...(d.dashed ? { 'stroke-dasharray': '3 2' } : {}),
                }));
                const mid = n === 1 ? 90 : (i + 0.5) * (360 / n);
                const t = svgEl('text', {
                    x: R * 0.9, y: 0, 'text-anchor': 'end', 'dominant-baseline': 'central',
                    transform: `rotate(${(mid - 90).toFixed(3)})`, 'font-size': font.toFixed(2), fill: v.gray ? '#f5f5f5' : (d.ink ?? inkFor(fill)),
                });
                t.textContent = shortLabel(v.label, maxChars);
                g.append(t);
                return g;
            }));
            rotor.setAttribute('transform', `rotate(${rotation})`);
        }

        function showInfo() {
            const hasItems = items.length > 0;
            wheelBtn.hidden = !hasItems;
            empty.hidden = hasItems;
            empty.textContent = ctx.editing ? 'Trage in den Einstellungen Felder ein oder wähle eine Klassenliste.' : 'Noch keine Felder';
            const left = pool().length;
            btnSpin.disabled = !hasItems || !!raf;
            btnReset.hidden = !removing();
            info.textContent = !hasItems ? '' : (removing() ? `noch ${left} von ${items.length}` : `${items.length} Felder`);
            btnSpin.lastChild.textContent = removing() && hasItems && left === 0 ? 'Neue Runde' : 'Drehen';
        }

        async function load() {
            items = parseItems((await namesFor({ listId: cfg.listId, names: cfg.items })).join('\n'));
            if (!raf) build();
            showInfo();
        }

        function hideResult() { result.hidden = true; }

        function spin() {
            if (raf || items.length === 0) return;
            hideResult();
            let drawn = cfg.drawn ?? [];
            if (removing() && pool().length === 0) {
                drawn = [];
                cfg = { ...cfg, drawn };
            }
            build(); // gezogene Felder jetzt erst entfernen bzw. ausgrauen
            const candidates = visible.map((v, i) => (v.gray ? -1 : i)).filter((i) => i >= 0);
            const target = shuffle(candidates)[0];
            const winner = visible[target].label;
            const speed = SPEEDS[cfg.speed] ?? SPEEDS.normal;
            const ms = reduced ? 600 : speed.ms;
            const from = rotation;
            const to = targetRotation(from, target, visible.length, 0.15 + rnd() * 0.7, reduced ? 1 : speed.turns);
            const start = performance.now();
            lastTick = indexAt(from, visible.length);
            wheelBtn.classList.add('is-spinning');

            const frame = (now) => {
                const t = Math.min(1, (now - start) / ms);
                rotation = from + (to - from) * easeOut(t);
                rotor.setAttribute('transform', `rotate(${rotation.toFixed(3)})`);
                const idx = indexAt(rotation, visible.length);
                if (idx !== lastTick) {
                    lastTick = idx;
                    // Klicken beim Überfahren der Feldgrenzen, bei sehr schnellem Rad gedrosselt
                    if (now - lastTickAt > 45) {
                        lastTickAt = now;
                        if (cfg.sound) playSound('tick');
                        pointer.classList.remove('is-tick');
                        void pointer.getBoundingClientRect();
                        pointer.classList.add('is-tick');
                    }
                }
                if (t < 1) {
                    raf = requestAnimationFrame(frame);
                    return;
                }
                raf = 0;
                rotation %= 360;
                rotor.setAttribute('transform', `rotate(${rotation})`);
                wheelBtn.classList.remove('is-spinning');
                rotor.children[target]?.classList.add('is-winner');
                const nextDrawn = removing() ? [...drawn, winner] : drawn;
                cfg = { ...cfg, current: winner, drawn: nextDrawn };
                ctx.updateConfig({ current: winner, drawn: nextDrawn });
                if (cfg.sound) playSound('chime');
                status.textContent = winner;
                if (cfg.showResult) {
                    result.textContent = winner;
                    result.hidden = false;
                    result.classList.remove('pop');
                    void result.offsetWidth;
                    result.classList.add('pop');
                }
                showInfo();
            };
            raf = requestAnimationFrame(frame);
            showInfo();
        }

        wheelBtn.addEventListener('click', spin);
        btnSpin.addEventListener('click', spin);
        result.addEventListener('click', hideResult);
        btnReset.addEventListener('click', () => {
            if (raf) return;
            hideResult();
            cfg = { ...cfg, drawn: [], current: '' };
            ctx.updateConfig({ drawn: [], current: '' });
            build();
            showInfo();
        });

        const off = onClassListsChanged(load);
        load();
        return {
            update(c) { cfg = c; load(); },
            destroy() { cancelAnimationFrame(raf); off(); },
        };
    },

    settings: () => [
        wheelItemsField(),
        {
            key: 'removeDrawn', label: 'Gezogene Felder', type: 'segmented', options: [
                { value: 'off', label: 'bleiben' }, { value: 'gray', label: 'ausgrauen' }, { value: 'remove', label: 'entfernen' },
            ],
        },
        { key: 'design', label: 'Design', type: 'select', options: Object.entries(WHEEL_DESIGNS).map(([value, d]) => ({ value, label: d.label })) },
        {
            key: 'speed', label: 'Drehdauer', type: 'segmented', options: [
                { value: 'short', label: 'kurz' }, { value: 'normal', label: 'mittel' }, { value: 'long', label: 'lang' },
            ],
        },
        { key: 'sound', label: 'Töne (Klicken beim Drehen, Klang am Ende)', type: 'checkbox' },
        { key: 'showResult', label: 'Ergebnis groß einblenden', type: 'checkbox' },
    ],

    thumb(c, r, config) {
        const n = Math.max(2, Math.min(12, parseItems(config.items).length || 6));
        const colors = segmentColors(n, design(config.design).colors);
        const rad = Math.min(r.w, r.h) * 0.4;
        const cx = r.x + r.w / 2;
        const cy = r.y + r.h / 2;
        for (let i = 0; i < n; i++) {
            c.fillStyle = colors[i];
            c.beginPath();
            c.moveTo(cx, cy);
            c.arc(cx, cy, rad, (i / n) * Math.PI * 2 - Math.PI / 2, ((i + 1) / n) * Math.PI * 2 - Math.PI / 2);
            c.closePath();
            c.fill();
        }
        c.fillStyle = '#1c2321';
        c.beginPath();
        c.moveTo(cx - rad * 0.12, cy - rad * 1.12);
        c.lineTo(cx + rad * 0.12, cy - rad * 1.12);
        c.lineTo(cx, cy - rad * 0.88);
        c.fill();
    },
};

/** Einstellungsfeld: eigene Felder eintippen oder aus CSV laden – oder eine Klassenliste wählen. */
function wheelItemsField() {
    return {
        key: 'items',
        type: 'custom',
        render(container, config, set) {
            const select = el('select', { 'aria-label': 'Felder' });
            const manage = el('button', { type: 'button', class: 'btn btn-sm' }, icon('users'), 'Listen verwalten …');
            const area = el('textarea', { rows: '8', placeholder: 'Ein Feld pro Zeile, z. B.\nAufgabe 1\nAufgabe 2\nJoker' });
            area.value = config.items ?? '';
            const count = el('small', { class: 'hint' });
            const csvBtn = el('button', { type: 'button', class: 'btn btn-sm' }, icon('file-spreadsheet'), 'Aus CSV-Datei …');
            const own = el('div', {},
                el('label', { class: 'field' }, el('span', {}, 'Felder (eins pro Zeile)'), area, count),
                el('div', { class: 'csv-row' }, csvBtn));
            const hint = el('small', { class: 'hint' }, 'Nur Vornamen oder Kürzel, keine Nachnamen.');

            const showCount = () => {
                const n = parseItems(area.value).length;
                count.textContent = `${n} ${n === 1 ? 'Feld' : 'Felder'} (höchstens ${WHEEL_MAX}). Doppelte Zeilen bekommen mehr Platz auf dem Rad.`;
            };
            async function fill() {
                const lists = await classLists();
                select.replaceChildren(
                    el('option', { value: '' }, 'Eigene Felder'),
                    ...lists.map((l) => el('option', { value: String(l.id) }, `Klassenliste ${l.name} (${l.names.length})`)));
                select.value = config.listId ? String(config.listId) : '';
                own.hidden = select.value !== '';
                hint.hidden = select.value === '';
            }
            select.addEventListener('change', () => {
                own.hidden = select.value !== '';
                hint.hidden = select.value === '';
                set({ listId: select.value ? Number(select.value) : null, drawn: [], current: '' });
            });
            area.addEventListener('input', () => { set({ items: area.value }); showCount(); });
            manage.addEventListener('click', async () => {
                const id = await openClassListManager(select.value || null);
                await fill();
                if (id) {
                    select.value = String(id);
                    own.hidden = true;
                    hint.hidden = false;
                    set({ listId: id, drawn: [], current: '' });
                }
            });
            csvBtn.addEventListener('click', async () => {
                const { readFirstColumnCsv } = await import('./classlist-import.js');
                const values = await readFirstColumnCsv();
                if (!values?.length) return;
                const merged = [...parseItems(area.value), ...values];
                area.value = merged.slice(0, WHEEL_MAX).join('\n');
                set({ items: area.value });
                showCount();
                toast(merged.length > WHEEL_MAX
                    ? `Felder übernommen, aber nur die ersten ${WHEEL_MAX}. Bitte prüfen.`
                    : `${values.length} Felder übernommen. Bitte prüfen (z. B. eine Überschrift in der ersten Zeile).`);
            });
            container.append(
                el('label', { class: 'field' }, el('span', {}, 'Felder'), el('div', { class: 'field-inline' }, select, manage), hint),
                own);
            showCount();
            fill();
        },
    };
}
