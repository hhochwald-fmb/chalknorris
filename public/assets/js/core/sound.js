// Signaltöne per Web Audio API – vollständig lokal erzeugt, keine Audiodateien nötig.
// TODO(Entscheidung): Synthetische Töne statt MP3/OGG-Dateien; eigene Sounds können später über die Mediathek kommen.

let ctx = null;
let master = null;
let noiseBuf = null;

function audio() {
    if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        // Kompressor vor dem Ausgang: laute Töne (Horn, Sirene) übersteuern nicht
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 6;
        comp.ratio.value = 8;
        master = ctx.createGain();
        master.gain.value = 1;
        master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
}

/** Weißes Rauschen (für Pfeife, Trommel, Dampf) – einmal erzeugt, dann wiederverwendet. */
function noise() {
    const a = audio();
    if (!noiseBuf) {
        noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
}

/**
 * Ein Ton mit Hüllkurve. Optionen:
 * type, gain, attack, release (s), decay (exponentiell ausklingen statt halten),
 * freqEnd (Glissando bis Ende), lowpass/bandpass (Hz), vibrato {rate, depth}, tremolo {rate, depth}
 */
function tone(freq, start, duration, o = {}) {
    const a = audio();
    const { type = 'sine', gain = 0.3, attack = 0.01, release = 0.05, decay = true } = o;
    const t0 = a.currentTime + start;
    const t1 = t0 + duration;
    const osc = a.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t1);
    if (o.freqPath) o.freqPath.forEach(([t, f]) => osc.frequency.linearRampToValueAtTime(f, t0 + t));

    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    if (decay) g.gain.exponentialRampToValueAtTime(0.0001, t1);
    else {
        g.gain.setValueAtTime(gain, Math.max(t0 + attack, t1 - release));
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
    }

    let out = osc;
    if (o.lowpass || o.bandpass) {
        const f = a.createBiquadFilter();
        f.type = o.lowpass ? 'lowpass' : 'bandpass';
        f.frequency.value = o.lowpass ?? o.bandpass;
        if (o.q) f.Q.value = o.q;
        out = out.connect(f);
    }
    if (o.vibrato) lfo(o.vibrato.rate, o.vibrato.depth, osc.frequency, t0, t1);
    if (o.tremolo) {
        const trem = a.createGain();
        trem.gain.value = 1 - o.tremolo.depth;
        lfo(o.tremolo.rate, o.tremolo.depth, trem.gain, t0, t1, o.tremolo.type);
        out = out.connect(trem);
    }
    out.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t1 + 0.05);
}

function lfo(rate, depth, param, t0, t1, type = 'sine') {
    const a = audio();
    const l = a.createOscillator();
    l.type = type;
    l.frequency.value = rate;
    const d = a.createGain();
    d.gain.value = depth;
    l.connect(d).connect(param);
    l.start(t0);
    l.stop(t1 + 0.05);
}

/** Gefiltertes Rauschen mit Hüllkurve. */
function hiss(start, duration, { gain = 0.2, bandpass = 2000, q = 1, attack = 0.005, decay = true } = {}) {
    const a = audio();
    const t0 = a.currentTime + start;
    const src = a.createBufferSource();
    src.buffer = noise();
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = bandpass;
    f.Q.value = q;
    const g = a.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
    if (decay) g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    else g.gain.setValueAtTime(0.0001, t0 + duration);
    src.connect(f).connect(g).connect(master);
    src.start(t0, Math.random());
    src.stop(t0 + duration + 0.05);
}

// group: für <optgroup> in Auswahllisten
export const SOUNDS = [
    { value: 'gong', label: 'Gong', group: 'Ruhig' },
    { value: 'bell', label: 'Glocke', group: 'Ruhig' },
    { value: 'chime', label: 'Klangspiel', group: 'Ruhig' },
    { value: 'bowl', label: 'Klangschale', group: 'Ruhig' },
    { value: 'marimba', label: 'Marimba', group: 'Ruhig' },
    { value: 'cricket', label: 'Grillenzirpen', group: 'Natur & Tiere' },
    { value: 'birds', label: 'Vogelgezwitscher', group: 'Natur & Tiere' },
    { value: 'cuckoo', label: 'Kuckuck', group: 'Natur & Tiere' },
    { value: 'frog', label: 'Frosch', group: 'Natur & Tiere' },
    { value: 'beep', label: 'Piepen', group: 'Signale' },
    { value: 'alarmclock', label: 'Wecker', group: 'Signale' },
    { value: 'schoolbell', label: 'Schulklingel', group: 'Signale' },
    { value: 'whistle', label: 'Trillerpfeife', group: 'Signale' },
    { value: 'fanfare', label: 'Fanfare', group: 'Signale' },
    { value: 'drumroll', label: 'Trommelwirbel', group: 'Signale' },
    { value: 'ship', label: 'Dampferhorn', group: 'Laut' },
    { value: 'train', label: 'Zughorn', group: 'Laut' },
    { value: 'airhorn', label: 'Drucklufthupe', group: 'Laut' },
    { value: 'siren', label: 'Sirene', group: 'Laut' },
    { value: 'alarm', label: 'Alarm', group: 'Laut' },
    { value: 'none', label: 'Kein Ton', group: '' },
];

