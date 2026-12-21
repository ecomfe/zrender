import * as platform from '../../../../src/core/platform';
import { ensureFontMeasureInfo, measureWidth } from '../../../../src/contain/text';

describe('contain/text measureWidth', function () {

    // Fake measurer with per-char widths and a kerning pair ("11" is 1 narrower),
    // recording every distinct string it receives.
    const CHAR_W: Record<string, number> = { '1': 5, ':': 3 };
    function fakeMeasure(text: string) {
        let w = 0;
        for (let i = 0; i < text.length; i++) {
            w += CHAR_W[text[i]] != null ? CHAR_W[text[i]] : 7;
            if (i > 0 && text[i - 1] === '1' && text[i] === '1') {
                w -= 1;
            }
        }
        return w;
    }

    let oldMeasureText: typeof platform.platformApi.measureText;
    let measured: Set<string>;

    beforeEach(function () {
        oldMeasureText = platform.platformApi.measureText;
        measured = new Set();
        platform.setPlatformAPI({
            measureText(text: string) {
                measured.add(text);
                return { width: fakeMeasure(text) };
            }
        });
    });

    afterEach(function () {
        platform.setPlatformAPI({ measureText: oldMeasureText });
    });

    it('numeric-like text width equals whole-string measurement (kerning included)', function () {
        const info = ensureFontMeasureInfo('11px kerning-test-a');
        ['11:11:11', '12:34:56', '1,234.5', '-12.5%', '111', '0'].forEach(function (text) {
            expect(measureWidth(info, text)).toBe(fakeMeasure(text));
        });
    });

    it('distinct numeric-like texts do not reach the native measurer as whole strings', function () {
        const info = ensureFontMeasureInfo('11px bounded-test-b');
        const pad = (n: number) => (n < 10 ? '0' : '') + n;
        for (let s = 0; s < 86400; s += 3) {
            const text = pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60);
            measureWidth(info, text);
        }
        // Only single chars (ascii width map, 128) + char pairs (bounded) + init chars are measured.
        expect(measured.has('12:34:57')).toBe(false);
        expect(measured.size).toBeLessThan(128 + 17 * 17 + 2);
    });

    it('non numeric-like text is still measured as a whole string', function () {
        const info = ensureFontMeasureInfo('11px whole-test-c');
        measureWidth(info, 'Hello 12');
        expect(measured.has('Hello 12')).toBe(true);
    });
});
