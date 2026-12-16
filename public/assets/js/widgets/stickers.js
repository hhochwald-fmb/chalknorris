// Sticker: Grafiken aus dem lokalen Katalog, große Emojis aus der Systemschrift oder Icons aus dem Sprite (nichts Externes).

import { el, icon } from '../core/ui.js';
import { iconPicker } from '../core/icon-picker.js';
import { WIDE, getSticker, stickerUrl } from '../core/sticker-catalog.js';
import { pickSticker } from '../core/sticker-picker.js';
import { loadImage } from './common.js';

export const STICKER_GROUPS = [
    { label: 'Lob & Feedback', emojis: '⭐ 🌟 ✨ 👍 👏 🙌 💪 🎉 🥳 🏆 🥇 🥈 🥉 🏅 🎯 ✅ ❌ ❗ ❓ ⚠️ 💯 🔥 💡 🚀 👌 🤝 ❤️ 💚 💙 💛'.split(' ') },
    { label: 'Gesichter', emojis: '😀 😃 😊 🙂 😉 😎 🤓 🤔 🧐 😮 😲 🤯 😴 🥱 😅 😂 🥰 😇 🤫 🤐 😬 😕 🙁 😢 😡 🤗 🙋 🙋‍♀️ 🙋‍♂️ 🙅 🙆 🤷 👀 🧠'.split(' ') },
    { label: 'Schule', emojis: '📚 📖 📕 📗 📘 📙 📓 📝 ✏️ 🖊️ 🖍️ 📏 📐 ✂️ 📎 📌 📍 🗂️ 📁 📋 🗒️ 🎒 🏫 🎓 🧑‍🏫 👩‍🏫 👨‍🏫 🧑‍🎓 💻 🖥️ ⌨️ 🖨️ 📱 🎧 🔍 🔎 🗓️ 📅'.split(' ') },
    { label: 'Naturwissenschaft', emojis: '🔬 🔭 🧪 ⚗️ 🧫 🧬 🧲 ⚡ 🔋 🔌 💡 🌡️ ⚖️ 🧮 🔢 ➕ ➖ ✖️ ➗ 🟰 ♾️ 📈 📉 📊 🪐 🌍 🌎 🌏 🌙 ☀️ ⭐ ☄️ 🌋 💧 🔥 ❄️ 🌪️ 🌈 ⚛️ ☢️ 🛰️ 🚀 ⚙️ 🔧 🔨 🧯'.split(' ') },
    { label: 'Natur & Tiere', emojis: '🌱 🌿 🍀 🌳 🌲 🌵 🌸 🌻 🌷 🍁 🍂 🍄 🐝 🐞 🦋 🐛 🐜 🐢 🐇 🦊 🐻 🐼 🐨 🦁 🐯 🐸 🐧 🦉 🐦 🐟 🐬 🐳 🦖 🦕 🐙'.split(' ') },
    { label: 'Zeit & Ablauf', emojis: '⏰ ⏱️ ⏲️ ⌛ ⏳ 🕐 📆 🔔 🔕 📣 📢 🔇 🔈 🔊 🚦 🛑 ⏸️ ▶️ ⏹️ ⏭️ 🔁 🔄 ➡️ ⬅️ ⬆️ ⬇️ ↗️ ↘️ 🔜 🏁 🚩'.split(' ') },
    { label: 'Essen & Pause', emojis: '🍎 🍏 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🥕 🥦 🥨 🥐 🍞 🧀 🥪 🍕 🍪 🍫 🧁 🍰 🥤 ☕ 🍵 💤 🛋️'.split(' ') },
    { label: 'Sport & Freizeit', emojis: '⚽ 🏀 🏐 🎾 🏓 🏸 🤸 🏃 🚴 🏊 🧘 🎨 🎭 🎵 🎶 🎸 🎹 🥁 🎲 🧩 🎮 🎬 📷 🎤 🗺️ 🧭 ⛺ 🚌 🚲 ✈️'.split(' ') },
    { label: 'Jahreszeiten & Feste', emojis: '☀️ 🌤️ ⛅ 🌧️ ⛈️ 🌨️ ⛄ ☃️ 🎃 👻 🍂 🎄 🎅 🦌 🎁 🕯️ ⭐ 🐣 🐰 🥚 🌷 🎆 🎇 🎂 🎈 🎊 💝 ❤️ 🍬 🏖️'.split(' ') },
];
export const STICKERS = [...new Set(STICKER_GROUPS.flatMap((g) => g.emojis))];

