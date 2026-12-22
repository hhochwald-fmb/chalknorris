// Bewegte Hintergründe: eine Canvas-Ebene zwischen Hintergrund und Widgets (Schnee, Lichterkette, Sterne …).
// Gespeichert als zusätzliches Feld am Hintergrund: { type: …, fx: 'snow' }. Alles wird im Browser gezeichnet.
// Schonend für Tafel-PCs: höchstens ~30 Bilder/s, Pause bei verdecktem Screen oder Tab,
// bei „Bewegung reduzieren“ (Systemeinstellung) nur ein stehendes Bild.

export const MOTIONS = [
    { value: 'snow', label: 'Schneefall' },
    { value: 'xmas', label: 'Lichterkette' },
    { value: 'stars', label: 'Sterne' },
    { value: 'bubbles', label: 'Blasen' },
    { value: 'leaves', label: 'Laub' },
    { value: 'fireflies', label: 'Glühwürmchen' },
];

/** Fertige Kombinationen aus Hintergrund und Bewegung (ein Klick im Editor). */
export const SCENES = [
    { label: 'Winternacht', bg: { type: 'abstract', value: 'winter', c1: '#1b2a4a', c2: '#eef4ff', fx: 'snow' } },
    { label: 'Weihnachten', bg: { type: 'abstract', value: 'xmas', c1: '#6e1423', c2: '#1f5a3a', fx: 'xmas' } },
    { label: 'Sternenhimmel', bg: { type: 'abstract', value: 'radial', c1: '#26315a', c2: '#070b18', fx: 'stars' } },
    { label: 'Unterwasser', bg: { type: 'abstract', value: 'waves', c1: '#4facfe', c2: '#1e3c72', fx: 'bubbles' } },
    { label: 'Herbst', bg: { type: 'abstract', value: 'hills', c1: '#ffd89b', c2: '#9c4a1a', fx: 'leaves' } },
    { label: 'Sommernacht', bg: { type: 'abstract', value: 'radial', c1: '#1f4a3f', c2: '#08140f', fx: 'fireflies' } },
];

const VALUES = new Set(MOTIONS.map((m) => m.value));
export const isMotion = (fx) => VALUES.has(fx);

const FRAME = 1 / 30;
const TAU = Math.PI * 2;

