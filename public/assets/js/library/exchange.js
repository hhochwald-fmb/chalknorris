// Abläufe austauschen: als .chalk-Datei exportieren, .chalk/.json importieren,
// und die Vorlage für eine KI („Ablauf aus Stundenentwurf“).

import { api } from '../core/api.js';
import { el, icon, toast, cancelButton } from '../core/ui.js';
import { AI_PROMPT } from './ai-template.js';

function csrf() {
    return document.querySelector('meta[name="csrf-token"]')?.content ?? '';
}

/** Download über einen Link (die Datei kommt vom eigenen Server, mit Rechteprüfung). */
export function exportDeck(deck) {
    const a = el('a', { href: `/api/decks/${deck.id}/export`, download: '' });
    document.body.append(a);
    a.click();
    a.remove();
    toast('Export wird heruntergeladen. Die .chalk-Datei kannst du an Kolleginnen und Kollegen weitergeben.');
}

/** Datei hochladen und als neuen Ablauf anlegen. Liefert die Antwort des Servers oder null. */
export async function uploadImport(file, folderId = null) {
    const fd = new FormData();
    fd.append('file', file);
    if (folderId) fd.append('folder_id', String(folderId));
    const res = await fetch('/api/decks/import', {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': csrf(), Accept: 'application/json' },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? 'Import fehlgeschlagen.');
    return data;
}

function dialog(...children) {
    const dlg = el('dialog', { class: 'dialog dialog-wide' }, el('div', { class: 'form' }, ...children));
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.addEventListener('keydown', (ev) => ev.stopPropagation());
    return dlg;
}

/** Dialog „Ablauf importieren“: Datei wählen/ziehen oder JSON einfügen. */
export function openImportDialog({ folderId = null, onDone = () => {} } = {}) {
    const input = el('input', { type: 'file', accept: '.chalk,.json,application/json,application/zip', hidden: true });
    const drop = el('button', { type: 'button', class: 'media-drop' }, icon('file-up'), el('span', {}, '.chalk- oder .json-Datei wählen'), el('small', {}, 'oder hierher ziehen'));
    const paste = el('textarea', { rows: '6', placeholder: 'Oder hier die Antwort der KI einfügen (JSON) …', class: 'mono' });
    const status = el('p', { class: 'hint', 'aria-live': 'polite' });
    const go = el('button', { type: 'button', class: 'btn btn-primary' }, icon('clipboard-paste'), 'Eingefügten Text importieren');
    const dlg = dialog(
        el('h2', {}, 'Ablauf importieren'),
        el('p', { class: 'hint' }, 'Importiert eine Datei, die mit „Exportieren“ aus ChalkNorris erstellt wurde – auch von einem anderen Server – oder das Ergebnis der KI-Vorlage. Es entsteht immer ein neuer Ablauf; nichts wird überschrieben.'),
        drop, input, paste, status,
        el('div', { class: 'dialog-actions' }, cancelButton('Schließen'), go));

    async function run(file) {
        status.textContent = 'Wird importiert …';
        drop.disabled = go.disabled = true;
        try {
            const res = await uploadImport(file, folderId);
            dlg.close();
            toast(res.message);
            onDone(res);
        } catch (err) {
            status.textContent = '';
            toast(err.message, 'error');
        } finally {
            drop.disabled = go.disabled = false;
        }
    }

    drop.addEventListener('click', () => input.click());
    input.addEventListener('change', () => { if (input.files[0]) run(input.files[0]); });
    drop.addEventListener('dragover', (ev) => { ev.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', (ev) => {
        ev.preventDefault();
        drop.classList.remove('is-over');
        const f = ev.dataTransfer.files[0];
        if (f) run(f);
    });
    go.addEventListener('click', () => {
        const text = paste.value.trim();
        if (!text) { paste.focus(); return; }
        run(new File([text], 'ki-ablauf.json', { type: 'application/json' }));
    });
    dlg.showModal();
}

const PROMPT_TAIL = 'Hier ist mein Stundenentwurf:\n';

/** Vorlage mit eingebautem Stilbeispiel (eigener Ablauf ohne Bilder, IDs und Schülernamen). */
function promptWithExample(example) {
    const base = AI_PROMPT.endsWith(PROMPT_TAIL) ? AI_PROMPT.slice(0, -PROMPT_TAIL.length) : AI_PROMPT;
    return `${base}STILBEISPIEL
So gestalte ich meine Abläufe. Übernimm Aufbau und Stil (Anzahl und Art der Screens, Anordnung und Größe der Widgets, Hintergründe, Themes, Länge und Sozialformen der Todo-Schritte, Art der Abstimmung am Ende) – aber NICHT den Inhalt. Der Inhalt kommt ausschließlich aus dem Stundenentwurf unten. Gestaltungsfragen, die dieses Beispiel schon beantwortet (Todo-Liste, Hintergründe, Widget-Stil, Abstimmung), stellst du nicht – frag höchstens nach Inhaltlichem.

${JSON.stringify(example)}

${PROMPT_TAIL}`;
}

/** Dialog „Mit KI erstellen“: Vorlage kopieren, Anleitung, dann einfügen. Optional mit Stilbeispiel. */
export function openAiDialog({ folderId = null, onDone = () => {}, exampleDeck = null } = {}) {
    let prompt = AI_PROMPT;
    const text = el('textarea', { rows: '10', readonly: '', class: 'mono ai-prompt' });
    text.value = prompt;
    const copy = el('button', { type: 'button', class: 'btn btn-primary' }, icon('copy'), 'Vorlage kopieren');
    copy.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(prompt);
        } catch {
            text.select();
            document.execCommand('copy');
        }
        toast(exampleDeck ? 'Vorlage mit Stilbeispiel kopiert. Füge sie in die KI ein und hänge deinen Stundenentwurf an.' : 'Vorlage kopiert. Füge sie in die KI ein und hänge deinen Stundenentwurf an.');
    });
    const exampleInfo = el('p', { class: 'form-alert panel-info ai-example' }, icon('sparkles'),
        el('span', {}, exampleDeck
            ? `Stilbeispiel: „${exampleDeck.title}“ wird geladen …`
            : 'Tipp: Mit „Als KI-Stilbeispiel verwenden …“ im Menü eines Ablaufs baut die KI neue Abläufe im Stil deiner eigenen.'));
    if (exampleDeck) {
        copy.disabled = true;
        api.get(`/api/decks/${exampleDeck.id}/ai-example`).then((r) => {
            prompt = promptWithExample(r.example);
            text.value = prompt;
            exampleInfo.lastChild.textContent = `Stilbeispiel: „${exampleDeck.title}“ ist in der Vorlage enthalten (ohne Bilder und Schülernamen). Die KI übernimmt Aufbau und Gestaltung, den Inhalt nimmt sie aus deinem Entwurf.`;
        }).catch((err) => {
            exampleInfo.lastChild.textContent = `Stilbeispiel konnte nicht geladen werden (${err.message}) – die Vorlage funktioniert auch ohne.`;
        }).finally(() => { copy.disabled = false; copy.focus(); });
    }
    const next = el('button', { type: 'button', class: 'btn' }, icon('clipboard-paste'), 'Antwort der KI importieren …');
    const dlg = dialog(
        el('h2', {}, icon('wand-sparkles'), ' Ablauf mit KI aus deinem Stundenentwurf'),
        el('ol', { class: 'ai-steps' },
            el('li', {}, el('strong', {}, 'Vorlage kopieren'), ' – sie beschreibt der KI, wie ein ChalkNorris-Ablauf aufgebaut ist.'),
            el('li', {}, el('strong', {}, 'In eine KI einfügen'), ' (z. B. den KI-Assistenten deiner Schule) und deinen Stundenentwurf darunter einfügen.'),
            el('li', {}, el('strong', {}, 'Kurz abstimmen'), ' – die KI fragt zuerst, ob sie dir ein paar Fragen stellen soll (Todo-Liste, Farben, Abstimmungen …) oder direkt loslegt. Willst du gleich loslegen, schreib unter den Entwurf einfach „direkt bauen“.'),
            el('li', {}, el('strong', {}, 'Antwort importieren'), ' – die Antwort (JSON) hier einfügen oder als .json-Datei speichern. Danach kannst du alles im Editor anpassen.')),
        exampleInfo,
        el('p', { class: 'form-alert panel-info' }, icon('shield-alert'), el('span', {}, 'ChalkNorris schickt nichts an eine KI. Achte selbst darauf, dass dein Entwurf keine personenbezogenen Daten von Schülerinnen und Schülern enthält, und nutze einen Dienst, den deine Schule freigegeben hat.')),
        text,
        el('div', { class: 'dialog-actions' }, cancelButton('Schließen'), next, copy));
    next.addEventListener('click', () => { dlg.close(); openImportDialog({ folderId, onDone }); });
    dlg.showModal();
    text.scrollTop = 0;
    copy.focus();
}
