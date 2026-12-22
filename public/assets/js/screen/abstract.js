// Abstrakte Hintergründe: SVG, im Browser aus zwei Farben erzeugt (keine Bilddateien, nichts Externes).
// Gespeichert als { type: 'abstract', value: 'waves', c1: '#rrggbb', c2: '#rrggbb' }.

const W = 1600;
const H = 900;

// ---------- Farb-Hilfen ----------
const hex2rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb2hex = (r) => `#${r.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
/** Mischung a→b (t = 0…1). */
export const mix = (a, b, t) => { const x = hex2rgb(a); const y = hex2rgb(b); return rgb2hex(x.map((v, i) => v + (y[i] - v) * t)); };
const lighten = (a, t) => mix(a, '#ffffff', t);
const darken = (a, t) => mix(a, '#000000', t);
export const luminance = (hex) => { const [r, g, b] = hex2rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

/** Reproduzierbarer Zufall (gleiches Bild bei jedem Aufruf). */
function rng(seed) {
    let s = seed;
    return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}
const svg = (defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">${defs ? `<defs>${defs}</defs>` : ''}${body}</svg>`;
const lin = (id, a, b, x2 = 1, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

// ---------- Muster ----------
const PATTERNS = {
    linear(c1, c2) {
        return svg(lin('g', c1, c2), `<rect width="${W}" height="${H}" fill="url(#g)"/>`);
    },
    radial(c1, c2) {
        return svg(`<radialGradient id="g" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient>`, `<rect width="${W}" height="${H}" fill="url(#g)"/>`);
    },
    waves(c1, c2) {
        const layers = [0.2, 0.4, 0.6, 0.8, 1].map((t, i) => {
            const y = 380 + i * 95;
            const a = 60 + i * 12;
            const f = 1.3 + i * 0.35;
            let d = `M0 ${y}`;
            for (let x = 0; x <= W; x += 40) d += ` L${x} ${(y + Math.sin((x / W) * Math.PI * 2 * f + i * 1.7) * a).toFixed(1)}`;
            return `<path d="${d} L${W} ${H} L0 ${H}Z" fill="${mix(c1, c2, t)}" opacity="${0.55 + t * 0.45}"/>`;
        }).join('');
        return svg(lin('g', lighten(c1, 0.25), c1, 0, 1), `<rect width="${W}" height="${H}" fill="url(#g)"/>${layers}`);
    },
    hills(c1, c2) {
        const r = rng(7);
        const layers = [0, 1, 2, 3].map((i) => {
            const base = 470 + i * 110;
            const pts = [];
            for (let x = -100; x <= W + 360; x += 260) pts.push([x, base - 60 - r() * 120]);
            let d = `M${pts[0][0]} ${pts[0][1]}`;
            for (let k = 1; k < pts.length; k++) {
                const [x0, y0] = pts[k - 1];
                const [x1, y1] = pts[k];
                d += ` C${x0 + 130} ${y0} ${x1 - 130} ${y1} ${x1} ${y1}`;
            }
            return `<path d="${d} L${pts.at(-1)[0]} ${H} L-100 ${H}Z" fill="${mix(lighten(c2, 0.35), darken(c2, 0.15), i / 3)}"/>`;
        }).join('');
        return svg(lin('g', lighten(c1, 0.35), c1, 0, 1), `<rect width="${W}" height="${H}" fill="url(#g)"/><circle cx="1220" cy="230" r="90" fill="${lighten(c1, 0.75)}" opacity=".8"/>${layers}`);
    },
    blobs(c1, c2) {
        const blobs = [[250, 200, 380, c2], [1350, 180, 330, lighten(c2, 0.3)], [1150, 760, 420, mix(c1, c2, 0.5)], [420, 820, 300, lighten(c1, 0.4)], [800, 450, 260, lighten(c2, 0.55)]]
            .map(([x, y, rad, col]) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${col}" opacity=".85"/>`).join('');
        return svg(`<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="90"/></filter>`, `<rect width="${W}" height="${H}" fill="${c1}"/><g filter="url(#b)">${blobs}</g>`);
    },
    aurora(c1, c2) {
        const bg = darken(c1, 0.55);
        const bands = [[300, 380, 700, 130, -18, c2], [900, 300, 750, 110, 12, lighten(c2, 0.35)], [700, 560, 900, 120, -6, c1], [1300, 520, 500, 100, 20, mix(c1, c2, 0.5)]]
            .map(([x, y, rx, ry, rot, col]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${col}" transform="rotate(${rot} ${x} ${y})" opacity=".8"/>`).join('');
        const r = rng(3);
        const stars = Array.from({ length: 70 }, () => `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H * 0.6).toFixed(0)}" r="${(r() * 1.8 + 0.6).toFixed(1)}" fill="#fff" opacity="${(r() * 0.6 + 0.2).toFixed(2)}"/>`).join('');
        return svg(`<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter>`, `<rect width="${W}" height="${H}" fill="${bg}"/>${stars}<g filter="url(#b)">${bands}</g>`);
    },
    bokeh(c1, c2) {
        const r = rng(11);
        const dots = Array.from({ length: 34 }, () => {
            const rad = 30 + r() * 150;
            return `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${rad.toFixed(0)}" fill="${lighten(mix(c1, c2, r()), 0.35 + r() * 0.4)}" opacity="${(0.12 + r() * 0.3).toFixed(2)}"/>`;
        }).join('');
        return svg(lin('g', c1, c2), `<rect width="${W}" height="${H}" fill="url(#g)"/>${dots}`);
    },
    lowpoly(c1, c2) {
        const cols = 10;
        const rows = 6;
        const r = rng(5);
        const pts = [];
        for (let j = 0; j <= rows; j++) {
            pts.push([]);
            for (let i = 0; i <= cols; i++) {
                const edgeX = i === 0 || i === cols;
                const edgeY = j === 0 || j === rows;
                pts[j].push([(i / cols) * W + (edgeX ? 0 : (r() - 0.5) * 110), (j / rows) * H + (edgeY ? 0 : (r() - 0.5) * 110)]);
            }
        }
        let tri = '';
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < cols; i++) {
                const [a, b, c, d] = [pts[j][i], pts[j][i + 1], pts[j + 1][i + 1], pts[j + 1][i]];
                const t = (i / cols) * 0.6 + (j / rows) * 0.4;
                const col = (k) => mix(c1, c2, Math.max(0, Math.min(1, t + (r() - 0.5) * 0.18 + k)));
                const p = (q) => q.map((v) => v.toFixed(0)).join(',');
                tri += `<polygon points="${p(a)} ${p(b)} ${p(c)}" fill="${col(0)}" stroke="${col(0)}"/><polygon points="${p(a)} ${p(c)} ${p(d)}" fill="${col(0.05)}" stroke="${col(0.05)}"/>`;
            }
        }
        return svg('', tri);
    },
    stripes(c1, c2) {
        let s = '';
        for (let i = -6; i < 14; i++) s += `<rect x="${i * 160}" y="-400" width="80" height="1800" fill="${mix(c1, c2, ((i + 6) % 5) / 5)}" opacity=".35" transform="rotate(30 800 450)"/>`;
        return svg(lin('g', c1, c2), `<rect width="${W}" height="${H}" fill="url(#g)"/>${s}`);
    },
    circles(c1, c2) {
        let s = '';
        for (let i = 14; i >= 1; i--) s += `<circle cx="1500" cy="820" r="${i * 95}" fill="${mix(c2, c1, i / 14)}"/>`;
        return svg('', `<rect width="${W}" height="${H}" fill="${c1}"/>${s}`);
    },
    topo(c1, c2) {
        const r = rng(9);
        let s = '';
        const centers = [[380, 300], [1250, 620]];
        for (const [cx, cy] of centers) {
            for (let k = 1; k <= 11; k++) {
                const n = 14;
                const rad = k * 55;
                let d = '';
                for (let a = 0; a <= n; a++) {
                    const ang = (a / n) * Math.PI * 2;
                    const rr = rad * (0.85 + r() * 0.3);
                    d += `${a ? 'L' : 'M'}${(cx + Math.cos(ang) * rr * 1.4).toFixed(0)} ${(cy + Math.sin(ang) * rr).toFixed(0)}`;
                }
                s += `<path d="${d}Z" fill="none" stroke="${lighten(c2, 0.2)}" stroke-width="3" opacity="${(0.55 - k * 0.03).toFixed(2)}" stroke-linejoin="round"/>`;
            }
        }
        return svg(lin('g', c1, darken(c1, 0.2)), `<rect width="${W}" height="${H}" fill="url(#g)"/>${s}`);
    },
    halftone(c1, c2) {
        let s = '';
        for (let y = 28; y < H; y += 56) {
            for (let x = 28 + ((y / 56) % 2) * 28; x < W; x += 56) {
                const t = Math.min(1, Math.hypot(x - W, y - H) / 1500);
                const rad = Math.round((1 - t) * 24);
                if (rad > 1) s += `<circle cx="${x}" cy="${y}" r="${rad}"/>`;
            }
        }
        return svg('', `<rect width="${W}" height="${H}" fill="${c1}"/><g fill="${c2}">${s}</g>`);
    },
    shapes(c1, c2) {
        const r = rng(21);
        let s = '';
        for (let i = 0; i < 26; i++) {
            const x = r() * W;
            const y = r() * H;
            const size = 30 + r() * 70;
            const col = i % 2 ? lighten(c2, 0.2) : mix(c1, c2, 0.5);
            const rot = (r() * 90).toFixed(0);
            const kind = i % 4;
            if (kind === 0) s += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(size / 2).toFixed(0)}" fill="none" stroke="${col}" stroke-width="10"/>`;
            else if (kind === 1) s += `<rect x="${(x - size / 2).toFixed(0)}" y="${(y - size / 2).toFixed(0)}" width="${size.toFixed(0)}" height="${size.toFixed(0)}" rx="8" fill="${col}" transform="rotate(${rot} ${x.toFixed(0)} ${y.toFixed(0)})"/>`;
            else if (kind === 2) s += `<path d="M${x.toFixed(0)} ${(y - size / 2).toFixed(0)} L${(x + size / 2).toFixed(0)} ${(y + size / 2).toFixed(0)} L${(x - size / 2).toFixed(0)} ${(y + size / 2).toFixed(0)}Z" fill="${col}" transform="rotate(${rot} ${x.toFixed(0)} ${y.toFixed(0)})"/>`;
            else s += `<path d="M${(x - size / 2).toFixed(0)} ${y.toFixed(0)} q${(size / 4).toFixed(0)} -30 ${(size / 2).toFixed(0)} 0 t${(size / 2).toFixed(0)} 0" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round"/>`;
        }
        return svg('', `<rect width="${W}" height="${H}" fill="${c1}"/><g opacity=".45">${s}</g>`);
    },
    winter(c1, c2) {
        // Nachthimmel (c1), Mond, verschneite Hügel (c2) mit Tannen
        const r = rng(21);
        const tree = (x, base, hgt, col) => {
            const wd = hgt * 0.42;
            let d = '';
            for (let k = 0; k < 3; k++) {
                const top = base - hgt + k * hgt * 0.26;
                const bw = wd * (0.55 + k * 0.25);
                d += `M${x} ${top.toFixed(0)} L${(x + bw / 2).toFixed(0)} ${(top + hgt * 0.42).toFixed(0)} L${(x - bw / 2).toFixed(0)} ${(top + hgt * 0.42).toFixed(0)}Z`;
            }
            return `<path d="${d}" fill="${col}"/><rect x="${(x - hgt * 0.04).toFixed(0)}" y="${(base - hgt * 0.06).toFixed(0)}" width="${(hgt * 0.08).toFixed(0)}" height="${(hgt * 0.1).toFixed(0)}" fill="${col}"/>`;
        };
        const stars = Array.from({ length: 60 }, () => `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H * 0.5).toFixed(0)}" r="${(r() * 1.6 + 0.5).toFixed(1)}" fill="#fff" opacity="${(r() * 0.5 + 0.2).toFixed(2)}"/>`).join('');
        const hill = (y0, amp, ph, col) => {
            let d = `M0 ${y0}`;
            for (let x = 0; x <= W; x += 40) d += ` L${x} ${(y0 - Math.sin((x / W) * Math.PI * 1.6 + ph) * amp).toFixed(0)}`;
            return `<path d="${d} L${W} ${H} L0 ${H}Z" fill="${col}"/>`;
        };
        const treeCol = darken(c1, 0.35);
        let trees = '';
        // Bäume stehen auf dem hinteren Hügel (gleiche Kurve wie hill(700, 60, 0.4))
        const ridge = (x) => 700 - Math.sin((x / W) * Math.PI * 1.6 + 0.4) * 60;
        for (const [x, hgt] of [[140, 190], [250, 130], [980, 110], [1280, 210], [1400, 150], [1500, 120]]) trees += tree(x, ridge(x) + 18, hgt, treeCol);
        return svg(lin('g', darken(c1, 0.3), lighten(c1, 0.25), 0, 1),
            `<rect width="${W}" height="${H}" fill="url(#g)"/>${stars}<circle cx="1180" cy="170" r="70" fill="${lighten(c2, 0.4)}" opacity=".9"/>`
            + hill(700, 60, 0.4, mix(c2, c1, 0.35)) + trees + hill(780, 45, 2.2, c2) + hill(850, 30, 4.1, lighten(c2, 0.5)));
    },
    xmas(c1, c2) {
        // Dunkelroter Grund (c1) mit Tannenreihe (c2), Schneehauben und goldenen Punkten
        const r = rng(25);
        const gold = '#f2c14e';
        let trees = '';
        for (let i = 0; i < 11; i++) {
            const x = 40 + i * 152 + (r() - 0.5) * 40;
            const hgt = 170 + r() * 150;
            const base = H + 10;
            const col = mix(c2, darken(c2, 0.3), r());
            let d = '';
            for (let k = 0; k < 3; k++) {
                const top = base - hgt + k * hgt * 0.24;
                const bw = hgt * (0.3 + k * 0.14);
                d += `M${x.toFixed(0)} ${top.toFixed(0)} L${(x + bw / 2).toFixed(0)} ${(top + hgt * 0.42).toFixed(0)} L${(x - bw / 2).toFixed(0)} ${(top + hgt * 0.42).toFixed(0)}Z`;
            }
            const tip = base - hgt;
            trees += `<path d="${d}" fill="${col}"/><path d="M${x.toFixed(0)} ${tip.toFixed(0)} L${(x + hgt * 0.07).toFixed(0)} ${(tip + hgt * 0.1).toFixed(0)} Q${x.toFixed(0)} ${(tip + hgt * 0.07).toFixed(0)} ${(x - hgt * 0.07).toFixed(0)} ${(tip + hgt * 0.1).toFixed(0)}Z" fill="#fff" opacity=".9"/>`;
            for (let k = 0; k < 4; k++) trees += `<circle cx="${(x + (r() - 0.5) * hgt * 0.4).toFixed(0)}" cy="${(tip + hgt * (0.3 + r() * 0.6)).toFixed(0)}" r="${(4 + r() * 4).toFixed(0)}" fill="${k % 2 ? gold : lighten(c1, 0.3)}"/>`;
        }
        const dots = Array.from({ length: 40 }, () => `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H * 0.6).toFixed(0)}" r="${(r() * 2 + 1).toFixed(1)}" fill="${gold}" opacity="${(r() * 0.35 + 0.15).toFixed(2)}"/>`).join('');
        return svg(`<radialGradient id="g" cx=".5" cy=".35" r=".85"><stop offset="0" stop-color="${lighten(c1, 0.18)}"/><stop offset="1" stop-color="${darken(c1, 0.4)}"/></radialGradient>`,
            `<rect width="${W}" height="${H}" fill="url(#g)"/>${dots}${trees}<rect y="${H - 26}" width="${W}" height="26" fill="#fff" opacity=".85"/>`);
    },
};

/** Auswahl im Panel: Muster mit Standardfarben. */
export const ABSTRACTS = [
    { value: 'waves', label: 'Wellen', c1: '#4facfe', c2: '#1e3c72' },
    { value: 'hills', label: 'Hügel', c1: '#ffd89b', c2: '#3b7d5a' },
    { value: 'blobs', label: 'Farbflecken', c1: '#fde2e4', c2: '#a18cd1' },
    { value: 'aurora', label: 'Polarlicht', c1: '#2c7a7b', c2: '#7f5af0' },
    { value: 'bokeh', label: 'Lichtpunkte', c1: '#355c7d', c2: '#c06c84' },
    { value: 'lowpoly', label: 'Dreiecke', c1: '#43cea2', c2: '#185a9d' },
    { value: 'stripes', label: 'Streifen', c1: '#f6d365', c2: '#fda085' },
    { value: 'circles', label: 'Kreise', c1: '#fef6e4', c2: '#f582ae' },
    { value: 'topo', label: 'Höhenlinien', c1: '#1f4a3f', c2: '#9be7c4' },
    { value: 'halftone', label: 'Punktraster', c1: '#fffbea', c2: '#f2b544' },
    { value: 'shapes', label: 'Formen', c1: '#e0f2fe', c2: '#0284c7' },
    { value: 'linear', label: 'Verlauf', c1: '#ffecd2', c2: '#fcb69f' },
    { value: 'radial', label: 'Kreisverlauf', c1: '#5b6c8f', c2: '#141e30' },
    { value: 'winter', label: 'Winternacht', c1: '#1b2a4a', c2: '#eef4ff' },
    { value: 'xmas', label: 'Weihnachten', c1: '#6e1423', c2: '#1f5a3a' },
];

/** Farbpaare zum schnellen Wechseln. */
export const PALETTES = [
    ['#4facfe', '#1e3c72'], ['#43cea2', '#185a9d'], ['#a8e063', '#2f7a46'], ['#ffd89b', '#3b7d5a'],
    ['#f6d365', '#fda085'], ['#ff9a8b', '#ff6a88'], ['#fde2e4', '#a18cd1'], ['#c3cfe2', '#5b6c8f'],
    ['#2c7a7b', '#7f5af0'], ['#1f4a3f', '#9be7c4'], ['#2a2a2a', '#f2b544'], ['#fef6e4', '#f582ae'],
];

const HEX = /^#[0-9a-f]{6}$/i;
const cache = new Map();

/** Hintergrund-Objekt vervollständigen (Standardfarben, ungültige Werte ersetzen). */
export function normalizeAbstract(bg) {
    const def = ABSTRACTS.find((a) => a.value === bg?.value) ?? ABSTRACTS[0];
    return { type: 'abstract', value: def.value, c1: HEX.test(bg?.c1 ?? '') ? bg.c1.toLowerCase() : def.c1, c2: HEX.test(bg?.c2 ?? '') ? bg.c2.toLowerCase() : def.c2 };
}

/** CSS-Wert für background-image (data:-URL, von der CSP erlaubt). */
export function abstractImage(bg) {
    const b = normalizeAbstract(bg);
    const key = `${b.value}|${b.c1}|${b.c2}`;
    if (!cache.has(key)) {
        if (cache.size > 60) cache.clear();
        cache.set(key, `url("data:image/svg+xml,${encodeURIComponent(PATTERNS[b.value](b.c1, b.c2))}")`);
    }
    return cache.get(key);
}

/** Grob: ist der Hintergrund dunkel? (Kontrast der Bedienelemente) */
export function abstractIsDark(bg) {
    const b = normalizeAbstract(bg);
    if (b.value === 'aurora') return true;
    if (b.value === 'winter' || b.value === 'xmas') return luminance(b.c1) < 0.5;
    return luminance(mix(b.c1, b.c2, b.value === 'circles' || b.value === 'halftone' || b.value === 'shapes' ? 0.25 : 0.5)) < 0.5;
}
