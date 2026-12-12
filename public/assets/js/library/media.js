// „Meine Medien“ in der Bibliothek: alle eigenen Dateien ansehen, hochladen (auch mehrere per Drag & Drop),
// filtern, umbenennen, löschen und sehen, in welchen Screens sie verwendet werden.

import { api } from '../core/api.js';
import { el, icon, toast, confirmDialog, promptDialog, formatDate } from '../core/ui.js';
import { formatBytes, uploadFile } from '../widgets/common.js';

const TYPES = [
    { value: '', label: 'Alle', icon: 'layout-grid' },
    { value: 'image', label: 'Bilder', icon: 'image' },
    { value: 'pdf', label: 'PDFs', icon: 'file-text' },
    { value: 'video', label: 'Videos', icon: 'video' },
    { value: 'audio', label: 'Audio', icon: 'volume-2' },
    { value: 'html', label: 'HTML', icon: 'file-code' },
    { value: 'unused', label: 'Nicht verwendet', icon: 'circle-dashed' },
];
const TYPE_ICON = { pdf: 'file-text', video: 'video', audio: 'volume-2', html: 'file-code' };
const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,application/pdf,video/mp4,video/webm,audio/*,.html,.htm';

const ms = {
    filter: '',
    q: '',
    sort: localStorage.getItem('cn.media.sort') ?? 'new',
    data: null,
};

/** Ansicht in den Inhaltsbereich zeichnen; menu = popupMenu der Bibliothek. */
export async function renderMedia(box, { menu }) {
    const input = el('input', { type: 'file', accept: ACCEPT, multiple: true, hidden: true });
    const upBtn = el('button', { type: 'button', class: 'btn btn-primary' }, icon('upload'), 'Dateien hochladen');
    const search = el('input', { type: 'search', placeholder: 'Dateinamen durchsuchen', 'aria-label': 'Dateinamen durchsuchen', value: ms.q });
    const sort = el('select', { 'aria-label': 'Sortierung' },
        ...[['new', 'Neueste zuerst'], ['old', 'Älteste zuerst'], ['name', 'Name'], ['size', 'Größe']].map(([v, l]) => el('option', { value: v }, l)));
    sort.value = ms.sort;
    const meter = el('div', { class: 'media-meter' });
    const chips = el('div', { class: 'tag-filter media-chips' });
    const grid = el('div', { class: 'media-lib-grid' });
    const drop = el('div', { class: 'media-lib' },
        el('div', { class: 'media-lib-head' },
            el('div', { class: 'media-lib-tools' }, upBtn, input,
                el('label', { class: 'search' }, icon('search'), search),
                el('label', { class: 'select-inline' }, el('span', { class: 'sr-only' }, 'Sortierung'), sort)),
            meter),
        chips, grid,
        el('p', { class: 'hint media-lib-hint' }, icon('info'), 'Dateien hierher ziehen zum Hochladen. Erlaubt: Bilder (JPG, PNG, GIF, WebP), PDF, MP4/WebM, MP3/OGG/WAV, HTML.'));
    box.replaceChildren(drop);

    async function reload() {
        try {
            ms.data = await api.get('/api/media?usage=1');
        } catch (err) {
            toast(err.message, 'error');
            return;
        }
        draw();
    }

    function draw() {
        const { media, used_bytes: used, quota_bytes: quota } = ms.data;
        const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
        const bar = el('span', { class: 'media-meter-bar' }, el('span', {}));
        bar.firstChild.style.width = `${pct}%`;
        bar.classList.toggle('is-full', pct >= 90);
        meter.replaceChildren(el('span', {}, `${formatBytes(used)} von ${formatBytes(quota)} belegt`), bar);

        const count = (f) => media.filter((m) => (f === '' ? true : f === 'unused' ? m.used_in.length === 0 : m.type === f)).length;
        chips.replaceChildren(...TYPES.filter((t) => t.value === '' || count(t.value) > 0 || ms.filter === t.value).map((t) => {
            const b = el('button', { type: 'button', class: 'tag-chip', 'aria-pressed': String(ms.filter === t.value) }, icon(t.icon), `${t.label} (${count(t.value)})`);
            b.addEventListener('click', () => { ms.filter = t.value; draw(); });
            return b;
        }));

        const q = ms.q.trim().toLowerCase();
        let list = media.filter((m) => (ms.filter === '' || (ms.filter === 'unused' ? m.used_in.length === 0 : m.type === ms.filter))
            && (!q || m.original_name.toLowerCase().includes(q)));
        const by = {
            new: (a, b) => b.id - a.id,
            old: (a, b) => a.id - b.id,
            name: (a, b) => a.original_name.localeCompare(b.original_name, 'de', { numeric: true }),
            size: (a, b) => b.size_bytes - a.size_bytes,
        }[ms.sort];
        list = [...list].sort(by);

        if (list.length === 0) {
            grid.replaceChildren(el('div', { class: 'empty-state' }, icon('images'),
                el('h2', {}, media.length === 0 ? 'Noch keine Dateien' : 'Nichts gefunden'),
                el('p', {}, media.length === 0 ? 'Lade Bilder, PDFs, Videos oder Audiodateien hoch – du kannst sie dann in allen Screens verwenden.' : 'Ändere Suche oder Filter.')));
            return;
        }
        grid.replaceChildren(...list.map(card));
    }

    function card(m) {
        const preview = m.type === 'image'
            ? el('img', { src: m.url, alt: '', loading: 'lazy' })
            : el('div', { class: 'media-icon' }, icon(TYPE_ICON[m.type] ?? 'file-text'));
        const uses = m.used_in.length;
        const badge = el('span', { class: `pill media-use ${uses ? 'is-used' : ''}` }, uses ? `in ${uses} Screen${uses === 1 ? '' : 's'}` : 'nicht verwendet');
        const more = el('button', { type: 'button', class: 'btn btn-icon btn-ghost btn-sm', 'aria-label': `Aktionen für ${m.original_name}`, title: 'Aktionen' }, icon('ellipsis'));
        more.addEventListener('click', (ev) => {
            ev.stopPropagation();
            menu(more, [
                ['Öffnen', 'external-link', () => window.open(m.url, '_blank', 'noopener')],
                ['Umbenennen …', 'pencil', () => rename(m)],
                ['Wo verwendet?', 'map-pin', () => showUsage(m)],
                ['Löschen …', 'trash-2', () => remove(m), true],
            ]);
        });
        const open = el('a', { class: 'media-card-prev', href: m.url, target: '_blank', rel: 'noopener', title: 'In neuem Tab öffnen' }, preview);
        return el('article', { class: 'media-card' }, open,
            el('div', { class: 'media-card-body' },
                el('div', { class: 'media-card-name', title: m.original_name }, m.original_name),
                el('div', { class: 'media-card-meta' }, `${formatBytes(m.size_bytes)} · ${formatDate(m.created_at, false)}`),
                el('div', { class: 'media-card-foot' }, badge, more)));
    }

    async function rename(m) {
        const name = await promptDialog('Datei umbenennen', { value: m.original_name, label: 'Name', okLabel: 'Umbenennen' });
        if (name === null || name.trim() === '' || name === m.original_name) return;
        try {
            const res = await api.patch(`/api/media/${m.id}`, { name });
            m.original_name = res.original_name;
            draw();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function usageList(m) {
        const visible = m.used_in.filter((u) => !u.hidden);
        const hidden = m.used_in.length - visible.length;
        const ul = el('ul', { class: 'media-usage' }, ...visible.map((u) => el('li', {},
            el('a', { href: `/edit/${u.deck_id}?screen=${u.screen_id}` }, el('strong', {}, u.deck), ` – ${u.screen || 'Screen ohne Titel'}`))));
        if (hidden) ul.append(el('li', {}, `${hidden} weitere Screen(s), die du nicht öffnen kannst`));
        return ul;
    }

    function showUsage(m) {
        const dlg = el('dialog', { class: 'dialog' },
            el('div', { class: 'form' },
                el('h2', {}, icon('map-pin'), ` „${m.original_name}“`),
                m.used_in.length ? usageList(m) : el('p', { class: 'hint' }, 'Diese Datei wird in keinem Screen verwendet. Du kannst sie löschen, wenn du sie nicht mehr brauchst.'),
                el('div', { class: 'dialog-actions' }, el('button', { type: 'button', class: 'btn', 'data-close': '' }, 'Schließen'))));
        dlg.querySelector('[data-close]').addEventListener('click', () => dlg.close());
        dlg.addEventListener('close', () => dlg.remove());
        document.body.append(dlg);
        dlg.showModal();
    }

    async function remove(m) {
        const n = m.used_in.length;
        const msg = n
            ? `„${m.original_name}“ wird in ${n} Screen${n === 1 ? '' : 's'} verwendet. Dort fehlt die Datei danach. Wirklich endgültig löschen?`
            : `„${m.original_name}“ endgültig löschen?`;
        if (!(await confirmDialog(msg, { okLabel: 'Löschen', danger: true }))) return;
        try {
            await api.del(`/api/media/${m.id}`);
            ms.data.media = ms.data.media.filter((x) => x.id !== m.id);
            ms.data.used_bytes = Math.max(0, ms.data.used_bytes - m.size_bytes);
            toast('Datei gelöscht.');
            draw();
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    async function uploadMany(files) {
        if (!files.length) return;
        upBtn.disabled = true;
        let ok = 0;
        for (const [i, f] of [...files].entries()) {
            upBtn.lastChild.textContent = files.length > 1 ? `Lade hoch … ${i + 1}/${files.length}` : 'Lade hoch …';
            try {
                await uploadFile(f);
                ok++;
            } catch (err) {
                toast(`${f.name}: ${err.message}`, 'error');
            }
        }
        upBtn.disabled = false;
        upBtn.lastChild.textContent = 'Dateien hochladen';
        if (ok) toast(ok === 1 ? 'Datei hochgeladen.' : `${ok} Dateien hochgeladen.`);
        input.value = '';
        reload();
    }

    upBtn.addEventListener('click', () => input.click());
    input.addEventListener('change', () => uploadMany(input.files));
    search.addEventListener('input', () => { ms.q = search.value; draw(); });
    sort.addEventListener('change', () => { ms.sort = sort.value; localStorage.setItem('cn.media.sort', ms.sort); draw(); });
    drop.addEventListener('dragover', (ev) => { if (ev.dataTransfer?.types?.includes('Files')) { ev.preventDefault(); drop.classList.add('is-over'); } });
    drop.addEventListener('dragleave', (ev) => { if (!drop.contains(ev.relatedTarget)) drop.classList.remove('is-over'); });
    drop.addEventListener('drop', (ev) => {
        if (!ev.dataTransfer?.files?.length) return;
        ev.preventDefault();
        drop.classList.remove('is-over');
        uploadMany(ev.dataTransfer.files);
    });

    await reload();
}
