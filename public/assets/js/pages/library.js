// Bibliothek: Ordnerbaum, Abläufe mit Vorschaubildern, Suche, Sortierung, Schlagwörter, Papierkorb.
// Verschieben per Drag & Drop (Maus) oder über den Dialog „Verschieben“ (Touch).

import { api } from '../core/api.js';
import { el, icon, toast, confirmDialog, promptDialog, formatDate, cancelButton } from '../core/ui.js';
import { applyBackground } from '../screen/backgrounds.js';
import { openClassListManager } from '../widgets/common.js';
import { exportDeck, openImportDialog, openAiDialog } from '../library/exchange.js';
import { renderMedia } from '../library/media.js';
import { openShareDialog, openSendDialog, openTemplateDialog, renderTemplates } from '../library/sharing.js';

const $ = (sel) => document.querySelector(sel);

const FOLDER_COLORS = [
    { value: '', label: 'Keine' }, { value: 'green', label: 'Grün' }, { value: 'teal', label: 'Türkis' },
    { value: 'blue', label: 'Blau' }, { value: 'violet', label: 'Violett' }, { value: 'pink', label: 'Rosa' },
    { value: 'red', label: 'Rot' }, { value: 'orange', label: 'Orange' }, { value: 'yellow', label: 'Gelb' }, { value: 'gray', label: 'Grau' },
];

const state = {
    view: 'all',
    folder: null,
    q: '',
    sort: localStorage.getItem('cn.lib.sort') ?? 'updated',
    tag: '',
    folders: [],
    shared: [], // mit mir geteilte Ordner (Wurzeln mit parent_id null)
    isAdmin: document.querySelector('[data-role="library"]')?.dataset.admin === '1',
    expanded: new Set(JSON.parse(localStorage.getItem('cn.lib.expanded') ?? '[]')),
};

// ---------------------------------------------------------------- Laden

async function load() {
    const params = new URLSearchParams({ view: ['templates', 'media'].includes(state.view) ? 'shared' : state.view, sort: state.sort });
    if (state.view === 'folder') params.set('folder', state.folder ?? '');
    if (state.q) params.set('q', state.q);
    if (state.tag) params.set('tag', state.tag);
    try {
        const data = await api.get(`/api/library?${params}`);
        state.folders = data.folders;
        state.shared = data.shared ?? [];
        renderTree();
        renderHead();
        if (state.view === 'media') {
            $('[data-role="tags"]').replaceChildren();
            await renderMedia($('[data-role="content"]'), { menu: popupMenu });
        } else if (state.view === 'trash') renderTrash(data.trash);
        else if (state.view === 'templates') {
            $('[data-role="tags"]').replaceChildren();
            renderTemplates($('[data-role="content"]'), { menu: popupMenu, reload: load });
        } else if (state.view === 'shared') {
            $('[data-role="tags"]').replaceChildren();
            renderSharedOverview();
        } else {
            renderTags(data.tags ?? []);
            renderDecks(data.decks);
        }
    } catch (err) {
        toast(err.message, 'error');
    }
}

function go(view, folder = null) {
    state.view = view;
    state.folder = folder;
    state.tag = '';
    const url = new URL(location.href);
    url.search = '';
    if (view !== 'all') url.searchParams.set('view', view);
    if (folder) url.searchParams.set('folder', String(folder));
    history.replaceState(null, '', url);
    load();
}

// ---------------------------------------------------------------- Ordnerbaum

function children(parentId, list = state.folders) {
    return list.filter((f) => f.parent_id === parentId);
}

/** Geteilter Ordner (oder null, wenn eigener/unbekannt). */
function sharedFolder(id) {
    return state.shared.find((f) => f.id === id) ?? null;
}

function pathTo(folderId) {
    const list = sharedFolder(folderId) ? state.shared : state.folders;
    const path = [];
    let f = list.find((x) => x.id === folderId);
    while (f) {
        path.unshift(f);
        f = list.find((x) => x.id === f.parent_id);
    }
    return path;
}

