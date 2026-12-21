// Glücksrad ohne Browser: Felder, gezogene Felder, Zielwinkel und Farben.
// Aufruf: node tests/js/wheel.test.mjs
import assert from 'node:assert/strict';
import {
    WHEEL_MAX, indexAt, inkFor, parseItems, remainingIndices, segmentColors, shortLabel, targetRotation,
} from '../../public/assets/js/widgets/wheel-logic.js';

// Felder lesen
assert.deepEqual(parseItems(' A \n\nB\n  \nC'), ['A', 'B', 'C']);
assert.equal(parseItems(Array.from({ length: 80 }, (_, i) => `F${i}`).join('\n')).length, WHEEL_MAX);
assert.equal(parseItems('x'.repeat(200))[0].length, 80);
assert.deepEqual(parseItems(undefined), []);

// Gezogene Felder: Doppelte zählen einzeln
assert.deepEqual(remainingIndices(['A', 'B', 'C'], ['B']), [0, 2]);
assert.deepEqual(remainingIndices(['Joker', 'A', 'Joker'], ['Joker']), [1, 2]);
assert.deepEqual(remainingIndices(['Joker', 'A', 'Joker'], ['Joker', 'Joker', 'A']), []);
assert.deepEqual(remainingIndices(['A', 'B'], ['Weg']), [0, 1]);

// Zeiger und Zielwinkel: das Rad bleibt genau auf dem gewünschten Feld stehen
for (const n of [1, 2, 3, 7, 12, 60]) {
    for (let index = 0; index < n; index++) {
        for (const offset of [0.15, 0.5, 0.85]) {
            for (const current of [0, 123.4, -50, 7200.5]) {
                const to = targetRotation(current, index, n, offset, 5);
                assert.equal(indexAt(to, n), index, `n=${n} index=${index} offset=${offset} von ${current}`);
                assert.ok(to - current >= 5 * 360 && to - current < 6 * 360, 'mindestens 5, höchstens 6 Umdrehungen');
            }
        }
    }
}
assert.equal(indexAt(0, 4), 0);
assert.equal(indexAt(-91, 4), 1); // gegen den Uhrzeigersinn gedreht → Feld 1 unter dem Zeiger
assert.equal(indexAt(10, 0), -1);

// Farben: Nachbarn am Übergang letztes → erstes Feld nie gleich
const pal = ['#111111', '#222222', '#333333'];
for (let n = 2; n <= 20; n++) {
    const c = segmentColors(n, pal);
    for (let i = 0; i < n; i++) assert.notEqual(c[i], c[(i + 1) % n], `n=${n} Feld ${i}`);
}

// Schriftfarbe lesbar
assert.equal(inkFor('#111111'), '#ffffff');
assert.equal(inkFor('#fff59d'), '#1c2321');
assert.equal(inkFor('#fdd835'), '#1c2321');

assert.equal(shortLabel('Kurz', 10), 'Kurz');
assert.equal(shortLabel('Photosynthese', 6), 'Photo…');

console.log('wheel: ok');
