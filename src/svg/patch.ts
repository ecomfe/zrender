/**
 * Virtual DOM patching
 * Modified from snabbdom https://github.com/snabbdom/snabbdom/blob/master/src/init.ts
 *
 * The design has been simplified to focus on the purpose in SVG rendering in SVG.
 *
 * Licensed under the MIT License
 * https://github.com/paldepind/snabbdom/blob/master/LICENSE
 */

import { NullUndefined } from '../core/types';
import {
    assert, createObject, hasOwn, isArray, isObject, mayBeNotNullProto, notNullish, PROTO_KEY
} from '../core/util';
import {
    createElement, createVNode, SVGVNode, XMLNS, XML_NAMESPACE, XLINKNS, getVnodeDictVal
} from './core';
import * as api from './domapi';

const colonChar = 58;
const xChar = 120;
const emptyNode = createVNode('', '');


function createKeyToOldIdx(
    children: SVGVNode[],
    beginIdx: number,
    endIdx: number
): KeyToIndexMap {

    const map: KeyToIndexMap = createObject();
    for (let i = beginIdx; i <= endIdx; ++i) {
        const key = children[i].key;
        if (key !== undefined) {
            if (process.env.NODE_ENV !== 'production') {
                if (map[key] != null) {
                    console.error(`Duplicate key ${key}`);
                }
            }
            map[key] = i;
        }
    }
    return map;
}

function sameVnode(vnode1: SVGVNode, vnode2: SVGVNode): boolean {
    const isSameKey = vnode1.key === vnode2.key;
    const isSameTag = vnode1.tag === vnode2.tag;

    return isSameTag && isSameKey;
}

type KeyToIndexMap = { [key: string]: number };

function createElm(vnode: SVGVNode): Node {
    const children = vnode.children;
    const tag = vnode.tag;
    const text = vnode.text;
    // if (tag === '!') {
    //     if (!notNullish(text)) {
    //         vnode.text = '';
    //     }
    //     vnode.elm = api.createComment(vnode.text!);
    // }
    // else
    if (notNullish(tag)) {
        if (process.env.NODE_ENV !== 'production') {
            // Guard for security, though tag can only come from this codebase currently.
            assert(tag !== 'script');
        }
        // NOTE: Create `<style>` element is allowed for SVG.
        const elm = (vnode.elm = createElement(tag));

        updateAttrs(emptyNode, vnode);

        if (isArray(children)) {
            for (let i = 0; i < children.length; ++i) {
                const ch = children[i];
                if (ch != null) {
                    api.appendChild(elm, createElm(ch));
                }
            }
        }
        else if (notNullish(text) && !isObject(text)) {
            api.appendChild(elm, api.createTextNode(text));
        }
    }
    else {
        vnode.elm = api.createTextNode(text);
    }
    return vnode.elm;
}

function addVnodes(
    parentElm: Node,
    before: Node | null,
    vnodes: SVGVNode[],
    startIdx: number,
    endIdx: number
) {
    for (; startIdx <= endIdx; ++startIdx) {
        const ch = vnodes[startIdx];
        if (ch != null) {
            api.insertBefore(parentElm, createElm(ch), before);
        }
    }
}

function removeVnodes(parentElm: Node, vnodes: SVGVNode[], startIdx: number, endIdx: number): void {
    for (; startIdx <= endIdx; ++startIdx) {
        const ch = vnodes[startIdx];
        if (ch != null) {
            if (notNullish(ch.tag)) {
                const parent = api.parentNode(ch.elm);
                api.removeChild(parent, ch.elm);
            }
            else {
                // Text node
                api.removeChild(parentElm, ch.elm!);
            }
        }
    }
}

export function updateAttrs(oldVnode: SVGVNode, vnode: SVGVNode): void {
    updateAttrsDiffAndUpdate(
        vnode,
        oldVnode && oldVnode.attrs,
        vnode.attrs,
        updateAttrsOthersDoSet,
        updateAttrsOthersDoRemove
    );
    updateAttrsDiffAndUpdate(
        vnode,
        oldVnode && oldVnode.stl,
        vnode.stl,
        updateAttrsStyleDoSet,
        updateAttrsStyleDoRemove
    );
}

