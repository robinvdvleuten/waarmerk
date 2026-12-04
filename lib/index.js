/**
 * Located diagnostics: errors a parser mints and authenticates as its own.
 *
 * @import * as Api from './index.js'
 */

// Bound at load, so a WeakMap operation runs with no lookup of `call`,
// `bind` or the method itself, whatever is replaced afterwards.
// oxlint-disable-next-line typescript/unbound-method
const CALL = Function.prototype.call,
  // oxlint-disable-next-line typescript/unbound-method
  WM_SET = CALL.bind(WeakMap.prototype.set),
  // oxlint-disable-next-line typescript/unbound-method
  WM_GET = CALL.bind(WeakMap.prototype.get),
  // oxlint-disable-next-line typescript/unbound-method
  WM_HAS = CALL.bind(WeakMap.prototype.has),
  DESCS = Object.getOwnPropertyDescriptors,
  DEFINE = Object.defineProperties,
  DEFINE_ONE = Object.defineProperty,
  KEYS = Object.keys,
  PROTO = Object.getPrototypeOf,
  FREEZE = Object.freeze,
  ERROR = Error,
  KINDS = new WeakMap([
    [SyntaxError.prototype, SyntaxError],
    [TypeError.prototype, TypeError],
    [RangeError.prototype, RangeError],
  ]);

/**
 * @type {WeakMap<any, WeakMap<any, any>>}
 */
const STORES = new WeakMap();

/**
 * @param {any} store
 * @returns {WeakMap<any, any>}
 */
let members = (store) => {
  const map = WM_GET(STORES, store);
  if (!map) throw TypeError("Not a waarmerk store");
  return map;
};

/** @type {typeof Api.store} */
export let store = (name = "waarmerk") => {
  const map = new WeakMap(),
    s = FREEZE({
      isDiagnostic: (/** @type {any} */ e) => WM_HAS(map, e),
      origin: (/** @type {any} */ e) => WM_GET(map, e),
      name,
    });
  return (WM_SET(STORES, s, map), /** @type {any} */ (s));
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
  WM_SET(map, error, origin);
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
  if (!WM_HAS(map, d)) throw TypeError("Not a diagnostic from " + store.name);
  const copy = (WM_GET(KINDS, PROTO(d)) || ERROR)((prefix || "") + d.message),
    props = DESCS(d);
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
  WM_SET(map, copy, WM_GET(map, d));
  return /** @type {any} */ (copy);
};
