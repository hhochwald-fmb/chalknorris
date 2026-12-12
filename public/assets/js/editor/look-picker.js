// Auswahl für Stil und Farbe eines Widgets – in der Schnellleiste (Popover) und im Einstellungs-Panel.

import { el, icon } from '../core/ui.js';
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

/** Kleines Fenster neben einem Knopf (Schnellleiste); schließt bei Klick daneben oder Esc. */
export function openLookPopover(anchor, current, onChange) {
    document.querySelector('.look-popover')?.remove();
    const pop = el('div', { class: 'look-popover', role: 'dialog', 'aria-label': 'Aussehen' }, lookPicker(current, onChange));
    document.body.append(pop);
    const a = anchor.getBoundingClientRect();
    const p = pop.getBoundingClientRect();
    const left = Math.min(window.innerWidth - p.width - 8, Math.max(8, a.left + a.width / 2 - p.width / 2));
    const below = a.bottom + 8 + p.height < window.innerHeight;
    pop.style.left = `${left}px`;
    pop.style.top = `${below ? a.bottom + 8 : Math.max(8, a.top - 8 - p.height)}px`;

    const close = () => {
        pop.remove();
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('keydown', esc, true);
    };
    const outside = (ev) => { if (!pop.contains(ev.target) && !anchor.contains(ev.target)) close(); };
    const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
    setTimeout(() => {
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', esc, true);
    });
    return close;
}
