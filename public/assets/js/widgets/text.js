// Text-Widget: Rich Text mit Fett, Kursiv, Unterstrichen, Listen, Farben und Textmarker aus einer festen Palette,
// Schriftgröße (A−/A+) und Schriftart für markierten Text oder das ganze Feld.
// Bearbeiten per Doppelklick (bzw. zweitem Tipp). Gespeichert wird bereinigtes HTML (nur Klassen, keine Styles).
// TODO(Entscheidung): Formeln (KaTeX) folgen in Phase 6.

import { el, icon } from '../core/ui.js';
import { renderMath } from './math.js';
import { openPopover } from '../core/popover.js';
import { iconPicker } from '../core/icon-picker.js';
import { STICKER_GROUPS } from './stickers.js';

export const TEXT_COLORS = [
    { name: 'ink', hex: '#1c2321', label: 'Schwarz' },
    { name: 'gray', hex: '#6b7280', label: 'Grau' },
    { name: 'red', hex: '#d32f2f', label: 'Rot' },
    { name: 'orange', hex: '#e8710a', label: 'Orange' },
    { name: 'yellow', hex: '#f2b544', label: 'Kreidegelb' },
    { name: 'green', hex: '#2e7d32', label: 'Grün' },
    { name: 'teal', hex: '#00897b', label: 'Türkis' },
    { name: 'blue', hex: '#1565c0', label: 'Blau' },
    { name: 'violet', hex: '#7b1fa2', label: 'Violett' },
    { name: 'pink', hex: '#d81b60', label: 'Pink' },
    { name: 'brown', hex: '#795548', label: 'Braun' },
    { name: 'white', hex: '#ffffff', label: 'Weiß' },
];

/** Textmarker (Hintergrund hinter markiertem Text); „none“ hebt einen Marker wieder auf. */
const MARKERS = [
    { name: 'yellow', label: 'Gelb' },
    { name: 'green', label: 'Grün' },
    { name: 'blue', label: 'Blau' },
    { name: 'pink', label: 'Rosa' },
];

/** Schriften (alle lokal in assets/fonts bzw. Systemschrift). value = Klasse font-… (Feld) bzw. ff-… (Auswahl). */
export const FONTS = [
    { value: 'sans', label: 'Standard', group: 'Gut lesbar' },
    { value: 'hyper', label: 'Gut lesbar', group: 'Gut lesbar' },
    { value: 'school', label: 'Schulschrift', group: 'Gut lesbar' },
    { value: 'serif', label: 'Serifen', group: 'Gut lesbar' },
    { value: 'mono', label: 'Mono', group: 'Gut lesbar' },
    { value: 'hand', label: 'Handschrift', group: 'Schrift & Hand' },
    { value: 'marker', label: 'Filzstift', group: 'Schrift & Hand' },
    { value: 'comic', label: 'Comic', group: 'Schrift & Hand' },
    { value: 'surf', label: 'Schwungschrift', group: 'Schrift & Hand' },
    { value: 'typewriter', label: 'Alte Schreibmaschine', group: 'Schrift & Hand' },
    { value: 'courier', label: 'Schreibmaschine', group: 'Schrift & Hand' },
    { value: 'fraktur', label: 'Fraktur', group: 'Schrift & Hand' },
    { value: 'poster', label: 'Plakat (wie Impact)', group: 'Plakat & Technik' },
    { value: 'caps', label: 'PLAKAT SCHMAL', group: 'Plakat & Technik', short: true },
    { value: 'future', label: 'Future', group: 'Plakat & Technik' },
    { value: 'tech', label: 'Technik', group: 'Plakat & Technik' },
    { value: 'block', label: 'Block', group: 'Plakat & Technik', short: true },
    { value: 'pixel', label: 'Pixel', group: 'Effekt', short: true },
    { value: 'neon', label: 'Neon', group: 'Effekt', short: true },
    { value: 'horror', label: 'Grusel', group: 'Effekt' },
];

/** Stufen für A−/A+ in Prozent der Grundgröße des Feldes (Klasse fz-…; 100 = ohne Klasse). */
const SIZE_STEPS = [60, 75, 90, 100, 115, 135, 160, 200, 250];
/** Feinabstimmung des ganzen Feldes (config.scale, Prozent). */
const SCALE_MIN = 50;
const SCALE_MAX = 250;

const TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'BR', 'P', 'DIV', 'SPAN', 'SUB', 'SUP', 'H2', 'H3']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'IMG', 'VIDEO', 'AUDIO', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'LINK', 'META']);
const CLASS_RE = /^(tc|hl|fs|ta|ff|fz)-[a-z0-9]{1,12}$/;
const ICON_RE = /^ic-[a-z0-9-]{1,40}$/;

/** Sonderzeichen für den Unterricht (Pfeile, Mathe, griechische Buchstaben). */
const SPECIAL_CHARS = '→ ← ↑ ↓ ↔ ⇒ ⇔ ✓ ✗ • ° ± × · ÷ ≈ ≠ ≤ ≥ ∞ √ ∑ ∫ ∆ Δ Ω α β γ δ ε η λ μ π ρ σ τ φ ω ² ³ ⁻ ¹ ₁ ₂ ½ ¼ ¾ ‰ € § „ “ – …'.split(' ');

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
                const keep = [...child.classList].filter((c) => CLASS_RE.test(c) && !(match && c.startsWith('tc-')));
                if (match) keep.push(`tc-${match.name}`);
                if (keep.length) span.className = keep.join(' ');
                span.append(...child.childNodes);
                child.replaceWith(span);
                walk(span);
                if (!keep.length) span.replaceWith(...span.childNodes); // z. B. A− zurück auf 100 %
                continue;
            }
            walk(child);
            if (!TAGS.has(child.tagName)) { child.replaceWith(...child.childNodes); continue; }
            const classes = [...child.classList].filter((c) => CLASS_RE.test(c) || (child.tagName === 'SPAN' && ICON_RE.test(c)));
            for (const a of [...child.attributes]) child.removeAttribute(a.name);
            if (classes.length) child.className = classes.join(' ');
        }
    };
    walk(root);
    return root.innerHTML;
}

/** Icon-Platzhalter (<span class="ic-name">) mit dem SVG aus dem Sprite füllen. */
function hydrateIcons(root) {
    for (const span of root.querySelectorAll('span[class^="ic-"]')) {
        const name = [...span.classList].find((c) => ICON_RE.test(c))?.slice(3);
        if (!name) continue;
        span.replaceChildren(icon(name));
        span.contentEditable = 'false';
    }
}

/** Fenster „Symbol einfügen“: Icons, Emojis, Sonderzeichen. */
function symbolPicker(onIcon, onText) {
    const tabs = [['icons', 'Icons'], ['emoji', 'Emoji'], ['chars', 'Zeichen']];
    const body = el('div', { class: 'symbol-body' });
    const tabBar = el('div', { class: 'segmented symbol-tabs' });
    const show = (key) => {
        tabBar.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tab === key)));
        if (key === 'icons') body.replaceChildren(iconPicker({ compact: true, onPick: onIcon }));
        else if (key === 'emoji') body.replaceChildren(el('div', { class: 'icon-pick-list' }, ...STICKER_GROUPS.map((g) => el('div', {},
            el('div', { class: 'icon-pick-title' }, g.label),
            el('div', { class: 'sticker-pick' }, ...g.emojis.map((e) => charBtn(e)))))));
        else body.replaceChildren(el('div', { class: 'char-pick' }, ...SPECIAL_CHARS.map((c) => charBtn(c))));
    };
    const charBtn = (ch) => {
        const b = el('button', { type: 'button' }, ch);
        b.addEventListener('click', () => onText(ch));
        return b;
    };
    for (const [key, label] of tabs) {
        const b = el('button', { type: 'button', dataset: { tab: key } }, label);
        b.addEventListener('click', () => show(key));
        tabBar.append(b);
    }
    show('icons');
    return el('div', { class: 'symbol-picker' }, tabBar, body);
}

/** Klassen mit diesem Präfix entfernen (z. B. „fz“ → fz-135). */
function dropPrefix(node, prefix) {
    for (const c of [...node.classList]) if (c.startsWith(`${prefix}-`)) node.classList.remove(c);
    if (!node.classList.length) node.removeAttribute('class');
}

/**
 * Markierten Text mit einer Klasse versehen (prefix-value; value null = Klasse entfernen).
 * Trick: execCommand('fontSize', 7) umschließt die Auswahl über Absätze hinweg mit <font size="7">;
 * daraus wird hier an Ort und Stelle <font class="…"> (die Auswahl bleibt so erhalten). Beim Speichern
 * macht sanitizeHtml daraus <span class="…">.
 */
