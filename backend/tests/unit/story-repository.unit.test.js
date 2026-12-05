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

describe('StoryRepository unit tests', () => {
  test('storyRepository covers create, getStoryById (privacy/expired/moderation), feed, user stories, archive, views, viewers, reactions, delete, archiveExpired & interactWidget', async () => {
    let storyOverride = {};
    let friendshipFound = true;
    const baseStory = () => ({
      id: 7, author_id: U1, story_type: 'text', media_url: null, text_content: 'Hello',
      background_style: JSON.stringify({ stickers: [{ id: 'p1', type: 'widget', widgetType: 'poll' }, { id: 's1', type: 'widget', widgetType: 'slider' }, { id: 'q1', type: 'widget', widgetType: 'question' }] }),
      privacy: 'public', expires_at: new Date(Date.now() + 3600000).toISOString(),
      is_archived: false, is_deleted: false, ai_status: 'approved', ai_label: 'Normal', ai_confidence: 0.99,
      media_moderation_status: 'safe', media_moderation_label: 'safe', media_moderation_nsfw: 0.01,
      views_count: 1, reactions_count: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      username: 'alice', full_name: 'Alice', avatar_url: null, is_verified: false, is_viewed: false, my_reaction: 'like',
      ...storyOverride,
    });

    const pool = makeMockPool((sql) => {
      if (sql.includes('INSERT INTO stories')) return { rows: [{ id: 7 }] };
      if (sql.includes('SELECT COUNT(*)::INT AS total')) return { rows: [{ total: 2 }] };
      if (sql.includes('FROM friendships')) return { rows: friendshipFound ? [{ '?column?': 1 }] : [] };
      if (sql.includes('FROM story_views WHERE story_id')) return { rows: [{ '?column?': 1 }] };
      if (sql.includes('FROM story_reactions WHERE story_id')) return { rows: [{ reaction_type: 'love' }] };
      if (sql.includes('INSERT INTO story_views')) return { rows: [{ id: 1 }] };
      if (sql.includes('SELECT author_id FROM stories')) return { rows: [{ author_id: U1 }] };
      if (sql.includes('SELECT id, background_style FROM stories')) return { rows: [baseStory()] };
      if (sql.includes('FULL OUTER JOIN')) return { rows: [{ viewer_id: U2, username: 'bob', full_name: 'Bob', reaction_type: 'love', reactions: [] }] };
      if (sql.includes('INSERT INTO story_reactions')) return { rows: [{ id: 1, reaction_type: 'love' }] };
      if (sql.includes('SET is_archived = TRUE')) return { rows: [{ id: 7 }], rowCount: 1 };
      if (sql.includes('FROM stories s')) return { rows: [baseStory()] };
      return { rows: [] };
    });

    const repo = createStoryRepository({ pool });
    assert.equal((await repo.createStory({ authorId: U1, storyType: 'text', textContent: 'Hi' })).id, '7');

    // Privacy & expired checks in getStoryById
    storyOverride = { ai_status: 'hidden' };
    assert.equal(await repo.getStoryById(7, U2), null);
    storyOverride = { ai_status: 'approved', media_moderation_status: 'pending_review' };
    assert.equal(await repo.getStoryById(7, U2), null);
    storyOverride = { media_moderation_status: 'safe', privacy: 'private' };
    assert.equal(await repo.getStoryById(7, U2), null);
    storyOverride = { privacy: 'friends' };
    friendshipFound = false;
    assert.equal(await repo.getStoryById(7, null), null);
    assert.equal(await repo.getStoryById(7, U2), null);
    friendshipFound = true;
    storyOverride = { privacy: 'public', expires_at: new Date(Date.now() - 10000).toISOString() };
    assert.equal((await repo.getStoryById(7, U2)).isExpired, true);
    storyOverride = {};

    assert.equal((await repo.listFeedStories({ viewerId: U1 })).length, 1);
    assert.ok(await repo.listUserStories({ targetUserId: U1, viewerId: U2 }));
    assert.equal((await repo.listUserArchiveStories({ authorId: U1 })).length, 1);
    assert.equal(await repo.markStoryAsViewed({ storyId: 7, viewerId: U2 }), true);
    assert.equal((await repo.getStoryViewers({ storyId: 7, authorId: U1 })).length, 1);
    await assert.rejects(() => repo.getStoryViewers({ storyId: 7, authorId: U2 }), { statusCode: 403 });

    await assert.rejects(() => repo.reactToStory({ storyId: 7, userId: U2, reactionType: 'invalid' }));
    assert.equal((await repo.reactToStory({ storyId: 7, userId: U2, reactionType: 'love' })).reactionsCount, 2);
    await assert.rejects(() => repo.deleteStory({ storyId: 7, userId: U2, isAdmin: false }), { statusCode: 403 });
    assert.equal(await repo.deleteStory({ storyId: 7, userId: U1 }), true);
    assert.equal(await repo.archiveExpiredStories(), 1);

    assert.ok((await repo.interactWidget({ storyId: 7, userId: U2, widgetType: 'poll', stickerId: 'p1', option: 'A' })).pollData);
    assert.ok((await repo.interactWidget({ storyId: 7, userId: U2, widgetType: 'slider', stickerId: 's1', value: 75 })).sliderData);
    assert.ok((await repo.interactWidget({ storyId: 7, userId: U2, widgetType: 'question', stickerId: 'q1', text: 'Answer' })).questionData);
  });

});
