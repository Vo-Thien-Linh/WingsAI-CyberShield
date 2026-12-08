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

describe('StoryService and StoryModerationService unit tests', () => {
  test('StoryService & StoryModerationService cover all lifecycle, moderation, video frames, reactions & widget branches', async () => {
    let existingNotifs = [];
    const pool = makeMockPool(async (sql) => {
      if (sql.includes('UPDATE users') && sql.includes('trust_score')) return { rows: [{ id: U1, trust_score: 90, status: 'active' }] };
      if (sql.includes('SELECT id FROM notifications')) return { rows: existingNotifs };
      return { rows: [] };
    });

    const storyRepo = {
      pool,
      createStory: async (input) => ({ id: 42, ai_status: input.aiStatus || 'approved', ...input }),
      listFeedStories: async () => [],
      listUserStories: async () => [],
      listUserArchiveStories: async () => [],
      getStoryById: async (id) => (id === 999 ? null : { id, author_id: U1, ai_status: id === 88 ? 'hidden' : 'approved' }),
      markStoryAsViewed: async () => true,
      getStoryViewers: async () => [],
      reactToStory: async () => ({ reactions: ['like', 'love'] }),
      deleteStory: async ({ storyId }) => storyId !== 999,
      interactWidget: async (input) => ({ ok: true, ...input }),
    };

    const svc = createStoryService({
      storyRepository: storyRepo,
      imageModerationClient: async (url) => {
        if (url.includes('fail')) throw new Error('frame err');
        if (url.includes('viol')) return { decision: 'rejected', label: 'violence', scores: { safe: 0.05, nsfw: 0.05, violence: 0.9 } };
        if (url.includes('nsfw')) return { decision: 'sensitive', label: 'nsfw', scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 } };
        return { decision: 'safe', label: 'safe', scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 } };
      },
    });

    // Guards & validation
    await assert.rejects(() => svc.createStory({ user: null, storyType: 'text', textContent: 'hi' }), { statusCode: 401 });
    await assert.rejects(() => svc.createStory({ user: { id: U1, status: 'cooldown' }, storyType: 'text', textContent: 'hi' }), { statusCode: 403 });
    await assert.rejects(() => svc.createStory({ user: user1, storyType: 'audio', textContent: 'hi' }), { statusCode: 400 });
    await assert.rejects(() => svc.createStory({ user: user1, storyType: 'text', textContent: '  ' }), { statusCode: 400 });
    await assert.rejects(() => svc.createStory({ user: user1, storyType: 'image', mediaUrl: '' }), { statusCode: 400 });

    // Nudges (toxic, hate_speech, violence) + forcePost (violence 403, hate hidden, toxic soft_hidden, mention stickers)
    assert.equal((await svc.createStory({ user: user1, storyType: 'text', textContent: 'Đồ ngu ngốc' })).warningType, 'toxic');
    assert.equal((await svc.createStory({ user: user1, storyType: 'text', textContent: 'Đồ súc vật phản động' })).warningType, 'hate_speech');
    assert.equal((await svc.createStory({ user: user1, storyType: 'text', textContent: 'Tao sẽ giết mày' })).warningType, 'violence');
    await assert.rejects(() => svc.createStory({ user: user1, storyType: 'text', textContent: 'Tao sẽ giết mày', forcePost: true }), { statusCode: 403 });

    const hateStory = await svc.createStory({ user: user1, storyType: 'text', textContent: 'Đồ súc vật phản động', forcePost: true });
    assert.equal(hateStory.ai_status, 'hidden');

    const toxicStory = await svc.createStory({
      user: user1,
      storyType: 'text',
      textContent: 'Đồ ngu ngốc',
      forcePost: true,
      backgroundStyle: { stickers: [{ type: 'widget', widgetType: 'mention', userId: U2 }] },
    });
    assert.equal(toxicStory.id, 42);

    // Video moderation branches
    assert.deepEqual(extractVideoFrames(null), []);
    assert.equal(extractVideoFrames('https://res.cloudinary.com/demo/video/upload/v1/a.mp4').length, 3);
    assert.deepEqual(extractVideoFrames('https://cdn.test/v.mp4'), ['https://cdn.test/v.mp4']);
    assert.equal(await moderateStoryMedia({ mediaUrl: null, storyType: 'text' }), null);
    assert.equal(await moderateStoryMedia({ mediaUrl: 'https://cdn.test/a.jpg', storyType: 'image', imageModerationClient: null }), null);
    assert.equal((await moderateStoryMedia({ mediaUrl: 'https://cdn.test/a.mp4', storyType: 'video', imageModerationClient: null })).decision, 'pending_review');
    assert.equal(await moderateStoryMedia({ mediaUrl: 'https://cdn.test/a.bin', storyType: 'other' }), null);

    assert.equal((await svc.createStory({ user: user1, storyType: 'video', mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/nsfw.mp4', videoDurationSeconds: 1 })).mediaModeration.decision, 'hidden');
    assert.equal((await svc.createStory({ user: user1, storyType: 'video', mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/fail.mp4', videoDurationSeconds: 1 })).mediaModeration.decision, 'pending_review');
    await assert.rejects(
      () => svc.createStory({ user: user1, storyType: 'video', mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/viol.mp4', videoDurationSeconds: 1 }),
      { statusCode: 422, code: 'CONTENT_VIOLATION' },
    );

    // Feed, archive, detail, views, viewers, reactions (new + update existing), delete, widget
    assert.deepEqual(await svc.listFeedStories({ user: user1 }), []);
    assert.deepEqual(await svc.getUserStories({ user: user1, targetUserId: U1 }), []);
    await assert.rejects(() => svc.listMyArchive({ user: null }), { statusCode: 401 });
    assert.deepEqual(await svc.listMyArchive({ user: user1 }), []);
    await assert.rejects(() => svc.getStoryById({ user: user1, storyId: 999 }), { statusCode: 404 });
    await assert.rejects(() => svc.getStoryById({ user: { id: U2, role: 'user' }, storyId: 88 }), { statusCode: 403 });
    assert.equal((await svc.getStoryById({ user: adminUser, storyId: 88 })).id, 88);

    assert.equal((await svc.viewStory({ user: null, storyId: 42 })).success, false);
    assert.equal((await svc.viewStory({ user: user1, storyId: 42 })).success, true);
    await assert.rejects(() => svc.getStoryViewers({ user: null, storyId: 42 }), { statusCode: 401 });
    assert.deepEqual(await svc.getStoryViewers({ user: user1, storyId: 42 }), []);

    await assert.rejects(() => svc.reactToStory({ user: null, storyId: 42 }), { statusCode: 401 });
    await assert.rejects(() => svc.reactToStory({ user: user1, storyId: 999 }), { statusCode: 404 });
    await svc.reactToStory({ user: adminUser, storyId: 42, reactionType: 'like' });
    existingNotifs = [{ id: 1 }];
    await svc.reactToStory({ user: adminUser, storyId: 42, reactionType: 'love' });

    await assert.rejects(() => svc.deleteStory({ user: null, storyId: 42 }), { statusCode: 401 });
    await assert.rejects(() => svc.deleteStory({ user: user1, storyId: 999 }), { statusCode: 404 });
    assert.equal(await svc.deleteStory({ user: adminUser, storyId: 42 }), true);

    await assert.rejects(() => svc.interactWidget({ user: null, storyId: 42 }), { statusCode: 401 });
    assert.equal((await svc.interactWidget({ user: user1, storyId: 42, widgetType: 'poll', option: 0 })).ok, true);

    // ReactionService getPostReactions fallback
    const reactionSvcNoGetter = createReactionService({
      reactionRepository: {
        setReaction: async () => ({ myReaction: 'like' }),
        setCommentReaction: async () => ({ myReaction: 'love' }),
      },
    });
    assert.deepEqual(await reactionSvcNoGetter.getPostReactions({ user: user1, postId: null }), []);
    assert.deepEqual(await reactionSvcNoGetter.getPostReactions({ user: user1, postId: 1 }), []);
    const reactionSvcWithGetter = createReactionService({
      reactionRepository: { getPostReactions: async () => [{ id: U1 }] },
    });
    assert.equal((await reactionSvcWithGetter.getPostReactions({ user: user1, postId: 1 })).length, 1);
  });
});
