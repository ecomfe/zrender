import {encodeCSS} from '../../../../src/core/dom';

describe('zrDOM', function() {

    describe('encodeCSS', () => {

        describe('basic escaping', () => {
            it.each([
                [';', '\\3b '],
                ['{', '\\7b '],
                ['}', '\\7d '],
                ['@', '\\40 '],
                ['<', '\\3c '],
                ['>', '\\3e '],
                ['a;b', 'a\\3b b'],
                ['a{b}c', 'a\\7b b\\7d c'],
                ['a@b', 'a\\40 b'],
                ['a<b>c', 'a\\3c b\\3e c'],
                [';{}@<>', '\\3b \\7b \\7d \\40 \\3c \\3e '],
                [';{}@<>\0\x01\x02\x0D\x0A\x10\x7f', '\\3b \\7b \\7d \\40 \\3c \\3e \\0 \\1 \\2 \\d \\a \\10 \\7f '],
                // should escape all target characters in a CSS declaration
                ['content: "a;b"; color: red;', 'content: "a\\3b b"\\3b  color: red\\3b ']
            ])('should escape %j', (input, expected) => {
                expect(encodeCSS(input)).toBe(expected);
            });
        });

        describe('existing CSS escape sequences', () => {
            it.each([
                ['\\;', '\\3b '],
                ['\\{', '\\7b '],
                ['\\}', '\\7d '],
                ['\\@', '\\40 '],
                ['\\<', '\\3c '],
                ['\\>', '\\3e '],
                ['\\\x0a', '\\a '],
                ['\\n', '\\n'],
                ['\\0', '\\0'],
                ['\\\n', '\\a '],
                ['\\\0', '\\0 '],
                ['\\\\;', '\\\\\\3b '],
                ['\\\\{', '\\\\\\7b '],
                ['\\\\}', '\\\\\\7d '],
                ['\\\\@', '\\\\\\40 '],
                ['\\\\<', '\\\\\\3c '],
                ['\\\\>', '\\\\\\3e '],
                ['\\\\\n', '\\\\\\a '],
                ['\\\\\0', '\\\\\\0 '],
                ['\\\\\\;', '\\\\\\3b '],
                ['\\\\\\{', '\\\\\\7b '],
                ['\\\\\\}', '\\\\\\7d '],
                ['\\\\\\@', '\\\\\\40 '],
                ['\\\\\\<', '\\\\\\3c '],
                ['\\\\\\>', '\\\\\\3e '],
                ['\\\\\\\n', '\\\\\\a '],
                ['\\\\\\\0', '\\\\\\0 '],
            ])('should handle existing escape sequence: %j', (input, expected) => {
                expect(encodeCSS(input)).toBe(expected);
            });

            it('should preserve unrelated CSS escape sequences', () => {
                expect(encodeCSS('\\a \\22 \\3c '))
                    .toBe('\\a \\22 \\3c ');
            });

            it('test idempotency', () => {
                expect(encodeCSS(encodeCSS(';')) === encodeCSS(';')).toBe(true);
                expect(encodeCSS(encodeCSS('\\;')) === encodeCSS('\\;')).toBe(true);
                expect(encodeCSS(encodeCSS('<')) === encodeCSS('<')).toBe(true);
                expect(encodeCSS(encodeCSS('\\<')) === encodeCSS('\\<')).toBe(true);
            });

            it('should correctly handle mixed escaped and unescaped delimiters', () => {
                expect(encodeCSS('a\\;b;c\\{d}e\\@f'))
                    .toBe('a\\3b b\\3b c\\7b d\\7d e\\40 f');
            });

            it('should handle delimiters at string boundaries', () => {
                expect(encodeCSS(';abc;')).toBe('\\3b abc\\3b ');
                expect(encodeCSS('{abc}')).toBe('\\7b abc\\7d ');
                expect(encodeCSS('<abc>')).toBe('\\3c abc\\3e ');
            });

            it('should not modify ordinary CSS content', () => {
                const css = 'color: red; background-color: rgb(0, 0, 0)';
                expect(encodeCSS(css))
                    .toBe('color: red\\3b  background-color: rgb(0, 0, 0)');
            });
        });

        describe('empty and non-string input', () => {
            it.each([
                [null, ''],
                [undefined, ''],
                ['', '']
            ])('should return an empty string for %j', (input, expected) => {
                expect(encodeCSS(input as any)).toBe(expected);
            });

            it.each([
                [0, '0'],
                [123, '123'],
                [true, 'true'],
                [false, 'false']
            ])('should convert %j to a string', (input, expected) => {
                expect(encodeCSS(input as any)).toBe(expected);
            });
        });
    });

});