function wrapSelection(content, prefix, value) {
    document.execCommand('styleWithCSS', false, false);
    document.execCommand('fontSize', false, '7');
    for (const f of content.querySelectorAll('font[size="7"]')) {
        f.removeAttribute('size');
        dropPrefix(f, prefix);
        for (const inner of f.querySelectorAll('[class]')) dropPrefix(inner, prefix);
        if (value) f.classList.add(`${prefix}-${value}`);
    }
    content.dispatchEvent(new Event('input'));
}

/** Aktuelle Größenstufe am Anfang der Auswahl (gemessen relativ zur Grundgröße des Feldes). */
function currentStep(content) {
    const sel = window.getSelection();
    let node = sel.rangeCount ? sel.getRangeAt(0).startContainer : content;
    if (node.nodeType !== Node.ELEMENT_NODE) node = node.parentElement;
    if (!content.contains(node)) node = content;
    const base = parseFloat(getComputedStyle(content).fontSize) || 1;
    const pct = (parseFloat(getComputedStyle(node).fontSize) / base) * 100;
    let best = 0;
    SIZE_STEPS.forEach((v, i) => { if (Math.abs(v - pct) < Math.abs(SIZE_STEPS[best] - pct)) best = i; });
    return best;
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

function toolbar(content, actions) {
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
    const textBtn = (text, cls, label, fn) => {
        const b = el('button', { type: 'button', class: `tt-btn tt-text ${cls}`, title: label, 'aria-label': label }, text);
        b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); fn(ev); });
        return b;
    };
    const pick = (fn) => (ev) => { ev.preventDefault(); fn(ev.currentTarget); };
    return el('div', { class: 'text-toolbar no-drag', role: 'toolbar', 'aria-label': 'Textformat' },
        btn('bold', 'Fett (Strg+B)', cmd('bold')),
        btn('italic', 'Kursiv (Strg+I)', cmd('italic')),
        btn('underline', 'Unterstrichen (Strg+U)', cmd('underline')),
        btn('list', 'Aufzählung', cmd('insertUnorderedList')),
        btn('list-ordered', 'Nummerierung', cmd('insertOrderedList')),
        btn('smile-plus', 'Symbol einfügen', pick(actions.symbols)),
        el('span', { class: 'tt-sep' }),
        textBtn('A−', 'tt-smaller', 'Kleiner (markierter Text, sonst ganzes Feld)', () => actions.size(-1)),
        textBtn('A+', 'tt-bigger', 'Größer (markierter Text, sonst ganzes Feld)', () => actions.size(1)),
        btn('case-sensitive', 'Schriftart', pick(actions.fonts)),
        btn('palette', 'Farbe und Textmarker', pick(actions.colors)),
        el('span', { class: 'tt-sep' }),
        btn('eraser', 'Formatierung entfernen', cmd('removeFormat')));
}

/** Fenster „Schriftart“: jede Schrift in sich selbst als Vorschau. */
function fontPicker(current, onPick) {
    const groups = [...new Set(FONTS.map((f) => f.group))];
    return el('div', { class: 'font-pick' }, ...groups.map((g) => el('div', { class: 'font-pick-group' },
        el('div', { class: 'icon-pick-title' }, g),
        ...FONTS.filter((f) => f.group === g).map((f) => {
            const b = el('button', { type: 'button', class: 'font-pick-item', 'aria-pressed': String(current === f.value) },
                el('span', { class: `ff-${f.value}` }, f.label),
                f.short ? el('small', { class: 'font-pick-note' }, 'nur kurze Überschriften') : null);
            b.addEventListener('click', () => onPick(f.value));
            return b;
        }))));
}

/** Fenster „Farbe“: Textfarben und Textmarker. */
function colorPicker(onColor, onMarker) {
    const swatch = (cls, label, fn) => {
        const b = el('button', { type: 'button', class: `tt-color ${cls}`, title: label, 'aria-label': label });
        b.addEventListener('click', fn);
        return b;
    };
    return el('div', { class: 'color-pick' },
        el('div', { class: 'icon-pick-title' }, 'Textfarbe'),
        el('div', { class: 'color-pick-row' }, ...TEXT_COLORS.map((c) => swatch(`tc-swatch-${c.name}`, `Farbe ${c.label}`, () => onColor(c.hex)))),
        el('div', { class: 'icon-pick-title' }, 'Textmarker'),
        el('div', { class: 'color-pick-row' },
            ...MARKERS.map((m) => swatch(`hl-swatch-${m.name}`, `Textmarker ${m.label}`, () => onMarker(m.name))),
            swatch('hl-swatch-none', 'Textmarker entfernen', () => onMarker(null))));
}

