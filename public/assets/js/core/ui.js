// Kleine UI-Helfer: Toasts, Formularfehler, Bestätigungsdialog, Element-Erzeugung ohne innerHTML.

export function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = v;
        else if (k === 'dataset') Object.assign(node.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else if (v === true) node.setAttribute(k, '');
        else node.setAttribute(k, v);
    }
    for (const c of children.flat()) {
        if (c === null || c === undefined || c === false) continue;
        node.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return node;
}

const SPRITE = document.querySelector('meta[name="cn-sprite"]')?.content ?? '/assets/icons/sprite.svg';

/**
 * Symbol eines Knopfs setzen – nur wenn es sich ändert. Wird ein Symbol bei jedem Frame ersetzt,
 * verschwindet das Element unter dem Mauszeiger zwischen pointerdown und pointerup, und der Klick geht verloren.
 */
export function setIcon(btn, name) {
    if (btn.dataset.icon === name) return;
    btn.dataset.icon = name;
    btn.replaceChildren(icon(name));
}

export function icon(name, cls = 'icon') {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(NS, 'use');
    use.setAttribute('href', `${SPRITE}#i-${name}`);
    svg.append(use);
    return svg;
}

/** Kurze Meldung unten rechts; optional mit Aktion, z. B. { label: 'Rückgängig', fn }. */
export function toast(message, type = 'ok', action = null) {
    let box = document.querySelector('.toasts');
    if (!box) {
        box = el('div', { class: 'toasts', 'aria-live': 'polite' });
        document.body.append(box);
    }
    const t = el('div', { class: `toast ${type === 'error' ? 'is-error' : ''}`, role: 'status' },
        icon(type === 'error' ? 'circle-alert' : 'circle-check'), el('span', {}, message));
    if (action) {
        const b = el('button', { type: 'button', class: 'toast-action' }, action.label);
        b.addEventListener('click', () => { t.remove(); action.fn(); });
        t.append(b);
    }
    box.append(t);
    setTimeout(() => t.remove(), action ? 8000 : 4500);
}

/** Eingabedialog (statt prompt()). Liefert den Text oder null. */
export function promptDialog(title, { value = '', label = '', okLabel = 'OK', placeholder = '', maxlength = 200, multiline = false } = {}) {
    return new Promise((resolve) => {
        const input = multiline
            ? el('textarea', { maxlength: String(maxlength), placeholder, rows: '5' })
            : el('input', { type: 'text', maxlength: String(maxlength), placeholder });
        input.value = value;
        const dlg = el('dialog', { class: 'dialog' },
            el('form', { method: 'dialog', class: 'form' },
                el('h2', {}, title),
                el('label', { class: 'field' }, label ? el('span', {}, label) : null, input),
                el('div', { class: 'dialog-actions' },
                    cancelButton(),
                    el('button', { value: 'ok', class: 'btn btn-primary' }, okLabel))));
        input.addEventListener('keydown', (ev) => ev.stopPropagation());
        document.body.append(dlg);
        dlg.addEventListener('close', () => {
            resolve(dlg.returnValue === 'ok' ? input.value.trim() : null);
            dlg.remove();
        });
        dlg.showModal();
        input.select();
    });
}

export function clearFormErrors(form) {
    form.querySelectorAll('.field-error').forEach((e) => { e.textContent = ''; });
    form.querySelectorAll('.has-error').forEach((e) => e.classList.remove('has-error'));
    const alert = form.querySelector('.form-alert');
    if (alert) { alert.hidden = true; alert.textContent = ''; alert.classList.remove('is-ok'); }
}

export function showFormErrors(form, err) {
    const errors = err.errors ?? {};
    let shownInline = false;
    for (const [name, msg] of Object.entries(errors)) {
        const target = form.querySelector(`.field-error[data-for="${CSS.escape(name)}"]`);
        if (target) {
            target.textContent = msg;
            target.closest('.field')?.classList.add('has-error');
            shownInline = true;
        }
    }
    const alert = form.querySelector('.form-alert');
    if (alert && (!shownInline || Object.keys(errors).length === 0)) {
        alert.textContent = err.message;
        alert.hidden = false;
    }
    form.querySelector('.has-error input, .has-error textarea')?.focus();
}

export function showFormMessage(form, message) {
    const alert = form.querySelector('.form-alert');
    if (alert) {
        alert.textContent = message;
        alert.classList.add('is-ok');
        alert.hidden = false;
    }
}

export function formData(form) {
    const data = {};
    for (const input of form.elements) {
        if (!input.name || input.disabled) continue;
        if (input.type === 'checkbox') data[input.name] = input.checked;
        else if (input.type === 'radio') { if (input.checked) data[input.name] = input.value; }
        else data[input.name] = input.value;
    }
    return data;
}

export function setBusy(button, busy) {
    if (!button) return;
    button.disabled = busy;
    button.classList.toggle('is-busy', busy);
}

/**
 * Abbrechen-Knopf für Dialoge. Bewusst type="button": Sonst würde Enter im Eingabefeld
 * den ersten Submit-Knopf auslösen – und das wäre „Abbrechen“.
 */
export function cancelButton(label = 'Abbrechen') {
    const b = el('button', { type: 'button', class: 'btn' }, label);
    b.addEventListener('click', () => b.closest('dialog')?.close('cancel'));
    return b;
}

/** Bestätigungsdialog mit <dialog> (keine Browser-confirm()-Dialoge). */
export function confirmDialog(message, { okLabel = 'OK', danger = false } = {}) {
    return new Promise((resolve) => {
        const dlg = el('dialog', { class: 'dialog' },
            el('form', { method: 'dialog', class: 'form' },
                el('p', {}, message),
                el('div', { class: 'dialog-actions' },
                    cancelButton(),
                    el('button', { value: 'ok', class: `btn ${danger ? 'btn-danger' : 'btn-primary'}` }, okLabel))));
        document.body.append(dlg);
        dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok'); dlg.remove(); });
        dlg.showModal();
    });
}

export function formatDate(value, withTime = true) {
    if (!value) return '–';
    const d = new Date(value.replace(' ', 'T'));
    return withTime
        ? d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
