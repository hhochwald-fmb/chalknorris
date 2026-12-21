// Glücksrad ohne Browser: Felder lesen, gezogene Felder abziehen, Zielwinkel berechnen, Farben verteilen.
// Winkel in Grad, im Uhrzeigersinn ab 12 Uhr. Feld i belegt auf dem Rad [i·s, (i+1)·s) mit s = 360 / n.
// Das Rad ist um „rotation“ im Uhrzeigersinn gedreht; der Zeiger steht fest oben.

export const WHEEL_MAX = 60;
export const LABEL_MAX = 80;

/** Text → Felder: eine Zeile pro Feld, leere Zeilen weg, höchstens 60 Felder mit je 80 Zeichen. */
export function parseItems(text) {
    return String(text ?? '').split('\n').map((s) => s.trim()).filter(Boolean)
        .slice(0, WHEEL_MAX).map((s) => s.slice(0, LABEL_MAX));
}

/**
 * Indizes der Felder, die noch nicht gezogen wurden. Doppelte Felder (z. B. zweimal „Joker“)
 * zählen einzeln: Jeder Eintrag in drawn streicht genau ein gleichnamiges Feld.
 */
export function remainingIndices(items, drawn = []) {
    const left = new Map();
    for (const d of drawn) left.set(d, (left.get(d) ?? 0) + 1);
    const out = [];
    items.forEach((item, i) => {
        const n = left.get(item) ?? 0;
        if (n > 0) left.set(item, n - 1);
        else out.push(i);
    });
    return out;
}

const mod = (a, m) => ((a % m) + m) % m;

/** Feld unter dem Zeiger bei dieser Drehung. */
export function indexAt(rotation, count) {
    if (count <= 0) return -1;
    return Math.min(count - 1, Math.floor(mod(-rotation, 360) / (360 / count)));
}

/**
 * Enddrehung, bei der der Zeiger auf Feld index steht (offset 0..1: Stelle innerhalb des Feldes),
 * nach mindestens „turns“ vollen Umdrehungen ab der aktuellen Drehung.
 */
export function targetRotation(current, index, count, offset, turns) {
    const s = 360 / count;
    const want = mod(-(index + offset) * s, 360);
    return current + mod(want - current, 360) + 360 * turns;
}

/** Langsam auslaufen wie ein echtes Rad. */
export const easeOut = (t) => 1 - (1 - t) ** 4;

/** Farbe je Feld aus der Palette; das letzte Feld bekommt nie dieselbe Farbe wie das erste. */
export function segmentColors(count, palette) {
    const out = Array.from({ length: count }, (_, i) => palette[i % palette.length]);
    if (count > 1 && out[count - 1] === out[0]) {
        out[count - 1] = palette.find((c) => c !== out[0] && c !== out[count - 2]) ?? out[count - 1];
    }
    return out;
}

/** Schwarz oder Weiß, je nachdem, was auf der Hintergrundfarbe (#rrggbb) besser lesbar ist. */
export function inkFor(hex) {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.32 ? '#1c2321' : '#ffffff';
}

/** Beschriftung kürzen, damit sie ins Feld passt. */
export function shortLabel(text, max) {
    const t = String(text);
    return t.length <= max ? t : `${t.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}