function renderTree() {
    const tree = $('[data-role="tree"]');
    const build = (parentId, depth, list = state.folders) => children(parentId, list).map((f) => {
        const isShared = list === state.shared;
        const kids = children(f.id, list);
        const open = state.expanded.has(f.id) || pathTo(state.folder ?? -1).some((p) => p.id === f.id);
        const toggle = el('button', { type: 'button', class: 'tree-toggle', 'aria-label': open ? 'Zuklappen' : 'Aufklappen', 'aria-expanded': String(open), hidden: kids.length === 0 }, icon(open ? 'chevron-down' : 'chevron-right'));
        toggle.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (open) state.expanded.delete(f.id); else state.expanded.add(f.id);
            localStorage.setItem('cn.lib.expanded', JSON.stringify([...state.expanded]));
            renderTree();
        });
        const menu = el('button', { type: 'button', class: 'tree-menu', 'aria-label': `Aktionen für Ordner ${f.name}`, title: 'Aktionen' }, icon('ellipsis'));
        menu.addEventListener('click', (ev) => { ev.stopPropagation(); if (isShared) sharedFolderMenu(f, menu); else folderMenu(f, menu); });
        const canDrop = !isShared || f.permission === 'edit';
        const row = el('div', {
            class: `tree-row ${canDrop ? 'lib-drop' : ''} ${state.view === 'folder' && state.folder === f.id ? 'is-active' : ''}`,
            role: 'button', tabindex: '0', draggable: String(!isShared),
            dataset: { folder: String(f.id) },
            title: isShared && f.root ? `Geteilt von ${f.owner_name} · ${f.permission === 'edit' ? 'Bearbeiten' : 'Ansehen & kopieren'}` : null,
        },
        el('span', { class: 'tree-indent' }), toggle,
        el('span', { class: `folder-dot color-${f.color || 'none'}` }, icon(isShared && f.root ? 'folder-open' : 'folder')),
        el('span', { class: 'tree-name' }, f.name),
        (!isShared && f.member_count) ? el('span', { class: 'tree-shared', title: `Geteilt mit ${f.member_count} ${f.member_count === 1 ? 'Person' : 'Personen'}` }, icon('users')) : null,
        (isShared && f.permission === 'view' && f.root) ? el('span', { class: 'tree-shared', title: 'Nur ansehen & kopieren' }, icon('eye')) : null,
        el('span', { class: 'tree-count' }, f.deck_count ? String(f.deck_count) : ''),
        menu);
        row.style.setProperty('--depth', String(depth));
        row.addEventListener('click', () => go('folder', f.id));
        row.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') go('folder', f.id); });
        if (!isShared) row.addEventListener('dragstart', (ev) => {
            ev.dataTransfer.setData('text/x-cn-folder', String(f.id));
            ev.dataTransfer.effectAllowed = 'move';
        });
        return [row, ...(open ? build(f.id, depth + 1, list) : [])];
    }).flat();
    const rows = build(null, 0);
    tree.replaceChildren(...rows);
    if (rows.length === 0) tree.append(el('p', { class: 'tree-empty' }, 'Noch keine Ordner.'));
    if (state.shared.length) {
        const head = el('button', { type: 'button', class: `lib-section lib-section-link ${state.view === 'shared' ? 'is-active' : ''}` }, el('span', {}, 'Geteilt mit mir'), icon('share-2'));
        head.addEventListener('click', () => go('shared'));
        tree.append(head, ...build(null, 0, state.shared));
    }
    document.querySelectorAll('.lib-link').forEach((b) => {
        const active = b.dataset.view === state.view && (state.view !== 'folder' || (b.dataset.folder === '' && state.folder === null));
        b.classList.toggle('is-active', active);
    });
    bindDropTargets();
}

function bindDropTargets() {
    document.querySelectorAll('.lib-drop').forEach((t) => {
        if (t.dataset.bound) return;
        t.dataset.bound = '1';
        t.addEventListener('dragover', (ev) => {
            if (![...ev.dataTransfer.types].some((x) => x.startsWith('text/x-cn-'))) return;
            ev.preventDefault();
            t.classList.add('is-drop');
        });
        t.addEventListener('dragleave', () => t.classList.remove('is-drop'));
        t.addEventListener('drop', async (ev) => {
            ev.preventDefault();
            t.classList.remove('is-drop');
            const target = t.dataset.folder ? Number(t.dataset.folder) : null;
            const deck = ev.dataTransfer.getData('text/x-cn-deck');
            const folder = ev.dataTransfer.getData('text/x-cn-folder');
            try {
                if (deck) {
                    await api.patch(`/api/decks/${deck}`, { folder_id: target });
                    toast('Ablauf verschoben.');
                } else if (folder && Number(folder) !== target) {
                    await api.patch(`/api/folders/${folder}`, { parent_id: target });
                    if (target) state.expanded.add(target);
                    toast('Ordner verschoben.');
                }
                load();
            } catch (err) {
                toast(err.message, 'error');
            }
        });
    });
}

