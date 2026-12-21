// Klassenliste aus einer CSV-Datei (z. B. Export aus Excel oder der Schulverwaltung).
// Die Datei wird nur im Browser gelesen; übernommen werden ausschließlich die gewählten Vornamen/Kürzel,
// optional mit Anfangsbuchstaben des Nachnamens zur Unterscheidung. Mehrere Klassen → mehrere Listen.

import { el, icon, toast } from '../core/ui.js';
import { decodeText, parseCsv } from '../core/csv.js';

const MAX = 60;
const HEADER_RE = /vorname|rufname|nachname|familienname|name|klasse|kürzel|kuerzel|schüler|schueler|lerngruppe|kurs|geburt/i;

const find = (header, re) => header.findIndex((h) => re.test(h));

/** Datei wählen, Spalten zuordnen. Liefert [{ name, names[] }] oder null. */
export async function importClassListCsv() {
    const file = await pickFile();
    if (!file) return null;
    if (file.size > 2 * 1024 * 1024) {
        toast('Die Datei ist zu groß für eine Klassenliste (höchstens 2 MB).', 'error');
        return null;
    }
    const rows = parseCsv(decodeText(await file.arrayBuffer()));
    if (rows.length === 0) {
        toast('In der Datei wurden keine Daten gefunden.', 'error');
        return null;
    }
    return mapDialog(rows, file.name.replace(/\.(csv|txt)$/i, ''));
}

/** Für eigene Listen (z. B. Glücksrad): erste nicht leere Zelle jeder Zeile. Liefert string[] oder null. */
export async function readFirstColumnCsv() {
    const file = await pickFile();
    if (!file) return null;
    if (file.size > 2 * 1024 * 1024) {
        toast('Die Datei ist zu groß (höchstens 2 MB).', 'error');
        return null;
    }
    const values = parseCsv(decodeText(await file.arrayBuffer()))
        .map((row) => (row.find((c) => c.trim()) ?? '').trim())
        .filter(Boolean);
    if (values.length === 0) toast('In der Datei wurden keine Daten gefunden.', 'error');
    return values;
}

function pickFile() {
    return new Promise((resolve) => {
        const input = el('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', hidden: true });
        input.addEventListener('change', () => { resolve(input.files[0] ?? null); input.remove(); });
        input.addEventListener('cancel', () => { resolve(null); input.remove(); });
        document.body.append(input);
        input.click();
    });
}

