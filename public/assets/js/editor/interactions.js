// Bearbeiten auf der Bühne: Auswahl, Verschieben, Größe ändern, Widget-Werkzeugleiste.
// Pointer Events → funktioniert mit Maus, Finger und Stift.

import { el, icon } from '../core/ui.js';

const INTERACTIVE = 'button, input, textarea, select, a, label, [contenteditable="true"], .no-drag';
const SNAP = 1.2; // Prozent: Einrasten an Bühnenmitte und -rändern

export class EditLayer {
    /**
     * @param {import('../screen/stage.js').Stage} stage
     * @param {object} cb  onSelect(uid), onCommit(reason), onAction(name, uid)
     */
    constructor(stage, cb) {
        this.stage = stage;
        this.cb = cb;
        this.selected = null;
        this.drag = null;
        this.guides = { v: el('div', { class: 'guide guide-v', hidden: true }), h: el('div', { class: 'guide guide-h', hidden: true }) };
        stage.root.append(this.guides.v, this.guides.h);
        this.chrome = this.buildChrome();

        stage.root.addEventListener('pointerdown', (ev) => this.onDown(ev));
        stage.root.addEventListener('pointermove', (ev) => this.onMove(ev));
        stage.root.addEventListener('pointerup', (ev) => this.onUp(ev));
        stage.root.addEventListener('pointercancel', (ev) => this.onUp(ev));
        stage.root.addEventListener('focusin', (ev) => {
            const node = ev.target.closest?.('.widget');
            if (node && node.dataset.uid !== this.selected) this.select(node.dataset.uid);
        });
    }

    buildChrome() {
        const btn = (name, ic, label) => {
            const b = el('button', { type: 'button', class: 'wc-btn', title: label, 'aria-label': label, dataset: { action: name } }, icon(ic));
            b.addEventListener('click', (ev) => {
                ev.stopPropagation();
                if (this.selected) this.cb.onAction(name, this.selected, b);
            });
            return b;
        };
        const lockBtn = btn('lock', 'lock-open', 'Sperren');
        const bar = el('div', { class: 'widget-chrome', role: 'toolbar', 'aria-label': 'Widget' },
            el('span', { class: 'wc-grip', title: 'Ziehen zum Verschieben', 'aria-hidden': 'true' }, icon('grip')),
            btn('look', 'palette', 'Aussehen: Stil und Farbe'),
            btn('settings', 'settings', 'Einstellungen (E)'),
            btn('duplicate', 'copy', 'Duplizieren (Strg+D)'),
            btn('copyto', 'files', 'Kopieren nach … (anderer Screen, Strg+C)'),
            btn('front', 'bring-to-front', 'In den Vordergrund'),
            btn('back', 'send-to-back', 'In den Hintergrund'),
            lockBtn,
            btn('delete', 'trash-2', 'Löschen (Entf)'));
        const handles = ['e', 's', 'se', 'w', 'sw'].map((dir) => el('div', { class: `resize-handle rh-${dir}`, dataset: { dir }, 'aria-hidden': 'true' }));
        return { bar, handles, lockBtn };
    }

    select(uid) {
        const prev = this.selected ? this.stage.get(this.selected) : null;
        prev?.node.classList.remove('is-selected');
        this.selected = uid && this.stage.get(uid) ? uid : null;
        this.chrome.bar.remove();
        this.chrome.handles.forEach((h) => h.remove());
        if (this.selected) {
            const item = this.stage.get(this.selected);
            item.node.classList.add('is-selected');
            item.node.append(this.chrome.bar);
            if (!item.data.locked) item.node.append(...this.chrome.handles);
            this.refreshChrome();
        }
        this.cb.onSelect(this.selected);
    }

    refreshChrome() {
        const item = this.selected ? this.stage.get(this.selected) : null;
        if (!item) return;
        const locked = !!item.data.locked;
        item.node.classList.toggle('is-locked', locked);
        this.chrome.lockBtn.replaceChildren(icon(locked ? 'lock' : 'lock-open'));
        this.chrome.lockBtn.title = locked ? 'Entsperren' : 'Sperren';
        this.chrome.lockBtn.setAttribute('aria-label', this.chrome.lockBtn.title);
        this.chrome.lockBtn.classList.toggle('is-active', locked);
        this.placeChrome(item);
        this.chrome.handles.forEach((h) => (locked ? h.remove() : item.node.append(h)));
    }

    /**
     * Leiste so setzen, dass sie ganz sichtbar ist: über dem Widget, sonst darunter, sonst (Widget fast
     * bildschirmhoch) oben innen. Waagerecht am Bühnenrand ausrichten statt herauszuragen.
     */
    placeChrome(item) {
        const node = item.node;
        const bar = this.chrome.bar;
        const stage = this.rect();
        const r = node.getBoundingClientRect();
        const need = (bar.offsetHeight || 46) + 14;
        const above = r.top - stage.top >= need;
        const below = stage.bottom - r.bottom >= need;
        node.classList.toggle('chrome-below', !above && below);
        node.classList.toggle('chrome-inside', !above && !below);
        const half = (bar.offsetWidth || 340) / 2;
        const center = r.left + r.width / 2;
        node.classList.toggle('chrome-left', center - half < stage.left + 4);
        node.classList.toggle('chrome-right', !node.classList.contains('chrome-left') && center + half > stage.right - 4);
    }

