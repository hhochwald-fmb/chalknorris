// Text-Widget: Rich Text mit Fett, Kursiv, Unterstrichen, Listen und Farben aus einer festen Palette.
// Bearbeiten per Doppelklick (bzw. zweitem Tipp). Gespeichert wird bereinigtes HTML.
// TODO(Entscheidung): Formeln (KaTeX) folgen in Phase 6.

import { el, icon } from '../core/ui.js';
import { renderMath } from './math.js';

export const TEXT_COLORS = [
    { name: 'ink', hex: '#1c2321', label: 'Schwarz' },
    { name: 'red', hex: '#d32f2f', label: 'Rot' },
    { name: 'orange', hex: '#e8710a', label: 'Orange' },
    { name: 'green', hex: '#2e7d32', label: 'Grün' },
    { name: 'blue', hex: '#1565c0', label: 'Blau' },
    { name: 'violet', hex: '#7b1fa2', label: 'Violett' },
    { name: 'white', hex: '#ffffff', label: 'Weiß' },
    { name: 'yellow', hex: '#f2b544', label: 'Kreidegelb' },
];

const TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'BR', 'P', 'DIV', 'SPAN', 'SUB', 'SUP', 'H2', 'H3']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'IMG', 'VIDEO', 'AUDIO', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'LINK', 'META']);
const CLASS_RE = /^(tc|hl|fs|ta)-[a-z0-9]{1,12}$/;

/** Gleiche Whitelist wie serverseitig (HtmlSanitizer.php). */
export function sanitizeHtml(html) {
    const doc = new DOMParser().parseFromString(`<div>${html ?? ''}</div>`, 'text/html');
    const root = doc.body.firstChild;
    const walk = (node) => {
        for (const child of [...node.childNodes]) {
            if (child.nodeType === Node.TEXT_NODE) continue;
            if (child.nodeType !== Node.ELEMENT_NODE) { child.remove(); continue; }
            if (DROP.has(child.tagName)) { child.remove(); continue; }
            // <font color> aus execCommand in Palettenklasse umwandeln
            if (child.tagName === 'FONT') {
                const color = (child.getAttribute('color') ?? '').toLowerCase();
                const match = TEXT_COLORS.find((c) => c.hex === color);
                const span = doc.createElement('span');
                if (match) span.className = `tc-${match.name}`;
                span.append(...child.childNodes);
                child.replaceWith(span);
                walk(span);
                continue;
            }
            walk(child);
            if (!TAGS.has(child.tagName)) { child.replaceWith(...child.childNodes); continue; }
            const classes = [...child.classList].filter((c) => CLASS_RE.test(c));
            for (const a of [...child.attributes]) child.removeAttribute(a.name);
            if (classes.length) child.className = classes.join(' ');
        }
    };
    walk(root);
    return root.innerHTML;
}

const SIZES = [
    { value: 's', label: 'Klein' },
    { value: 'm', label: 'Mittel' },
    { value: 'l', label: 'Groß' },
    { value: 'xl', label: 'Riesig' },
];
const NOTES = [
    { value: '', label: 'Theme' },
    { value: 'yellow', label: 'Gelb' },
    { value: 'green', label: 'Grün' },
    { value: 'blue', label: 'Blau' },
    { value: 'pink', label: 'Rosa' },
    { value: 'none', label: 'Ohne Karte' },
];

function toolbar(content) {
    const cmd = (name, value = null) => (ev) => {
        ev.preventDefault();
        content.focus();
        document.execCommand('styleWithCSS', false, false);
        document.execCommand(name, false, value);
        content.dispatchEvent(new Event('input'));
    };
    const btn = (ic, label, fn) => {
        const b = el('button', { type: 'button', class: 'tt-btn', title: label, 'aria-label': label }, icon(ic));
        b.addEventListener('pointerdown', fn);
        return b;
    };
    const colors = TEXT_COLORS.map((c) => {
        const b = el('button', { type: 'button', class: `tt-color tc-swatch-${c.name}`, title: c.label, 'aria-label': `Farbe ${c.label}` });
        b.addEventListener('pointerdown', cmd('foreColor', c.hex));
        return b;
    });
    return el('div', { class: 'text-toolbar no-drag', role: 'toolbar', 'aria-label': 'Textformat' },
        btn('bold', 'Fett (Strg+B)', cmd('bold')),
        btn('italic', 'Kursiv (Strg+I)', cmd('italic')),
        btn('underline', 'Unterstrichen (Strg+U)', cmd('underline')),
        btn('list', 'Aufzählung', cmd('insertUnorderedList')),
        btn('list-ordered', 'Nummerierung', cmd('insertOrderedList')),
        el('span', { class: 'tt-sep' }),
        ...colors,
        el('span', { class: 'tt-sep' }),
        btn('eraser', 'Formatierung entfernen', cmd('removeFormat')));
}

