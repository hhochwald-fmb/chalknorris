// Sticker: große Emojis aus der Systemschrift (keine Bilddateien, nichts Externes).

import { el } from '../core/ui.js';

export const STICKERS = [
    '⭐', '🌟', '👍', '👏', '🎉', '🏆', '🥇', '💡', '❓', '❗', '✅', '❌', '⚠️', '🔥', '💪', '🙌',
    '😀', '😊', '🤔', '😮', '😴', '🤫', '🙋', '👀', '🧠', '❤️', '🍀', '🌈', '☀️', '⛄', '🍂', '🌸',
    '🔬', '🧪', '🧲', '🔭', '⚡', '🔋', '💧', '🌍', '🚀', '📏', '📐', '🧮', '📚', '✏️', '🎨', '🎵',
    '⏰', '⌛', '🔔', '📣', '🍎', '🥨', '🐢', '🐇', '🦉', '🐝',
];

export default {
    type: 'stickers',
    label: 'Sticker',
    icon: 'sticker',
    size: { w: 14, h: 24 },
    defaults: () => ({ emoji: '⭐', bounce: true, frame: false }),

    render(body, config) {
        let cfg = config;
        const s = el('button', { type: 'button', class: 'sticker', 'aria-label': 'Sticker' });
        body.append(s);
        body.classList.add('is-sticker');

        function draw() {
            s.textContent = cfg.emoji || '⭐';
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
        {
            key: 'emoji', type: 'custom', render(node, current, set) {
                const grid = el('div', { class: 'sticker-pick' }, ...STICKERS.map((e) => {
                    const b = el('button', { type: 'button', 'aria-pressed': String(current.emoji === e) }, e);
                    b.addEventListener('click', () => {
                        grid.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
                        set({ emoji: e });
                    });
                    return b;
                }));
                node.append(el('span', { class: 'field-label' }, 'Sticker'), grid);
            },
        },
        { key: 'frame', label: 'Mit Hintergrund (sonst frei schwebend)', type: 'checkbox' },
        { key: 'bounce', label: 'Hüpft beim Antippen', type: 'checkbox' },
    ],

    thumb(c, r, config) {
        const fs = Math.min(r.w, r.h) * 0.8;
        c.font = `${fs}px sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(config.emoji || '⭐', r.x + r.w / 2, r.y + r.h / 2);
        c.textAlign = 'left';
    },
};
