// Die KI-Vorlage ist ein JS-Template-String: \n und \\ werden dort beim Erzeugen umgewandelt.
// Dieser Test prüft, dass die Beispiele so ankommen, wie die KI sie als gültiges JSON übernehmen kann.
// Aufruf: node tests/js/ai-template.test.mjs
import { AI_PROMPT } from '../../public/assets/js/library/ai-template.js';
import assert from 'node:assert/strict';

// Beispiel-Ablauf zwischen „FORMAT DES ERGEBNISSES“ und „REGELN“ muss gültiges JSON sein
const fmt = AI_PROMPT.slice(AI_PROMPT.indexOf('FORMAT DES ERGEBNISSES'), AI_PROMPT.indexOf('\nREGELN'));
const example = JSON.parse(fmt.slice(fmt.indexOf('{'), fmt.lastIndexOf('}') + 1));
assert.equal(example.format, 'chalknorris-deck');

// Konfig-Beispiele mit Zeilenumbrüchen: in der Vorlage als \n (zwei Zeichen), parsbar als JSON
for (const key of ['"teams"', '"steps": "Schritt', '"cards"', '"data"', '"functions"']) {
    const i = AI_PROMPT.indexOf(key);
    assert.ok(i > 0, key + ' fehlt');
    const str = AI_PROMPT.slice(i).match(/^"[a-z]+": ("(?:[^"\\\n]|\\.)*")/i);
    assert.ok(str, key + ': String enthält einen echten Zeilenumbruch');
    assert.ok(JSON.parse(str[1]).includes('\n'), key + ': \\n kommt nicht als Zeilenumbruch an');
}

// Formel-Beispiele: doppelte Backslashes, damit sie als JSON zu \cdot bzw. \frac werden
assert.equal(JSON.parse(AI_PROMPT.match(/"\$F = m [^"]*"/)[0]), '$F = m \\cdot a$');
assert.equal(JSON.parse(AI_PROMPT.match(/"\$\$v = [^"]*"/)[0]), '$$v = \\frac{s}{t}$$');

console.log('ai-template: ok');
