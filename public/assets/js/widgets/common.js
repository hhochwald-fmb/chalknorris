// Gemeinsame Helfer für Widgets: Zeitformat, Klassenlisten, Medienauswahl.

import { api } from '../core/api.js';
import { el, icon, toast, confirmDialog, setBusy } from '../core/ui.js';

export function formatDuration(totalSec, { forceHours = false } = {}) {
    const neg = totalSec < 0;
    let s = Math.abs(Math.round(totalSec));
    const h = Math.floor(s / 3600);
    s -= h * 3600;
    const m = Math.floor(s / 60);
    s -= m * 60;
    const mm = String(m).padStart(h > 0 || forceHours ? 2 : 1, '0');
    const out = h > 0 || forceHours ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${mm}:${String(s).padStart(2, '0')}`;
    return neg ? `−${out}` : out;
}

/** "5", "5:30", "1:05:00" → Sekunden */
export function parseDuration(text) {
    const parts = String(text).trim().split(':').map((p) => parseInt(p, 10));
    if (parts.some((p) => Number.isNaN(p) || p < 0)) return null;
    if (parts.length === 1) return parts[0] * 60;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
}

export function shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
        const r = new Uint32Array(1);
        crypto.getRandomValues(r);
        const j = r[0] % (i + 1);
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ---------- Klassenlisten ----------

let listCache = null;
const listeners = new Set();

export async function classLists(force = false) {
    if (!listCache || force) {
        try {
            listCache = (await api.get('/api/class-lists')).lists;
        } catch {
            listCache = [];
        }
    }
    return listCache;
}

export function onClassListsChanged(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

async function refreshLists() {
    await classLists(true);
    listeners.forEach((fn) => fn(listCache));
}

/** Namen eines Widgets: aus der gewählten Klassenliste, sonst aus der eigenen Liste im Widget. */
export async function namesFor(config) {
    if (config.listId) {
        const list = (await classLists()).find((l) => l.id === Number(config.listId));
        if (list) return list.names;
    }
    return (config.names ?? '').split('\n').map((n) => n.trim()).filter(Boolean);
}

/** Dialog zum Anlegen und Bearbeiten von Klassenlisten. */
export async function openClassListManager(selectId = null) {
    const lists = await classLists(true);
    const select = el('select', { 'aria-label': 'Klassenliste' });
    const nameInput = el('input', { type: 'text', maxlength: '120', placeholder: 'z. B. 9b' });
    const namesInput = el('textarea', { rows: '12', placeholder: 'Ein Vorname oder Kürzel pro Zeile' });
    const count = el('small', { class: 'hint' });
    const errorBox = el('div', { class: 'form-alert', role: 'alert', hidden: true });
    let current = null;

    function fill() {
        select.replaceChildren(el('option', { value: '' }, '+ Neue Liste'), ...listCache.map((l) => el('option', { value: String(l.id) }, l.name)));
        select.value = current ? String(current.id) : '';
    }
    function show(list) {
        current = list;
        nameInput.value = list?.name ?? '';
        namesInput.value = (list?.names ?? []).join('\n');
        updateCount();
        delBtn.hidden = !list;
    }
    function updateCount() {
        const n = namesInput.value.split('\n').map((x) => x.trim()).filter(Boolean).length;
        count.textContent = `${n} Name${n === 1 ? '' : 'n'}`;
    }
    namesInput.addEventListener('input', updateCount);
    select.addEventListener('change', () => show(listCache.find((l) => String(l.id) === select.value) ?? null));

    const saveBtn = el('button', { type: 'button', class: 'btn btn-primary' }, icon('save'), 'Speichern');
    const delBtn = el('button', { type: 'button', class: 'btn btn-ghost-danger' }, icon('trash-2'), 'Liste löschen');
    const closeBtn = el('button', { type: 'button', class: 'btn' }, 'Schließen');
    const csvBtn = el('button', { type: 'button', class: 'btn btn-sm' }, icon('file-spreadsheet'), 'Aus CSV-Datei …');
    csvBtn.addEventListener('click', async () => {
        const { importClassListCsv } = await import('./classlist-import.js');
        const lists = await importClassListCsv();
        if (!lists?.length) return;
        if (lists.length === 1) {
            // Eine Liste: ins Formular übernehmen, gespeichert wird wie gewohnt
            if (!current || !nameInput.value.trim()) nameInput.value = lists[0].name;
            namesInput.value = lists[0].names.join('\n');
            updateCount();
            toast('Namen übernommen – prüfen und speichern.');
            return;
        }
        // Mehrere Klassen: direkt als neue Listen anlegen
        let ok = 0;
        for (const l of lists) {
            try {
                await api.post('/api/class-lists', { name: l.name, names: l.names });
                ok++;
            } catch (err) {
                toast(`${l.name}: ${err.message}`, 'error');
            }
        }
        await refreshLists();
        fill();
        if (ok) toast(`${ok} Klassenlisten angelegt.`);
    });

    const dlg = el('dialog', { class: 'dialog dialog-wide' },
        el('div', { class: 'form' },
            el('h2', {}, 'Klassenlisten'),
            el('p', { class: 'notice' }, icon('shield-check'), el('span', {}, 'Bitte nur Vornamen oder Kürzel verwenden, keine Nachnamen. Die Listen sind nur für dich sichtbar.')),
            errorBox,
            el('label', { class: 'field' }, el('span', {}, 'Liste'), select),
            el('label', { class: 'field' }, el('span', {}, 'Name der Liste'), nameInput),
            el('label', { class: 'field' }, el('span', {}, 'Namen'), namesInput, count, el('small', { class: 'hint' }, 'Tipp: Du kannst eine Spalte aus einer Tabelle hineinkopieren oder eine CSV-Datei (z. B. aus Excel oder der Schulverwaltung) einlesen.')),
            el('div', { class: 'csv-row' }, csvBtn),
            el('div', { class: 'dialog-actions dialog-actions-split' }, delBtn, el('span', { class: 'spacer' }), closeBtn, saveBtn)));
    document.body.append(dlg);

    saveBtn.addEventListener('click', async () => {
        errorBox.hidden = true;
        setBusy(saveBtn, true);
        try {
            const body = { name: nameInput.value, names: namesInput.value };
            const saved = current
                ? await api.patch(`/api/class-lists/${current.id}`, body)
                : await api.post('/api/class-lists', body);
            await refreshLists();
            current = listCache.find((l) => l.id === saved.id) ?? null;
            fill();
            toast('Klassenliste gespeichert.');
        } catch (err) {
            errorBox.textContent = Object.values(err.errors ?? {})[0] ?? err.message;
            errorBox.hidden = false;
        } finally {
            setBusy(saveBtn, false);
        }
    });
    delBtn.addEventListener('click', async () => {
        if (!current || !(await confirmDialog(`Klassenliste „${current.name}“ löschen?`, { okLabel: 'Löschen', danger: true }))) return;
        try {
            await api.del(`/api/class-lists/${current.id}`);
            await refreshLists();
            show(null);
            fill();
        } catch (err) {
            toast(err.message, 'error');
        }
    });

    return new Promise((resolve) => {
        closeBtn.addEventListener('click', () => dlg.close());
        dlg.addEventListener('close', () => { dlg.remove(); resolve(current?.id ?? null); });
        fill();
        show(listCache.find((l) => l.id === Number(selectId)) ?? null);
        select.value = current ? String(current.id) : '';
        dlg.showModal();
    });
}

/** Einstellungsfeld: Klassenliste wählen oder Namen direkt eingeben. */
export function classListField() {
    return {
        key: 'listId',
        label: 'Namen',
        type: 'custom',
        render(container, config, set) {
            const select = el('select', { 'aria-label': 'Klassenliste' });
            const manual = el('textarea', { rows: '6', placeholder: 'Ein Name pro Zeile' });
            manual.value = config.names ?? '';
            const manualWrap = el('label', { class: 'field' }, el('span', {}, 'Namen (ein Name pro Zeile)'), manual);
            const manage = el('button', { type: 'button', class: 'btn btn-sm' }, icon('users'), 'Listen verwalten …');
            const hint = el('small', { class: 'hint' }, 'Nur Vornamen oder Kürzel, keine Nachnamen.');

            async function fill() {
                const lists = await classLists();
                select.replaceChildren(
                    el('option', { value: '' }, 'Namen hier eingeben'),
                    ...lists.map((l) => el('option', { value: String(l.id) }, `${l.name} (${l.names.length})`)));
                select.value = config.listId ? String(config.listId) : '';
                manualWrap.hidden = select.value !== '';
            }
            select.addEventListener('change', () => {
                manualWrap.hidden = select.value !== '';
                set({ listId: select.value ? Number(select.value) : null });
            });
            manual.addEventListener('input', () => set({ names: manual.value }));
            manage.addEventListener('click', async () => {
                const id = await openClassListManager(select.value || null);
                await fill();
                if (id) {
                    select.value = String(id);
                    manualWrap.hidden = true;
                    set({ listId: id });
                }
            });
            container.append(
                el('label', { class: 'field' }, el('span', {}, 'Klassenliste'), el('div', { class: 'field-inline' }, select, manage), hint),
                manualWrap);
            fill();
        },
    };
}

// ---------- Medien ----------

export function formatBytes(b) {
    if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
    return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export async function uploadFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/media', {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]')?.content ?? '', Accept: 'application/json' },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? 'Upload fehlgeschlagen.');
    return data;
}

/** Mediathek-Dialog: Datei hochladen oder vorhandene wählen. Liefert das Medium oder null. */
export function pickMedia({ type = 'image', title = 'Bild auswählen' } = {}) {
    const accept = { image: 'image/jpeg,image/png,image/gif,image/webp', pdf: 'application/pdf', video: 'video/mp4,video/webm', audio: 'audio/*', html: '.html,.htm,text/html' }[type];
    const input = el('input', { type: 'file', accept, hidden: true });
    const grid = el('div', { class: 'media-grid' });
    const usage = el('small', { class: 'hint' });
    const drop = el('button', { type: 'button', class: 'media-drop' }, icon('upload'), el('span', {}, 'Datei hochladen'), el('small', {}, 'oder hierher ziehen'));
    const cancel = el('button', { type: 'button', class: 'btn' }, 'Abbrechen');
    const dlg = el('dialog', { class: 'dialog dialog-wide' },
        el('div', { class: 'form' }, el('h2', {}, title), drop, input, usage, grid,
            el('div', { class: 'dialog-actions' }, cancel)));
    document.body.append(dlg);

    return new Promise((resolve) => {
        let result = null;
        const done = (m) => { result = m; dlg.close(); };

        async function load() {
            try {
                const data = await api.get(`/api/media?type=${type}`);
                usage.textContent = `Belegt: ${formatBytes(data.used_bytes)} von ${formatBytes(data.quota_bytes)}`;
                grid.replaceChildren(...data.media.map((m) => {
                    const del = el('button', { type: 'button', class: 'media-del', 'aria-label': `${m.original_name} löschen`, title: 'Löschen' }, icon('trash-2'));
                    del.addEventListener('click', async (ev) => {
                        ev.stopPropagation();
                        if (!(await confirmDialog(`„${m.original_name}“ löschen? Screens, die die Datei nutzen, zeigen sie danach nicht mehr an.`, { okLabel: 'Löschen', danger: true }))) return;
                        await api.del(`/api/media/${m.id}`).catch((e) => toast(e.message, 'error'));
                        load();
                    });
                    const preview = m.type === 'image'
                        ? el('img', { src: m.url, alt: '', loading: 'lazy' })
                        : el('div', { class: 'media-icon' }, icon({ pdf: 'file-text', video: 'video', html: 'file-code' }[m.type] ?? 'volume-2'));
                    const card = el('button', { type: 'button', class: 'media-item', title: m.original_name }, preview, el('span', {}, m.original_name), del);
                    card.addEventListener('click', () => done(m));
                    return card;
                }));
                if (data.media.length === 0) grid.append(el('p', { class: 'hint' }, 'Noch keine Dateien hochgeladen.'));
            } catch (err) {
                toast(err.message, 'error');
            }
        }

        async function upload(file) {
            drop.classList.add('is-busy');
            try {
                const m = await uploadFile(file);
                done(m);
            } catch (err) {
                toast(err.message, 'error');
            } finally {
                drop.classList.remove('is-busy');
            }
        }

        drop.addEventListener('click', () => input.click());
        input.addEventListener('change', () => { if (input.files[0]) upload(input.files[0]); });
        drop.addEventListener('dragover', (ev) => { ev.preventDefault(); drop.classList.add('is-over'); });
        drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
        drop.addEventListener('drop', (ev) => {
            ev.preventDefault();
            drop.classList.remove('is-over');
            if (ev.dataTransfer.files[0]) upload(ev.dataTransfer.files[0]);
        });
        cancel.addEventListener('click', () => dlg.close());
        dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
        dlg.showModal();
        load();
    });
}

/** Lädt ein Bild für Canvas-Vorschaubilder (gleiche Domain, kein Tainting). */
const imgCache = new Map();
export function loadImage(url) {
    if (!imgCache.has(url)) {
        imgCache.set(url, new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = url;
        }));
    }
    return imgCache.get(url);
}

/**
 * Einstellungsfeld „Auf welchen Screens zeigen?“ für Widgets mit showEverywhere (Todo-Liste, gekoppelte Anzeigen).
 * config.showOn: Liste von Screen-Ids; leer = auf allen Screens. Der eigene Screen zeigt das Original immer.
 */
export function screenScopeField(env, showIf = () => true) {
    return {
        type: 'custom',
        showIf: (c) => !!c.showEverywhere && showIf(c),
        render(node, current, set) {
            const screens = env?.screens ?? [];
            const own = env?.currentScreenId ?? null;
            if (screens.length < 2) return;
            const ids = screens.map((s) => s.id);
            let chosen = new Set(Array.isArray(current.showOn) && current.showOn.length ? current.showOn.filter((id) => ids.includes(id)) : ids);
            const list = el('div', { class: 'scope-list' });
            const draw = () => {
                list.replaceChildren(...screens.map((s, k) => {
                    const isOwn = s.id === own;
                    const input = el('input', { type: 'checkbox' });
                    input.checked = isOwn || chosen.has(s.id);
                    input.disabled = isOwn;
                    input.addEventListener('change', () => {
                        if (input.checked) chosen.add(s.id); else chosen.delete(s.id);
                        const others = ids.filter((id) => id !== own);
                        const all = others.every((id) => chosen.has(id));
                        // Leere Liste bedeutet „alle“ – so kommen neue Screens automatisch dazu
                        const picked = [...chosen].filter((id) => id !== own);
                        // -1 = auf keinem anderen Screen (leere Liste hieße „alle“)
                        set({ showOn: all ? [] : picked.length ? picked : [-1] });
                    });
                    return el('label', { class: 'scope-item' }, input,
                        el('span', {}, `Screen ${k + 1}${s.title ? ': ' + s.title : ''}${isOwn ? ' (hier liegt das Widget)' : ''}`));
                }));
            };
            const allBtn = el('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, 'Alle');
            allBtn.addEventListener('click', () => { chosen = new Set(ids); set({ showOn: [] }); draw(); });
            const noneBtn = el('button', { type: 'button', class: 'btn btn-sm btn-ghost' }, 'Keine');
            noneBtn.addEventListener('click', () => { chosen = new Set(own ? [own] : []); set({ showOn: [-1] }); draw(); });
            draw();
            node.append(el('div', { class: 'scope' },
                el('div', { class: 'scope-head' }, el('span', {}, 'Auf diesen Screens zeigen'), allBtn, noneBtn), list));
        },
    };
}

/**
 * Vollbild-Knopf für ein Widget (Video, PDF …). Das Widget wird nur größer dargestellt – kein Neuladen,
 * laufende Wiedergabe und Zustand bleiben erhalten.
 * Zuverlässig in jedem Browser: das Widget füllt die ganze Tafel (CSS-Klasse is-maximized). Zusätzlich wird
 * echtes Browser-Vollbild für die Seite versucht; lehnt der Browser ab (z. B. Safari), bleibt es bei Tafelgröße.
 * onKey(ev) bekommt Tasten, solange das Widget groß ist (true zurückgeben = erledigt). Esc verkleinert.
 * Der Knopf muss vom Widget in body eingehängt werden.
 */
export function maximizer(body, { onKey = null, onChange = null } = {}) {
    const fsEl = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
    let big = false;
    let nativeFull = false; // wir haben das Browser-Vollbild angefordert
    const button = el('button', { type: 'button', class: 'w-max no-drag' });

    function setButton() {
        button.replaceChildren(icon(big ? 'minimize' : 'maximize'));
        button.setAttribute('aria-label', big ? 'Verkleinern' : 'Vollbild');
        button.title = big ? 'Verkleinern (Esc)' : 'Vollbild';
    }
    function setBig(on) {
        big = on;
        body.closest('.widget')?.classList.toggle('is-maximized', on);
        document.body.classList.toggle('has-maximized', !!document.querySelector('.widget.is-maximized'));
        setButton();
        if (on) button.blur(); // Leertaste/Enter sollen nicht den Knopf auslösen
        onChange?.(on);
    }
    function enlarge() {
        setBig(true);
        if (fsEl()) return; // Seite schon im Vollbild: volle Tafel reicht
        const root = document.documentElement;
        const req = root.requestFullscreen ?? root.webkitRequestFullscreen;
        if (!req) return;
        nativeFull = true;
        try {
            req.call(root)?.catch?.(() => { nativeFull = false; });
        } catch { nativeFull = false; }
    }
    function shrink() {
        if (!big) return;
        setBig(false);
        if (nativeFull && fsEl()) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
        nativeFull = false;
    }
    button.addEventListener('click', (ev) => { ev.stopPropagation(); if (big) shrink(); else enlarge(); });
    // Browser-Vollbild per Esc beendet → auch wieder klein
    const onFs = () => { if (big && nativeFull && !fsEl()) { nativeFull = false; setBig(false); } };
    const keys = (ev) => {
        if (!big) return;
        if (ev.key === 'Escape') { ev.preventDefault(); shrink(); return; }
        if (ev.target instanceof Element && ev.target.closest('input, textarea, select')) return;
        if (onKey?.(ev)) ev.preventDefault();
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    document.addEventListener('keydown', keys, true);
    setButton();

    return {
        button,
        shrink,
        isBig: () => big,
        destroy() {
            shrink();
            document.removeEventListener('fullscreenchange', onFs);
            document.removeEventListener('webkitfullscreenchange', onFs);
            document.removeEventListener('keydown', keys, true);
        },
    };
}
