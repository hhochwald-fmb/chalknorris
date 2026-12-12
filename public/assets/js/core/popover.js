// Kleines schwebendes Fenster neben einem Knopf; schließt bei Klick daneben oder Esc.

import { el } from './ui.js';

/**
 * @param {HTMLElement} anchor
 * @param {HTMLElement} content
 * @param {object} opts { label, className, onClose(reason, target) }  reason: 'outside' | 'escape' | 'close'
 * @returns {() => void} close
 */
export function openPopover(anchor, content, opts = {}) {
    document.querySelector('.cn-popover')?.__close?.('replace');
    const pop = el('div', { class: `cn-popover ${opts.className ?? ''}`, role: 'dialog', 'aria-label': opts.label ?? '' }, content);
    document.body.append(pop);
    const a = anchor.getBoundingClientRect();
    const p = pop.getBoundingClientRect();
    const left = Math.min(window.innerWidth - p.width - 8, Math.max(8, a.left + a.width / 2 - p.width / 2));
    const below = a.bottom + 8 + p.height < window.innerHeight;
    pop.style.left = `${left}px`;
    pop.style.top = `${below ? a.bottom + 8 : Math.max(8, a.top - 8 - p.height)}px`;

    let closed = false;
    const close = (reason = 'close', target = null) => {
        if (closed) return;
        closed = true;
        pop.remove();
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('keydown', esc, true);
        opts.onClose?.(reason, target);
    };
    const outside = (ev) => { if (!pop.contains(ev.target) && !anchor.contains(ev.target)) close('outside', ev.target); };
    const esc = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); close('escape'); } };
    pop.__close = close;
    setTimeout(() => {
        if (closed) return;
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('keydown', esc, true);
    });
    return close;
}
