// Einheiten umrechnen: Größe wählen, Wert eingeben, Einheiten wählen. Zeigt auch den Umrechnungsfaktor.

import { el, icon } from '../core/ui.js';

/** Faktoren relativ zur SI-Einheit der Größe (erste Einheit mit Faktor 1). */
export const QUANTITIES = {
    length: { label: 'Länge', units: [['km', 1e3], ['m', 1], ['dm', 0.1], ['cm', 0.01], ['mm', 1e-3], ['µm', 1e-6], ['nm', 1e-9], ['AE', 1.495978707e11], ['Lj', 9.4607304725808e15], ['mi', 1609.344], ['ft', 0.3048], ['in', 0.0254]] },
    mass: { label: 'Masse', units: [['t', 1e3], ['kg', 1], ['g', 1e-3], ['mg', 1e-6], ['µg', 1e-9], ['u', 1.66053906660e-27], ['lb', 0.45359237]] },
    time: { label: 'Zeit', units: [['a', 31557600], ['d', 86400], ['h', 3600], ['min', 60], ['s', 1], ['ms', 1e-3], ['µs', 1e-6], ['ns', 1e-9]] },
    speed: { label: 'Geschwindigkeit', units: [['km/h', 1 / 3.6], ['m/s', 1], ['km/s', 1e3], ['mph', 0.44704], ['kn', 1852 / 3600], ['c', 299792458]] },
    area: { label: 'Fläche', units: [['km²', 1e6], ['ha', 1e4], ['a', 100], ['m²', 1], ['dm²', 1e-2], ['cm²', 1e-4], ['mm²', 1e-6]] },
    volume: { label: 'Volumen', units: [['m³', 1], ['hl', 0.1], ['l', 1e-3], ['dm³', 1e-3], ['dl', 1e-4], ['cl', 1e-5], ['ml', 1e-6], ['cm³', 1e-6], ['mm³', 1e-9]] },
    density: { label: 'Dichte', units: [['kg/m³', 1], ['g/cm³', 1e3], ['kg/dm³', 1e3], ['g/l', 1]] },
    force: { label: 'Kraft', units: [['MN', 1e6], ['kN', 1e3], ['N', 1], ['mN', 1e-3], ['kp', 9.80665]] },
    pressure: { label: 'Druck', units: [['MPa', 1e6], ['bar', 1e5], ['kPa', 1e3], ['hPa', 100], ['mbar', 100], ['Pa', 1], ['atm', 101325], ['mmHg', 133.322387415], ['N/mm²', 1e6], ['N/cm²', 1e4]] },
    energy: { label: 'Energie', units: [['J', 1], ['kJ', 1e3], ['MJ', 1e6], ['Wh', 3600], ['kWh', 3.6e6], ['cal', 4.184], ['kcal', 4184], ['eV', 1.602176634e-19], ['Nm', 1], ['Ws', 1]] },
    power: { label: 'Leistung', units: [['GW', 1e9], ['MW', 1e6], ['kW', 1e3], ['W', 1], ['mW', 1e-3], ['PS', 735.49875]] },
    current: { label: 'Stromstärke', units: [['kA', 1e3], ['A', 1], ['mA', 1e-3], ['µA', 1e-6]] },
    voltage: { label: 'Spannung', units: [['MV', 1e6], ['kV', 1e3], ['V', 1], ['mV', 1e-3], ['µV', 1e-6]] },
    resistance: { label: 'Widerstand', units: [['MΩ', 1e6], ['kΩ', 1e3], ['Ω', 1], ['mΩ', 1e-3]] },
    charge: { label: 'Ladung', units: [['C', 1], ['mC', 1e-3], ['µC', 1e-6], ['nC', 1e-9], ['Ah', 3600], ['mAh', 3.6], ['e', 1.602176634e-19]] },
    frequency: { label: 'Frequenz', units: [['GHz', 1e9], ['MHz', 1e6], ['kHz', 1e3], ['Hz', 1], ['1/min', 1 / 60]] },
    temperature: { label: 'Temperatur', units: [['°C', null], ['K', null], ['°F', null]] },
};

const toKelvin = { '°C': (v) => v + 273.15, K: (v) => v, '°F': (v) => (v - 32) * 5 / 9 + 273.15 };
const fromKelvin = { '°C': (k) => k - 273.15, K: (k) => k, '°F': (k) => (k - 273.15) * 9 / 5 + 32 };

export function convert(quantity, value, from, to) {
    if (quantity === 'temperature') return fromKelvin[to]?.(toKelvin[from]?.(value) ?? NaN) ?? NaN;
    const units = QUANTITIES[quantity]?.units ?? [];
    const f = units.find((u) => u[0] === from)?.[1];
    const t = units.find((u) => u[0] === to)?.[1];
    return f && t ? (value * f) / t : NaN;
}

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };

/** Deutsche Schreibweise; sehr große/kleine Zahlen als Zehnerpotenz. */
export function formatNumber(v, digits = 6) {
    if (!Number.isFinite(v)) return '–';
    if (v === 0) return '0';
    const abs = Math.abs(v);
    if (abs >= 1e9 || abs < 1e-4) {
        const exp = Math.floor(Math.log10(abs));
        let mant = v / 10 ** exp;
        if (Math.abs(Number(mant.toPrecision(digits))) >= 10) { mant /= 10; return `${fmt(mant, digits)} · 10${String(exp + 1).replace(/./g, (ch) => SUP[ch])}`; }
        return `${fmt(mant, digits)} · 10${String(exp).replace(/./g, (ch) => SUP[ch])}`;
    }
    return fmt(v, digits);
}
const fmt = (v, digits) => Number(v.toPrecision(digits)).toLocaleString('de-DE', { maximumFractionDigits: 10 });

