
import env from './env';
import {buildTransformer} from './fourPointsTransform';
import {LR, NullUndefined, TB} from './types';
import { createHashMap, each } from './util';

const EVENT_SAVED_PROP = '___zrEVENTSAVED';
const _calcOut: number[] = [];

type SavedInfo = {
    markers?: HTMLDivElement[]
    trans?: ReturnType<typeof buildTransformer>
    invTrans?: ReturnType<typeof buildTransformer>
    srcCoords?: number[]
    clearMarkers?: () => void
}

/**
 * Transform "local coord" from `elFrom` to `elTarget`.
 * "local coord": the coord based on the input `el`. The origin point is at
 *     the position of "left: 0; top: 0;" in the `el`.
 *
 * Support when CSS transform is used.
 *
 * Having the `out` (that is, `[outX, outY]`), we can create an DOM element
 * and set the CSS style as "left: outX; top: outY;" and append it to `elTarge`
 * to locate the element.
 *
 * For example, this code below positions a child of `document.body` on the event
 * point, no matter whether `body` has `margin`/`paddin`/`transfrom`/... :
 * ```js
 * transformLocalCoord(out, container, document.body, event.offsetX, event.offsetY);
 * if (!eqNaN(out[0])) {
 *     // Then locate the tip element on the event point.
 *     var tipEl = document.createElement('div');
 *     tipEl.style.cssText = 'position: absolute; left:' + out[0] + ';top:' + out[1] + ';';
 *     document.body.appendChild(tipEl);
 * }
 * ```
 *
 * Notice: In some env this method is not supported. If called, `out` will be `[NaN, NaN]`.
 *
 * @param {Array.<number>} out [inX: number, inY: number] The output..
 *        If can not transform, `out` will not be modified but return `false`.
 * @param {HTMLElement} elFrom The `[inX, inY]` is based on elFrom.
 * @param {HTMLElement} elTarget The `out` is based on elTarget.
 * @param {number} inX
 * @param {number} inY
 * @return {boolean} Whether transform successfully.
 */
export function transformLocalCoord(
    out: number[],
    elFrom: HTMLElement,
    elTarget: HTMLElement,
    inX: number,
    inY: number
) {
    return transformCoordWithViewport(_calcOut, elFrom, inX, inY, true)
        && transformCoordWithViewport(out, elTarget, _calcOut[0], _calcOut[1]);
}

export function transformLocalCoordClear(
    elFrom: HTMLElement,
    elTarget: HTMLElement,
) {
    elFrom && dealClear(elFrom);
    elTarget && dealClear(elTarget);

    function dealClear(el: HTMLElement) {
        const saved: SavedInfo = (el as any)[EVENT_SAVED_PROP];
        if (saved) {
            saved.clearMarkers && saved.clearMarkers();
            delete (el as any)[EVENT_SAVED_PROP];
        }
    }
}

/**
 * Transform between a "viewport coord" and a "local coord".
 * "viewport coord": the coord based on the left-top corner of the viewport
 *     of the browser.
 * "local coord": the coord based on the input `el`. The origin point is at
 *     the position of "left: 0; top: 0;" in the `el`.
 *
 * Support the case when CSS transform is used on el.
 *
 * @param out [inX: number, inY: number] The output. If `inverse: false`,
 *        it represents "local coord", otherwise "vireport coord".
 *        If can not transform, `out` will not be modified but return `false`.
 * @param el The "local coord" is based on the `el`, see comment above.
 * @param inX If `inverse: false`,
 *        it represents "vireport coord", otherwise "local coord".
 * @param inY If `inverse: false`,
 *        it represents "vireport coord", otherwise "local coord".
 * @param inverse
 *        `true`: from "viewport coord" to "local coord".
 *        `false`: from "local coord" to "viewport coord".
 * @return {boolean} Whether transform successfully.
 */
export function transformCoordWithViewport(
    out: number[],
    el: HTMLElement,
    inX: number,
    inY: number,
    inverse?: boolean
) {
    if (el.getBoundingClientRect && env.domSupported && !isCanvasEl(el)) {
        const saved = (el as any)[EVENT_SAVED_PROP] || ((el as any)[EVENT_SAVED_PROP] = {});
        const markers = prepareCoordMarkers(el, saved);
        const transformer = preparePointerTransformer(markers, saved, inverse);
        if (transformer) {
            transformer(out, inX, inY);
            return true;
        }
    }
    return false;
}

