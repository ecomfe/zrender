/* global Set, FontFaceSet */
import { hasOwn } from '../core/util';
import type Layer from './Layer';
import { REDRAW_BIT } from '../graphic/constants';
import HTMLText from '../graphic/HTMLText';
import Displayable from '../graphic/Displayable';
import IncrementalDisplayable from '../graphic/IncrementalDisplayable';
import WeakMap from '../core/WeakMap';
import { normalizeEvent } from '../core/event';
import { ZRRawEvent } from '../core/types';

const inputEvents = [
    'click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'mousemove', 'mouseover', 'mouseenter',
    'pointerdown', 'pointerup', 'pointermove', 'pointerover', 'pointerenter',
    'touchstart', 'touchmove', 'touchend', 'touchcancel', 'wheel', 'mousewheel', 'dragstart'
];

interface Tile {
    image: HTMLCanvasElement
    x: number
    y: number
    width: number
    height: number
}

interface Entry {
    baseX?: number
    baseY?: number
    tile?: Tile
    frame?: number
    el: HTMLText
    node: HTMLElement
    box: HTMLElement
    canvas: HTMLCanvasElement
    ready: boolean
    painted: boolean
    failed: boolean
    revision?: number
    repaint?: boolean
    autoWidth?: boolean
    autoHeight?: boolean
    width?: number
    height?: number
}

/**
 * Owns drawable subtrees for one painter. Drawing must happen on the same
 * canvas that laid out the node, inside the ordinary sorted brush pass.
 */
export default class HTMLTextManager {
    painting = false;
    private _deferred: HTMLText;
    private _sizeChanged: HTMLText;
    private _layoutTask: object;
    private _frame = 0;
    private _waitingFonts: FontFaceSet;
    // The browser paints CSS animation frames itself. Only wait for a font
    // load when a caller explicitly requests a settled frame for export.
    private _fontsDone = () => {
        this._stopFontWait();
        for (const id in this._entries) {
            if (hasOwn(this._entries, id)) {
                const item = this._entries[id];
                if (item.ready && (item.canvas as any).requestPaint) {
                    item.ready = false;
                    item.painted = false;
                    item.repaint = true;
                    this._awaitingPaint++;
                }
            }
        }
        for (const canvas of this._layers) {
            if ((canvas as any).requestPaint) {
                (canvas as any).requestPaint();
            }
        }
        this.settle();
    };

    private _stopFontWait() {
        if (this._waitingFonts) {
            this._waitingFonts.removeEventListener('loadingdone', this._fontsDone);
            this._waitingFonts = null;
        }
    }

    private _awaitingPaint = 0;
    private _pending: HTMLCanvasElement[] = [];
    private _entries: {[id: number]: Entry} = {};
    private _layers: HTMLCanvasElement[] = [];
    private _owned: HTMLCanvasElement[] = [];
    private _waiters: ((success: boolean) => void)[] = [];
    private _targets = new WeakMap<Node, HTMLText>();
    private _nativeTouches: {[id: number]: HTMLText} = {};

    constructor(private _interactive = true) {}

