import { cubicProjectPoint, quadraticProjectPoint } from '../../../../src/core/curve';
import { containStroke as cubicStroke } from '../../../../src/contain/cubic';
import { containStroke as quadraticStroke } from '../../../../src/contain/quadratic';

describe('curve projection', function () {
    it('keeps the exact end of a cubic', function () {
        const out = [0, 0];
        expect(cubicProjectPoint(0, 0, 10, 10, 20, 5, 10000, 0, 10000, 0, out)).toBe(0);
        expect(out).toEqual([10000, 0]);
        expect(cubicStroke(0, 0, 10, 10, 20, 5, 10000, 0, 1, 10000, 0)).toBe(true);
    });

    it('keeps the exact end of a quadratic', function () {
        const out = [0, 0];
        expect(quadraticProjectPoint(0, 0, 10, 10, 10000, 0, 10000, 0, out)).toBe(0);
        expect(out).toEqual([10000, 0]);
        expect(quadraticStroke(0, 0, 10, 10, 10000, 0, 1, 10000, 0)).toBe(true);
    });

    it('still refines the closest sample when the projection lies between samples', function () {
        const out = [0, 0];
        expect(quadraticProjectPoint(0, 0, 50, 0, 100, 0, 37, 2, out)).toBeCloseTo(2, 5);
        expect(out[0]).toBeCloseTo(37, 2);
        expect(cubicProjectPoint(0, 0, 30, 0, 60, 0, 90, 0, 33.3, 2, out)).toBeCloseTo(2, 5);
        expect(out[0]).toBeCloseTo(33.3, 2);
    });
});
