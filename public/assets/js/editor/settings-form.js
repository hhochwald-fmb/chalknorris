// Baut aus Feldbeschreibungen eines Widgets ein Formular. Änderungen werden sofort übernommen.
// Feldtypen: text (mit inputType: date/time/url), textarea, number, select, checkbox, segmented, duration, hint, heading, custom

import { el, icon } from '../core/ui.js';
import { playSound, SOUNDS, soundOptionNodes } from '../core/sound.js';
import { formatDuration, parseDuration } from '../widgets/common.js';

let counter = 0;

/**
 * @param {Array} fields  Feldbeschreibungen
 * @param {object} config  aktuelle Konfiguration
 * @param {(patch: object) => void} onChange
 */
export function buildSettingsForm(fields, config, onChange) {
    const form = el('form', { class: 'form settings-fields', novalidate: true });
    form.addEventListener('submit', (ev) => ev.preventDefault());
    let current = { ...config };
    const conditional = [];

    const set = (patch) => {
        current = { ...current, ...patch };
        onChange(patch);
        for (const { field, node } of conditional) node.hidden = !field.showIf(current);
    };

    for (const f of fields) {
        const id = `sf-${++counter}`;
        let node;
        switch (f.type) {
            case 'hint':
                node = el('p', { class: 'hint' }, f.text);
                break;
            case 'heading':
                node = el('h3', { class: 'panel-sub' }, f.text);
                break;
            case 'custom': {
                node = el('div', { class: 'field-custom' });
                f.render(node, current, set);
                break;
            }
            case 'checkbox': {
                const input = el('input', { type: 'checkbox', id });
                input.checked = !!current[f.key];
                input.addEventListener('change', () => set({ [f.key]: input.checked }));
                node = el('label', { class: 'switch', for: id }, input, el('span', {}, f.label));
                break;
            }
            case 'segmented': {
                const group = el('div', { class: 'segmented segmented-wrap', role: 'radiogroup', 'aria-label': f.label });
                for (const o of f.options) {
                    const b = el('button', { type: 'button', role: 'radio', 'aria-pressed': String(current[f.key] === o.value) }, o.label);
                    b.addEventListener('click', () => {
                        group.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
                        set({ [f.key]: o.value });
                    });
                    group.append(b);
                }
                node = el('div', { class: 'field' }, el('span', {}, f.label), group);
                break;
            }
            case 'select': {
                const opts = f.options === SOUNDS ? soundOptionNodes() : groupedOptions(f.options);
                const select = el('select', { id }, ...opts);
                select.value = String(current[f.key] ?? '');
                select.addEventListener('change', () => {
                    set({ [f.key]: select.value });
                    if (f.preview) playSound(select.value);
                });
                if (f.preview) {
                    const play = el('button', { type: 'button', class: 'btn btn-icon btn-sm', title: 'Probehören', 'aria-label': 'Probehören' }, icon('play'));
                    play.addEventListener('click', () => playSound(select.value));
                    node = el('label', { class: 'field', for: id }, el('span', {}, f.label), el('div', { class: 'select-with-play' }, select, play));
                } else {
                    node = el('label', { class: 'field', for: id }, el('span', {}, f.label), select);
                }
                break;
            }
            case 'duration': {
                const input = el('input', { id, type: 'text', inputmode: 'numeric', placeholder: 'z. B. 5:00' });
                input.value = formatDuration(current[f.key] ?? 0);
                const err = el('small', { class: 'field-error' });
                input.addEventListener('change', () => {
                    const s = parseDuration(input.value);
                    if (s === null || s <= 0) {
                        err.textContent = 'Bitte als Minuten:Sekunden eingeben, z. B. 5:00.';
                        return;
                    }
                    err.textContent = '';
                    input.value = formatDuration(s);
                    set({ [f.key]: s });
                });
                node = el('label', { class: 'field', for: id }, el('span', {}, f.label), input, err);
                break;
            }
            case 'number': {
                const input = el('input', { id, type: 'number', min: f.min ?? null, max: f.max ?? null, step: f.step ?? 1 });
                input.value = String(current[f.key] ?? '');
                input.addEventListener('change', () => {
                    let v = Number(input.value);
                    if (Number.isNaN(v)) return;
                    if (f.min !== undefined) v = Math.max(f.min, v);
                    if (f.max !== undefined) v = Math.min(f.max, v);
                    input.value = String(v);
                    set({ [f.key]: v });
                });
                node = el('label', { class: 'field', for: id }, el('span', {}, f.label), input, f.hint ? el('small', { class: 'hint' }, f.hint) : null);
                break;
            }
            case 'textarea': {
                const input = el('textarea', { id, rows: String(f.rows ?? 4), placeholder: f.placeholder ?? null });
                input.value = current[f.key] ?? '';
                input.addEventListener('input', () => set({ [f.key]: input.value }));
                node = el('label', { class: 'field', for: id }, el('span', {}, f.label), input);
                break;
            }
            default: {
                // inputType: z. B. date, time, url (Standard: text)
                const input = el('input', { id, type: f.inputType ?? 'text', placeholder: f.placeholder ?? null, maxlength: f.inputType ? null : (f.maxlength ?? '500') });
                input.value = current[f.key] ?? '';
                input.addEventListener('input', () => set({ [f.key]: input.value }));
                node = el('label', { class: 'field', for: id }, el('span', {}, f.label), input, f.hint ? el('small', { class: 'hint' }, f.hint) : null);
            }
        }
        if (f.showIf) {
            node.hidden = !f.showIf(current);
            conditional.push({ field: f, node });
        }
        form.append(node);
    }
    // Tastatureingaben im Formular nicht an die Editor-Kürzel weiterreichen
    form.addEventListener('keydown', (ev) => ev.stopPropagation());
    return form;
}

/** <option>-Liste; Optionen mit „group“ landen unter einer <optgroup>-Überschrift (in Reihenfolge). */
function groupedOptions(options) {
    const out = [];
    let group = null;
    for (const o of options) {
        const opt = el('option', { value: String(o.value) }, o.label);
        if (!o.group) { group = null; out.push(opt); continue; }
        if (group?.label !== o.group) {
            group = el('optgroup', { label: o.group });
            out.push(group);
        }
        group.append(opt);
    }
    return out;
}

