// Administration: offene Anfragen, Kontenliste, Einstellungen, Protokoll.

import { api } from '../core/api.js';
import { cancelButton, clearFormErrors, confirmDialog, el, formData, formatDate, icon, setBusy, showFormErrors, toast } from '../core/ui.js';
import { initUpdates, loadUpdates } from '../admin/updates.js';

// Abbrechen-Knöpfe in den Dialogen der Seite (type="button", damit Enter nicht abbricht)
document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-close]');
    if (b) b.closest('dialog')?.close('cancel');
});

const STATUS = {
    pending_email: { label: 'Mail unbestätigt', cls: 'pill-warn' },
    email_verified: { label: 'Wartet auf Freischaltung', cls: 'pill-warn' },
    active: { label: 'Aktiv', cls: 'pill-ok' },
    rejected: { label: 'Abgelehnt', cls: 'pill-danger' },
    disabled: { label: 'Gesperrt', cls: 'pill-danger' },
};

const ACTIONS = {
    'user.registered': 'Registrierung',
    'user.email_verified': 'E-Mail bestätigt',
    'user.password_reset': 'Passwort zurückgesetzt',
    'user.password_changed': 'Passwort geändert',
    'user.self_deleted': 'Konto selbst gelöscht',
    'admin.user_approved': 'Freigeschaltet',
    'admin.user_rejected': 'Abgelehnt',
    'admin.user_disabled': 'Gesperrt',
    'admin.user_enabled': 'Entsperrt',
    'admin.user_role': 'Rolle geändert',
    'admin.user_quota': 'Kontingent geändert',
    'admin.user_deleted': 'Konto gelöscht',
    'admin.user_created': 'Konto angelegt',
    'admin.settings_changed': 'Einstellungen geändert',
    'admin.mail_changed': 'Mail-Einstellungen geändert',
    'admin.mail_test': 'Testmail',
    'admin.update': 'Update installiert',
    'admin.migrations': 'Migrationen ausgeführt',
};

const state = { tab: 'users', filter: 'pending', q: '', me: null, defaultQuota: 500 };

const $ = (sel) => document.querySelector(sel);
const list = $('[data-role="user-list"]');
const statusFilter = $('[data-role="status-filter"]');

// ---------- Tabs ----------
function selectTab(button) {
    document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t === button)));
    state.tab = button.dataset.tab;
    document.querySelectorAll('.tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== state.tab; });
    if (state.tab === 'users') {
        state.filter = button.dataset.filter;
        statusFilter.hidden = state.filter === 'pending';
        statusFilter.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === state.filter)));
        loadUsers();
    } else if (state.tab === 'settings') {
        loadSettings();
    } else if (state.tab === 'audit') {
        loadAudit();
    } else if (state.tab === 'updates') {
        loadUpdates();
    } else if (state.tab === 'mail') {
        loadMail();
    }
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => selectTab(t)));

statusFilter.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-filter]');
    if (!b) return;
    state.filter = b.dataset.filter;
    statusFilter.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    loadUsers();
});

let searchTimer;
$('[data-role="user-search"]').addEventListener('input', (ev) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.q = ev.target.value.trim(); loadUsers(); }, 250);
});

// ---------- Konten ----------
async function loadUsers() {
    const params = new URLSearchParams({ status: state.filter, q: state.q });
    try {
        const data = await api.get(`/api/admin/users?${params}`);
        state.me = data.me;
        state.defaultQuota = data.default_quota_mb;
        const badge = document.querySelector('[data-count="pending"]');
        badge.textContent = data.counts.pending ?? 0;
        badge.classList.toggle('is-hot', (data.counts.pending ?? 0) > 0);
        renderUsers(data.users);
    } catch (err) {
        toast(err.message, 'error');
    }
}

function initials(name) {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
}

function renderUsers(users) {
    list.replaceChildren();
    if (users.length === 0) {
        list.append(el('div', { class: 'empty-state' },
            el('div', { class: 'empty-icon' }, icon(state.filter === 'pending' ? 'circle-check' : 'users')),
            el('h2', {}, state.filter === 'pending' ? 'Keine offenen Anfragen' : 'Keine Konten gefunden'),
            el('p', {}, state.filter === 'pending' ? 'Neue Registrierungen erscheinen hier, sobald die E-Mail bestätigt ist.' : 'Passe Filter oder Suche an.')));
        return;
    }
    for (const u of users) list.append(userRow(u));
}

