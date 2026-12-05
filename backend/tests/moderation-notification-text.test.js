import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  moderationRejectionNotification,
  getModerationNoticeText,
  imageReviewNotification,
} from '../src/services/moderationNotificationText.js';

describe('Moderation Notification Text & Violence Wording', () => {
  // From moderation-notification-text.test.js
  test('admin rejection notification names a post', () => {
    assert.equal(
      moderationRejectionNotification('post'),
      'Bài viết của bạn đã vi phạm tiêu chuẩn cộng đồng.',
    );
  });

  test('admin rejection notification names a comment', () => {
    assert.equal(
      moderationRejectionNotification('comment'),
      'Bình luận của bạn đã vi phạm tiêu chuẩn cộng đồng.',
    );
  });

  // From post-violence-notice-wording.test.js
  test('violence notice for a post says đã vi phạm', () => {
    const expected = 'Bài viết của bạn đã vi phạm tiêu chuẩn cộng đồng.';
    assert.equal(getModerationNoticeText('post', 'rejected_admin'), expected);
    assert.equal(getModerationNoticeText('post', 'rejected_hold'), expected);
    assert.equal(moderationRejectionNotification('post'), expected);
  });

  // From comment-violence-notice-wording.test.js
  test('violence notice for a comment says the comment violated standards', () => {
    const expected = 'Bình luận của bạn đã vi phạm tiêu chuẩn cộng đồng.';
    assert.equal(getModerationNoticeText('comment', 'rejected_admin'), expected);
    assert.equal(getModerationNoticeText('comment', 'rejected_hold'), expected);
    assert.equal(moderationRejectionNotification('comment'), expected);
  });

  // First-stage nsfw & violence notification copy
  test('imageReviewNotification covers first-stage nsfw and rejected_admin decisions', () => {
    assert.match(imageReviewNotification('post', 'first', 'nsfw'), /nhạy cảm/i);
    assert.match(imageReviewNotification('comment', 'first', 'violence'), /Bình luận.*vi phạm/i);
  });
});
