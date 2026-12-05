import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { getNotificationSnapshotPreview, getNotificationNavigationTarget } from '../src/utils/notificationSnapshotLogic.js';

describe('Notification Snapshot Preview & Removed Content Navigation', () => {
  // From notification-removal-snapshot.test.js
  test('notification shows removed content and image from the snapshot', () => {
    const preview = getNotificationSnapshotPreview({
      snapshot: {
        type: 'moderation_removal',
        contentType: 'post',
        content: 'Removed post text',
        imageUrls: ['https://cdn.example/removed.jpg'],
        createdAt: '2026-10-20T12:00:00.000Z',
      },
    });

    assert.equal(preview.isRemoval, true);
    assert.equal(preview.content, 'Removed post text');
    assert.deepEqual(preview.images, ['https://cdn.example/removed.jpg']);
  });

  // From notification-without-snapshot.test.js
  test('notification without snapshot still renders its existing post preview', () => {
    const notification = { targetPost: { contentSnippet: 'Older notification content', image: null } };
    const preview = getNotificationSnapshotPreview(notification);

    assert.equal(preview.isRemoval, false);
    assert.equal(preview.content, '');
    assert.equal(notification.targetPost.contentSnippet, 'Older notification content');
  });

  // From removed-content-snapshot-no-navigation.test.js
  test('removed content snapshot notice has no navigation', () => {
    const removedNotice = {
      targetPostId: 'post-removed',
      targetPost: { id: 'post-removed' },
      snapshot: { type: 'moderation_removal', content: 'Removed content' },
    };

    assert.equal(getNotificationNavigationTarget(removedNotice), null);
  });
});