function userRow(u) {
    const st = STATUS[u.status] ?? { label: u.status, cls: '' };
    const pending = u.status === 'pending_email' || u.status === 'email_verified';
    const isMe = u.id === state.me;

    const meta = [`Registriert ${formatDate(u.created_at, false)}`];
    if (u.approved_at) meta.push(`freigeschaltet ${formatDate(u.approved_at, false)}${u.approved_by_name ? ` von ${u.approved_by_name}` : ''}`);
    if (u.last_login_at) meta.push(`zuletzt angemeldet ${formatDate(u.last_login_at)}`);
    if (u.status_reason) meta.push(`Grund: ${u.status_reason}`);

    const actions = el('div', { class: 'user-actions' });
    if (pending) {
        actions.append(
            el('button', { class: 'btn btn-ok btn-sm', onclick: () => approve(u) }, icon('check'), 'Freischalten'),
            el('button', { class: 'btn btn-sm', onclick: () => reject(u) }, icon('x'), 'Ablehnen'));
    } else if (u.status === 'rejected') {
        actions.append(el('button', { class: 'btn btn-sm', onclick: () => approve(u) }, icon('check'), 'Doch freischalten'));
    }
    if (!isMe) actions.append(moreMenu(u));

    return el('div', { class: `user-row ${pending ? 'is-pending' : ''}` },
        el('div', { class: 'avatar', 'aria-hidden': 'true' }, initials(u.name)),
        el('div', { class: 'user-main' },
            el('div', { class: 'user-name' }, u.name,
                el('span', { class: `pill ${st.cls}` }, st.label),
                u.role === 'admin' ? el('span', { class: 'pill pill-admin' }, 'Admin') : null,
                isMe ? el('span', { class: 'pill' }, 'Du') : null),
            el('div', { class: 'user-email' }, u.email),
            el('div', { class: 'user-meta' }, meta.join(' · '))),
        actions);
}

