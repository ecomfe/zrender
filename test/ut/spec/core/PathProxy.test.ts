import PathProxy from '../../../../src/core/PathProxy';
import { createFromString } from '../../../../src/tool/path';

describe('rotated arc bounds', function () {
    it('measures an SVG half ellipse in the rotated coordinate system', function () {
        const path = createFromString('M10 25 A5 2 90 0 1 10 15');
        const rect = path.getBoundingRect();
        expect(rect.x).toBeCloseTo(8);
        expect(rect.y).toBeCloseTo(15);
        expect(rect.width).toBeCloseTo(2);
        expect(rect.height).toBeCloseTo(10);
    });

    it('includes interior extrema of a tilted ellipse', function () {
        const path = new PathProxy();
        path.addData(PathProxy.CMD.A, 0, 0, 7, 1, 0, 2 * Math.PI, Math.PI / 4, 1);
        const rect = path.getBoundingRect();
        expect(rect.x).toBeCloseTo(-5);
        expect(rect.y).toBeCloseTo(-5);
        expect(rect.width).toBeCloseTo(10);
        expect(rect.height).toBeCloseTo(10);
    });

    it('starts the next line at the rotated end of a reverse arc', function () {
        const path = new PathProxy();
        path.addData(PathProxy.CMD.A, 0, 0, 5, 2, 0, -Math.PI / 2, Math.PI / 2, 0);
        path.lineTo(1, 1);
        const rect = path.getBoundingRect();
        expect(rect.x).toBeCloseTo(0);
        expect(rect.y).toBeCloseTo(0);
        expect(rect.width).toBeCloseTo(2);
        expect(rect.height).toBeCloseTo(5);
    });
});