    private _onInput = (event: Event) => {
        // Keyboard/programmatic clicks have no pointer position. Keep their native behavior.
        if (event.type === 'click' && !(event as MouseEvent).detail) {
            return;
        }
        let target = event.target as Node;
        let el: HTMLText;
        while (target && target !== event.currentTarget) {
            const pointerId = (event as PointerEvent).pointerId;
            const element = target as Element;
            if (pointerId != null && element.hasPointerCapture && element.hasPointerCapture(pointerId)) {
                return;
            }
            el = this._targets.get(target);
            if (el) {
                break;
            }
            target = target.parentNode;
        }
        const zr = el && el.__zr;
        const proxy = zr && zr.handler && zr.handler.proxy;
        if (!proxy || !proxy.dispatchNativeEvent) {
            return;
        }
        const touches = (event as TouchEvent).changedTouches;
        if (touches && event.type !== 'touchstart') {
            let active = false;
            for (let i = 0; i < touches.length; i++) {
                const id = touches[i].identifier;
                active = active || this._nativeTouches[id] === el;
                if (event.type === 'touchend' || event.type === 'touchcancel') {
                    delete this._nativeTouches[id];
                }
            }
            if (active) {
                return;
            }
        }
        const normalized = normalizeEvent(zr.painter.getViewportRoot(), event as ZRRawEvent, true);
        const top = zr.handler.findHover(normalized.zrX, normalized.zrY).topTarget;
        let covered = !!top;
        // A retained HTML leaf can be hit through its incremental batch.
        let batch: IncrementalDisplayable;
        for (let owner: Displayable = el; owner;
            owner = (owner.__hostTarget || owner.parent) as unknown as Displayable) {
            if (top === owner) {
                covered = false;
                break;
            }
            if (owner instanceof IncrementalDisplayable) {
                batch = owner;
            }
        }
        if (batch) {
            // A label may extend beyond its batch's geometry-only hit bounds.
            const list = zr.storage.getDisplayList();
            if (list.indexOf(top) < list.indexOf(batch)) {
                covered = false;
            }
        }
        if (!covered) {
            if (event.type === 'touchstart') {
                for (let i = 0; i < touches.length; i++) {
                    this._nativeTouches[touches[i].identifier] = el;
                }
            }
            return;
        }
        // Later Canvas shapes cover pixels without removing native DOM hit regions.
        // Stop the hidden control before target listeners/default actions run, and
        // send the same input through the ordinary chart event pipeline exactly once.
        event.stopImmediatePropagation();
        const dispatched = proxy.dispatchNativeEvent(normalized);
        const type = event.type;
        if (type === 'dragstart' || dispatched && (type === 'click' || type === 'dblclick'
            || type === 'contextmenu' || type === 'mousedown' || type === 'pointerdown')) {
            event.preventDefault();
        }
        // Keep wheel/touch scrolling defaults unless chart handlers cancel them.
        // Unhandled pointerdown must still produce the proxy's compatibility mousedown.
    };

    private _listenInput(canvas: HTMLCanvasElement, add: boolean) {
        if (this._interactive) {
            for (let i = 0; i < inputEvents.length; i++) {
                if (add) {
                    canvas.addEventListener(inputEvents[i], this._onInput, true);
                }
                else {
                    canvas.removeEventListener(inputEvents[i], this._onInput, true);
                }
            }
        }
    }

    private _onPaint = (event: Event) => {
        const changed: HTMLElement[] = (event as any).changedElements;
        // A single paint can invalidate every label. Avoid a quadratic membership scan.
        const changedSet = changed && new Set(changed);
        let dirty: HTMLText;
        for (const id in this._entries) {
            if (!hasOwn(this._entries, id)) {
                continue;
            }
            const item = this._entries[id];
            // A paint already queued by a previous layer may fire after a node
            // is mounted, before that node has its own cached paint record.
            if (item.canvas === event.target && (item.repaint || !changedSet || changedSet.has(item.box))) {
                // Dynamic CSS updates get a live draw, without rebuilding the whole atlas on hover.
                item.tile = null;
                item.painted = false;
                if (!item.ready) {
                    this._awaitingPaint--;
                    if (!item.repaint && this._pending.indexOf(item.canvas) < 0) {
                        this._pending.push(item.canvas);
                    }
                }
                // Read only changed, intrinsically sized boxes after browser layout.
                // Batch all reads before the flush. No per-node observers or RAF loop.
                const width = item.autoWidth ? item.box.offsetWidth : item.width;
                const height = item.autoHeight ? item.box.offsetHeight : item.height;
                if (width > 0 && height > 0 && (width !== item.width || height !== item.height)) {
                    item.width = width;
                    item.height = height;
                    item.el.dirtyStyle(true);
                    const parent = item.el.parent as unknown as Displayable;
                    if (parent && parent.type === 'text') {
                        parent.dirtyStyle(this.painting);
                    }
                    this._sizeChanged = item.el;
                }
                item.repaint = false;
                item.ready = true;
                item.failed = false;
                if (this.painting) {
                    // Restarting a long incremental pass on each initial DOM
                    // paint can starve its tail. Replay once the pass ends.
                    item.el.__dirty |= REDRAW_BIT;
                    this._deferred = item.el;
                }
                else {
                    item.el.markRedraw();
                }
                dirty = item.el;
            }
        }
        if (!this.painting && dirty && dirty.__zr) {
            const zr = dirty.__zr;
            this._notifySizeChanged();
            // Redraw in z order, respecting the current transforms and clip paths.
            zr.flush();
        }
    };

