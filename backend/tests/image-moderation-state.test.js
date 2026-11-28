import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { transitionImageModeration } from '../src/services/imageModerationState.js';

describe('Image Moderation State Machine (transitionImageModeration)', () => {
  // From image-moderation-state.test.js
  test('first review safe publishes the item', () => {
    const result = transitionImageModeration({ status: 'pending_review', action: 'first_review', decision: 'safe' });
    assert.equal(result.nextStatus, 'safe');
    assert.equal(result.visibleToOthers, true);
  });

  // From first-review-nsfw-publishes-the-item.test.js
  test("first review nsfw publishes the item", () => {
    const result = transitionImageModeration({ status: 'pending_review', action: 'first_review', decision: 'nsfw' });
    assert.equal(result.nextStatus, 'sensitive'); assert.equal(result.visibleToOthers, true);

  });

  // From first-review-violence-moves-item-to-rejected-admin.test.js
  test("first review violence moves item to rejected admin", () => {
    const result = transitionImageModeration({ status: 'pending_review', action: 'first_review', decision: 'violence' });
    assert.equal(result.nextStatus, 'rejected_admin'); assert.equal(result.visibleToOthers, false);

  });

  // From appeal-moves-rejected-admin-item-to-appeal-pending.test.js
  test("appeal moves rejected admin item to appeal pending", () => {
    const result = transitionImageModeration({ status: 'rejected_admin', action: 'appeal' });
    assert.equal(result.nextStatus, 'appeal_pending'); assert.equal(result.visibleToOthers, false);

  });

  // From second-appeal-is-not-allowed.test.js
  test("second appeal is not allowed", () => {
    const result = transitionImageModeration({ status: 'appeal_pending', action: 'appeal', appealedAt: '2029-01-01T00:00:00Z' });
    assert.equal(result.ok, false); assert.equal(result.statusCode, 409);

  });

  // From final-rejection-cannot-be-appealed-again.test.js
  test("final rejection cannot be appealed again", () => {
    const result = transitionImageModeration({ status: 'rejected_final', action: 'appeal' });
    assert.equal(result.ok, false); assert.equal(result.statusCode, 409);

  });

  // From final-review-safe-publishes-the-item.test.js
  test("final review safe publishes the item", () => {
    const result = transitionImageModeration({ status: 'appeal_pending', action: 'final_review', decision: 'safe' });
    assert.equal(result.nextStatus, 'safe'); assert.equal(result.visibleToOthers, true);

  });

  // From final-safe-review-publishes.test.js
  test('final safe publishes the item', () => {
    const result = transitionImageModeration({ status: 'appeal_pending', action: 'final_review', decision: 'safe' });

    assert.equal(result.nextStatus, 'safe');
    assert.equal(result.visibleToOthers, true);
  });

  // From final-review-nsfw-publishes-the-item-as-sensitive.test.js
  test("final review nsfw publishes the item as sensitive", () => {
    const result = transitionImageModeration({ status: 'appeal_pending', action: 'final_review', decision: 'nsfw' });
    assert.equal(result.nextStatus, 'sensitive'); assert.equal(result.visibleToOthers, true);

  });

  // From final-review-violence-hides-the-item-completely.test.js
  test("final review violence hides the item completely", () => {
    const result = transitionImageModeration({ status: 'appeal_pending', action: 'final_review', decision: 'violence' });
    assert.equal(result.nextStatus, 'rejected_final'); assert.equal(result.visibleToOthers, false);

  });

  // From violence-decisions-create-no-user-penalty.test.js
  test("violence decisions create no user penalty", () => {
    const result = transitionImageModeration({ status: 'pending_review', action: 'first_review', decision: 'violence' });
    assert.equal(result.nextStatus, 'rejected_admin');
    assert.equal(Object.hasOwn(result, 'penalty'), false);
  });

  // Edge cases: invalid action, invalid decision, and already-handled state
  test('rejects invalid action, invalid decisions, and already-handled items', () => {
    assert.deepEqual(
      transitionImageModeration({ status: 'pending_review', action: 'unknown_action' }),
      { ok: false, statusCode: 400, reason: 'invalid_action' }
    );
    assert.deepEqual(
      transitionImageModeration({ status: 'pending_review', action: 'first_review', decision: 'bogus' }),
      { ok: false, statusCode: 400, reason: 'invalid_decision' }
    );
    assert.deepEqual(
      transitionImageModeration({ status: 'safe', action: 'first_review', decision: 'safe' }),
      { ok: false, statusCode: 409, reason: 'handled' }
    );
    assert.deepEqual(
      transitionImageModeration({ status: 'appeal_pending', action: 'final_review', decision: 'bogus' }),
      { ok: false, statusCode: 400, reason: 'invalid_decision' }
    );
    assert.deepEqual(
      transitionImageModeration({ status: 'safe', action: 'final_review', decision: 'safe' }),
      { ok: false, statusCode: 409, reason: 'handled' }
    );
  });
});
