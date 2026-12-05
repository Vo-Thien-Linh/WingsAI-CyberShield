import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewerSeePost, normalizePostPrivacy } from '../src/repositories/postVisibility.js';
import { createHashtagRepository } from '../src/repositories/hashtagRepository.js';
import { realtimeService } from '../src/services/realtimeService.js';
import { createPostService } from '../src/services/postService.js';
import fs from 'node:fs';
import { createReportsController } from '../src/controllers/reportsController.js';
import { mapPostToResponse } from '../src/controllers/postsController.js';

test('public post is visible to everyone', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'viewer', authorId: 'author', privacy: 'public', friendshipStatus: null,
  }), true);
});

test('null privacy is treated as public', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'viewer', authorId: 'author', privacy: null, friendshipStatus: null,
  }), true);
});

test('legacy private privacy is normalized to only-me visibility', () => {
  assert.equal(normalizePostPrivacy('private'), 'only_me');
  assert.equal(canViewerSeePost({ viewerId: 'author', authorId: 'author', privacy: 'private' }), true);
  assert.equal(canViewerSeePost({ viewerId: 'viewer', authorId: 'author', privacy: 'private' }), false);
});

test('friends post is visible to an accepted friend', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'friend', authorId: 'author', privacy: 'friends', friendshipStatus: 'accepted',
  }), true);
});

test('friends post is hidden from a pending friend request', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'pending', authorId: 'author', privacy: 'friends', friendshipStatus: 'pending',
  }), false);
});

test('single post returns not found for unauthorized viewer', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'stranger', authorId: 'author', privacy: 'only_me', friendshipStatus: 'accepted',
  }), false);
});

test('only me post is visible to its author', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'author', authorId: 'author', privacy: 'only_me', friendshipStatus: null,
  }), true);
});

test('blocked user cannot see the author post', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'blocked-user', authorId: 'author', privacy: 'public', blocked: true,
  }), false);
  assert.equal(canViewerSeePost({
    viewerId: 'author', authorId: 'author', privacy: 'public', blocked: true,
  }), true);
});

test('privacy never overrides moderation visibility', () => {
  assert.equal(canViewerSeePost({
    viewerId: 'stranger', authorId: 'author', privacy: 'public', aiStatus: 'pending', imageModerationStatus: 'pending_review',
  }), false);
  assert.equal(canViewerSeePost({
    viewerId: 'author', authorId: 'author', privacy: 'only_me', aiStatus: 'pending', imageModerationStatus: 'pending_review',
  }), true);
  assert.equal(canViewerSeePost({
    viewerId: 'author', authorId: 'author', privacy: 'public', aiStatus: 'approved', imageModerationStatus: 'rejected_final',
  }), false);
});

test('hashtag list hides friends and only me posts from strangers', async () => {
  const queries = [];
  const pool = { query: async (text) => {
    queries.push(text);
    if (text.includes('COUNT(*) OVER')) return { rows: [] };
    return { rows: [] };
  } };
  await createHashtagRepository({ pool, postRepository: { findById: async () => null } })
    .findPosts({ tag: 'tag', viewerId: 'viewer' });
  assert.match(queries[0], /f\."status" = 'accepted'/);
  assert.match(queries[0], /COALESCE\(p\.privacy, 'public'\)/);
});

test('only me post is never broadcast to another viewer', () => {
  const author = { writes: [], write(chunk) { this.writes.push(chunk); } };
  const stranger = { writes: [], write(chunk) { this.writes.push(chunk); } };
  realtimeService.addClient(author, 'author');
  realtimeService.addClient(stranger, 'stranger');
  try {
    realtimeService.broadcast({ type: 'POST_CREATED', audienceUserIds: ['author'], post: { id: '1' } });
    assert.equal(author.writes.length, 1);
    assert.equal(stranger.writes.length, 0);
  } finally {
    realtimeService.removeClient(author);
    realtimeService.removeClient(stranger);
  }
});

test('friends post is broadcast only to friends', () => {
  const friend = { writes: [], write(chunk) { this.writes.push(chunk); } };
  const stranger = { writes: [], write(chunk) { this.writes.push(chunk); } };
  realtimeService.addClient(friend, 'friend');
  realtimeService.addClient(stranger, 'stranger');
  try {
    realtimeService.broadcast({ type: 'POST_CREATED', audienceUserIds: ['author', 'friend'], post: { id: '2' } });
    assert.equal(friend.writes.length, 1);
    assert.equal(stranger.writes.length, 0);
  } finally {
    realtimeService.removeClient(friend);
    realtimeService.removeClient(stranger);
  }
});

