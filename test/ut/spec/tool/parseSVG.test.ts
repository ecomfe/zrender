/** @jest-environment jsdom */
import {parseSVG} from '../../../../src/tool/parseSVG';
import Rect from '../../../../src/graphic/shape/Rect';

describe('SVG gradients', function () {
    function fill(tag: string, attrs = '') {
        const {root} = parseSVG(
            '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80">'
            + '<defs><' + tag + ' id="paint" ' + attrs + '>'
            + '<stop offset="12.5%" stop-color="red"/>'
            + '</' + tag + '></defs>'
            + '<rect width="40" height="40" fill="url(#paint)"/></svg>',
            {}
        );
        return (root.childAt(0) as Rect).style.fill;
    }

    it('keeps fractions and resolves object bounding box percentages', function () {
        expect(fill('linearGradient', 'x1="-25%" y1="0.125" x2="125%" y2="75.5%"')).toMatchObject({
            x: -0.25, y: 0.125, x2: 1.25, y2: 0.755,
            colorStops: [{offset: 0.125}]
        });
        expect(fill('radialGradient', 'cx="10%" cy=".6" r="25%"')).toMatchObject({
            x: 0.1, y: 0.6, r: 0.25
        });
    });

    it('uses default object bounding box coordinates', function () {
        expect(fill('linearGradient')).toMatchObject({x: 0, y: 0, x2: 1, y2: 0});
        expect(fill('radialGradient')).toMatchObject({x: 0.5, y: 0.5, r: 0.5});
    });

    it('keeps user-space coordinates in user units', function () {
        expect(fill('linearGradient', 'gradientUnits="userSpaceOnUse" x1="2.5" x2="60"')).toMatchObject({
            global: true, x: 2.5, x2: 60
        });
    });
});
