// Abstimmung: am Display antippen oder per QR-Code/Join-Code am eigenen Gerät (/v/123456).
// Die Fragen liegen im Widget; beim Anzeigen werden sie an den Server gespiegelt (POST /api/polls).
// Ergebnisse kommen per Polling alle 2 s, aber nur geändert (since=Version).
// Tafel-Modus (Grundschule): große Knöpfe, Haken nach jedem Tipp, Ergebnis erst nach dem Beenden.

import { api } from '../core/api.js';
import { el, icon, toast, confirmDialog } from '../core/ui.js';
import { qrSvg } from './qr.js';
import { formatDuration, parseDuration } from './common.js';
import { playSound } from '../core/sound.js';

export const POLL_TYPES = [
    { value: 'mc', label: 'Multiple Choice', icon: 'list-checks' },
    { value: 'tf', label: 'Wahr/Falsch', icon: 'thumbs-up' },
    { value: 'smiley', label: 'Smileys', icon: 'smile' },
    { value: 'scale', label: 'Skala 1–10', icon: 'sliders-horizontal' },
    { value: 'words', label: 'Wortwolke', icon: 'cloud' },
    { value: 'open', label: 'Offene Frage', icon: 'message-square-text' },
];
const FACE_ICONS = { 3: ['frown', 'meh', 'smile'], 5: ['angry', 'frown', 'meh', 'smile', 'laugh'] };
const TF_ICONS = ['thumbs-up', 'thumbs-down'];
const POLL_MS = 2000;
const TAP_LOCK_MS = 500;
const BOARD_THANKS_MS = 1500; // so lange steht der Haken im Tafel-Modus
const REVEAL_MS = 2500;

const newId = () => 'q' + Math.random().toString(36).slice(2, 9);

function freshQuestion(type = 'mc') {
    const q = { id: newId(), type, text: '' };
    if (type === 'mc') Object.assign(q, { options: ['', ''], multi: false });
    if (type === 'smiley') q.faces = 5;
    if (type === 'scale') Object.assign(q, { minLabel: '', maxLabel: '' });
    return q;
}

function labelsFor(q) {
    if (q.type === 'mc') return (q.options ?? []).filter((o) => o.trim() !== '');
    if (q.type === 'tf') return ['Wahr', 'Falsch'];
    if (q.type === 'smiley') return q.faces === 3 ? ['Schlecht', 'Geht so', 'Gut'] : ['Sehr schlecht', 'Schlecht', 'Geht so', 'Gut', 'Sehr gut'];
    return [];
}

function iconsFor(q) {
    if (q.type === 'smiley') return FACE_ICONS[q.faces === 3 ? 3 : 5];
    if (q.type === 'tf') return TF_ICONS;
    return null;
}

// Farben: bei Smileys und Wahr/Falsch mit Bedeutung (schlecht = rot, gut = grün), sonst reihum
const MOOD_COLORS = { tf: ['c0', 'c3'], 3: ['c3', 'c1', 'c0'], 5: ['c3', 'c6', 'c1', 'c7', 'c0'] };
function colorOf(q, i) {
    if (q?.type === 'tf') return MOOD_COLORS.tf[i];
    if (q?.type === 'smiley') return MOOD_COLORS[q.faces === 3 ? 3 : 5][i];
    return `c${i % 6}`;
}

const typeInfo = (t) => POLL_TYPES.find((x) => x.value === t) ?? POLL_TYPES[0];
const formatCode = (c) => (c ? `${c.slice(0, 3)} ${c.slice(3)}` : '');

