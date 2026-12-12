// Admin-Reiter „Updates“: Version anzeigen, nach Updates suchen, installieren (GitHub oder ZIP).

import { api } from '../core/api.js';
import { confirmDialog, el, formatDate, icon, setBusy, toast } from '../core/ui.js';
import { formatBytes } from '../widgets/common.js';

const $ = (sel) => document.querySelector(sel);
let status = null;

function csrf() {
    return document.querySelector('meta[name="csrf-token"]')?.content ?? '';
}

/** Release-Notizen (einfaches Markdown) als DOM – nur Textknoten, kein innerHTML. */
function notes(text) {
    const box = el('div', { class: 'release-notes' });
    let list = null;
    const inline = (line) => {
        const out = [];
        line.split(/(\*\*[^*]+\*\*|`[^`]+`)/).forEach((part) => {
            if (/^\*\*.+\*\*$/.test(part)) out.push(el('strong', {}, part.slice(2, -2)));
            else if (/^`.+`$/.test(part)) out.push(el('code', {}, part.slice(1, -1)));
            else if (part) out.push(part);
        });
        return out;
    };
    for (const raw of String(text).split(/\r?\n/)) {
        const line = raw.trim();
        if (/^[-*]\s+/.test(line)) {
            if (!list) { list = el('ul'); box.append(list); }
            list.append(el('li', {}, ...inline(line.replace(/^[-*]\s+/, ''))));
            continue;
        }
        list = null;
        if (!line) continue;
        if (/^#{1,6}\s+/.test(line)) box.append(el('p', { class: 'notes-heading' }, ...inline(line.replace(/^#{1,6}\s+/, ''))));
        else box.append(el('p', {}, ...inline(line)));
    }
    return box;
}

async function load() {
    try {
        status = await api.get('/api/admin/update');
    } catch (err) {
        toast(err.message, 'error');
        return;
    }
    $('[data-role="cur-version"]').textContent = `ChalkNorris ${status.version}`;
    $('[data-role="env"]').textContent = `PHP ${status.php}`;
    $('[data-role="update-repo"]').value = status.repo;
    $('[data-role="update-repo"]').placeholder = status.defaultRepo;

    const warn = [];
    if (status.git) warn.push(['Diese Installation ist ein Git-Checkout. Aktualisiere sie mit „git pull“ – ein Update über diese Seite würde die Arbeitskopie verändern.', false]);
    if (!status.zip) warn.push(['Die PHP-Erweiterung „zip“ fehlt – Updates können nicht installiert werden.', true]);
    if (!status.curl) warn.push(['cURL fehlt – der Server kann nicht bei GitHub nachsehen. Nutze „ZIP hochladen“.', false]);
    const box = $('[data-role="update-warnings"]');
    box.replaceChildren(...warn.map(([t, bad]) => el('p', { class: `form-alert ${bad ? '' : 'panel-info'}` }, icon('shield-alert'), el('span', {}, t))));
    if (status.pendingMigrations > 0) {
        const run = el('button', { type: 'button', class: 'btn btn-sm' }, 'Jetzt ausführen');
        run.addEventListener('click', async () => {
            try { toast((await api.post('/api/admin/update/migrate')).message); load(); } catch (err) { toast(err.message, 'error'); }
        });
        box.append(el('p', { class: 'form-alert panel-info' }, icon('server'), el('span', {}, `${status.pendingMigrations} Datenbank-Migration(en) stehen aus. `), run));
    }

    const backups = $('[data-role="backups"]');
    backups.replaceChildren(...(status.backups.length
        ? status.backups.map((b) => el('li', {}, icon('archive'), el('span', {}, b.name), el('small', { class: 'hint' }, `${formatDate(b.date)} · ${formatBytes(b.size)}`)))
        : [el('li', { class: 'hint' }, 'Noch keine Sicherungen.')]));
}

async function check(button) {
    const out = $('[data-role="update-result"]');
    setBusy(button, true);
    try {
        const info = await api.post('/api/admin/update/check');
        const parts = [
            el('p', { class: 'update-found' }, icon(info.newer ? 'sparkles' : 'circle-check'),
                el('strong', {}, info.newer ? `Version ${info.version} ist verfügbar` : `Du nutzt die neueste Version (${info.version}).`)),
        ];
        if (info.newer) {
            if (info.name && info.name !== info.version) parts.push(el('p', { class: 'hint' }, info.name + (info.published ? ` · ${formatDate(info.published, false)}` : '')));
            if (info.notes) parts.push(notes(info.notes));
            const inst = el('button', { type: 'button', class: 'btn btn-primary' }, icon('cloud-download'), `Version ${info.version} installieren`);
            inst.addEventListener('click', () => install(inst, info.version));
            parts.push(inst);
        }
        out.replaceChildren(el('div', { class: 'update-box' }, ...parts));
    } catch (err) {
        out.replaceChildren(el('p', { class: 'form-alert' }, err.message));
    } finally {
        setBusy(button, false);
    }
}

async function confirmInstall(label) {
    const extra = status?.git ? ' Achtung: Dies ist ein Git-Checkout – das Update überschreibt Dateien der Arbeitskopie.' : '';
    return confirmDialog(`${label} installieren? Vorher werden die Programmdateien gesichert. Während des Updates kann die App einige Sekunden nicht erreichbar sein.${extra}`, { okLabel: 'Installieren' });
}

async function install(button, version) {
    if (!(await confirmInstall(`Version ${version}`))) return;
    setBusy(button, true);
    try {
        done(await api.post('/api/admin/update/install', { force_git: !!status?.git }));
    } catch (err) {
        toast(err.message, 'error');
        setBusy(button, false);
    }
}

async function upload(file, button) {
    if (!(await confirmInstall(`„${file.name}“`))) return;
    setBusy(button, true);
    const fd = new FormData();
    fd.append('file', file);
    if (status?.git) fd.append('force_git', '1');
    try {
        const r = await fetch('/api/admin/update/upload', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-CSRF-Token': csrf(), Accept: 'application/json' } });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data.error ?? 'Update fehlgeschlagen.');
        done(data);
    } catch (err) {
        toast(err.message, 'error');
        setBusy(button, false);
    }
}

function done(res) {
    toast(res.message);
    // Neu laden, damit die neuen Dateien greifen (Assets haben versionierte Pfade)
    setTimeout(() => location.reload(), 1800);
}

export function initUpdates() {
    $('[data-action="check-update"]').addEventListener('click', (ev) => check(ev.currentTarget));
    $('[data-action="save-repo"]').addEventListener('click', async () => {
        const repo = $('[data-role="update-repo"]').value.trim();
        try {
            const res = await api.put('/api/admin/settings', { update_repo: repo });
            const bad = repo && res.settings.update_repo !== repo;
            $('[data-role="update-result"]').replaceChildren();
            toast(bad ? 'Ungültiges Format – bitte „konto/projekt“ angeben.' : 'Update-Quelle gespeichert.', bad ? 'error' : 'ok');
            load();
        } catch (err) { toast(err.message, 'error'); }
    });
    const file = $('[data-role="update-file"]');
    const up = $('[data-action="upload-update"]');
    up.addEventListener('click', () => file.click());
    file.addEventListener('change', () => { if (file.files[0]) upload(file.files[0], up); file.value = ''; });
}

export const loadUpdates = load;
