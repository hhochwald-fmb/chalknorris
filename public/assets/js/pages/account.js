// Seite „Mein Konto“: Profil (Name, Avatar), Passwort ändern, Konto löschen
import { bindApiForms } from '../core/forms.js';
import { api } from '../core/api.js';
import { el, icon, toast, showFormErrors, clearFormErrors, setBusy } from '../core/ui.js';

bindApiForms();

const card = document.querySelector('[data-role="profile"]');
if (card) initProfile(card);

function initProfile(root) {
    const preview = root.querySelector('[data-role="avatar-preview"]');
    const picker = root.querySelector('[data-role="avatar-picker"]');
    const fileInput = root.querySelector('[data-role="avatar-file"]');
    const iconsBtn = root.querySelector('[data-action="avatar-icons"]');
    const icons = root.dataset.icons.split(' ');
    const colors = root.dataset.colors.split(' ');
    let color = 'blue';
    let name = root.querySelector('[name="name"]').value;

    /** Avatar-Element wie avatar_html() in PHP. */
    function avatarEl(a, size) {
        if (a.type === 'img') return el('img', { class: `avatar avatar-${size}`, src: a.url, alt: '', width: '64', height: '64' });
        if (a.type === 'icon') return el('span', { class: `avatar avatar-${size} avatar-c-${a.color}`, 'aria-hidden': 'true' }, icon(a.icon));
        return el('span', { class: `avatar avatar-${size} avatar-initials`, 'aria-hidden': 'true' }, a.text);
    }
    function show(a) {
        preview.replaceChildren(avatarEl(a, 'lg'));
        document.querySelector('[data-role="my-avatar"]')?.replaceChildren(avatarEl(a, 'sm'));
    }
    async function save(body, okText) {
        try {
            const res = body instanceof FormData ? await api.upload('/api/account/avatar', body) : await api.post('/api/account/avatar', body);
            show(res.avatar);
            toast(okText);
        } catch (err) {
            toast(err.message, 'error');
        }
    }

    function drawPicker() {
        const colorRow = el('div', { class: 'avatar-colors', role: 'radiogroup', 'aria-label': 'Farbe' }, ...colors.map((c) => {
            const b = el('button', { type: 'button', class: `avatar-color avatar-c-${c}`, role: 'radio', 'aria-checked': String(c === color), 'aria-label': c, title: c });
            b.addEventListener('click', () => { color = c; drawPicker(); });
            return b;
        }));
        const grid = el('div', { class: 'avatar-icons' }, ...icons.map((ic) => {
            const b = el('button', { type: 'button', class: `avatar avatar-md avatar-c-${color}`, title: ic, 'aria-label': `Icon ${ic}` }, icon(ic));
            b.addEventListener('click', () => {
                save({ icon: ic, color }, 'Icon gespeichert.');
                picker.hidden = true;
                iconsBtn.setAttribute('aria-expanded', 'false');
            });
            return b;
        }));
        picker.replaceChildren(el('div', { class: 'look-label' }, 'Farbe'), colorRow, el('div', { class: 'look-label' }, 'Icon'), grid);
    }

    root.querySelector('[data-action="avatar-upload"]').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
        const f = fileInput.files[0];
        fileInput.value = '';
        if (!f) return;
        if (f.size > 2 * 1024 * 1024) { toast('Das Bild ist zu groß (höchstens 2 MB).', 'error'); return; }
        const fd = new FormData();
        fd.append('file', f);
        await save(fd, 'Profilbild gespeichert.');
    });
    iconsBtn.addEventListener('click', () => {
        picker.hidden = !picker.hidden;
        iconsBtn.setAttribute('aria-expanded', String(!picker.hidden));
        if (!picker.hidden) drawPicker();
    });
    root.querySelector('[data-action="avatar-clear"]').addEventListener('click', () => save({ clear: true }, 'Avatar entfernt – es werden deine Initialen angezeigt.'));

    const form = root.querySelector('[data-role="profile-form"]');
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        clearFormErrors(form);
        const btn = form.querySelector('[type="submit"]');
        setBusy(btn, true);
        try {
            const res = await api.put('/api/account/profile', { name: form.elements.name.value });
            name = res.name;
            form.elements.name.value = name;
            const nameEl = document.querySelector('[data-role="my-name"]');
            if (nameEl) nameEl.textContent = name;
            if (res.avatar?.type === 'initials') show(res.avatar);
            toast(res.message);
        } catch (err) {
            showFormErrors(form, err);
        } finally {
            setBusy(btn, false);
        }
    });
}
