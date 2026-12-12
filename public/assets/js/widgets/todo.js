// Todo-Liste: Stundenablauf mit Schritten, Dauern und Sozialformen.
// Die Zeitlogik steckt in screen/todo-engine.js. Beim Präsentieren übernimmt die Ablaufsteuerung
// (PlaybackController) die Engine der ersten Todo-Liste des Ablaufs („Taktgeber“); sonst führt das
// Widget seine Engine selbst und merkt sich den Stand im localStorage.

import { el, icon, setIcon } from '../core/ui.js';
import { playSound, SOUNDS, soundOptionNodes } from '../core/sound.js';
import { TodoEngine, TODO_MODES } from '../screen/todo-engine.js';
import { formatDuration, parseDuration, screenScopeField } from './common.js';
import { SYMBOLS, SYMBOL_GROUPS, symbolFor } from './worksymbols.js';
import { provideTodo } from '../screen/todo-link.js';

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
const clockTime = (ts) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Schritte aus der Konfiguration bereinigen (fehlende IDs ergänzen). */
export function normalizeSteps(steps) {
    return (Array.isArray(steps) ? steps : []).map((s) => ({
        id: typeof s.id === 'string' && s.id ? s.id : newId(),
        title: String(s.title ?? ''),
        desc: String(s.desc ?? ''),
        duration: Number.isFinite(s.duration) && s.duration > 0 ? Math.round(s.duration) : null,
        startTime: /^\d{1,2}:\d{2}$/.test(s.startTime ?? '') ? s.startTime : '',
        social: String(s.social ?? ''),
        screenId: Number.isInteger(s.screenId) ? s.screenId : null,
        isBreak: !!s.isBreak,
        warn: !!s.warn,
        sound: String(s.sound ?? ''),
    }));
}

/** Ton für das Ende eines Schritts ('' = Standard der Liste). */
export function stepSound(step, cfg) {
    const s = step?.sound || cfg.sound || 'gong';
    return s === 'none' ? null : s;
}

const EXAMPLE_STEPS = () => normalizeSteps([
    { title: 'Begrüßung', duration: 180, social: 'plenum' },
    { title: 'Einstieg', duration: 600, social: 'plenum' },
    { title: 'Arbeitsphase', duration: 1200, social: 'partner', warn: true },
    { title: 'Ergebnisse sichern', duration: 600, social: 'plenum' },
]);

