// Bewegte Hintergründe ohne Browser: jedes Partikelsystem läuft und zeichnet mit einem Ersatz-Canvas,
// Partikel bleiben im Bild, Standbilder sind reproduzierbar.
// Aufruf: node tests/js/motion.test.mjs
import assert from 'node:assert/strict';
import { MOTIONS, SCENES, createSystem, isMotion } from '../../public/assets/js/screen/motion.js';

/** Zeichenkontext, der nur mitzählt und auf ungültige Zahlen achtet. */
function fakeContext() {
    const calls = { nFill: 0, nStroke: 0, ops: [] };
    const check = (name, args) => {
        for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), `${name}: ungültige Zahl ${a}`);
        calls.ops.push(`${name}:${args.filter((a) => typeof a === 'number').map((a) => a.toFixed(2)).join(',')}`);
    };
    const gradient = () => ({ addColorStop: (o, c) => { assert.ok(o >= 0 && o <= 1); assert.ok(!/NaN/.test(c), `Farbe ${c}`); } });
    return new Proxy(calls, {
        get(target, prop) {
            if (prop in target) return target[prop];
            if (prop === 'createRadialGradient' || prop === 'createLinearGradient') return (...a) => { check(prop, a); return gradient(); };
            return (...a) => { check(String(prop), a); if (prop === 'fill') target.nFill++; if (prop === 'stroke' || prop === 'fillRect') target.nStroke++; };
        },
        set(target, prop, value) {
            if (typeof value === 'string') assert.ok(!/NaN|undefined/.test(value), `${String(prop)} = ${value}`);
            return true;
        },
    });
}

const W = 1280;
const H = 720;
assert.equal(MOTIONS.length, 6);
for (const m of MOTIONS) assert.ok(isMotion(m.value));
assert.ok(!isMotion('evil'));
assert.ok(!isMotion(undefined));
for (const sc of SCENES) assert.ok(isMotion(sc.bg.fx), `Szene ${sc.label}`);

for (const { value } of MOTIONS) {
    for (const dark of [true, false]) {
        const sys = createSystem(value, W, H, dark);
        const c = fakeContext();
        sys.draw(c, 0);
        assert.ok(c.nFill + c.nStroke > 0, `${value}: zeichnet etwas`);
        // 2 Minuten bei 30 Bildern/s simulieren, mit gelegentlichen Rucklern
        let t = 0;
        for (let i = 0; i < 3600; i++) {
            const dt = i % 500 === 0 ? 0.1 : 1 / 30;
            t += dt;
            sys.step(dt);
        }
        const after = fakeContext();
        sys.draw(after, t);
        assert.ok(after.nFill + after.nStroke > 0, `${value}: zeichnet nach 2 Minuten noch`);
        // Partikel sind nicht alle aus dem Bild gewandert: genug Kreise liegen innerhalb
        const inside = after.ops.filter((o) => o.startsWith('arc:')).map((o) => o.slice(4).split(',').map(Number))
            .filter(([x, y]) => x > -60 && x < W + 60 && y > -60 && y < H + 60).length;
        if (value !== 'leaves') assert.ok(inside > 10, `${value}: ${inside} Partikel im Bild`);
    }
    // Standbild reproduzierbar
    const a = fakeContext();
    const b = fakeContext();
    createSystem(value, W, H).draw(a, 1.3);
    createSystem(value, W, H).draw(b, 1.3);
    assert.deepEqual(a.ops, b.ops, `${value}: gleiches Standbild`);
}

// Kleine Vorschau (Kacheln im Editor) funktioniert ebenfalls
for (const { value } of MOTIONS) createSystem(value, 160, 100).draw(fakeContext(), 1.3);

console.log('motion: ok');
