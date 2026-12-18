import { assert, createObject, hasOwn, keys, map, mayBeNotNullProto, notNullish, PROTO_KEY } from '../core/util';
import { encodeHTML, encodeCSS } from '../core/dom';
import { NullUndefined } from '../core/types';

export type CSSSelectorVNode = Record<string, string>
export type CSSAnimationVNode = Record<string, Record<string, string>>

export const SVGNS = 'http://www.w3.org/2000/svg';
export const XLINKNS = 'http://www.w3.org/1999/xlink';
export const XMLNS = 'http://www.w3.org/2000/xmlns/';
export const XML_NAMESPACE = 'http://www.w3.org/XML/1998/namespace';
export const META_DATA_PREFIX = 'ecmeta_';

export function createElement(name: string) {
    return document.createElementNS(SVGNS, name);
}

export type SVGVNodeAttrs = {
    style?: never // Use `SVGVNode['stl']` instead.
} & Record<string, string | number | NullUndefined | boolean>
export interface SVGVNode {
    tag: string,
    attrs: SVGVNodeAttrs
    stl?: Record<string, string> | NullUndefined
    children?: SVGVNode[] | NullUndefined
    text?: string | NullUndefined

    // For patching
    elm?: Node | NullUndefined
    key: string
};

/**
 * SECURITY:
 *  - The `tag`, `key` and property keys of `attrs` and `stl` must originate from this codebase,
 *    otherwise prototype pollution and security risks may be introduced.
 *  - `tag: 'style'` must have its `text` created by `composeEmbeddedCSSLiteral`.
 *  - @see ZR_SECURITY_INJECTION
 */
export function createVNode(
    tag: SVGVNode['tag'],
    key: SVGVNode['key'],
    attrs?: SVGVNode['attrs'],
    children?: SVGVNode['children'],
    text?: SVGVNode['text'],
    stl?: SVGVNode['stl']
): SVGVNode {
    return {tag, key, attrs, children, text, stl};
}

/**
 * This method requires that null/undefined can represent no value in `dict`.
 */
export function getVnodeDictVal<TVal>(
    dict: Record<string, TVal>, key: string, checkHasOwn: boolean
): TVal | NullUndefined {
    return (checkHasOwn && !hasOwn(dict, key)) ? undefined : dict[key];
}

function createElementOpen(
    name: SVGVNode['tag'], attrs: SVGVNode['attrs'], stl: SVGVNode['stl']
): string {
    const attrsStr: string[] = [];
    if (attrs) {
        assert(!hasOwn(attrs, PROTO_KEY));
        const checkHasOwnAttrs = mayBeNotNullProto(attrs);
        // eslint-disable-next-line guard-for-in
        for (const key in attrs) {
            const val = getVnodeDictVal(attrs, key, checkHasOwnAttrs);
            // The same with the logic in `patch.ts`.
            if (notNullish(val) && val !== false) {
                attrsStr.push(`${encodeHTML(key)}="${encodeHTML(val === true ? '' : val + '')}"`);
            }
        }
    }
    if (stl) {
        assert(!hasOwn(stl, PROTO_KEY));
        const checkHasOwnStl = mayBeNotNullProto(stl);
        let parts = [];
        // eslint-disable-next-line guard-for-in
        for (const key in stl) {
            const val = getVnodeDictVal(stl, key, checkHasOwnStl);
            if (notNullish(val)) {
                // NOTE: This code should be able to execute in DOM-less environments,
                // so we can not use CSSOM API to mitigate CSS exfiltration.
                parts.push(encodeCSS(`${key}:${val}`));
            }
        }
        if (parts.length) {
            attrsStr.push(`style="${encodeHTML(parts.join(';'))}"`);
        }
    }
    return `<${name} ${attrsStr.join(' ')}>`;
}

function createElementClose(name: SVGVNode['tag']): string {
    return `</${name}>`;
}

/**
 * CAVEAT: @see ZR_SECURITY_INJECTION for security risks.
 */
export function vNodeToString(el: SVGVNode, opts?: {
    newline?: boolean
}) {
    opts = opts || {};
    const S = opts.newline ? '\n' : '';
    function convertElToString(el: SVGVNode): string {
        const {children, tag, attrs, stl, text} = el;
        return createElementOpen(tag, attrs, stl)
            // <style> text must be created by `composeEmbeddedCSSLiteral`, where the text is
            // properly escased and wrapped by CDATA.
            + (tag !== 'style' ? encodeHTML(text) : text || '')
            + (children ? `${S}${map(children, child => convertElToString(child)).join(S)}${S}` : '')
            + createElementClose(tag);
    }
    return convertElToString(el);
}

