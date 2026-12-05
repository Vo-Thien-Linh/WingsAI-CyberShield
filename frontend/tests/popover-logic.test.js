import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { computeMeasuredPopoverPlacement, computePopoverPlacement } from '../src/utils/popoverLogic.js';

describe('Popover Placement & Viewport Clamping Logic', () => {
  // From popover-first-open-anchor.test.js
  test('anchor popover to the measured anchor rect on first open', () => {
    const result = computeMeasuredPopoverPlacement({
      anchorRect: { top: 300, bottom: 330, left: 96 },
      popoverSize: { width: 180, height: 100 },
      viewport: { width: 390, height: 700 },
      gap: 8,
    });

    assert.equal(result.ready, true);
    assert.equal(result.left, 96);
    assert.equal(result.top, 192);
  });

  // From popover-flip-below.test.js
  test('flip popover below anchor when there is no space above', () => {
    const result = computePopoverPlacement({
      anchorRect: { top: 40, bottom: 70, left: 80 },
      popoverSize: { width: 180, height: 100 },
      viewport: { width: 390, height: 700 },
      gap: 8,
    });

    assert.equal(result.placement, 'bottom');
    assert.equal(result.top, 78);
  });

  // From popover-not-ready-size.test.js
  test('treat popover placement as not ready until size is measured', () => {
    const result = computeMeasuredPopoverPlacement({
      anchorRect: { top: 300, bottom: 330, left: 80 },
      popoverSize: { width: 0, height: 0 },
      viewport: { width: 390, height: 700 },
    });

    assert.equal(result.ready, false);
  });

  // From popover-place-above.test.js
  test('place reaction popover above anchor when space is enough', () => {
    const result = computePopoverPlacement({
      anchorRect: { top: 300, bottom: 330, left: 80 },
      popoverSize: { width: 180, height: 100 },
      viewport: { width: 390, height: 700 },
      gap: 8,
    });

    assert.equal(result.placement, 'top');
    assert.equal(result.top, 192);
    assert.equal(result.left, 80);
  });

  // From popover-recompute-size.test.js
  test('recompute placement when popover size changes', () => {
    const anchorRect = { top: 300, bottom: 330, left: 80 };
    const viewport = { width: 390, height: 700 };
    const small = computeMeasuredPopoverPlacement({
      anchorRect,
      popoverSize: { width: 180, height: 80 },
      viewport,
      gap: 8,
    });
    const large = computeMeasuredPopoverPlacement({
      anchorRect,
      popoverSize: { width: 180, height: 120 },
      viewport,
      gap: 8,
    });

    assert.equal(small.top, 212);
    assert.equal(large.top, 172);
  });

  // From popover-viewport-horizontal.test.js
  test('keep popover inside viewport horizontally', () => {
    const result = computePopoverPlacement({
      anchorRect: { top: 300, bottom: 330, left: 360 },
      popoverSize: { width: 180, height: 100 },
      viewport: { width: 390, height: 700 },
      gap: 8,
    });

    assert.equal(result.left, 202);
  });
});
