/**
 * @jest-environment jsdom
 */
import CanvasPainter from '../../../../src/canvas/Painter';
import {init, registerPainter} from '../zrender';

registerPainter('canvas', CanvasPainter);

describe('CanvasPainter', function () {
    it('resizes an existing canvas initialized without explicit dimensions', function () {
        const canvas = document.createElement('canvas');
        jest.spyOn(canvas, 'getContext').mockReturnValue({
            clearRect: jest.fn(),
            restore: jest.fn(),
            save: jest.fn()
        } as unknown as CanvasRenderingContext2D);
        const zr = init(canvas, {renderer: 'canvas', devicePixelRatio: 1, ssr: true});

        try {
            zr.resize({width: 640});
            zr.resize({height: 360});
            zr.resize({devicePixelRatio: 2});
            expect([zr.getWidth(), zr.getHeight()]).toEqual([300, 150]);
            expect([canvas.width, canvas.height]).toEqual([600, 300]);

            zr.resize({width: 640, height: 360, devicePixelRatio: 2});
            expect([zr.getWidth(), zr.getHeight()]).toEqual([640, 360]);
            expect([canvas.width, canvas.height]).toEqual([1280, 720]);

            zr.resize({devicePixelRatio: 1});
            expect([zr.getWidth(), zr.getHeight()]).toEqual([640, 360]);
            expect([canvas.width, canvas.height]).toEqual([640, 360]);
        }
        finally {
            zr.dispose();
        }
    });
});
