// Auswahl für Stil und Farbe eines Widgets – in der Schnellleiste (Popover) und im Einstellungs-Panel.

import { el, icon } from '../core/ui.js';
import { openPopover } from '../core/popover.js';
import { LOOK_COLORS, LOOK_STYLES, normalizeLook } from '../screen/looks.js';

/** Liefert ein Element mit Stil-Knöpfen und Farbfeldern. onChange(look) bei jeder Änderung. */
export function lookPicker(current, onChange) {
    let look = normalizeLook(current);
    const root = el('div', { class: 'look-picker' });

    function render() {
        const styles = el('div', { class: 'look-styles', role: 'group', 'aria-label': 'Stil' }, ...LOOK_STYLES.map((s) => {
            const b = el('button', { type: 'button', class: `look-style look-style-${s.value}`, 'aria-pressed': String(look.style === s.value), title: s.label },
                el('span', { class: 'look-style-prev', 'aria-hidden': 'true' }), el('span', {}, s.label));
            b.addEventListener('click', () => set({ style: s.value }));
            return b;
        }));
        // Vorschaukacheln in der aktuell gewählten Farbe
        const pc = LOOK_COLORS[look.color];
        styles.style.setProperty('--pv-a', pc ? pc.accent : '#1f4a3f');
        styles.style.setProperty('--pv-b', pc ? pc.bg : '#ffffff');
        const none = el('button', { type: 'button', class: 'look-color look-color-none', 'aria-pressed': String(!look.color), title: 'Farbe vom Theme', 'aria-label': 'Farbe vom Theme' }, icon('x'));
        none.addEventListener('click', () => set({ color: '' }));
        const colors = el('div', { class: 'look-colors', role: 'group', 'aria-label': 'Farbe' }, none, ...Object.entries(LOOK_COLORS).map(([key, c]) => {
            const b = el('button', { type: 'button', class: 'look-color', 'aria-pressed': String(look.color === key), title: c.label, 'aria-label': c.label });
            b.style.background = `linear-gradient(135deg, ${c.bg} 0 50%, ${c.accent} 50% 100%)`;
            b.addEventListener('click', () => set({ color: key }));
            return b;
        }));
        root.replaceChildren(el('div', { class: 'look-label' }, 'Stil'), styles, el('div', { class: 'look-label' }, 'Farbe'), colors);
    }

    function set(patch) {
        look = normalizeLook({ ...look, ...patch });
        render();
        onChange(look);
    }

    render();
    return root;
}

/** Schnellauswahl in der Widget-Leiste. */
export function openLookPopover(anchor, current, onChange) {
    return openPopover(anchor, lookPicker(current, onChange), { label: 'Aussehen', className: 'look-popover' });
}