function folderMenu(f, anchor) {
    popupMenu(anchor, [
        ['Unterordner anlegen', 'folder-plus', () => newFolder(f.id)],
        [f.member_count ? `Teilen (${f.member_count})` : 'Teilen …', 'share-2', () => openShareDialog(f, load)],
        ['Umbenennen', 'pencil', async () => {
            const name = await promptDialog('Ordner umbenennen', { value: f.name, label: 'Name', maxlength: 120 });
            if (name) patchFolder(f, { name });
        }],
        ['Farbe', 'palette', () => colorDialog(f)],
        ['Verschieben', 'folder-input', async () => {
            const target = await chooseFolder('Ordner verschieben nach', f.id);
            if (target !== undefined) patchFolder(f, { parent_id: target });
        }],
        ['In den Papierkorb', 'trash-2', async () => {
            if (!(await confirmDialog(`Ordner „${f.name}“ mit allen Unterordnern und Abläufen in den Papierkorb legen? Du kannst ihn 30 Tage lang wiederherstellen.`, { okLabel: 'In den Papierkorb', danger: true }))) return;
            try {
                await api.del(`/api/folders/${f.id}`);
                if (state.folder === f.id) go('all'); else load();
                toast('Ordner im Papierkorb.', 'ok', { label: 'Rückgängig', fn: () => api.post(`/api/folders/${f.id}/restore`).then(load) });
            } catch (err) { toast(err.message, 'error'); }
        }, true],
    ]);
}

function sharedFolderMenu(f, anchor) {
    const items = [['Öffnen', 'folder-open', () => go('folder', f.id)]];
    if (f.permission === 'edit') items.push(['Neuer Ablauf hier', 'plus', () => { state.view = 'folder'; state.folder = f.id; newDeck(); }]);
    if (f.root) {
        items.push(['Ordner verlassen', 'log-out', async () => {
            if (!(await confirmDialog(`Den geteilten Ordner „${f.name}“ verlassen? Er verschwindet aus deiner Bibliothek; ${f.owner_name} kann ihn wieder mit dir teilen.`, { okLabel: 'Verlassen', danger: true }))) return;
            try {
                const me = Number(document.querySelector('[data-role="library"]').dataset.user);
                toast((await api.del(`/api/folders/${f.id}/members/${me}`)).message);
                go('all');
            } catch (err) { toast(err.message, 'error'); }
        }, true]);
    }
    popupMenu(anchor, items);
}

/** Übersicht „Geteilt mit mir“: freigegebene Ordner als Kacheln. */
function renderSharedOverview() {
    const content = $('[data-role="content"]');
    const roots = state.shared.filter((f) => f.root);
    if (!roots.length) {
        content.replaceChildren(el('div', { class: 'empty-state' }, el('div', { class: 'empty-icon' }, icon('share-2')),
            el('h2', {}, 'Noch nichts geteilt'), el('p', {}, 'Wenn eine Kollegin oder ein Kollege einen Ordner mit dir teilt, erscheint er hier.')));
        return;
    }
    content.replaceChildren(el('div', { class: 'folder-tiles' }, ...roots.map((f) => {
        const tile = el('button', { type: 'button', class: 'folder-tile' },
            el('span', { class: `folder-dot color-${f.color || 'none'}` }, icon('folder-open')),
            el('span', { class: 'folder-tile-name' }, f.name, el('small', {}, `${f.owner_name} · ${f.permission === 'edit' ? 'Bearbeiten' : 'Ansehen & kopieren'}`)),
            el('span', { class: 'tree-count' }, f.deck_count ? `${f.deck_count}` : ''));
        tile.addEventListener('click', () => go('folder', f.id));
        return tile;
    })));
}

async function patchFolder(f, body) {
    try {
        await api.patch(`/api/folders/${f.id}`, body);
        load();
    } catch (err) {
        toast(err.message, 'error');
    }
}

async function newFolder(parentId = null) {
    const name = await promptDialog(parentId ? 'Neuer Unterordner' : 'Neuer Ordner', { label: 'Name', placeholder: 'z. B. Physik 9b', okLabel: 'Anlegen', maxlength: 120 });
    if (!name) return;
    try {
        const res = await api.post('/api/folders', { name, parent_id: parentId });
        if (parentId) state.expanded.add(parentId);
        go('folder', res.id);
    } catch (err) {
        toast(err.message, 'error');
    }
}

