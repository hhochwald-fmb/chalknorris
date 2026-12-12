// Bild: nur Uploads auf dem eigenen Server (Mediathek).

import { el, icon } from '../core/ui.js';
import { loadImage, pickMedia } from './common.js';

export default {
    type: 'image',
    label: 'Bild',
    icon: 'image',
    size: { w: 36, h: 40 },
    defaults: () => ({ mediaId: null, fit: 'contain', caption: '', frame: true }),

    render(body, config, ctx) {
        let cfg = config;
        const wrap = el('figure', { class: 'image-widget' });
        body.append(wrap);

        async function choose() {
            const m = await pickMedia({ type: 'image' });
            if (m) {
                cfg = { ...cfg, mediaId: m.id };
                ctx.updateConfig({ mediaId: m.id });
                draw();
            }
        }

        function draw() {
            wrap.className = `image-widget fit-${cfg.fit} ${cfg.frame ? 'has-frame' : 'no-frame'}`;
            wrap.replaceChildren();
            if (!cfg.mediaId) {
                const b = el('button', { type: 'button', class: 'w-empty', disabled: !ctx.editing }, icon('image-plus'), el('span', {}, ctx.editing ? 'Bild auswählen' : 'Kein Bild'));
                b.addEventListener('click', choose);
                wrap.append(b);
                return;
            }
            wrap.append(el('img', { src: `/media/${Number(cfg.mediaId)}`, alt: cfg.caption || '', draggable: 'false' }));
            if (cfg.caption) wrap.append(el('figcaption', {}, cfg.caption));
        }
        draw();
        return {
            update(c) { cfg = c; draw(); },
            destroy() {},
        };
    },

    settings: () => [
        {
            key: 'mediaId', label: 'Bild', type: 'custom',
            render(container, config, set) {
                const b = el('button', { type: 'button', class: 'btn' }, icon('image'), config.mediaId ? 'Anderes Bild wählen …' : 'Bild wählen …');
                b.addEventListener('click', async () => {
                    const m = await pickMedia({ type: 'image' });
                    if (m) set({ mediaId: m.id });
                });
                container.append(el('div', { class: 'field' }, el('span', {}, 'Bild'), b));
            },
        },
        { key: 'fit', label: 'Anpassen', type: 'segmented', options: [{ value: 'contain', label: 'Ganz zeigen' }, { value: 'cover', label: 'Füllen' }] },
        { key: 'caption', label: 'Bildunterschrift / Alternativtext', type: 'text' },
        { key: 'frame', label: 'Mit Rahmen', type: 'checkbox' },
    ],

    async thumb(c, r, config) {
        if (!config.mediaId) return;
        try {
            const img = await loadImage(`/media/${Number(config.mediaId)}`);
            const s = config.fit === 'cover' ? Math.max(r.w / img.width, r.h / img.height) : Math.min(r.w / img.width, r.h / img.height);
            c.save();
            c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
            c.drawImage(img, r.x + (r.w - img.width * s) / 2, r.y + (r.h - img.height * s) / 2, img.width * s, img.height * s);
            c.restore();
        } catch { /* ignorieren */ }
    },
};
