import PathProxy from '../../../../src/core/PathProxy';
import { contain } from '../../../../src/contain/path';

describe('contain', function () {
    it('should count both crossings when the cubic y coordinate is quadratic', function () {
        const path = new PathProxy();
        const endX = 121 + 56.66666666666667;
        path.moveTo(242, 380);
        path.bezierCurveTo(242, 390, endX, 390, endX, 380);
        path.lineTo(121, 380);

        // At y = 385 the two crossings are near x = 185 and x = 235.
        expect(contain(path, 210, 385)).toBe(true);
        expect(contain(path, 180, 385)).toBe(false);
        expect(contain(path, 240, 385)).toBe(false);
    });

    it('should not reuse previous extrema for a monotone cubic', function () {
        const path = new PathProxy();
        path.moveTo(5, 27);
        path.bezierCurveTo(5, 15, 5, 7, 5, 3);
        path.lineTo(0, 3);
        path.lineTo(-2, 27);
        path.closePath();

        // The preceding curve has y = (t - 4)^3, with a stationary point outside the segment.
        const other = new PathProxy();
        other.moveTo(4, -64);
        other.bezierCurveTo(4, -48, 4, -36, 4, -27);
        other.lineTo(0, -27);
        other.lineTo(0, -64);
        other.closePath();

        expect(contain(other, 2, -43)).toBe(true);
        // At y = 9 the left edge is at x = -0.5.
        expect(contain(path, -1, 9)).toBe(false);
        expect(contain(path, 2, 9)).toBe(true);
    });
});