    rect() {
        return this.stage.root.getBoundingClientRect();
    }

    onDown(ev) {
        if (ev.button !== undefined && ev.button !== 0) return;
        const handle = ev.target.closest('.resize-handle');
        const node = ev.target.closest('.widget');
        if (!node) {
            if (ev.target === this.stage.root || ev.target.classList.contains('stage-widgets')) {
                document.activeElement?.blur?.();
                this.select(null);
            }
            return;
        }
        const uid = node.dataset.uid;
        const item = this.stage.get(uid);
        if (!item) return;
        const wasSelected = this.selected === uid;
        if (!wasSelected) this.select(uid);
        if (ev.target.closest('.widget-chrome button')) return;

        const onGrip = !!ev.target.closest('.wc-grip');
        if (!handle && !onGrip && ev.target.closest(INTERACTIVE)) return; // Bedienelemente im Widget normal nutzen
        if (item.data.locked) return;

        ev.preventDefault();
        const r = this.rect();
        this.drag = {
            uid, item, wasSelected,
            mode: handle ? 'resize' : 'move',
            dir: handle?.dataset.dir ?? null,
            startX: ev.clientX, startY: ev.clientY,
            orig: { x: item.data.x, y: item.data.y, w: item.data.w, h: item.data.h },
            sw: r.width, sh: r.height,
            moved: false,
            pointerId: ev.pointerId,
        };
        this.stage.root.setPointerCapture(ev.pointerId);
    }

    onMove(ev) {
        const d = this.drag;
        if (!d || ev.pointerId !== d.pointerId) return;
        const dx = ((ev.clientX - d.startX) / d.sw) * 100;
        const dy = ((ev.clientY - d.startY) / d.sh) * 100;
        if (!d.moved && Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) < 4) return;
        d.moved = true;
        d.item.node.classList.add('is-dragging');
        const data = d.item.data;
        const min = d.item.def?.minSize ?? { w: 5, h: 6 };
        if (d.mode === 'move') {
            let x = d.orig.x + dx;
            let y = d.orig.y + dy;
            // Am Rand bleiben (mindestens ein Stück sichtbar)
            x = Math.max(-data.w + 4, Math.min(96, x));
            y = Math.max(0, Math.min(96, y));
            const snapped = this.snap(x, y, data.w, data.h);
            data.x = round(snapped.x);
            data.y = round(snapped.y);
        } else {
            let { x, w, h } = d.orig;
            if (d.dir.includes('e')) w = Math.max(min.w, d.orig.w + dx);
            if (d.dir.includes('w')) {
                w = Math.max(min.w, d.orig.w - dx);
                x = d.orig.x + (d.orig.w - w);
            }
            if (d.dir.includes('s')) h = Math.max(min.h, d.orig.h + dy);
            data.x = round(x);
            data.w = round(Math.min(w, 100));
            data.h = round(Math.min(h, 100));
        }
        this.stage.position(d.item);
        this.refreshChrome();
    }

    snap(x, y, w, h) {
        let gx = null;
        let gy = null;
        const cx = x + w / 2;
        const cy = y + h / 2;
        if (Math.abs(cx - 50) < SNAP) { x = 50 - w / 2; gx = 50; }
        else if (Math.abs(x) < SNAP) { x = 0; }
        else if (Math.abs(x + w - 100) < SNAP) { x = 100 - w; }
        if (Math.abs(cy - 50) < SNAP) { y = 50 - h / 2; gy = 50; }
        else if (Math.abs(y) < SNAP) { y = 0; }
        else if (Math.abs(y + h - 100) < SNAP) { y = 100 - h; }
        this.showGuides(gx, gy);
        return { x, y };
    }

    showGuides(gx, gy) {
        this.guides.v.hidden = gx === null;
        this.guides.h.hidden = gy === null;
    }

    onUp(ev) {
        const d = this.drag;
        if (!d || ev.pointerId !== d.pointerId) return;
        this.drag = null;
        this.showGuides(null, null);
        d.item.node.classList.remove('is-dragging');
        try { this.stage.root.releasePointerCapture(ev.pointerId); } catch { /* bereits frei */ }
        if (d.moved) {
            this.cb.onCommit(d.mode === 'move' ? 'Verschieben' : 'Größe ändern');
        } else if (d.wasSelected) {
            // Zweiter Tipp auf ein ausgewähltes Widget: z. B. Text bearbeiten
            d.item.body.dispatchEvent(new CustomEvent('cn:activate'));
        }
    }

    /** Pfeiltasten: Widget verschieben. */
    nudge(dx, dy) {
        const item = this.selected ? this.stage.get(this.selected) : null;
        if (!item || item.data.locked) return false;
        item.data.x = round(Math.max(-item.data.w + 4, Math.min(96, item.data.x + dx)));
        item.data.y = round(Math.max(0, Math.min(96, item.data.y + dy)));
        this.stage.position(item);
        this.refreshChrome();
        return true;
    }
}

function round(v) {
    return Math.round(v * 100) / 100;
}
