import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { appendCreatedComment, incrementPostCountOnce, prependCreatedPost, replacePostComments } from '../src/utils/creationFlowLogic.js';
import { getProfilePosts } from '../src/utils/profilePostLogic.js';

describe('Post & Comment Creation Counter and Feed/Profile Sync', () => {
  // From created-comment-immediate-counter.test.js
  test('created comment appears immediately and counter increases once', () => {
    const original = { id: 'p1', commentsCount: 2, comments: [{ id: 'c1' }, { id: 'c2' }] };
    const comment = { id: 'c3', content: 'just added' };
    const updated = appendCreatedComment(original, comment);
    const echoed = appendCreatedComment(updated, comment);
    assert.equal(updated.comments.at(-1), comment);
    assert.equal(updated.commentsCount, 3);
    assert.equal(echoed.commentsCount, 3);
  });

  // From created-post-counter-once.test.js
  test('created post increases the profile counter once', () => {
    const user = { id: 'author', postsCount: 4 };
    const post = { id: 'new', author_id: 'author' };
    assert.equal(incrementPostCountOnce(user, post, false).postsCount, 5);
    assert.equal(incrementPostCountOnce(user, post, true).postsCount, 4);
  });

  // From created-post-feed-profile-sync.test.js
  test('created post appears in feed and profile lists', () => {
    const created = { id: 'new', author: { id: 'author' }, imageModeration: { status: 'pending_review' } };
    const feed = prependCreatedPost([{ id: 'older' }], created);
    const profile = getProfilePosts({ isOwnProfile: true, posts: feed, targetUserId: 'author' });
    assert.equal(feed[0], created);
    assert.deepEqual(profile, [created]);
  });

  // From modal-comment-replaces-shared-state.test.js
  test('modal comment updates shared post immediately and keeps its counter once', () => {
    const post = { id: 'p1', commentsCount: 1, comments: [{ id: 'c1' }] };
    const newComment = { id: 'c2', content: 'new comment' };
    const updated = replacePostComments(post, [post.comments[0], newComment, newComment], 2);
    assert.deepEqual(updated.comments.map((comment) => comment.id), ['c1', 'c2']);
    assert.equal(updated.commentsCount, 2);
  });

  test('post composer exposes a real busy state and spinner while uploading or creating', async () => {
    const source = await readFile(new URL('../src/components/CreatePostCard.jsx', import.meta.url), 'utf8');
    assert.match(source, /setSubmitStage\(videoFile \? 'Đang tải video lên\.\.\.'/);
    assert.match(source, /aria-busy=\{isSubmitting \|\| isUploadingImage\}/);
    assert.match(source, /Loader2 className="w-3\.5 h-3\.5 animate-spin/);
  });
});