    private _notifySizeChanged() {
        const el = this._sizeChanged;
        this._sizeChanged = null;
        this._layoutTask = null;
        if (el && el.__zr) {
            // Layout consumers see all measured sizes before the next brush.
            el.__zr.trigger('htmltextsizechanged');
        }
    }

    isActive() {
        return this._layers.length > 0;
    }

    isPending() {
        return this._awaitingPaint > 0 || !!this._sizeChanged || !!this._layoutTask;
    }

    private _remove(item: Entry) {
        if (!item.ready) {
            this._awaitingPaint--;
        }
        if (item.box.parentNode) {
            item.box.parentNode.removeChild(item.box);
        }
        if (item.node.parentNode === item.box) {
            item.box.removeChild(item.node);
        }
        this._targets.delete(item.box);
        for (const id in this._nativeTouches) {
            if (this._nativeTouches[id] === item.el) {
                delete this._nativeTouches[id];
            }
        }
        delete this._entries[item.el.id];
    }

    private _retain(list: Displayable[], width: number, height: number) {
        for (let i = 0; i < list.length; i++) {
            const el = list[i];
            if (el instanceof HTMLText) {
                const entry = this._entries[el.id];
                if (entry && el.shouldBePainted(width, height, true, true)) {
                    entry.frame = this._frame;
                }
            }
            else if (el instanceof IncrementalDisplayable && el.getTextDisplayList()
                && el.shouldBePainted(width, height, true, true)) {
                this._retain(el.getTextDisplayList(), width, height);
            }
        }
    }

    sync(list: Displayable[], width?: number, height?: number) {
        if (!this.isActive()) {
            return;
        }
        const frame = ++this._frame;
        this._retain(list, width, height);
        const used: HTMLCanvasElement[] = [];
        for (const id in this._entries) {
            if (!hasOwn(this._entries, id)) {
                continue;
            }
            const item = this._entries[id];
            if (item.frame !== frame || item.el.style.html !== item.node
                || !item.canvas.isConnected || item.node.parentNode !== item.box
                || item.box.parentNode !== item.canvas) {
                this._remove(item);
            }
            else if (used.indexOf(item.canvas) < 0) {
                used.push(item.canvas);
            }
        }
        for (let i = 0; i < this._layers.length; i++) {
            const layer = this._layers[i];
            if (used.indexOf(layer) < 0) {
                layer.removeEventListener('paint', this._onPaint);
                this._listenInput(layer, false);
                const pending = this._pending.indexOf(layer);
                if (pending >= 0) {
                    this._pending.splice(pending, 1);
                }
                const idx = this._owned.indexOf(layer);
                if (idx >= 0) {
                    this._owned.splice(idx, 1);
                    layer.removeAttribute('content');
                }
            }
        }
        this._layers = used;
        if (!used.length) {
            this._stopFontWait();
        }
    }

