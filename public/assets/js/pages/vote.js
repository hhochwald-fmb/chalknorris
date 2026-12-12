// Schüler-Seite: Code eingeben oder per QR-Code direkt auf /v/123456, dann abstimmen.
// Ohne Konto und anonym. Das Gerät wird über eine zufällige ID im localStorage erkannt (eine Stimme pro Frage).

import { el, icon } from '../core/ui.js';

const POLL_MS = 2000;
const FACE_ICONS = { 3: ['frown', 'meh', 'smile'], 5: ['angry', 'frown', 'meh', 'smile', 'laugh'] };
const TF_ICONS = ['thumbs-up', 'thumbs-down'];

const main = document.querySelector('[data-role="main"]');
const code = document.body.dataset.code;
let lastKey = '';
let timer = 0;
let sending = false;

function deviceId() {
    const make = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    try {
        let id = localStorage.getItem('cn.vote.device');
        if (!id || !/^[a-f0-9]{32}$/.test(id)) {
            id = make();
            localStorage.setItem('cn.vote.device', id);
        }
        return id;
    } catch {
        // Privater Modus ohne localStorage: ID gilt für diese Seite, die Sitzung merkt sie sich zusätzlich
        window.cnVoteDevice ??= make();
        return window.cnVoteDevice;
    }
}

async function call(method, body) {
    const res = await fetch(`/api/vote/${code}`, {
        method,
        headers: { Accept: 'application/json', 'X-CN-Device': deviceId(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        credentials: 'same-origin',
        body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
        const err = new Error(data?.error ?? 'Das hat nicht geklappt. Versuch es noch einmal.');
        err.status = res.status;
        throw err;
    }
    return data;
}

// ------------------------------------------------ Code eingeben
function renderCodeForm(message = '') {
    const input = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '7', pattern: '[0-9 ]*', placeholder: '123 456', 'aria-label': 'Code', class: 'vote-code-input' });
    const err = el('p', { class: 'vote-error', role: 'alert' }, message);
    err.hidden = !message;
    const form = el('form', { class: 'vote-card vote-join', novalidate: '' },
        el('h1', {}, 'Mitmachen'),
        el('p', { class: 'vote-lead' }, 'Gib den Code ein, der an der Tafel steht.'),
        input, err,
        el('button', { type: 'submit', class: 'vote-submit' }, 'Los'));
    form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        const c = input.value.replace(/\D/g, '');
        if (c.length !== 6) {
            err.textContent = 'Der Code hat 6 Ziffern.';
            err.hidden = false;
            input.focus();
            return;
        }
        location.href = `/v/${c}`;
    });
    main.replaceChildren(form);
    input.focus();
}

// ------------------------------------------------ Abstimmen
async function load() {
    clearTimeout(timer);
    try {
        const data = await call('GET');
        render(data);
    } catch (err) {
        if (err.status === 404) {
            renderCodeForm(err.message);
            return; // nicht weiter abfragen
        }
        if (!main.querySelector('.vote-card')) message('wifi-off', 'Keine Verbindung', 'Wir versuchen es gleich noch einmal.');
    }
    schedule();
}

function schedule() {
    clearTimeout(timer);
    timer = setTimeout(load, POLL_MS);
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') load();
    else clearTimeout(timer);
});

function message(ic, title, text, extra = null) {
    main.replaceChildren(el('div', { class: 'vote-card vote-msg' }, icon(ic, 'icon vote-msg-icon'), el('h1', {}, title), el('p', {}, text), extra));
}

function render(data) {
    const q = data.question;
    const limit = q?.type === 'words' ? q.maxEntries : 1;
    const key = [data.status, q?.index, q?.type, q?.text, (q?.labels ?? []).join('|'), data.answered].join('§');
    if (key === lastKey) return; // nichts geändert – Eingaben nicht stören
    lastKey = key;

    if (data.status === 'draft') {
        message('hourglass', 'Gleich geht’s los', 'Warte, bis deine Lehrkraft die Abstimmung startet. Diese Seite aktualisiert sich von selbst.');
        return;
    }
    if (data.status === 'closed' || !q) {
        message('circle-check', 'Abstimmung beendet', 'Danke fürs Mitmachen!');
        return;
    }
    if (data.answered >= limit) {
        message('circle-check', 'Danke!', 'Deine Antwort ist angekommen. Wenn es eine weitere Frage gibt, erscheint sie hier automatisch.');
        return;
    }
    renderQuestion(q, data);
}

