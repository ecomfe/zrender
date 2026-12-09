import CanvasPainter from '../../../../src/canvas/Painter';
import Storage from '../../../../src/Storage';
import Rect from '../../../../src/graphic/shape/Rect';

function createPainter() {
    const context = {
        save: jest.fn(), restore: jest.fn(), clearRect: jest.fn(),
        setTransform: jest.fn(), beginPath: jest.fn(), rect: jest.fn(),
        clip: jest.fn(), fill: jest.fn(), stroke: jest.fn(), setLineDash: jest.fn()
    };
    const canvas = {
        width: 400, height: 200,
        getContext: () => context
    } as unknown as HTMLCanvasElement;
    const storage = new Storage();
    const painter = new CanvasPainter(canvas, storage, {
        width: 400, height: 200, useDirtyRect: true, devicePixelRatio: 1
    }, 1);
    const rects = [20, 300].map(function (x) {
        const rect = new Rect({shape: {x, y: 20, width: 20, height: 20}, style: {fill: 'red'}});
        rect.beforeBrush = jest.fn();
        storage.addRoot(rect);
        return rect;
    });
    return {painter, storage, rects, context};
}

describe('CanvasPainter dirty rectangles', function () {
    it('repaints every separate region cleared in one refresh', function () {
        const {painter, rects, context} = createPainter();
        painter.refresh();
        jest.clearAllMocks();
        rects.forEach(rect => rect.setStyle({fill: 'blue'}));
        painter.refresh();
        expect(context.clearRect).toHaveBeenCalledTimes(2);
        rects.forEach(rect => expect(rect.beforeBrush).toHaveBeenCalledTimes(1));
    });

    it('records paint bounds on the initial full paint', function () {
        const {painter, rects} = createPainter();
        painter.refresh();
        rects.forEach(rect => expect(rect.getPrevPaintRect()).toEqual(rect.getPaintRect()));
    });

    it('paints unchanged elements when a full refresh is requested', function () {
        const {painter, rects, context} = createPainter();
        painter.refresh();
        jest.clearAllMocks();
        painter.refresh({paintAll: true});
        expect(context.clearRect).toHaveBeenCalledWith(0, 0, 400, 200);
        rects.forEach(rect => expect(rect.beforeBrush).toHaveBeenCalledTimes(1));
    });

    it('repaints unchanged elements after resizing the canvas', function () {
        const {painter, rects, context} = createPainter();
        painter.refresh();
        jest.clearAllMocks();
        painter.resize(600, 300);
        expect(painter.getWidth()).toBe(600);
        expect(painter.getHeight()).toBe(300);
        expect(context.clearRect).toHaveBeenCalledWith(0, 0, 600, 300);
        rects.forEach(rect => expect(rect.beforeBrush).toHaveBeenCalledTimes(1));
    });

    it('clears both old and new bounds when an element moves', function () {
        const {painter, rects, context} = createPainter();
        painter.refresh();
        jest.clearAllMocks();
        rects[0].setShape({x: 150});
        painter.refresh();
        for (const point of [30, 160]) {
            expect(context.clearRect.mock.calls.some(([x, y, width, height]) =>
                x <= point && x + width >= point && y <= 30 && y + height >= 30
            )).toBe(true);
        }
        expect(rects[0].beforeBrush).toHaveBeenCalledTimes(1);
    });

    it('clears the previous bounds of a removed element', function () {
        const {painter, storage, rects, context} = createPainter();
        painter.refresh();
        jest.clearAllMocks();
        storage.delRoot(rects[0]);
        painter.refresh();
        expect(context.clearRect.mock.calls.some(([x, y, width, height]) =>
            x <= 30 && x + width >= 30 && y <= 30 && y + height >= 30
        )).toBe(true);
        expect(rects[0].beforeBrush).not.toHaveBeenCalled();
    });
});
