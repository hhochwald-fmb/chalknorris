// Stage: stellt einen Screen (16:9) mit Hintergrund und Widgets dar.
// Wird vom Editor (mode 'edit') und später beim Präsentieren (mode 'present') verwendet.
// Positionen und Größen der Widgets sind Prozentwerte relativ zur Bühne.

import { applyLook, normalizeLook } from './looks.js';
import { applyBackground } from './backgrounds.js';
import { Motion } from './motion.js';
import { getWidget } from '../widgets/registry.js';
import { COLORFUL } from './themes.js';
import { el } from '../core/ui.js';

export function uid() {
    const a = new Uint8Array(6);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

export class Stage {
    /**
     * @param {HTMLElement} root  Element, das zur 16:9-Bühne wird
     * @param {object} opts  mode: 'edit'|'present'; env: Umgebung für Widgets; hooks: onConfig(uid, patch, opts), onEvent(name, detail), onOpenSettings(uid)
     */
    constructor(root, { mode = 'present', hooks = {}, env = {} } = {}) {
        this.root = root;
        this.env = env;
        this.mode = mode;
        this.hooks = hooks;
        this.items = new Map();
        this.root.classList.add('stage', `stage-${mode}`);
        this.layer = el('div', { class: 'stage-widgets' });
        this.root.replaceChildren(this.layer);
        this.screen = null;
        this.motion = new Motion(root);
        // Bühnenbreite als CSS-Variable (--sw), damit Schriften relativ zur Bühne skalieren
        this.resizeObserver = new ResizeObserver(([entry]) => {
            this.root.style.setProperty('--sw', `${entry.contentRect.width}px`);
        });
        this.resizeObserver.observe(this.root);
    }

    load(screen) {
        this.clear();
        this.screen = screen;
        this.setBackground(screen.background);
        this.setTheme(screen.content?.theme ?? 'light');
        for (const w of screen.content?.widgets ?? []) this.addWidget(w);
    }

    clear() {
        for (const item of this.items.values()) item.instance?.destroy?.();
        this.items.clear();
        this.layer.replaceChildren();
    }

    destroy() {
        this.clear();
        this.motion.stop();
        this.resizeObserver.disconnect();
    }

    setBackground(bg) {
        applyBackground(this.root, bg);
        // Bewegung (Schnee, Lichterkette …) als eigene Ebene hinter den Widgets
        this.motion.set(bg?.fx);
    }

    setTheme(theme) {
        this.root.classList.forEach((c) => { if (c.startsWith('theme-')) this.root.classList.remove(c); });
        this.root.classList.add(`theme-${theme}`);
        this.theme = theme;
    }

    /** Fügt ein Widget hinzu und rendert es. data: {uid, type, x, y, w, h, z, locked, config} */
    addWidget(data) {
        const def = getWidget(data.type);
        const node = el('div', { class: `widget widget-${data.type}`, dataset: { uid: data.uid }, tabindex: this.mode === 'edit' ? '0' : null });
        const body = el('div', { class: 'widget-body' });
        node.append(body);
        const item = { data, node, body, def, instance: null };
        this.items.set(data.uid, item);
        this.position(item);
        this.colorize(item);
        applyLook(node, data.look);
        node.classList.toggle('is-locked', !!data.locked);
        this.layer.append(node);
        this.renderWidget(item);
        return item;
    }

    renderWidget(item) {
        item.instance?.destroy?.();
        item.body.replaceChildren();
        if (!item.def) {
            item.body.append(el('div', { class: 'widget-missing' }, `Unbekanntes Widget „${item.data.type}“`));
            return;
        }
        const config = { ...item.def.defaults(), ...(item.data.config ?? {}) };
        item.data.config = config;
        const ctx = this.contextFor(item);
        try {
            item.instance = item.def.render(item.body, config, ctx) ?? null;
        } catch (err) {
            console.error(err);
            item.body.append(el('div', { class: 'widget-missing' }, 'Widget konnte nicht angezeigt werden.'));
        }
    }

    contextFor(item) {
        const stage = this;
        return {
            mode: this.mode,
            uid: item.data.uid,
            env: this.env,
            get editing() { return stage.mode === 'edit'; },
            /** Id des Screens, auf dem das Widget liegt (für serverseitige Daten wie Abstimmungen). */
            get screenId() { return stage.screen?.id ?? null; },
            /** Widget ändert seine eigene Konfiguration (z. B. Ampel getippt, Text bearbeitet). */
            updateConfig(patch, opts = {}) {
                Object.assign(item.data.config, patch);
                stage.hooks.onConfig?.(item.data.uid, patch, opts);
            },
            emit(name, detail = {}) {
                stage.hooks.onEvent?.(name, { uid: item.data.uid, type: item.data.type, ...detail });
            },
            openSettings() {
                stage.hooks.onOpenSettings?.(item.data.uid);
            },
        };
    }

    /** Konfiguration geändert (z. B. aus dem Einstellungsdialog): Instanz aktualisieren oder neu rendern. */
    updateConfig(uidValue, config) {
        const item = this.items.get(uidValue);
        if (!item) return;
        item.data.config = { ...item.data.config, ...config };
        if (item.instance?.update) item.instance.update(item.data.config);
        else this.renderWidget(item);
    }

    position(item) {
        const { x, y, w, h, z } = item.data;
        const s = item.node.style;
        s.left = `${x}%`;
        s.top = `${y}%`;
        s.width = `${w}%`;
        s.height = `${h}%`;
        s.zIndex = String(10 + (z ?? 1));
    }

    /** Aussehen (Stil/Farbe) eines Widgets ändern. */
    setLook(uidValue, look) {
        const item = this.items.get(uidValue);
        if (!item) return;
        item.data.look = normalizeLook(look);
        if (item.data.look.style === 'auto' && !item.data.look.color) delete item.data.look;
        applyLook(item.node, item.data.look);
    }

    colorize(item) {
        // Im Theme „Bunt“ bekommt jedes Widget eine eigene Pastellfarbe
        const idx = parseInt(item.data.uid.slice(0, 4), 16) % COLORFUL.length;
        item.node.style.setProperty('--w-colorful', COLORFUL[Number.isNaN(idx) ? 0 : idx]);
    }

    removeWidget(uidValue) {
        const item = this.items.get(uidValue);
        if (!item) return;
        item.instance?.destroy?.();
        item.node.remove();
        this.items.delete(uidValue);
    }

    get(uidValue) {
        return this.items.get(uidValue);
    }

    maxZ() {
        let z = 0;
        for (const i of this.items.values()) z = Math.max(z, i.data.z ?? 1);
        return z;
    }

    /** Aktueller Inhalt inkl. Laufzeit-Konfiguration der Widgets. */
    content() {
        const widgets = [];
        for (const item of this.items.values()) {
            const config = item.instance?.serialize ? { ...item.data.config, ...item.instance.serialize() } : item.data.config;
            widgets.push({ ...item.data, config });
        }
        widgets.sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
        return { theme: this.theme ?? 'light', widgets };
    }

    /** Leitet ein Ereignis an alle Widgets weiter (z. B. für die Ablaufsteuerung in Phase 4). */
    broadcast(name, detail) {
        for (const item of this.items.values()) item.instance?.[name]?.(detail);
    }
}
