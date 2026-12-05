import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { applyReactionState, applyReactionCounts, rollbackReactionState, getSummaryReactions, hasReactionCounts, getGivenReactionCounts } from '../src/utils/reactionLogic.js';

describe('Post Reaction State, Counts & Summary Display Logic', () => {
  // From reaction-change.test.js
  test('change reaction type and keep total count unchanged', () => {
    const result = applyReactionState({
      currentReaction: 'like',
      selectedReaction: 'haha',
      totalCount: 4,
    });

    assert.deepEqual(result, {
      action: 'updated',
      myReaction: 'haha',
      totalCount: 4,
    });
  });

  // From reaction-remove.test.js
  test('remove reaction when same icon is clicked and decrease count', () => {
    const result = applyReactionState({
      currentReaction: 'love',
      selectedReaction: 'love',
      totalCount: 8,
    });

    assert.deepEqual(result, {
      action: 'removed',
      myReaction: null,
      totalCount: 7,
    });
  });

  // From reaction-count-update.test.js
  test('update counts immediately when user changes reaction', () => {
    const result = applyReactionCounts({
      counts: {
        like: 2,
        love: 1,
        haha: 0,
        wow: 0,
        sad: 0,
        angry: 0,
      },
      previousReaction: 'like',
      nextReaction: 'love',
    });

    assert.equal(result.like, 1);
    assert.equal(result.love, 2);
  });

  // From reaction-failure.test.js
  test('keep previous state and show failure message on system error', () => {
    const result = rollbackReactionState({
      previousReaction: 'sad',
      previousCount: 12,
      error: new Error('database is down'),
    });

    assert.deepEqual(result, {
      myReaction: 'sad',
      totalCount: 12,
      errorMessage: 'Thả icon thất bại',
    });
  });

  // From reaction-summary-empty.test.js
  test('show no icons for post without reactions', () => {
    const counts = {
      like: 0,
      love: 0,
      haha: 0,
      wow: 0,
      sad: 0,
      angry: 0,
    };

    assert.deepEqual(getSummaryReactions({ counts }), []);
    assert.equal(hasReactionCounts(counts), false);
  });

  // From reaction-summary-limit.test.js
  test('show top three reaction types by count for viewer without reaction', () => {
    const result = getSummaryReactions({
      counts: {
        like: 4,
        love: 8,
        haha: 2,
        wow: 8,
        sad: 1,
        angry: 7,
      },
      myReaction: null,
    });

    assert.deepEqual(result.map((reaction) => reaction.id), ['love', 'wow', 'angry']);
  });

  // From reaction-summary-tie-order.test.js
  test('break ties by fixed reaction order', () => {
    const result = getSummaryReactions({
      counts: {
        like: 2,
        love: 2,
        haha: 2,
        wow: 2,
        sad: 0,
        angry: 0,
      },
    });

    assert.deepEqual(result.map((reaction) => reaction.id), ['like', 'love', 'haha']);
  });

  // From reaction-summary-top-two-others.test.js
  test('keep top two other reactions when viewer reacts with a rare type', () => {
    const result = getSummaryReactions({
      counts: {
        like: 5,
        love: 3,
        haha: 0,
        wow: 2,
        sad: 1,
        angry: 0,
      },
      myReaction: 'sad',
    });

    assert.deepEqual(result.map((reaction) => reaction.id), ['like', 'love', 'sad']);
  });

  // From reaction-summary-viewer-in-top.test.js
  test('show top three normally when viewer reaction is already in top three', () => {
    const result = getSummaryReactions({
      counts: {
        like: 9,
        love: 6,
        haha: 4,
        wow: 2,
        sad: 1,
        angry: 0,
      },
      myReaction: 'haha',
    });

    assert.deepEqual(result.map((reaction) => reaction.id), ['like', 'love', 'haha']);
  });

  // From reaction-summary-viewer-rare.test.js
  test('always include viewer reaction even when it is not in top three', () => {
    const result = getSummaryReactions({
      counts: {
        like: 10,
        love: 8,
        haha: 6,
        wow: 4,
        sad: 1,
        angry: 0,
      },
      myReaction: 'sad',
    });

    assert.equal(result.some((reaction) => reaction.id === 'sad'), true);
    assert.deepEqual(result.map((reaction) => reaction.id), ['like', 'love', 'sad']);
  });

  // From reaction-summary-viewer-removed.test.js
  test('hide viewer reaction after the viewer removes it', () => {
    const result = getSummaryReactions({
      counts: {
        like: 5,
        love: 3,
        haha: 2,
        wow: 0,
        sad: 0,
        angry: 0,
      },
      myReaction: null,
    });

    assert.equal(result.some((reaction) => reaction.id === 'sad'), false);
    assert.deepEqual(result.map((reaction) => reaction.id), ['like', 'love', 'haha']);
  });

  // From reaction-summary-visible.test.js
  test('show only reaction types that have been given', () => {
    const result = getGivenReactionCounts({
      like: 2,
      love: 0,
      haha: 1,
      wow: 0,
      sad: 0,
      angry: 0,
    });

    assert.deepEqual(result.map((reaction) => reaction.id), ['like', 'haha']);
  });

  // From reaction-tooltip.test.js
  test('list reaction counts by type for hover tooltip', () => {
    const result = getSummaryReactions({
      counts: {
        like: 1,
        love: 3,
        haha: 0,
        wow: 2,
        sad: 0,
        angry: 0,
      },
      max: Number.POSITIVE_INFINITY,
    });

    assert.deepEqual(
      result.map(({ id, label, count }) => ({ id, label, count })),
      [
        { id: 'love', label: 'Yêu thích', count: 3 },
        { id: 'wow', label: 'Wow', count: 2 },
        { id: 'like', label: 'Thích', count: 1 },
      ]
    );
  });
});
