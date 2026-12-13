// Anmelde-, Registrierungs- und Passwortseiten
import { api } from '../core/api.js';
import { bindApiForms } from '../core/forms.js';
import { el, icon, toast } from '../core/ui.js';
import { qrSvg } from '../widgets/qr.js';

bindApiForms();

// ---------------------------------------------------------------- Anmeldung per Handy (Display)

const POLL_MS = 2000;
const box = document.querySelector('[data-role="pair"]');
const startBox = document.querySelector('[data-role="pair-start"]');
const form = document.querySelector('[data-role="login-form"]');
let pollTimer = 0;
let countdown = 0;

function showForm() {
    clearTimeout(pollTimer);
    clearInterval(countdown);
    box.hidden = true;
    box.replaceChildren();
    form.hidden = false;
    startBox.hidden = false;
}

async function startPairing() {
    let res;
    try {
        res = await api.post('/api/auth/pair', {});
    } catch (err) {
        toast(err.message, 'error');
        return;
    }
    const url = `${location.origin}/pair/${res.token}`;
    const until = Date.now() + res.expires * 1000;
    const time = el('span', { class: 'pair-time' });
    const cancel = el('button', { type: 'button', class: 'btn btn-block' }, icon('keyboard'), ' Doch mit Passwort anmelden');
    cancel.addEventListener('click', showForm);
    box.replaceChildren(
        el('p', {}, 'Scanne den QR-Code mit deinem Handy und bestätige dort die Anmeldung.'),
        el('div', { class: 'pair-qr' }, qrSvg(url)),
        el('p', { class: 'pair-label' }, 'Am Handy muss dieser Code stehen:'),
        el('p', { class: 'pair-code' }, res.code),
        el('p', { class: 'pair-wait' }, icon('hourglass'), ' Warte auf Bestätigung … ', time),
        cancel);
    form.hidden = true;
    startBox.hidden = true;
    box.hidden = false;

    clearInterval(countdown);
    const tick = () => {
        const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        time.textContent = `(noch ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')})`;
    };
    tick();
    countdown = setInterval(tick, 1000);
    poll();
}

async function poll() {
    clearTimeout(pollTimer);
    try {
        const res = await api.post('/api/auth/pair/poll', { next: box.dataset.next ?? '/' });
        if (res.status === 'ok') {
            window.location.href = res.redirect ?? '/';
            return;
        }
        if (res.status === 'expired') {
            expired();
            return;
        }
    } catch { /* kurz offline – weiter versuchen */ }
    pollTimer = setTimeout(poll, POLL_MS);
}

function expired() {
    clearInterval(countdown);
    const again = el('button', { type: 'button', class: 'btn btn-primary btn-block' }, icon('refresh-cw'), ' Neuen QR-Code anzeigen');
    again.addEventListener('click', startPairing);
    const back = el('button', { type: 'button', class: 'btn btn-block' }, icon('keyboard'), ' Mit Passwort anmelden');
    back.addEventListener('click', showForm);
    box.replaceChildren(el('p', { class: 'notice' }, icon('clock'), ' Der QR-Code ist abgelaufen.'), again, back);
}

document.querySelector('[data-action="pair"]')?.addEventListener('click', startPairing);
