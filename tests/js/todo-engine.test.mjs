// Zeitlogik der Todo-Liste mit simulierter Uhr. Aufruf: node tests/js/todo-engine.test.mjs
import { TodoEngine } from '../../public/assets/js/screen/todo-engine.js';
import assert from 'node:assert/strict';
let t = 1_000_000;
const now = () => t;
const steps = [1,2,3,4].map(i => ({ id: 's'+i, title: 'Schritt '+i, duration: 20 }));
const log = [];
const e = new TodoEngine(steps, { mode: 'auto', now });
e.on((n, d) => { if (n !== 'change') log.push(n + (d.index ?? '') + (d.catchUp ? '*' : '')); });
e.start();
assert.equal(e.index, 0);
t += 19_000; e.tick(); assert.equal(e.index, 0);
t += 1_000; e.tick(); assert.equal(e.index, 1);
assert.equal(e.remainingMs(), 20_000, 'nächster Schritt startet exakt am Ende des vorherigen');
// Neuladen: Zustand serialisieren, 25 s später wiederherstellen
const saved = e.serialize();
t += 25_000;
const e2 = new TodoEngine(steps, { mode: 'auto', now, state: saved });
e2.tick();
assert.equal(e2.index, 2); assert.equal(e2.remainingMs(), 15_000);
// +1 min verschiebt das Ende
const endBefore = e2.plan().endAt;
e2.addTime(60);
assert.equal(e2.plan().endAt - endBefore, 60_000);
// Pause hält die Zeit an
e2.pause(); t += 100_000; e2.tick(); assert.equal(e2.index, 2); assert.equal(e2.remainingMs(), 75_000);
e2.start(); t += 75_000; e2.tick(); assert.equal(e2.index, 3);
t += 20_000; e2.tick(); assert.ok(e2.finished);
// Manuell: wartet nach Ablauf
const m = new TodoEngine(steps, { mode: 'manual', now });
m.start(); t += 21_000; m.tick(); assert.equal(m.index, 0); assert.ok(m.ended);
m.start(); assert.equal(m.index, 1);
// −1 min kürzt nicht unter 5 s
m.addTime(-60); assert.ok(m.remainingMs() >= 5000 - 1, 'Restzeit ' + m.remainingMs());
console.log('alle Engine-Tests ok', log.join(' '));
