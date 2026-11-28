import env from '../../core/env';
import { createObject, hasOwn, isPrototypeOf } from '../../core/util';

/**
 * @tutorial [ZR_STYLE_OBJECT]:
 *  zrender style uses prototype for optimization.
 *  A zrender style object can only be created via `createObject(createStyleProto(defaultStyle), customizedStyle)`,
 *  which mitigates the effects of prototype pollution in affected environments.
 *  NOTE:
 *    - `_mergeStyle` typically does not clone props on `__proto__`.
 *    - State changing usually passes a style object to `useStyle`.
 *  The typical pattern of style object creation:
 *  ```js
 *  export const DEFAULT_STYLE = {border: 1, color: 'red'};
 *  const DEFAULT_STYLE_PROTO = createStyleProto(DEFAULT_STYLE);
 *  export class SomeElement extends Displayable {
 *      createStyle(obj) {
 *          return createObject(DEFAULT_STYLE_PROTO, obj);
 *      }
 *      useStyle(obj) {
 *          this.style = isStyleObject(obj) ? obj : this.createStyle(obj);
 *      }
 *  }
 *  ```
 */

const STYLE_ROOT_PROTO = createObject<object>(null);

export function createStyleProto(props: object): object {
    return createObject(STYLE_ROOT_PROTO, props);
}

export function isStyleObject(style: object): boolean {
    return isPrototypeOf(STYLE_ROOT_PROTO, style);
};

/**
 * CAVEAT: `prop` must be from trusted source. This method does not check `prop !== '__proto__'`.
 * @see ZR_STYLE_OBJECT
 */
export function zrStyleHasUnsafe(style: object, prop: string): boolean {
    return prop in style;
}