function moreMenu(u) {
    const wrap = el('div', { class: 'menu' });
    const btn = el('button', { class: 'btn btn-sm btn-icon', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-label': `Weitere Aktionen für ${u.name}` }, icon('ellipsis'));
    const menu = el('div', { class: 'menu-list', role: 'menu', hidden: true });
    const item = (label, ic, fn, danger = false) => el('button', { role: 'menuitem', class: danger ? 'is-danger' : '', onclick: () => { close(); fn(); } }, icon(ic), label);

    if (u.status === 'active') menu.append(item('Sperren', 'lock', () => simple(u, 'disable', `${u.name} sperren? Die Person kann sich dann nicht mehr anmelden.`, 'Sperren')));
    if (u.status === 'disabled') menu.append(item('Entsperren', 'lock-open', () => simple(u, 'enable')));
    if (u.role === 'teacher') menu.append(item('Zum Admin machen', 'shield-check', () => setRole(u, 'admin')));
    else menu.append(item('Admin-Rechte entziehen', 'shield', () => setRole(u, 'teacher')));
    menu.append(item('Speicherkontingent …', 'archive', () => quota(u)));
    menu.append(item('Konto löschen', 'trash-2', () => removeUser(u), true));

    function close() {
        menu.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        document.removeEventListener('click', outside, true);
    }
    function outside(ev) { if (!wrap.contains(ev.target)) close(); }
    btn.addEventListener('click', () => {
        const open = menu.hidden;
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        if (open) document.addEventListener('click', outside, true);
    });
    wrap.append(btn, menu);
    return wrap;
}

async function run(promise) {
    try {
        const res = await promise;
        toast(res.message ?? 'Erledigt.');
        loadUsers();
    } catch (err) {
        toast(err.message, 'error');
    }
}

function approve(u) {
    run(api.post(`/api/admin/users/${u.id}/approve`));
}

async function simple(u, action, question = null, okLabel = 'OK') {
    if (question && !(await confirmDialog(question, { okLabel, danger: true }))) return;
    run(api.post(`/api/admin/users/${u.id}/${action}`));
}

async function setRole(u, role) {
    const q = role === 'admin'
        ? `${u.name} Admin-Rechte geben? Admins können Konten freischalten und alle Einstellungen ändern.`
        : `${u.name} die Admin-Rechte entziehen?`;
    if (!(await confirmDialog(q, { okLabel: 'Ja' }))) return;
    run(api.post(`/api/admin/users/${u.id}/role`, { role }));
}

async function removeUser(u) {
    if (!(await confirmDialog(`Konto von ${u.name} mit allen Screens, Abläufen und Medien endgültig löschen?`, { okLabel: 'Endgültig löschen', danger: true }))) return;
    run(api.del(`/api/admin/users/${u.id}`));
}

function reject(u) {
    const dlg = $('[data-role="reject-dialog"]');
    dlg.querySelector('[data-role="reject-who"]').textContent = `${u.name} (${u.email})`;
    const ta = dlg.querySelector('textarea');
    ta.value = '';
    dlg.onclose = () => {
        if (dlg.returnValue === 'ok') run(api.post(`/api/admin/users/${u.id}/reject`, { reason: ta.value }));
    };
    dlg.showModal();
}

function quota(u) {
    const input = el('input', { type: 'number', min: '0', step: '50', name: 'quota', placeholder: `Standard (${state.defaultQuota} MB)` });
    if (u.storage_quota_mb !== null) input.value = u.storage_quota_mb;
    const used = Math.round((u.storage_used ?? 0) / 1024 / 1024);
    const dlg = el('dialog', { class: 'dialog' },
        el('form', { method: 'dialog', class: 'form' },
            el('h2', {}, 'Speicherkontingent'),
            el('p', {}, `${u.name} nutzt derzeit ${used} MB.`),
            el('label', { class: 'field' }, el('span', {}, 'Kontingent in MB (leer = Standard)'), input),
            el('div', { class: 'dialog-actions' },
                cancelButton(),
                el('button', { value: 'ok', class: 'btn btn-primary' }, 'Speichern'))));
    document.body.append(dlg);
    dlg.addEventListener('close', () => {
        if (dlg.returnValue === 'ok') run(api.post(`/api/admin/users/${u.id}/quota`, { quota_mb: input.value }));
        dlg.remove();
    });
    dlg.showModal();
}

// Konto direkt anlegen
const userDialog = $('[data-role="user-dialog"]');
$('[data-action="new-user"]').addEventListener('click', () => {
    const form = userDialog.querySelector('form');
    form.reset();
    clearFormErrors(form);
    userDialog.showModal();
});
userDialog.querySelector('form').addEventListener('submit', async (ev) => {
    if (ev.submitter?.value !== 'ok') return;
    ev.preventDefault();
    const form = ev.target;
    clearFormErrors(form);
    setBusy(ev.submitter, true);
    try {
        await api.post('/api/admin/users', formData(form));
        userDialog.close();
        toast('Konto angelegt.');
        loadUsers();
    } catch (err) {
        showFormErrors(form, err);
    } finally {
        setBusy(ev.submitter, false);
    }
});

// ---------- Einstellungen ----------
const settingsForm = $('[data-role="settings-form"]');

async function loadSettings() {
    try {
        const s = await api.get('/api/admin/settings');
        for (const input of settingsForm.elements) {
            if (!input.name || !(input.name in s)) continue;
            if (input.type === 'checkbox') input.checked = s[input.name] === '1';
            else input.value = s[input.name];
        }
    } catch (err) {
        toast(err.message, 'error');
    }
}

// Mustertext für Datenschutz/Impressum ins Feld übernehmen
settingsForm.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-action="insert-template"]');
    if (!b) return;
    const area = settingsForm.elements[b.dataset.target];
    if (area.value.trim() !== '' && !(await confirmDialog('Der vorhandene Text wird durch die Vorlage ersetzt. Fortfahren?', { okLabel: 'Ersetzen' }))) return;
    area.value = b.dataset.template;
    area.focus();
    area.setSelectionRange(0, 0);
});

settingsForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const button = settingsForm.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
        const res = await api.put('/api/admin/settings', formData(settingsForm));
        toast(res.message);
    } catch (err) {
        toast(err.message, 'error');
    } finally {
        setBusy(button, false);
    }
});

// ---------- E-Mail ----------
const mailForm = $('[data-role="mail-form"]');