/** Reproduzierbarer Zufall (gleiches Standbild bei jedem Aufruf). */
function rng(seed) {
    let s = seed;
    return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

// ---------------------------------------------------------------- Partikelsysteme
// create(w, h, rand, dark) → { step(dt), draw(ctx, t) }; Größen relativ zur Bühnenbreite (u = 1 bei 1280 px).

function snow(w, h, rand, dark, density = 1) {
    const u = w / 1280;
    const n = Math.round(Math.min(220, Math.max(50, 140 * (w * h) / (1280 * 720))) * density);
    const color = dark ? '255,255,255' : '150,175,205';
    const flakes = Array.from({ length: n }, () => {
        const depth = rand();
        return { x: rand() * w, y: rand() * h, r: (1.5 + depth * 3.8) * u, vy: (18 + depth * 45) * u, sway: (8 + rand() * 18) * u, ph: rand() * TAU, a: 0.45 + depth * 0.5 };
    });
    return {
        step(dt) {
            for (const f of flakes) {
                f.y += f.vy * dt;
                f.ph += dt * 0.9;
                if (f.y - f.r > h) { f.y = -f.r - rand() * 20 * u; f.x = rand() * w; }
            }
        },
        draw(c) {
            for (const f of flakes) {
                c.fillStyle = `rgba(${color},${f.a})`;
                c.beginPath();
                c.arc((f.x + Math.sin(f.ph) * f.sway + w) % w, f.y, f.r, 0, TAU);
                c.fill();
            }
        },
    };
}

function xmas(w, h, rand, dark) {
    const u = w / 1280;
    const flakes = snow(w, h, rand, dark, 0.6);
    // Lichterkette: drei durchhängende Bögen am oberen Rand
    const swags = 3;
    const sag = 70 * u;
    const top = 6 * u;
    const pointAt = (x) => {
        const seg = w / swags;
        const t = (x % seg) / seg;
        return top + sag * 4 * t * (1 - t);
    };
    const colors = ['255,70,70', '255,200,60', '80,220,120', '90,170,255', '255,140,220'];
    const bulbs = [];
    const per = 9;
    for (let s = 0; s < swags; s++) {
        for (let i = 1; i < per; i++) {
            const x = (s + i / per) * (w / swags);
            bulbs.push({ x, y: pointAt(x) + 9 * u, col: colors[bulbs.length % colors.length], ph: rand() * TAU, sp: 1.2 + rand() * 2 });
        }
    }
    return {
        step(dt) { flakes.step(dt); },
        draw(c, t) {
            flakes.draw(c, t);
            c.strokeStyle = 'rgba(20,45,30,.9)';
            c.lineWidth = 2.2 * u;
            c.beginPath();
            for (let x = 0; x <= w; x += 8 * u) c[x ? 'lineTo' : 'moveTo'](x, pointAt(x));
            c.lineTo(w, top);
            c.stroke();
            for (const b of bulbs) {
                const glow = 0.55 + 0.45 * Math.sin(t * b.sp + b.ph);
                const g = c.createRadialGradient(b.x, b.y, 0, b.x, b.y, 26 * u);
                g.addColorStop(0, `rgba(${b.col},${(0.55 * glow).toFixed(3)})`);
                g.addColorStop(1, `rgba(${b.col},0)`);
                c.fillStyle = g;
                c.beginPath();
                c.arc(b.x, b.y, 26 * u, 0, TAU);
                c.fill();
                c.fillStyle = 'rgba(30,40,35,.95)';
                c.fillRect(b.x - 2.5 * u, b.y - 9 * u, 5 * u, 5 * u);
                c.fillStyle = `rgba(${b.col},${(0.6 + 0.4 * glow).toFixed(3)})`;
                c.beginPath();
                c.ellipse(b.x, b.y + 2 * u, 5 * u, 8 * u, 0, 0, TAU);
                c.fill();
            }
        },
    };
}

function stars(w, h, rand, dark) {
    const u = w / 1280;
    const color = dark ? '255,255,255' : '242,181,68';
    const list = Array.from({ length: 130 }, () => ({ x: rand() * w, y: rand() * h, r: (0.6 + rand() * 1.8) * u, ph: rand() * TAU, sp: 0.6 + rand() * 2.2, big: rand() < 0.08 }));
    let shoot = null;
    let wait = 3 + rand() * 5;
    return {
        step(dt) {
            if (shoot) {
                shoot.x += shoot.vx * dt;
                shoot.y += shoot.vy * dt;
                shoot.life -= dt;
                if (shoot.life <= 0) shoot = null;
            } else if ((wait -= dt) <= 0) {
                shoot = { x: rand() * w * 0.7, y: rand() * h * 0.3, vx: 700 * u, vy: 260 * u, life: 0.9 };
                wait = 5 + rand() * 8;
            }
        },
        draw(c, t) {
            for (const s of list) {
                const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
                c.fillStyle = `rgba(${color},${a.toFixed(3)})`;
                if (s.big) {
                    // vierzackiger Funkelstern
                    const r = s.r * 4 * (0.7 + 0.3 * a);
                    c.beginPath();
                    c.moveTo(s.x, s.y - r);
                    c.quadraticCurveTo(s.x, s.y, s.x + r, s.y);
                    c.quadraticCurveTo(s.x, s.y, s.x, s.y + r);
                    c.quadraticCurveTo(s.x, s.y, s.x - r, s.y);
                    c.quadraticCurveTo(s.x, s.y, s.x, s.y - r);
                    c.fill();
                } else {
                    c.beginPath();
                    c.arc(s.x, s.y, s.r, 0, TAU);
                    c.fill();
                }
            }
            if (shoot) {
                const len = 140 * u;
                const g = c.createLinearGradient(shoot.x, shoot.y, shoot.x - len, shoot.y - len * 0.37);
                g.addColorStop(0, `rgba(${color},${Math.min(1, shoot.life * 1.5).toFixed(3)})`);
                g.addColorStop(1, `rgba(${color},0)`);
                c.strokeStyle = g;
                c.lineWidth = 2 * u;
                c.beginPath();
                c.moveTo(shoot.x, shoot.y);
                c.lineTo(shoot.x - len, shoot.y - len * 0.37);
                c.stroke();
            }
        },
    };
}

function bubbles(w, h, rand, dark) {
    const u = w / 1280;
    const color = dark ? '255,255,255' : '40,110,170';
    const spawn = (b, initial) => {
        b.r = (6 + rand() * 26) * u;
        b.x = rand() * w;
        b.y = initial ? rand() * h : h + b.r + rand() * 60 * u;
        b.vy = (25 + rand() * 45) * u;
        b.ph = rand() * TAU;
        return b;
    };
    const list = Array.from({ length: 34 }, () => spawn({}, true));
    return {
        step(dt) {
            for (const b of list) {
                b.y -= b.vy * dt;
                b.ph += dt * 1.6;
                if (b.y + b.r < 0) spawn(b, false);
            }
        },
        draw(c) {
            for (const b of list) {
                const x = b.x + Math.sin(b.ph) * 10 * u;
                c.strokeStyle = `rgba(${color},.55)`;
                c.lineWidth = 1.5 * u;
                c.fillStyle = `rgba(${color},.08)`;
                c.beginPath();
                c.arc(x, b.y, b.r, 0, TAU);
                c.fill();
                c.stroke();
                c.fillStyle = `rgba(${color},.7)`;
                c.beginPath();
                c.arc(x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.18, 0, TAU);
                c.fill();
            }
        },
    };
}

function leaves(w, h, rand) {
    const u = w / 1280;
    const colors = ['#d9541e', '#e8a33d', '#b33a1c', '#c9822b', '#8a5a2b', '#e6c04a'];
    const spawn = (l, initial) => {
        l.s = (10 + rand() * 12) * u;
        l.x = rand() * w;
        l.y = initial ? rand() * h : -l.s * 2;
        l.vy = (30 + rand() * 40) * u;
        l.vx = (10 + rand() * 30) * u;
        l.rot = rand() * TAU;
        l.vr = (rand() - 0.5) * 2.4;
        l.ph = rand() * TAU;
        l.col = colors[Math.floor(rand() * colors.length)];
        return l;
    };
    const list = Array.from({ length: 26 }, () => spawn({}, true));
    return {
        step(dt) {
            for (const l of list) {
                l.ph += dt * 1.3;
                l.y += l.vy * dt;
                l.x += (l.vx + Math.sin(l.ph) * 40 * u) * dt;
                l.rot += l.vr * dt;
                if (l.y - l.s * 2 > h || l.x - l.s * 2 > w) spawn(l, false);
            }
        },
        draw(c) {
            for (const l of list) {
                c.save();
                c.translate(l.x, l.y);
                c.rotate(l.rot);
                c.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(l.ph)));
                c.fillStyle = l.col;
                c.beginPath();
                c.moveTo(0, -l.s);
                c.quadraticCurveTo(l.s * 0.9, 0, 0, l.s);
                c.quadraticCurveTo(-l.s * 0.9, 0, 0, -l.s);
                c.fill();
                c.strokeStyle = 'rgba(70,35,10,.45)';
                c.lineWidth = 1.2 * u;
                c.beginPath();
                c.moveTo(0, -l.s);
                c.lineTo(0, l.s * 1.3);
                c.stroke();
                c.restore();
            }
        },
    };
}

