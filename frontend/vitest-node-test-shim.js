import {
  describe,
  it,
  test as vitestTest,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
} from 'vitest';

function wrapTestFn(name, fn) {
  if (fn.length >= 2) {
    return () => new Promise((resolve, reject) => {
      try {
        const maybePromise = fn({ name }, (err) => (err ? reject(err) : resolve()));
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve, reject);
        }
      } catch (err) {
        reject(err);
      }
    });
  }
  return () => fn({ name });
}

const test = Object.assign(
  (name, optionsOrFn, maybeFn) => {
    if (typeof optionsOrFn === 'function') {
      return vitestTest(name, wrapTestFn(name, optionsOrFn));
    }
    if (typeof maybeFn === 'function') {
      return vitestTest(name, wrapTestFn(name, maybeFn));
    }
    return vitestTest(name, optionsOrFn, maybeFn);
  },
  vitestTest
);

export {
  test,
  test as default,
  describe,
  it,
  beforeAll as before,
  afterAll as after,
  beforeEach,
  afterEach,
};