function setTransport(value) {
    mailForm.elements.transport.value = value;
    mailForm.querySelectorAll('[data-role="mail-transport"] button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === value)));
    mailForm.querySelector('[data-role="mail-smtp"]').hidden = value !== 'smtp';
    mailForm.querySelector('[data-role="mail-log-hint"]').hidden = value !== 'log';
}

function fillMail(m) {
    for (const key of ['host', 'port', 'encryption', 'username', 'from', 'from_name']) mailForm.elements[key].value = m[key] ?? '';
    mailForm.elements.password.value = '';
    mailForm.elements.password.placeholder = m.has_password ? '•••••••• (gespeichert – leer lassen = unverändert)' : '';
    mailForm.querySelector('[data-role="mail-pw-hint"]').textContent = m.has_password ? 'Ein Passwort ist hinterlegt.' : 'Noch kein Passwort hinterlegt.';
    setTransport(m.transport === 'log' ? 'log' : 'smtp');
    const src = mailForm.querySelector('[data-role="mail-source"]');
    src.textContent = m.source === 'admin' ? 'Eingestellt hier im Admin-Bereich' : 'Aus config/config.php';
    src.className = `pill ${m.source === 'admin' ? 'pill-ok' : ''}`;
    mailForm.querySelector('[data-action="mail-use-config"]').hidden = m.source !== 'admin';
}

async function loadMail() {
    clearFormErrors(mailForm);
    try {
        fillMail(await api.get('/api/admin/mail'));
    } catch (err) {
        toast(err.message, 'error');
    }
}

mailForm.querySelector('[data-role="mail-transport"]').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-value]');
    if (b) setTransport(b.dataset.value);
});
// Port passend zur Verschlüsselung vorschlagen
mailForm.elements.encryption.addEventListener('change', () => {
    const port = mailForm.elements.port;
    const enc = mailForm.elements.encryption.value;
    if (port.value === '' || port.value === '587' || port.value === '465') port.value = enc === 'ssl' ? '465' : '587';
});

mailForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearFormErrors(mailForm);
    const button = mailForm.querySelector('button[type="submit"]');
    setBusy(button, true);
    try {
        const res = await api.put('/api/admin/mail', formData(mailForm));
        fillMail(res.mail);
        toast(res.message);
    } catch (err) {
        showFormErrors(mailForm, err);
    } finally {
        setBusy(button, false);
    }
});

mailForm.querySelector('[data-action="mail-test"]').addEventListener('click', async (ev) => {
    const button = ev.currentTarget;
    clearFormErrors(mailForm);
    setBusy(button, true);
    const alert = mailForm.querySelector('.form-alert');
    try {
        const res = await api.post('/api/admin/mail/test', formData(mailForm));
        alert.textContent = res.message;
        alert.classList.add('is-ok');
        alert.hidden = false;
    } catch (err) {
        showFormErrors(mailForm, err);
        if (!err.errors || Object.keys(err.errors).length === 0) {
            alert.textContent = `Testmail fehlgeschlagen: ${err.message}`;
            alert.hidden = false;
        }
    } finally {
        setBusy(button, false);
    }
});

mailForm.querySelector('[data-action="mail-use-config"]').addEventListener('click', async () => {
    if (!(await confirmDialog('Die hier gespeicherten Mail-Einstellungen (auch das Passwort) werden gelöscht; es gelten wieder die Werte aus config/config.php.', { okLabel: 'Zurücksetzen' }))) return;
    try {
        const res = await api.post('/api/admin/mail/use-config', {});
        fillMail(res.mail);
        toast(res.message);
    } catch (err) {
        toast(err.message, 'error');
    }
});

// ---------- Protokoll ----------
async function loadAudit() {
    const tbody = $('[data-role="audit-table"] tbody');
    try {
        const { entries } = await api.get('/api/admin/audit');
        tbody.replaceChildren(...entries.map((e) => {
            const d = e.details ?? {};
            const parts = [];
            if (d.email) parts.push(d.email);
            if (d.role) parts.push(`Rolle: ${d.role === 'admin' ? 'Admin' : 'Lehrkraft'}`);
            if (d.reason) parts.push(`Grund: ${d.reason}`);
            if (d.keys) parts.push(d.keys.join(', '));
            if (d.from && d.to) parts.push(`${d.from} → ${d.to}`);
            if ('quota_mb' in d) parts.push(d.quota_mb === null ? 'Standard' : `${d.quota_mb} MB`);
            return el('tr', {},
                el('td', {}, formatDate(e.created_at)),
                el('td', {}, e.user_name ?? '–'),
                el('td', {}, ACTIONS[e.action] ?? e.action),
                el('td', {}, parts.join(' · ')));
        }));
        if (entries.length === 0) tbody.append(el('tr', {}, el('td', { colspan: '4' }, 'Noch keine Einträge.')));
    } catch (err) {
        toast(err.message, 'error');
    }
}

initUpdates();
document.querySelector('a.nav-link[href="/admin"]')?.setAttribute('aria-current', 'page');
loadUsers();

// Kopieren-Knöpfe neben schreibgeschützten Feldern (Cron-Adresse)
document.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-action="copy"]');
    if (!b) return;
    const input = b.parentElement.querySelector('input');
    try {
        await navigator.clipboard.writeText(input.value);
        toast('Kopiert.');
    } catch {
        input.select();
        toast('Bitte mit Strg/Cmd + C kopieren.', 'error');
    }
});
