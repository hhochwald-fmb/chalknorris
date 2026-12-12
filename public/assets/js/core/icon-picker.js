// Icon-Auswahl mit Suche (deutsche Stichwörter) – für Icon-Sticker und Symbole im Text-Widget.

import { el, icon } from './ui.js';
import { ICON_CATALOG, searchIcons } from './icon-catalog.js';

/**
 * @param {object} opts  { selected, onPick(name), compact }
 * @returns {HTMLElement}
 */
export function iconPicker({ selected = '', onPick, compact = false }) {
    const input = el('input', { type: 'search', class: 'icon-search', placeholder: 'Icon suchen, z. B. Magnet, Uhr, Pfeil …', 'aria-label': 'Icon suchen' });
    const list = el('div', { class: 'icon-pick-list' });
    const root = el('div', { class: `icon-picker${compact ? ' is-compact' : ''}` }, input, list);

    const button = (name, words) => {
        const b = el('button', { type: 'button', class: 'icon-pick', title: words.split(' ')[0], 'aria-label': words.split(' ')[0], 'aria-pressed': String(name === selected) }, icon(name));
        b.addEventListener('click', () => {
            selected = name;
            list.querySelectorAll('.icon-pick').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
            onPick(name);
        });
        return b;
    };

    function render() {
        const q = input.value.trim();
        if (q) {
            const hits = searchIcons(q);
            list.replaceChildren(hits.length
                ? el('div', { class: 'icon-pick-grid' }, ...hits.map((i) => button(i.name, i.words)))
                : el('p', { class: 'hint' }, 'Kein Icon gefunden.'));
            return;
        }
        list.replaceChildren(...ICON_CATALOG.map((c) => el('div', { class: 'icon-pick-group' },
            el('div', { class: 'icon-pick-title' }, c.label),
            el('div', { class: 'icon-pick-grid' }, ...c.icons.map(([name, words]) => button(name, words))))));
    }

    let t = null;
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 120); });
    input.addEventListener('keydown', (ev) => ev.stopPropagation());
    render();
    return root;
}
