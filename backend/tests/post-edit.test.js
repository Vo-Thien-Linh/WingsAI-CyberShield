import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPostService } from '../src/services/postService.js';
import { createPostRepository } from '../src/repositories/postRepository.js';
import { mapPostToResponse } from '../src/controllers/postsController.js';

describe('Post Editing Service, Authorization & Image Re-moderation', () => {
  // From edit-post-auth.test.js
  test('reject edit post when user is not authenticated', async () => {
    const service = createPostService({ postRepository: {}, moderationHook: {} });

    await assert.rejects(
      () => service.editPost({ user: null, postId: '1', content: 'new' }),
      (error) => {
        assert.equal(error.statusCode, 401);
        return true;
      }
    );
  });

  // From edit-post-empty.test.js
  test('reject edit post when content is empty', async () => {
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1', ai_status: 'approved' };
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.editPost({ user: { id: 'u1' }, postId: '1', content: '   ' }),
      (error) => {
        assert.equal(error.statusCode, 400);
        assert.equal(error.message, 'Nội dung không được để trống');
        return true;
      }
    );
  });

  // From edit-post-not-found.test.js
  test('reject edit with not found message when post does not exist', async () => {
    const service = createPostService({
      postRepository: { async findById() { return null; } },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.editPost({ user: { id: 'u1' }, postId: '404', content: 'new' }),
      (error) => {
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, 'Bài viết không tồn tại');
        return true;
      }
    );
  });

  // From edit-post-other-user.test.js
  test('other user cannot edit the post', async () => {
    let updated = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'owner', image_moderation_status: 'safe', ai_status: 'approved' };
        },
        async updatePost() {
          updated = true;
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.editPost({ user: { id: 'other' }, postId: '1', content: 'changed', imageUrl: null }),
      (error) => error.statusCode === 403
    );
    assert.equal(updated, false);
  });

  // From edit-post-owner.test.js
  test('reject edit post when user is not the post owner and keep content unchanged', async () => {
    let updateCalled = false;
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'owner', ai_status: 'approved', content: 'old' };
        },
        async updatePost() {
          updateCalled = true;
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.editPost({ user: { id: 'other' }, postId: '1', content: 'new' }),
      (error) => {
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, 'Bạn không có quyền chỉnh sửa bài viết này');
        return true;
      }
    );
    assert.equal(updateCalled, false);
  });

  // From edit-post-update.test.js
  test('update content and image while keeping original created time', async () => {
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1', ai_status: 'approved', created_at: createdAt };
        },
        async updatePost({ content, imageUrl }) {
          return { id: '1', author_id: 'u1', content, image_url: imageUrl, created_at: createdAt, edited_at: new Date() };
        },
      },
      moderationHook: { async afterPostEdited() {} },
    });

    const post = await service.editPost({ user: { id: 'u1' }, postId: '1', content: ' new ', imageUrl: 'image.jpg' });

    assert.equal(post.content, 'new');
    assert.equal(post.image_url, 'image.jpg');
    assert.equal(post.created_at, createdAt);
  });

  // From edit-post-hidden.test.js
  test('reject edit when post is hidden', async () => {
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1', ai_status: 'hidden' };
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.editPost({ user: { id: 'u1' }, postId: '1', content: 'new' }),
      (error) => {
        assert.equal(error.statusCode, 403);
        return true;
      }
    );
  });

  // From edit-post-restricted.test.js
  test('reject edit when user is restricted', async () => {
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1', ai_status: 'approved' };
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.editPost({ user: { id: 'u1', status: 'cooldown' }, postId: '1', content: 'new' }),
      (error) => {
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, 'Tài khoản của bạn đang bị hạn chế');
        return true;
      }
    );
  });

  // From edit-post-moderation-hook.test.js
  test('call moderation hook after post edit', async () => {
    let hookCalled = false;
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1', ai_status: 'approved' };
        },
        async updatePost() {
          return { id: '1', author_id: 'u1' };
        },
      },
      moderationHook: { async afterPostEdited() { hookCalled = true; } },
    });

    await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'new' });

    assert.equal(hookCalled, true);
  });

  // From edit-post-remove-image.test.js
  test('remove image when image url is cleared', async () => {
    let savedImageUrl = 'old.jpg';
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1', ai_status: 'approved' };
        },
        async updatePost({ imageUrl }) {
          savedImageUrl = imageUrl;
          return { id: '1', author_id: 'u1', image_url: imageUrl };
        },
      },
      moderationHook: { async afterPostEdited() {} },
    });

    await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'new', imageUrl: '' });

    assert.equal(savedImageUrl, null);
  });

  // From edit-post-remove-image-clears-review.test.js
  test('author can remove the image of a post', async () => {
    let saved;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() { return { id: '1', author_id: 'u1', image_moderation_status: 'sensitive', ai_status: 'approved' }; },
        async updatePost(value) { saved = value; return { id: '1', author_id: 'u1', image_url: value.imageUrl }; },
      },
      moderationHook: { async afterPostEdited() {} },
    });

    const post = await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: null });
    assert.equal(saved.imageUrl, null);
    assert.deepEqual(saved.imageModeration, { decision: null, label: null, images: [], thresholds: null });
    assert.equal(post.image_url, null);
  });

  // From edit-post-replace-image.test.js
  test('author can replace the image of a post', async () => {
    let saved;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() { return { id: '1', author_id: 'u1', image_moderation_status: 'safe', ai_status: 'approved' }; },
        async updatePost(value) { saved = value; return { id: '1', author_id: 'u1', image_url: value.imageUrl }; },
      },
      moderationHook: { async afterPostEdited() {} },
      async imageModerationClient(url) { return { decision: 'safe', label: 'Safe', images: [{ scores: { safe: 0.99, nsfw: 0, violence: 0 } }] }; },
    });

    const post = await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: 'https://res.cloudinary.com/test/new.png' });
    assert.equal(saved.imageUrl, post.image_url);
    assert.equal(saved.imageModeration.decision, 'safe');
  });

  // From edit-post-image-moderation.test.js
  test('editing with a new image still runs image moderation', async () => {
    let moderatedUrl = null;
    let savedModeration = null;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: 'safe', ai_status: 'approved' };
        },
        async updatePost({ imageModeration }) {
          savedModeration = imageModeration;
          return { id: '1', author_id: 'u1', image_url: 'new-image.jpg' };
        },
      },
      moderationHook: { async afterPostEdited() {} },
      async imageModerationClient(imageUrl) {
        moderatedUrl = imageUrl;
        return { decision: 'sensitive', thresholds: {}, images: [{ scores: { safe: 0.1, nsfw: 0.9, violence: 0 } }] };
      },
    });

    await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: 'new-image.jpg' });

    assert.equal(moderatedUrl, 'new-image.jpg');
    assert.equal(savedModeration.decision, 'sensitive');
  });

  // From edit-post-image-is-remoderated.test.js
  test('edited image goes through image moderation', async () => {
    let moderatedUrl;
    let savedModeration;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() { return { id: '1', author_id: 'u1', image_moderation_status: 'safe', ai_status: 'approved' }; },
        async updatePost(value) { savedModeration = value.imageModeration; return { id: '1', author_id: 'u1', image_url: value.imageUrl }; },
      },
      moderationHook: { async afterPostEdited() {} },
      async imageModerationClient(url) {
        moderatedUrl = url;
        return { decision: 'rejected', label: 'Violence', thresholds: {}, images: [{ scores: { safe: 0.1, nsfw: 0, violence: 0.95 } }] };
      },
    });

    await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: 'https://res.cloudinary.com/test/new.png' });
    assert.equal(moderatedUrl, 'https://res.cloudinary.com/test/new.png');
    assert.equal(savedModeration.decision, 'rejected_hold');
  });

  // From edit-post-null-image-status.test.js
  test('author can edit own post with null moderation status', async () => {
    let updated = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: null, ai_status: 'approved' };
        },
        async updatePost() {
          updated = true;
          return { id: '1', author_id: 'u1', content: 'updated' };
        },
      },
      moderationHook: { async afterPostEdited() {} },
    });

    const result = await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: null });

    assert.equal(result.content, 'updated');
    assert.equal(updated, true);
  });

  // From edit-post-safe-image-status.test.js
  test('author can edit own safe post', async () => {
    let updated = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: 'safe', ai_status: 'approved' };
        },
        async updatePost() {
          updated = true;
          return { id: '1', author_id: 'u1', content: 'updated' };
        },
      },
      moderationHook: { async afterPostEdited() {} },
    });

    const result = await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: null });

    assert.equal(result.content, 'updated');
    assert.equal(updated, true);
  });

  // From edit-post-sensitive-image-status.test.js
  test('author can edit own sensitive post', async () => {
    let updated = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: 'sensitive', ai_status: 'approved' };
        },
        async updatePost() {
          updated = true;
          return { id: '1', author_id: 'u1', content: 'updated' };
        },
      },
      moderationHook: { async afterPostEdited() {} },
    });

    const result = await service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: null });

    assert.equal(result.content, 'updated');
    assert.equal(updated, true);
  });

  // From edit-post-review-statuses.test.js
  test('edit is blocked for review statuses with a clear message', async () => {
    const blockedStatuses = ['pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final'];

    for (const image_moderation_status of blockedStatuses) {
      let updated = false;
      const service = createPostService({
        postRepository: {
          async findByIdForOwnerAction() {
            return { id: '1', author_id: 'u1', image_moderation_status, ai_status: 'approved' };
          },
          async updatePost() {
            updated = true;
          },
        },
        moderationHook: {},
      });

      await assert.rejects(
        () => service.editPost({ user: { id: 'u1' }, postId: '1', content: 'updated', imageUrl: null }),
        (error) => {
          assert.equal(error.statusCode, 409);
          assert.equal(error.message, 'Không thể chỉnh sửa nội dung đang trong quy trình duyệt');
          return true;
        },
        image_moderation_status
      );
      assert.equal(updated, false, image_moderation_status);
    }
  });

  // From edit-post-reviewed-image-return.test.js
  test('edited image held for review is returned to its author', async () => {
    const post = { id: 1, author_id: 'u1', content: 'updated', image_url: 'image.jpg', image_moderation_status: 'rejected_hold' };
    const queries = [];
    const repository = createPostRepository({
      pool: {
        async query(sql, values) {
          queries.push({ sql, values });
          if (sql.startsWith('UPDATE posts')) return { rows: [{ id: 1 }] };
          if (sql.includes('FROM posts p')) return { rows: values?.[1] === 'u1' ? [post] : [] };
          return { rows: [] };
        },
      },
    });

    const result = await repository.updatePost({
      postId: '1',
      authorId: 'u1',
      content: 'updated',
      imageUrl: 'image.jpg',
      imageModeration: {
        decision: 'rejected_hold',
        images: [{ scores: { safe: 0.1, nsfw: 0, violence: 0.9 } }],
      },
    });

    assert.equal(result.image_moderation_status, 'rejected_hold');
    const postRead = queries.find(({ sql }) => sql.includes('FROM posts p'));
    assert.equal(postRead.values[1], 'u1');
  });

  // From edit-post-response-image.test.js
  test('edit response contains the new image', () => {
    const response = mapPostToResponse({
      id: 12,
      author_id: 'author-1',
      content: 'updated post',
      image_url: 'https://res.cloudinary.com/test/new.png',
      image_moderation_status: 'sensitive',
      image_moderation_label: 'NSFW',
      ai_status: 'approved',
      created_at: new Date('2026-10-20T12:00:00.000Z'),
      full_name: 'Author',
    }, 'author-1');

    assert.equal(response.image, 'https://res.cloudinary.com/test/new.png');
    assert.equal(response.imageModeration.status, 'sensitive');
  });

  // From edit-post-sql-columns-parameters.test.js
  test('edit sql uses valid columns and parameters', async () => {
    const queries = [];
    const repository = createPostRepository({ pool: { async query(sql, values) {
      queries.push({ sql, values });
      if (sql.startsWith('UPDATE posts')) return { rows: [{ id: 7 }] };
      if (sql.includes('FROM posts p')) return { rows: [{ id: 7, author_id: 'u1', content: 'edited', image_url: 'new.png', image_moderation_status: 'safe', image_moderation_label: 'Safe' }] };
      return { rows: [] };
    } } });

    await repository.updatePost({
      postId: 7, authorId: 'u1', content: 'edited', imageUrl: 'new.png',
      imageModeration: { decision: 'safe', label: 'Safe', images: [{ scores: { safe: 0.99, nsfw: 0, violence: 0 } }], thresholds: { safe: 0.8 } },
    });

    const update = queries.find(({ sql }) => sql.startsWith('UPDATE posts'));
    assert.match(update.sql, /image_moderation_label = \$6/);
    assert.match(update.sql, /image_moderation_thresholds = \$10/);
    assert.equal(update.values.length, 10);
    assert.deepEqual(update.values.slice(0, 6), [7, 'u1', 'edited', 'new.png', 'safe', 'Safe']);
    assert.deepEqual(update.values.slice(6), [0.99, 0, 0, { safe: 0.8 }]);
  });

  // From edit-post-system-error.test.js
  test('keep old content and return failure message on system error', async () => {
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1', ai_status: 'approved', content: 'old' };
        },
        async updatePost() {
          throw new Error('db down');
        },
      },
      moderationHook: { async afterPostEdited() {} },
    });

    await assert.rejects(
      () => service.editPost({ user: { id: 'u1' }, postId: '1', content: 'new' }),
      /db down/
    );
  });
});