export default {
    type: 'todo',
    label: 'Todo-Liste',
    icon: 'list-checks',
    size: { w: 30, h: 62 },
    defaults: () => ({ title: 'Stundenablauf', mode: 'auto', lessonMinutes: 45, compact: false, showDesc: true, showEverywhere: false, sound: 'gong', steps: EXAMPLE_STEPS() }),

    render(body, config, ctx) {
        let cfg = { ...config, steps: normalizeSteps(config.steps) };
        let engine = null;
        let detach = null;
        let releaseLink = null; // Anmeldung als Quelle für gekoppelte Widgets
        let own = false; // Engine gehört dem Widget (nicht der Ablaufsteuerung)
        let timer = 0;
        const storeKey = `cn.todo.${ctx.uid}`;

        const title = el('div', { class: 'todo-title' });
        const summary = el('div', { class: 'todo-summary' });
        const bar = el('div', { class: 'todo-progress' }, el('div', { class: 'todo-progress-bar' }));
        const list = el('ol', { class: 'todo-list' });
        const controls = el('div', { class: 'todo-controls w-controls' });
        const root = el('div', { class: 'todo' }, el('div', { class: 'todo-head' }, title, summary), bar, list, controls);
        body.append(root);

        const btn = (ic, label, fn, extra = '') => {
            const b = el('button', { type: 'button', class: `w-btn ${extra}`, title: label, 'aria-label': label }, typeof ic === 'string' && ic.length > 2 ? icon(ic) : ic);
            b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); });
            return b;
        };
        const bPrev = btn('skip-back', 'Vorheriger Schritt', () => engine.prev());
        const bMinus = btn('−1', '1 Minute weniger', () => engine.addTime(-60));
        const bPlay = btn('play', 'Start', () => engine.toggle(), 'w-btn-primary');
        const bPlus = btn('+1', '1 Minute mehr', () => engine.addTime(60));
        const bNext = btn('skip-forward', 'Nächster Schritt', () => engine.next());
        const bReset = btn('rotate-ccw', 'Von vorn', () => engine.reset());
        controls.append(bPrev, bMinus, bPlay, bPlus, bNext, bReset);

        function onEngine(name, d) {
            if (name === 'change') { draw(); return; }
            if (!own || d.catchUp) return; // Töne spielt sonst die Ablaufsteuerung
            if (name === 'step:end') { const s = stepSound(d.step, cfg); if (s) playSound(s); }
            if (name === 'step:warn') playSound('chime');
            if (name === 'list:end') playSound('bell');
        }

        function setupEngine() {
            detach?.();
            if (own) localStorage.setItem(storeKey, JSON.stringify(engine.serialize()));
            const hosted = ctx.env?.playback?.todoEngine?.(ctx.uid, cfg);
            if (hosted) {
                engine = hosted;
                own = false;
            } else {
                let state = null;
                try { state = JSON.parse(localStorage.getItem(storeKey) ?? 'null'); } catch { state = null; }
                engine = new TodoEngine(cfg.steps, { mode: cfg.mode, lessonMinutes: cfg.lessonMinutes, state });
                own = true;
            }
            releaseLink?.();
            releaseLink = own ? provideTodo(engine) : null;
            detach = engine.on((n, d) => {
                if (own && n === 'change') localStorage.setItem(storeKey, JSON.stringify(engine.serialize()));
                onEngine(n, d);
            });
            draw();
        }

        function stepRow(step, i) {
            const done = engine.isDone(i);
            const active = engine.index === i && (engine.running || engine.mode === 'clock');
            const sym = step.isBreak ? symbolFor('pause') : step.social ? symbolFor(step.social) : null;
            let timeText = '';
            if (cfg.mode === 'clock') timeText = step.startTime || '–';
            else if (active && engine.remainingMs() !== null) timeText = formatDuration(Math.ceil(engine.remainingMs() / 1000));
            else if (step.duration) timeText = formatDuration((engine.durationMs(i) ?? step.duration * 1000) / 1000);
            else if (cfg.mode !== 'list' && cfg.mode !== 'checklist') timeText = 'ohne Zeit';
            const check = el('span', { class: 'todo-check', 'aria-hidden': 'true' }, done ? icon('check') : String(i + 1));
            const row = el('li', {
                class: `todo-step ${done ? 'is-done' : ''} ${active ? 'is-active' : ''} ${step.isBreak ? 'is-break' : ''} ${active && engine.ended ? 'is-ended' : ''}`,
                dataset: { index: String(i) },
            },
            check,
            sym ? el('span', { class: 'todo-social', title: sym.label }, icon(sym.icon)) : null,
            el('div', { class: 'todo-main' },
                el('div', { class: 'todo-step-title' }, step.title || 'Ohne Titel'),
                cfg.showDesc && step.desc ? el('div', { class: 'todo-desc' }, step.desc) : null),
            timeText ? el('span', { class: 'todo-time' }, timeText) : null);
            if (active && engine.remainingMs() !== null && step.duration) {
                const frac = Math.max(0, Math.min(1, engine.remainingMs() / engine.durationMs(i)));
                const prog = el('span', { class: 'todo-step-progress' });
                prog.style.transform = `scaleX(${frac})`;
                row.append(prog);
            }
            return row;
        }

        function draw() {
            if (!engine) return;
            title.textContent = cfg.title;
            title.hidden = !cfg.title;
            root.classList.toggle('is-compact', !!cfg.compact);
            if (cfg.steps.length === 0) {
                const add = el('button', { type: 'button', class: 'w-empty' }, icon('list-plus'), el('span', {}, 'Schritte hinzufügen'));
                add.addEventListener('click', () => ctx.openSettings());
                list.replaceChildren(el('li', { class: 'todo-empty' }, add));
                controls.hidden = true;
                summary.textContent = '';
                bar.hidden = true;
                return;
            }
            const timed = engine.timed;
            controls.hidden = !timed;
            bar.hidden = !(timed || cfg.mode === 'clock');

            // Zusammenfassung: Ende, Restzeit, Warnung
            const p = engine.plan();
            bar.firstChild.style.transform = `scaleX(${p.progress})`;
            summary.replaceChildren();
            summary.classList.remove('is-over');
            if (timed || cfg.mode === 'clock') {
                if (engine.finished || engine.index >= cfg.steps.length) {
                    summary.append(icon('check'), 'Geschafft!');
                } else if (p.endAt && p.remainingTotal !== null) {
                    summary.append(el('span', {}, `noch ${formatDuration(Math.ceil(p.remainingTotal / 1000))}`), el('span', {}, `Ende ${clockTime(p.endAt)}`));
                    if (p.overBy > 30000) {
                        summary.classList.add('is-over');
                        const over = Math.ceil(p.overBy / 60000);
                        // Vor dem Start ist es eine Planungsfrage, danach eine echte Verspätung
                        const text = engine.index < 0
                            ? `Plan ist ${over} min länger als die Stunde (${cfg.lessonMinutes ?? 45} min)`
                            : `${over} min über Stundenende`;
                        summary.append(el('span', { class: 'todo-over', title: 'Stundenlänge in den Einstellungen der Todo-Liste ändern' }, icon('triangle-alert'), text));
                    }
                }
            } else if (cfg.mode === 'checklist') {
                const n = cfg.steps.filter((_, i) => engine.isDone(i)).length;
                summary.textContent = `${n} von ${cfg.steps.length} erledigt`;
            }

            // Schritte (kompakt: nur aktueller und nächster)
            let rows = cfg.steps.map((s, i) => [s, i]);
            if (cfg.compact && rows.length > 2) {
                const cur = Math.max(0, Math.min(engine.index, rows.length - 1));
                rows = rows.slice(cur, cur + 2);
            }
            list.replaceChildren(...rows.map(([s, i]) => stepRow(s, i)));
            list.querySelector('.is-active')?.scrollIntoView?.({ block: 'nearest' });

            // Knöpfe
            const running = engine.running && !engine.paused && !engine.ended;
            setIcon(bPlay, running ? 'pause' : 'play');
            bPlay.setAttribute('aria-label', running ? 'Pause' : engine.index < 0 ? 'Start' : 'Weiter');
            bPlay.title = bPlay.getAttribute('aria-label');
            const hasTime = engine.running && engine.durationMs(engine.index) !== null;
            bMinus.disabled = !hasTime;
            bPlus.disabled = !hasTime;
            bPrev.disabled = !(engine.index > 0);
            bNext.disabled = !engine.running;
            bReset.hidden = engine.index < 0 && !engine.finished;
            body.classList.toggle('is-running', running);
        }

        // Tippen auf Schritte: Checkliste abhaken, im manuellen Zeitplan den nächsten Schritt starten
        list.addEventListener('click', (ev) => {
            const row = ev.target.closest('.todo-step');
            if (!row || !engine) return;
            const i = Number(row.dataset.index);
            if (cfg.mode === 'checklist') engine.toggleDone(i);
            else if (cfg.mode === 'manual' && engine.running && i === engine.index + 1) engine.next();
            else if (cfg.mode === 'manual' && engine.index < 0 && i === 0) engine.start();
        });

        setupEngine();
        timer = setInterval(() => {
            if (own) engine.tick();
            if (engine.running || engine.mode === 'clock') draw();
        }, 250);

        return {
            update(c) {
                const prevMode = cfg.mode;
                const prevSteps = JSON.stringify(cfg.steps);
                cfg = { ...c, steps: normalizeSteps(c.steps) };
                if (prevMode !== cfg.mode || prevSteps !== JSON.stringify(cfg.steps) || engine.lessonMinutes !== cfg.lessonMinutes) setupEngine();
                else draw();
            },
            destroy() {
                clearInterval(timer);
                detach?.();
                releaseLink?.();
            },
            serialize: () => ({ steps: cfg.steps }),
            engine: () => engine,
        };
    },

    settings: (config, env = {}) => [
        { key: 'title', label: 'Überschrift', type: 'text', placeholder: 'z. B. Stundenablauf' },
        { key: 'mode', label: 'Modus', type: 'select', options: TODO_MODES },
        { key: 'lessonMinutes', label: 'Stundenlänge in Minuten', type: 'number', min: 5, max: 600, hint: 'Die Liste warnt, wenn das Ende überschritten wird.', showIf: (c) => c.mode === 'auto' || c.mode === 'manual' },
        { key: 'sound', label: 'Ton am Ende eines Schritts', type: 'select', options: SOUNDS, preview: true, showIf: (c) => c.mode !== 'list' && c.mode !== 'checklist' },
        { key: 'compact', label: 'Kompakt (nur aktueller und nächster Schritt)', type: 'checkbox' },
        { key: 'showDesc', label: 'Beschreibungen anzeigen', type: 'checkbox' },
        { key: 'showEverywhere', label: 'Auch auf anderen Screens zeigen', type: 'checkbox' },
        { type: 'hint', text: 'Beim Präsentieren erscheint die Liste dann auf den gewählten Screens an derselben Stelle – mit allen Knöpfen und erledigten Schritten. Gilt für die erste Todo-Liste des Ablaufs. Sie steuert den Ablauf auch dort, wo sie nicht zu sehen ist.' },
        screenScopeField(env),
        { type: 'custom', render: (node, current, set) => stepEditor(node, current, set, env) },
        { type: 'heading', text: 'Gekoppelte Anzeigen' },
        { type: 'hint', text: 'Großes Arbeitssymbol bzw. großer Timer, die automatisch dem aktuellen Schritt folgen. Frei verschiebbar und gestaltbar wie jedes Widget.' },
        { type: 'custom', render: (node) => linkedButtons(node, env) },
    ],

    thumb(c, r, config, colors) {
        const steps = normalizeSteps(config.steps).slice(0, 6);
        const lh = Math.min(r.h / (steps.length + 1.5), r.w * 0.09);
        c.fillStyle = colors.fg;
        c.font = `700 ${lh * 0.6}px Inter, sans-serif`;
        c.textBaseline = 'middle';
        c.fillText(config.title ?? '', r.x + r.w * 0.06, r.y + lh * 0.8, r.w * 0.88);
        c.font = `500 ${lh * 0.5}px Inter, sans-serif`;
        steps.forEach((s, i) => {
            const y = r.y + lh * (i + 1.8);
            c.fillStyle = colors.accent;
            c.beginPath();
            c.arc(r.x + r.w * 0.09, y, lh * 0.18, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = colors.fg;
            c.fillText(s.title, r.x + r.w * 0.16, y, r.w * 0.6);
            if (s.duration) c.fillText(formatDuration(s.duration), r.x + r.w * 0.8, y, r.w * 0.16);
        });
    },
};