export default {
    type: 'text',
    label: 'Text',
    icon: 'type',
    size: { w: 30, h: 28 },
    defaults: () => ({ html: '', size: 'm', align: 'left', note: '', font: 'sans', math: true }),

    render(body, config, ctx) {
        const content = el('div', { class: 'text-content', 'data-placeholder': ctx.editing ? 'Doppelklick zum Schreiben' : '' });
        const wrap = el('div', { class: 'text-wrap' }, content);
        body.append(wrap);
        let bar = null;
        let timer = null;

        let cfg = config;
        const showMath = () => { if (cfg.math !== false && !content.isContentEditable) renderMath(content, () => !content.isContentEditable); };
        const apply = (c) => {
            cfg = c;
            wrap.className = `text-wrap fs-${c.size} ta-${c.align} note-${c.note || 'theme'} font-${c.font}`;
            if (document.activeElement !== content) {
                content.innerHTML = sanitizeHtml(c.html);
                showMath();
            }
        };
        apply(config);

        const save = () => {
            const html = sanitizeHtml(content.innerHTML);
            ctx.updateConfig({ html }, { coalesce: 'text' });
        };

        if (ctx.editing) {
            const startEdit = () => {
                if (content.isContentEditable) return;
                content.innerHTML = sanitizeHtml(cfg.html); // Formeln wieder als $…$-Quelltext
                content.contentEditable = 'true';
                content.classList.add('no-drag');
                bar = toolbar(content);
                body.closest('.widget')?.append(bar);
                content.focus();
                // Cursor ans Ende setzen
                const sel = window.getSelection();
                sel.selectAllChildren(content);
                sel.collapseToEnd();
            };
            content.addEventListener('dblclick', startEdit);
            body.addEventListener('cn:activate', startEdit);
            content.addEventListener('input', () => {
                clearTimeout(timer);
                timer = setTimeout(save, 300);
            });
            content.addEventListener('paste', (ev) => {
                // Nur reinen Text einfügen
                ev.preventDefault();
                const text = ev.clipboardData.getData('text/plain');
                document.execCommand('insertText', false, text);
            });
            content.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape') content.blur();
                ev.stopPropagation(); // keine Editor-Kürzel beim Schreiben
            });
            content.addEventListener('blur', () => {
                clearTimeout(timer);
                save();
                content.contentEditable = 'false';
                content.classList.remove('no-drag');
                bar?.remove();
                bar = null;
                content.innerHTML = sanitizeHtml(content.innerHTML);
                showMath();
            });
        }

        return {
            update(c) { apply(c); },
            destroy() { clearTimeout(timer); bar?.remove(); },
        };
    },

    settings: () => [
        { key: 'size', label: 'Schriftgröße', type: 'segmented', options: SIZES },
        { key: 'align', label: 'Ausrichtung', type: 'segmented', options: [{ value: 'left', label: 'Links' }, { value: 'center', label: 'Mitte' }, { value: 'right', label: 'Rechts' }] },
        { key: 'font', label: 'Schrift', type: 'segmented', options: [{ value: 'sans', label: 'Standard' }, { value: 'hyper', label: 'Gut lesbar' }, { value: 'mono', label: 'Mono' }] },
        { key: 'note', label: 'Karte', type: 'segmented', options: NOTES },
        { key: 'math', label: 'Formeln darstellen ($…$ im Text, $$…$$ als eigene Zeile)', type: 'checkbox' },
        { type: 'hint', text: 'Formeln in LaTeX-Schreibweise, z. B. $F = m \\cdot a$ oder $$v = \\frac{s}{t}$$. Ein Dollarzeichen schreibst du als \\$.', showIf: (c) => c.math !== false },
        { type: 'hint', text: 'Text bearbeiten: Doppelklick auf das Widget. Formatieren über die Leiste, die dann erscheint.' },
    ],

    thumb(c, r, config, colors) {
        const tmp = document.createElement('div');
        tmp.innerHTML = sanitizeHtml(config.html);
        const text = (tmp.innerText || tmp.textContent || '').replace(/\s+/g, ' ').trim() || 'Text';
        const size = { s: 0.09, m: 0.12, l: 0.17, xl: 0.24 }[config.size] ?? 0.12;
        const fs = Math.max(4, Math.min(r.w, r.h) * size);
        c.fillStyle = colors.fg;
        c.font = `600 ${fs}px Inter, sans-serif`;
        c.textBaseline = 'top';
        const words = text.split(' ');
        let line = '';
        let y = r.y + fs * 0.6;
        for (const w of words) {
            const test = line ? `${line} ${w}` : w;
            if (c.measureText(test).width > r.w - fs * 1.2 && line) {
                c.fillText(line, r.x + fs * 0.6, y);
                line = w;
                y += fs * 1.25;
                if (y > r.y + r.h - fs) return;
            } else {
                line = test;
            }
        }
        c.fillText(line, r.x + fs * 0.6, y);
    },
};
