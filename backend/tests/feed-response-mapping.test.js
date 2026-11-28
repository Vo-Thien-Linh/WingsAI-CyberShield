import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mapPostToResponse } from '../src/controllers/postsController.js';
import { formatImageModerationForViewer } from '../src/services/imageModerationResponse.js';

describe('Posts Controller Feed Response & Moderation Visibility Mapping', () => {
  // From feed-appeal-pending-label.test.js
  test('appeal pending item shows under review label in the feed', () => {
    const response = mapPostToResponse({
      id: 13,
      author_id: 'author-1',
      image_moderation_status: 'appeal_pending',
      image_moderation_label: 'Violence',
      comments: [],
    }, 'author-1');

    assert.equal(response.imageModeration.status, 'appeal_pending');
    assert.equal(response.imageModeration.noticeType, 'appeal_pending');
    assert.match(response.imageModeration.noticeText, /xem xÃ©t|xem xét/i);
    assert.equal(response.imageModeration.canAppeal, false);
  });

  // From feed-mapper-keeps-moderation-fields.test.js
  test('feed mapper keeps moderation fields', () => {
    const response = mapPostToResponse({
      id: 11,
      author_id: 'author-1',
      image_moderation_status: 'rejected_hold',
      image_moderation_label: 'Violence',
      image_moderation_safe: 0.1,
      image_moderation_nsfw: 0.2,
      image_moderation_violence: 0.9,
      image_moderation_thresholds: { violence: 0.8 },
      image_moderation_appealed_at: '2026-10-20T00:00:00Z',
      moderation_expires_at: '2026-10-27T00:00:00Z',
      comments: [],
    }, 'author-1');

    assert.equal(response.imageModeration.status, 'rejected_hold');
    assert.equal(response.imageModeration.label, 'Violence');
    assert.deepEqual(response.imageModeration.scores, { safe: 0.1, nsfw: 0.2, violence: 0.9 });
    assert.deepEqual(response.imageModeration.thresholds, { violence: 0.8 });
    assert.equal(response.imageModeration.appealedAt, '2026-10-20T00:00:00Z');
    assert.equal(response.imageModeration.canAppeal, true);
    assert.equal('moderationExpiresAt' in response.imageModeration, false);
    assert.equal('remainingSeconds' in response.imageModeration, false);
  });

  // From feed-omits-moderation-for-other-viewers.test.js
  test('feed omits moderation state for other viewers', () => {
    const response = mapPostToResponse({
      id: 10,
      author_id: 'author-1',
      image_moderation_status: 'rejected_admin',
      image_moderation_label: 'Violence',
      image_moderation_appealed_at: null,
      moderation_expires_at: null,
      comments: [],
    }, 'viewer-2');

    assert.equal(response.imageModeration, null);
  });

  // From feed-profile-author-moderation-parity.test.js
  test('feed and profile produce the same author state for a rejected admin post', () => {
    const row = {
      id: 12,
      author_id: 'author-1',
      image_moderation_status: 'rejected_admin',
      image_moderation_label: 'Violence',
      image_moderation_safe: 0.1,
      image_moderation_nsfw: 0.1,
      image_moderation_violence: 0.9,
      image_moderation_thresholds: {},
      image_moderation_appealed_at: null,
      moderation_expires_at: null,
      comments: [],
    };
    const feedState = mapPostToResponse(row, 'author-1').imageModeration;
    const profileState = formatImageModerationForViewer({
      status: row.image_moderation_status,
      label: row.image_moderation_label,
      scores: { safe: 0.1, nsfw: 0.1, violence: 0.9 },
      thresholds: {},
      appealedAt: null,
    }, 'post', row.author_id, 'author-1');

    assert.deepEqual(feedState, profileState);
  });

  // From final-violence-hidden-from-everyone.test.js
  test('final violence removes the item for everyone including the author', () => {
    const row = { id: 44, author_id: 'author-1', image_moderation_status: 'rejected_final', comments: [] };

    assert.equal(mapPostToResponse(row, 'author-1').imageModeration, null);
    assert.equal(mapPostToResponse(row, 'viewer-2').imageModeration, null);
  });

  // From image-review-response-visibility.test.js
  test('other users receive no review status on posts or comments', () => {
    const response = mapPostToResponse({
      id: 1,
      author_id: 'author',
      image_moderation_status: 'rejected_admin',
      comments: [{ id: 2, author: { id: 'comment-author' }, imageModeration: { status: 'appeal_pending' } }],
    }, 'viewer');
    assert.equal(response.imageModeration, null);
    assert.equal(response.comments[0].imageModeration, null);
  });

  test('author receives rejected admin status and notice on their own post', () => {
    const response = mapPostToResponse({ id: 1, author_id: 'author', image_moderation_status: 'rejected_admin' }, 'author');
    assert.equal(response.imageModeration.status, 'rejected_admin');
    assert.equal(response.imageModeration.noticeType, 'rejected_admin');
    assert.equal(response.imageModeration.canAppeal, true);
  });
});
