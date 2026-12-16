// Vorschaubilder: Screen vereinfacht auf ein Canvas zeichnen und als WebP (Fallback PNG) liefern.
// Jedes Widget kann eine eigene thumb()-Funktion haben, sonst wird eine Karte mit Namen gezeichnet.

import { lookColors } from './looks.js';
import { drawBackground } from './backgrounds.js';
import { getWidget } from '../widgets/registry.js';
import { THEME_COLORS, COLORFUL } from './themes.js';
import { loadImage } from '../widgets/common.js';

export const THUMB_W = 480;
export const THUMB_H = 270;

function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
}

export async function renderThumbnail(screen) {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_W;
    canvas.height = THUMB_H;
    const c = canvas.getContext('2d');
    await document.fonts?.ready;
    await drawBackground(c, THUMB_W, THUMB_H, screen.background, loadImage);

    const theme = screen.content?.theme ?? 'light';
    const widgets = [...(screen.content?.widgets ?? [])].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
    for (const w of widgets) {
        const def = getWidget(w.type);
        const r = { x: (w.x / 100) * THUMB_W, y: (w.y / 100) * THUMB_H, w: (w.w / 100) * THUMB_W, h: (w.h / 100) * THUMB_H };
        let colors = { ...THEME_COLORS[theme] ?? THEME_COLORS.light };
        if (theme === 'colorful') colors.bg = COLORFUL[(parseInt(w.uid.slice(0, 4), 16) || 0) % COLORFUL.length];
        if (w.look) colors = lookColors(w.look, colors);
        const config = { ...(def?.defaults() ?? {}), ...(w.config ?? {}) };
        const transparent = colors.transparent || (w.type === 'text' && config.note === 'none') || w.type === 'trafficlight' || (['image', 'stickers'].includes(w.type) && !config.frame);
        if (colors.border) {
            c.save();
            c.strokeStyle = colors.border;
            c.lineWidth = 1.5;
            roundRect(c, r.x, r.y, r.w, r.h, Math.min(10, r.w * 0.06));
            c.stroke();
            c.restore();
        }
        if (!transparent) {
            c.save();
            c.shadowColor = 'rgba(0,0,0,.18)';
            c.shadowBlur = 6;
            c.shadowOffsetY = 2;
            c.fillStyle = (w.look?.color || w.look?.style === 'note' ? null : noteColor(config)) ?? colors.bg;
            roundRect(c, r.x, r.y, r.w, r.h, Math.min(10, r.w * 0.06));
            c.fill();
            c.restore();
        }
        c.save();
        roundRect(c, r.x, r.y, r.w, r.h, Math.min(10, r.w * 0.06));
        c.clip();
        try {
            if (def?.thumb) await def.thumb(c, r, config, noteColor(config) ? { ...colors, fg: '#1c2321' } : colors);
            else drawLabel(c, r, def?.label ?? w.type, colors);
        } catch {
            drawLabel(c, r, def?.label ?? w.type, colors);
        }
        c.restore();
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
    // Safari kann kein WebP kodieren und liefert dann PNG – beides ist erlaubt
    return blob ?? new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

function noteColor(config) {
    return { yellow: '#fff3b0', green: '#d8f3dc', blue: '#dbeafe', pink: '#fde2e4' }[config.note] ?? null;
}

function drawLabel(c, r, label, colors) {
    const fs = Math.max(6, Math.min(r.h * 0.18, r.w * 0.1));
    c.fillStyle = colors.muted;
    c.font = `600 ${fs}px Inter, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, r.x + r.w / 2, r.y + r.h / 2, r.w * 0.9);
    c.textAlign = 'left';
}