    // Atlas tiles are physical pixels. Rebuild them at the new DPR on the next brush.
    invalidateAtlases() {
        for (const id in this._entries) {
            if (hasOwn(this._entries, id)) {
                const item = this._entries[id];
                if (item.tile) {
                    item.tile = null;
                    if (this._pending.indexOf(item.canvas) < 0) {
                        this._pending.push(item.canvas);
                    }
                }
            }
        }
    }

    // A common pan can move all pixels and DOM hit targets together. Fall back
    // to brushing if a new pixel would have to come from outside the bitmap.
    translate(layer: Layer, list: Displayable[], prev: Displayable[], start: number, end: number) {
        let dx: number;
        let dy: number;
        for (let i = start; i < end; i++) {
            const el = list[i];
            const item = this._entries[el.id];
            const m = el.transform;
            if (el !== prev[i] || !item || item.canvas !== layer.dom || !item.painted
                || item.baseX == null || (el.__dirty & ~REDRAW_BIT) || (el.__clipPaths && el.__clipPaths.length)
                || (m && (m[0] !== 1 || m[1] || m[2] || m[3] !== 1))) {
                return false;
            }
            const x = (m ? m[4] : 0) - item.baseX;
            const y = (m ? m[5] : 0) - item.baseY;
            if (i === start) {
                dx = x;
                dy = y;
            }
            else if (Math.abs(dx - x) > 1e-6 || Math.abs(dy - y) > 1e-6) {
                return false;
            }
        }
        layer.translateHTML(dx, dy);
        for (let i = start; i < end; i++) {
            list[i].__dirty &= ~REDRAW_BIT;
        }
        return true;
    }

    /**
     * Element paint records belong to their original canvas. Use the isolated
     * layer as scratch space just before a full clear, then copy the packed
     * pixels once. Group opacity is applied at blit time, never baked in twice.
     * A tile that cannot fit or be captured keeps the native drawing path.
     */
    prepareAtlas(ctx: CanvasRenderingContext2D, list: Displayable[], start: number, end: number, dpr: number) {
        const canvas = ctx.canvas;
        const index = this._pending.indexOf(canvas);
        if (index < 0) {
            return false;
        }
        this._pending.splice(index, 1);
        if ((this._interactive && typeof (canvas as any).updateElementGeometry !== 'function')
            || !canvas.width || !canvas.height || canvas.width * canvas.height > 4096 * 4096) {
            return false;
        }
        const image = canvas.ownerDocument.createElement('canvas');
        image.width = canvas.width;
        image.height = canvas.height;
        const dest = image.getContext('2d', {willReadFrequently: true} as CanvasRenderingContext2DSettings);
        if (!dest) {
            return false;
        }
        let x = 0;
        let y = 0;
        let rowHeight = 0;
        ctx.save();
        try {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            for (let i = start; i < end; i++) {
                const item = this._entries[list[i].id];
                if (!item || item.canvas !== canvas || !item.ready) {
                    continue;
                }
                item.tile = null;
                const width = Math.ceil(item.width * dpr);
                const height = Math.ceil(item.height * dpr);
                if (width > image.width || height > image.height || !width || !height) {
                    continue;
                }
                if (x + width > image.width) {
                    y += rowHeight;
                    rowHeight = x = 0;
                }
                if (y + height > image.height) {
                    continue;
                }
                try {
                    (ctx as any).drawElementImage(item.box, x, y, width, height, {preserveElementGeometry: true});
                    item.tile = {image, x, y, width, height};
                }
                catch (err) {
                    // Retry in the normal brush pass, which also handles text fallback.
                }
                x += width;
                rowHeight = Math.max(rowHeight, height);
            }
            dest.drawImage(canvas, 0, 0);
        }
        catch (err) {
            for (let i = start; i < end; i++) {
                const item = this._entries[list[i].id];
                if (item) {
                    item.tile = null;
                }
            }
        }
        finally {
            ctx.restore();
        }
        return true;
    }