function renderQuestion(q, data) {
    const err = el('p', { class: 'vote-error', role: 'alert', hidden: '' });
    const head = [
        data.count > 1 ? el('p', { class: 'vote-step' }, `Frage ${q.index + 1} von ${data.count}`) : null,
        el('h1', { class: 'vote-question' }, q.text || 'Deine Antwort'),
    ];
    const card = el('div', { class: 'vote-card' }, ...head);

    const submit = async (answer, button) => {
        if (sending) return;
        sending = true;
        err.hidden = true;
        button?.setAttribute('disabled', '');
        try {
            await call('POST', { question: q.index, answer });
            lastKey = '';
            await load();
        } catch (e) {
            err.textContent = e.message;
            err.hidden = false;
            button?.removeAttribute('disabled');
            if (e.status === 409) { lastKey = ''; setTimeout(load, 1500); }
        } finally {
            sending = false;
        }
    };

    if (q.type === 'tf' || q.type === 'smiley') {
        const icons = q.type === 'tf' ? TF_ICONS : FACE_ICONS[q.faces];
        const grid = el('div', { class: `vote-choices vote-${q.type}` }, ...q.labels.map((label, i) => {
            const b = el('button', { type: 'button', class: `vote-choice c${q.type === 'tf' ? i : i + (q.faces === 3 ? 1 : 0)}` }, icon(icons[i]), el('span', {}, label));
            b.addEventListener('click', () => submit({ choice: i }, b));
            return b;
        }));
        card.append(el('p', { class: 'vote-hint' }, 'Tipp deine Antwort an.'), grid);
    } else if (q.type === 'mc') {
        const picked = new Set();
        const send = el('button', { type: 'button', class: 'vote-submit', disabled: '' }, 'Abschicken');
        const grid = el('div', { class: 'vote-choices vote-mc' }, ...q.labels.map((label, i) => {
            const b = el('button', { type: 'button', class: `vote-option c${i % 6}`, 'aria-pressed': 'false' }, el('span', { class: 'vote-mark' }), el('span', {}, label));
            b.addEventListener('click', () => {
                if (!q.multi) { picked.clear(); grid.querySelectorAll('.vote-option').forEach((o) => o.setAttribute('aria-pressed', 'false')); }
                if (picked.has(i)) picked.delete(i); else picked.add(i);
                b.setAttribute('aria-pressed', String(picked.has(i)));
                send.toggleAttribute('disabled', picked.size === 0);
            });
            return b;
        }));
        send.addEventListener('click', () => submit({ choices: [...picked] }, send));
        card.append(el('p', { class: 'vote-hint' }, q.multi ? 'Du kannst mehrere Antworten wählen.' : 'Wähle eine Antwort.'), grid, send);
    } else if (q.type === 'scale') {
        const out = el('output', { class: 'vote-scale-value' }, '5');
        const range = el('input', { type: 'range', min: String(q.min), max: String(q.max), step: '1', value: '5', class: 'vote-range', 'aria-label': 'Wert' });
        range.addEventListener('input', () => { out.textContent = range.value; });
        const send = el('button', { type: 'button', class: 'vote-submit' }, 'Abschicken');
        send.addEventListener('click', () => submit({ value: Number(range.value) }, send));
        card.append(out, range,
            el('div', { class: 'vote-scale-labels' }, el('span', {}, `${q.min}${q.minLabel ? ' = ' + q.minLabel : ''}`), el('span', {}, `${q.max}${q.maxLabel ? ' = ' + q.maxLabel : ''}`)),
            send);
    } else {
        const isWords = q.type === 'words';
        const input = isWords
            ? el('input', { type: 'text', maxlength: String(q.maxLength), autocomplete: 'off', autocapitalize: 'sentences', class: 'vote-text', placeholder: 'Ein Wort oder ein kurzer Begriff' })
            : el('textarea', { maxlength: String(q.maxLength), rows: '4', class: 'vote-text', placeholder: 'Deine Antwort' });
        const counter = el('span', { class: 'vote-counter' }, `0 / ${q.maxLength}`);
        const send = el('button', { type: 'button', class: 'vote-submit', disabled: '' }, 'Abschicken');
        input.addEventListener('input', () => {
            counter.textContent = `${input.value.length} / ${q.maxLength}`;
            send.toggleAttribute('disabled', input.value.trim() === '');
        });
        if (isWords) input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); send.click(); } });
        send.addEventListener('click', () => submit({ text: input.value }, send));
        const left = isWords ? q.maxEntries - data.answered : 0;
        card.append(
            el('p', { class: 'vote-hint' }, isWords ? (data.answered ? `Danke! Du kannst noch ${left} ${left === 1 ? 'Wort' : 'Wörter'} schicken.` : `Du kannst bis zu ${q.maxEntries} Wörter schicken.`) : 'Schreib deine Antwort.'),
            input, counter, send);
    }
    card.append(err);
    main.replaceChildren(card);
}

if (code) load();
else renderCodeForm();
