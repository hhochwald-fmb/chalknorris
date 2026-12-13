// Teilen im Kollegium und Vorlagen: Dialoge und Darstellung für die Bibliothek.

import { api } from '../core/api.js';
import { el, icon, toast, cancelButton, confirmDialog } from '../core/ui.js';
import { applyBackground } from '../screen/backgrounds.js';

export const PERMISSION_LABELS = { view: 'Ansehen & kopieren', edit: 'Bearbeiten' };

function permissionSelect(value) {
    const s = el('select', { 'aria-label': 'Recht' }, ...Object.entries(PERMISSION_LABELS).map(([v, l]) => el('option', { value: v }, l)));
    s.value = value;
    return s;
}

/** Dialog „Ordner teilen“: Mitglieder mit Recht verwalten. */
export function openShareDialog(folder, onChange = () => {}) {
    const list = el('ul', { class: 'member-list' });
    const email = el('input', { type: 'email', placeholder: 'dienstliche E-Mail der Kollegin / des Kollegen', autocomplete: 'off', required: '' });
    const perm = permissionSelect('view');
    const add = el('button', { type: 'submit', class: 'btn btn-primary' }, icon('user-plus'), 'Hinzufügen');
    const form = el('form', { class: 'member-add' }, email, perm, add);
    const dlg = el('dialog', { class: 'dialog dialog-wide' },
        el('div', { class: 'form' },
            el('h2', {}, icon('share-2'), ` Ordner „${folder.name}“ teilen`),
            el('p', { class: 'hint' }, 'Geteilt wird der Ordner mit allen Unterordnern und Abläufen – z. B. als Fachschaftsordner. „Ansehen & kopieren“: präsentieren und eine eigene Kopie anlegen. „Bearbeiten“: Abläufe ändern und neue anlegen. Löschen und Verschieben kann nur, wem ein Ablauf gehört.'),
            form, list,
            el('div', { class: 'dialog-actions' }, cancelButton('Fertig'))));
    document.body.append(dlg);
    dlg.addEventListener('keydown', (ev) => ev.stopPropagation());
    dlg.addEventListener('close', () => { dlg.remove(); onChange(); });

    function render(members) {
        if (!members.length) {
            list.replaceChildren(el('li', { class: 'hint' }, 'Noch mit niemandem geteilt.'));
            return;
        }
        list.replaceChildren(...members.map((m) => {
            const sel = permissionSelect(m.permission);
            sel.addEventListener('change', async () => {
                try { render((await api.patch(`/api/folders/${folder.id}/members/${m.id}`, { permission: sel.value })).members); } catch (err) { toast(err.message, 'error'); }
            });
            const rm = el('button', { type: 'button', class: 'btn btn-icon btn-sm btn-ghost-danger', 'aria-label': `${m.name} entfernen`, title: 'Entfernen' }, icon('x'));
            rm.addEventListener('click', async () => {
                try { render((await api.del(`/api/folders/${folder.id}/members/${m.id}`)).members); } catch (err) { toast(err.message, 'error'); }
            });
            return el('li', {}, el('span', { class: 'avatar' }, (m.name || '?').slice(0, 1).toUpperCase()),
                el('span', { class: 'member-name' }, el('strong', {}, m.name), el('small', {}, m.email)), sel, rm);
        }));
    }

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        add.disabled = true;
        try {
            const res = await api.post(`/api/folders/${folder.id}/members`, { email: email.value.trim(), permission: perm.value });
            render(res.members);
            toast(res.message);
            email.value = '';
        } catch (err) {
            toast(err.message, 'error');
        } finally {
            add.disabled = false;
        }
    });

    api.get(`/api/folders/${folder.id}/members`).then((r) => render(r.members)).catch((err) => toast(err.message, 'error'));
    dlg.showModal();
    email.focus();
}

/** Kopie eines Ablaufs an eine Kollegin schicken. */
export function openSendDialog(deck) {
    const email = el('input', { type: 'email', required: '', placeholder: 'dienstliche E-Mail', autocomplete: 'off' });
    const note = el('textarea', { rows: '3', maxlength: '500', placeholder: 'Kurze Nachricht (optional)' });
    const send = el('button', { type: 'submit', class: 'btn btn-primary' }, icon('send'), 'Kopie senden');
    const form = el('form', { class: 'form' },
        el('h2', {}, `„${deck.title}“ senden`),
        el('p', { class: 'hint' }, 'Die Kollegin oder der Kollege bekommt eine eigene Kopie (mit Bildern, ohne Namen aus Klassenlisten) und eine E-Mail. Deine Fassung bleibt unverändert.'),
        el('label', { class: 'field' }, el('span', {}, 'An'), email),
        el('label', { class: 'field' }, el('span', {}, 'Nachricht'), note),
        el('div', { class: 'dialog-actions' }, cancelButton(), send));
    const dlg = el('dialog', { class: 'dialog' }, form);
    document.body.append(dlg);
    dlg.addEventListener('keydown', (ev) => ev.stopPropagation());
    dlg.addEventListener('close', () => dlg.remove());
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        send.disabled = true;
        try {
            toast((await api.post(`/api/decks/${deck.id}/send`, { email: email.value.trim(), note: note.value.trim() })).message);
            dlg.close();
        } catch (err) {
            toast(err.message, 'error');
            send.disabled = false;
        }
    });
    dlg.showModal();
    email.focus();
}

