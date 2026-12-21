// Status des Helfersystems – gemeinsam für Tafel-Widget und Schülerseite (gleiche Werte wie HelperService::STATUSES).

export const HELPER_STATUSES = [
    { value: 'work', icon: 'pencil', color: '#607d8b', board: 'arbeitet', count: (n) => `${n} ${n === 1 ? 'arbeitet' : 'arbeiten'}`, me: 'Ich arbeite', we: 'Wir arbeiten' },
    { value: 'help', icon: 'hand', color: '#d32f2f', board: 'braucht Hilfe', count: (n) => `${n} ${n === 1 ? 'braucht' : 'brauchen'} Hilfe`, me: 'Ich brauche Hilfe', we: 'Wir brauchen Hilfe' },
    { value: 'done', icon: 'circle-check', color: '#2e7d32', board: 'fertig', count: (n) => `${n} fertig`, me: 'Ich bin fertig', we: 'Wir sind fertig' },
    { value: 'helper', icon: 'hand-helping', color: '#1565c0', board: 'kann helfen', count: (n) => `${n} ${n === 1 ? 'kann' : 'können'} helfen`, me: 'Ich kann helfen', we: 'Wir können helfen' },
];

export const statusInfo = (value) => HELPER_STATUSES.find((s) => s.value === value) ?? HELPER_STATUSES[0];

/** Nächster Status beim Antippen an der Tafel. */
export function nextStatus(value) {
    const i = HELPER_STATUSES.findIndex((s) => s.value === value);
    return HELPER_STATUSES[(i + 1) % HELPER_STATUSES.length].value;
}

/**
 * Raster für n Kacheln in einer Fläche w × h: Spaltenzahl, bei der die Kacheln am größten werden
 * (Kacheln ungefähr im Seitenverhältnis 3 : 2).
 */
export function bestGrid(n, w, h, ratio = 1.5) {
    if (n <= 0 || w <= 0 || h <= 0) return { cols: 1, rows: 1, size: 0 };
    let best = { cols: 1, rows: n, size: 0 };
    for (let cols = 1; cols <= n; cols++) {
        const rows = Math.ceil(n / cols);
        const tw = w / cols;
        const th = h / rows;
        // nutzbare Kachelbreite, wenn das Seitenverhältnis eingehalten wird
        const size = Math.min(tw, th * ratio);
        if (size > best.size) best = { cols, rows, size };
    }
    return best;
}
