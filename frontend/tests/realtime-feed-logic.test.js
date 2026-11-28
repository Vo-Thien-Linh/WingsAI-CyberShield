import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { handleRealtimeFeedEvent } from '../src/utils/realtimeFeedLogic.js';

describe('Realtime Feed Event Deduplication & Comment Removal', () => {
  // From realtime-comment-removal.test.js
  test('final rejected comment disappears from the loaded feed', () => {
    const previous = [{ id: '7', commentsCount: 1, comments: [{ id: '8' }] }];
    const next = handleRealtimeFeedEvent(previous, {
      type: 'COMMENT_DELETED', postId: '7', commentId: '8',
    });

    assert.deepEqual(next, [{ id: '7', commentsCount: 0, comments: [] }]);
  });

  // From realtime-own-action-deduplication.test.js
  test('realtime echo of own action does not duplicate the item', () => {
    const post = { id: 'p1', commentsCount: 1, comments: [{ id: 'c1' }] };
    const afterPostEcho = handleRealtimeFeedEvent([post], { type: 'POST_CREATED', post });
    const afterCommentEcho = handleRealtimeFeedEvent(afterPostEcho, {
      type: 'COMMENT_CREATED', postId: 'p1', comment: { id: 'c1' },
    });
    assert.equal(afterPostEcho.length, 1);
    assert.equal(afterCommentEcho[0].comments.length, 1);
    assert.equal(afterCommentEcho[0].commentsCount, 1);
  });
});