test('sharing a non public post is rejected', async () => {
  const service = createPostService({
    postRepository: {
      findById: async () => ({ id: 1, author_id: 'author', privacy: 'friends', ai_status: 'approved' }),
      sharePost: async () => { throw new Error('should not share'); },
    },
  });
  await assert.rejects(
    service.sharePost({ user: { id: 'viewer' }, originalPostId: 1, content: '' }),
    (error) => error.statusCode === 403 && error.message === 'Bài viết này không thể chia sẻ'
  );
});

test('create post stores the chosen privacy', async () => {
  let created;
  const service = createPostService({
    postRepository: {
      createPost: async (input) => { created = input; return { id: 1, ...input }; },
      findVisiblePosts: async () => [],
    },
    moderationHook: { afterPostCreated: async () => {} },
  });
  await service.createPost({ user: { id: 'author' }, content: 'hello', privacy: 'friends' });
  assert.equal(created.privacy, 'friends');
});

test('create post rejects an invalid privacy', async () => {
  const service = createPostService({
    postRepository: { createPost: async () => { throw new Error('should not create'); } },
  });
  await assert.rejects(
    service.createPost({ user: { id: 'author' }, content: 'hello', privacy: 'followers' }),
    (error) => error.statusCode === 400 && error.message === 'Quyền riêng tư không hợp lệ'
  );
});

test('create post uses the default privacy when missing', async () => {
  let created;
  const service = createPostService({
    postRepository: {
      pool: { query: async () => ({ rows: [{ post_default_privacy: 'only_me' }] }) },
      createPost: async (input) => { created = input; return { id: 1, ...input }; },
    },
    moderationHook: { afterPostCreated: async () => {} },
  });
  await service.createPost({ user: { id: 'author' }, content: 'hello' });
  assert.equal(created.privacy, 'only_me');
});

test('author can change privacy without marking the post edited', async () => {
  let privacyUpdate;
  const service = createPostService({
    postRepository: {
      findByIdForOwnerAction: async () => ({ id: 1, author_id: 'author', content: 'hello', image_url: null, privacy: 'public', image_moderation_status: null, ai_status: 'approved' }),
      updatePostPrivacy: async (input) => { privacyUpdate = input; return { id: 1, privacy: input.privacy, edited_at: null }; },
    },
  });
  const result = await service.editPost({ user: { id: 'author' }, postId: 1, content: 'hello', imageUrl: null, privacy: 'friends' });
  assert.equal(privacyUpdate.privacy, 'friends');
  assert.equal(result.edited_at, null);
});

test('search uses accepted friendship privacy rules', () => {
  const source = fs.readFileSync(new URL('../app/routes/search.py', import.meta.url), 'utf8');
  assert.match(source, /Friendship\.status == "accepted"/);
  assert.match(source, /func\.coalesce\(Post\.privacy, "public"\)/);
});

test('cannot report an invisible post', async () => {
  let reported = false;
  const controller = createReportsController({
    postRepository: { findById: async () => null },
    reportRepository: { createReport: async () => { reported = true; return { data: {} }; } },
  });
  const next = (error) => { throw error; };
  await assert.rejects(
    controller.createReport({
      user: { id: 'viewer' },
      body: { targetType: 'post', targetId: 12 },
    }, {}, next),
    (error) => error.statusCode === 404
  );
  assert.equal(reported, false);
});

test('privacy sql uses valid columns', () => {
  const schema = fs.readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8');
  assert.match(schema, /privacy\s+VARCHAR\(20\)/i);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS friendships/i);
  assert.match(schema, /status IN \('pending', 'accepted', 'declined', 'blocked'\)/i);
});

test('post response carries privacy when the row contains it', () => {
  const response = mapPostToResponse({
    id: 1, author_id: 'author', content: 'hello', privacy: 'friends',
    created_at: new Date(), full_name: 'Author', username: 'author',
  });
  assert.equal(response.privacy, 'friends');
});

test('shared post response preserves an unavailable original id', () => {
  const response = mapPostToResponse({
    id: 2, author_id: 'sharer', content: 'shared', original_post_id: 99,
    created_at: new Date(), full_name: 'Sharer', username: 'sharer',
  });
  assert.equal(response.originalPost, null);
  assert.equal(response.originalPostId, '99');
});
