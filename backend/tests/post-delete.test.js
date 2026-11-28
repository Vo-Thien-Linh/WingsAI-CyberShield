import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPostService } from '../src/services/postService.js';
import { createPostRepository } from '../src/repositories/postRepository.js';

describe('Post Deletion Service, Authorization & Cleanup', () => {
  // From delete-post-auth.test.js
  test('reject delete post when user is not authenticated', async () => {
    const service = createPostService({ postRepository: {}, moderationHook: {} });

    await assert.rejects(
      () => service.deletePost({ user: null, postId: '1' }),
      (error) => {
        assert.equal(error.statusCode, 401);
        return true;
      }
    );
  });

  // From delete-post-not-found.test.js
  test('return not found message when deleting or viewing a deleted post', async () => {
    const service = createPostService({
      postRepository: { async findById() { return null; } },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.deletePost({ user: { id: 'u1' }, postId: '404' }),
      (error) => {
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, 'Bài viết không tồn tại');
        return true;
      }
    );
    await assert.rejects(
      () => service.getVisiblePost({ user: { id: 'u1' }, postId: '404' }),
      (error) => {
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, 'Bài viết không tồn tại');
        return true;
      }
    );
  });

  // From delete-post-other-user.test.js
  test('other user cannot delete the post', async () => {
    let deleted = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'owner', image_moderation_status: null };
        },
        async deletePost() {
          deleted = true;
          return { id: '1' };
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.deletePost({ user: { id: 'other' }, postId: '1' }),
      (error) => error.statusCode === 403
    );
    assert.equal(deleted, false);
  });

  // From delete-post-owner.test.js
  test('reject delete post when user is not the post owner and keep post', async () => {
    let deleteCalled = false;
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'owner' };
        },
        async deletePost() {
          deleteCalled = true;
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.deletePost({ user: { id: 'other' }, postId: '1' }),
      (error) => {
        assert.equal(error.statusCode, 403);
        assert.equal(error.message, 'Bạn không có quyền xóa bài viết này');
        return true;
      }
    );
    assert.equal(deleteCalled, false);
  });

  // From delete-post-dependent-data.test.js
  test('delete own post together with its dependent data', async () => {
    let deleted = false;
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1' };
        },
        async deletePost() {
          deleted = true;
        },
      },
      moderationHook: {},
    });

    await service.deletePost({ user: { id: 'u1' }, postId: '1' });

    assert.equal(deleted, true);
  });

  // From delete-post-null-image-status.test.js
  test('delete removes the row for a post with null moderation status', async () => {
    let deleted = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: null };
        },
        async deletePost(args) {
          deleted = args.postId === '1' && args.authorId === 'u1';
          return { id: '1' };
        },
      },
      moderationHook: {},
    });

    const result = await service.deletePost({ user: { id: 'u1' }, postId: '1' });

    assert.equal(result.id, '1');
    assert.equal(deleted, true);
  });

  // From delete-post-sensitive-image-status.test.js
  test('delete of a sensitive post removes it', async () => {
    let deleted = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: 'sensitive' };
        },
        async deletePost() {
          deleted = true;
          return { id: '1' };
        },
      },
      moderationHook: {},
    });

    const result = await service.deletePost({ user: { id: 'u1' }, postId: '1' });

    assert.equal(result.id, '1');
    assert.equal(deleted, true);
  });

  // From delete-post-rejected-admin.test.js
  test('author can delete a rejected admin post', async () => {
    let deleted = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: 'rejected_admin' };
        },
        async deletePost() {
          deleted = true;
          return { id: '1' };
        },
      },
      moderationHook: {},
    });

    const result = await service.deletePost({ user: { id: 'u1' }, postId: '1' });

    assert.equal(result.id, '1');
    assert.equal(deleted, true);
  });

  // From delete-post-rejected-final.test.js
  test('delete of a rejected final post returns not found', async () => {
    let deleted = false;
    const service = createPostService({
      postRepository: {
        async findByIdForOwnerAction() {
          return { id: '1', author_id: 'u1', image_moderation_status: 'rejected_final' };
        },
        async deletePost() {
          deleted = true;
          return { id: '1' };
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.deletePost({ user: { id: 'u1' }, postId: '1' }),
      (error) => error.statusCode === 404
    );
    assert.equal(deleted, false);
  });

  // From delete-post-zero-rows.test.js
  test('delete returns not found when no row was deleted', async () => {
    const statements = [];
    const client = {
      async query(sql) {
        statements.push(sql);
        return { rows: [] };
      },
      release() {},
    };
    const repository = createPostRepository({ pool: { async connect() { return client; } } });

    await assert.rejects(
      () => repository.deletePost({ postId: '1', authorId: 'u1' }),
      (error) => error.statusCode === 404
    );
    assert.equal(statements.some((sql) => sql === 'COMMIT'), false);
    assert.equal(statements.at(-1), 'ROLLBACK');
  });

  // From delete-post-system-error.test.js
  test('keep post and return failure message on system error', async () => {
    const service = createPostService({
      postRepository: {
        async findById() {
          return { id: '1', author_id: 'u1' };
        },
        async deletePost() {
          throw new Error('db down');
        },
      },
      moderationHook: {},
    });

    await assert.rejects(
      () => service.deletePost({ user: { id: 'u1' }, postId: '1' }),
      /db down/
    );
  });
});