export default {
    type: 'poll',
    label: 'Abstimmung',
    icon: 'vote',
    size: { w: 56, h: 64 },
    defaults: () => ({
        questions: [{ id: newId(), type: 'mc', text: 'Wie gut hast du das Thema verstanden?', options: ['Gut', 'Teilweise', 'Noch gar nicht'], multi: false }],
        showQr: true,
        displayVoting: true,
        showPercent: true,
        moderate: false,
        keepResults: false,
        boardMode: false,
        boardGate: false,
        boardSound: true,
    }),

    render(body, config, ctx) {
        let cfg = config;
        let poll = null; // Stand vom Server
        let busy = false;
        let syncTimer = 0;
        let pollTimer = 0;
        let tapLocked = false;
        let questionStart = 0; // für Fragen mit Dauer (lokal gemessen)
        let lastCurrent = -1;
        let modOpen = false;
        let lastStatus = null;
        let undoStack = []; // IDs der Tipps am Display zur laufenden Frage (Tafel-Modus)
        let thanksTimer = 0;
        let revealTimer = 0;

        const qNum = el('span', { class: 'poll-num' });
        const status = el('span', { class: 'poll-status' });
        const qText = el('div', { class: 'poll-question' });
        const results = el('div', { class: 'poll-results' });
        const join = el('div', { class: 'poll-join' });
        const tap = el('div', { class: 'poll-tap' });
        const controls = el('div', { class: 'w-controls poll-controls' });
        const mod = el('div', { class: 'poll-mod', hidden: '' });
        const thanks = el('div', { class: 'poll-thanks', hidden: '', 'aria-live': 'polite' });
        const root = el('div', { class: 'poll' },
            el('div', { class: 'poll-head' }, qNum, status),
            qText,
            el('div', { class: 'poll-main' }, results, join),
            tap, controls, mod, thanks);
        body.append(root);

        const questions = () => cfg.questions ?? [];
        const current = () => questions()[poll?.current ?? 0] ?? questions()[0];
        const isOpen = () => poll?.status === 'open';
        const board = () => !!cfg.boardMode;
        const tappable = (q) => !!q && (labelsFor(q).length > 0 || q.type === 'scale');
        const sound = (name) => { if (board() && cfg.boardSound) playSound(name); };

        // ------------------------------------------------ Server
        async function sync() {
            if (!ctx.screenId) return;
            try {
                poll = await api.post('/api/polls', {
                    screen_id: ctx.screenId,
                    widget_uid: ctx.uid,
                    questions: questions(),
                    settings: { moderate: !!cfg.moderate, keepResults: !!cfg.keepResults },
                });
                draw();
            } catch (err) {
                drawError(err.message);
            }
        }

        async function command(path, payload = {}, method = 'post') {
            if (!poll || busy) return;
            busy = true;
            try {
                poll = await api[method](`/api/polls/${poll.id}/${path}`, payload);
                draw();
            } catch (err) {
                toast(err.message, 'error');
            } finally {
                busy = false;
            }
        }

        async function refresh() {
            if (!poll || busy || !visible()) return;
            try {
                const res = await api.get(`/api/polls/${poll.id}/results?since=${encodeURIComponent(poll.version)}`);
                if (!res.unchanged) { poll = res; draw(); }
                autoAdvance();
            } catch {
                // Netzwerk kurz weg – beim nächsten Takt erneut
            }
        }

        // Nur pollen, wenn das Widget sichtbar ist (nicht auf einem verdeckten Screen beim Präsentieren)
        function visible() {
            if (!body.isConnected || document.visibilityState !== 'visible') return false;
            const stageEl = body.closest('.present-stage');
            return !stageEl || stageEl.classList.contains('is-active');
        }

        // Fragen mit Dauer: nach Ablauf automatisch weiter (letzte Frage → beenden)
        function autoAdvance() {
            if (!isOpen()) return;
            const q = current();
            if (!q?.duration || !questionStart) return;
            if (Date.now() - questionStart < q.duration * 1000) return;
            questionStart = 0;
            if (poll.current < questions().length - 1) command('question', { index: poll.current + 1 });
            else command('close');
        }

        // ------------------------------------------------ Darstellung
        function drawError(msg) {
            results.replaceChildren(el('p', { class: 'poll-empty' }, msg));
        }

        function draw() {
            const q = current();
            const n = questions().length;
            if (poll && poll.current !== lastCurrent) {
                lastCurrent = poll.current;
                questionStart = isOpen() ? Date.now() : 0;
                undoStack = [];
                releaseGate();
            }
            const st0 = poll?.status ?? 'draft';
            if (lastStatus !== null && st0 !== lastStatus) {
                undoStack = [];
                releaseGate();
                // Tafel-Modus: beim Beenden das Ergebnis aufdecken (Balken wachsen)
                if (board() && lastStatus === 'open' && st0 === 'closed') {
                    root.classList.add('is-reveal');
                    sound('fanfare');
                    clearTimeout(revealTimer);
                    revealTimer = setTimeout(() => root.classList.remove('is-reveal'), REVEAL_MS);
                }
            }
            lastStatus = st0;
            if (isOpen() && !questionStart) questionStart = Date.now();

            qNum.replaceChildren(icon(typeInfo(q?.type).icon), el('span', {}, n > 1 ? `Frage ${(poll?.current ?? 0) + 1} von ${n}` : typeInfo(q?.type).label));
            const st = poll?.status ?? 'draft';
            status.textContent = { draft: 'Noch nicht gestartet', open: 'Läuft', closed: 'Beendet' }[st];
            status.className = `poll-status is-${st}`;
            qText.textContent = q?.text || 'Frage eingeben …';
            qText.classList.toggle('is-placeholder', !q?.text);
            root.classList.toggle('is-open', isOpen());
            root.classList.toggle('is-board', board());

            drawResults(q);
            drawJoin();
            drawTap(q);
            drawControls(q);
            drawModeration(q);
        }

        function drawResults(q) {
            if (!q) { results.replaceChildren(el('p', { class: 'poll-empty' }, 'Lege in den Einstellungen eine Frage an.')); return; }
            const r = poll?.results;
            if (!poll || poll.status === 'draft') {
                results.replaceChildren(previewOf(q));
                return;
            }
            if (board() && isOpen()) {
                const n = r?.total ?? 0;
                results.replaceChildren(el('div', { class: 'poll-hidden poll-board-count' },
                    el('div', { class: 'poll-big' }, String(n)),
                    el('div', {}, n === 1 ? 'Kind hat abgestimmt' : 'Kinder haben abgestimmt'),
                    tappable(q) ? el('div', { class: 'poll-sub' }, icon('party-popper'), 'Das Ergebnis kommt am Ende') : null));
                return;
            }
            if (!poll.resultsVisible && !(board() && poll.status === 'closed')) {
                results.replaceChildren(el('div', { class: 'poll-hidden' },
                    el('div', { class: 'poll-big' }, String(r?.total ?? 0)),
                    el('div', {}, (r?.total ?? 0) === 1 ? 'Antwort' : 'Antworten'),
                    el('div', { class: 'poll-sub' }, icon('eye-off'), 'Ergebnisse verborgen')));
                return;
            }
            if (!r || r.total === 0) {
                results.replaceChildren(el('p', { class: 'poll-empty' }, isOpen() ? 'Noch keine Antworten – scanne den QR-Code oder tippe unten.' : 'Keine Antworten.'));
                return;
            }
            if (r.kind === 'counts') results.replaceChildren(bars(q, r));
            else if (r.kind === 'scale') results.replaceChildren(scale(r));
            else if (r.kind === 'words') results.replaceChildren(cloud(r));
            else if (r.kind === 'open') results.replaceChildren(cards(r));
        }

        function bars(q, r) {
            const max = Math.max(1, ...r.counts);
            const sum = r.counts.reduce((a, b) => a + b, 0) || 1;
            const icons = iconsFor(q);
            return el('div', { class: 'poll-bars' }, ...r.labels.map((label, i) => {
                const fill = el('div', { class: 'poll-bar-fill' });
                fill.style.width = `${(r.counts[i] / max) * 100}%`;
                const value = cfg.showPercent ? `${Math.round((r.counts[i] / sum) * 100)} %` : String(r.counts[i]);
                return el('div', { class: `poll-bar ${colorOf(q, i)}` },
                    el('div', { class: 'poll-bar-label' }, icons ? icon(icons[i]) : null, el('span', {}, label)),
                    el('div', { class: 'poll-bar-track' }, fill),
                    el('div', { class: 'poll-bar-value' }, value));
            }), el('div', { class: 'poll-total' }, `${r.total} ${r.total === 1 ? 'Antwort' : 'Antworten'}`));
        }

        function scale(r) {
            const max = Math.max(1, ...r.counts);
            const q = current();
            return el('div', { class: 'poll-scale' },
                el('div', { class: 'poll-mean' }, el('span', {}, 'Mittelwert'), el('strong', {}, String(r.mean ?? '–').replace('.', ','))),
                el('div', { class: 'poll-hist' }, ...r.counts.map((c, i) => {
                    const col = el('div', { class: 'poll-col-fill' });
                    col.style.height = `${(c / max) * 100}%`;
                    return el('div', { class: 'poll-col' }, el('span', { class: 'poll-col-n' }, c ? String(c) : ''), el('div', { class: 'poll-col-track' }, col), el('span', {}, String(i + 1)));
                })),
                (q?.minLabel || q?.maxLabel) ? el('div', { class: 'poll-scale-labels' }, el('span', {}, q.minLabel ?? ''), el('span', {}, q.maxLabel ?? '')) : null,
                el('div', { class: 'poll-total' }, `${r.total} ${r.total === 1 ? 'Antwort' : 'Antworten'}`));
        }

        function cloud(r) {
            if (!r.words.length) return el('p', { class: 'poll-empty' }, r.pending ? `${r.pending} Wörter warten auf Freigabe.` : 'Noch keine Wörter.');
            const max = Math.max(...r.words.map((w) => w.count));
            const min = Math.min(...r.words.map((w) => w.count));
            // Häufigste Wörter in die Mitte: abwechselnd links/rechts einsortieren
            const order = [];
            r.words.forEach((w, i) => (i % 2 ? order.push(w) : order.unshift(w)));
            return el('div', { class: 'poll-cloud' }, ...order.map((w, i) => {
                const t = max === min ? 0.5 : (w.count - min) / (max - min);
                const span = el('span', { class: `poll-word c${i % 6}`, title: `${w.count}×` }, w.text);
                span.style.fontSize = `${1 + t * 2.4}em`;
                return span;
            }));
        }

        function cards(r) {
            if (!r.cards.length) return el('p', { class: 'poll-empty' }, r.pending ? `${r.pending} Antworten warten auf Freigabe.` : 'Noch keine Antworten.');
            return el('div', { class: 'poll-cards' }, ...r.cards.map((c) => {
                const hide = el('button', { type: 'button', class: 'poll-card-hide', title: 'Ausblenden', 'aria-label': 'Antwort ausblenden' }, icon('eye-off'));
                hide.addEventListener('click', () => command(`entries/${c.id}`, { hidden: true }, 'patch'));
                return el('div', { class: 'poll-card' }, el('p', {}, c.text), hide);
            }));
        }

        function previewOf(q) {
            const labels = labelsFor(q);
            const icons = iconsFor(q);
            if (labels.length) {
                return el('div', { class: 'poll-preview' }, ...labels.map((l, i) => el('div', { class: `poll-chip ${colorOf(q, i)}` }, icons ? icon(icons[i]) : null, el('span', {}, l))));
            }
            const hint = { scale: 'Skala von 1 bis 10', words: 'Schüler schicken bis zu 3 Wörter', open: 'Schüler schreiben eine kurze Antwort' }[q.type];
            return el('div', { class: 'poll-preview' }, el('div', { class: 'poll-chip' }, icon(typeInfo(q.type).icon), el('span', {}, hint)));
        }

        function drawJoin() {
            // Im Tafel-Modus kein QR-Code – außer bei Textfragen, die gehen nur über Geräte
            join.hidden = !(isOpen() && cfg.showQr && poll.code && !(board() && tappable(current())));
            if (join.hidden) { join.replaceChildren(); delete join.dataset.code; return; }
            if (join.dataset.code === poll.code) return; // QR nur neu zeichnen, wenn sich der Code ändert
            join.dataset.code = poll.code;
            const url = `${location.origin}/v/${poll.code}`;
            join.replaceChildren(
                el('div', { class: 'poll-qr' }, qrSvg(url)),
                el('div', { class: 'poll-join-text' },
                    el('span', {}, `${location.host}/v`),
                    el('strong', { class: 'poll-code' }, formatCode(poll.code))));
        }

        function drawTap(q) {
            const labels = q ? labelsFor(q) : [];
            const can = isOpen() && (cfg.displayVoting || board()) && tappable(q);
            tap.hidden = !can;
            if (!can) { tap.replaceChildren(); delete tap.dataset.key; return; }
            const key = `${poll.current}|${q.type}|${labels.join('|')}`;
            if (tap.dataset.key === key) return;
            tap.dataset.key = key;
            const icons = iconsFor(q);
            const make = (content, answer, cls) => {
                const b = el('button', { type: 'button', class: `poll-tap-btn ${cls}` }, ...content);
                b.addEventListener('click', () => tapVote(answer, b));
                return b;
            };
            if (q.type === 'scale') {
                tap.replaceChildren(...Array.from({ length: 10 }, (_, i) => make([String(i + 1)], { value: i + 1 }, 'is-num')));
            } else {
                tap.replaceChildren(...labels.map((l, i) => make([icons ? icon(icons[i]) : null, el('span', {}, l)], q.type === 'mc' ? { choices: [i] } : { choice: i }, colorOf(q, i))));
            }
        }

        async function tapVote(answer, btn) {
            if (tapLocked || !poll) return;
            if (board()) return boardVote(answer, btn);
            tapLocked = true;
            tap.classList.add('is-locked');
            btn.classList.add('is-hit');
            setTimeout(() => { tapLocked = false; tap.classList.remove('is-locked'); btn.classList.remove('is-hit'); }, TAP_LOCK_MS);
            try {
                poll = await api.post(`/api/polls/${poll.id}/display-vote`, { question: poll.current, answer });
                draw();
            } catch (err) {
                toast(err.message, 'error');
            }
        }

        // Tafel-Modus: großer Haken, dann (optional) warten, bis die Lehrkraft freigibt
        async function boardVote(answer, b) {
            tapLocked = true;
            tap.classList.add('is-locked');
            b.classList.add('is-hit');
            showThanks();
            sound('chime');
            try {
                const res = await api.post(`/api/polls/${poll.id}/display-vote`, { question: poll.current, answer });
                if (res.voteId) undoStack.push(res.voteId);
                poll = res;
                draw();
            } catch (err) {
                toast(err.message, 'error');
                clearTimeout(thanksTimer);
                b.classList.remove('is-hit');
                releaseGate();
                return;
            }
            clearTimeout(thanksTimer);
            thanksTimer = setTimeout(() => {
                b.classList.remove('is-hit');
                if (cfg.boardGate) showGate();
                else releaseGate();
            }, BOARD_THANKS_MS);
        }

        function showThanks() {
            thanks.className = 'poll-thanks is-thanks';
            thanks.replaceChildren(el('div', { class: 'poll-thanks-check' }, icon('check')), el('strong', {}, 'Danke!'));
            thanks.hidden = false;
        }

        function showGate() {
            const next = el('button', { type: 'button', class: 'poll-next' }, icon('hand'), el('span', {}, 'Nächstes Kind'));
            next.addEventListener('click', releaseGate);
            // Vertippt? Zurücknehmen und das Kind gleich noch einmal tippen lassen
            const undo = el('button', { type: 'button', class: 'poll-next is-ghost' }, icon('undo-2'), el('span', {}, 'Nochmal'));
            undo.addEventListener('click', async () => { if (await undoLast()) releaseGate(); });
            thanks.className = 'poll-thanks is-gate';
            thanks.replaceChildren(el('div', { class: 'poll-thanks-check' }, icon('check')), el('span', {}, 'Deine Stimme ist angekommen.'),
                el('div', { class: 'poll-next-row' }, undo, next));
            thanks.hidden = false;
        }

        function releaseGate() {
            clearTimeout(thanksTimer);
            tapLocked = false;
            thanks.hidden = true;
            thanks.replaceChildren();
            tap.classList.remove('is-locked');
        }

        async function undoLast() {
            const id = undoStack.at(-1);
            if (!id || !poll || busy) return false;
            busy = true;
            try {
                poll = await api.post(`/api/polls/${poll.id}/display-vote/${id}/undo`, {});
                undoStack.pop();
                draw();
                toast('Letzter Tipp zurückgenommen.');
                return true;
            } catch (err) {
                undoStack.pop();
                toast(err.message, 'error');
                drawControls(current());
                return false;
            } finally {
                busy = false;
            }
        }

        function btn(ic, label, fn, cls = '') {
            const b = el('button', { type: 'button', class: `w-btn ${cls}`, title: label, 'aria-label': label }, icon(ic));
            b.addEventListener('click', fn);
            return b;
        }

        function drawControls(q) {
            if (!poll) { controls.replaceChildren(); return; }
            const n = questions().length;
            const st = poll.status;
            const items = [];
            if (st === 'open') items.push(btn('square', 'Abstimmung beenden', () => command('close'), 'w-btn-primary'));
            else items.push(btn('play', st === 'closed' ? 'Wieder öffnen' : 'Abstimmung starten', () => command('open'), 'w-btn-primary'));
            if (n > 1) {
                const prev = btn('chevron-left', 'Vorige Frage', () => command('question', { index: poll.current - 1 }));
                const next = btn('chevron-right', 'Nächste Frage', () => command('question', { index: poll.current + 1 }));
                prev.disabled = poll.current <= 0;
                next.disabled = poll.current >= n - 1;
                items.push(prev, next);
            }
            if (board() && st === 'open' && tappable(q)) {
                const u = btn('undo-2', 'Letzten Tipp zurücknehmen', undoLast);
                u.disabled = undoStack.length === 0;
                items.push(u);
            }
            if (st !== 'draft' && !board()) {
                items.push(btn(poll.resultsVisible ? 'eye' : 'eye-off', poll.resultsVisible ? 'Ergebnisse verbergen' : 'Ergebnisse zeigen', () => command('visibility', { visible: !poll.resultsVisible })));
                items.push(btn('rotate-ccw', 'Alle Antworten löschen', async () => {
                    if (await confirmDialog('Alle Antworten dieser Abstimmung löschen und bei Frage 1 neu beginnen?', { okLabel: 'Löschen', danger: true })) command('reset');
                }));
            }
            if (q && (q.type === 'words' || q.type === 'open') && st !== 'draft') {
                const pending = poll.results?.pending ?? 0;
                const m = btn('shield-check', 'Antworten prüfen', () => { modOpen = !modOpen; drawModeration(q); }, pending ? 'has-badge' : '');
                if (pending) m.append(el('span', { class: 'w-badge' }, String(pending)));
                items.push(m);
            }
            controls.replaceChildren(...items);
            // Großer Startknopf, solange noch nicht gestartet
            if (st === 'draft') {
                const start = el('button', { type: 'button', class: 'poll-start' }, icon('play'), el('span', {}, 'Abstimmung starten'));
                start.addEventListener('click', () => command('open'));
                controls.replaceChildren(start);
            }
        }

        function drawModeration(q) {
            const entries = poll?.results?.entries ?? [];
            mod.hidden = !modOpen || !q || !(q.type === 'words' || q.type === 'open');
            if (mod.hidden) return;
            const close = el('button', { type: 'button', class: 'w-btn', 'aria-label': 'Schließen' }, icon('x'));
            close.addEventListener('click', () => { modOpen = false; mod.hidden = true; });
            const list = entries.length ? entries.slice().reverse().map((e) => {
                const state = e.hidden ? 'ausgeblendet' : e.approved ? 'sichtbar' : 'wartet';
                const actions = [];
                if (!e.approved && !e.hidden) actions.push(btn('check', 'Freigeben', () => command(`entries/${e.id}`, { approved: true }, 'patch')));
                actions.push(e.hidden
                    ? btn('eye', 'Wieder einblenden', () => command(`entries/${e.id}`, { hidden: false, approved: true }, 'patch'))
                    : btn('eye-off', 'Ausblenden', () => command(`entries/${e.id}`, { hidden: true }, 'patch')));
                return el('li', { class: `poll-mod-item is-${e.hidden ? 'hidden' : e.approved ? 'ok' : 'pending'}` },
                    el('span', { class: 'poll-mod-text' }, e.text), el('span', { class: 'poll-mod-state' }, state), ...actions);
            }) : [el('li', { class: 'poll-empty' }, 'Noch keine Antworten.')];
            mod.replaceChildren(el('div', { class: 'poll-mod-head' }, el('strong', {}, 'Antworten prüfen'), close), el('ul', {}, ...list));
        }

        draw();
        sync();
        pollTimer = setInterval(refresh, POLL_MS);

        return {
            update(c) {
                cfg = c;
                draw();
                clearTimeout(syncTimer);
                syncTimer = setTimeout(sync, 600);
            },
            destroy() {
                clearInterval(pollTimer);
                clearTimeout(syncTimer);
                clearTimeout(thanksTimer);
                clearTimeout(revealTimer);
            },
        };
    },

    settings: () => [
        { type: 'custom', render: (node, current, set) => questionEditor(node, current, set) },
        { type: 'heading', text: 'Tafel-Modus (Grundschule)' },
        { key: 'boardMode', label: 'Tafel-Modus: Kinder tippen nacheinander an der Tafel', type: 'checkbox' },
        { type: 'hint', text: 'Große Knöpfe, nach jedem Tipp ein großer Haken. Während der Abstimmung steht nur da, wie viele Kinder schon abgestimmt haben; das Ergebnis erscheint beim Beenden. Ein falscher Tipp lässt sich mit dem Pfeil zurücknehmen.', showIf: (c) => !!c.boardMode },
        { key: 'boardGate', label: 'Nach jedem Tipp warten, bis ich „Nächstes Kind“ tippe', type: 'checkbox', showIf: (c) => !!c.boardMode },
        { key: 'boardSound', label: 'Töne (leiser Klang beim Tipp, Fanfare beim Aufdecken)', type: 'checkbox', showIf: (c) => !!c.boardMode },
        { key: 'showQr', label: 'QR-Code und Code anzeigen', type: 'checkbox', showIf: (c) => !c.boardMode },
        { key: 'displayVoting', label: 'Am Display antippen erlauben', type: 'checkbox', showIf: (c) => !c.boardMode },
        { key: 'showPercent', label: 'Prozent statt Anzahl', type: 'checkbox' },
        { key: 'moderate', label: 'Freitexte erst nach Freigabe zeigen', type: 'checkbox' },
        { key: 'keepResults', label: 'Ergebnisse beim Beenden speichern', type: 'checkbox' },
        { type: 'hint', text: 'Die Abstimmung ist anonym: keine Namen, keine IP-Adressen. Einzelne Antworten werden 24 Stunden nach dem Beenden gelöscht; mit „Ergebnisse speichern“ bleiben nur die Summen erhalten.' },
    ],

    thumb(c, r, config) {
        const q = config.questions?.[0];
        const n = Math.max(2, labelsFor(q ?? {}).length || 3);
        const colors = ['#2e7d5b', '#f2b544', '#3a7bd5', '#d9534f', '#8e6bbf', '#20a4a4'];
        c.fillStyle = '#fff';
        c.fillRect(r.x, r.y, r.w, r.h);
        for (let i = 0; i < n; i++) {
            const h = (r.h * 0.7) / n;
            c.fillStyle = colors[i % 6];
            c.fillRect(r.x + r.w * 0.08, r.y + r.h * 0.2 + i * h, r.w * (0.25 + ((i * 37) % 60) / 100), h * 0.6);
        }
    },
};