    draw(ctx: CanvasRenderingContext2D, el: HTMLText, dpr = 1): boolean {
        const canvas = ctx.canvas;
        const node = el.style.html;
        if (!node || !canvas || !canvas.isConnected || !('content' in canvas)
            || typeof (ctx as any).drawElementImage !== 'function') {
            return false;
        }
        const rect = el.getBoundingRect();
        let item = this._entries[el.id];
        // moveBefore keeps focus, selection and form state when zlevel changes.
        // Transfer only a box owned by this painter, never an external node.
        const transfer = item && item.canvas !== canvas && item.node === node
            && item.box.parentNode === item.canvas && item.box.isConnected
            && typeof (canvas as any).moveBefore === 'function'
            && (!canvas.hasAttribute('content') || canvas.getAttribute('content') === 'drawable');
        if (item && !transfer && (item.canvas !== canvas || item.node !== node)) {
            this._remove(item);
            item = null;
        }
        if (!item || transfer) {
            if ((!transfer && node.parentNode) || node.ownerDocument !== canvas.ownerDocument) {
                return false;
            }
            if (this._layers.indexOf(canvas) < 0) {
                if (!canvas.hasAttribute('content')) {
                    canvas.setAttribute('content', 'drawable');
                    this._owned.push(canvas);
                }
                if (canvas.getAttribute('content') !== 'drawable') {
                    return false;
                }
                canvas.addEventListener('paint', this._onPaint);
                this._listenInput(canvas, true);
                this._layers.push(canvas);
            }
        }
        if (transfer) {
            (canvas as any).moveBefore(item.box, null);
            if (item.ready) {
                this._awaitingPaint++;
            }
            item.canvas = canvas;
            item.tile = null;
            item.ready = item.painted = item.repaint = false;
            if (this._interactive) {
                item.box.style.pointerEvents = canvas.hasAttribute('data-zr-html-layer') ? 'auto' : '';
            }
            if ((canvas as any).requestPaint) {
                (canvas as any).requestPaint();
            }
        }
        if (!item) {
            const box = node.ownerDocument.createElement('div');
            box.setAttribute('drawable', '');
            box.style.cssText = 'position:absolute;left:0;top:0;display:grid;padding:0;margin:0;'
                + 'border:0;box-sizing:border-box;overflow:hidden;user-select:text';
            if (!this._interactive) {
                // Untracked geometry must never leave a focusable or clickable stale target.
                box.setAttribute('inert', '');
                box.style.pointerEvents = 'none';
            }
            else if (canvas.hasAttribute('data-zr-html-layer')) {
                box.style.pointerEvents = 'auto';
            }
            box.appendChild(node);
            item = this._entries[el.id] = {el, canvas, box, node, ready: false, painted: false, failed: false};
            this._targets.set(box, el);
            this._awaitingPaint++;
            canvas.appendChild(box);
        }
        const box = item.box;
        // Compare numbers, not serialized CSS: fractional widths are rounded by CSSOM.
        const autoWidth = el.style.width == null;
        const autoHeight = el.style.height == null;
        if (item.revision !== el.style.htmlRevision
            || item.width !== rect.width || item.height !== rect.height
            || item.autoWidth !== autoWidth || item.autoHeight !== autoHeight) {
            if (item.ready) {
                this._awaitingPaint++;
                // A reused node already has a paint record. requestPaint can report
                // an empty change set for a no-op formatter or equivalent CSS.
                item.repaint = !!(canvas as any).requestPaint;
            }
            item.revision = el.style.htmlRevision;
            item.autoWidth = autoWidth;
            item.autoHeight = autoHeight;
            item.width = rect.width;
            item.height = rect.height;
            box.style.width = autoWidth ? 'max-content' : rect.width + 'px';
            box.style.height = autoHeight ? 'max-content' : rect.height + 'px';
            item.tile = null;
            item.ready = item.painted = false;
            if ((canvas as any).requestPaint) {
                (canvas as any).requestPaint();
            }
        }
        if (!item.ready) {
            return false;
        }
        const tile = item.tile;
        const m = el.transform;
        const tx = m ? m[4] : 0;
        const ty = m ? m[5] : 0;
        const left = tx + rect.x;
        const top = ty + rect.y;
        const simple = (!m || (m[0] === 1 && !m[1] && !m[2] && m[3] === 1))
            && !(el.__clipPaths && el.__clipPaths.length);
        item.baseX = simple && left >= 0 && top >= 0 && (left + rect.width) * dpr <= canvas.width
            && (top + rect.height) * dpr <= canvas.height ? tx : null;
        item.baseY = ty;
        // Keep rotated, scaled and clipped DOM on the native path.
        if (tile && simple) {
            try {
                if (this._interactive) {
                    // DOM geometry is specified in CSS pixels even on high-DPI canvases.
                    (canvas as any).updateElementGeometry(box, {
                        canvasTransform: {e: left, f: top},
                        preserveHitTestOrder: true
                    });
                }
                ctx.drawImage(tile.image, tile.x, tile.y, tile.width, tile.height,
                    rect.x, rect.y, rect.width, rect.height);
                item.painted = true;
                return true;
            }
            catch (err) {
                item.tile = null;
            }
        }
        try {
            (ctx as any).drawElementImage(box, rect.x, rect.y, rect.width, rect.height);
            item.painted = true;
            return true;
        }
        catch (err) {
            item.failed = true;
            return false;
        }
    }

