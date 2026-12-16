// Fetch-Wrapper für die JSON-API: sendet das CSRF-Token und wirft ApiError mit deutscher Meldung.

export class ApiError extends Error {
    constructor(message, status, errors = {}) {
        super(message);
        this.status = status;
        this.errors = errors;
    }
}

function csrfToken() {
    return document.querySelector('meta[name="csrf-token"]')?.content ?? '';
}

export function setCsrfToken(token) {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && token) meta.content = token;
}

/** Nicht mehr angemeldet: Hinweis mit Login-Knopf zeigen (nicht auf den Anmeldeseiten selbst). */
async function sessionLost() {
    const { showSessionLost } = await import('./session-lost.js');
    showSessionLost();
}

/**
 * Offene Seite nach einem Sitzungswechsel (z. B. „Angemeldet bleiben“ oder Anmeldung in einem anderen Tab)
 * mit einem frischen CSRF-Token versorgen. Liefert false, wenn niemand angemeldet ist.
 */
export async function refreshCsrf() {
    try {
        const res = await fetch('/api/auth/csrf', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
        if (!res.ok) return false;
        setCsrfToken((await res.json()).csrf);
        return true;
    } catch {
        return false;
    }
}

async function request(method, url, body, retry = true) {
    const opts = {
        method,
        headers: { Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
        credentials: 'same-origin',
    };
    if (body instanceof FormData) {
        opts.body = body; // multipart, Content-Type setzt der Browser
    } else if (body !== undefined) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(body);
    }
    let res;
    try {
        res = await fetch(url, opts);
    } catch {
        throw new ApiError('Keine Verbindung zum Server. Bitte prüfe das Netzwerk.', 0);
    }
    let data = null;
    try {
        data = await res.json();
    } catch {
        data = null;
    }
    if (!res.ok) {
        const authPage = url.startsWith('/api/auth/');
        // Der Server hat die Anfrage vor jeder Änderung abgelehnt – sie darf gefahrlos wiederholt werden
        if (data?.code === 'csrf' && !authPage) {
            if (retry && await refreshCsrf()) return request(method, url, body, false);
            sessionLost();
            throw new ApiError('Du bist nicht mehr angemeldet.', 401);
        }
        if (data?.code === 'login' && !authPage) sessionLost();
        throw new ApiError(data?.error ?? `Fehler ${res.status}`, res.status, data?.errors ?? {});
    }
    return data;
}

export const api = {
    get: (url) => request('GET', url),
    post: (url, body = {}) => request('POST', url, body),
    put: (url, body = {}) => request('PUT', url, body),
    patch: (url, body = {}) => request('PATCH', url, body),
    del: (url) => request('DELETE', url),
    /** Datei(en) als FormData senden. */
    upload: (url, formData) => request('POST', url, formData),
};
