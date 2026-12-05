import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPostService } from '../src/services/postService.js';
import { createPostRepository } from '../src/repositories/postRepository.js';
import { mapPostToResponse } from '../src/controllers/postsController.js';

describe('Post Creation Service & Repository', () => {
  // From create-post-auth.test.js
  test('reject create post when user is not authenticated', async () => {
    const service = createPostService({
      postRepository: {
        async createPost() {
          throw new Error('should not save');
        },
      },
      moderationHook: {
        async afterPostCreated() {
          throw new Error('should not moderate');
        },
      },
    });

    await assert.rejects(
      () => service.createPost({ user: null, content: 'Content' }),
      (error) => {
        assert.equal(error.statusCode, 401);
        assert.equal(error.message, 'Bạn cần đăng nhập để đăng bài');
        return true;
      }
    );
  });

  // From create-post-validation.test.js
  test('reject create post when content is empty', async () => {
    const service = createPostService({
      postRepository: {
        async createPost() {
          throw new Error('should not save');
        },
      },
      moderationHook: {
        async afterPostCreated() {
          throw new Error('should not moderate');
        },
      },
    });

    await assert.rejects(
      () => service.createPost({ user: { id: 'user-1' }, content: '' }),
      (error) => {
        assert.equal(error.statusCode, 400);
        assert.equal(error.message, 'Nội dung là bắt buộc');
        return true;
      }
    );

    await assert.rejects(
      () => service.createPost({ user: { id: 'user-1' }, content: '   ' }),
      (error) => {
        assert.equal(error.statusCode, 400);
        assert.equal(error.message, 'Nội dung là bắt buộc');
        return true;
      }
    );
  });

  // From create-post-save.test.js
  test('create post saves content author and time', async () => {
    const createdAt = new Date('2026-10-11T08:00:00.000Z');
    let savedInput;

    const service = createPostService({
      clock: () => createdAt,
      postRepository: {
        async createPost(input) {
          savedInput = input;
          return {
            id: 1,
            content: input.content,
            author_id: input.authorId,
            created_at: input.createdAt,
          };
        },
      },
      moderationHook: {
        async afterPostCreated() {},
      },
    });

    const post = await service.createPost({
      user: { id: 'user-1' },
      content: '  Nội dung mới  ',
    });

    assert.deepEqual(savedInput, {
      authorId: 'user-1',
      content: 'Nội dung mới',
      imageUrl: null,
      createdAt,
    });
    assert.equal(post.content, 'Nội dung mới');
    assert.equal(post.author_id, 'user-1');
    assert.equal(post.created_at, createdAt);
  });

  // From create-post-image.test.js
  test('allow create post with and without image', async () => {
    const savedInputs = [];
    const service = createPostService({
      postRepository: {
        async createPost(input) {
          savedInputs.push(input);
          return { id: savedInputs.length, ...input };
        },
      },
      moderationHook: {
        async afterPostCreated() {},
      },
    });

    await service.createPost({
      user: { id: 'user-1' },
      content: 'Nội dung',
    });
    await service.createPost({
      user: { id: 'user-1' },
      content: 'Nội dung',
      imageUrl: 'https://cdn.example.com/post.png',
    });

    assert.equal(savedInputs[0].imageUrl, null);
    assert.equal(savedInputs[1].imageUrl, 'https://cdn.example.com/post.png');
  });

  // From create-post-moderation-hook.test.js
  test('call moderation hook after post creation', async () => {
    const savedPost = {
      id: 10,
      author_id: 'user-1',
      content: 'Nội dung',
    };
    let hookPost;

    const service = createPostService({
      postRepository: {
        async createPost() {
          return savedPost;
        },
      },
      moderationHook: {
        async afterPostCreated(post) {
          hookPost = post;
        },
      },
    });

    const post = await service.createPost({
      user: { id: 'user-1' },
      content: 'Nội dung',
    });

    assert.equal(post, savedPost);
    assert.equal(hookPost, savedPost);
  });

  // From create-post-held-response.test.js
  test('returns the inserted post when the author re-read is hidden', async () => {
    const queries = [];
    const repository = createPostRepository({
      pool: {
        async query(sql, params) {
          queries.push({ sql, params });
          if (queries.length === 1) return { rows: [{ id: 42 }] };
          return { rows: [] };
        },
      },
    });

    const post = await repository.createPost({
      authorId: 'author-1',
      content: 'Violent image post',
      imageUrl: 'https://res.cloudinary.com/demo/image.jpg',
      imageModeration: {
        decision: 'rejected_hold',
        images: [{ scores: { safe: 0.01, nsfw: 0.04, violence: 0.95 } }],
        thresholds: { violence_reject: 0.8 },
      },
    });

    assert.equal(queries[1].params[0], 42);
    assert.equal(queries[1].params[1], 'author-1');
    assert.equal(post.id, '42');
    assert.equal(post.author_id, 'author-1');
    assert.equal(post.image_moderation_status, 'rejected_hold');
    assert.equal(post.image_moderation_violence, 0.95);
  });

  // From create-post-outcome-shape.test.js
  test('every moderation outcome returns the same success shape', async () => {
    const outcomes = [null, 'safe', 'sensitive', 'pending_review', 'rejected_hold'];
    const expectedKeys = [
      'id', 'content', 'image', 'imageModeration', 'createdAt', 'createdAtIso',
      'editedAt', 'isEdited', 'author', 'tags', 'likesCount', 'reactionCounts',
      'totalReactions', 'myReaction', 'sharesCount', 'isSaved', 'comments', 'aiStatus',
      'moderationStatus', 'originalPost',
    ].sort();

    for (const decision of outcomes) {
      const repository = createPostRepository({
        pool: {
          async query(sql) {
            if (sql.includes('INSERT INTO posts')) return { rows: [{ id: 100 }] };
            return { rows: [] };
          },
        },
      });
      const post = await repository.createPost({
        authorId: 'author-1',
        content: 'post',
        imageUrl: decision ? 'https://res.cloudinary.com/demo/image.jpg' : null,
        imageModeration: decision ? {
          decision,
          images: [{ scores: { safe: 0.8, nsfw: 0.1, violence: 0.1 } }],
          thresholds: {},
        } : null,
      });

      assert.deepEqual(Object.keys(mapPostToResponse(post)).sort(), expectedKeys, decision || 'no image');
      assert.equal(mapPostToResponse(post).id, '100');
    }
  });
});