/** Admin: Ablauf als Vorlage veröffentlichen (oder Vorlage bearbeiten). */
export function openTemplateDialog({ deck = null, template = null, onDone = () => {} }) {
    const title = el('input', { type: 'text', required: '', maxlength: '200' });
    title.value = template?.title ?? deck?.title ?? '';
    const desc = el('textarea', { rows: '3', maxlength: '1000', placeholder: 'Wofür eignet sich die Vorlage? (optional)' });
    desc.value = template?.description ?? deck?.description ?? '';
    const ok = el('button', { type: 'submit', class: 'btn btn-primary' }, icon(template ? 'save' : 'sparkles'), template ? 'Speichern' : 'Veröffentlichen');
    const form = el('form', { class: 'form' },
        el('h2', {}, template ? 'Vorlage bearbeiten' : 'Als Vorlage veröffentlichen'),
        template ? null : el('p', { class: 'hint' }, 'Es wird eine Kopie des jetzigen Stands veröffentlicht (mit Bildern, ohne Namen aus Klassenlisten). Spätere Änderungen an deinem Ablauf ändern die Vorlage nicht.'),
        el('label', { class: 'field' }, el('span', {}, 'Titel'), title),
        el('label', { class: 'field' }, el('span', {}, 'Beschreibung'), desc),
        el('div', { class: 'dialog-actions' }, cancelButton(), ok));
    const dlg = el('dialog', { class: 'dialog' }, form);
    document.body.append(dlg);
    dlg.addEventListener('keydown', (ev) => ev.stopPropagation());
    dlg.addEventListener('close', () => dlg.remove());
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        ok.disabled = true;
        try {
            const body = { title: title.value.trim(), description: desc.value.trim() };
            const res = template
                ? await api.patch(`/api/templates/${template.id}`, body)
                : await api.post('/api/templates', { ...body, deck_id: deck.id });
            toast(res.message);
            dlg.close();
            onDone();
        } catch (err) {
            toast(err.message, 'error');
            ok.disabled = false;
        }
    });
    dlg.showModal();
    title.select();
}

/** Vorlagen als Kacheln; „Verwenden“ legt einen eigenen Ablauf an. */
export async function renderTemplates(container, { folderId = null, menu, reload }) {
    let data;
    try {
        data = await api.get('/api/templates');
    } catch (err) {
        toast(err.message, 'error');
        return;
    }
    if (!data.templates.length) {
        container.replaceChildren(el('div', { class: 'empty-state' },
            el('div', { class: 'empty-icon' }, icon('sparkles')),
            el('h2', {}, 'Noch keine Vorlagen'),
            el('p', {}, data.canManage ? 'Veröffentliche einen deiner Abläufe über sein Menü „Als Vorlage veröffentlichen“.' : 'Die Administration kann Abläufe als Vorlage für alle veröffentlichen.')));
        return;
    }
    const use = async (t, btn) => {
        btn.disabled = true;
        try {
            const res = await api.post(`/api/templates/${t.id}/use`, { folder_id: folderId });
            toast(res.message);
            location.href = res.redirect;
        } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
        }
    };
    container.replaceChildren(el('div', { class: 'deck-grid' }, ...data.templates.map((t) => {
        const thumb = el('div', { class: 'deck-thumb' });
        applyBackground(thumb, t.background);
        if (t.thumb) thumb.append(el('img', { src: t.thumb, alt: '', loading: 'lazy', draggable: 'false' }));
        if (t.screen_count > 1) thumb.append(el('span', { class: 'deck-count' }, icon('layers'), String(t.screen_count)));
        const btn = el('button', { type: 'button', class: 'btn btn-primary btn-sm' }, icon('plus'), 'Verwenden');
        btn.addEventListener('click', () => use(t, btn));
        const preview = el('a', { class: 'btn btn-sm', href: `/present/${t.deck_id}`, target: '_blank', rel: 'noopener' }, icon('presentation'), 'Ansehen');
        const actions = [preview, btn];
        if (data.canManage) {
            const more = el('button', { type: 'button', class: 'btn btn-icon btn-sm', 'aria-label': `Aktionen für Vorlage ${t.title}`, title: 'Verwalten' }, icon('ellipsis-vertical'));
            more.addEventListener('click', () => menu(more, [
                ['Bearbeiten (Titel, Beschreibung)', 'pencil', () => openTemplateDialog({ template: t, onDone: reload })],
                ['Inhalt bearbeiten', 'layout-grid', () => { location.href = `/edit/${t.deck_id}`; }],
                ['Vorlage entfernen', 'trash-2', async () => {
                    if (!(await confirmDialog(`Vorlage „${t.title}“ entfernen? Bereits angelegte Abläufe der Lehrkräfte bleiben erhalten.`, { okLabel: 'Entfernen', danger: true }))) return;
                    try { toast((await api.del(`/api/templates/${t.id}`)).message); reload(); } catch (err) { toast(err.message, 'error'); }
                }, true],
            ]));
            actions.push(more);
        }
        return el('div', { class: 'deck-card template-card' }, thumb,
            el('div', { class: 'deck-info' },
                el('div', { class: 'deck-title' }, t.title),
                t.description ? el('p', { class: 'template-desc' }, t.description) : null,
                el('div', { class: 'deck-meta' }, el('span', {}, t.published_by ? `von ${t.published_by}` : 'Vorlage'))),
            el('div', { class: 'template-actions' }, ...actions));
    })));
}