// ---------------------------------------------------------------- Schritt-Editor (Einstellungen)

function stepEditor(node, current, set, env) {
    let steps = normalizeSteps(current.steps);
    const screens = env.screens ?? [];
    const listEl = el('div', { class: 'step-editor' });
    const commit = () => set({ steps: steps.map((s) => ({ ...s })) });

    function card(step, i) {
        const titleIn = el('input', { type: 'text', value: step.title, placeholder: 'Titel des Schritts', maxlength: '120', 'aria-label': `Titel von Schritt ${i + 1}` });
        titleIn.addEventListener('change', () => { step.title = titleIn.value.trim(); commit(); });
        const durIn = el('input', { type: 'text', inputmode: 'numeric', value: step.duration ? formatDuration(step.duration) : '', placeholder: 'ohne Zeit', class: 'step-dur', 'aria-label': `Dauer von Schritt ${i + 1} (Minuten:Sekunden)` });
        durIn.addEventListener('change', () => {
            const v = durIn.value.trim();
            const sec = v === '' ? null : parseDuration(v);
            if (v !== '' && (sec === null || sec <= 0)) { durIn.classList.add('is-invalid'); return; }
            durIn.classList.remove('is-invalid');
            step.duration = sec;
            durIn.value = sec ? formatDuration(sec) : '';
            commit();
        });
        const move = (d) => {
            const j = i + d;
            if (j < 0 || j >= steps.length) return;
            [steps[i], steps[j]] = [steps[j], steps[i]];
            commit();
            render();
            listEl.querySelectorAll('.step-card')[j]?.querySelector('input')?.focus();
        };
        const up = el('button', { type: 'button', class: 'btn btn-icon btn-sm btn-ghost', title: 'Nach oben', 'aria-label': 'Nach oben', disabled: i === 0 }, icon('chevron-up'));
        up.addEventListener('click', () => move(-1));
        const down = el('button', { type: 'button', class: 'btn btn-icon btn-sm btn-ghost', title: 'Nach unten', 'aria-label': 'Nach unten', disabled: i === steps.length - 1 }, icon('chevron-down'));
        down.addEventListener('click', () => move(1));
        const del = el('button', { type: 'button', class: 'btn btn-icon btn-sm btn-ghost-danger', title: 'Schritt löschen', 'aria-label': 'Schritt löschen' }, icon('trash-2'));
        del.addEventListener('click', () => { steps.splice(i, 1); commit(); render(); });

        // Details
        const desc = el('textarea', { rows: '2', maxlength: '500', placeholder: 'Beschreibung (optional)' });
        desc.value = step.desc;
        desc.addEventListener('change', () => { step.desc = desc.value.trim(); commit(); });
        // Sozialform: Knopf mit aktuellem Icon, darunter aufklappbare Auswahl mit allen Symbolen
        const socialSym = () => (step.social ? symbolFor(step.social) : null);
        const socialBtn = el('button', { type: 'button', class: 'step-social-btn', 'aria-expanded': 'false' });
        const paintSocialBtn = () => {
            const sym = socialSym();
            socialBtn.replaceChildren(icon(sym ? sym.icon : 'circle-dashed'));
            socialBtn.classList.toggle('is-empty', !sym);
            socialBtn.title = sym ? `Sozialform: ${sym.label}` : 'Sozialform wählen';
            socialBtn.setAttribute('aria-label', socialBtn.title);
        };
        paintSocialBtn();
        const socialGrid = el('div', { class: 'social-grid', role: 'radiogroup', 'aria-label': `Sozialform für Schritt ${i + 1}`, hidden: '' });
        const socialOption = (sym) => {
            const b = el('button', { type: 'button', class: 'social-option', role: 'radio', 'aria-checked': String(step.social === sym.value), title: sym.label },
                icon(sym.icon), el('span', {}, sym.label));
            b.addEventListener('click', () => {
                step.social = sym.value;
                socialGrid.querySelectorAll('.social-option').forEach((o) => o.setAttribute('aria-checked', String(o === b)));
                paintSocialBtn();
                socialGrid.hidden = true;
                socialBtn.setAttribute('aria-expanded', 'false');
                commit();
            });
            return b;
        };
        socialGrid.append(socialOption({ value: '', label: 'keine', icon: 'circle-dashed' }));
        for (const g of SYMBOL_GROUPS) {
            socialGrid.append(el('div', { class: 'social-group' }, g.label), ...SYMBOLS.filter((x) => x.group === g.value).map(socialOption));
        }
        socialBtn.addEventListener('click', () => {
            socialGrid.hidden = !socialGrid.hidden;
            socialBtn.setAttribute('aria-expanded', String(!socialGrid.hidden));
        });
        const screen = el('select', { class: 'step-screen', 'aria-label': `Screen beim Start von Schritt ${i + 1}` }, el('option', { value: '' }, '– Screen bleibt –'), ...screens.map((s, k) => el('option', { value: String(s.id) }, `zeigt Screen ${k + 1}${s.title ? ': ' + s.title : ''}`)));
        screen.value = step.screenId ? String(step.screenId) : '';
        screen.addEventListener('change', () => { step.screenId = screen.value ? Number(screen.value) : null; commit(); });
        const start = el('input', { type: 'time', value: step.startTime });
        start.addEventListener('change', () => { step.startTime = start.value; commit(); });
        const sound = el('select', {}, ...soundOptionNodes([{ value: '', label: 'wie Liste' }]));
        sound.value = step.sound;
        sound.addEventListener('change', () => { step.sound = sound.value; if (sound.value) playSound(sound.value); commit(); });
        const playBtn = el('button', { type: 'button', class: 'btn btn-icon btn-sm', title: 'Probehören', 'aria-label': 'Probehören' }, icon('play'));
        playBtn.addEventListener('click', () => playSound(sound.value || current.sound || 'gong'));
        const chk = (label, key) => {
            const c = el('input', { type: 'checkbox' });
            c.checked = !!step[key];
            c.addEventListener('change', () => { step[key] = c.checked; commit(); });
            return el('label', { class: 'switch' }, c, el('span', {}, label));
        };
        const details = el('details', { class: 'step-details' }, el('summary', {}, 'Mehr Optionen'),
            el('label', { class: 'field' }, el('span', {}, 'Beschreibung'), desc),
            current.mode === 'clock' ? el('label', { class: 'field' }, el('span', {}, 'Startzeit'), start) : null,
            el('div', { class: 'field' }, el('span', {}, 'Ton am Ende'), el('div', { class: 'select-with-play' }, sound, playBtn)),
            chk('„1 Minute vorher“-Hinweis', 'warn'),
            chk('Pause (Übergang)', 'isBreak'));
        return el('div', { class: 'step-card' },
            el('div', { class: 'step-row' }, el('span', { class: 'step-num' }, String(i + 1)), socialBtn, titleIn, durIn),
            socialGrid,
            screens.length > 1 ? el('div', { class: 'step-row step-row-screen' }, icon('monitor'), screen) : null,
            el('div', { class: 'step-row step-row-tools' }, details, el('span', { class: 'spacer' }), up, down, del));
    }

    function render() {
        listEl.replaceChildren(...steps.map(card));
    }

    const add = el('button', { type: 'button', class: 'btn btn-block' }, icon('plus'), 'Schritt hinzufügen');
    add.addEventListener('click', () => {
        steps.push(normalizeSteps([{ title: '', duration: 300 }])[0]);
        commit();
        render();
        listEl.lastElementChild?.querySelector('input')?.focus();
    });
    render();
    node.append(el('h3', { class: 'panel-sub' }, 'Schritte'),
        el('p', { class: 'hint' }, 'Dauer als Minuten:Sekunden, leer = wartet auf Klick.'),
        screens.length > 1 ? el('p', { class: 'hint' }, 'Mit „zeigt Screen …“ springt die Präsentation beim Start des Schritts auf diesen Screen. Das passiert nur beim Präsentieren, nicht hier im Editor.') : null,
        listEl, add);
}

/** Knöpfe zum Einfügen gekoppelter Widgets (nur im Editor, der env.addWidget anbietet). */
function linkedButtons(node, env) {
    if (!env.addWidget) return;
    const add = (ic, label, type, config) => {
        const b = el('button', { type: 'button', class: 'btn btn-sm' }, icon(ic), el('span', {}, label));
        b.addEventListener('click', () => env.addWidget(type, config));
        return b;
    };
    node.append(el('div', { class: 'linked-add' },
        add('users', 'Arbeitssymbol groß', 'worksymbols', { link: true, linkLabel: 'symbol', showLabel: true }),
        add('timer-reset', 'Timer groß', 'phasetimer', {})));
}

