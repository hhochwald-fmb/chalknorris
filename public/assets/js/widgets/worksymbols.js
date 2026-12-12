// Arbeitssymbole: Sozialform bzw. Arbeitsweise groß anzeigen. Antippen öffnet die Auswahl.

import { el, icon } from '../core/ui.js';
import { watchTodo, firstTodoSteps } from '../screen/todo-link.js';
import { screenScopeField } from './common.js';

/** Gruppen für die Auswahl (Reihenfolge = Anzeige). */
export const SYMBOL_GROUPS = [
    { value: 'social', label: 'Sozialform' },
    { value: 'work', label: 'Arbeiten' },
    { value: 'media', label: 'Medien' },
    { value: 'class', label: 'Klasse & Ordnung' },
];

export const SYMBOLS = [
    // Sozialform
    { value: 'einzel', label: 'Einzelarbeit', icon: 'user', group: 'social' },
    { value: 'partner', label: 'Partnerarbeit', icon: 'users', group: 'social' },
    { value: 'gruppe', label: 'Gruppenarbeit', icon: 'users-round', group: 'social' },
    { value: 'plenum', label: 'Plenum', icon: 'presentation', group: 'social' },
    { value: 'tps', label: 'Think – Pair – Share', icon: 'repeat-2', group: 'social' },
    { value: 'experten', label: 'Expertengruppen', icon: 'graduation-cap', group: 'social' },
    { value: 'stationen', label: 'Stationenarbeit', icon: 'map-pinned', group: 'social' },
    { value: 'galerie', label: 'Galeriegang', icon: 'frame', group: 'social' },
    { value: 'helfen', label: 'Gegenseitig helfen', icon: 'hand-helping', group: 'social' },
    { value: 'diskutieren', label: 'Diskutieren', icon: 'message-circle-more', group: 'social' },
    { value: 'vortrag', label: 'Vortrag', icon: 'megaphone', group: 'social' },
    { value: 'praesentieren', label: 'Präsentieren', icon: 'projector', group: 'social' },
    { value: 'rollenspiel', label: 'Rollenspiel', icon: 'theater', group: 'social' },
    // Arbeiten
    { value: 'lesen', label: 'Lesen', icon: 'book-open-text', group: 'work' },
    { value: 'markieren', label: 'Markieren', icon: 'highlighter', group: 'work' },
    { value: 'schreiben', label: 'Schreiben', icon: 'notebook-pen', group: 'work' },
    { value: 'hefteintrag', label: 'Hefteintrag', icon: 'notebook-text', group: 'work' },
    { value: 'notieren', label: 'Notizen machen', icon: 'sticky-note', group: 'work' },
    { value: 'zeichnen', label: 'Zeichnen', icon: 'pencil-ruler', group: 'work' },
    { value: 'rechnen', label: 'Rechnen', icon: 'calculator', group: 'work' },
    { value: 'messen', label: 'Messen', icon: 'ruler', group: 'work' },
    { value: 'experiment', label: 'Experimentieren', icon: 'flask-conical', group: 'work' },
    { value: 'beobachten', label: 'Beobachten', icon: 'eye', group: 'work' },
    { value: 'recherchieren', label: 'Recherchieren', icon: 'search', group: 'work' },
    { value: 'vergleichen', label: 'Vergleichen', icon: 'scale', group: 'work' },
    { value: 'ordnen', label: 'Ordnen / Zuordnen', icon: 'list-checks', group: 'work' },
    { value: 'nachdenken', label: 'Nachdenken', icon: 'lightbulb', group: 'work' },
    { value: 'fragen', label: 'Fragen stellen', icon: 'message-square', group: 'work' },
    { value: 'ueben', label: 'Üben', icon: 'dumbbell', group: 'work' },
    { value: 'kontrollieren', label: 'Kontrollieren', icon: 'check-check', group: 'work' },
    { value: 'basteln', label: 'Basteln', icon: 'scissors', group: 'work' },
    { value: 'knobeln', label: 'Knobeln', icon: 'puzzle', group: 'work' },
    { value: 'spielen', label: 'Spielen', icon: 'gamepad-2', group: 'work' },
    { value: 'test', label: 'Test', icon: 'file-pen-line', group: 'work' },
    // Medien
    { value: 'computer', label: 'Am Computer', icon: 'laptop', group: 'media' },
    { value: 'tablet', label: 'Tablet', icon: 'tablet-smartphone', group: 'media' },
    { value: 'video', label: 'Video ansehen', icon: 'clapperboard', group: 'media' },
    { value: 'hoeren', label: 'Hören (Kopfhörer)', icon: 'headphones', group: 'media' },
    { value: 'fotografieren', label: 'Fotografieren', icon: 'camera', group: 'media' },
    { value: 'filmen', label: 'Video aufnehmen', icon: 'video', group: 'media' },
    { value: 'aufnehmen', label: 'Ton aufnehmen', icon: 'mic', group: 'media' },
    { value: 'abstimmen', label: 'Abstimmen', icon: 'vote', group: 'media' },
    { value: 'musik', label: 'Musik', icon: 'music', group: 'media' },
    // Klasse & Ordnung
    { value: 'still', label: 'Stillarbeit', icon: 'volume-x', group: 'class' },
    { value: 'fluestern', label: 'Flüstern', icon: 'messages-square', group: 'class' },
    { value: 'zuhoeren', label: 'Zuhören', icon: 'ear', group: 'class' },
    { value: 'melden', label: 'Melden', icon: 'hand', group: 'class' },
    { value: 'platz', label: 'Auf den Platz', icon: 'armchair', group: 'class' },
    { value: 'material', label: 'Material holen', icon: 'package', group: 'class' },
    { value: 'handy', label: 'Handy weg', icon: 'phone-off', group: 'class' },
    { value: 'schutzbrille', label: 'Schutzbrille auf', icon: 'glasses', group: 'class' },
    { value: 'warten', label: 'Kurz warten', icon: 'hourglass', group: 'class' },
    { value: 'fertig', label: 'Fertig? Melde dich', icon: 'circle-check-big', group: 'class' },
    { value: 'feedback', label: 'Feedback', icon: 'thumbs-up', group: 'class' },
    { value: 'hausaufgabe', label: 'Hausaufgabe', icon: 'house', group: 'class' },
    { value: 'aufraeumen', label: 'Aufräumen', icon: 'brush', group: 'class' },
    { value: 'lueften', label: 'Lüften', icon: 'wind', group: 'class' },
    { value: 'bewegung', label: 'Bewegungspause', icon: 'footprints', group: 'class' },
    { value: 'pause', label: 'Pause', icon: 'coffee', group: 'class' },
];

