/** @jest-environment jsdom */
import {clientToLocal} from '../../../../src/core/event';
import {ZRRawMouseEvent} from '../../../../src/core/types';

function createViewport(scale: number) {
    const element = document.createElement('div');
    document.body.appendChild(element);
    Object.defineProperties(element, {
        offsetWidth: {value: 200}, offsetHeight: {value: 100}
    });
    jest.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
        return this.style.left === '0px' ? 0 : 200;
    });
    jest.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
        return this.style.top === '0px' ? 0 : 100;
    });
    jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        const x = this === element || this.style.left === '0px' ? 0 : 200;
        const y = this === element || this.style.top === '0px' ? 0 : 100;
        const width = this === element ? 200 * scale : 0;
        const height = this === element ? 100 * scale : 0;
        return {
            x: 10 + x * scale, y: 20 + y * scale,
            left: 10 + x * scale, top: 20 + y * scale,
            right: 10 + x * scale + width, bottom: 20 + y * scale + height,
            width, height, toJSON: () => ({})
        };
    });
    return element;
}

describe('clientToLocal', function () {
    afterEach(function () {
        jest.restoreAllMocks();
        document.body.innerHTML = '';
    });

    it.each([0.75, 1.5, 2])('transforms rendered offsets at scale %s', function (scale) {
        const element = createViewport(scale);
        const event = {
            clientX: 10 + 40 * scale, clientY: 20 + 30 * scale,
            offsetX: 40 * scale, offsetY: 30 * scale
        } as ZRRawMouseEvent;
        const result = clientToLocal(element, event, {});
        expect(result.zrX).toBeCloseTo(40);
        expect(result.zrY).toBeCloseTo(30);
    });

    it('retains native offsets for an unscaled viewport', function () {
        const element = createViewport(1);
        const result = clientToLocal(element, {
            clientX: 50, clientY: 50, offsetX: 17, offsetY: 19
        } as ZRRawMouseEvent, {});
        expect(result).toEqual({zrX: 17, zrY: 19});
    });

    it('retains the forced viewport calculation', function () {
        const element = createViewport(1.5);
        const result = clientToLocal(element, {
            clientX: 70, clientY: 65, offsetX: 99, offsetY: 99
        } as ZRRawMouseEvent, {}, true);
        expect(result.zrX).toBeCloseTo(40);
        expect(result.zrY).toBeCloseTo(30);
    });

    it('retains native offsets when viewport coordinates are unavailable', function () {
        const element = createViewport(1.5);
        const result = clientToLocal(element, {offsetX: 17, offsetY: 19} as ZRRawMouseEvent, {});
        expect(result).toEqual({zrX: 17, zrY: 19});
    });

    it('retains native offsets for a pre-created canvas', function () {
        createViewport(1.5);
        const canvas = document.createElement('canvas');
        const result = clientToLocal(canvas, {
            clientX: 70, clientY: 65, offsetX: 17, offsetY: 19
        } as ZRRawMouseEvent, {});
        expect(result).toEqual({zrX: 17, zrY: 19});
    });
});