function fireflies(w, h, rand) {
    const u = w / 1280;
    const list = Array.from({ length: 42 }, () => ({ x: rand() * w, y: h * 0.25 + rand() * h * 0.75, a: rand() * TAU, sp: (12 + rand() * 22) * u, ph: rand() * TAU, pf: 0.8 + rand() * 1.6 }));
    return {
        step(dt) {
            for (const f of list) {
                f.a += (rand() - 0.5) * 1.8 * dt;
                f.x = (f.x + Math.cos(f.a) * f.sp * dt + w) % w;
                f.y += Math.sin(f.a) * f.sp * dt;
                if (f.y < h * 0.15 || f.y > h) f.a = -f.a;
            }
        },
        draw(c, t) {
            for (const f of list) {
                const a = Math.max(0, Math.sin(t * f.pf + f.ph));
                if (a < 0.05) continue;
                const r = 24 * u;
                const g = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
                g.addColorStop(0, `rgba(235,255,140,${(0.9 * a).toFixed(3)})`);
                g.addColorStop(0.2, `rgba(210,245,100,${(0.6 * a).toFixed(3)})`);
                g.addColorStop(1, 'rgba(200,240,90,0)');
                c.fillStyle = g;
                c.beginPath();
                c.arc(f.x, f.y, r, 0, TAU);
                c.fill();
            }
        },
    };
}