/** <option>/<optgroup>-Knoten für eine Ton-Auswahl; first: zusätzliche Optionen ganz oben. */
export function soundOptionNodes(first = []) {
    const nodes = first.map((o) => opt(o));
    let group = null;
    for (const s of SOUNDS) {
        if (!s.group) { nodes.push(opt(s)); group = null; continue; }
        if (!group || group.label !== s.group) {
            group = document.createElement('optgroup');
            group.label = s.group;
            nodes.push(group);
        }
        group.append(opt(s));
    }
    return nodes;
}

function opt({ value, label }) {
    const o = document.createElement('option');
    o.value = String(value);
    o.textContent = label;
    return o;
}

const SYNTHS = {
    gong() {
        tone(110, 0, 3.5, { gain: 0.5 });
        tone(220, 0, 2.5, { gain: 0.25 });
        tone(330, 0, 1.6, { gain: 0.12 });
    },
    bell() {
        [880, 1760, 2640].forEach((f, i) => tone(f, 0, 2 - i * 0.5, { gain: 0.25 / (i + 1) }));
        tone(880, 0.6, 1.8, { gain: 0.2 });
    },
    chime() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.18, 1.4, { gain: 0.22 }));
    },
    bowl() {
        // Klangschale: unharmonische Teiltöne, langsames Schweben
        [[220, 0.35], [596, 0.15], [1104, 0.08], [1756, 0.04]].forEach(([f, g]) =>
            tone(f, 0, 5, { gain: g, attack: 0.02, tremolo: { rate: 3.2, depth: 0.25 } }));
    },
    marimba() {
        [523.25, 659.25, 783.99, 659.25, 1046.5].forEach((f, i) => {
            tone(f, i * 0.16, 0.5, { gain: 0.35 });
            tone(f * 4, i * 0.16, 0.08, { gain: 0.05 });
        });
    },
    cricket() {
        // Grille: kurze Pulse eines hohen Tons, in Gruppen
        for (let g = 0; g < 5; g++) {
            for (let p = 0; p < 4; p++) {
                tone(4400, g * 0.45 + p * 0.045, 0.03, { gain: 0.45, attack: 0.003, tremolo: { rate: 280, depth: 0.6 } });
            }
        }
    },
    birds() {
        const calls = [0, 0.22, 0.38, 0.9, 1.08, 1.6, 1.75, 1.9];
        calls.forEach((t, i) => {
            const f = 2800 + ((i * 677) % 1200);
            tone(f, t, 0.12, { gain: 0.35, freqEnd: f * 1.5, attack: 0.005 });
        });
    },
    cuckoo() {
        for (const t of [0, 0.9]) {
            tone(659, t, 0.32, { gain: 0.35, attack: 0.02, decay: false, release: 0.08, lowpass: 1500 });
            tone(523, t + 0.36, 0.42, { gain: 0.35, attack: 0.02, decay: false, release: 0.12, lowpass: 1500 });
        }
    },
    frog() {
        for (const t of [0, 0.5, 1.0]) {
            tone(140, t, 0.28, { type: 'sawtooth', gain: 0.35, freqEnd: 180, lowpass: 900, decay: false, tremolo: { rate: 45, depth: 0.8, type: 'square' } });
        }
    },
    beep() {
        [0, 0.3, 0.6].forEach((t) => tone(880, t, 0.18, { type: 'square', gain: 0.12, decay: false }));
    },
    alarmclock() {
        for (let r = 0; r < 4; r++) {
            for (let b = 0; b < 4; b++) tone(2000, r * 0.7 + b * 0.09, 0.06, { type: 'square', gain: 0.14, decay: false, release: 0.01 });
        }
    },
    schoolbell() {
        // Elektrische Klingel: schnelles Hämmern auf eine Glocke
        tone(1250, 0, 2.6, { type: 'triangle', gain: 0.4, decay: false, release: 0.3, tremolo: { rate: 22, depth: 0.9, type: 'square' } });
        tone(3100, 0, 2.6, { gain: 0.12, decay: false, release: 0.3, tremolo: { rate: 22, depth: 0.9, type: 'square' } });
    },
    whistle() {
        for (const [t, d] of [[0, 0.35], [0.45, 1.1]]) {
            tone(2900, t, d, { gain: 0.3, attack: 0.02, decay: false, release: 0.05, vibrato: { rate: 32, depth: 140 } });
            hiss(t, d, { gain: 0.06, bandpass: 3000, q: 2, decay: false });
        }
    },
    fanfare() {
        // Signalruf in Dreiklangtönen
        const n = [[392, 0, 0.18], [523.25, 0.2, 0.18], [659.25, 0.4, 0.18], [783.99, 0.6, 0.7], [659.25, 1.35, 0.18], [783.99, 1.55, 1]];
        n.forEach(([f, t, d]) => {
            tone(f, t, d, { type: 'sawtooth', gain: 0.22, attack: 0.03, decay: false, release: 0.06, lowpass: 2400 });
            tone(f * 2, t, d, { type: 'square', gain: 0.04, attack: 0.03, decay: false, release: 0.06, lowpass: 3000 });
        });
    },
    drumroll() {
        for (let i = 0; i < 48; i++) hiss(i * 0.04, 0.05, { gain: 0.05 + i * 0.004, bandpass: 1800, q: 0.8 });
        hiss(1.95, 0.9, { gain: 0.5, bandpass: 900, q: 0.5 });
        tone(70, 1.95, 0.6, { gain: 0.6, freqEnd: 45 });
    },
    ship() {
        // Tiefes Typhon: zwei Stöße, Grundton mit Quinte, leicht ansteigend beim Einsetzen
        for (const [t, d] of [[0, 2.2], [2.6, 2.6]]) {
            for (const [f, g] of [[65, 0.7], [98, 0.45], [130, 0.25]]) {
                tone(f * 0.94, t, d, { type: 'sawtooth', gain: g, attack: 0.18, decay: false, release: 0.35, lowpass: 520, q: 2, freqPath: [[0.25, f]] });
            }
            hiss(t, d, { gain: 0.05, bandpass: 400, q: 0.7, decay: false });
        }
    },
    train() {
        // Mehrklang-Horn (drei Töne), zwei Stöße
        for (const [t, d] of [[0, 0.9], [1.15, 1.8]]) {
            for (const f of [277.18, 349.23, 415.3]) {
                tone(f, t, d, { type: 'sawtooth', gain: 0.22, attack: 0.06, decay: false, release: 0.15, lowpass: 1800 });
            }
        }
    },
    airhorn() {
        for (const [t, d] of [[0, 0.35], [0.45, 0.35], [0.9, 1.3]]) {
            for (const f of [440, 554.37, 659.25]) {
                tone(f, t, d, { type: 'sawtooth', gain: 0.25, attack: 0.01, decay: false, release: 0.05, lowpass: 3500, vibrato: { rate: 6, depth: 4 } });
            }
        }
    },
    siren() {
        // Auf- und abschwellend, dreimal
        const path = [];
        for (let i = 0; i < 3; i++) path.push([i * 1.4 + 0.7, 1300], [i * 1.4 + 1.4, 600]);
        tone(600, 0, 4.2, { type: 'sawtooth', gain: 0.45, attack: 0.05, decay: false, release: 0.2, lowpass: 2800, freqPath: path });
    },
    alarm() {
        // Schneller Zweiton-Alarm
        for (let i = 0; i < 8; i++) {
            tone(i % 2 ? 784 : 988, i * 0.25, 0.24, { type: 'square', gain: 0.2, attack: 0.005, decay: false, release: 0.01, lowpass: 3000 });
        }
    },
    tick() {
        tone(1200, 0, 0.05, { type: 'square', gain: 0.05, decay: false, release: 0.01 });
    },
};

export function playSound(name = 'gong') {
    try {
        SYNTHS[name]?.();
    } catch {
        // Audio nicht verfügbar – stillschweigend ignorieren
    }
}

/** Gemeinsamer Audio-Kontext und Ausgang (z. B. für das Metronom). */
export function audioOut() {
    const a = audio();
    return { ctx: a, out: master };
}

/** Audio-Kontext bei der ersten Nutzerinteraktion freischalten (Safari/iPad). */
export function unlockAudio() {
    const unlock = () => { try { audio(); } catch { /* egal */ } };
    window.addEventListener('pointerdown', unlock, { once: true, capture: true });
    window.addEventListener('keydown', unlock, { once: true, capture: true });
}
