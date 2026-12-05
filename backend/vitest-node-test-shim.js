import {
  test as vitestTest,
  describe,
  it,
  beforeAll as before,
  afterAll as after,
  beforeEach,
  afterEach,
} from 'vitest';

function wrapTestFn(name, fn) {
  if (typeof fn !== 'function') {
    return fn;
  }

  if (fn.length >= 2) {
    return (ctx) =>
      new Promise((resolve, reject) => {
        const done = (err) => (err ? reject(err) : resolve());
        const t = {
          name: ctx?.task?.name ?? name,
          skip: (reason) => ctx?.skip?.(reason),
        };
        try {
          const maybePromise = fn(t, done);
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(() => resolve(), reject);
          }
        } catch (error) {
          reject(error);
        }
      });
  }

  return (ctx) => {
    const t = {
      name: ctx?.task?.name ?? name,
      skip: (reason) => ctx?.skip?.(reason),
    };
    return fn(t);
  };
}

function test(name, optionsOrFn, maybeFn) {
  if (typeof optionsOrFn === 'function') {
    return vitestTest(name, wrapTestFn(name, optionsOrFn));
  }
  if (typeof maybeFn === 'function') {
    const opts = optionsOrFn && typeof optionsOrFn === 'object' ? optionsOrFn : {};
    if (opts.skip) {
      return vitestTest.skip(name, wrapTestFn(name, maybeFn));
    }
    return vitestTest(name, wrapTestFn(name, maybeFn));
  }
  return vitestTest(name, optionsOrFn, maybeFn);
}

test.skip = (name, optionsOrFn, maybeFn) => {
  if (typeof optionsOrFn === 'function') {
    return vitestTest.skip(name, wrapTestFn(name, optionsOrFn));
  }
  if (typeof maybeFn === 'function') {
    return vitestTest.skip(name, wrapTestFn(name, maybeFn));
  }
  return vitestTest.skip(name, optionsOrFn, maybeFn);
};

test.only = (name, optionsOrFn, maybeFn) => {
  if (typeof optionsOrFn === 'function') {
    return vitestTest.only(name, wrapTestFn(name, optionsOrFn));
  }
  if (typeof maybeFn === 'function') {
    return vitestTest.only(name, wrapTestFn(name, maybeFn));
  }
  return vitestTest.only(name, optionsOrFn, maybeFn);
};

test.before = before;
test.after = after;
test.beforeEach = beforeEach;
test.afterEach = afterEach;
test.describe = describe;
test.it = it;

export { test, describe, it, before, after, beforeEach, afterEach };
export default test;
