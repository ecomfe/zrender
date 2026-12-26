import { cubicRootAt } from '../../../../src/core/curve';

describe('cubicRootAt', function () {
    it('should find distinct roots in the unit interval when the cubic term vanishes', function () {
        const roots: number[] = [];
        expect(cubicRootAt(0, 4, 4, 0, 2.25, roots)).toBe(2);
        expect(roots.sort((a, b) => a - b)).toEqual([0.25, 0.75]);

        expect(cubicRootAt(0, 4, 4, 0, 3, roots)).toBe(1);
        expect(roots[0]).toBe(0.5);
        expect(cubicRootAt(0, -4, -4, 0, 0, roots)).toBe(2);
        expect(roots.sort((a, b) => a - b)).toEqual([0, 1]);
        expect(cubicRootAt(0, 4, 4, 0, 4, roots)).toBe(0);
    });

    it('should handle linear and constant coordinates', function () {
        const roots: number[] = [];
        expect(cubicRootAt(0, 1, 2, 3, 1.5, roots)).toBe(1);
        expect(roots[0]).toBe(0.5);
        expect(cubicRootAt(0, 1, 2, 3, 4, roots)).toBe(0);
        expect(cubicRootAt(1, 1, 1, 1, 1, roots)).toBe(0);
    });
});
