import * as colorTool from '../../../../src/tool/color';

describe('colorTool', function () {

	([
		['rgba(17, 163, 69)', [17, 163, 69, 1]],
		['rgba(17, 163, 69, 0.5)', [17, 163, 69, 0.5]],
		['rgb(17, 163, 69)', [17, 163, 69, 1]],
		['rgb(2, 163, 254, 1)', [2, 163, 254, 1]],
		['rgb(2, 163, 254, 0.8)', [2, 163, 254, 0.8]],
		['rgb(2, 163, 254, 20%)', [2, 163, 254, 0.2]],
		['rgba(2, 163, 254, 50%)', [2, 163, 254, 0.5]],
		['rgb(1e2, 0, 0)', [100, 0, 0, 1]],
		['rgba(2.55E+2, 5e-1, 0)', [255, 1, 0, 1]],
		['rgba(25%, 50%, 100%)', [64, 128, 255, 1]],
		['rgba(1.2e2, 0, 4.6, 0.25)', [120, 0, 5, 0.25]],
		['hsl(0.5turn, 100%, 50%)', [0, 255, 255, 1]],
		['hsl(3.14159rad, 100%, 50%)', [0, 255, 255, 1]],
		['hsl(200grad, 100%, 50%)', [0, 255, 255, 1]],
		['hsla(-0.25TURN, 100%, 50%, 50%)', [128, 0, 255, 0.5]],
		['hsl(480deg, 100%, 50%)', [0, 255, 0, 1]],
		['rebeccapurple', [102, 51, 153, 1]],
		['#14c4ba00', [20, 196, 186, 0]],
		['#14c4bacc', [20, 196, 186, 0.8]],
		['#14c4ba', [20, 196, 186, 1]],
		['#07f0', [0, 119, 255, 0]],
		['#07fc', [0, 119, 255, 0.8]],
		['#07f', [0, 119, 255, 1]],
		['red', [255, 0, 0, 1]],
		['blue', [0, 0, 255, 1]]
	] as [string, number[]][]).forEach(([colorStr, colorRes]) => {
		it(`'${colorStr}' should be converted to [${colorRes.join(', ')}]`, function () {
			expect(colorTool.parse(colorStr)).toEqual(colorRes);
		});
	});

	it('wraps negative turns like the corresponding angle in degrees', function () {
		expect(colorTool.parse('hsl(-0.25turn, 100%, 50%)')).toEqual(colorTool.parse('hsl(270, 100%, 50%)'));
	});

	it('does not cache colors with missing components', function () {
		['rgb(255, 0, 0,)', 'rgba(1,,3,1)', 'hsla(120, 100%, 50%, \t)'].forEach(str => {
			const out = [1, 2, 3, 1];
			expect(colorTool.parse(str, out)).toBeUndefined();
			expect(out).toEqual([1, 2, 3, 1]);
			expect(colorTool.parse(str)).toBeUndefined();
		});
	});
});