function updateAttrsDiffAndUpdate<TVal>(
    vnode: SVGVNode,
    dictOld: Record<string, TVal> | NullUndefined,
    dictNew: Record<string, TVal> | NullUndefined,
    // `val` should be guaranteed to be non-nullish.
    doSet: (elm: SVGElement, key: string, val: TVal) => void,
    doRemove: (elm: SVGElement, key: string) => void
): void {
    const elm = vnode.elm as SVGElement;
    if (dictOld === dictNew) {
        return;
    }
    const checkHasOwnNew = dictNew && mayBeNotNullProto(dictNew);
    const checkHasOwnOld = dictOld && mayBeNotNullProto(dictOld);

    // Removing should be before adding. Some properties are not independent. Consider the case
    // that `styleOld.font` is specified and `styleNew.font` is not specified, but `styleNew.fontSize`
    // is specified.
    if (dictOld) {
        // eslint-disable-next-line guard-for-in
        for (const key in dictOld) {
            const valOld = getVnodeDictVal(dictOld, key, checkHasOwnOld);
            if (notNullish(valOld)
                && (!dictNew || !notNullish(getVnodeDictVal(dictNew, key, checkHasOwnNew)))
            ) {
                doRemove(elm, key);
            }
        }
    }
    if (dictNew) {
        assert(!hasOwn(dictNew, PROTO_KEY));
        // eslint-disable-next-line guard-for-in
        for (const key in dictNew) {
            const valNew = getVnodeDictVal(dictNew, key, checkHasOwnNew);
            if (notNullish(valNew)
                && (!dictOld || getVnodeDictVal(dictOld, key, checkHasOwnOld) !== valNew)
            ) {
                doSet(elm, key, valNew);
            }
        }
    }
}

function updateAttrsOthersDoSet(
    elm: SVGElement, key: string, val: Omit<SVGVNode['attrs'], 'style'>[string]
): void {
    if (val === true) {
        elm.setAttribute(key, '');
    }
    else if (val === false) {
        elm.removeAttribute(key);
    }
    else if (key.charCodeAt(0) !== xChar) {
        elm.setAttribute(key, val as any);
    }
    // TODO
    else if (key === 'xmlns:xlink' || key === 'xmlns') {
        elm.setAttributeNS(XMLNS, key, val as any);
    }
    else if (key.charCodeAt(3) === colonChar) {
        // Assume xml namespace
        elm.setAttributeNS(XML_NAMESPACE, key, val as any);
    }
    else if (key.charCodeAt(5) === colonChar) {
        // Assume xlink namespace
        elm.setAttributeNS(XLINKNS, key, val as any);
    }
    else {
        elm.setAttribute(key, val as any);
    }
}

function updateAttrsOthersDoRemove(
    elm: SVGElement, key: string
): void {
    elm.removeAttribute(key);
}

function updateAttrsStyleDoSet(
    elm: SVGElement, key: string, val: string
): void {
    // @see ZR_SECURITY_INJECTION.
    elm.style.setProperty(key, val);
}

function updateAttrsStyleDoRemove(
    elm: SVGElement, key: string
): void {
    elm.style.removeProperty(key);
}