function prepareCoordMarkers(el: HTMLElement, saved: SavedInfo) {
    let markers = saved.markers;
    if (markers) {
        return markers;
    }

    markers = saved.markers = [];

    for (let i = 0; i < 4; i++) {
        const marker = document.createElement('div');
        const stl = marker.style;
        const idxLR = i % 2;
        const idxTB = (i >> 1) % 2;
        stl.cssText = [
            'position: absolute',
            'visibility: hidden',
            'padding: 0',
            'margin: 0',
            'border-width: 0',
            'user-select: none',
            'width:0',
            'height:0',
            // 'width: 5px',
            // 'height: 5px',
            LR[idxLR] + ':0',
            TB[idxTB] + ':0',
            LR[1 - idxLR] + ':auto',
            TB[1 - idxTB] + ':auto',
            ''
        ].join('!important;');
        el.appendChild(marker);
        markers.push(marker);
    }

    saved.clearMarkers = function () {
        each(markers, function (marker) {
            marker.parentNode && marker.parentNode.removeChild(marker);
        });
    };

    return markers;
}

function preparePointerTransformer(markers: HTMLDivElement[], saved: SavedInfo, inverse?: boolean) {
    const transformerName: 'invTrans' | 'trans' = inverse ? 'invTrans' : 'trans';
    const transformer = saved[transformerName];
    const oldSrcCoords = saved.srcCoords;
    const srcCoords = [];
    const destCoords = [];
    let oldCoordTheSame = true;

    for (let i = 0; i < 4; i++) {
        const rect = markers[i].getBoundingClientRect();
        const ii = 2 * i;
        const x = rect.left;
        const y = rect.top;
        srcCoords.push(x, y);
        oldCoordTheSame = oldCoordTheSame && oldSrcCoords && x === oldSrcCoords[ii] && y === oldSrcCoords[ii + 1];
        destCoords.push(markers[i].offsetLeft, markers[i].offsetTop);
    }
    // Cache to avoid time consuming of `buildTransformer`.
    return (oldCoordTheSame && transformer)
        ? transformer
        : (
            saved.srcCoords = srcCoords,
            saved[transformerName] = inverse
                ? buildTransformer(destCoords, srcCoords)
                : buildTransformer(srcCoords, destCoords)
        );
}

export function isCanvasEl(el: HTMLElement): el is HTMLCanvasElement {
    return el.nodeName.toUpperCase() === 'CANVAS';
}

