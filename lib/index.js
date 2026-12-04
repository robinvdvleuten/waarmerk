/**
 * Located diagnostics: errors a parser mints and authenticates as its own.
 *
 * @import * as Api from './index.js'
 */

// Saved, never called through the prototype; every use below passes an
// explicit receiver.
// oxlint-disable-next-line typescript/unbound-method
const WM_SET = WeakMap.prototype.set;
// oxlint-disable-next-line typescript/unbound-method
const WM_GET = WeakMap.prototype.get;
// oxlint-disable-next-line typescript/unbound-method
const WM_HAS = WeakMap.prototype.has;
const DESCS = Object.getOwnPropertyDescriptors,
  DEFINE = Object.defineProperties,
  DEFINE_ONE = Object.defineProperty,
  KEYS = Object.keys,
  PROTO = Object.getPrototypeOf,
  FREEZE = Object.freeze,
  KINDS = [SyntaxError, TypeError, RangeError];

/**
 * @type {WeakMap<any, WeakMap<any, any>>}
 */
const STORES = new WeakMap();

/**
 * @param {any} store
 * @returns {WeakMap<any, any>}
 */
let members = (store) => {
  const map = WM_GET.call(STORES, store);
  if (!map) throw TypeError("Not a waarmerk store");
  return map;
};

/** @type {typeof Api.store} */
export let store = (name = "waarmerk") => {
  const map = new WeakMap(),
    s = FREEZE({ isDiagnostic: WM_HAS.bind(map), origin: WM_GET.bind(map), name });
  return (WM_SET.call(STORES, s, map), /** @type {any} */ (s));
};

/** @type {typeof Api.mint} */
export let mint = (store, Kind, message, fields, origin) => {
  throw adopt(store, Kind(message), fields, origin);
};

/** @type {typeof Api.adopt} */
export let adopt = (store, error, fields, origin) => {
  const map = members(store);
  if (fields) {
    for (const key of KEYS(fields))
      DEFINE_ONE(error, key, { value: fields[key], enumerable: true });
  }
  WM_SET.call(map, error, origin);
  return error;
};

/** @type {typeof Api.capped} */
export let capped = (store, name, code, limit, actual, origin) =>
  mint(
    store,
    RangeError,
    name + " limit of " + limit + " exceeded",
    { code, limit, ...(actual !== undefined && { actual }) },
    origin,
  );

/** @type {typeof Api.relocate} */
export let relocate = (store, diag, { prefix, offset = 0, span } = {}) => {
  const map = members(store),
    d = /** @type {any} */ (diag);
  if (!WM_HAS.call(map, d)) throw TypeError("Not a diagnostic from " + store.name);
  const proto = PROTO(d),
    copy = (KINDS.find((Kind) => Kind.prototype === proto) || Error)((prefix || "") + d.message),
    props = DESCS(d);
  // The fresh error mints its own.
  delete props.message;
  delete props.stack;
  // An accessor `adopt` took in has no value to shift, and spreading one
  // alongside a `value` makes a descriptor `defineProperties` rejects.
  if (props.start && "value" in props.start && props.end && "value" in props.end) {
    const [start, end] = span || [props.start.value + offset, props.end.value + offset];
    props.start = { ...props.start, value: start };
    props.end = { ...props.end, value: end };
  }
  DEFINE(copy, props);
  WM_SET.call(map, copy, WM_GET.call(map, d));
  return /** @type {any} */ (copy);
};