    settle() {
        if (this.painting || this._layoutTask) {
            return;
        }
        if (this._sizeChanged) {
            const task = this._layoutTask = {};
            // Finish the current brush before relayout. A refresh requested inside
            // painter.refresh can otherwise be cleared by ZRender's refresh stack.
            Promise.resolve().then(() => {
                if (this._layoutTask !== task) {
                    return;
                }
                if (this.painting) {
                    this._layoutTask = null;
                    return;
                }
                const el = this._sizeChanged;
                this._notifySizeChanged();
                if (el && el.__zr) {
                    el.markRedraw();
                    el.__zr.flush();
                }
                this.settle();
            });
            return;
        }
        if (this._deferred) {
            const el = this._deferred;
            this._deferred = null;
            el.markRedraw();
        }
        if (!this._waiters.length) {
            return;
        }
        let ok = true;
        for (const id in this._entries) {
            if (!hasOwn(this._entries, id)) {
                continue;
            }
            const item = this._entries[id];
            if (item.failed) {
                ok = false;
            }
            else if (!item.painted) {
                return;
            }
        }
        const fonts = this._layers.length && this._layers[0].ownerDocument.fonts;
        if (ok && fonts && fonts.status === 'loading' && fonts.addEventListener) {
            if (!this._waitingFonts) {
                this._waitingFonts = fonts;
                fonts.addEventListener('loadingdone', this._fontsDone);
            }
            return;
        }
        if (!this._waitingFonts || !ok) {
            this._stopFontWait();
            this._waiters.splice(0).forEach(resolve => resolve(ok));
        }
    }

    whenReady(timeout: number): Promise<boolean> {
        return new Promise<boolean>(resolve => {
            const done = (ok: boolean) => {
                clearTimeout(timer);
                resolve(ok);
            };
            const timer = setTimeout(() => {
                const index = this._waiters.indexOf(done);
                if (index >= 0) {
                    this._waiters.splice(index, 1);
                }
                if (!this._waiters.length) {
                    this._stopFontWait();
                }
                done(false);
            }, timeout);
            this._waiters.push(done);
            this.settle();
        });
    }

    clear() {
        this.painting = false;
        this._deferred = null;
        this._sizeChanged = null;
        this._layoutTask = null;
        this.sync([]);
        this._waiters.splice(0).forEach(resolve => resolve(false));
    }
}
