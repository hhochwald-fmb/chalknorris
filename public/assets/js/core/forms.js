// Generische Formularbehandlung: <form data-api="/api/..."> sendet JSON an die API.
// data-success="message" zeigt die Antwort im Formular, "toast-reset" als Toast und leert das Formular.
// data-confirm="Text" fragt vorher nach. Ohne data-success folgt eine Weiterleitung auf res.redirect.

import { api, setCsrfToken } from './api.js';
import { clearFormErrors, confirmDialog, formData, setBusy, showFormErrors, showFormMessage, toast } from './ui.js';

async function handleSubmit(form) {
    clearFormErrors(form);
    if (form.dataset.confirm && !(await confirmDialog(form.dataset.confirm, { okLabel: 'Ja, löschen', danger: true }))) {
        return;
    }
    const button = form.querySelector('button[type="submit"], button:not([type])');
    setBusy(button, true);
    try {
        const res = await api.post(form.dataset.api, formData(form));
        if (res?.csrf) setCsrfToken(res.csrf);
        const mode = form.dataset.success;
        if (mode === 'message' && res?.message) {
            showFormMessage(form, res.message);
            form.querySelectorAll('input:not([type=hidden]), button').forEach((i) => { i.disabled = true; });
            button?.classList.remove('is-busy');
            if (res.redirect) setTimeout(() => { window.location.href = res.redirect; }, 2500);
            return;
        }
        if (mode === 'toast-reset') {
            toast(res?.message ?? 'Gespeichert.');
            form.reset();
            setBusy(button, false);
            return;
        }
        window.location.href = res?.redirect ?? '/';
    } catch (err) {
        showFormErrors(form, err);
        setBusy(button, false);
    }
}

export function bindApiForms(root = document) {
    for (const form of root.querySelectorAll('form[data-api]')) {
        form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            handleSubmit(form);
        });
    }
}
