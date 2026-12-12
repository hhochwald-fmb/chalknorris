// CSV lesen, ganz im Browser: Zeichensatz (UTF-8 oder Windows-1252 aus Excel), Trennzeichen (; , Tab),
// Anführungszeichen mit "" als Escape. Keine Bibliothek, kein Upload.

/** Bytes in Text umwandeln: UTF-8, sonst Windows-1252 (deutsches Excel speichert CSV oft so). */
export function decodeText(buffer) {
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '');
    } catch {
        return new TextDecoder('windows-1252').decode(buffer);
    }
}

/** Trennzeichen raten: das Zeichen, das in den ersten Zeilen am häufigsten und gleichmäßig vorkommt. */
export function detectDelimiter(text) {
    const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim()).slice(0, 10);
    let best = ';';
    let bestScore = 0;
    for (const d of [';', ',', '\t', '|']) {
        const counts = lines.map((l) => l.split(d).length - 1);
        const min = Math.min(...counts);
        // In allen Zeilen vorhanden zählt viel, sonst nur der Durchschnitt (Zeilenumbrüche in Anführungszeichen)
        const score = min * 10 + counts.reduce((a, b) => a + b, 0) / counts.length;
        if (score > bestScore) { best = d; bestScore = score; }
    }
    return bestScore > 0 ? best : null;
}

/** Text → Zeilen (Arrays von Zellen). Leere Zeilen werden entfernt. */
export function parseCsv(text, delimiter = detectDelimiter(text)) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"') {
                if (text[i + 1] === '"') { cell += '"'; i++; } else { quoted = false; }
            } else {
                cell += ch;
            }
        } else if (ch === '"' && cell.trim() === '') {
            quoted = true;
            cell = '';
        } else if (delimiter && ch === delimiter) {
            row.push(cell);
            cell = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cell);
            rows.push(row);
            row = [];
            cell = '';
        } else {
            cell += ch;
        }
    }
    row.push(cell);
    rows.push(row);
    return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}