function updateChildren(parentElm: Node, oldCh: SVGVNode[], newCh: SVGVNode[]) {
    let oldStartIdx = 0;
    let newStartIdx = 0;
    let oldEndIdx = oldCh.length - 1;
    let oldStartVnode = oldCh[0];
    let oldEndVnode = oldCh[oldEndIdx];
    let newEndIdx = newCh.length - 1;
    let newStartVnode = newCh[0];
    let newEndVnode = newCh[newEndIdx];
    let oldKeyToIdx: KeyToIndexMap | undefined;
    let idxInOld: number;
    let elmToMove: SVGVNode;
    let before: any;

    while (oldStartIdx <= oldEndIdx && newStartIdx <= newEndIdx) {
        if (oldStartVnode == null) {
            oldStartVnode = oldCh[++oldStartIdx]; // Vnode might have been moved left
        }
        else if (oldEndVnode == null) {
            oldEndVnode = oldCh[--oldEndIdx];
        }
        else if (newStartVnode == null) {
            newStartVnode = newCh[++newStartIdx];
        }
        else if (newEndVnode == null) {
            newEndVnode = newCh[--newEndIdx];
        }
        else if (sameVnode(oldStartVnode, newStartVnode)) {
            patchVnode(oldStartVnode, newStartVnode);
            oldStartVnode = oldCh[++oldStartIdx];
            newStartVnode = newCh[++newStartIdx];
        }
        else if (sameVnode(oldEndVnode, newEndVnode)) {
            patchVnode(oldEndVnode, newEndVnode);
            oldEndVnode = oldCh[--oldEndIdx];
            newEndVnode = newCh[--newEndIdx];
        }
        else if (sameVnode(oldStartVnode, newEndVnode)) {
            // Vnode moved right
            patchVnode(oldStartVnode, newEndVnode);
            api.insertBefore(parentElm, oldStartVnode.elm!, api.nextSibling(oldEndVnode.elm!));
            oldStartVnode = oldCh[++oldStartIdx];
            newEndVnode = newCh[--newEndIdx];
        }
        else if (sameVnode(oldEndVnode, newStartVnode)) {
            // Vnode moved left
            patchVnode(oldEndVnode, newStartVnode);
            api.insertBefore(parentElm, oldEndVnode.elm!, oldStartVnode.elm!);
            oldEndVnode = oldCh[--oldEndIdx];
            newStartVnode = newCh[++newStartIdx];
        }
        else {
            if (!notNullish(oldKeyToIdx)) {
                oldKeyToIdx = createKeyToOldIdx(oldCh, oldStartIdx, oldEndIdx);
            }
            idxInOld = oldKeyToIdx[newStartVnode.key];
            if (!notNullish(idxInOld)) {
                // New element
                api.insertBefore(parentElm, createElm(newStartVnode), oldStartVnode.elm!);
            }
            else {
                elmToMove = oldCh[idxInOld];
                if (elmToMove.tag !== newStartVnode.tag) {
                    api.insertBefore(parentElm, createElm(newStartVnode), oldStartVnode.elm!);
                }
                else {
                    patchVnode(elmToMove, newStartVnode);
                    oldCh[idxInOld] = undefined;
                    api.insertBefore(parentElm, elmToMove.elm!, oldStartVnode.elm!);
                }
            }
            newStartVnode = newCh[++newStartIdx];
        }
    }
    if (oldStartIdx <= oldEndIdx || newStartIdx <= newEndIdx) {
        if (oldStartIdx > oldEndIdx) {
            before = newCh[newEndIdx + 1] == null ? null : newCh[newEndIdx + 1].elm;
            addVnodes(parentElm, before, newCh, newStartIdx, newEndIdx);
        }
        else {
            removeVnodes(parentElm, oldCh, oldStartIdx, oldEndIdx);
        }
    }
}

function patchVnode(oldVnode: SVGVNode, vnode: SVGVNode) {
    const elm = (vnode.elm = oldVnode.elm)!;
    const oldCh = oldVnode.children;
    const ch = vnode.children;
    const oldTx = oldVnode.text;
    const tx = vnode.text;

    if (oldVnode === vnode) {
        return;
    }

    updateAttrs(oldVnode, vnode);

    if (!notNullish(tx)) {
        if (notNullish(oldCh) && notNullish(ch)) {
            if (oldCh !== ch) {
                updateChildren(elm, oldCh, ch);
            }
        }
        else if (notNullish(ch)) {
            if (notNullish(oldTx)) {
                api.setTextContent(elm, '');
            }
            addVnodes(elm, null, ch, 0, ch.length - 1);
        }
        else if (notNullish(oldCh)) {
            removeVnodes(elm, oldCh, 0, oldCh.length - 1);
        }
        else if (notNullish(oldTx)) {
            api.setTextContent(elm, '');
        }
    }
    else if (oldTx !== tx) {
        if (notNullish(oldCh)) {
            removeVnodes(elm, oldCh, 0, oldCh.length - 1);
        }
        api.setTextContent(elm, tx);
    }
}

export default function patch(oldVnode: SVGVNode, vnode: SVGVNode): SVGVNode {
    if (sameVnode(oldVnode, vnode)) {
        patchVnode(oldVnode, vnode);
    }
    else {
        const elm = oldVnode.elm!;
        const parent = api.parentNode(elm);

        createElm(vnode);

        if (parent !== null) {
            api.insertBefore(parent, vnode.elm!, api.nextSibling(elm));
            removeVnodes(parent, [oldVnode], 0, 0);
        }
    }

    return vnode;
}
