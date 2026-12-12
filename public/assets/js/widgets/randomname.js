// Zufälliger Name aus der Klassenliste – ohne Wiederholung, bis alle dran waren.

import { el, icon } from '../core/ui.js';
import { playSound } from '../core/sound.js';
import { classListField, namesFor, onClassListsChanged, shuffle } from './common.js';

export default {
    type: 'randomname',
    label: 'Zufälliger Name',
    icon: 'shuffle',
    size: { w: 30, h: 30 },
    defaults: () => ({ listId: null, names: '', noRepeat: true, drawn: [], current: '', sound: true }),

    render(body, config, ctx) {
        let cfg = config;
        let names = [];
        let anim = 0;
        const result = el('div', { class: 'rn-name', 'aria-live': 'polite' });
        const info = el('div', { class: 'rn-info' });
        const btnDraw = el('button', { type: 'button', class: 'w-btn w-btn-primary w-btn-wide' }, icon('shuffle'), 'Name ziehen');
        const btnReset = el('button', { type: 'button', class: 'w-btn', title: 'Alle wieder ins Los', 'aria-label': 'Zurücksetzen' }, icon('rotate-ccw'));
        body.append(el('div', { class: 'rn' }, result, info, el('div', { class: 'w-controls' }, btnDraw, btnReset)));

        const pool = () => (cfg.noRepeat ? names.filter((n) => !(cfg.drawn ?? []).includes(n)) : names);

        function draw() {
            const left = pool().length;
            if (names.length === 0) {
                result.textContent = '';
                result.append(el('span', { class: 'rn-empty' }, ctx.editing ? 'Wähle in den Einstellungen eine Klassenliste.' : 'Keine Namen'));
                info.textContent = '';
                btnDraw.disabled = true;
                return;
            }
            if (!anim) result.textContent = cfg.current || '?';
            btnDraw.disabled = false;
            info.textContent = cfg.noRepeat ? `noch ${left} von ${names.length}` : `${names.length} Namen`;
            btnDraw.lastChild.textContent = cfg.noRepeat && left === 0 ? 'Neue Runde' : 'Name ziehen';
        }

        async function load() {
            names = await namesFor(cfg);
            draw();
        }

        btnDraw.addEventListener('click', () => {
            if (anim) return;
            let p = pool();
            let drawn = cfg.drawn ?? [];
            if (p.length === 0) { drawn = []; p = names; }
            const winner = shuffle(p)[0];
            // Kurze „Lostrommel“-Animation
            const start = performance.now();
            const step = () => {
                const t = performance.now() - start;
                if (t < 1100) {
                    result.textContent = names[Math.floor(Math.random() * names.length)];
                    if (cfg.sound) playSound('tick');
                    anim = setTimeout(step, 50 + t / 12);
                    return;
                }
                anim = 0;
                const nextDrawn = cfg.noRepeat ? [...drawn, winner] : drawn;
                cfg = { ...cfg, current: winner, drawn: nextDrawn };
                ctx.updateConfig({ current: winner, drawn: nextDrawn });
                result.classList.remove('pop');
                void result.offsetWidth;
                result.classList.add('pop');
                draw();
            };
            step();
        });
        btnReset.addEventListener('click', () => {
            cfg = { ...cfg, drawn: [], current: '' };
            ctx.updateConfig({ drawn: [], current: '' });
            draw();
        });

        const off = onClassListsChanged(load);
        load();
        return {
            update(c) { cfg = c; load(); },
            destroy() { clearTimeout(anim); off(); },
        };
    },

    settings: () => [
        classListField(),
        { key: 'noRepeat', label: 'Niemand doppelt, bis alle dran waren', type: 'checkbox' },
        { key: 'sound', label: 'Klickgeräusch beim Ziehen', type: 'checkbox' },
    ],

    thumb(c, r, config, colors) {
        const fs = Math.min(r.h * 0.22, r.w * 0.14);
        c.fillStyle = colors.fg;
        c.font = `700 ${fs}px Inter, sans-serif`;
        c.textAlign = 'center';
        c.fillText(config.current || '?', r.x + r.w / 2, r.y + r.h * 0.45, r.w * 0.9);
        c.fillStyle = colors.accent;
        c.fillRect(r.x + r.w * 0.25, r.y + r.h * 0.65, r.w * 0.5, r.h * 0.14);
        c.textAlign = 'left';
    },
};