function colorDialog(f) {
    const dlg = el('dialog', { class: 'dialog' },
        el('form', { method: 'dialog', class: 'form' },
            el('h2', {}, `Farbe für „${f.name}“`),
            el('div', { class: 'color-grid' }, ...FOLDER_COLORS.map((c) => el('button', { value: c.value || 'none', class: `color-choice color-${c.value || 'none'}`, 'aria-pressed': String((f.color ?? '') === c.value) }, icon('folder'), el('span', {}, c.label)))),
            el('div', { class: 'dialog-actions' }, cancelButton())));
    document.body.append(dlg);
    dlg.addEventListener('close', () => {
        const v = dlg.returnValue;
        dlg.remove();
        if (v && v !== 'cancel') patchFolder(f, { color: v === 'none' ? '' : v });
    });
    dlg.showModal();
}

/** Ordnerauswahl; liefert Ordner-ID, null (oberste Ebene) oder undefined (abgebrochen). */
function chooseFolder(title, excludeId = null) {
    return new Promise((resolve) => {
        let result;
        const excluded = new Set();
        if (excludeId) {
            const stack = [excludeId];
            while (stack.length) {
                const id = stack.pop();
                excluded.add(id);
                children(id).forEach((c) => stack.push(c.id));
            }
        }
        const options = [];
        const walk = (parentId, depth) => children(parentId).forEach((f) => {
            if (excluded.has(f.id)) return;
            options.push({ id: f.id, label: f.name, depth, color: f.color });
            walk(f.id, depth + 1);
        });
        walk(null, 0);
        // Geteilte Ordner mit Bearbeitungsrecht als Ziel für eigene Abläufe
        const walkShared = (parentId, depth) => children(parentId, state.shared).forEach((f) => {
            if (f.permission === 'edit') options.push({ id: f.id, label: f.root ? `${f.name} (geteilt von ${f.owner_name})` : f.name, depth, color: f.color });
            walkShared(f.id, depth + 1);
        });
        if (!excludeId) walkShared(null, 0);
        const list = el('div', { class: 'folder-choose' },
            el('button', { type: 'button', class: 'folder-choice', dataset: { id: '' } }, icon('inbox'), el('span', {}, 'Ohne Ordner (oberste Ebene)')),
            ...options.map((o) => {
                const b = el('button', { type: 'button', class: 'folder-choice', dataset: { id: String(o.id) } }, el('span', { class: `folder-dot color-${o.color || 'none'}` }, icon('folder')), el('span', {}, o.label));
                b.style.setProperty('--depth', String(o.depth));
                return b;
            }));
        const dlg = el('dialog', { class: 'dialog' },
            el('div', { class: 'form' }, el('h2', {}, title), list,
                el('div', { class: 'dialog-actions' }, el('button', { type: 'button', class: 'btn', dataset: { cancel: '1' } }, 'Abbrechen'))));
        list.addEventListener('click', (ev) => {
            const b = ev.target.closest('.folder-choice');
            if (!b) return;
            result = b.dataset.id ? Number(b.dataset.id) : null;
            dlg.close();
        });
        dlg.querySelector('[data-cancel]').addEventListener('click', () => dlg.close());
        document.body.append(dlg);
        dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
        dlg.showModal();
    });
}

// ---------------------------------------------------------------- Kopfbereich

function renderHead() {
    const titles = { all: 'Alle Abläufe', recent: 'Zuletzt benutzt', trash: 'Papierkorb', templates: 'Vorlagen', shared: 'Geteilt mit mir', media: 'Meine Medien' };
    const crumb = $('[data-role="breadcrumb"]');
    crumb.replaceChildren();
    let title = titles[state.view] ?? '';
    if (state.view === 'folder') {
        if (state.folder === null) {
            title = 'Ohne Ordner';
        } else {
            const path = pathTo(state.folder);
            title = path.at(-1)?.name ?? 'Ordner';
            const sf = sharedFolder(state.folder);
            if (sf) {
                const a = el('button', { type: 'button', class: 'crumb' }, 'Geteilt mit mir');
                a.addEventListener('click', () => go('shared'));
                crumb.append(a, el('span', { class: 'crumb-sep' }, '/'));
            }
            path.slice(0, -1).forEach((p) => {
                const a = el('button', { type: 'button', class: 'crumb' }, p.name);
                a.addEventListener('click', () => go('folder', p.id));
                crumb.append(a, el('span', { class: 'crumb-sep' }, '/'));
            });
        }
    }
    $('[data-role="view-title"]').textContent = title;
    document.title = `${title} · ChalkNorris`;
    $('.lib-tools').hidden = ['trash', 'templates', 'shared', 'media'].includes(state.view);
}

