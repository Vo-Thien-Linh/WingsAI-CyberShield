import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { togglePostMenu, closePostMenu, shouldClosePostMenuForPointer } from '../src/utils/menuLogic.js';

describe('Post Menu Logic (open, close, outside click, escape)', () => {
  // From menu-open-single.test.js
  test('opening a post menu closes the menu of another post', () => {
    assert.equal(togglePostMenu('post-1', 'post-2'), 'post-2');
  });

  // From menu-close-action.test.js
  test('close menu after choosing an action', () => {
    assert.equal(closePostMenu(), null);
  });

  // From menu-close-escape.test.js
  test('close menu on escape key', () => {
    assert.equal(closePostMenu(), null);
  });

  // From menu-close-outside.test.js
  test('close menu when clicking outside', () => {
    const target = {};
    const menuElement = { contains: () => false };
    const triggerElement = { contains: () => false };

    assert.equal(shouldClosePostMenuForPointer({ target, menuElement, triggerElement }), true);
  });

  // From menu-keep-inside.test.js
  test('keep menu open when clicking inside menu or its trigger', () => {
    const target = {};

    assert.equal(shouldClosePostMenuForPointer({
      target,
      menuElement: { contains: () => true },
      triggerElement: { contains: () => false },
    }), false);
    assert.equal(shouldClosePostMenuForPointer({
      target,
      menuElement: { contains: () => false },
      triggerElement: { contains: () => true },
    }), false);
  });
});
