import * as colorTool from '../../../../src/tool/color';

describe('colorTool', function () {

	it('skips HSL callbacks when parsing fails', function () {
		const update = jest.fn(() => 120);
		expect(colorTool.modifyHSL('not-a-color', update)).toBeUndefined();
		expect(update).not.toHaveBeenCalled();
		expect(colorTool.modifyHSL('red', update)).toBe('rgba(0,255,0,1)');
		expect(update).toHaveBeenCalledTimes(1);
	});

	it('returns undefined for invalid interpolation stops in the active interval', function () {
		expect(colorTool.lerp(0.5, ['not-a-color', 'red'])).toBeUndefined();
		expect(colorTool.lerp(0.5, ['red', 'not-a-color'], true)).toBeUndefined();
		expect(colorTool.lerp(0, ['red', 'not-a-color'])).toBe('rgba(255,0,0,1)');
		expect(colorTool.lerp(0.5, ['red', 'blue'])).toBe('rgba(128,0,128,1)');
	});

	([
		['rgba(17, 163, 69)', [17, 163, 69, 1]],
		['rgba(17, 163, 69, 0.5)', [17, 163, 69, 0.5]],
		['rgb(17, 163, 69)', [17, 163, 69, 1]],
		['rgb(2, 163, 254, 1)', [2, 163, 254, 1]],
		['rgb(2, 163, 254, 0.8)', [2, 163, 254, 0.8]],
		['rgb(2, 163, 254, 20%)', [2, 163, 254, 0.2]],
		['rgba(2, 163, 254, 50%)', [2, 163, 254, 0.5]],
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
});