function renderTags(tags) {
    const box = $('[data-role="tags"]');
    box.replaceChildren();
    if (tags.length === 0) return;
    box.append(el('span', { class: 'hint' }, icon('tag'), 'Schlagwörter:'));
    for (const t of tags) {
        const b = el('button', { type: 'button', class: 'tag-chip', 'aria-pressed': String(state.tag === t) }, t);
        b.addEventListener('click', () => { state.tag = state.tag === t ? '' : t; load(); });
        box.append(b);
    }
}

// ---------------------------------------------------------------- Abläufe

function renderDecks(decks) {
    const content = $('[data-role="content"]');
    content.replaceChildren();

    // Unterordner als Kacheln (in der Ordneransicht)
    if (state.view === 'folder' && !state.q && !state.tag) {
        const subs = children(state.folder, sharedFolder(state.folder) ? state.shared : state.folders);
        if (subs.length) {
            content.append(el('div', { class: 'folder-tiles' }, ...subs.map((f) => {
                const tile = el('button', { type: 'button', class: 'folder-tile lib-drop', dataset: { folder: String(f.id) }, draggable: 'true' },
                    el('span', { class: `folder-dot color-${f.color || 'none'}` }, icon('folder')),
                    el('span', { class: 'folder-tile-name' }, f.name),
                    el('span', { class: 'tree-count' }, f.deck_count ? `${f.deck_count}` : ''));
                tile.addEventListener('click', () => go('folder', f.id));
                tile.addEventListener('dragstart', (ev) => ev.dataTransfer.setData('text/x-cn-folder', String(f.id)));
                return tile;
            })));
            bindDropTargets();
        }
    }

    if (decks.length === 0) {
        const searching = state.q || state.tag;
        content.append(el('div', { class: 'empty-state' },
            el('div', { class: 'empty-icon' }, icon(searching ? 'search' : 'presentation')),
            el('h2', {}, searching ? 'Nichts gefunden' : state.view === 'recent' ? 'Noch nichts benutzt' : 'Hier ist noch nichts'),
            el('p', {}, searching ? 'Versuche einen anderen Suchbegriff.' : 'Lege einen neuen Ablauf an. Ein Ablauf besteht aus einem oder mehreren Screens.'),
            searching || sharedFolder(state.folder)?.permission === 'view' ? null : newDeckButton()));
        return;
    }
    content.append(el('div', { class: 'deck-grid' }, ...decks.map(deckCard)));
    fillMissingThumbs(decks);
}

/**
 * Abläufe ohne Vorschaubild (z. B. mit KI erstellt oder importiert, noch nie im Editor gespeichert):
 * Vorschau des ersten Screens hier zeichnen und hochladen. Nur eigene/bearbeitbare, nacheinander, höchstens 8.
 */
let thumbRun = 0;
async function fillMissingThumbs(decks) {
    const todo = decks.filter((d) => d.thumbs?.[0] && !d.thumbs[0].url && (d.permission === 'own' || d.permission === 'edit')).slice(0, 8);
    if (todo.length === 0) return;
    const run = ++thumbRun;
    const { renderThumbnail } = await import('../screen/thumbnail.js');
    const token = document.querySelector('meta[name="csrf-token"]')?.content ?? '';
    for (const d of todo) {
        if (run !== thumbRun) return; // Ansicht gewechselt
        try {
            const full = await api.get(`/api/decks/${d.id}`);
            const s = full.screens?.[0];
            if (!s || s.thumb) continue;
            const blob = await renderThumbnail(s);
            if (!blob) continue;
            const res = await fetch(`/api/screens/${s.id}/thumbnail`, {
                method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type, 'X-CSRF-Token': token }, body: blob,
            });
            if (!res.ok) continue;
            const { thumb } = await res.json();
            d.thumbs[0].url = thumb;
            const box = document.querySelector(`.deck-card[data-deck="${d.id}"] .deck-thumb`);
            if (box && !box.querySelector('img')) box.prepend(el('img', { src: thumb, alt: '', loading: 'lazy', draggable: 'false' }));
        } catch { /* Vorschau ist nicht wichtig */ }
    }
}

