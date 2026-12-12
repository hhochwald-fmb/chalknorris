// Arbeitssymbole: Sozialform bzw. Arbeitsweise groß anzeigen. Antippen öffnet die Auswahl.

import { el, icon } from '../core/ui.js';

export const SYMBOLS = [
    { value: 'einzel', label: 'Einzelarbeit', icon: 'user' },
    { value: 'partner', label: 'Partnerarbeit', icon: 'users' },
    { value: 'gruppe', label: 'Gruppenarbeit', icon: 'users-round' },
    { value: 'plenum', label: 'Plenum', icon: 'presentation' },
    { value: 'still', label: 'Stillarbeit', icon: 'volume-x' },
    { value: 'fluestern', label: 'Flüstern', icon: 'messages-square' },
    { value: 'zuhoeren', label: 'Zuhören', icon: 'ear' },
    { value: 'melden', label: 'Melden', icon: 'hand' },
    { value: 'lesen', label: 'Lesen', icon: 'book-open-text' },
    { value: 'schreiben', label: 'Schreiben', icon: 'notebook-pen' },
    { value: 'zeichnen', label: 'Zeichnen', icon: 'pencil-ruler' },
    { value: 'rechnen', label: 'Rechnen', icon: 'calculator' },
    { value: 'experiment', label: 'Experimentieren', icon: 'flask-conical' },
    { value: 'computer', label: 'Am Computer', icon: 'laptop' },
    { value: 'nachdenken', label: 'Nachdenken', icon: 'lightbulb' },
    { value: 'fragen', label: 'Fragen stellen', icon: 'message-square' },
    { value: 'vortrag', label: 'Vortrag', icon: 'megaphone' },
    { value: 'aufraeumen', label: 'Aufräumen', icon: 'brush' },
    { value: 'bewegung', label: 'Bewegungspause', icon: 'footprints' },
    { value: 'pause', label: 'Pause', icon: 'coffee' },
];

export function symbolFor(value) {
    return SYMBOLS.find((s) => s.value === value) ?? SYMBOLS[0];
}

export default {
    type: 'worksymbols',
    label: 'Arbeitssymbole',
    icon: 'hand',
    size: { w: 18, h: 30 },
    defaults: () => ({ symbol: 'einzel', showLabel: true, customLabel: '' }),

    render(body, config, ctx) {
        let cfg = config;
        const btn = el('button', { type: 'button', class: 'ws-main', title: 'Symbol wechseln' });
        const picker = el('div', { class: 'ws-picker no-drag', role: 'listbox', hidden: true });
        body.append(el('div', { class: 'ws' }, btn, picker));

        function draw() {
            const s = symbolFor(cfg.symbol);
            btn.replaceChildren(icon(s.icon, 'ws-icon'), el('span', { class: 'ws-label', hidden: !cfg.showLabel }, cfg.customLabel || s.label));
            btn.setAttribute('aria-label', `Arbeitsform: ${cfg.customLabel || s.label}. Antippen zum Wechseln.`);
        }
        picker.append(...SYMBOLS.map((s) => {
            const b = el('button', { type: 'button', class: 'ws-option', role: 'option', title: s.label }, icon(s.icon), el('span', {}, s.label));
            b.addEventListener('click', () => {
                cfg = { ...cfg, symbol: s.value, customLabel: '' };
                ctx.updateConfig({ symbol: s.value, customLabel: '' });
                picker.hidden = true;
                draw();
            });
            return b;
        }));
        btn.addEventListener('click', () => { picker.hidden = !picker.hidden; });
        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() {},
        };
    },

    settings: () => [
        { key: 'symbol', label: 'Symbol', type: 'select', options: SYMBOLS.map((s) => ({ value: s.value, label: s.label })) },
        { key: 'customLabel', label: 'Eigene Beschriftung (optional)', type: 'text' },
        { key: 'showLabel', label: 'Beschriftung anzeigen', type: 'checkbox' },
    ],

    thumb(c, r, config, colors) {
        const s = symbolFor(config.symbol);
        const fs = Math.min(r.w * 0.14, r.h * 0.14);
        c.fillStyle = colors.accent;
        c.beginPath(); c.arc(r.x + r.w / 2, r.y + r.h * 0.4, Math.min(r.w, r.h) * 0.25, 0, Math.PI * 2); c.fill();
        c.fillStyle = colors.fg;
        c.font = `700 ${fs}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.fillText(config.customLabel || s.label, r.x + r.w / 2, r.y + r.h * 0.85, r.w * 0.9);
        c.textAlign = 'left';
    },
};
