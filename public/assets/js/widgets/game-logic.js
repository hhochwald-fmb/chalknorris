// Reine Spiellogik ohne DOM (auch in Node testbar): Wortsuchgitter und Quiz-Raster.

const DIRS = {
    easy: [[1, 0], [0, 1]],
    medium: [[1, 0], [0, 1], [1, 1], [1, -1]],
    hard: [[1, 0], [0, 1], [1, 1], [1, -1], [-1, 0], [0, -1], [-1, -1], [-1, 1]],
};
// Füllbuchstaben ungefähr nach deutscher Häufigkeit, damit das Gitter natürlich aussieht
const FILL = 'EEEEEEENNNNNIIIIISSSSRRRRAAAATTTTDDDHHHUUULLLCCGGMMOOBBWFFKKZPVJYXQ';

/** Begriff → Gitterbuchstaben (Umlaute ausgeschrieben, nur A–Z). */
export function gridWord(term) {
    return String(term).toLocaleUpperCase('de-DE')
        .replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS')
        .replace(/[^A-Z]/g, '');
}

/**
 * Erzeugt ein Gitter. random: Funktion () → [0,1) (für Tests austauschbar).
 * @returns {{ size: number, grid: string[][], words: Array<{ term, hint, word, cells: number[][] }>, skipped: string[] }}
 */
export function buildGrid(terms, level = 'medium', random = Math.random) {
    const dirs = DIRS[level] ?? DIRS.medium;
    const list = terms.map((t) => ({ ...t, word: gridWord(t.term) }))
        .filter((t) => t.word.length >= 2)
        .slice(0, 15);
    const longest = Math.max(0, ...list.map((t) => t.word.length));
    if (!list.length) return { size: 0, grid: [], words: [], skipped: [] };
    const letters = list.reduce((s, t) => s + t.word.length, 0);
    let size = Math.max(8, Math.min(16, Math.max(longest, Math.ceil(Math.sqrt(letters * 2.2)))));
    const skippedTooLong = list.filter((t) => t.word.length > 16).map((t) => t.term);
    const fitting = list.filter((t) => t.word.length <= 16).sort((a, b) => b.word.length - a.word.length);
    const pick = (n) => Math.floor(random() * n);

    for (let attempt = 0; attempt < 6; attempt++) {
        const grid = Array.from({ length: size }, () => Array(size).fill(''));
        const placed = [];
        const skipped = [...skippedTooLong];
        for (const t of fitting) {
            let ok = false;
            for (let tries = 0; tries < 300 && !ok; tries++) {
                const [dx, dy] = dirs[pick(dirs.length)];
                const x0 = pick(size);
                const y0 = pick(size);
                const x1 = x0 + dx * (t.word.length - 1);
                const y1 = y0 + dy * (t.word.length - 1);
                if (x1 < 0 || x1 >= size || y1 < 0 || y1 >= size) continue;
                const cells = [...t.word].map((_, i) => [y0 + dy * i, x0 + dx * i]);
                if (!cells.every(([r, c], i) => grid[r][c] === '' || grid[r][c] === t.word[i])) continue;
                cells.forEach(([r, c], i) => { grid[r][c] = t.word[i]; });
                placed.push({ term: t.term, hint: t.hint, word: t.word, cells });
                ok = true;
            }
            if (!ok) skipped.push(t.term);
        }
        // Passt nicht alles, mit größerem Gitter neu versuchen
        if (skipped.length > skippedTooLong.length && size < 16) { size++; continue; }
        for (const row of grid) for (let c = 0; c < size; c++) if (!row[c]) row[c] = FILL[pick(FILL.length)];
        // Reihenfolge der Liste wie eingegeben
        placed.sort((a, b) => terms.findIndex((t) => t.term === a.term) - terms.findIndex((t) => t.term === b.term));
        return { size, grid, words: placed, skipped };
    }
    return { size: 0, grid: [], words: [], skipped: list.map((t) => t.term) };
}

/** Zellen einer geraden Linie (waagrecht, senkrecht, diagonal) von a nach b, sonst null. */
export function lineCells(a, b) {
    const dr = b[0] - a[0];
    const dc = b[1] - a[1];
    if (dr !== 0 && dc !== 0 && Math.abs(dr) !== Math.abs(dc)) return null;
    const n = Math.max(Math.abs(dr), Math.abs(dc));
    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    return Array.from({ length: n + 1 }, (_, i) => [a[0] + sr * i, a[1] + sc * i]);
}

/** „# Kategorie“ gefolgt von Zeilen „Frage | Antwort“ (höchstens 6 Kategorien mit je 6 Fragen). */
export function parseQuiz(text) {
    const cats = [];
    for (const raw of String(text ?? '').split('\n')) {
        const line = raw.trim();
        if (!line) continue;
        if (line.startsWith('#')) { cats.push({ name: line.replace(/^#+\s*/, '') || 'Kategorie', items: [] }); continue; }
        if (!cats.length) cats.push({ name: 'Fragen', items: [] });
        const i = line.indexOf('|');
        const q = (i < 0 ? line : line.slice(0, i)).trim();
        if (q) cats.at(-1).items.push({ q, a: i < 0 ? '' : line.slice(i + 1).trim() });
    }
    return cats.filter((c) => c.items.length).slice(0, 6).map((c) => ({ ...c, items: c.items.slice(0, 6) }));
}
