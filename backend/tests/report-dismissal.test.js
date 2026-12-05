import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { restoreReportedTextModeration } from '../src/services/reportDismissal.js';

describe('Report Dismissal & Text/Image Moderation Restoration', () => {
  // From dismissed-report-restores-text-moderation.test.js
  test('dismissed report restores text moderation of the reported item', async () => {
    const post = { id: 'post-2', ai_label: 'Toxic', ai_status: 'hidden' };
    const pool = {
      async query(sql, params) {
        assert.match(sql, /UPDATE posts/);
        assert.deepEqual(params, ['post-2']);
        post.ai_label = 'Normal';
        post.ai_status = 'approved';
        return { rowCount: 1 };
      },
    };

    await restoreReportedTextModeration(pool, { targetType: 'post', targetId: post.id });

    assert.deepEqual(post, { id: 'post-2', ai_label: 'Normal', ai_status: 'approved' });
  });

  // From dismissed-report-does-not-lift-unrelated-restriction.test.js
  test('dismissed report does not lift unrelated restriction', async () => {
    const user = {
      id: 'author-1',
      status: 'cooldown',
      cooldown_reason: 'restriction from another moderation decision',
    };
    const queries = [];
    const pool = {
      async query(sql, params) {
        queries.push({ sql, params });
      },
    };

    await restoreReportedTextModeration(pool, { targetType: 'comment', targetId: 'comment-1' });

    assert.equal(user.status, 'cooldown');
    assert.equal(user.cooldown_reason, 'restriction from another moderation decision');
    assert.equal(queries.length, 1);
    assert.match(queries[0].sql, /UPDATE comments/);
    assert.doesNotMatch(queries[0].sql, /UPDATE users/);
  });

  // From dismissed-report-keeps-image-review-state.test.js
  test('dismissed report keeps image review state', async () => {
    const imageReviewState = {
      image_moderation_status: 'appeal_pending',
      image_moderation_label: 'violence',
      moderation_expires_at: '2026-10-27T00:00:00.000Z',
    };
    const queries = [];
    const pool = {
      async query(sql, params) {
        queries.push({ sql, params });
      },
    };

    await restoreReportedTextModeration(pool, { targetType: 'post', targetId: 'post-1' });

    assert.equal(queries.length, 1);
    assert.match(queries[0].sql, /SET ai_label = 'Normal', ai_status = 'approved'/);
    assert.doesNotMatch(queries[0].sql, /image_moderation|moderation_expires_at/);
    assert.deepEqual(imageReviewState, {
      image_moderation_status: 'appeal_pending',
      image_moderation_label: 'violence',
      moderation_expires_at: '2026-10-27T00:00:00.000Z',
    });
  });
});
