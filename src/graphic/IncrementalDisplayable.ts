/**
 * Displayable for incremental rendering. It will be rendered in a separate layer
 * IncrementalDisplay have two main methods. `clearDisplayables` and `addDisplayables`
 * addDisplayables will render the added displayables incremetally.
 *
 * It use a notClear flag to tell the painter don't clear the layer if it's the first element.
 *
 * It's not available for SVG rendering.
 */
import Displayble from './Displayable';
import BoundingRect from '../core/BoundingRect';
import { MatrixArray } from '../core/matrix';
import Group from './Group';
import { INCREMENTAL_ID_TRUE_COMPAT } from '../core/types';
import { createObject } from '../core/util';
import Storage from '../Storage';
import type { ZRenderType } from '../zrender';
import { REDRAW_BIT } from './constants';

const m: MatrixArray = [];
// TODO Style override ?

export default class IncrementalDisplayable extends Displayble {

    notClear: boolean = true

    incremental = INCREMENTAL_ID_TRUE_COMPAT

    private _displayables: Displayble[] = []
    private _temporaryDisplayables: Displayble[] = []

    private _cursor = 0

    // Text can expand into multiple leaves, including asynchronous HTMLText.
    // Only batches containing text need a retained, flattened draw list.
    private _textStorage: Storage
    private _painted: Displayble[]
    private _incrementalPass: object

    getTextDisplayList() {
        return this._textStorage && this._textStorage.getDisplayList();
    }

    getPaintCursor(pass: object) {
        if (this._incrementalPass !== pass) {
            this._incrementalPass = pass;
            return 0;
        }
        return this._painted ? this._painted.length : this._cursor;
    }

    private _registerChild(child: Displayble) {
        child.parent = this as unknown as Group;
        this._textStorage.addRoot(child);
        if (this.__zr) {
            child.addSelfToZr(this.__zr);
        }
    }

    addSelfToZr(zr: ZRenderType) {
        super.addSelfToZr(zr);
        if (this._textStorage) {
            this._displayables.forEach(child => child.addSelfToZr(zr));
        }
    }

    removeSelfFromZr(zr: ZRenderType) {
        if (this._textStorage) {
            this._displayables.forEach(child => child.removeSelfFromZr(zr));
        }
        super.removeSelfFromZr(zr);
    }

    traverse<T>(
        cb: (this: T, el: this) => void,
        context: T
    ) {
        cb.call(context, this);
    }

    useStyle() {
        // Use an empty style
        // PENDING
        this.style = createObject();
    }

    protected _useHoverStyle() {
        // Use an empty style
        // PENDING
        this.__hoverStyle = null;
    }

    // getCurrentCursor / updateCursorAfterBrush
    // is used in graphic.ts. It's not provided for developers
    getCursor() {
        return this._cursor;
    }
    // Update cursor after brush.
    innerAfterBrush() {
        this._cursor = this._displayables.length;
        if (this._textStorage) {
            this._painted = this.getTextDisplayList().slice();
        }
    }

    clearDisplaybles() {
        if (this._textStorage) {
            this._displayables.forEach(child => {
                if (this.__zr) {
                    child.removeSelfFromZr(this.__zr);
                }
                child.parent = null;
            });
            this._textStorage = null;
            this._painted = null;
        }
        this._rect = null;
        this._displayables = [];
        this._temporaryDisplayables = [];
        this._cursor = 0;
        this.markRedraw();

        this.notClear = false;
    }

    clearTemporalDisplayables() {
        this._temporaryDisplayables = [];
    }

    addDisplayable(displayable: Displayble, notPersistent?: boolean) {
        if (notPersistent) {
            this._temporaryDisplayables.push(displayable);
        }
        else {
            this._rect = null;
            this._displayables.push(displayable);
            if (this._textStorage) {
                this._registerChild(displayable);
            }
            else if (displayable.type === 'html-text' || displayable.type === 'text'
                || displayable.getTextContent()) {
                this._textStorage = new Storage();
                this._displayables.forEach(child => this._registerChild(child));
                this._painted = [];
                this.notClear = false;
            }
        }
        this.markRedraw();
    }

    addDisplayables(displayables: Displayble[], notPersistent?: boolean) {
        notPersistent = notPersistent || false;
        for (let i = 0; i < displayables.length; i++) {
            this.addDisplayable(displayables[i], notPersistent);
        }
    }

    getDisplayables(): Displayble[] {
        return this._displayables;
    }

    getTemporalDisplayables(): Displayble[] {
        return this._temporaryDisplayables;
    }

    eachPendingDisplayable(cb: (displayable: Displayble) => void) {
        for (let i = this._cursor; i < this._displayables.length; i++) {
            cb && cb(this._displayables[i]);
        }
        for (let i = 0; i < this._temporaryDisplayables.length; i++) {
            cb && cb(this._temporaryDisplayables[i]);
        }
    }

    update() {
        this.updateTransform();
        if (this._textStorage) {
            // Follow the normal update path for attached labels, clips and Text
            // children, preserving the insertion order of the batch.
            this._textStorage.updateDisplayList(false, true);
            const list = this.getTextDisplayList();
            let replay = this.__dirty && this._cursor === this._displayables.length;
            for (let i = 0; !replay && i < this._painted.length; i++) {
                replay = list[i] !== this._painted[i] || !!(list[i].__dirty & REDRAW_BIT);
            }
            if (replay) {
                this.__dirty |= REDRAW_BIT;
                this._rect = null;
                this.notClear = false;
            }
            else if (list.length > this._painted.length) {
                // A previously ignored tail can reappear without an append.
                this.__dirty |= REDRAW_BIT;
            }
        }
        else {
            for (let i = this._cursor; i < this._displayables.length; i++) {
                const displayable = this._displayables[i];
                displayable.parent = this as unknown as Group;
                displayable.update();
                displayable.parent = null;
            }
        }
        for (let i = 0; i < this._temporaryDisplayables.length; i++) {
            const displayable = this._temporaryDisplayables[i];
            // PENDING
            displayable.parent = this as unknown as Group;
            displayable.update();
            displayable.parent = null;
        }
    }

    getBoundingRect() {
        if (!this._rect) {
            const rect = new BoundingRect(Infinity, Infinity, -Infinity, -Infinity);
            for (let i = 0; i < this._displayables.length; i++) {
                const displayable = this._displayables[i];
                const childRect = displayable.getBoundingRect().clone();
                if (displayable.needLocalTransform()) {
                    childRect.applyTransform(displayable.getLocalTransform(m));
                }
                rect.union(childRect);
            }
            this._rect = rect;
        }
        return this._rect;
    }

    contain(x: number, y: number): boolean {
        const localPos = this.transformCoordToLocal(x, y);
        const rect = this.getBoundingRect();

        if (rect.contain(localPos[0], localPos[1])) {
            for (let i = 0; i < this._displayables.length; i++) {
                const displayable = this._displayables[i];
                if (displayable.contain(x, y)) {
                    return true;
                }
            }
        }
        return false;
    }

}