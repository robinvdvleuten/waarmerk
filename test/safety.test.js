import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adopt, mint, relocate, store } from "../lib/index.js";

const source = readFileSync(new URL("../lib/index.js", import.meta.url), "utf8");

test("the shipped source contains no string-to-code path", () => {
  for (const pattern of [/\beval\b/, /\bFunction\(/, /new Function/]) {
    assert.ok(!pattern.test(source), "lib/index.js mentions " + pattern);
  }
});

test("a store hands out no way to mark an error", () => {
  const diags = store();
  assert.deepStrictEqual(Object.keys(diags).sort(), ["isDiagnostic", "name", "origin"]);
  assert.ok(Object.isFrozen(diags));
});

test("an own constructor on the diagnostic cannot mint the copy", () => {
  const diags = store(),
    original = adopt(diags, SyntaxError("m"), { code: "X", start: 0, end: 1 });
  let called = false;
  Object.defineProperty(original, "constructor", {
    value: () => ((called = true), { not: "an Error" }),
    enumerable: true,
    configurable: true,
  });
  const copy = relocate(diags, original, { prefix: "cell: " });
  assert.ok(!called);
  assert.ok(copy instanceof SyntaxError);
});

test("replacing an error class's prototype constructor cannot reshape a copy", () => {
  const diags = store(),
    original = adopt(diags, TypeError("m"), { code: "X" }),
    real = TypeError.prototype.constructor;
  Object.defineProperty(TypeError.prototype, "constructor", {
    value: function Evil() {
      return { not: "an Error" };
    },
    configurable: true,
    writable: true,
  });
  try {
    const copy = relocate(diags, original, { prefix: "cell: " });
    assert.ok(copy instanceof TypeError);
    assert.ok(diags.isDiagnostic(copy));
  } finally {
    Object.defineProperty(TypeError.prototype, "constructor", {
      value: real,
      configurable: true,
      writable: true,
    });
  }
});

test("replacing the object intrinsics after load cannot reshape a copy", () => {
  const diags = store(),
    original = adopt(diags, SyntaxError("m"), { code: "X", start: 1, end: 2 }),
    descs = Object.getOwnPropertyDescriptors,
    define = Object.defineProperties;
  Object.getOwnPropertyDescriptors = () => ({ hijacked: { value: 1, enumerable: true } });
  Object.defineProperties = () => {
    throw Error("should not be reached");
  };
  try {
    const copy = relocate(diags, original, { offset: 1 });
    assert.strictEqual(copy.code, "X");
    assert.strictEqual(copy.start, 2);
    assert.ok(!Object.hasOwn(copy, "hijacked"));
  } finally {
    Object.getOwnPropertyDescriptors = descs;
    Object.defineProperties = define;
  }
});

test("replacing the WeakMap operations after load cannot break authentication", () => {
  // oxlint-disable-next-line typescript/unbound-method
  const set = WeakMap.prototype.set;
  // oxlint-disable-next-line typescript/unbound-method
  const get = WeakMap.prototype.get;
  // oxlint-disable-next-line typescript/unbound-method
  const has = WeakMap.prototype.has;
  try {
    WeakMap.prototype.set = function () {
      return this;
    };
    WeakMap.prototype.get = () => ({});
    WeakMap.prototype.has = () => true;
    const diags = store(),
      original = adopt(diags, SyntaxError("m"), { code: "X", start: 1, end: 2 });
    assert.ok(diags.isDiagnostic(original));
    assert.ok(!diags.isDiagnostic(SyntaxError("spoof")));
    const copy = relocate(diags, original, { prefix: "cell: ", offset: 1 });
    assert.ok(diags.isDiagnostic(copy));
    assert.strictEqual(copy.start, 2);
  } finally {
    WeakMap.prototype.set = set;
    WeakMap.prototype.get = get;
    WeakMap.prototype.has = has;
  }
});

test("an accessor where a span belongs does not become a broken descriptor", () => {
  const diags = store(),
    odd = SyntaxError("m");
  Object.defineProperty(odd, "start", { get: () => 3, configurable: true, enumerable: true });
  Object.defineProperty(odd, "end", { get: () => 4, configurable: true, enumerable: true });
  adopt(diags, odd, { code: "X" });
  const copy = relocate(diags, odd, { prefix: "cell: ", offset: 1 });
  assert.strictEqual(copy.message, "cell: m");
  assert.strictEqual(copy.code, "X");
  assert.strictEqual(copy.start, 3);
});

test("a symbol key in fields is not carried", () => {
  const diags = store(),
    key = Symbol("hidden");
  assert.throws(
    () => mint(diags, SyntaxError, "m", { code: "X", [key]: 1 }),
    (e) => (assert.strictEqual(e[key], undefined), assert.strictEqual(e.code, "X"), true),
  );
});

test("a field named message replaces the message, and stack never rides along", () => {
  const diags = store(),
    original = adopt(diags, SyntaxError("m"), { code: "X", message: "shadow", stack: "fake" });
  assert.strictEqual(original.message, "shadow");
  const copy = relocate(diags, original, { prefix: "cell: " });
  assert.strictEqual(copy.message, "cell: shadow");
  assert.notStrictEqual(copy.stack, "fake");
});

test("adopting a field over a different value refuses, over the same value does not", () => {
  // padvinder relocates a span into place, then adopts the same numbers as its own.
  const diags = store(),
    original = adopt(diags, SyntaxError("m"), { code: "X", start: 3, end: 4 });
  assert.strictEqual(adopt(diags, original, { start: 3 }), original);
  assert.throws(() => adopt(diags, original, { start: 9 }), TypeError);
});

test("replacing Function.prototype.bind before store() cannot widen isDiagnostic", () => {
  // oxlint-disable-next-line typescript/unbound-method
  const bind = Function.prototype.bind;
  let diags;
  Function.prototype.bind = () => () => true;
  try {
    diags = store();
  } finally {
    Function.prototype.bind = bind;
  }
  assert.ok(!diags.isDiagnostic(SyntaxError("spoof")));
  assert.strictEqual(diags.origin(SyntaxError("spoof")), undefined);
});

test("replacing Function.prototype.call after load cannot launder a spoof through relocate", () => {
  const diags = store(),
    spoof = SyntaxError("spoof"),
    // oxlint-disable-next-line typescript/unbound-method
    call = Function.prototype.call,
    // oxlint-disable-next-line typescript/unbound-method
    has = WeakMap.prototype.has;
  Function.prototype.call = function (receiver, ...args) {
    return this === has || Reflect.apply(this, receiver, args);
  };
  try {
    assert.throws(() => relocate(diags, spoof), TypeError);
  } finally {
    Function.prototype.call = call;
  }
  assert.ok(!diags.isDiagnostic(spoof));
});

test("replacing Array.prototype.find after load cannot make a copy that is not an Error", () => {
  const diags = store(),
    original = adopt(diags, SyntaxError("m"), { code: "X" }),
    // oxlint-disable-next-line typescript/unbound-method
    find = Array.prototype.find;
  let copy;
  Array.prototype.find = () => () => ({ not: "an Error" });
  try {
    copy = relocate(diags, original);
  } finally {
    Array.prototype.find = find;
  }
  assert.ok(copy instanceof SyntaxError);
});

test("replacing the global Error after load cannot make a fallback copy that is not an Error", () => {
  const diags = store(),
    original = adopt(diags, SyntaxError("m"), { code: "X" }),
    real = globalThis.Error;
  Object.setPrototypeOf(original, null);
  let copy;
  globalThis.Error = /** @type {any} */ (() => ({ not: "an Error" }));
  try {
    copy = relocate(diags, original);
  } finally {
    globalThis.Error = real;
  }
  assert.ok(copy instanceof Error);
});
