// Helfersystem: Kacheln für jedes Kind (Vornamen) oder jede Gruppe mit Status
// „arbeitet / braucht Hilfe / fertig / kann helfen“. Antippen an der Tafel schaltet weiter.
// Optional (Einstellung „devices“, Standard aus): „Für iPads öffnen“ zeigt QR-Code und Code (/v/123456),
// dann schalten die Kinder ihren Status selbst um.
// Ohne Sitzung bleibt alles im Browser der Tafel; mit Sitzung liegt nur Kachel → Status kurz auf dem Server.

import { api } from '../core/api.js';
import { el, icon, toast, promptDialog, confirmDialog } from '../core/ui.js';
import { playSound } from '../core/sound.js';
import { HELPER_STATUSES, bestGrid, nextStatus, statusInfo } from '../core/helper-status.js';
import { classListField, namesFor, onClassListsChanged } from './common.js';
import { qrSvg } from './qr.js';

const POLL_MS = 2000;
const MAX_TILES = 40;
const MAX_GROUPS = 12;
const COMPACT_BELOW = 64; // Kachelbreite in px, ab der die kompakte Ansicht greift
const formatCode = (c) => `${c.slice(0, 3)} ${c.slice(3)}`;

export default {
    type: 'helpers',
    label: 'Helfersystem',
    icon: 'hand-helping',
    size: { w: 56, h: 60 },
    defaults: () => ({ mode: 'names', listId: null, names: '', groupCount: 6, sound: true, devices: false }),

    render(body, config, ctx) {
        let cfg = config;
        let names = [];
        let board = null; // Stand vom Server (nur beim Präsentieren)
        let local = new Map(); // id → { status, name } ohne Sitzung
        let busy = false;
        let renaming = false;
        let joinShown = true;
        let pollTimer = 0;
        let syncTimer = 0;
        let lastStatuses = null;

        const summary = el('div', { class: 'hs-summary', 'aria-live': 'polite' });
        const grid = el('div', { class: 'hs-grid' });
        const compact = el('div', { class: 'hs-compact', hidden: true });
        const join = el('div', { class: 'hs-join', hidden: true });
        const controls = el('div', { class: 'w-controls hs-controls' });
        const stageArea = el('div', { class: 'hs-area' }, grid, compact, join);
        body.append(el('div', { class: 'hs' }, summary, stageArea, controls));

        const isOpen = () => board?.status === 'open';
        const live = () => !ctx.editing && !!ctx.screenId;

        /** Kacheln, wie sie gerade angezeigt werden: [{ id, label, name, status }] */
        function tiles() {
            if (isOpen()) return board.tiles;
            const list = cfg.mode === 'groups'
                ? Array.from({ length: Math.max(1, Math.min(MAX_GROUPS, Number(cfg.groupCount) || 6)) }, (_, i) => ({ id: `g${i + 1}`, label: `Gruppe ${i + 1}` }))
                : names.slice(0, MAX_TILES).map((label, i) => ({ id: `l${i}`, label }));
            return list.map((t) => ({ ...t, name: local.get(t.id)?.name ?? null, status: local.get(t.id)?.status ?? 'work' }));
        }

        // ------------------------------------------------ Server
        async function call(path, payload, method = 'post') {
            if (busy) return false;
            busy = true;
            try {
                board = await api[method](path, payload);
                return true;
            } catch (err) {
                toast(err.message, 'error');
                return false;
            } finally {
                busy = false;
            }
        }

        async function ensure() {
            if (!live()) return;
            try {
                board = await api.post('/api/helpers', { screen_id: ctx.screenId, widget_uid: ctx.uid });
                draw();
            } catch {
                // offline: dann eben nur an der Tafel
            }
        }

        const tilePayload = () => ({ mode: cfg.mode === 'groups' ? 'groups' : 'names', names, count: Number(cfg.groupCount) || 6 });

        async function refresh() {
            if (!isOpen() || busy || !visible()) return;
            try {
                const res = await api.get(`/api/helpers/${board.id}?since=${encodeURIComponent(board.version)}`);
                if (!res.unchanged) {
                    const last = board.tiles;
                    board = res;
                    if (!isOpen()) adopt(last); // Sitzung serverseitig abgelaufen: Stand behalten
                    draw();
                }
            } catch {
                // Netz kurz weg – nächster Takt
            }
        }

        function visible() {
            if (!body.isConnected || document.visibilityState !== 'visible') return false;
            const stageEl = body.closest('.present-stage');
            return !stageEl || stageEl.classList.contains('is-active');
        }

        // ------------------------------------------------ Aktionen
        async function tap(t) {
            if (renaming) {
                if (cfg.mode === 'groups') rename(t); else releaseTile(t);
                return;
            }
            const status = nextStatus(t.status);
            if (isOpen()) {
                t.status = status; // sofort zeigen, der Server bestätigt
                draw();
                if (await call(`/api/helpers/${board.id}/status`, { tile: t.id, status })) draw();
                return;
            }
            local.set(t.id, { ...local.get(t.id), status });
            draw();
        }

        async function rename(t) {
            const name = await promptDialog('Gruppenname', { value: t.name ?? '', label: `Name für ${t.label} (leer = „${t.label}“)`, maxlength: 20, okLabel: 'Übernehmen' });
            if (name === null) return;
            if (isOpen()) {
                if (await call(`/api/helpers/${board.id}/name`, { tile: t.id, name })) draw();
                return;
            }
            local.set(t.id, { ...local.get(t.id), name: name.trim().slice(0, 20) || null });
            draw();
        }

        /** Vornamen: Kachel für ein anderes iPad freigeben (falsches Kind getippt, Gerät gewechselt). */
        async function releaseTile(t) {
            if (!isOpen() || !t.devices) { toast(`„${t.label}“ ist auf keinem iPad gewählt.`); return; }
            if (!await confirmDialog(`„${t.label}“ freigeben? Das iPad, auf dem der Name gewählt ist, muss dann neu wählen.`, { okLabel: 'Freigeben' })) return;
            if (await call(`/api/helpers/${board.id}/release`, { tile: t.id })) draw();
        }

        async function openSession() {
            if (!board) await ensure();
            if (!board) { toast('Keine Verbindung zum Server.', 'error'); return; }
            if (await call(`/api/helpers/${board.id}/open`, tilePayload())) {
                joinShown = true;
                lastStatuses = null;
                draw();
            }
        }

        async function closeSession() {
            const last = board.tiles;
            if (await call(`/api/helpers/${board.id}/close`, {})) {
                renaming = cfg.mode === 'groups' && renaming;
                adopt(last);
                draw();
            }
        }

        /**
         * Letzten Stand der iPad-Sitzung an der Tafel weiterzeigen (nur im Browser; auf dem Server ist er gelöscht).
         * Vornamen: Kacheln der Reihe nach den Namen der Liste zuordnen, Gruppen: gleiche Kennung g1 … gN.
         */
        function adopt(serverTiles) {
            local = new Map();
            const used = new Set();
            for (const t of serverTiles ?? []) {
                let id = t.id;
                if (!id.startsWith('g')) {
                    const i = names.findIndex((n, k) => n === t.label && !used.has(k));
                    if (i < 0) continue;
                    used.add(i);
                    id = `l${i}`;
                }
                local.set(id, { status: t.status, name: t.name ?? null });
            }
            lastStatuses = null; // kein Klang beim Übernehmen
        }

        async function resetAll() {
            if (isOpen()) { if (await call(`/api/helpers/${board.id}/reset`, {})) draw(); return; }
            for (const [id, v] of local) local.set(id, { ...v, status: 'work' });
            draw();
        }

        // ------------------------------------------------ Darstellung
        function chimeOnHelp(list) {
            const now = new Map(list.map((t) => [t.id, t.status]));
            if (lastStatuses && cfg.sound && list.some((t) => t.status === 'help' && lastStatuses.get(t.id) !== 'help')) playSound('chime');
            lastStatuses = now;
        }

        function draw() {
            const list = tiles();
            chimeOnHelp(list);
            drawSummary(list);
            drawTiles(list);
            drawJoin();
            drawControls();
            layout();
        }

        function drawSummary(list) {
            if (list.length === 0) { summary.replaceChildren(); return; }
            const counts = HELPER_STATUSES.map((s) => ({ s, n: list.filter((t) => t.status === s.value).length }));
            summary.replaceChildren(...counts.filter(({ s, n }) => n > 0 && s.value !== 'work').map(({ s, n }) =>
                el('span', { class: `hs-chip hs-${s.value}` }, icon(s.icon), el('span', {}, s.count(n)))));
            if (!summary.childElementCount) summary.append(el('span', { class: 'hs-chip hs-work' }, icon('pencil'), el('span', {}, 'Alle arbeiten')));
        }

        function tileNode(t) {
            const s = statusInfo(t.status);
            const label = t.name || t.label;
            const b = el('button', {
                type: 'button', class: `hs-tile hs-${s.value} no-drag`,
                'aria-label': `${label}: ${s.board}${t.devices ? ' (auf iPad gewählt)' : ''}${renaming ? (cfg.mode === 'groups' ? ' – Namen ändern' : ' – freigeben') : ''}`,
            },
            el('span', { class: 'hs-name' }, label),
            el('span', { class: 'hs-state' }, icon(s.icon), el('span', {}, s.board)),
            t.devices ? el('span', { class: 'hs-device', title: 'Auf einem iPad gewählt' }, icon('tablet'), cfg.mode === 'groups' && t.devices > 1 ? String(t.devices) : null) : null);
            b.addEventListener('click', () => tap(t));
            return b;
        }

        function drawTiles(list) {
            if (list.length === 0) {
                grid.replaceChildren(el('div', { class: 'rn-empty' }, ctx.editing ? 'Wähle in den Einstellungen eine Klassenliste oder Gruppen.' : 'Keine Namen'));
                compact.replaceChildren();
                return;
            }
            grid.replaceChildren(...list.map(tileNode));
            // Kompakt: nur wer nicht „arbeitet“, nach Status gruppiert
            compact.replaceChildren(...HELPER_STATUSES.filter((s) => s.value !== 'work').map((s) => {
                const who = list.filter((t) => t.status === s.value);
                return el('div', { class: `hs-col hs-${s.value}` },
                    el('div', { class: 'hs-col-head' }, icon(s.icon), el('span', {}, s.count(who.length))),
                    el('div', { class: 'hs-col-list' }, ...who.map((t) => {
                        const b = el('button', { type: 'button', class: 'hs-pill no-drag' }, t.name || t.label);
                        b.addEventListener('click', () => tap(t));
                        return b;
                    })));
            }));
        }

        function drawJoin() {
            join.hidden = !(isOpen() && joinShown && board.code);
            if (join.hidden) { join.replaceChildren(); delete join.dataset.code; return; }
            if (join.dataset.code === board.code) return;
            join.dataset.code = board.code;
            join.replaceChildren(
                el('div', { class: 'poll-qr' }, qrSvg(`${location.origin}/v/${board.code}`)),
                el('div', { class: 'poll-join-text' }, el('span', {}, `${location.host}/v`), el('strong', { class: 'poll-code' }, formatCode(board.code))));
        }

        /** Knopf mit Symbol und kurzer Beschriftung (die bei schmalem Widget ausgeblendet wird). */
        function btn(ic, text, fn, cls = '', title = text) {
            const b = el('button', { type: 'button', class: `w-btn ${cls}`, title, 'aria-label': title }, icon(ic), el('span', { class: 'hs-btn-text' }, text));
            b.addEventListener('click', fn);
            return b;
        }

        function drawControls() {
            if (cfg.mode !== 'groups' && !isOpen()) renaming = false; // Freigeben gibt es nur mit iPads
            const items = [];
            const toggleEdit = () => { renaming = !renaming; draw(); };
            if (isOpen()) {
                items.push(btn('square', 'iPads beenden', closeSession, 'w-btn-primary', 'iPads beenden (löscht alle Angaben auf dem Server)'));
                // QR-Code nur ausblenden – die iPads bleiben verbunden
                items.push(joinShown
                    ? btn('eye-off', 'QR-Code ausblenden', () => { joinShown = false; draw(); }, '', 'QR-Code ausblenden (iPads bleiben verbunden)')
                    : btn('qr-code', 'QR-Code zeigen', () => { joinShown = true; draw(); }));
            } else if (live() && cfg.devices) {
                items.push(btn('qr-code', 'Für iPads öffnen', openSession, 'w-btn-primary'));
            }
            if (cfg.mode === 'groups') {
                items.push(btn('pencil', renaming ? 'Fertig' : 'Gruppennamen', toggleEdit, renaming ? 'is-active' : '', renaming ? 'Namen ändern beenden' : 'Gruppennamen ändern'));
            } else if (isOpen()) {
                items.push(btn('lock-open', renaming ? 'Fertig' : 'Namen freigeben', toggleEdit, renaming ? 'is-active' : '', renaming ? 'Freigeben beenden' : 'Namen für ein anderes iPad freigeben'));
            }
            items.push(btn('rotate-ccw', 'Zurücksetzen', resetAll, '', 'Alle auf „arbeitet“'));
            controls.replaceChildren(...items);
            body.classList.toggle('is-renaming', renaming);
        }

        /** Spalten so wählen, dass die Kacheln möglichst groß werden; zu klein → kompakte Ansicht. */
        function layout() {
            const n = grid.querySelectorAll('.hs-tile').length;
            // QR-Code steht neben den Kacheln: dessen Breite abziehen
            const gap = parseFloat(getComputedStyle(stageArea).columnGap) || 0;
            const w = stageArea.clientWidth - (join.hidden ? 0 : join.offsetWidth + gap);
            const h = stageArea.clientHeight;
            if (!n || !w || !h) return;
            const g = bestGrid(n, w, h);
            const small = g.size < COMPACT_BELOW;
            grid.hidden = small;
            compact.hidden = !small;
            grid.style.gridTemplateColumns = `repeat(${g.cols}, minmax(0, 1fr))`;
            grid.style.gridTemplateRows = `repeat(${g.rows}, minmax(0, 1fr))`;
            grid.style.setProperty('--hs-size', `${Math.round(g.size)}px`);
        }
        const ro = new ResizeObserver(() => layout());
        ro.observe(stageArea);
        ro.observe(join);

        // ------------------------------------------------ Laden
        async function load() {
            names = cfg.mode === 'groups' ? [] : (await namesFor(cfg)).slice(0, MAX_TILES);
            draw();
        }

        /** Liste/Gruppenzahl geändert, während die iPads verbunden sind. */
        function syncTiles() {
            clearTimeout(syncTimer);
            if (!isOpen()) return;
            syncTimer = setTimeout(async () => {
                if (await call(`/api/helpers/${board.id}/tiles`, tilePayload())) draw();
            }, 600);
        }

        const off = onClassListsChanged(load);
        load().then(ensure);
        pollTimer = setInterval(refresh, POLL_MS);

        return {
            async update(c) {
                cfg = c;
                await load();
                syncTiles();
            },
            destroy() {
                clearInterval(pollTimer);
                clearTimeout(syncTimer);
                ro.disconnect();
                off();
            },
        };
    },

    settings: () => [
        { key: 'mode', label: 'Kacheln', type: 'segmented', options: [{ value: 'names', label: 'Einzelne (Vornamen)' }, { value: 'groups', label: 'Gruppen' }] },
        { ...classListField(), showIf: (c) => c.mode !== 'groups' },
        { key: 'groupCount', label: 'Anzahl Gruppen', type: 'number', min: 2, max: MAX_GROUPS, showIf: (c) => c.mode === 'groups' },
        { type: 'hint', showIf: (c) => c.mode === 'groups', text: 'Die Gruppen geben sich am iPad selbst einen Namen (höchstens 20 Zeichen). An der Tafel änderst du ihn mit dem Stift-Knopf.' },
        { key: 'sound', label: 'Leiser Klang, wenn jemand Hilfe braucht', type: 'checkbox' },
        { type: 'hint', text: 'An der Tafel: Kachel antippen schaltet weiter (arbeitet → braucht Hilfe → fertig → kann helfen).' },
        { key: 'devices', label: 'Schüler-iPads erlauben (Knopf „Für iPads öffnen“)', type: 'checkbox' },
        {
            type: 'hint', showIf: (c) => !!c.devices,
            text: 'Beim Präsentieren zeigt „Für iPads öffnen“ einen QR-Code. Die Kinder wählen ihren Namen (ein Name pro iPad) und schalten selbst um. Wer den Code hat, sieht die Namen, aber nicht den Status der anderen. Beim Beenden, spätestens nach 4 Stunden, wird auf dem Server alles gelöscht; an der Tafel bleibt der letzte Stand stehen.',
        },
        { type: 'hint', showIf: (c) => !c.devices, text: 'Ohne Schüler-iPads bleibt alles im Browser der Tafel; es wird nichts an den Server geschickt.' },
    ],

    thumb(c, r, config) {
        const n = config.mode === 'groups' ? Math.min(12, Number(config.groupCount) || 6) : 12;
        const g = bestGrid(n, r.w * 0.9, r.h * 0.8);
        const tw = (r.w * 0.9) / g.cols;
        const th = (r.h * 0.8) / g.rows;
        for (let i = 0; i < n; i++) {
            c.fillStyle = HELPER_STATUSES[[0, 1, 0, 2, 3, 0, 2][i % 7]].color;
            c.fillRect(r.x + r.w * 0.05 + (i % g.cols) * tw + tw * 0.06, r.y + r.h * 0.12 + Math.floor(i / g.cols) * th + th * 0.08, tw * 0.88, th * 0.84);
        }
    },
};