/**
 * CAVEAT: @see ZR_SECURITY_INJECTION for security risks.
 *
 * @usage
 *  ```js
 *  // Create DOM nodes:
 *  const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
 *  svgEl.appendChild(styleEl);
 *  styleEl.textContent =
 *      composeEmbeddedCSSLiteral(selectorNodes, animationNodes, {svgLiteral: false});
 *
 *  // Create SVG literal:
 *  const literal = `
 *      <svg xmlns="http://www.w3.org/2000/svg">
 *          <style>
 *              ${composeEmbeddedCSSLiteral(selectorNodes, animationNodes, {svgLiteral: true})}
 *          </style>
 *          ${ others }
 *      </svg>
 *  `;
 *  ```
 */
export function composeEmbeddedCSSLiteral(
    selectorNodes: Record<string, CSSSelectorVNode>,
    animationNodes: Record<string, CSSAnimationVNode>,
    opts?: {
        newline?: boolean,
        svgLiteral?: boolean,
    }
) {
    opts = opts || {};
    const S = opts.newline ? '\n' : '';
    const bracketBegin = ` {${S}`;
    const bracketEnd = `${S}}`;
    let hasContent = false;

    const selectors = map(keys(selectorNodes), function (className) {
        return encodeCSS(className) + bracketBegin + map(keys(selectorNodes[className]), function (attrName) {
            hasContent = true;
            return encodeCSS(`${attrName}:${selectorNodes[className][attrName]}`) + ';';
        }).join(S) + bracketEnd;
    }).join(S);

    const animations = map(keys(animationNodes), function (animationName) {
        return `@keyframes ${encodeCSS(animationName)}${bracketBegin}`
            + map(keys(animationNodes[animationName]), function (percent) {
                return encodeCSS(percent) + bracketBegin
                    + map(keys(animationNodes[animationName][percent]), function (attrName) {
                        hasContent = true;
                        let val = animationNodes[animationName][percent][attrName];
                        // postprocess
                        if (attrName === 'd') {
                            val = `path("${val}")`;
                        }
                        return encodeCSS(`${attrName}:${val}`) + ';';
                    }).join(S) + bracketEnd;
            }).join(S) + bracketEnd;
    }).join(S);

    const content = `${selectors}${S}${animations}`;
    // For SVG literals, CDATA is used due to the recommendation by SVG 1.1 and compatibility
    // considerations. Character references inside CDATA will not be decoded by clients (nor does
    // the text inside `<html><body><style>`), so `encodeHTML` should not be used.
    // CDATA terminator (i.e., `]]>`) injection is prevented by `encodeCSS`.
    // CDATA wrapping is unnecessary and not recommended when inserting CSS through DOM API such
    // as `.textContent =` or `document.createTextNode`, although they probably ignore it.
    return !hasContent ? '' : opts.svgLiteral ? `<![CDATA[${S}${content}${S}]]>` : content;
}


export interface BrushScope {
    zrId: string

    shadowCache: Record<string, string>
    gradientCache: Record<string, string>
    patternCache: Record<string, string>
    clipPathCache: Record<string, string>

    defs: Record<string, SVGVNode>

    cssNodes: Record<string, CSSSelectorVNode>
    cssAnims: Record<string, Record<string, Record<string, string>>>
    /**
     * Cache for css style string, mapping from style string to class name.
     */
    cssStyleCache: Record<string, string>

    cssAnimIdx: number

    shadowIdx: number
    gradientIdx: number
    patternIdx: number
    clipPathIdx: number
    // configs
    /**
     * If create animates nodes.
     */
    animation?: boolean,
    /**
     * If create emphasis styles.
     */
    emphasis?: boolean,

    /**
     * If will update. Some optimization for string generation can't be applied.
     */
    willUpdate?: boolean

    /**
     * If compress the output string.
     */
    compress?: boolean

    ssr?: boolean
}

export function createBrushScope(zrId: string): BrushScope {
    return {
        zrId,
        shadowCache: createObject(),
        patternCache: createObject(),
        gradientCache: createObject(),
        clipPathCache: createObject(),
        defs: createObject(),

        cssNodes: createObject(),
        cssAnims: createObject(),
        cssStyleCache: createObject(),

        cssAnimIdx: 0,

        shadowIdx: 0,
        gradientIdx: 0,
        patternIdx: 0,
        clipPathIdx: 0
    };
}

export function createSVGVNode(
    width: number | string,
    height: number | string,
    children?: SVGVNode[],
    useViewBox?: boolean
) {
    return createVNode(
        'svg',
        'root',
        {
            'width': width,
            'height': height,
            'xmlns': SVGNS,
            'xmlns:xlink': XLINKNS,
            'version': '1.1',
            'baseProfile': 'full',
            'viewBox': useViewBox ? `0 0 ${width} ${height}` : false
        },
        children
    );
}