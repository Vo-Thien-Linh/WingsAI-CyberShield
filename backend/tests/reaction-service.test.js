import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createReactionService } from '../src/services/reactionService.js';
import { createReactionRepository } from '../src/repositories/reactionRepository.js';

describe('Post Reactions Service & Repository Rules', () => {
  // From reaction-auth.test.js
  test('require login when unauthenticated user reacts to post', async () => {
    const service = createReactionService({
      reactionRepository: {
        async setReaction() {
          throw new Error('should not save');
        },
      },
    });

    await assert.rejects(
      () => service.reactToPost({ user: null, postId: '1', type: 'like' }),
      (error) => {
        assert.equal(error.statusCode, 401);
        assert.equal(error.message, 'Bạn cần đăng nhập để thả icon');
        return true;
      }
    );
  });

  // From reaction-default-like.test.js
  test('default to like when reaction type is not chosen', async () => {
    let savedInput;
    const service = createReactionService({
      reactionRepository: {
        async setReaction(input) {
          savedInput = input;
          return { action: 'created', myReaction: input.reactionType, totalCount: 1, counts: {} };
        },
      },
    });

    const result = await service.reactToPost({
      user: { id: 'user-1' },
      postId: '10',
    });

    assert.equal(savedInput.reactionType, 'like');
    assert.equal(result.myReaction, 'like');
  });

  // From reaction-invalid-type.test.js
  test('reject reaction type outside the six allowed types', async () => {
    const service = createReactionService({
      reactionRepository: {
        async setReaction() {
          throw new Error('should not save');
        },
      },
    });

    await assert.rejects(
      () => service.reactToPost({ user: { id: 'user-1' }, postId: '1', type: 'clap' }),
      (error) => {
        assert.equal(error.statusCode, 400);
        assert.equal(error.message, 'Loại cảm xúc không hợp lệ');
        return true;
      }
    );
  });

  // From reaction-missing-post.test.js
  test('reject reaction on missing or deleted post with not found message', async () => {
    const queries = [];
    const client = {
      async query(sql, params) {
        queries.push({ sql, params });
        if (sql.includes('SELECT id, author_id, likes_count')) {
          return { rows: [] };
        }
        return { rows: [] };
      },
      release() {},
    };
    const repository = createReactionRepository({
      pool: {
        async connect() {
          return client;
        },
      },
    });

    await assert.rejects(
      () => repository.setReaction({ userId: 'user-1', postId: '404', reactionType: 'like' }),
      (error) => {
        assert.equal(error.statusCode, 404);
        assert.equal(error.message, 'Bài viết không tồn tại');
        return true;
      }
    );

    assert.equal(queries.at(-1).sql, 'ROLLBACK');
  });

  // From reaction-notification.test.js
  {
    async function reactWithAuthor({ actorId, authorId }) {
      const queries = [];
      const client = {
        async query(sql, params) {
          queries.push({ sql, params });
          if (sql.includes('SELECT id, author_id, likes_count')) {
            return { rows: [{ id: '10', author_id: authorId, likes_count: 0 }] };
          }
          if (sql.includes('SELECT reaction_type')) {
            return { rows: [] };
          }
          if (sql.includes('SELECT reaction_type, COUNT')) {
            return { rows: [{ reaction_type: 'like', count: 1 }] };
          }
          if (sql.includes('SELECT likes_count')) {
            return { rows: [{ likes_count: 1 }] };
          }
          return { rows: [] };
        },
        release() {},
      };
      const repository = createReactionRepository({
        pool: {
          async connect() {
            return client;
          },
        },
      });

      await repository.setReaction({ userId: actorId, postId: '10', reactionType: 'like' });
      return queries;
    }

    test('notify post author on new reaction but not on self reaction', async () => {
      const otherReactionQueries = await reactWithAuthor({ actorId: 'user-2', authorId: 'user-1' });
      const selfReactionQueries = await reactWithAuthor({ actorId: 'user-1', authorId: 'user-1' });

      assert.ok(otherReactionQueries.some((query) => query.sql.includes('INSERT INTO notifications')));
      assert.equal(selfReactionQueries.some((query) => query.sql.includes('INSERT INTO notifications')), false);
    });
  }
});