// ------------------------------------------------ Einstellungen: Fragen bearbeiten

function questionEditor(node, current, set) {
    const list = el('div', { class: 'q-list' });
    const qs = () => structuredClone(current.questions ?? []);
    const commit = (next) => { current.questions = next; set({ questions: next }); };

    function render() {
        const items = qs();
        list.replaceChildren(...items.map((q, i) => card(q, i, items)));
    }

    function card(q, i, items) {
        const save = () => { items[i] = q; commit(items); };
        const typeSel = el('select', { 'aria-label': 'Fragetyp' }, ...POLL_TYPES.map((t) => el('option', { value: t.value }, t.label)));
        typeSel.value = q.type;
        typeSel.addEventListener('change', () => {
            const fresh = freshQuestion(typeSel.value);
            fresh.text = q.text;
            fresh.id = q.id;
            items[i] = fresh;
            commit(items);
            render();
        });
        const text = el('textarea', { rows: '2', maxlength: '300', placeholder: 'Frage, z. B. „Was ist Licht?“' });
        text.value = q.text ?? '';
        text.addEventListener('change', () => { q.text = text.value.trim(); save(); });

        const extra = el('div', { class: 'q-extra' });
        if (q.type === 'mc') {
            const opts = el('div', { class: 'q-options' });
            const drawOpts = () => opts.replaceChildren(...q.options.map((o, k) => {
                const inp = el('input', { type: 'text', maxlength: '100', placeholder: `Antwort ${k + 1}` });
                inp.value = o;
                inp.addEventListener('change', () => { q.options[k] = inp.value.trim(); save(); });
                const del = el('button', { type: 'button', class: 'btn btn-icon btn-sm btn-ghost-danger', 'aria-label': `Antwort ${k + 1} löschen` }, icon('x'));
                del.disabled = q.options.length <= 2;
                del.addEventListener('click', () => { q.options.splice(k, 1); save(); drawOpts(); });
                return el('div', { class: 'q-option' }, el('span', { class: `q-dot c${k % 6}` }), inp, del);
            }));
            drawOpts();
            const add = el('button', { type: 'button', class: 'btn btn-sm' }, icon('plus'), 'Antwort');
            add.addEventListener('click', () => { if (q.options.length < 6) { q.options.push(''); save(); drawOpts(); } });
            const multi = el('input', { type: 'checkbox' });
            multi.checked = !!q.multi;
            multi.addEventListener('change', () => { q.multi = multi.checked; save(); });
            extra.append(opts, el('div', { class: 'q-row' }, add, el('label', { class: 'switch' }, multi, el('span', {}, 'Mehrfachwahl'))));
        } else if (q.type === 'smiley') {
            const faces = el('select', { 'aria-label': 'Anzahl Gesichter' }, el('option', { value: '3' }, '3 Gesichter'), el('option', { value: '5' }, '5 Gesichter'));
            faces.value = String(q.faces ?? 5);
            faces.addEventListener('change', () => { q.faces = Number(faces.value); save(); });
            extra.append(faces);
        } else if (q.type === 'scale') {
            const lo = el('input', { type: 'text', maxlength: '40', placeholder: '1 = …' });
            const hi = el('input', { type: 'text', maxlength: '40', placeholder: '10 = …' });
            lo.value = q.minLabel ?? '';
            hi.value = q.maxLabel ?? '';
            lo.addEventListener('change', () => { q.minLabel = lo.value.trim(); save(); });
            hi.addEventListener('change', () => { q.maxLabel = hi.value.trim(); save(); });
            extra.append(el('div', { class: 'q-row' }, lo, hi));
        } else {
            extra.append(el('p', { class: 'hint' }, q.type === 'words' ? 'Jedes Gerät kann bis zu 3 Wörter (je 25 Zeichen) schicken.' : 'Antworten bis 280 Zeichen; du kannst einzelne ausblenden.'));
        }

        const dur = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'ohne', class: 'q-dur', 'aria-label': 'Dauer der Frage' });
        dur.value = q.duration ? formatDuration(q.duration) : '';
        dur.addEventListener('change', () => { const s = parseDuration(dur.value); q.duration = s > 0 ? s : null; dur.value = q.duration ? formatDuration(q.duration) : ''; save(); });

        const move = (d) => { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; commit(items); render(); };
        const up = el('button', { type: 'button', class: 'btn btn-icon btn-sm', 'aria-label': 'Nach oben' }, icon('chevron-up'));
        const down = el('button', { type: 'button', class: 'btn btn-icon btn-sm', 'aria-label': 'Nach unten' }, icon('chevron-down'));
        const del = el('button', { type: 'button', class: 'btn btn-icon btn-sm btn-ghost-danger', 'aria-label': 'Frage löschen' }, icon('trash-2'));
        up.disabled = i === 0;
        down.disabled = i === items.length - 1;
        up.addEventListener('click', () => move(-1));
        down.addEventListener('click', () => move(1));
        del.addEventListener('click', () => { items.splice(i, 1); commit(items); render(); });

        return el('div', { class: 'step-card q-card' },
            el('div', { class: 'step-row' }, el('span', { class: 'step-num' }, String(i + 1)), typeSel),
            text, extra,
            el('div', { class: 'q-row q-foot' }, el('label', { class: 'q-dur-label' }, icon('timer'), dur), el('span', { class: 'q-spacer' }), up, down, del));
    }

    const add = el('button', { type: 'button', class: 'btn btn-block' }, icon('plus'), 'Frage hinzufügen');
    add.addEventListener('click', () => { const items = qs(); if (items.length >= 20) return; items.push(freshQuestion('mc')); commit(items); render(); });
    render();
    node.append(el('h3', { class: 'panel-sub' }, 'Fragen'),
        el('p', { class: 'hint' }, 'Mehrere Fragen schaltest du am Display mit den Pfeilen weiter; die Geräte der Schüler folgen automatisch. Mit Dauer geht es nach Ablauf von selbst weiter.'),
        list, add);
}
