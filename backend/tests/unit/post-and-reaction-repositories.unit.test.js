import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createCommunityGroupsRepository } from '../../../services/post-service/src/repositories/communityGroupsRepository.js';
import { createStoryRepository } from '../../../services/post-service/src/repositories/storyRepository.js';
import { createPostRepository } from '../../../services/post-service/src/repositories/postRepository.js';
import { createReactionRepository } from '../../../services/post-service/src/repositories/reactionRepository.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

function makeMockPool(handler) {
  const query = async (sql, params = []) => handler(String(sql), params);
  return {
    query,
    connect: async () => ({ query, release: () => {} }),
  };
}

describe('PostRepository and ReactionRepository unit tests', () => {
  test('postRepository & reactionRepository cover findVisiblePosts, sharePost, save/saved, pin, comments & reactions', async () => {
    const samplePost = {
      id: 10, author_id: U1, content: 'Post #tag', image_url: null, privacy: 'public',
      ai_status: 'approved', ai_label: 'Normal', ai_confidence: 0.99, likes_count: 1,
      comments_count: 1, shares_count: 0, original_post_id: 9, is_pinned: false,
      created_at: new Date().toISOString(), username: 'alice', full_name: 'Alice', avatar_url: null, is_verified: false,
    };
    const sampleCmt = {
      id: 30, post_id: 10, parent_id: null, author_id: U2, content: 'Cmt', image_url: null,
      is_hidden: false, is_soft_hidden: false, ai_label: 'Normal', ai_status: 'approved',
      created_at: new Date().toISOString(), full_name: 'Bob', username: 'bob', avatar_url: null, is_verified: false,
    };

    let existingReaction = null;
    let savedExists = false;
    const pool = makeMockPool((sql, params) => {
      if (sql.includes('INSERT INTO post_reactions') || sql.includes('UPDATE post_reactions')) {
        existingReaction = params[2] || params[0];
        return { rows: [] };
      }
      if (sql.includes('DELETE FROM post_reactions')) {
        existingReaction = null;
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO comment_reactions') || sql.includes('UPDATE comment_reactions')) {
        existingReaction = params[2] || params[0];
        return { rows: [] };
      }
      if (sql.includes('DELETE FROM comment_reactions')) {
        existingReaction = null;
        return { rows: [] };
      }
      if (sql.includes('SELECT id FROM saved_posts')) return { rows: savedExists ? [{ id: 1 }] : [] };
      if (sql.includes('SELECT post_id FROM saved_posts')) return { rows: [{ post_id: 10 }] };
      if (sql.includes('FROM post_reactions') && sql.includes('GROUP BY')) return { rows: [{ post_id: 10, reaction_type: 'like', count: 1 }] };
      if (sql.includes('FROM post_reactions') && sql.includes('JOIN users')) {
        return { rows: [{ user_id: U2, username: 'bob', full_name: 'Bob', avatar_url: null, is_verified: false, reaction_type: 'like', friendship_status: 'accepted', requester_id: U1, addressee_id: U2 }] };
      }
      if (sql.includes('FROM post_reactions') && sql.includes('WHERE user_id') && !sql.includes('ANY')) return { rows: existingReaction ? [{ reaction_type: existingReaction }] : [] };
      if (sql.includes('FROM post_reactions')) return { rows: [{ post_id: 10, reaction_type: 'like' }] };
      if (sql.includes('FROM comment_reactions') && sql.includes('WHERE user_id') && !sql.includes('ANY')) return { rows: existingReaction ? [{ reaction_type: existingReaction }] : [] };
      if (sql.includes('FROM comment_reactions') && sql.includes('GROUP BY')) return { rows: [{ comment_id: 30, reaction_type: 'love', count: 1 }] };
      if (sql.includes('FROM comment_reactions')) return { rows: [{ comment_id: 30, reaction_type: 'love' }] };
      if (sql.includes('SELECT id, author_id FROM posts')) return { rows: [{ id: 10, author_id: U1 }] };
      if (sql.includes('SELECT id, post_id, author_id FROM comments')) return { rows: [{ id: 30, post_id: 10, author_id: U2 }] };
      if (sql.includes('SELECT author_id FROM posts')) return { rows: [{ author_id: U1 }] };
      if (sql.includes('FROM comments') || sql.includes('INSERT INTO comments') || sql.includes('UPDATE comments')) return { rows: [sampleCmt] };
      if (sql.includes('INSERT INTO posts')) return { rows: [{ id: 10 }] };
      if (sql.includes('DELETE FROM posts') && sql.includes('RETURNING')) return { rows: [{ id: 10 }] };
      if (sql.includes('UPDATE posts') && sql.includes('RETURNING')) return { rows: [{ id: 10, is_pinned: true, pinned_at: new Date().toISOString() }] };
      if (sql.includes('FROM posts p')) return { rows: [samplePost] };
      return { rows: [] };
    });

    const pRepo = createPostRepository({ pool });
    assert.equal((await pRepo.findVisiblePosts({ viewerId: U1 })).length, 1);
    assert.ok(await pRepo.sharePost({ sharerId: U2, originalPostId: 10, content: 'Share' }));
    assert.equal((await pRepo.toggleSavePost({ userId: U1, postId: '10' })).isSaved, true);
    savedExists = true;
    assert.equal((await pRepo.toggleSavePost({ userId: U1, postId: '10' })).isSaved, false);
    assert.equal((await pRepo.getSavedPosts({ userId: U1 })).length, 1);
    assert.deepEqual(await pRepo.getSavedPosts({ userId: null }), []);
    assert.ok(await pRepo.setPostPinned({ postId: '10', authorId: U1, isPinned: true }));
    await assert.rejects(() => pRepo.setPostPinned({ postId: 'bad', authorId: U1, isPinned: true }), { statusCode: 400 });
    assert.ok(await pRepo.createComment({ postId: 10, authorId: U2, content: 'hi' }));
    assert.ok(await pRepo.findByIdForOwnerAction('10'));
    assert.equal(await pRepo.findByIdForOwnerAction('bad'), null);
    assert.ok(await pRepo.findCommentById('30'));
    assert.ok(await pRepo.updateComment({ postId: '10', commentId: '30', authorId: U2, content: 'edited', aiLabel: 'Normal', aiConfidence: 0.99, isHidden: false, isSoftHidden: false, aiStatus: 'approved' }));
    assert.ok(await pRepo.updatePostPrivacy({ postId: '10', authorId: U1, privacy: 'friends' }));
    assert.ok(Array.isArray(await pRepo.findAcceptedFriendIds(U1)));
    assert.ok(await pRepo.createPost({ authorId: U1, content: 'Post #tag1', imageUrl: null, privacy: 'public' }));
    assert.ok(await pRepo.updatePost({ postId: '10', authorId: U1, content: 'Updated #tag2', imageUrl: null, privacy: 'friends' }));
    await pRepo.deletePost({ postId: '10', authorId: U1 });

    const rRepo = createReactionRepository({ pool });
    assert.equal((await rRepo.setReaction({ userId: U2, postId: '10', reactionType: 'like', forceRemove: false })).myReaction, 'like');
    existingReaction = 'like';
    assert.equal((await rRepo.setReaction({ userId: U2, postId: '10', reactionType: 'like', forceRemove: false })).myReaction, null);
    assert.equal((await rRepo.setReaction({ userId: U2, postId: '10', reactionType: 'love', forceRemove: false })).myReaction, 'love');
    assert.equal((await rRepo.setReaction({ userId: U2, postId: '10', reactionType: null, forceRemove: true })).myReaction, null);

    existingReaction = null;
    assert.equal((await rRepo.setCommentReaction({ userId: U1, postId: '10', commentId: '30', reactionType: 'love', forceRemove: false })).myReaction, 'love');
    existingReaction = 'love';
    assert.equal((await rRepo.setCommentReaction({ userId: U1, postId: '10', commentId: '30', reactionType: 'love', forceRemove: false })).myReaction, null);
    assert.equal((await rRepo.setCommentReaction({ userId: U1, postId: '10', commentId: '30', reactionType: 'haha', forceRemove: false })).myReaction, 'haha');
    assert.equal((await rRepo.getPostReactions({ postId: '10', viewerId: U1 })).length, 1);
  });
});
