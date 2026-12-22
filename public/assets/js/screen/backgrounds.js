// Hintergründe für Screens: Vorlagen (rein per CSS), Verläufe, Farben, abstrakte Muster (SVG), eigene Bilder.

import { abstractImage, abstractIsDark, normalizeAbstract } from './abstract.js';
import { drawMotionFrame } from './motion.js';

export const PRESETS = [
    { value: 'chalkboard', label: 'Tafel grün', colors: ['#2c5a4c', '#1b3d33'] },
    { value: 'blackboard', label: 'Tafel schwarz', colors: ['#3a3f44', '#1e2124'] },
    { value: 'whiteboard', label: 'Whiteboard', colors: ['#fbfbf9', '#e9ebe8'] },
    { value: 'grid', label: 'Karopapier', colors: ['#fdfdfb', '#f3f2ee'] },
    { value: 'dots', label: 'Punktraster', colors: ['#fbfaf6', '#f1efe8'] },
    { value: 'lined', label: 'Liniert', colors: ['#fffdf6', '#f6f1df'] },
    { value: 'cork', label: 'Pinnwand', colors: ['#c49a6c', '#a87c50'] },
];

export const GRADIENTS = [
    { value: 'sunrise', label: 'Sonnenaufgang', colors: ['#ffd194', '#ff9a8b'] },
    { value: 'ocean', label: 'Ozean', colors: ['#5ec8e5', '#2a5298'] },
    { value: 'forest', label: 'Wald', colors: ['#a8e063', '#2f7a46'] },
    { value: 'lavender', label: 'Lavendel', colors: ['#d6c8ff', '#8e7cc3'] },
    { value: 'mint', label: 'Minze', colors: ['#d4fc79', '#96e6a1'] },
    { value: 'peach', label: 'Pfirsich', colors: ['#ffecd2', '#fcb69f'] },
    { value: 'night', label: 'Nacht', colors: ['#3a4a7a', '#141e30'] },
    { value: 'sand', label: 'Sand', colors: ['#f6efe3', '#e2d3b8'] },
];

export const COLORS = ['#ffffff', '#f5f2ea', '#fff4c2', '#dff3e4', '#dbeafe', '#ede9fe', '#fde2e4', '#1f4a3f', '#1e293b', '#111111', '#7c2d12', '#334155'];

/** Hintergrund auf ein Element anwenden (nur Klassen und CSSOM – CSP-konform). */
export function applyBackground(el, bg) {
    el.classList.forEach((c) => { if (c.startsWith('bg-')) el.classList.remove(c); });
    el.style.removeProperty('background-color');
    el.style.removeProperty('background-image');
    el.style.removeProperty('background-size');
    el.style.removeProperty('background-position');
    bg = bg ?? { type: 'preset', value: 'chalkboard' };
    if (bg.type === 'color') {
        el.style.backgroundColor = bg.value;
    } else if (bg.type === 'preset' || bg.type === 'gradient') {
        el.classList.add(`bg-${bg.value}`);
    } else if (bg.type === 'abstract') {
        const b = normalizeAbstract(bg);
        el.style.backgroundColor = b.c1;
        el.style.backgroundImage = abstractImage(b);
        el.style.backgroundSize = 'cover';
        el.style.backgroundPosition = 'center';
    } else if (bg.type === 'image' && bg.mediaId) {
        el.style.backgroundColor = '#111';
        el.style.backgroundImage = `url("/media/${Number(bg.mediaId)}")`;
        el.style.backgroundSize = bg.fit === 'contain' ? 'contain' : 'cover';
        el.classList.add('bg-image');
    }
    el.dataset.dark = String(isDark(bg));
}

/** Ob der Hintergrund dunkel ist (für Kontrast von Bedienelementen). */
export function isDark(bg) {
    if (!bg) return true;
    if (bg.type === 'color') return luminance(bg.value) < 0.45;
    if (bg.type === 'image') return true;
    if (bg.type === 'abstract') return abstractIsDark(bg);
    const p = [...PRESETS, ...GRADIENTS].find((x) => x.value === bg.value);
    return p ? luminance(p.colors[1]) < 0.45 : true;
}

function luminance(hex) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255; const g = (n >> 8) & 255; const b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** Für Vorschaubilder: Hintergrund samt Standbild der Bewegung auf ein Canvas zeichnen. */
export async function drawBackground(c, w, h, bg, loadImage) {
    await drawBaseBackground(c, w, h, bg, loadImage);
    drawMotionFrame(c, w, h, bg?.fx, isDark(bg));
}

async function drawBaseBackground(c, w, h, bg, loadImage) {
    bg = bg ?? { type: 'preset', value: 'chalkboard' };
    if (bg.type === 'color') {
        c.fillStyle = bg.value;
        c.fillRect(0, 0, w, h);
        return;
    }
    if (bg.type === 'abstract') {
        // Vorschaubild: Verlauf aus den beiden Farben (SVG aufs Canvas zu zeichnen würde es in Safari sperren)
        const b = normalizeAbstract(bg);
        const g = c.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, b.c1);
        g.addColorStop(1, b.c2);
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        return;
    }
    if (bg.type === 'image' && bg.mediaId) {
        c.fillStyle = '#111';
        c.fillRect(0, 0, w, h);
        try {
            const img = await loadImage(`/media/${Number(bg.mediaId)}`);
            const s = bg.fit === 'contain' ? Math.min(w / img.width, h / img.height) : Math.max(w / img.width, h / img.height);
            c.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
        } catch { /* Bild nicht ladbar */ }
        return;
    }
    const p = [...PRESETS, ...GRADIENTS].find((x) => x.value === bg.value) ?? PRESETS[0];
    const grad = c.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, p.colors[0]);
    grad.addColorStop(1, p.colors[1]);
    c.fillStyle = grad;
    c.fillRect(0, 0, w, h);
    if (bg.value === 'grid' || bg.value === 'dots' || bg.value === 'lined') {
        c.strokeStyle = 'rgba(80,120,160,.18)';
        c.fillStyle = 'rgba(80,90,100,.25)';
        const step = w / 48;
        for (let x = 0; x <= w; x += step) {
            for (let y = 0; y <= h; y += step) {
                if (bg.value === 'dots') c.fillRect(x, y, 1, 1);
            }
            if (bg.value === 'grid') { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
        }
        if (bg.value !== 'dots') {
            for (let y = 0; y <= h; y += step * (bg.value === 'lined' ? 1.5 : 1)) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
        }
    }
}
