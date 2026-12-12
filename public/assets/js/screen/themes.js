// Widget-Themes (Farbschema pro Screen). Die Farben selbst stehen in widgets.css.
export const THEMES = [
    { value: 'light', label: 'Hell', swatch: ['#ffffff', '#1c2321'] },
    { value: 'dark', label: 'Dunkel', swatch: ['#1f2522', '#f4f1e8'] },
    { value: 'chalk', label: 'Kreide', swatch: ['#24463d', '#f7f3e8'] },
    { value: 'glass', label: 'Glas', swatch: ['#ffffffb3', '#1c2321'] },
    { value: 'colorful', label: 'Bunt', swatch: ['#fff1c9', '#3b2f00'] },
];

/** Farben eines Themes für das Zeichnen von Vorschaubildern. */
export const THEME_COLORS = {
    light: { bg: '#ffffff', fg: '#1c2321', muted: '#6b7672', accent: '#1f4a3f' },
    dark: { bg: '#1f2522', fg: '#f4f1e8', muted: '#a7b0ab', accent: '#f2b544' },
    chalk: { bg: 'rgba(23,58,49,0.82)', fg: '#f7f3e8', muted: '#c5d2cc', accent: '#f2b544' },
    glass: { bg: 'rgba(255,255,255,0.72)', fg: '#1c2321', muted: '#5a6662', accent: '#1f4a3f' },
    colorful: { bg: '#fff1c9', fg: '#3b2f00', muted: '#7a6a3a', accent: '#c2410c' },
};

export const COLORFUL = ['#fff1c9', '#dff3e4', '#dbeafe', '#fde2e4', '#ede9fe', '#ffe4cc'];
