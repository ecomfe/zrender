/** @jest-environment jsdom */
import { HTMLText, Text, TSpan, supportsHTMLText } from '../zrender';
import Layer from '../../../../src/canvas/Layer';
import HTMLTextManager from '../../../../src/canvas/HTMLTextManager';

describe('HTMLText', () => {
    const canvasProto = HTMLCanvasElement.prototype as any;
    const savedContent = Object.getOwnPropertyDescriptor(canvasProto, 'content');
    const savedContext = Object.getOwnPropertyDescriptor(window, 'CanvasRenderingContext2D');
    let node: HTMLElement;
    let canvas: HTMLCanvasElement;
    let ctx: CanvasRenderingContext2D;
    let el: HTMLText;
    let manager: HTMLTextManager;
    let draw: jest.Mock;

    function paint(changedElements: Element[]) {
        const event = new Event('paint');
        Object.defineProperty(event, 'changedElements', {value: changedElements});
        canvas.dispatchEvent(event);
    }

    beforeEach(() => {
        // Force ZRender's built-in text metrics fallback in jsdom.
        jest.spyOn(canvasProto, 'getContext').mockReturnValue(null);
        draw = jest.fn();
        Object.defineProperty(canvasProto, 'content', {value: '', configurable: true});
        Object.defineProperty(window, 'CanvasRenderingContext2D', {
            configurable: true, value: {prototype: {drawElementImage: draw}}
        });
        canvas = document.createElement('canvas');
        document.body.appendChild(canvas);
        ctx = {canvas, drawElementImage: draw} as any;
        node = document.createElement('button');
        el = new HTMLText({style: {
            html: node, width: 61, height: 24, align: 'center', verticalAlign: 'bottom', x: 40, y: 30
        }});
        manager = new HTMLTextManager();
    });

    afterEach(() => {
        manager.clear();
        canvas.remove();
        delete canvasProto.content;
        delete (window as any).CanvasRenderingContext2D;
        if (savedContent) {
            Object.defineProperty(canvasProto, 'content', savedContent);
        }
        if (savedContext) {
            Object.defineProperty(window, 'CanvasRenderingContext2D', savedContext);
        }
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    it('allows selection only inside drawable canvas content', () => {
        const layer = new Layer(canvas, null, 1);
        const allow = (target: Node) => (layer.dom as any).onselectstart({target, currentTarget: canvas});
        canvas.appendChild(node);
        expect(allow(node)).toBe(false);
        canvas.setAttribute('content', 'drawable');
        expect(allow(canvas)).toBe(false);
        expect(allow(node)).toBe(true);
    });

    it('requires both the canvas attribute and the 2D API', () => {
        expect(supportsHTMLText()).toBe(true);
        delete canvasProto.content;
        expect(supportsHTMLText()).toBe(false);
        canvasProto.content = '';
        delete (window as any).CanvasRenderingContext2D;
        expect(supportsHTMLText()).toBe(false);
    });

    it('aligns in logical pixels without mounting fixed-size labels', () => {
        expect(el.getBoundingRect()).toMatchObject({x: 9.5, y: 6, width: 61, height: 24});
        expect(node.parentNode).toBeNull();
    });

    it('replaces a native leaf when switching back to ordinary text', () => {
        const text = new Text({style: {html: node, width: 20, height: 10, text: 'test'}});
        text.update();
        expect(text.childrenRef()[0]).toBeInstanceOf(HTMLText);
        text.setStyle('html', null);
        text.update();
        expect(text.childrenRef()[0].constructor).toBe(TSpan);
    });

    it('ignores paints queued for unrelated elements before initial layout', async () => {
        expect(manager.draw(ctx, el)).toBe(false);
        paint([document.createElement('div')]);
        expect(manager.draw(ctx, el)).toBe(false);
        expect(draw).not.toHaveBeenCalled();
        const pending = manager.whenReady(1000);
        paint([node.parentElement]);
        expect(manager.draw(ctx, el)).toBe(true);
        expect(draw).toHaveBeenCalledWith(node.parentElement, 9.5, 6, 61, 24);
        manager.settle();
        expect(await pending).toBe(true);
    });

    it('removes listeners, the wrapper and the owned content attribute', () => {
        const remove = jest.spyOn(canvas, 'removeEventListener');
        manager.draw(ctx, el);
        manager.sync([], 100, 100);
        expect(remove).toHaveBeenCalledWith('paint', expect.any(Function));
        expect(canvas.childNodes.length).toBe(0);
        expect(canvas.hasAttribute('content')).toBe(false);
        expect(node.parentNode).toBeNull();
        expect(manager.isActive()).toBe(false);
    });

    it('preserves a caller-owned opt-in and leaves unrelated nodes alone', () => {
        canvas.setAttribute('content', 'drawable');
        const sibling = canvas.appendChild(document.createElement('span'));
        manager.draw(ctx, el);
        manager.clear();
        expect(canvas.getAttribute('content')).toBe('drawable');
        expect(canvas.firstChild).toBe(sibling);
    });

    it('never steals a node from an existing owner', () => {
        const owner = document.createElement('div');
        owner.appendChild(node);
        expect(manager.draw(ctx, el)).toBe(false);
        expect(node.parentNode).toBe(owner);
    });

    it('routes covered DOM input to the foreground and restores native input when exposed', () => {
        manager.draw(ctx, el);
        const foreground = new TSpan({style: {text: 'cover'}});
        const findHover = jest.fn(() => ({topTarget: foreground}));
        const dispatchNativeEvent = jest.fn(() => true);
        el.__zr = {
            painter: {getViewportRoot: () => canvas},
            handler: {findHover, proxy: {dispatchNativeEvent}}
        } as any;
        const click = jest.fn();
        node.addEventListener('click', click);
        const input = () => new MouseEvent('click', {
            bubbles: true, cancelable: true, detail: 1, clientX: 40, clientY: 20
        });
        const covered = input();
        node.dispatchEvent(covered);
        expect(click).not.toHaveBeenCalled();
        expect(covered.defaultPrevented).toBe(true);
        expect(findHover).toHaveBeenCalledWith(40, 20);
        expect(dispatchNativeEvent).toHaveBeenCalledTimes(1);
        expect(dispatchNativeEvent).toHaveBeenCalledWith(covered);

        findHover.mockReturnValue({topTarget: el});
        const exposed = input();
        node.dispatchEvent(exposed);
        expect(click).toHaveBeenCalledTimes(1);
        expect(exposed.defaultPrevented).toBe(false);
        expect(dispatchNativeEvent).toHaveBeenCalledTimes(1);

        // Keyboard/programmatic activation has no pointer coordinates to test.
        node.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
        expect(click).toHaveBeenCalledTimes(2);
        expect(findHover).toHaveBeenCalledTimes(2);
    });

    it('blocks covered pointer handlers without suppressing compatibility mouse events', () => {
        manager.draw(ctx, el);
        const dispatchNativeEvent = jest.fn(() => false);
        el.__zr = {
            painter: {getViewportRoot: () => canvas},
            handler: {findHover: () => ({topTarget: new TSpan()}), proxy: {dispatchNativeEvent}}
        } as any;
        const down = jest.fn();
        node.addEventListener('pointerdown', down);
        const event = new MouseEvent('pointerdown', {bubbles: true, cancelable: true, clientX: 40, clientY: 20});
        node.dispatchEvent(event);
        expect(down).not.toHaveBeenCalled();
        expect(event.defaultPrevented).toBe(false);
        expect(dispatchNativeEvent).toHaveBeenCalledWith(event);
    });

    it('preserves page scrolling while routing wheel input away from a covered control', () => {
        manager.draw(ctx, el);
        const dispatchNativeEvent = jest.fn(() => true);
        el.__zr = {
            painter: {getViewportRoot: () => canvas},
            handler: {findHover: () => ({topTarget: new TSpan()}), proxy: {dispatchNativeEvent}}
        } as any;
        const wheel = jest.fn();
        node.addEventListener('wheel', wheel);
        const event = new WheelEvent('wheel', {bubbles: true, cancelable: true, clientX: 40, clientY: 20, deltaY: 10});
        node.dispatchEvent(event);
        expect(wheel).not.toHaveBeenCalled();
        expect(dispatchNativeEvent).toHaveBeenCalledWith(event);
        expect(event.defaultPrevented).toBe(false);
    });

    it('lets a native touch gesture finish when a foreground appears after touchstart', () => {
        manager.draw(ctx, el);
        const findHover = jest.fn(() => ({topTarget: el as TSpan}));
        const dispatchNativeEvent = jest.fn(() => true);
        el.__zr = {
            painter: {getViewportRoot: () => canvas},
            handler: {findHover, proxy: {dispatchNativeEvent}}
        } as any;
        const input = jest.fn();
        ['touchstart', 'touchmove', 'touchend'].forEach(type => node.addEventListener(type, input));
        const touch = (type: string) => {
            const event = new Event(type, {bubbles: true, cancelable: true});
            const touches = [{identifier: 1, clientX: 40, clientY: 20}];
            Object.defineProperty(event, 'changedTouches', {value: touches});
            Object.defineProperty(event, 'targetTouches', {value: type === 'touchend' ? [] : touches});
            node.dispatchEvent(event);
        };
        touch('touchstart');
        findHover.mockReturnValue({topTarget: new TSpan()});
        touch('touchmove');
        touch('touchend');
        expect(input).toHaveBeenCalledTimes(3);
        expect(dispatchNativeEvent).not.toHaveBeenCalled();
        touch('touchstart');
        expect(input).toHaveBeenCalledTimes(3);
        expect(dispatchNativeEvent).toHaveBeenCalledTimes(1);
    });

    it('returns false on a timeout but allows subsequent painted frames', async () => {
        jest.useFakeTimers();
        manager.draw(ctx, el);
        const pending = manager.whenReady(25);
        jest.advanceTimersByTime(26);
        expect(await pending).toBe(false);
        paint([node.parentElement]);
        manager.draw(ctx, el);
        expect(await manager.whenReady(25)).toBe(true);
    });

    it('waits for a reused node and releases pending paints on removal', async () => {
        manager.draw(ctx, el);
        expect(manager.isPending()).toBe(true);
        paint([node.parentElement]);
        manager.draw(ctx, el);
        expect(manager.isPending()).toBe(false);
        (canvas as any).requestPaint = jest.fn();
        el.setStyle('htmlRevision', 1);
        expect(manager.draw(ctx, el)).toBe(false);
        const ready = manager.whenReady(500);
        expect(manager.isPending()).toBe(true);
        paint([]);
        expect(manager.draw(ctx, el)).toBe(true);
        manager.settle();
        expect(await ready).toBe(true);
        el.setStyle('htmlRevision', 2);
        manager.draw(ctx, el);
        manager.sync([]);
        expect(manager.isPending()).toBe(false);
    });

    it('reports failed draws and recovers on a new paint', async () => {
        manager.draw(ctx, el);
        paint([node.parentElement]);
        draw.mockImplementationOnce(() => { throw new Error('paint unavailable'); });
        expect(manager.draw(ctx, el)).toBe(false);
        expect(await manager.whenReady(100)).toBe(false);
        paint([node.parentElement]);
        expect(manager.draw(ctx, el)).toBe(true);
        expect(await manager.whenReady(100)).toBe(true);
    });

    it('uses the viewport to detach and remount a fixed-size HTML leaf', () => {
        manager.draw(ctx, el);
        const wrapper = node.parentElement;
        manager.sync([el], 100, 100);
        expect(node.parentElement).toBe(wrapper);
        el.attr('x', 300);
        el.updateTransform();
        manager.sync([el], 100, 100);
        expect(node.isConnected).toBe(false);
        el.attr('x', 0);
        el.updateTransform();
        expect(manager.draw(ctx, el)).toBe(false);
        expect(node.isConnected).toBe(true);
        expect(node.parentElement).not.toBe(wrapper);
    });

    it('keeps native drawing if the geometry API is absent', () => {
        manager.draw(ctx, el);
        paint([node.parentElement]);
        expect(manager.prepareAtlas(ctx, [el], 0, 1, 1)).toBe(false);
        expect(manager.draw(ctx, el)).toBe(true);
        expect(draw).toHaveBeenCalledTimes(1);
    });

    it('does not reuse the previous bitmap while a DOM repaint is pending', () => {
        const layer = new Layer(canvas, null, 1);
        manager.draw(ctx, el);
        paint([node.parentElement]);
        manager.draw(ctx, el);
        el.__dirty = 0;
        el.attr('x', 10);
        el.updateTransform();
        expect(manager.translate(layer, [el], [el], 0, 1)).toBe(true);
        expect(layer.__htmlX).toBe(10);
        paint([node.parentElement]);
        expect(manager.translate(layer, [el], [el], 0, 1)).toBe(false);
    });

    it('rejects a pan if its source would reveal pixels clipped at the canvas edge', () => {
        const layer = new Layer(canvas, null, 1);
        el.attr('x', -25);
        el.updateTransform();
        manager.draw(ctx, el);
        paint([node.parentElement]);
        manager.draw(ctx, el);
        el.__dirty = 0;
        el.attr('x', 10);
        el.updateTransform();
        expect(manager.translate(layer, [el], [el], 0, 1)).toBe(false);
    });

    it('uses the brush DPR to reject a cached pan from a clipped high-DPI source', () => {
        const layer = new Layer(canvas, null, 2);
        // The right edge at 170.5 CSS pixels is clipped on a 300 pixel canvas at DPR 2.
        el.attr('x', 100);
        el.updateTransform();
        manager.draw(ctx, el, 2);
        paint([node.parentElement]);
        manager.draw(ctx, el, 2);
        el.__dirty = 0;
        el.attr('x', 10);
        el.updateTransform();
        expect(manager.translate(layer, [el], [el], 0, 1)).toBe(false);
    });

    it('waits for font loading and a new paint, then removes the font listener', async () => {
        const saved = Object.getOwnPropertyDescriptor(document, 'fonts');
        const fonts = Object.assign(new EventTarget(), {status: 'loading'});
        const cleanup = jest.spyOn(fonts, 'removeEventListener');
        Object.defineProperty(document, 'fonts', {configurable: true, value: fonts});
        try {
            (canvas as any).requestPaint = jest.fn();
            manager.draw(ctx, el);
            paint([node.parentElement]);
            manager.draw(ctx, el);
            const ready = manager.whenReady(500);
            let settled = false;
            ready.then(() => { settled = true; });
            fonts.status = 'loaded';
            fonts.dispatchEvent(new Event('loadingdone'));
            await Promise.resolve();
            expect(manager.isPending()).toBe(true);
            expect(settled).toBe(false);
            expect(cleanup).toHaveBeenCalledTimes(1);
            paint([]);
            await Promise.resolve();
            expect(settled).toBe(false);
            manager.draw(ctx, el);
            manager.settle();
            expect(await ready).toBe(true);
            fonts.status = 'loading';
            const abandoned = manager.whenReady(500);
            manager.clear();
            expect(await abandoned).toBe(false);
            expect(cleanup).toHaveBeenCalledTimes(2);
        }
        finally {
            if (saved) {
                Object.defineProperty(document, 'fonts', saved);
            }
            else {
                delete (document as any).fonts;
            }
        }
    });

    it('resolves every pending waiter on teardown', async () => {
        manager.draw(ctx, el);
        const waits = [manager.whenReady(1000), manager.whenReady(1000)];
        manager.clear();
        expect(await Promise.all(waits)).toEqual([false, false]);
    });

    it.each(['paint', 'clear', 'restart'])('defers intrinsic-size layout until a progressive pass ends: %s', async mode => {
        const clear = mode === 'clear';
        const width = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(61);
        el.setStyle('width', null);
        manager.draw(ctx, el);
        paint([node.parentElement]);
        manager.draw(ctx, el);
        const zr = {
            painter: {getType: () => 'canvas'},
            trigger: jest.fn(),
            refresh: jest.fn(),
            flush: jest.fn(() => {
                manager.draw(ctx, el);
                manager.settle();
            })
        };
        el.__zr = zr as any;
        manager.painting = true;
        width.mockReturnValue(100);
        paint([node.parentElement]);
        width.mockReturnValue(120);
        paint([node.parentElement]);
        const ready = manager.whenReady(500);
        expect(zr.trigger).not.toHaveBeenCalled();
        manager.painting = false;
        manager.settle();
        expect(manager.isPending()).toBe(true);
        // The notification must run outside the painter refresh stack.
        expect(zr.trigger).not.toHaveBeenCalled();
        if (clear) {
            manager.clear();
        }
        if (mode === 'restart') {
            manager.painting = true;
            await Promise.resolve();
            expect(zr.trigger).not.toHaveBeenCalled();
            expect(manager.isPending()).toBe(true);
            manager.painting = false;
            manager.settle();
        }
        expect(await ready).toBe(!clear);
        expect(zr.trigger).toHaveBeenCalledTimes(clear ? 0 : 1);
        expect(zr.flush).toHaveBeenCalledTimes(clear ? 0 : 1);
        if (!clear) {
            expect(zr.trigger).toHaveBeenCalledWith('htmltextsizechanged');
            expect(el.getBoundingRect().width).toBe(120);
        }
        expect(manager.isPending()).toBe(false);
    });
});
