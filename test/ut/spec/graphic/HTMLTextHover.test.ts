/** @jest-environment jsdom */
import HTMLText from '../../../../src/graphic/HTMLText';
import HTMLTextManager from '../../../../src/canvas/HTMLTextManager';

describe('HTMLText hover states', () => {
    const canvasProto = HTMLCanvasElement.prototype;
    const savedContent = Object.getOwnPropertyDescriptor(canvasProto, 'content');
    const savedContext = Object.getOwnPropertyDescriptor(window, 'CanvasRenderingContext2D');
    let canvas: HTMLCanvasElement;
    let node: HTMLElement;
    let el: HTMLText;
    let manager: HTMLTextManager;
    let draw: jest.Mock;
    let normalDirty: boolean;
    let zr: {refresh: jest.Mock, refreshHover: jest.Mock, flush: () => void, painter: {getType: () => string}};

    function paint() {
        const event = new Event('paint');
        Object.defineProperty(event, 'changedElements', {value: [node.parentElement]});
        canvas.dispatchEvent(event);
    }

    beforeEach(() => {
        jest.spyOn(canvasProto, 'getContext').mockReturnValue(null);
        Object.defineProperty(canvasProto, 'content', {value: '', configurable: true});
        draw = jest.fn();
        Object.defineProperty(window, 'CanvasRenderingContext2D', {
            configurable: true, value: {prototype: {drawElementImage: draw}}
        });
        canvas = document.body.appendChild(document.createElement('canvas'));
        node = document.createElement('button');
        el = new HTMLText({style: {html: node, text: 'fallback', width: 60, height: 20}});
        manager = new HTMLTextManager();
        const ctx = {canvas, drawElementImage: draw} as unknown as CanvasRenderingContext2D;
        normalDirty = false;
        zr = {
            painter: {getType: () => 'canvas'},
            refresh: jest.fn(() => { normalDirty = true; }),
            refreshHover: jest.fn(),
            flush: () => {
                if (normalDirty) {
                    normalDirty = false;
                    manager.draw(ctx, el);
                }
                manager.settle();
            }
        };
        manager.draw(ctx, el);
        el.__zr = zr as any;
        paint();
    });

    afterEach(() => {
        manager.clear();
        canvas.remove();
        delete (canvasProto as any).content;
        delete (window as any).CanvasRenderingContext2D;
        if (savedContent) {
            Object.defineProperty(canvasProto, 'content', savedContent);
        }
        if (savedContext) {
            Object.defineProperty(window, 'CanvasRenderingContext2D', savedContext);
        }
        jest.restoreAllMocks();
    });

    it.each([false, true])('keeps DOM paint and readiness on the normal layer (forced: %s)', async forced => {
        expect(await manager.whenReady(25)).toBe(true);
        const state = el.ensureState('emphasis');
        state.hoverLayer = !forced;
        state.style = {opacity: 0.5};
        if (forced) {
            el.useStates(['emphasis'], true, true);
        }
        else {
            el.useState('emphasis');
        }
        zr.flush();
        draw.mockClear();
        zr.refresh.mockClear();
        zr.refreshHover.mockClear();

        node.textContent = 'updated';
        paint();
        expect(await manager.whenReady(25)).toBe(true);
        expect(draw).toHaveBeenCalledTimes(1);
        expect(zr.refresh).toHaveBeenCalled();
        expect(zr.refreshHover).not.toHaveBeenCalled();
        expect(el.__inHover).toBeFalsy();
        expect(el.style.opacity).toBe(0.5);
    });
});
