// Helfersystem auf dem Schülergerät: einmal Namen bzw. Gruppe wählen, dann den eigenen Status umschalten.
// Der Server merkt sich, welches Gerät welchen Namen gewählt hat (ein Name pro Gerät, bei Vornamen ein Gerät pro Name).
// Andere Status sind hier nie sichtbar.

import { el, icon } from '../core/ui.js';
import { HELPER_STATUSES } from '../core/helper-status.js';

const POLL_MS = 3000;
const NAME_MAX = 20;

const main = document.querySelector('[data-role="main"]');
const code = document.body.dataset.code;
let lastKey = '';
let timer = 0;
let sending = false;
let editingName = false;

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
        window.cnVoteDevice ??= make();
        return window.cnVoteDevice;
    }
}

async function call(method, body) {
    const res = await fetch(`/api/helper/${code}`, {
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

function message(ic, title, text) {
    main.replaceChildren(el('div', { class: 'vote-card vote-msg' }, icon(ic, 'icon vote-msg-icon'), el('h1', {}, title), el('p', {}, text)));
}

async function load() {
    clearTimeout(timer);
    try {
        render(await call('GET'));
    } catch (err) {
        // Die Seite gibt es nur für gültige Helfer-Codes: 404/410 heißt, die Lehrkraft hat beendet
        if (err.status === 404 || err.status === 410) {
            lastKey = '';
            message('circle-check', 'Beendet', 'Das Helfersystem ist beendet. Danke fürs Mitmachen!');
            return;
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

function render(data) {
    const groups = data.mode === 'groups';
    const key = JSON.stringify([data.mode, data.tiles, data.mine, editingName]);
    if (key === lastKey) return;
    if (main.contains(document.activeElement) && document.activeElement.matches('input')) return; // Eingabe nicht stören
    lastKey = key;
    if (!data.mine) renderPicker(data.tiles, groups);
    else renderStatus(data.mine, data.tiles, groups);
}

function renderPicker(tiles, groups) {
    if (!tiles.length) {
        message('hourglass', 'Gleich geht’s los', 'Deine Lehrkraft trägt gerade die Namen ein.');
        return;
    }
    const err = el('p', { class: 'vote-error', role: 'alert', hidden: '' });
    const list = el('div', { class: 'helper-pick' }, ...tiles.map((t) => {
        const b = el('button', { type: 'button', class: 'helper-pick-btn', disabled: t.taken },
            el('span', {}, t.label), t.taken ? el('small', {}, 'vergeben') : null);
        b.addEventListener('click', async () => {
            if (sending) return;
            sending = true;
            b.disabled = true;
            try {
                lastKey = '';
                render(await call('POST', { claim: t.id }));
            } catch (e) {
                err.textContent = e.message;
                err.hidden = false;
                lastKey = '';
                setTimeout(load, 1200);
            } finally {
                sending = false;
            }
        });
        return b;
    }));
    main.replaceChildren(el('div', { class: 'vote-card' },
        el('h1', {}, groups ? 'Welche Gruppe seid ihr?' : 'Wer bist du?'),
        el('p', { class: 'vote-hint' }, groups ? 'Tippt auf eure Gruppe.' : 'Tipp auf deinen Namen. Danach gehört er nur diesem Gerät.'),
        err, list));
}

function renderStatus(mine, tiles, groups) {
    const err = el('p', { class: 'vote-error', role: 'alert', hidden: '' });
    const label = mine.name || tiles.find((t) => t.id === mine.id)?.label || '';
    const card = el('div', { class: 'vote-card helper-card' });

    const send = async (payload, button) => {
        if (sending) return;
        sending = true;
        err.hidden = true;
        button?.setAttribute('disabled', '');
        try {
            const data = await call('POST', payload);
            editingName = false;
            lastKey = '';
            render(data);
        } catch (e) {
            err.textContent = e.message;
            err.hidden = false;
            button?.removeAttribute('disabled');
            if (e.status === 404 || e.status === 410) { lastKey = ''; setTimeout(load, 1200); }
        } finally {
            sending = false;
        }
    };

    const change = el('button', { type: 'button', class: 'helper-link' }, groups ? 'Andere Gruppe wählen' : 'Nicht du? Anderen Namen wählen');
    change.addEventListener('click', () => { editingName = false; send({ release: true }, change); });
    card.append(el('h1', { class: 'helper-who' }, label), change);

    // Gruppen: Namen geben (erst ohne Namen auffordern, später über „Namen ändern“)
    if (groups && (!mine.name || editingName)) {
        const input = el('input', { type: 'text', maxlength: String(NAME_MAX), autocomplete: 'off', class: 'vote-text', placeholder: 'z. B. Die Forscher', 'aria-label': 'Gruppenname' });
        input.value = mine.name ?? '';
        const save = el('button', { type: 'button', class: 'vote-submit' }, 'Namen speichern');
        save.addEventListener('click', () => send({ name: input.value }, save));
        input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); save.click(); } });
        card.append(el('div', { class: 'helper-name' },
            el('p', { class: 'vote-hint' }, `Gebt eurer Gruppe einen Namen (höchstens ${NAME_MAX} Zeichen). Er steht vorne an der Tafel.`),
            input, save));
    } else if (groups) {
        const rename = el('button', { type: 'button', class: 'helper-link' }, 'Gruppennamen ändern');
        rename.addEventListener('click', () => { editingName = true; lastKey = ''; renderStatus(mine, tiles, groups); });
        card.append(rename);
    }

    const grid = el('div', { class: 'helper-states' }, ...HELPER_STATUSES.map((s) => {
        const b = el('button', {
            type: 'button', class: `helper-state hs-${s.value}`, 'aria-pressed': String(mine.status === s.value),
        }, icon(s.icon), el('span', {}, groups ? s.we : s.me));
        b.addEventListener('click', () => { if (mine.status !== s.value) send({ status: s.value }, b); });
        return b;
    }));
    card.append(grid, err);
    main.replaceChildren(card);
}

if (code) load();
else location.href = '/v';
