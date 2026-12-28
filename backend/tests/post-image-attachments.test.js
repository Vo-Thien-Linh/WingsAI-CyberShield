import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizePostImageUrls, moderatePostImages } from '../src/services/postImageAttachments.js';
import { createPostService } from '../src/services/postService.js';
import { mapPostToResponse } from '../src/controllers/postsController.js';

test('validates and deduplicates up to five image URLs', () => {
  assert.deepEqual(normalizePostImageUrls(undefined, ' old '), ['old']);
  assert.deepEqual(normalizePostImageUrls([' a ', 'b', 'a']), ['a', 'b']);
  for (const value of [null, undefined]) assert.deepEqual(normalizePostImageUrls(value), []);
  for (const value of ['a', [''], [42], Array(6).fill('a')]) {
    assert.throws(() => normalizePostImageUrls(value), { statusCode: 400 });
  }
});

test('checks every image and keeps the strongest moderation decision', async () => {
  const seen = [];
  const result = await moderatePostImages(['a', 'b', 'c'], async (url) => {
    seen.push(url);
    return { decision: { a: 'safe', b: 'sensitive', c: 'rejected' }[url], images: [{ scores: { safe: 0.1 } }] };
  });
  assert.deepEqual(seen, ['a', 'b', 'c']);
  assert.equal(result.moderation.decision, 'rejected');
  assert.equal(result.attachments.length, 3);
  assert.equal((await moderatePostImages(['a'], null)).moderation.decision, 'pending_review');
});

test('creates and maps multiple images with per-image moderation', async () => {
  let saved;
  const service = createPostService({
    moderationHook: { async afterPostCreated() {} },
    imageModerationClient: async () => ({ decision: 'safe', images: [{ scores: { safe: 0.99 } }] }),
    postRepository: { async createPost(input) { saved = input; return { id: 1, author_id: 'u', image_url: input.imageUrl }; } },
  });
  await service.createPost({ user: { id: 'u' }, content: 'Xin chào', imageUrls: ['a', 'b'], privacy: 'public' });
  assert.equal(saved.imageUrl, 'a');
  assert.deepEqual(saved.imageAttachments.map((item) => item.url), ['a', 'b']);
  assert.deepEqual(mapPostToResponse({ id: 1, image_url: 'a', image_attachments: saved.imageAttachments }).imageUrls, ['a', 'b']);
});

test('editing text preserves existing images and removing one clears the stored list', async () => {
  const updates = [];
  const service = createPostService({
    moderationHook: { async afterPostEdited() {} },
    imageModerationClient: async () => ({ decision: 'safe', images: [{ scores: { safe: 1 } }] }),
    postRepository: {
      async findByIdForOwnerAction() {
        return { id: 1, author_id: 'u', content: 'Cũ', image_url: 'a',
          image_attachments: [{ url: 'a' }, { url: 'b' }], image_moderation_status: 'safe' };
      },
      async updatePost(input) { updates.push(input); return { id: 1 }; },
    },
  });
  await service.editPost({ user: { id: 'u' }, postId: 1, content: 'Mới', imageUrl: 'a' });
  assert.equal(updates[0].imageAttachments, undefined);
  await service.editPost({ user: { id: 'u' }, postId: 1, content: 'Mới', imageUrl: 'a', imageUrls: ['a'] });
  assert.deepEqual(updates[1].imageAttachments, []);
});