function newDeckButton() {
    const b = el('button', { type: 'button', class: 'btn btn-primary' }, icon('plus'), 'Neuer Ablauf');
    b.addEventListener('click', newDeck);
    return b;
}

function deckCard(d) {
    const first = d.thumbs[0];
    const thumb = el('div', { class: 'deck-thumb' });
    applyBackground(thumb, first?.background);
    if (first?.url) {
        const img = el('img', { src: first.url, alt: '', loading: 'lazy', draggable: 'false' });
        img.addEventListener('error', () => img.remove());
        thumb.append(img);
    }
    if (d.screen_count > 1) thumb.append(el('span', { class: 'deck-count' }, icon('layers'), String(d.screen_count)));

    const menu = el('button', { type: 'button', class: 'btn btn-icon btn-sm deck-menu', 'aria-label': `Aktionen für ${d.title}`, title: 'Aktionen' }, icon('ellipsis-vertical'));
    menu.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); deckMenu(d, menu); });

    const folder = state.view !== 'folder' && d.folder_id ? state.folders.find((f) => f.id === d.folder_id) : null;
    const own = d.permission === 'own';
    const card = el('a', { class: 'deck-card', dataset: { deck: String(d.id) }, href: d.permission === 'view' ? `/present/${d.id}` : `/edit/${d.id}`, draggable: String(own) },
        thumb,
        el('div', { class: 'deck-info' },
            el('div', { class: 'deck-title' }, d.title),
            d.description ? el('div', { class: 'deck-desc', title: d.description }, d.description) : null,
            el('div', { class: 'deck-meta' },
                folder ? el('span', { class: 'deck-folder' }, el('span', { class: `folder-dot color-${folder.color || 'none'}` }, icon('folder')), folder.name) : null,
                d.owner_name ? el('span', { class: 'deck-owner' }, icon('user'), d.owner_name) : null,
                d.permission === 'view' ? el('span', { class: 'deck-owner' }, icon('eye'), 'ansehen') : null,
                el('span', {}, `geändert ${relTime(d.changed_at)}`)),
            d.tags.length ? el('div', { class: 'deck-tags' }, ...d.tags.map((t) => el('span', { class: 'tag-chip tag-chip-sm' }, t))) : null),
        menu);
    if (own) card.addEventListener('dragstart', (ev) => {
        ev.dataTransfer.setData('text/x-cn-deck', String(d.id));
        ev.dataTransfer.effectAllowed = 'move';
        card.classList.add('is-dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('is-dragging'));
    return card;
}

function deckMenu(d, anchor) {
    const err = (e) => toast(e.message, 'error');
    const own = d.permission === 'own';
    const canEdit = own || d.permission === 'edit';
    const items = [['Präsentieren', 'presentation', () => { location.href = `/present/${d.id}`; }]];
    if (canEdit) {
        items.push(['Bearbeiten', 'pencil', () => { location.href = `/edit/${d.id}`; }]);
        items.push(['Umbenennen', 'type', async () => {
            const title = await promptDialog('Ablauf umbenennen', { value: d.title, label: 'Titel' });
            if (title) api.patch(`/api/decks/${d.id}`, { title }).then(load).catch(err);
        }]);
        items.push([d.description ? 'Beschreibung ändern' : 'Beschreibung hinzufügen', 'notebook-text', async () => {
            const description = await promptDialog('Beschreibung', { value: d.description ?? '', label: 'Worum geht es? (Klasse, Ziel, Material, Hinweise …)', placeholder: 'z. B. Klasse 8, Einstieg Brechung: Versuch mit Laser und Wasserbecken. Danach Arbeitsblatt S. 12.', maxlength: 1000, multiline: true });
            if (description !== null) api.patch(`/api/decks/${d.id}`, { description }).then(load).catch(err);
        }]);
        items.push(['Schlagwörter', 'tag', async () => {
            const tags = await promptDialog('Schlagwörter', { value: d.tags.join(', '), label: 'Durch Komma getrennt', placeholder: 'z. B. Optik, Einstieg', maxlength: 500 });
            if (tags !== null) api.patch(`/api/decks/${d.id}`, { tags }).then(load).catch(err);
        }]);
    }
    items.push([own ? 'Duplizieren' : 'Kopie in meine Bibliothek', 'copy', () => api.post(`/api/decks/${d.id}/duplicate`).then((r) => { toast(r.message); load(); }).catch(err)]);
    items.push(['Kopie senden an …', 'send', () => openSendDialog(d)]);
    items.push(['Exportieren (.chalk)', 'file-down', () => exportDeck(d)]);
    items.push(['Als KI-Stilbeispiel verwenden …', 'wand-sparkles', () => openAiDialog({ folderId: state.view === 'folder' ? state.folder : null, onDone: (res) => { load(); if (res?.redirect) setTimeout(() => { location.href = res.redirect; }, 900); }, exampleDeck: d })]);
    if (state.isAdmin) items.push(['Als Vorlage veröffentlichen …', 'sparkles', () => openTemplateDialog({ deck: d, onDone: () => go('templates') })]);
    if (own) {
        items.push(['Verschieben', 'folder-input', async () => {
            const target = await chooseFolder('Ablauf verschieben nach');
            if (target !== undefined) api.patch(`/api/decks/${d.id}`, { folder_id: target }).then(() => { toast('Ablauf verschoben.'); load(); }).catch(err);
        }]);
        items.push(['In den Papierkorb', 'trash-2', async () => {
            try {
                await api.del(`/api/decks/${d.id}`);
                load();
                toast('Ablauf im Papierkorb.', 'ok', { label: 'Rückgängig', fn: () => api.post(`/api/decks/${d.id}/restore`).then(load) });
            } catch (e) { err(e); }
        }, true]);
    }
    popupMenu(anchor, items);
}

async function newDeck() {
    try {
        const res = await api.post('/api/decks', { title: 'Neuer Ablauf', folder_id: state.view === 'folder' ? state.folder : null });
        location.href = res.redirect;
    } catch (err) {
        toast(err.message, 'error');
    }
}

// ---------------------------------------------------------------- Papierkorb

function renderTrash(trash) {
    $('[data-role="tags"]').replaceChildren();
    const content = $('[data-role="content"]');
    const total = trash.folders.length + trash.decks.length + trash.screens.length;
    if (total === 0) {
        content.replaceChildren(el('div', { class: 'empty-state' }, el('div', { class: 'empty-icon' }, icon('trash-2')), el('h2', {}, 'Der Papierkorb ist leer'),
            el('p', {}, 'Gelöschte Ordner, Abläufe und Screens bleiben hier 30 Tage, danach werden sie endgültig gelöscht.')));
        return;
    }
    const row = (ic, title, sub, restoreUrl, destroyUrl) => {
        const restoreBtn = el('button', { type: 'button', class: 'btn btn-sm' }, icon('archive-restore'), 'Wiederherstellen');
        restoreBtn.addEventListener('click', () => api.post(restoreUrl).then((r) => { toast(r.message); load(); }).catch((e) => toast(e.message, 'error')));
        const delBtn = el('button', { type: 'button', class: 'btn btn-sm btn-ghost-danger', title: 'Endgültig löschen', 'aria-label': `${title} endgültig löschen` }, icon('trash-2'));
        delBtn.addEventListener('click', async () => {
            if (!(await confirmDialog(`„${title}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`, { okLabel: 'Endgültig löschen', danger: true }))) return;
            api.del(destroyUrl).then((r) => { toast(r.message); load(); }).catch((e) => toast(e.message, 'error'));
        });
        return el('div', { class: 'trash-row' }, el('div', { class: 'trash-icon' }, ic), el('div', { class: 'trash-main' }, el('div', { class: 'trash-title' }, title), el('div', { class: 'hint' }, sub)), restoreBtn, delBtn);
    };
    const daysLeft = (d) => Math.max(0, 30 - Math.floor((Date.now() - new Date(d.replace(' ', 'T')).getTime()) / 86400000));
    const emptyBtn = el('button', { type: 'button', class: 'btn btn-ghost-danger' }, icon('trash-2'), 'Papierkorb leeren');
    emptyBtn.addEventListener('click', async () => {
        if (!(await confirmDialog(`Alle ${total} Einträge im Papierkorb endgültig löschen?`, { okLabel: 'Endgültig löschen', danger: true }))) return;
        api.del('/api/trash').then((r) => { toast(r.message); load(); }).catch((e) => toast(e.message, 'error'));
    });
    content.replaceChildren(
        el('div', { class: 'trash-head' }, el('p', { class: 'hint' }, 'Einträge werden 30 Tage nach dem Löschen automatisch endgültig entfernt.'), emptyBtn),
        el('div', { class: 'trash-list' },
            ...trash.folders.map((f) => row(el('span', { class: `folder-dot color-${f.color || 'none'}` }, icon('folder')), f.name, `Ordner · gelöscht ${formatDate(f.deleted_at)} · noch ${daysLeft(f.deleted_at)} Tage`, `/api/folders/${f.id}/restore`, `/api/trash/folders/${f.id}`)),
            ...trash.decks.map((d) => row(icon('presentation'), d.title, `Ablauf mit ${d.screen_count} Screen(s) · gelöscht ${formatDate(d.deleted_at)} · noch ${daysLeft(d.deleted_at)} Tage`, `/api/decks/${d.id}/restore`, `/api/trash/decks/${d.id}`)),
            ...trash.screens.map((s) => row(s.thumb ? el('img', { src: s.thumb, alt: '' }) : icon('monitor'), s.title || `Screen ${s.position + 1}`, `Screen aus „${s.deck_title}“ · gelöscht ${formatDate(s.deleted_at)} · noch ${daysLeft(s.deleted_at)} Tage`, `/api/screens/${s.id}/restore`, `/api/trash/screens/${s.id}`))));
}

// ---------------------------------------------------------------- Hilfen

function popupMenu(anchor, items) {
    document.querySelector('.popup-menu')?.remove();
    const menu = el('div', { class: 'menu-list popup-menu', role: 'menu' }, ...items.map(([label, ic, fn, danger]) => {
        const b = el('button', { type: 'button', role: 'menuitem', class: danger ? 'is-danger' : '' }, icon(ic), label);
        b.addEventListener('click', () => { menu.remove(); fn(); });
        return b;
    }));
    document.body.append(menu);
    const r = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.right - 230, window.innerWidth - 240))}px`;
    menu.style.top = `${Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8)}px`;
    menu.querySelector('button')?.focus();
    const close = (ev) => {
        if (ev.type === 'keydown' && ev.key !== 'Escape') return;
        if (ev.type === 'pointerdown' && menu.contains(ev.target)) return;
        menu.remove();
        document.removeEventListener('pointerdown', close, true);
        document.removeEventListener('keydown', close, true);
    };
    setTimeout(() => {
        document.addEventListener('pointerdown', close, true);
        document.addEventListener('keydown', close, true);
    });
}

function relTime(value) {
    if (!value) return '';
    const diff = (Date.now() - new Date(value.replace(' ', 'T')).getTime()) / 1000;
    if (diff < 60) return 'gerade eben';
    if (diff < 3600) return `vor ${Math.floor(diff / 60)} min`;
    if (diff < 86400) return `vor ${Math.floor(diff / 3600)} h`;
    if (diff < 7 * 86400) {
        const d = Math.floor(diff / 86400);
        return d === 1 ? 'gestern' : `vor ${d} Tagen`;
    }
    return `am ${formatDate(value, false)}`;
}

// ---------------------------------------------------------------- Start

function init() {
    const q = new URLSearchParams(location.search);
    state.view = q.get('view') ?? 'all';
    state.folder = q.get('folder') ? Number(q.get('folder')) : null;
    $('[data-role="sort"]').value = state.sort;

    document.querySelectorAll('.lib-link[data-view]').forEach((b) => b.addEventListener('click', () => go(b.dataset.view, null)));
    $('[data-action="new-deck"]').addEventListener('click', newDeck);
    $('[data-action="new-folder"]').addEventListener('click', () => newFolder(null));
    const target = () => (state.view === 'folder' ? state.folder : null);
    const opened = (res) => { load(); if (res?.id) setTimeout(() => { location.href = res.redirect; }, 900); };
    $('[data-action="import"]').addEventListener('click', () => openImportDialog({ folderId: target(), onDone: opened }));
    $('[data-action="ai"]').addEventListener('click', () => openAiDialog({ folderId: target(), onDone: opened }));
    $('[data-action="class-lists"]').addEventListener('click', () => openClassListManager());
    $('[data-role="sort"]').addEventListener('change', (ev) => {
        state.sort = ev.target.value;
        localStorage.setItem('cn.lib.sort', state.sort);
        load();
    });
    let t;
    $('[data-role="search"]').addEventListener('input', (ev) => {
        clearTimeout(t);
        t = setTimeout(() => { state.q = ev.target.value.trim(); load(); }, 250);
    });
    document.querySelector('a.nav-link[href="/"]')?.setAttribute('aria-current', 'page');
    load();
}

init();
