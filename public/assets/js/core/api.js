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

async function request(method, url, body) {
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