export default {
    type: 'units',
    label: 'Einheiten umrechnen',
    icon: 'arrow-right-left',
    size: { w: 34, h: 34 },
    defaults: () => ({ quantity: 'speed', from: 'km/h', to: 'm/s', value: 36, showFactor: true, locked: false }),

    render(body, config, ctx) {
        let cfg = config;
        let value = Number(cfg.value) || 0;
        const qSel = el('select', { class: 'un-select no-drag', 'aria-label': 'Größe' }, ...Object.entries(QUANTITIES).map(([k, q]) => el('option', { value: k }, q.label)));
        const input = el('input', { class: 'un-input no-drag', type: 'text', inputmode: 'decimal', 'aria-label': 'Wert' });
        const fromSel = el('select', { class: 'un-select no-drag', 'aria-label': 'Von Einheit' });
        const toSel = el('select', { class: 'un-select no-drag', 'aria-label': 'In Einheit' });
        const swap = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Einheiten tauschen', title: 'Tauschen' }, icon('arrow-up-down'));
        const result = el('div', { class: 'un-result' });
        const factor = el('div', { class: 'un-factor' });
        body.append(el('div', { class: 'un' },
            el('div', { class: 'un-row un-top' }, qSel),
            el('div', { class: 'un-row' }, input, fromSel),
            el('div', { class: 'un-row un-mid' }, swap),
            el('div', { class: 'un-row' }, result, toSel),
            factor));

        const fillUnits = () => {
            const units = QUANTITIES[cfg.quantity]?.units ?? [];
            for (const sel of [fromSel, toSel]) sel.replaceChildren(...units.map(([u]) => el('option', { value: u }, u)));
            if (!units.some((u) => u[0] === cfg.from)) cfg = { ...cfg, from: units[0]?.[0] };
            if (!units.some((u) => u[0] === cfg.to)) cfg = { ...cfg, to: units[1]?.[0] ?? units[0]?.[0] };
            fromSel.value = cfg.from;
            toSel.value = cfg.to;
        };
        function draw() {
            qSel.value = cfg.quantity;
            fillUnits();
            if (document.activeElement !== input) input.value = String(value).replace('.', ',');
            const out = convert(cfg.quantity, value, cfg.from, cfg.to);
            result.textContent = formatNumber(out);
            if (cfg.showFactor && cfg.quantity !== 'temperature' && cfg.from !== cfg.to) {
                factor.textContent = `1 ${cfg.from} = ${formatNumber(convert(cfg.quantity, 1, cfg.from, cfg.to))} ${cfg.to}`;
            } else if (cfg.showFactor && cfg.quantity === 'temperature') {
                factor.textContent = 'T in K = ϑ in °C + 273,15';
            } else {
                factor.textContent = '';
            }
            qSel.disabled = !!cfg.locked;
        }
        const save = (patch) => {
            cfg = { ...cfg, ...patch };
            ctx.updateConfig(patch, { coalesce: 'units' });
            draw();
        };
        qSel.addEventListener('change', () => {
            const units = QUANTITIES[qSel.value].units;
            save({ quantity: qSel.value, from: units[0][0], to: (units[1] ?? units[0])[0] });
        });
        fromSel.addEventListener('change', () => save({ from: fromSel.value }));
        toSel.addEventListener('change', () => save({ to: toSel.value }));
        swap.addEventListener('click', () => {
            const out = convert(cfg.quantity, value, cfg.from, cfg.to);
            if (Number.isFinite(out)) value = Number(out.toPrecision(10));
            save({ from: cfg.to, to: cfg.from, value });
        });
        input.addEventListener('input', () => {
            const v = Number(input.value.replace(/\s/g, '').replace(',', '.'));
            if (!Number.isNaN(v)) { value = v; save({ value }); }
        });
        input.addEventListener('keydown', (ev) => ev.stopPropagation());
        input.addEventListener('blur', draw);
        draw();
        return {
            update(c) { cfg = c; value = Number(c.value) || 0; draw(); },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'quantity', label: 'Größe', type: 'select', options: Object.entries(QUANTITIES).map(([k, q]) => ({ value: k, label: q.label })) },
        { key: 'showFactor', label: 'Umrechnungsfaktor anzeigen', type: 'checkbox' },
        { key: 'locked', label: 'Größe festhalten (nur Einheiten wählbar)', type: 'checkbox' },
        { type: 'hint', text: 'Wert und Einheiten stellst du direkt im Widget ein – auch beim Präsentieren.' },
    ],

    thumb(c, r, config, colors) {
        c.fillStyle = colors.fg;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `700 ${Math.max(5, r.h * 0.13)}px Inter, sans-serif`;
        c.fillText(`${formatNumber(Number(config.value) || 0)} ${config.from}`, r.x + r.w / 2, r.y + r.h * 0.32, r.w * 0.9);
        c.fillStyle = colors.accent;
        c.font = `800 ${Math.max(5, r.h * 0.17)}px Inter, sans-serif`;
        c.fillText(`${formatNumber(convert(config.quantity, Number(config.value) || 0, config.from, config.to))} ${config.to}`, r.x + r.w / 2, r.y + r.h * 0.66, r.w * 0.9);
        c.textAlign = 'left';
    },
};