function mapDialog(rows, fileName) {
    const width = Math.max(...rows.map((r) => r.length));
    const hasHeader = rows[0].some((c) => HEADER_RE.test(c));
    const header = hasHeader ? rows[0].map((c, i) => c || `Spalte ${i + 1}`) : Array.from({ length: width }, (_, i) => `Spalte ${i + 1}`);
    while (header.length < width) header.push(`Spalte ${header.length + 1}`);
    const data = hasHeader ? rows.slice(1) : rows;
    const sample = (i) => data.slice(0, 3).map((r) => r[i] ?? '').filter(Boolean).join(', ');

    // Vorschläge aus den Spaltenköpfen
    let nameCol = [/rufname/i, /vorname/i, /kürzel|kuerzel/i, /^name$|schüler|schueler/i].map((re) => find(header, re)).find((i) => i >= 0) ?? 0;
    if (!hasHeader) nameCol = 0;
    const lastCol = hasHeader ? [/nachname|familienname/i, /^name$/i].map((re) => find(header, re)).find((i) => i >= 0 && i !== nameCol) ?? -1 : -1;
    const classCol = hasHeader ? find(header, /klasse|lerngruppe|kurs/i) : -1;
    const commaShare = data.filter((r) => (r[nameCol] ?? '').includes(',')).length / Math.max(1, data.length);

    const colOptions = (withNone, noneLabel) => [
        ...(withNone ? [el('option', { value: '-1' }, noneLabel)] : []),
        ...header.map((h, i) => el('option', { value: String(i) }, sample(i) ? `${h} (z. B. ${sample(i).slice(0, 40)})` : h)),
    ];
    const selName = el('select', {}, ...colOptions(false));
    selName.value = String(nameCol);
    const selMode = el('select', {},
        el('option', { value: 'cell' }, 'Ganze Zelle'),
        el('option', { value: 'first' }, 'Nur das erste Wort („Lena Marie“ → Lena)'),
        el('option', { value: 'comma' }, 'Teil nach dem Komma („Müller, Lena“ → Lena)'));
    selMode.value = commaShare > 0.5 ? 'comma' : 'cell';
    const selInitial = el('select', {},
        el('option', { value: 'none' }, 'Nein, nur Vornamen'),
        el('option', { value: 'same' }, 'Ja, aus derselben Zelle'),
        ...header.map((h, i) => el('option', { value: String(i) }, `Ja, aus „${h}“`)));
    selInitial.value = 'none';
    const selClass = el('select', {});
    const classField = el('label', { class: 'field' }, el('span', {}, 'Klasse'), selClass);
    const listName = el('input', { type: 'text', maxlength: '120' });
    const listField = el('label', { class: 'field' }, el('span', {}, 'Name der Liste'), listName);
    const preview = el('div', { class: 'csv-preview' });
    const warn = el('p', { class: 'form-alert', role: 'alert', hidden: true });
    const okBtn = el('button', { type: 'button', class: 'btn btn-primary' }, icon('check'), 'Übernehmen');

    const classes = classCol >= 0 ? [...new Set(data.map((r) => r[classCol] ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'de', { numeric: true })) : [];
    if (classes.length > 1) {
        selClass.append(el('option', { value: '*' }, `Jede Klasse als eigene Liste (${classes.length} Listen)`), ...classes.map((c) => el('option', { value: c }, c)));
        selClass.value = classes[0];
    } else {
        classField.hidden = true;
    }
    listName.value = classes.length === 1 ? classes[0] : (classes[0] ?? fileName).slice(0, 120);

    /** Name aus einer Zeile bilden; len = Anzahl Buchstaben vom Nachnamen. */
    function nameOf(r, len = 1) {
        const cell = (r[Number(selName.value)] ?? '').replace(/\s+/g, ' ').trim();
        let first = cell;
        let rest = '';
        if (selMode.value === 'first') {
            [first, ...rest] = cell.split(' ');
            rest = rest.at(-1) ?? '';
        } else if (selMode.value === 'comma' && cell.includes(',')) {
            const [last, given] = cell.split(',', 2).map((x) => x.trim());
            first = given.split(' ')[0] || last;
            rest = last;
        }
        if (!first) return '';
        const src = selInitial.value === 'none' ? '' : selInitial.value === 'same' ? rest : (r[Number(selInitial.value)] ?? '').trim();
        if (!src) return first;
        const part = src.slice(0, len);
        return `${first} ${part[0].toLocaleUpperCase('de')}${part.slice(1)}.`;
    }

    function build() {
        const groups = selClass.value === '*' ? classes : [classes.length > 1 ? selClass.value : null];
        return groups.map((g) => {
            const rowsOf = data.filter((r) => g === null || (r[classCol] ?? '') === g);
            // Gleiche Namen mit Anfangsbuchstaben: so lange Buchstaben ergänzen, bis sie sich unterscheiden („Lena Me.“ / „Lena Mü.“)
            const lens = rowsOf.map(() => 1);
            let names = rowsOf.map((r) => nameOf(r));
            for (let round = 0; selInitial.value !== 'none' && round < 6; round++) {
                const seen = new Map();
                names.forEach((n, i) => seen.set(n, [...(seen.get(n) ?? []), i]));
                const clash = [...seen.values()].filter((ix) => ix.length > 1).flat();
                if (clash.length === 0) break;
                for (const i of clash) lens[i]++;
                names = rowsOf.map((r, i) => nameOf(r, lens[i]));
            }
            names = names.filter(Boolean);
            return { name: g ?? listName.value.trim(), names, all: names.length, unique: [...new Set(names)] };
        });
    }

    function render() {
        listField.hidden = selClass.value === '*';
        if (classes.length > 1 && selClass.value !== '*' && document.activeElement !== listName) listName.value = selClass.value;
        const lists = build();
        const problems = [];
        preview.replaceChildren(...lists.map((l) => el('div', { class: 'csv-list' },
            el('div', { class: 'csv-list-head' }, el('strong', {}, l.name || 'Neue Liste'), el('span', { class: 'hint' }, `${l.unique.length} Namen`)),
            el('div', { class: 'csv-names' }, ...l.unique.slice(0, MAX).map((n) => el('span', { class: 'tag-chip tag-chip-sm' }, n))))));
        for (const l of lists) {
            const dup = l.all - l.unique.length;
            if (dup > 0) {
                problems.push(selInitial.value === 'none'
                    ? `${l.name || 'Liste'}: ${dup} doppelte${dup === 1 ? 'r' : ''} Name${dup === 1 ? '' : 'n'} – wähle „Anfangsbuchstabe des Nachnamens“, um sie zu unterscheiden.`
                    : `${l.name || 'Liste'}: ${dup} Name${dup === 1 ? '' : 'n'} ist doppelt vorhanden und wird nur einmal übernommen – ändere ihn danach von Hand.`);
            }
            if (l.unique.length > MAX) problems.push(`${l.name || 'Liste'}: ${l.unique.length} Namen – eine Liste kann höchstens ${MAX} enthalten. Wähle eine Klasse aus.`);
            if (l.unique.length === 0) problems.push(`${l.name || 'Liste'}: keine Namen gefunden – prüfe die Spalte.`);
        }
        warn.replaceChildren(...problems.map((p) => el('div', {}, p)));
        warn.hidden = problems.length === 0;
        okBtn.disabled = lists.some((l) => l.unique.length === 0 || l.unique.length > MAX);
    }
    for (const s of [selName, selMode, selInitial, selClass]) s.addEventListener('change', render);
    listName.addEventListener('input', render);

    const cancel = el('button', { type: 'button', class: 'btn' }, 'Abbrechen');
    const dlg = el('dialog', { class: 'dialog dialog-wide' },
        el('div', { class: 'form' },
            el('h2', {}, icon('file-spreadsheet'), ' Klassenliste aus CSV'),
            el('p', { class: 'notice' }, icon('shield-check'), el('span', {}, 'Die Datei wird nur in deinem Browser gelesen. Gespeichert werden nur die Namen unten – keine Nachnamen, Geburtsdaten oder anderen Spalten.')),
            el('div', { class: 'csv-grid' },
                el('label', { class: 'field' }, el('span', {}, 'Spalte mit dem Vornamen'), selName),
                el('label', { class: 'field' }, el('span', {}, 'Übernehmen'), selMode),
                el('label', { class: 'field' }, el('span', {}, 'Anfangsbuchstabe des Nachnamens anhängen („Lena M.“)?'), selInitial),
                classField, listField),
            warn, preview,
            el('div', { class: 'dialog-actions' }, cancel, okBtn)));
    document.body.append(dlg);

    return new Promise((resolve) => {
        let result = null;
        cancel.addEventListener('click', () => dlg.close());
        okBtn.addEventListener('click', () => {
            result = build().map((l) => ({ name: l.name || fileName, names: l.unique }));
            dlg.close();
        });
        dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
        render();
        dlg.showModal();
    });
}