export default {
    type: 'stickers',
    label: 'Sticker',
    icon: 'sticker',
    size: { w: 14, h: 24 },
    // kind bleibt hier „emoji“: ältere Screens und KI-Abläufe speichern teils nur { emoji }.
    defaults: () => ({ kind: 'emoji', sticker: 'stern', emoji: '⭐', icon: 'atom', bounce: true, frame: false }),

    /** Einfügen im Editor: erst auswählen. Liefert { config, size } oder null (abgebrochen). */
    async choose() {
        const pick = await pickSticker({ allowClassic: true });
        if (!pick) return null;
        if (pick.classic) return { config: { kind: 'emoji' }, openSettings: true };
        const ratio = WIDE[pick.name];
        // Girlanden breit anlegen; Höhe in Prozent der 16:9-Bühne
        return { config: { kind: 'sticker', sticker: pick.name }, size: ratio ? { w: 60, h: Math.round((60 / ratio) * (16 / 9)) } : null };
    },

    render(body, config) {
        let cfg = config;
        const s = el('button', { type: 'button', class: 'sticker', 'aria-label': 'Sticker' });
        body.append(s);
        body.classList.add('is-sticker');

        function draw() {
            const url = cfg.kind === 'sticker' ? stickerUrl(cfg.sticker) : null;
            const title = url ? getSticker(cfg.sticker).title : '';
            s.setAttribute('aria-label', title ? `Sticker: ${title}` : 'Sticker');
            if (url) s.replaceChildren(el('img', { class: 'sticker-img', src: url, alt: '', draggable: 'false' }));
            else if (cfg.kind === 'icon') s.replaceChildren(icon(cfg.icon || 'star', 'sticker-icon'));
            else s.textContent = cfg.emoji || '⭐';
            s.classList.toggle('is-icon', cfg.kind === 'icon');
            s.classList.toggle('is-wide', !!url && cfg.sticker in WIDE);
            body.classList.toggle('is-framed', !!cfg.frame);
        }
        s.addEventListener('click', () => {
            if (!cfg.bounce) return;
            s.classList.remove('is-pop');
            void s.offsetWidth;
            s.classList.add('is-pop');
        });
        draw();
        return { update(c) { cfg = c; draw(); }, destroy() {} };
    },

    settings: () => [
        { key: 'kind', label: 'Art', type: 'segmented', options: [{ value: 'sticker', label: 'Sticker' }, { value: 'emoji', label: 'Emoji' }, { value: 'icon', label: 'Icon' }] },
        {
            key: 'sticker', type: 'custom', showIf: (c) => c.kind === 'sticker', render(node, current, set) {
                let name = current.sticker;
                const img = el('img', { alt: '' });
                const label = el('span', {});
                const show = () => {
                    img.src = stickerUrl(name) ?? stickerUrl('stern');
                    label.textContent = getSticker(name)?.title ?? 'Stern';
                };
                const b = el('button', { type: 'button', class: 'btn' }, icon('sticker'), 'Anderen Sticker wählen …');
                b.addEventListener('click', async () => {
                    const pick = await pickSticker({ selected: name });
                    if (!pick) return;
                    name = pick.name;
                    show();
                    set({ sticker: name });
                });
                show();
                node.append(el('div', { class: 'sticker-current' }, img, label), b);
            },
        },
        {
            key: 'emoji', type: 'custom', showIf: (c) => c.kind !== 'icon' && c.kind !== 'sticker', render(node, current, set) {
                const pick = (e, b) => {
                    node.querySelectorAll('.sticker-pick button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
                    set({ emoji: e });
                };
                node.append(el('span', { class: 'field-label' }, 'Emoji'), ...STICKER_GROUPS.map((g) => el('div', { class: 'sticker-group' },
                    el('div', { class: 'icon-pick-title' }, g.label),
                    el('div', { class: 'sticker-pick' }, ...g.emojis.map((e) => {
                        const b = el('button', { type: 'button', 'aria-pressed': String(current.emoji === e) }, e);
                        b.addEventListener('click', () => pick(e, b));
                        return b;
                    })))));
            },
        },
        {
            key: 'icon', type: 'custom', showIf: (c) => c.kind === 'icon', render(node, current, set) {
                node.append(el('span', { class: 'field-label' }, 'Icon'), iconPicker({ selected: current.icon, onPick: (name) => set({ icon: name }) }));
            },
        },
        { type: 'hint', text: 'Die Farbe des Icons stellst du oben unter „Aussehen“ ein.', showIf: (c) => c.kind === 'icon' },
        { key: 'frame', label: 'Mit Hintergrund (sonst frei schwebend)', type: 'checkbox' },
        { key: 'bounce', label: 'Hüpft beim Antippen', type: 'checkbox' },
    ],

    async thumb(c, r, config, colors) {
        const url = config.kind === 'sticker' ? stickerUrl(config.sticker) : null;
        if (url) {
            const img = await loadImage(url);
            const s = Math.min(r.w / img.width, r.h / img.height) * 0.92;
            c.drawImage(img, r.x + (r.w - img.width * s) / 2, r.y + (r.h - img.height * s) / 2, img.width * s, img.height * s);
            return;
        }
        const fs = Math.min(r.w, r.h) * 0.8;
        c.font = `${fs}px sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        if (config.kind === 'icon') {
            // Icon im Vorschaubild als schlichter Kreis in Akzentfarbe angedeutet
            c.fillStyle = colors?.accent ?? '#1f4a3f';
            c.beginPath();
            c.arc(r.x + r.w / 2, r.y + r.h / 2, Math.min(r.w, r.h) * 0.3, 0, Math.PI * 2);
            c.fill();
            return;
        }
        c.fillText(config.emoji || '⭐', r.x + r.w / 2, r.y + r.h / 2);
        c.textAlign = 'left';
    },
};
