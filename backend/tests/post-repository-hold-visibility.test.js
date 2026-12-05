import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPostRepository } from '../src/repositories/postRepository.js';
import { buildPostVisibilityPredicate } from '../src/repositories/postVisibility.js';

describe('Post Repository Held & Image Review Read Visibility', () => {
  // From automatic-hold-visible-to-author.test.js
  test('automatic hold item stays visible to its author', async () => {
    const heldPost = {
      id: 5,
      author_id: 'author-1',
      image_moderation_status: 'rejected_hold',
      image_moderation_label: 'Violence',
      image_moderation_violence: 0.95,
      content: 'held post',
      full_name: 'Author',
      ai_status: 'approved',
    };
    const repository = createPostRepository({ pool: { async query(sql) {
      if (sql.includes('FROM posts p')) return { rows: [heldPost] };
      return { rows: [] };
    } } });

    const posts = await repository.findVisiblePosts({ viewerId: 'author-1' });
    assert.equal(posts.length, 1);
    assert.equal(posts[0].image_moderation_status, 'rejected_hold');
  });

  test('pending video is visible to its owner but remains unpublished to other viewers', async () => {
    const queries = [];
    const repository = createPostRepository({ pool: { async query(sql) {
      queries.push(sql);
      if (sql.includes('FROM posts p')) return { rows: [{ id: 8, author_id: 'author-1', video_url: 'video', video_moderation_status: 'pending_review' }] };
      return { rows: [] };
    } } });

    await repository.findVisiblePosts({ viewerId: 'author-1' });
    await repository.findVisiblePosts({ viewerId: 'viewer-2' });
    const postQueries = queries.filter((sql) => sql.includes('FROM posts p'));
    assert.equal(postQueries.length, 2);
    assert.match(postQueries[0], /p\.video_url IS NULL OR p\.video_moderation_status IN \('safe', 'sensitive'\)/);
    assert.match(postQueries[0], /p\.author_id = \$1 AND p\.video_moderation_status IN \('hidden', 'pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending'\)/);
  });

  test('hidden NSFW video is visible to its owner but not to other viewers', () => {
    const ownerSql = buildPostVisibilityPredicate('$1');
    const publicSql = buildPostVisibilityPredicate();
    assert.match(ownerSql, /p\.author_id = \$1 AND p\.video_moderation_status IN \('hidden'/);
    assert.match(publicSql, /p\.video_moderation_status IN \('safe', 'sensitive'\)/);
    assert.doesNotMatch(publicSql, /'hidden'/);
  });

  // From held-item-never-expires-from-feed.test.js
  test('held item is never deleted by time', async () => {
    let query;
    const repository = createPostRepository({ pool: { async query(sql) { query = sql; return { rows: [] }; } } });
    await repository.findVisiblePosts({ viewerId: 'author-1' });

    assert.match(query, /p\.author_id = \$1 AND p\.image_moderation_status IN \('pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending'\)/);
    assert.doesNotMatch(query.slice(query.indexOf('WHERE')), /moderation_expires_at|CURRENT_TIMESTAMP/);
  });

  // From image-review-read-visibility.test.js
  test('rejected final comments are excluded from feed comment lists', async () => {
    const queries = [];
    const repository = createPostRepository({ pool: { async query(sql) {
      queries.push(sql);
      if (sql.includes('FROM posts p')) return { rows: [{ id: 1, author_id: 'author', ai_status: 'approved', comments_count: 0 }] };
      return { rows: [] };
    } } });
    await repository.findVisiblePosts({ viewerId: 'viewer' });
    const commentQuery = queries.find((sql) => sql.includes('FROM comments c'));
    assert.ok(commentQuery);
    assert.doesNotMatch(commentQuery, /rejected_final/);
    assert.match(commentQuery, /c\.image_moderation_status IS NULL OR c\.image_moderation_status IN \('safe', 'sensitive'\)/);
  });

  // From old-expiry-hold-visible-to-author.test.js
  test('existing hold with an old expiry stays visible to its author', async () => {
    const legacyHeldPost = {
      id: 6,
      author_id: 'author-1',
      image_moderation_status: 'rejected_hold',
      moderation_expires_at: '2020-01-01T00:00:00.000Z',
      content: 'legacy held post',
      full_name: 'Author',
    };
    let queryText = '';
    const repository = createPostRepository({ pool: { async query(sql) {
      queryText = sql;
      return { rows: [legacyHeldPost] };
    } } });

    const posts = await repository.findVisiblePosts({ viewerId: 'author-1' });
    assert.equal(posts.length, 1);
    assert.equal(posts[0].moderation_expires_at, legacyHeldPost.moderation_expires_at);
    assert.doesNotMatch(queryText, /moderation_expires_at\s*>/i);
  });
});
