// Hinweis, wenn die Anmeldung abgelaufen ist. Die Seite bleibt offen, damit nichts Ungespeichertes verloren geht:
// Anmelden in einem neuen Tab, danach geht es hier von selbst weiter.

import { refreshCsrf } from './api.js';
import { el, icon, toast } from './ui.js';

let dlg = null;
let dismissed = false;

export function showSessionLost() {
    if (dlg || dismissed) return;
    const login = el('a', { class: 'btn btn-primary', href: '/login', target: '_blank', rel: 'noopener' }, icon('log-in'), 'Neu anmelden');
    const later = el('button', { type: 'button', class: 'btn' }, 'Später');
    dlg = el('dialog', { class: 'dialog' },
        el('div', { class: 'form' },
            el('h2', {}, 'Du bist nicht mehr angemeldet'),
            el('p', {}, 'Melde dich in einem neuen Tab wieder an und komm dann hierher zurück. Diese Seite bleibt so lange offen, deine Änderungen hier gehen nicht verloren.'),
            el('div', { class: 'dialog-actions' }, later, login)));
    document.body.append(dlg);

    let restored = false;
    const check = async () => {
        if (document.visibilityState !== 'visible' || !(await refreshCsrf()) || restored) return;
        restored = true;
        stop();
        dismissed = false;
        dlg?.close();
        toast('Wieder angemeldet.');
        window.dispatchEvent(new CustomEvent('cn:session-restored'));
    };
    const stop = () => {
        window.removeEventListener('focus', check);
        document.removeEventListener('visibilitychange', check);
    };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);

    later.addEventListener('click', () => { dismissed = true; dlg.close(); });
    dlg.addEventListener('keydown', (ev) => ev.stopPropagation());
    dlg.addEventListener('close', () => { dlg.remove(); dlg = null; });
    dlg.showModal();
}