const SYSTEMS = { snow, xmas, stars, bubbles, leaves, fireflies };

/** Partikelsystem anlegen ({ step(dt), draw(ctx, t) }); auch für Tests. */
export function createSystem(fx, w, h, dark = true, seed = 17) {
    return SYSTEMS[fx](w, h, rng(seed), dark);
}

/** Standbild (Vorschaubilder, „Bewegung reduzieren“). */
export function drawMotionFrame(c, w, h, fx, dark) {
    if (!isMotion(fx)) return;
    createSystem(fx, w, h, dark).draw(c, 1.3);
}

/** Bewegung auf einer Bühne: legt die Canvas-Ebene an, startet und stoppt die Animation. */
export class Motion {
    constructor(root) {
        this.root = root;
        this.canvas = null;
        this.fx = null;
        this.sys = null;
        this.raf = 0;
        this.timer = 0;
        this.t = 0;
        this.last = 0;
        this.acc = 0;
        this.visCheck = 0;
        this.reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        this.onVisibility = () => this.kick();
        this.resizeObserver = new ResizeObserver(() => this.resize());
    }

    set(fx) {
        fx = isMotion(fx) ? fx : null;
        const dark = this.root.dataset.dark !== 'false';
        if (fx === this.fx && dark === this.dark) return;
        this.fx = fx;
        this.dark = dark;
        if (!fx) { this.stop(); return; }
        if (!this.canvas) {
            this.canvas = document.createElement('canvas');
            this.canvas.className = 'stage-motion';
            this.canvas.setAttribute('aria-hidden', 'true');
            this.root.prepend(this.canvas);
            this.resizeObserver.observe(this.root);
            document.addEventListener('visibilitychange', this.onVisibility);
        }
        this.resize();
        this.kick();
    }

    resize() {
        if (!this.canvas || !this.fx) return;
        const dpr = Math.min(1.5, window.devicePixelRatio || 1);
        const w = Math.max(1, Math.round(this.root.clientWidth * dpr));
        const h = Math.max(1, Math.round(this.root.clientHeight * dpr));
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
        // Partikel neu verteilen (Größen hängen von der Bühnenbreite ab)
        this.sys = createSystem(this.fx, w, h, this.dark);
        this.draw();
    }

    visible() {
        if (document.hidden) return false;
        if (this.root.checkVisibility) return this.root.checkVisibility({ visibilityProperty: true, opacityProperty: true });
        return getComputedStyle(this.root).visibility !== 'hidden';
    }

    /** Animation (wieder) anstoßen. */
    kick() {
        if (!this.fx || this.raf || this.reduce) return;
        clearTimeout(this.timer);
        this.timer = 0;
        this.last = 0;
        this.raf = requestAnimationFrame((ts) => this.frame(ts));
    }

    frame(ts) {
        this.raf = 0;
        if (!this.fx) return;
        // Alle ~0,5 s prüfen, ob der Screen überhaupt zu sehen ist; sonst ruhen und später nachsehen
        if (ts - this.visCheck > 500) {
            this.visCheck = ts;
            if (!this.visible()) {
                this.timer = setTimeout(() => this.kick(), 700);
                return;
            }
        }
        const dt = this.last ? Math.min(0.1, (ts - this.last) / 1000) : 0;
        this.last = ts;
        this.acc += dt;
        if (this.acc >= FRAME) {
            this.t += this.acc;
            this.sys.step(this.acc);
            this.acc = 0;
            this.draw();
        }
        this.raf = requestAnimationFrame((n) => this.frame(n));
    }

    draw() {
        if (!this.canvas || !this.sys) return;
        const c = this.canvas.getContext('2d');
        c.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.sys.draw(c, this.reduce ? 1.3 : this.t);
    }

    stop() {
        cancelAnimationFrame(this.raf);
        clearTimeout(this.timer);
        this.raf = 0;
        this.timer = 0;
        this.sys = null;
        if (this.canvas) {
            this.resizeObserver.disconnect();
            document.removeEventListener('visibilitychange', this.onVisibility);
            this.canvas.remove();
            this.canvas = null;
        }
    }
}
