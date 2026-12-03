import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPostService } from '../../src/services/postService.js';
import { createStoryService } from '../../src/services/storyService.js';
import { createReactionService } from '../../src/services/reactionService.js';
import { extractVideoFrames, moderateStoryMedia } from '../../src/services/storyModerationService.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const user1 = { id: U1, full_name: 'User One', role: 'user', status: 'active' };
const adminUser = { id: U2, full_name: 'Admin', role: 'admin', status: 'active' };

function makeMockPool(queryImpl) {
  return {
    query: queryImpl || (async (sql) => {
      if (sql.includes('UPDATE users') && sql.includes('trust_score')) return { rows: [{ id: U1, trust_score: 90, status: 'active' }] };
      if (sql.includes('SELECT post_default_privacy')) return { rows: [{ post_default_privacy: 'friends' }] };
      if (sql.includes('SELECT id FROM notifications')) return { rows: [] };
      return { rows: [] };
    }),
  };
}

describe('PostService and ReactionService unit tests', () => {
  test('PostService covers nudges, violence cooldown, hidden post placeholder, edit moderation/privacy, share & pin rules', async () => {
    const pool = makeMockPool();
    let storedPost = {
      id: '10',
      author_id: U1,
      content: 'Original content',
      image_url: 'https://cdn.test/a.jpg',
      image_moderation_status: 'safe',
      image_moderation_label: 'Safe',
      image_moderation_safe: 0.98,
      image_moderation_nsfw: 0.01,
      image_moderation_violence: 0.01,
      privacy: 'public',
      ai_status: 'approved',
      ai_label: 'Normal',
      is_pinned: false,
    };

    const postRepo = {
      pool,
      createPost: async (input) => ({ id: '11', ...input }),
      findVisiblePosts: async () => [storedPost],
      findById: async (id) => (id === 'missing' ? null : storedPost),
      findByIdForOwnerAction: async (id) => (id === 'missing' ? null : storedPost),
      updatePostPrivacy: async ({ privacy }) => ({ ...storedPost, privacy }),
      updatePost: async (input) => ({ ...storedPost, ...input }),
      deletePost: async () => true,
      sharePost: async (input) => ({ id: '99', ...input }),
      setPostPinned: async ({ isPinned }) => ({ ...storedPost, is_pinned: isPinned }),
    };

    const svc = createPostService({
      postRepository: postRepo,
      moderationHook: { afterPostCreated: async () => {}, afterPostEdited: async () => {} },
      imageModerationClient: async (url) => {
        if (url.includes('nsfw')) return { decision: 'sensitive', scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 } };
        if (url.includes('viol')) return { decision: 'rejected', scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 } };
        return { decision: 'safe', scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 } };
      },
    });

    // Auth / restricted / empty / privacy errors
    await assert.rejects(() => svc.createPost({ user: null, content: 'hi' }), { statusCode: 401 });
    await assert.rejects(() => svc.createPost({ user: { id: U1, status: 'banned' }, content: 'hi' }), { statusCode: 403 });
    await assert.rejects(() => svc.createPost({ user: { id: U1, status: 'cooldown' }, content: 'hi' }), { statusCode: 403 });
    await assert.rejects(() => svc.createPost({ user: user1, content: '   ' }), { statusCode: 400 });
    await assert.rejects(() => svc.createPost({ user: user1, content: 'ok', privacy: 'weird' }), { statusCode: 400 });

    // Default privacy lookup + Toxic/Hate/Violence nudge + Hate forcePost + Violence cooldown 403 + NSFW image
    const defPost = await svc.createPost({ user: user1, content: 'Normal post' });
    assert.equal(defPost.privacy, 'friends');

    assert.equal((await svc.createPost({ user: user1, content: 'Đồ ngu ngốc', forcePost: false })).warningType, 'toxic');
    assert.equal((await svc.createPost({ user: user1, content: 'Đồ súc vật phản động', forcePost: false })).warningType, 'hate_speech');
    assert.equal((await svc.createPost({ user: user1, content: 'Tao sẽ giết chết mày', forcePost: false })).warningType, 'violence');

    const hateForced = await svc.createPost({ user: user1, content: 'Đồ súc vật phản động', forcePost: true });
    assert.equal(hateForced.aiStatus, 'hidden');

    const nsfwPost = await svc.createPost({ user: user1, content: 'Ảnh nhạy cảm', imageUrl: 'https://cdn.test/nsfw.jpg' });
    assert.equal(nsfwPost.imageModeration.decision, 'sensitive');

    await assert.rejects(
      () => svc.createPost({ user: user1, content: 'Tao sẽ giết chết mày', imageUrl: 'https://cdn.test/viol.jpg', forcePost: true }),
      { statusCode: 403 }
    );

    // listVisiblePosts & getVisiblePost (missing 404, hidden placeholder for non-author, full for author)
    assert.equal((await svc.listVisiblePosts({ user: user1 })).length, 1);
    await assert.rejects(() => svc.getVisiblePost({ user: user1, postId: 'missing' }), { statusCode: 404 });
    storedPost = { ...storedPost, ai_status: 'hidden', ai_label: 'Hate Speech' };
    const masked = await svc.getVisiblePost({ user: { id: U2, role: 'user' }, postId: '10' });
    assert.equal(masked.isHardHidden, true);
    assert.equal((await svc.getVisiblePost({ user: user1, postId: '10' })).id, '10');
    storedPost = { ...storedPost, ai_status: 'approved', ai_label: 'Normal' };

    // editPost: privacy-only, unchanged image, nudge (toxic/hate/violence), force violence 403, force toxic, remove image
    await assert.rejects(() => svc.editPost({ user: null, postId: '10', content: 'x' }), { statusCode: 401 });
    await assert.rejects(() => svc.editPost({ user: user1, postId: 'missing', content: 'x' }), { statusCode: 404 });
    await assert.rejects(() => svc.editPost({ user: adminUser, postId: '10', content: 'x' }), { statusCode: 403 });
    await assert.rejects(() => svc.editPost({ user: { id: U1, status: 'cooldown' }, postId: '10', content: 'x' }), { statusCode: 403 });
    await assert.rejects(() => svc.editPost({ user: user1, postId: '10', content: 'x', privacy: 'bad' }), { statusCode: 400 });
    await assert.rejects(() => svc.editPost({ user: user1, postId: '10', content: '  ' }), { statusCode: 400 });

    const privOnly = await svc.editPost({ user: user1, postId: '10', content: 'Original content', imageUrl: 'https://cdn.test/a.jpg', privacy: 'friends' });
    assert.equal(privOnly.privacy, 'friends');

    assert.equal((await svc.editPost({ user: user1, postId: '10', content: 'Đồ ngu ngốc', imageUrl: 'https://cdn.test/a.jpg', forcePost: false })).warningType, 'toxic');
    assert.equal((await svc.editPost({ user: user1, postId: '10', content: 'Đồ phản động súc vật', imageUrl: null, forcePost: false })).warningType, 'hate_speech');
    assert.equal((await svc.editPost({ user: user1, postId: '10', content: 'Tao sẽ giết mày', imageUrl: null, forcePost: false })).warningType, 'violence');
    await assert.rejects(() => svc.editPost({ user: user1, postId: '10', content: 'Tao sẽ giết mày', imageUrl: null, forcePost: true }), { statusCode: 403 });

    const editToxic = await svc.editPost({ user: user1, postId: '10', content: 'Đồ điên khùng', imageUrl: null, forcePost: true });
    assert.equal(editToxic.aiLabel, 'Toxic');

    // deletePost, sharePost, togglePinPost
    await assert.rejects(() => svc.deletePost({ user: null, postId: '10' }), { statusCode: 401 });
    await assert.rejects(() => svc.deletePost({ user: user1, postId: 'missing' }), { statusCode: 404 });
    await assert.rejects(() => svc.deletePost({ user: adminUser, postId: '10' }), { statusCode: 403 });
    assert.equal((await svc.deletePost({ user: user1, postId: '10' })).id, '10');

    await assert.rejects(() => svc.sharePost({ user: null, originalPostId: '10' }), { statusCode: 401 });
    await assert.rejects(() => svc.sharePost({ user: { id: U1, status: 'cooldown' }, originalPostId: '10' }), { statusCode: 403 });
    await assert.rejects(() => svc.sharePost({ user: user1, originalPostId: 'missing' }), { statusCode: 404 });
    assert.equal((await svc.sharePost({ user: user1, originalPostId: '10', content: 'Share' })).id, '99');

    await assert.rejects(() => svc.togglePinPost({ user: null, postId: '10' }), { statusCode: 401 });
    await assert.rejects(() => svc.togglePinPost({ user: user1, postId: 'missing' }), { statusCode: 404 });
    await assert.rejects(() => svc.togglePinPost({ user: adminUser, postId: '10' }), { statusCode: 403 });
    assert.equal((await svc.togglePinPost({ user: user1, postId: '10', isPinned: true })).is_pinned, true);
  });

});
