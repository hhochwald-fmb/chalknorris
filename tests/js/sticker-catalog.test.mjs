// Sticker-Katalog und Grafikdateien müssen zusammenpassen.
// Aufruf: node tests/js/sticker-catalog.test.mjs
import { readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { STICKER_NAMES, STICKER_SHEETS, WIDE, getSticker, searchStickers, stickerUrl } from '../../public/assets/js/core/sticker-catalog.js';

const dir = new URL('../../public/assets/stickers/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4));
assert.deepEqual([...files].sort(), [...STICKER_NAMES].sort(), 'Katalog und Dateien weichen ab');

for (const s of STICKER_SHEETS) assert.ok(s.stickers.every(Boolean), `${s.label}: unbekannter Name`);
for (const n of Object.keys(WIDE)) assert.ok(getSticker(n), `WIDE: ${n} fehlt`);

// Grafiken dürfen weder Skripte noch fremde Adressen enthalten; Breite/Höhe braucht das Vorschaubild
for (const f of files) {
    const svg = readFileSync(new URL(`${f}.svg`, dir), 'utf8');
    assert.ok(/^<svg[^>]* width="/.test(svg), `${f}: width fehlt`);
    assert.ok(!/<script|<foreignObject|\son\w+=/i.test(svg), `${f}: aktiver Inhalt`);
    assert.ok(!/(href="|url\()(?!#)/.test(svg), `${f}: Verweis nach außen`);
}

assert.equal(searchStickers('magnet')[0].name, 'magnet');
assert.ok(searchStickers('ostern').length > 5);
assert.equal(searchStickers('   ').length, 0);
assert.equal(stickerUrl('../../etc/passwd'), null);

console.log('sticker-catalog: ok');
