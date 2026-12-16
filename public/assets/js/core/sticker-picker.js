// Auswahlfenster für Sticker: Themenbögen, deutsche Suche, „Zuletzt verwendet“ (nur in diesem Browser gespeichert).

import { el, icon } from './ui.js';
import { STICKER_SHEETS, WIDE, getSticker, searchStickers, stickerUrl } from './sticker-catalog.js';

const RECENT_KEY = 'cn-stickers-recent';
const RECENT_MAX = 16;

function recentNames() {
    try {
        const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
        return Array.isArray(list) ? list.filter((n) => getSticker(n)) : [];
    } catch {
        return [];
    }
}

function remember(name) {
    try {
        localStorage.setItem(RECENT_KEY, JSON.stringify([name, ...recentNames().filter((n) => n !== name)].slice(0, RECENT_MAX)));
    } catch { /* Speicher gesperrt – dann eben ohne */ }
}

/**
 * @param {object} opts  { selected, allowClassic } – allowClassic zeigt den Weg zu Emojis und Icons
 * @returns {Promise<{name: string}|{classic: true}|null>}
 */
export function pickSticker({ selected = '', allowClassic = false } = {}) {
    let sheet = null; // null = alle Bögen
    const input = el('input', { type: 'search', class: 'icon-search', placeholder: 'Sticker suchen, z. B. Magnet, Ostern, Obst …', 'aria-label': 'Sticker suchen' });
    // Fokus liegt beim Öffnen auf der Überschrift, sonst klappt am iPad sofort die Tastatur auf
    const chips = el('div', { class: 'sticker-chips', role: 'group', 'aria-label': 'Themen' });
    const sheets = el('div', { class: 'sticker-sheets' });
    const cancel = el('button', { type: 'button', class: 'btn' }, 'Abbrechen');
    const classic = allowClassic ? el('button', { type: 'button', class: 'btn' }, icon('smile'), 'Emoji oder Icon …') : null;
    const dlg = el('dialog', { class: 'dialog sticker-dialog', 'aria-label': 'Sticker auswählen' },
        el('div', { class: 'form' }, el('h2', { tabindex: '-1', autofocus: true }, 'Sticker'), input, chips, sheets,
            el('div', { class: 'dialog-actions dialog-actions-split' }, classic, el('span', { class: 'spacer' }), cancel),
            el('small', { class: 'hint' }, 'Grafiken: Fluent Emoji (Microsoft, MIT) und OpenMoji (openmoji.org, CC BY-SA 4.0)')));
    document.body.append(dlg);

    return new Promise((resolve) => {
        let result = null;
        const done = (r) => { result = r; dlg.close(); };

        const tile = (s) => {
            const b = el('button', { type: 'button', class: `sticker-tile${WIDE[s.name] ? ' is-wide' : ''}`, title: s.title, 'aria-label': s.title, 'aria-pressed': String(s.name === selected) },
                el('img', { loading: 'lazy', src: stickerUrl(s.name), alt: '' }));
            b.addEventListener('click', () => { remember(s.name); done({ name: s.name }); });
            return b;
        };
        const section = (label, list) => el('section', { class: 'sticker-sheet' }, el('h3', {}, label), el('div', { class: 'sticker-grid' }, ...list.map(tile)));

        function render() {
            const q = input.value.trim();
            chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(!q && b.dataset.sheet === (sheet ?? ''))));
            sheets.scrollTop = 0;
            if (q) {
                const hits = searchStickers(q);
                sheets.replaceChildren(hits.length ? section('Treffer', hits) : el('p', { class: 'hint' }, 'Kein Sticker gefunden.'));
                return;
            }
            if (sheet) {
                sheets.replaceChildren(section(sheet, STICKER_SHEETS.find((s) => s.label === sheet).stickers));
                return;
            }
            const recent = recentNames().map(getSticker);
            sheets.replaceChildren(...(recent.length ? [section('Zuletzt verwendet', recent)] : []), ...STICKER_SHEETS.map((s) => section(s.label, s.stickers)));
        }

        for (const label of [null, ...STICKER_SHEETS.map((s) => s.label)]) {
            const b = el('button', { type: 'button', dataset: { sheet: label ?? '' } }, label ?? 'Alle');
            b.addEventListener('click', () => { sheet = label; input.value = ''; render(); });
            chips.append(b);
        }
        let t = null;
        input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(render, 120); });
        // Tastatureingaben nicht an die Editor-Kürzel weiterreichen (Esc schließt das Fenster trotzdem)
        dlg.addEventListener('keydown', (ev) => ev.stopPropagation());
        cancel.addEventListener('click', () => dlg.close());
        classic?.addEventListener('click', () => done({ classic: true }));
        dlg.addEventListener('close', () => { dlg.remove(); resolve(result); });
        render();
        dlg.showModal();
    });
}
