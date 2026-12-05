import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { canEditPost, applyUpdatedPostToList, cancelEditPost, canDeletePost, removePostFromList, runPostDeleteAction, canReportPost } from '../src/utils/postActionLogic.js';
import { countVisiblePosts } from '../src/utils/noticeLogic.js';

describe('Post Edit, Delete, Report Permissions & List Sync Logic', () => {
  // From post-edit-action-own.test.js
  test('show edit action only on own posts', () => {
    assert.equal(canEditPost({ author: { id: 'u1' } }, { id: 'u1' }), true);
    assert.equal(canEditPost({ author: { id: 'u2' } }, { id: 'u1' }), false);
  });

  // From post-edit-apply.test.js
  test('apply updated post to list and show edited label', () => {
    const posts = [{ id: '1', content: 'old', isEdited: false }];
    const result = applyUpdatedPostToList(posts, { id: '1', content: 'new', isEdited: true });

    assert.equal(result[0].content, 'new');
    assert.equal(result[0].isEdited, true);
  });

  // From post-edit-cancel.test.js
  test('cancel edit leaves post unchanged', () => {
    const post = { id: '1', content: 'old', image: 'old.jpg' };

    assert.equal(cancelEditPost(post), post);
  });

  // From post-delete-action-own.test.js
  test('show delete action only on own posts', () => {
    assert.equal(canDeletePost({ author: { id: 'u1' } }, { id: 'u1' }), true);
    assert.equal(canDeletePost({ author: { id: 'u2' } }, { id: 'u1' }), false);
  });

  // From post-delete-cancel.test.js
  test('cancel delete keeps post in list', () => {
    const posts = [{ id: '1' }];

    assert.deepEqual(posts, [{ id: '1' }]);
    assert.deepEqual(removePostFromList(posts, '2'), posts);
  });

  // From post-delete-confirm.test.js
  test('confirm delete removes post from every list', () => {
    const posts = [{ id: '1' }, { id: '2' }];

    assert.deepEqual(removePostFromList(posts, '1'), [{ id: '2' }]);
  });

  // From post-delete-not-found.test.js
  test('remove post from list when api says post does not exist', () => {
    const posts = [{ id: '1' }, { id: '2' }];

    assert.deepEqual(removePostFromList(posts, '2'), [{ id: '1' }]);
  });

  // From post-delete-success.test.js
  test('post is removed only after delete succeeds', async () => {
    let posts = [{ id: '1', content: 'remove after confirmation' }];
    let finishRequest;
    const action = runPostDeleteAction({
      deleteRequest: () => new Promise((resolve) => { finishRequest = resolve; }),
      onSuccess: () => { posts = removePostFromList(posts, '1'); },
    });

    assert.equal(posts.length, 1);
    finishRequest({ success: true });
    await action;

    assert.deepEqual(posts, []);
  });

  // From post-delete-failure.test.js
  test('post is restored when delete request fails', async () => {
    const originalPost = { id: '1', content: 'keep me' };
    let posts = [originalPost];

    await assert.rejects(
      () => runPostDeleteAction({
        deleteRequest: async () => { throw new Error('server error'); },
        onSuccess: () => { posts = removePostFromList(posts, '1'); },
      }),
      /server error/
    );

    assert.deepEqual(posts, [originalPost]);
  });

  // From post-report-hide-own.test.js
  test('hide report action on own post', () => {
    assert.equal(canReportPost({ author: { id: 'u1' } }, { id: 'u1' }), false);
  });

  // From post-report-show-other.test.js
  test('show report action on other users posts', () => {
    assert.equal(canReportPost({ author: { id: 'u2' } }, { id: 'u1' }), true);
  });

  // From appeal-updates-every-list.test.js
  test('appeal updates the item in every list', () => {
    const old = { id: 'p1', imageModeration: { status: 'rejected_hold' } };
    const appealed = { id: 'p1', imageModeration: { status: 'appeal_pending', noticeText: 'Under review' } };
    const lists = [[old], [{ ...old }], [{ ...old }]];
    for (const list of lists.map((items) => applyUpdatedPostToList(items, appealed))) {
      assert.equal(list[0].imageModeration.status, 'appeal_pending');
      assert.equal(list[0].imageModeration.noticeText, 'Under review');
    }
  });

  // From deleted-post-list-counter-sync.test.js
  test('deleted post is removed from every list and counters decrease once', () => {
    const lists = [[{ id: 'p1' }, { id: 'p2' }], [{ id: 'p1' }, { id: 'p2' }]];
    const remaining = lists.map((list) => removePostFromList(list, 'p1'));
    assert.deepEqual(remaining, [[{ id: 'p2' }], [{ id: 'p2' }]]);
    assert.equal(countVisiblePosts(remaining[0]), 1);
  });

  // From edited-original-post-sync.test.js
  test('edit updates the matching original post inside shared cards', () => {
    const posts = [{ id: 'share-1', originalPost: { id: 'original-1', content: 'old', image: 'old.png' } }];
    const updated = applyUpdatedPostToList(posts, { id: 'original-1', content: 'new', image: 'new.png' });
    assert.equal(updated[0].originalPost.content, 'new');
    assert.equal(updated[0].originalPost.image, 'new.png');
  });

  // From edited-post-replaces-every-list.test.js
  test('edited post replaces the item in every list', () => {
    const old = { id: 'p1', content: 'before', image: '/old.png', imageModeration: { status: 'clear' } };
    const updated = { id: 'p1', content: 'after', image_url: '/new.png', imageModeration: { status: 'pending_review' }, isEdited: true };
    const lists = [[old], [{ ...old }], [{ ...old }]];
    const replaced = lists.map((list) => applyUpdatedPostToList(list, updated));
    for (const [list] of replaced) {
      assert.equal(list.content, 'after');
      assert.equal(list.image, '/new.png');
      assert.equal(list.imageModeration.status, 'pending_review');
      assert.equal(list.isEdited, true);
    }
  });

  // From failed-delete-keeps-post-in-lists.test.js
  test('failed delete keeps the post in the lists', async () => {
    const original = { id: 'p1', content: 'still here' };
    let lists = [[original], [{ ...original }]];
    await assert.rejects(runPostDeleteAction({
      deleteRequest: async () => { throw new Error('delete failed'); },
      onSuccess: () => { lists = lists.map((list) => removePostFromList(list, 'p1')); },
    }), /delete failed/);
    assert.equal(lists[0][0].content, 'still here');
    assert.equal(lists[1][0].id, 'p1');
  });
});
