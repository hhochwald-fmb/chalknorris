// Spiellogik ohne Browser: Wortsuchgitter (Platzierung, Umlaute, Linien) und Quiz-Raster (Format).
// Aufruf: node tests/js/games.test.mjs
import { buildGrid, gridWord, lineCells, parseQuiz } from '../../public/assets/js/widgets/game-logic.js';
import assert from 'node:assert/strict';

// Umlaute und Sonderzeichen
assert.equal(gridWord('Größe'), 'GROESSE');
assert.equal(gridWord('Über-Spannung 2'), 'UEBERSPANNUNG');

// Gitter: jeder Begriff steht an seinen Zellen, gerade Linie, nur A–Z
let seed = 7;
const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const terms = ['Magnet', 'Thermometer', 'Spiegel', 'Stromkreis', 'Lupe', 'Schall', 'Energie', 'Kompass', 'Wärme']
    .map((term) => ({ term, hint: '' }));
for (const level of ['easy', 'medium', 'hard']) {
    for (let run = 0; run < 30; run++) {
        const g = buildGrid(terms, level, random);
        assert.ok(g.size >= 8 && g.size <= 16, 'Größe');
        assert.equal(g.words.length + g.skipped.length, terms.length);
        assert.equal(g.skipped.length, 0, `${level}: alle Begriffe untergebracht`);
        for (const row of g.grid) for (const ch of row) assert.match(ch, /^[A-Z]$/);
        for (const w of g.words) {
            assert.equal(w.cells.map(([r, c]) => g.grid[r][c]).join(''), w.word);
            const line = lineCells(w.cells[0], w.cells.at(-1));
            assert.deepEqual(line, w.cells, 'Zellen bilden eine gerade Linie');
            if (level === 'easy') {
                const [r0, c0] = w.cells[0];
                const [r1, c1] = w.cells[1];
                assert.ok((r1 === r0 && c1 === c0 + 1) || (c1 === c0 && r1 === r0 + 1), 'leicht: nur → und ↓');
            }
        }
    }
}
// Zu lange Begriffe und leere Liste
assert.deepEqual(buildGrid([{ term: 'Elektrizitätsversorgungsunternehmen', hint: '' }], 'easy', random).words, []);
assert.equal(buildGrid([], 'easy').size, 0);

// Linien: schräg erlaubt, „Springer“ nicht
assert.equal(lineCells([0, 0], [3, 3]).length, 4);
assert.equal(lineCells([0, 0], [1, 2]), null);

// Quiz-Raster
const q = parseQuiz('# Mechanik\nEinheit der Kraft? | Newton\nFrage ohne Antwort\n\n# Leer\n# Optik\nWie breitet sich Licht aus? | geradlinig');
assert.equal(q.length, 2, 'leere Kategorie entfällt');
assert.equal(q[0].items[1].a, '');
assert.equal(q[1].items[0].a, 'geradlinig');
assert.equal(parseQuiz('Frage | Antwort')[0].name, 'Fragen');
assert.equal(parseQuiz(Array.from({ length: 9 }, (_, i) => `# K${i}\nF | A`).join('\n')).length, 6);

console.log('games: ok');
