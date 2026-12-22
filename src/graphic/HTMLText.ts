import TSpan, { TSpanProps, TSpanStyleProps } from './TSpan';
import BoundingRect from '../core/BoundingRect';
import { adjustTextX, adjustTextY } from '../contain/text';
import { TextAlign, TextVerticalAlign } from '../core/types';

export interface HTMLTextStyleProps extends TSpanStyleProps {
    /** One fresh element per label. No HTML strings are parsed. */
    html?: HTMLElement
    /** Increment after in-place updates to include the next paint in readiness. */
    htmlRevision?: number
    width?: number
    height?: number
    align?: TextAlign
    verticalAlign?: TextVerticalAlign
}

export interface HTMLTextProps extends TSpanProps {
    style?: HTMLTextStyleProps
}

export function supportsHTMLText(): boolean {
    if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined'
        || typeof CanvasRenderingContext2D === 'undefined') {
        return false;
    }
    return 'content' in HTMLCanvasElement.prototype
        && typeof (CanvasRenderingContext2D.prototype as any).drawElementImage === 'function';
}

/** A display-list leaf. Its inherited TSpan is the text-only fallback. */
class HTMLText extends TSpan<HTMLTextProps> {
    style: HTMLTextStyleProps;

    constructor(opts?: HTMLTextProps) {
        super(opts);
    }

    /** Set a new detached subtree. Fixed dimensions avoid synchronous browser layout. */
    setHTML(node: HTMLElement) {
        this.style.html = node;
        this.dirtyStyle();
        return this;
    }

    getBoundingRect(): BoundingRect {
        if (this._rect) {
            return this._rect;
        }
        const style = this.style;
        const node = style.html;
        if (!node || !supportsHTMLText() || (this.__zr && this.__zr.painter.getType() !== 'canvas')) {
            return super.getBoundingRect();
        }

        let width = style.width;
        let height = style.height;
        if (width == null || height == null) {
            const doc = node.ownerDocument;
            const mounted = node.parentElement;
            // Never reparent a live user-owned node just to measure it.
            const box = mounted || doc.createElement('div');
            if (!mounted && doc.body) {
                box.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;'
                    + 'display:grid;left:0;top:0;padding:0;margin:0;border:0;width:max-content;height:max-content';
                if (width != null) {
                    box.style.width = width + 'px';
                }
                box.appendChild(node);
                doc.body.appendChild(box);
            }
            try {
                width = width == null ? box.offsetWidth : width;
                height = height == null ? box.offsetHeight : height;
            }
            finally {
                if (!mounted && box.parentNode) {
                    box.removeChild(node);
                    box.parentNode.removeChild(box);
                }
            }
        }
        if (!(width > 0 && height > 0 && isFinite(width) && isFinite(height))) {
            return super.getBoundingRect();
        }
        return this._rect = new BoundingRect(
            adjustTextX(style.x || 0, width, style.align || 'left'),
            adjustTextY(style.y || 0, height, style.verticalAlign || 'top'),
            width, height
        );
    }
}

HTMLText.prototype.type = 'html-text';
HTMLText.prototype.culling = true;
export default HTMLText;