export default {
    type: 'text',
    label: 'Text',
    icon: 'type',
    size: { w: 30, h: 28 },
    defaults: () => ({ html: '', size: 'm', align: 'left', note: '', font: 'sans', scale: 100, math: true }),

    render(body, config, ctx) {
        const content = el('div', { class: 'text-content', 'data-placeholder': ctx.editing ? 'Doppelklick zum Schreiben' : '' });
        const wrap = el('div', { class: 'text-wrap' }, content);
        body.append(wrap);
        let bar = null;
        let timer = null;

        let cfg = config;
        const scaleOf = (c) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, Number(c.scale) || 100));
        const showMath = () => { if (cfg.math !== false && !content.isContentEditable) renderMath(content, () => !content.isContentEditable); };
        const apply = (c) => {
            cfg = c;
            wrap.className = `text-wrap fs-${c.size} ta-${c.align} note-${c.note || 'theme'} font-${c.font || 'sans'}`;
            content.style.setProperty('--tscale', String(scaleOf(c) / 100));
            if (document.activeElement !== content) {
                content.innerHTML = sanitizeHtml(c.html);
                hydrateIcons(content);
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
                hydrateIcons(content);
                content.contentEditable = 'true';
                content.classList.add('no-drag');
                bar = toolbar(content, { symbols: openSymbols, fonts: openFonts, colors: openColors, size: changeSize });
                const node = body.closest('.widget');
                node?.classList.add('is-text-editing');
                node?.append(bar);
                placeBar();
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
                if (picking) return; // Symbolfenster offen: Bearbeitung läuft weiter
                finishEdit();
            });
            /**
             * Formatierungsleiste ganz sichtbar halten: über dem Textfeld, sonst darunter, sonst innen unten (oben steht meist der Text).
             * Gemessen an der Tafel, denn alles außerhalb wird abgeschnitten.
             */
            function placeBar() {
                const node = body.closest('.widget');
                const board = node?.closest('.stage');
                if (!bar || !node || !board) return;
                const b = board.getBoundingClientRect();
                const r = node.getBoundingClientRect();
                bar.style.maxWidth = `${Math.max(200, Math.min(640, b.width - 8))}px`;
                const need = bar.offsetHeight + 14;
                const above = r.top - b.top >= need;
                const below = !above && b.bottom - r.bottom >= need;
                node.classList.toggle('tt-above', above);
                node.classList.toggle('tt-below', below);
                node.classList.toggle('tt-inside', !above && !below);
                node.classList.toggle('tt-right', r.left + bar.offsetWidth > b.right - 4);
            }
            function finishEdit() {
                clearTimeout(timer);
                save();
                content.contentEditable = 'false';
                content.classList.remove('no-drag');
                bar?.remove();
                bar = null;
                body.closest('.widget')?.classList.remove('is-text-editing', 'tt-above', 'tt-below', 'tt-inside', 'tt-right');
                content.innerHTML = sanitizeHtml(content.innerHTML);
                hydrateIcons(content);
                showMath();
            }

            // Symbol einfügen: Auswahl merken, Fenster öffnen, danach an der Stelle einfügen
            let picking = false;
            let savedRange = null;
            const restoreRange = () => {
                content.focus();
                const sel = window.getSelection();
                sel.removeAllRanges();
                if (savedRange && content.contains(savedRange.startContainer)) sel.addRange(savedRange);
                else { sel.selectAllChildren(content); sel.collapseToEnd(); }
            };
            const insertNode = (node) => {
                restoreRange();
                const range = window.getSelection().getRangeAt(0);
                range.deleteContents();
                range.insertNode(node);
                range.setStartAfter(node);
                range.collapse(true);
                savedRange = range.cloneRange();
                content.dispatchEvent(new Event('input'));
            };
            const rememberRange = () => {
                const sel = window.getSelection();
                savedRange = sel.rangeCount && content.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
            };
            const hasSelection = () => !!savedRange && !savedRange.collapsed;
            /** Feldweite Einstellung ändern (eigenes Widget bekommt kein update(), daher selbst anwenden). */
            const setField = (patch) => {
                ctx.updateConfig(patch);
                apply({ ...cfg, ...patch });
            };
            /** Fenster neben der Leiste öffnen; die Bearbeitung läuft weiter, danach gilt die alte Auswahl. */
            function openPicker(anchor, node, label, className) {
                rememberRange();
                picking = true;
                return openPopover(anchor, node, {
                    label,
                    className,
                    onClose: (reason, target) => {
                        picking = false;
                        if (reason === 'outside' && !content.contains(target) && !bar?.contains(target)) finishEdit();
                        else if (reason !== 'outside') restoreRange();
                    },
                });
            }
            /** Aktion an der gemerkten Auswahl ausführen und die neue Auswahl merken. */
            const atRange = (fn) => {
                restoreRange();
                fn();
                rememberRange();
            };

            function changeSize(dir) {
                rememberRange();
                if (hasSelection()) {
                    atRange(() => {
                        const i = Math.min(SIZE_STEPS.length - 1, Math.max(0, currentStep(content) + dir));
                        wrapSelection(content, 'fz', SIZE_STEPS[i] === 100 ? null : String(SIZE_STEPS[i]));
                    });
                } else {
                    setField({ scale: Math.min(SCALE_MAX, Math.max(SCALE_MIN, scaleOf(cfg) + dir * 10)) });
                    content.focus();
                }
            }
            function openFonts(anchor) {
                let close = null;
                close = openPicker(anchor, fontPicker(cfg.font || 'sans', (value) => {
                    if (hasSelection()) atRange(() => wrapSelection(content, 'ff', value === (cfg.font || 'sans') ? null : value));
                    else setField({ font: value });
                    close?.();
                }), 'Schriftart', 'font-popover');
            }
            function openColors(anchor) {
                let close = null;
                close = openPicker(anchor, colorPicker(
                    (hex) => {
                        atRange(() => {
                            document.execCommand('styleWithCSS', false, false);
                            document.execCommand('foreColor', false, hex);
                            content.dispatchEvent(new Event('input'));
                        });
                        close?.();
                    },
                    (name) => {
                        if (hasSelection()) atRange(() => wrapSelection(content, 'hl', name ?? 'none'));
                        close?.();
                    },
                ), 'Farbe', 'color-popover');
            }

            function openSymbols(anchor) {
                rememberRange();
                picking = true;
                openPopover(anchor, symbolPicker(
                    (name) => {
                        const span = el('span', { class: `ic-${name}` });
                        hydrateIcons(el('div', {}, span));
                        insertNode(span);
                        // Danach ein schmales Leerzeichen, damit der Cursor hinter dem Icon weiterschreiben kann
                        insertNode(document.createTextNode('\u200A'));
                    },
                    (text) => insertNode(document.createTextNode(text)),
                ), {
                    label: 'Symbol einfügen',
                    className: 'symbol-popover',
                    onClose: (reason, target) => {
                        picking = false;
                        // Klick in den Text oder die Leiste: weiter bearbeiten; Klick woanders: fertig
                        if (reason === 'outside' && !content.contains(target) && !bar?.contains(target)) finishEdit();
                        else if (reason !== 'outside') restoreRange();
                    },
                });
            }
        }

        return {
            update(c) { apply(c); },
            destroy() { clearTimeout(timer); bar?.remove(); },
        };
    },

    settings: () => [
        { key: 'size', label: 'Schriftgröße', type: 'segmented', options: SIZES },
        { key: 'align', label: 'Ausrichtung', type: 'segmented', options: [{ value: 'left', label: 'Links' }, { value: 'center', label: 'Mitte' }, { value: 'right', label: 'Rechts' }] },
        { key: 'scale', label: 'Feinabstimmung der Größe (%)', type: 'number', min: SCALE_MIN, max: SCALE_MAX, step: 10, hint: 'Auch über A− / A+ in der Formatierungsleiste, wenn nichts markiert ist.' },
        { key: 'font', label: 'Schrift', type: 'select', options: FONTS },
        { key: 'note', label: 'Karte', type: 'segmented', options: NOTES },
        { key: 'math', label: 'Formeln darstellen ($…$ im Text, $$…$$ als eigene Zeile)', type: 'checkbox' },
        { type: 'hint', text: 'Formeln in LaTeX-Schreibweise, z. B. $F = m \\cdot a$ oder $$v = \\frac{s}{t}$$. Ein Dollarzeichen schreibst du als \\$.', showIf: (c) => c.math !== false },
        { type: 'hint', text: 'Text bearbeiten: Doppelklick auf das Widget. Formatieren über die Leiste, die dann erscheint: Größe, Schriftart, Farbe und Textmarker wirken auf markierten Text, ohne Markierung auf das ganze Feld (Farbe: auf das Weiterschreiben).' },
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
