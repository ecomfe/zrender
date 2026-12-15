import Group from '../../../../src/graphic/Group';
import Rect from '../../../../src/graphic/shape/Rect';
import SVGPainter from '../../../../src/svg/Painter';
import { init, registerPainter } from '../../../../src/zrender';


describe('SVG animation', function () {

    it('keeps the parent transform when scaling a child around its origin', function () {
        registerPainter('svg', SVGPainter);
        const zr = init(null, {renderer: 'svg', ssr: true, width: 100, height: 100});

        try {
            const group = new Group({x: 10, y: 20, scaleX: 2, scaleY: 3});
            const rect = new Rect({
                originX: 4,
                originY: 5,
                shape: {x: 0, y: 0, width: 8, height: 10}
            });
            group.add(rect);
            zr.add(group);
            rect.animate().when(600, {scaleX: 3, scaleY: 3}).start();

            const svg = (zr.painter as SVGPainter).renderToString();
            expect(svg).toContain('transform-origin="4px 5px"');
            expect(svg).toContain('transform:matrix(2,0,0,3,14,30);');
            expect(svg).toContain('transform:matrix(2,0,0,3,14,30) scale(3,3);');
        }
        finally {
            zr.dispose();
        }
    });

});