export function symbolFor(value) {
    return SYMBOLS.find((s) => s.value === value) ?? SYMBOLS[0];
}

/** Auswahlliste aller Symbole, nach Gruppen sortiert – gleich in allen Widgets. */
export function symbolOptions({ none = false } = {}) {
    const list = none ? [{ value: '', label: '– keine –' }] : [];
    for (const g of SYMBOL_GROUPS) {
        list.push(...SYMBOLS.filter((s) => s.group === g.value).map((s) => ({ value: s.value, label: s.label, group: g.label })));
    }
    return list;
}

export default {
    type: 'worksymbols',
    label: 'Arbeitssymbole',
    icon: 'hand',
    size: { w: 18, h: 30 },
    defaults: () => ({ symbol: 'einzel', showLabel: true, customLabel: '', link: false, linkLabel: 'symbol' }),

    render(body, config, ctx) {
        let cfg = config;
        const btn = el('button', { type: 'button', class: 'ws-main', title: 'Symbol wechseln' });
        const picker = el('div', { class: 'ws-picker no-drag', role: 'listbox', hidden: true });
        body.append(el('div', { class: 'ws' }, btn, picker));

        let snap = null;
        let stopWatch = null;
        let lastKey = '';

        function draw() {
            if (cfg.link) return drawLinked();
            const s = symbolFor(cfg.symbol);
            btn.replaceChildren(icon(s.icon, 'ws-icon'), el('span', { class: 'ws-label', hidden: !cfg.showLabel }, cfg.customLabel || s.label));
            btn.setAttribute('aria-label', `Arbeitsform: ${cfg.customLabel || s.label}. Antippen zum Wechseln.`);
            btn.title = 'Symbol wechseln';
        }

        /** Gekoppelt: Symbol des aktuellen Todo-Schritts (vor dem Start: erster Schritt). */
        function drawLinked() {
            const step = snap?.step;
            const s = step?.isBreak ? symbolFor('pause') : step?.social ? symbolFor(step.social) : null;
            const label = cfg.linkLabel === 'step' ? (step?.title || s?.label || '') : (s?.label ?? step?.title ?? '');
            const key = `${s?.value}|${label}|${cfg.showLabel}|${snap?.count ? 1 : 0}`;
            // Nur bei echter Änderung neu zeichnen (die Kopplung meldet sich jede Sekunde wegen der Restzeit)
            if (key === lastKey) return;
            btn.replaceChildren(
                s ? icon(s.icon, 'ws-icon') : icon('circle-dashed', 'ws-icon ws-icon-empty'),
                el('span', { class: 'ws-label', hidden: !cfg.showLabel }, snap?.count ? (label || 'ohne Sozialform') : 'Keine Todo-Liste'));
            btn.title = 'Gekoppelt mit der Todo-Liste';
            btn.setAttribute('aria-label', `Arbeitsform aus der Todo-Liste: ${label || 'keine'}`);
            // Kurz hervorheben, wenn das Symbol wechselt
            if (lastKey && key !== lastKey) {
                btn.classList.remove('is-changed');
                void btn.offsetWidth;
                btn.classList.add('is-changed');
            }
            lastKey = key;
        }
        btn.addEventListener('animationend', () => btn.classList.remove('is-changed'));

        function setLink() {
            stopWatch?.();
            lastKey = '';
            stopWatch = null;
            body.classList.toggle('is-linked', !!cfg.link);
            if (cfg.link) {
                picker.hidden = true;
                stopWatch = watchTodo((x) => { snap = x; drawLinked(); }, () => firstTodoSteps(ctx.env?.screens));
            } else {
                draw();
            }
        }
        // Auswahl nach Gruppen, mit Überschriften
        for (const g of SYMBOL_GROUPS) {
            picker.append(el('div', { class: 'ws-group' }, g.label));
            picker.append(...SYMBOLS.filter((x) => x.group === g.value).map((s) => {
                const b = el('button', { type: 'button', class: 'ws-option', role: 'option', title: s.label }, icon(s.icon), el('span', {}, s.label));
                b.addEventListener('click', () => {
                    cfg = { ...cfg, symbol: s.value, customLabel: '' };
                    ctx.updateConfig({ symbol: s.value, customLabel: '' });
                    picker.hidden = true;
                    draw();
                });
                return b;
            }));
        }
        btn.addEventListener('click', () => { if (!cfg.link) picker.hidden = !picker.hidden; });
        setLink();
        return {
            update(c) {
                const was = !!cfg.link;
                cfg = c;
                lastKey = '';
                if (was !== !!cfg.link) setLink(); else draw();
            },
            destroy() { stopWatch?.(); },
        };
    },

    settings: (config, env = {}) => [
        { key: 'link', label: 'Mit Todo-Liste koppeln', type: 'checkbox' },
        { type: 'hint', text: 'Zeigt automatisch das Symbol des aktuellen Schritts der Todo-Liste – auch auf Screens, auf denen die Liste selbst nicht zu sehen ist.', showIf: (c) => c.link },
        { key: 'showEverywhere', label: 'Beim Präsentieren auch auf anderen Screens zeigen', type: 'checkbox', showIf: (c) => c.link },
        screenScopeField(env, (c) => c.link),
        { key: 'linkLabel', label: 'Beschriftung', type: 'segmented', options: [{ value: 'symbol', label: 'Name des Symbols' }, { value: 'step', label: 'Titel des Schritts' }], showIf: (c) => c.link },
        { key: 'symbol', label: 'Symbol', showIf: (c) => !c.link, type: 'select', options: symbolOptions() },
        { key: 'customLabel', label: 'Eigene Beschriftung (optional)', type: 'text', showIf: (c) => !c.link },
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