export function encodeHTML(source: string | NullUndefined): string {
    return source == null ? ''
        : (source + '').replace(encodeHTMLReplaceRegex, encodeHTMLReplacement);
}
const encodeHTMLReplaceRegex = /[&<>"']/g;
const encodeHTMLReplaceMap = createHashMap<string, string>({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    '\'': '&#39;'
});
function encodeHTMLReplacement(ch: string): string {
    return encodeHTMLReplaceMap.get(ch);
}

/**
 * CSS from untrusted source must be appropriately escaped for security and correctness. DOM/CSSOM property-level
 * APIs are preferable because they provide better validation and security guarantees, while DOM-less utils are
 * also necessary for scenarios such as SVG SSR or SVG file generation. `encodeCSS` addresses this issue.
 *
 * `encodeCSS` is intentionally limited in scope:
 *  - It is designed primarily for security, where delimiters (i.e., ";", "{", "}", "<", ">", "@") and their simple
 *    escape sequences (preceded by a backslash) are converted to CSS hexadecimal to prevent HTML tag injection and
 *    CSS declaration injection. It performs only minimal escaping, and does not escape all special characters (as
 *    `CSS.escape` does for CSS identifiers), since implementing a general-purpose escaper (like `encodeHTML`) is
 *    unfeasible in CSS and unnecessary in our scenarios. Backslash is not escaped, and other existing CSS escape
 *    sequences (i.e., a backslash leading sequence) are preserved. Users should explicitly escape special characters
 *    when necessary, although such cases are rarely in typical CSS usage.
 *  - It does not sanitize CSS property values or prevent potentially dangerous CSS features (e.g., resource loading
 *    through `url()`), which is out of the scope of zrender.
 *
 * @usage
 *  ```js
 *  // NOTE: If `<style>` is embedded in SVG CDATA (recommended), or directly in HTML, do not use `encodeHTML`,
 *  // since character references are not decoded inside them.
 *  const embeddedCSSLiteral = `
 *      .${ encodeCSS(cssClassName) } {
 *          ${ encodeCSS(propName1 + ':' + propValue1) };
 *          ${ encodeCSS(propName2 + ':' + propValue2) };
 *      }
 *  `;
 *  // [CSS-embedding case 1]:
 *  const styleEl1 = document.createElementNS('http://www.w3.org/2000/svg', 'style');
 *  svgEl.appendChild(styleEl1);
 *  styleEl1.textContent = embeddedCSSLiteral; // Preferable.
 *  // [CSS-embedding case 2]:
 *  const styleEl2 = document.createElementNS('http://www.w3.org/2000/svg', 'style');
 *  svgEl.appendChild(styleEl2);
 *  styleEl2.appendChild(document.createTextNode(embeddedCSSLiteral)); // Preferable.
 *  // [CSS-embedding case 3]:
 *  document.body.innerHTML +=
 *      `<svg xmlns="http://www.w3.org/2000/svg"><style> <![CDATA[ ${ embeddedCSSLiteral } ]]> </style></svg>`;
 *  // [CSS-embedding case 4]:
 *  document.body.innerHTML +=
 *      `<style> ${ embeddedCSSLiteral } </style>`;
 *  // NOTE: It is not recommended to directly embedded `<style>` in SVG without CDATA. Browers ordinarily decode
 *  // HTML character references, but we cannot assume backward compatibility.
 *
 *  // [CSS-inline case 1]:
 *  // CAVEAT: `encodeHTML` must not be omitted if the composed inline CSS is passed to `innerHTML`.
 *  const inlineCSSLiteral =
 *      map( keys( cssPropMap ), propKey => encodeCSS( propKey + ':' + cssPropMap[propKey] ) ).join(';')
 *  domEl.innerHTML = `<div style="${ encodeHTML( inlineCSSLiteral ) }"></div>`;
 *  // [CSS-inline case 2]:
 *  // NOTICE: In DOM-enabled env, using `.cssText =` is not recommended. Use CSSOM property-level APIs instead.
 *  domEl.style.cssText = inlineCSSLiteral;
 *  ```
 */
export function encodeCSS(source: string): string {
    return source == null ? ''
        : (source + '').replace(encodeCSSRegex, encodeCSSReplacement);
}
// MEMO:
//  - "<", ">", "\\<" and "\\>" are escaped to CSS hexadecimal, where "<" and ">" are literally eliminate
//    regardless of whether they are preceded by backslashes, to prevent premature termination of `<style>`
//    or an XML CDATA section (i.e., `]]>`) before CSS parsing.
//  - We conservatively escape both characters because we cannot assume all legacy platforms do not terminate
//    `<style>` even within CDATA.
//  - Although end-tag injection is impossible through `style.cssText =` and `styleEl.textContent =`, and can be
//    prevented via `encodeHTML` when composing `<div style="..."`, we handle these cases consistently for code
//    simplicity.
//  - Control characters, especially \r, \n, \0, may introduce incorrect parsing in some legacy clients.
const encodeCSSRegex = /[;{}@<>\0-\x1f\x7f]/g;
function encodeCSSReplacement(ch: string, offset: number, source: string): string {
    // Do not use /(\\*)([;{}@<>])/g to avoid quadratic performance on case like `encodeCSS( '\\'.repeat(largeN) )`,
    // and look-behind like /(?<!\\)(\\*)([;{}@<>])/g is not used for this issue due to compatibility considerations.
    let backslashCount = 0;
    for (let i = offset - 1; i >= 0 && source.charCodeAt(i) === 0x5C; i--) { // 0x5C is '\\'.
        backslashCount++;
    }
    return `${backslashCount % 2 ? '' : '\\'}${ch.charCodeAt(0).toString(16)} `;
    // The trailing space is the CSS hexadecimal terminator.
}
