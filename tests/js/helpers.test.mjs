// Helfersystem ohne Browser: Raster für die Kacheln und Reihenfolge beim Antippen.
// Aufruf: node tests/js/helpers.test.mjs
import assert from 'node:assert/strict';
import { HELPER_STATUSES, bestGrid, nextStatus, statusInfo } from '../../public/assets/js/core/helper-status.js';

// 28 Kinder auf einer 16:9-Fläche → 6 × 5 (breitere Kacheln als 7 × 4, Namen haben mehr Platz)
const wide = bestGrid(28, 1600, 900);
assert.deepEqual([wide.cols, wide.rows], [6, 5]);
assert.ok(wide.size > 1600 / 7, 'breiter als bei 7 Spalten');
// Hohes Widget → mehr Zeilen als Spalten
const tall = bestGrid(28, 600, 1000);
assert.ok(tall.rows > tall.cols, `hoch: ${tall.cols}×${tall.rows}`);
// Alle Kacheln haben Platz
for (const n of [1, 5, 12, 28, 40]) {
    for (const [w, h] of [[1600, 900], [800, 900], [400, 300]]) {
        const g = bestGrid(n, w, h);
        assert.ok(g.cols * g.rows >= n, `n=${n} ${w}×${h}`);
        assert.ok(g.size > 0 && g.size <= w / g.cols + 1e-9);
    }
}
assert.equal(bestGrid(0, 100, 100).size, 0);

// Antippen: arbeitet → Hilfe → fertig → kann helfen → arbeitet
assert.deepEqual(['work', 'help', 'done', 'helper'].map(nextStatus), ['help', 'done', 'helper', 'work']);
assert.equal(nextStatus('quatsch'), 'work');
assert.equal(statusInfo('quatsch').value, 'work');
assert.deepEqual(HELPER_STATUSES.map((s) => s.value), ['work', 'help', 'done', 'helper'], 'gleich wie HelperService::STATUSES');
assert.equal(statusInfo('help').count(1), '1 braucht Hilfe');
assert.equal(statusInfo('help').count(3), '3 brauchen Hilfe');

console.log('helpers: ok');
