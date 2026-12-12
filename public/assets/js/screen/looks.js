// Aussehen pro Widget: Stil (Karte, Flach, Umriss, Notizzettel, Kreide, ruhige Muster …) und Farbe.
// Gespeichert als widget.look = { style, color }; die Bühne setzt daraus data-Attribute, das CSS (widgets.css) den Rest.

export const LOOK_STYLES = [
    { value: 'auto', label: 'Wie Theme' },
    { value: 'card', label: 'Karte' },
    { value: 'flat', label: 'Flach' },
    { value: 'outline', label: 'Umriss' },
    { value: 'note', label: 'Notizzettel' },
    { value: 'chalk', label: 'Kreide' },
    { value: 'clear', label: 'Ohne Rahmen' },
    { value: 'soft', label: 'Weich' },
    { value: 'glass', label: 'Glas' },
    { value: 'gradient', label: 'Verlauf' },
    { value: 'bar', label: 'Leiste' },
    { value: 'top', label: 'Kopfband' },
    { value: 'pop', label: 'Pop' },
    { value: 'frame', label: 'Doppelrahmen' },
    { value: 'paper', label: 'Klebeband' },
    { value: 'dots', label: 'Punkte' },
    { value: 'grid', label: 'Kariert' },
    { value: 'lines', label: 'Schraffur' },
    { value: 'shapes', label: 'Formen' },
    { value: 'arc', label: 'Bogen' },
];

/** Farben: [Hintergrund (hell), Akzent (kräftig), Schrift auf hellem Grund]. */
export const LOOK_COLORS = {
    yellow: { label: 'Gelb', bg: '#fff3b0', accent: '#b7791f', fg: '#2d2a1f' },
    orange: { label: 'Orange', bg: '#ffe4cc', accent: '#c2410c', fg: '#2d1f14' },
    red: { label: 'Rot', bg: '#fde2e4', accent: '#c62828', fg: '#2a1416' },
    pink: { label: 'Pink', bg: '#fce7f3', accent: '#be185d', fg: '#2a1422' },
    purple: { label: 'Lila', bg: '#ede9fe', accent: '#6d28d9', fg: '#1f1733' },
    blue: { label: 'Blau', bg: '#dbeafe', accent: '#1d4ed8', fg: '#14203a' },
    teal: { label: 'Türkis', bg: '#ccfbf1', accent: '#0f766e', fg: '#10292a' },
    green: { label: 'Grün', bg: '#d8f3dc', accent: '#2e7d32', fg: '#16261a' },
    gray: { label: 'Grau', bg: '#eceae4', accent: '#4b5563', fg: '#1c2321' },
    dark: { label: 'Dunkel', bg: '#1f2522', accent: '#f2b544', fg: '#f4f1e8' },
};

export function normalizeLook(look) {
    const style = LOOK_STYLES.some((s) => s.value === look?.style) ? look.style : 'auto';
    const color = look?.color && LOOK_COLORS[look.color] ? look.color : '';
    return { style, color };
}

/** data-Attribute und CSS-Variablen am Widget-Knoten setzen. */
export function applyLook(node, look) {
    const { style, color } = normalizeLook(look);
    if (style === 'auto') delete node.dataset.lookStyle; else node.dataset.lookStyle = style;
    const c = LOOK_COLORS[color];
    for (const v of ['--look-bg', '--look-accent', '--look-fg']) node.style.removeProperty(v);
    if (c) {
        node.dataset.lookColor = color;
        node.style.setProperty('--look-bg', c.bg);
        node.style.setProperty('--look-accent', c.accent);
        node.style.setProperty('--look-fg', c.fg);
    } else {
        delete node.dataset.lookColor;
    }
}

/** Farben für das Vorschaubild (Canvas) – Annäherung an das CSS. */
export function lookColors(look, colors) {
    const { style, color } = normalizeLook(look);
    const c = LOOK_COLORS[color];
    const out = { ...colors, transparent: false, border: null };
    if (c) {
        out.bg = c.bg;
        out.fg = c.fg;
        out.accent = c.accent;
    }
    if (style === 'note' && !c) { out.bg = LOOK_COLORS.yellow.bg; out.fg = LOOK_COLORS.yellow.fg; }
    if (style === 'outline') { out.transparent = true; out.border = c ? c.accent : colors.fg; out.fg = c ? c.accent : colors.fg; }
    if (style === 'chalk') { out.transparent = true; out.border = '#f7f3e8'; out.fg = '#f7f3e8'; out.accent = c ? c.accent : '#f2b544'; }
    if (style === 'clear') { out.transparent = true; if (c) out.fg = c.accent; }
    if (['bar', 'top', 'pop', 'frame'].includes(style)) out.border = c ? c.accent : colors.accent;
    return out;
}
