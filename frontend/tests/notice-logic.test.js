import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { markEditPostNotice, clearPostNotice, countVisiblePosts, markDeletedPostNotice, removeDeletedNotice } from '../src/utils/noticeLogic.js';

describe('Post Edit & Delete Notice State Logic', () => {
  // From notice-edit-show.test.js
  test('show edit success notice on the updated post', () => {
    const post = markEditPostNotice({ id: '1' });

    assert.equal(post.inlineNotice.message, 'Cập nhật bài viết thành công');
    assert.equal(post.inlineNotice.tone, 'success');
  });

  // From notice-edit-clear.test.js
  test('clear edit notice after timeout', () => {
    const posts = [markEditPostNotice({ id: '1' })];

    assert.equal(clearPostNotice(posts, '1')[0].inlineNotice, null);
  });

  // From notice-delete-count.test.js
  test('exclude deleted post from counts while notice is visible', () => {
    const posts = [markDeletedPostNotice({ id: '1' }), { id: '2' }];

    assert.equal(countVisiblePosts(posts), 1);
  });

  // From notice-delete-position.test.js
  test('show delete success notice at the deleted post position', () => {
    const posts = [{ id: '1' }, { id: '2' }];
    const result = posts.map((post) => (post.id === '1' ? markDeletedPostNotice(post) : post));

    assert.equal(result[0].inlineNotice.message, 'Xóa bài viết thành công');
    assert.equal(result[1].id, '2');
  });

  // From notice-delete-timeout.test.js
  test('remove delete notice after timeout', () => {
    const posts = [markDeletedPostNotice({ id: '1' }), { id: '2' }];

    assert.deepEqual(removeDeletedNotice(posts, '1'), [{ id: '2' }]);
  });
});
