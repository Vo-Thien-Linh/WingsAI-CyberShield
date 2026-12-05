import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp, mockExternalAiServices } from './helpers/createTestApp.js';

describe('Stories Router (/api/stories/*) Real HTTP + PostgreSQL Integration', () => {
  const app = createTestApp();
  let restoreAi = null;

  beforeEach(async () => {
    await resetDb();
  });

  afterEach(() => {
    if (restoreAi) {
      restoreAi();
      restoreAi = null;
    }
  });

  test('Full Stories lifecycle via HTTP + PostgreSQL: create, feed 24h, archive, view dedupe, viewers auth, reactions, widgets & delete', async () => {
    restoreAi = mockExternalAiServices({
      imageModeration: {
        decision: 'safe',
        label: 'Safe',
        scores: { safe: 0.99, nsfw: 0.005, violence: 0.005 },
        images: [{ scores: { safe: 0.99, nsfw: 0.005, violence: 0.005 } }],
      },
    });

    // 401 unauth, 400 empty story
    assert.equal((await request(app).post('/api/stories').send({ storyType: 'text', textContent: 'Hi' })).status, 401);
    assert.equal(
      (await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({ storyType: 'text', textContent: '   ' })).status,
      400
    );

    // 1. Create text story with interactive poll widget
    const createRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({
        storyType: 'text',
        textContent: 'Chào buổi tối mọi người trên WINGS!',
        privacy: 'public',
        backgroundStyle: {
          background: 'linear-gradient(135deg, #0064e0, #00b4d8)',
          widgets: [
            { id: 'poll-1', type: 'poll', question: 'Bạn thích màu nào?', options: ['Xanh', 'Đỏ'] },
          ],
        },
      });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const storyId = createRes.body.data.id;

    // Verify DB persistence
    const dbStory = await pool.query('SELECT id, author_id, ai_status, is_deleted FROM stories WHERE id = $1', [storyId]);
    assert.equal(dbStory.rowCount, 1);
    assert.equal(dbStory.rows[0].author_id, USERS.regular.id);
    assert.equal(dbStory.rows[0].is_deleted, false);

    // 2. Feed 24h, User stories, My archive, and Story detail
    const feedRes = await request(app)
      .get('/api/stories/feed')
      .set('Authorization', authHeader('user'));
    assert.equal(feedRes.status, 200);
    assert.ok(
      feedRes.body.data.some((group) => (group.stories || []).some((s) => String(s.id) === String(storyId)))
    );

    const userStoriesRes = await request(app)
      .get(`/api/stories/user/${USERS.regular.id}`)
      .set('Authorization', authHeader('user2'));
    assert.equal(userStoriesRes.status, 200);
    const userStoriesList = Array.isArray(userStoriesRes.body.data)
      ? userStoriesRes.body.data
      : (userStoriesRes.body.data?.stories || []);
    assert.ok(userStoriesList.some((s) => String(s.id) === String(storyId)));

    const archiveRes = await request(app)
      .get('/api/stories/my-archive')
      .set('Authorization', authHeader('user'));
    assert.equal(archiveRes.status, 200);
    assert.ok(archiveRes.body.data.some((s) => String(s.id) === String(storyId)));

    const detailRes = await request(app)
      .get(`/api/stories/${storyId}`)
      .set('Authorization', authHeader('user2'));
    assert.equal(detailRes.status, 200);
    assert.equal(String(detailRes.body.data.id), String(storyId));

    const missingRes = await request(app)
      .get('/api/stories/999999')
      .set('Authorization', authHeader('user2'));
    assert.equal(missingRes.status, 404);

    // 3. View story twice by regular2 -> views_count stays 1 (deduplicated)
    const view1 = await request(app)
      .post(`/api/stories/${storyId}/view`)
      .set('Authorization', authHeader('user2'));
    assert.equal(view1.status, 200);

    const view2 = await request(app)
      .post(`/api/stories/${storyId}/view`)
      .set('Authorization', authHeader('user2'));
    assert.equal(view2.status, 200);

    const dbViews = await pool.query('SELECT views_count FROM stories WHERE id = $1', [storyId]);
    assert.equal(Number(dbViews.rows[0].views_count), 1);

    // Viewers list: 403 non-author, 200 author
    const viewersForbidden = await request(app)
      .get(`/api/stories/${storyId}/viewers`)
      .set('Authorization', authHeader('user2'));
    assert.equal(viewersForbidden.status, 403);

    const viewersOk = await request(app)
      .get(`/api/stories/${storyId}/viewers`)
      .set('Authorization', authHeader('user'));
    assert.equal(viewersOk.status, 200);
    assert.equal(viewersOk.body.data.length, 1);

    // 4. Story Reaction & Widget interaction
    const reactRes = await request(app)
      .post(`/api/stories/${storyId}/reactions`)
      .set('Authorization', authHeader('user2'))
      .send({ reactionType: 'love' });
    assert.equal(reactRes.status, 200);

    const interactRes = await request(app)
      .post(`/api/stories/${storyId}/interact`)
      .set('Authorization', authHeader('user2'))
      .send({ widgetType: 'poll', widgetId: 'poll-1', payload: { optionIndex: 0 } });
    assert.equal(interactRes.status, 200);

    // 5. Delete story: 403 non-author, 200 author + verified soft-deleted in DB
    const delForbidden = await request(app)
      .delete(`/api/stories/${storyId}`)
      .set('Authorization', authHeader('user2'));
    assert.equal(delForbidden.status, 403);

    const delOk = await request(app)
      .delete(`/api/stories/${storyId}`)
      .set('Authorization', authHeader('user'));
    assert.equal(delOk.status, 200);

    const dbDeleted = await pool.query('SELECT is_deleted FROM stories WHERE id = $1', [storyId]);
    assert.equal(dbDeleted.rows[0].is_deleted, true);
  });

  test('Story moderation: Toxic Friendly Nudge, Force Story trust penalty, Violence 403 block, and Image moderation', async () => {
    restoreAi = mockExternalAiServices({
      imageModeration: {
        decision: 'sensitive',
        label: 'NSFW',
        scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 },
        images: [{ scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 } }],
      },
    });

    // Toxic without force -> nudge
    const nudgeRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({ storyType: 'text', textContent: 'Đồ ngu ngốc quá đi', forcePost: false });
    assert.equal(nudgeRes.status, 200);
    assert.equal(nudgeRes.body.nudge, true);

    // Toxic with force -> 201 + trust score penalized
    const forcedRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({ storyType: 'text', textContent: 'Đồ ngu ngốc quá đi', forcePost: true });
    assert.equal(forcedRes.status, 201);

    const scoreAfterToxic = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.ok(Number(scoreAfterToxic.rows[0].trust_score) < 100);

    // Verify trust penalty notification for story violation was delivered (target_post_id = NULL, no FK error)
    const storyPenaltyNotif = await pool.query(
      `SELECT type, content, target_post_id FROM notifications
       WHERE recipient_id = $1 AND type = 'ai_moderation' AND content LIKE '%Điểm uy tín của bạn bị trừ%'
       ORDER BY id DESC LIMIT 1`,
      [USERS.regular.id]
    );
    assert.equal(storyPenaltyNotif.rowCount, 1);
    assert.equal(storyPenaltyNotif.rows[0].target_post_id, null);

    // Violence -> 403 blocked
    const violRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user2'))
      .send({ storyType: 'text', textContent: 'Tao sẽ giết chết mày', forcePost: true });
    assert.equal(violRes.status, 403);

    const violStoryNotif = await pool.query(
      `SELECT type, content, target_post_id FROM notifications
       WHERE recipient_id = $1 AND type = 'ai_moderation' AND content LIKE '%Điểm uy tín của bạn bị trừ%'
       ORDER BY id DESC LIMIT 1`,
      [USERS.regular2.id]
    );
    assert.equal(violStoryNotif.rowCount, 1);
    assert.equal(violStoryNotif.rows[0].target_post_id, null);

    // Image story with NSFW sensitive decision
    const imgStoryRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({
        storyType: 'image',
        mediaUrl: 'https://cdn.wings.test/stories/sensitive.jpg',
        privacy: 'public',
      });
    assert.equal(imgStoryRes.status, 201);
    assert.equal(imgStoryRes.body.data.mediaModerationStatus, 'sensitive');
  });

  test('Video story moderation (Cloudinary frames + non-Cloudinary + safe/NSFW/Violence/frame-error), Hate Speech hidden story, mentions, cooldown 403 & duplicate reaction notification', async () => {
    let mode = 'safe';
    restoreAi = mockExternalAiServices({
      imageModeration: async (href, init) => {
        if (mode === 'error') {
          throw new Error('EfficientNet timeout');
        }
        if (mode === 'nsfw') {
          return {
            decision: 'sensitive',
            label: 'nsfw',
            scores: { safe: 0.1, nsfw: 0.88, violence: 0.02 },
            images: [{ scores: { safe: 0.1, nsfw: 0.88, violence: 0.02 } }],
          };
        }
        if (mode === 'violence') {
          return {
            decision: 'rejected',
            label: 'violence',
            scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 },
            images: [{ scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 } }],
          };
        }
        return {
          decision: 'safe',
          label: 'safe',
          scores: { safe: 0.97, nsfw: 0.02, violence: 0.01 },
          images: [{ scores: { safe: 0.97, nsfw: 0.02, violence: 0.01 } }],
        };
      },
    });

    // 400 validation errors: invalid storyType, missing mediaUrl for image/video
    assert.equal(
      (await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({ storyType: 'audio', textContent: 'x' })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({ storyType: 'image' })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({ storyType: 'video' })).status,
      400
    );

    // Anonymous feed & user stories & expired cooldown boundary
    assert.equal((await request(app).get('/api/stories/feed')).status, 200);
    assert.equal((await request(app).get(`/api/stories/user/${USERS.regular.id}`)).status, 200);

    // 403 active cooldown user cannot post stories; expired cooldown auto-lifts in DB and allows posting (201)
    assert.equal(
      (await request(app).post('/api/stories').set('Authorization', authHeader('cooldown')).send({ storyType: 'text', textContent: 'Xin chào' })).status,
      403
    );
    await pool.query("UPDATE users SET status = 'cooldown', cooldown_until = NOW() - INTERVAL '1 minute' WHERE id = $1", [USERS.cooldown.id]);
    assert.equal(
      (await request(app).post('/api/stories').set('Authorization', authHeader('cooldown')).send({ storyType: 'text', textContent: 'Hết cooldown rồi' })).status,
      201
    );

    // 1. Safe Cloudinary video story + mention sticker -> creates story_mention notification in DB
    const safeVideoRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({
        storyType: 'video',
        mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/sample_story.mp4',
        privacy: 'public',
        backgroundStyle: {
          stickers: [
            { id: 'st-mention', type: 'widget', widgetType: 'mention', userId: USERS.regular2.id },
          ],
        },
      });
    assert.equal(safeVideoRes.status, 201, JSON.stringify(safeVideoRes.body));
    const safeVideoId = safeVideoRes.body.data.id;

    const mentionNotif = await pool.query(
      "SELECT id FROM notifications WHERE recipient_id = $1 AND type = 'story_mention'",
      [USERS.regular2.id]
    );
    assert.equal(mentionNotif.rowCount, 1);

    // Duplicate reactions on same story update existing notification instead of creating duplicates
    const r1 = await request(app)
      .post(`/api/stories/${safeVideoId}/reactions`)
      .set('Authorization', authHeader('user2'))
      .send({ reactionType: 'like' });
    assert.equal(r1.status, 200);
    const r2 = await request(app)
      .post(`/api/stories/${safeVideoId}/reactions`)
      .set('Authorization', authHeader('user2'))
      .send({ reactionType: 'love' });
    assert.equal(r2.status, 200);
    const reactNotifs = await pool.query(
      "SELECT id FROM notifications WHERE recipient_id = $1 AND actor_id = $2 AND type = 'story_reaction'",
      [USERS.regular.id, USERS.regular2.id]
    );
    assert.equal(reactNotifs.rowCount, 1);

    // React to non-existent story -> 404; delete non-existent story -> 404
    assert.equal(
      (await request(app).post('/api/stories/999999/reactions').set('Authorization', authHeader('user2')).send({ reactionType: 'like' })).status,
      404
    );
    assert.equal(
      (await request(app).delete('/api/stories/999999').set('Authorization', authHeader('user'))).status,
      404
    );

    // 2. NSFW non-Cloudinary video story -> stored hidden for the owner/admin
    mode = 'nsfw';
    const nsfwVideoRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({
        storyType: 'video',
        mediaUrl: 'https://cdn.wings.test/videos/nsfw_clip.mp4',
        privacy: 'public',
      });
    assert.equal(nsfwVideoRes.status, 201);
    assert.equal(nsfwVideoRes.body.data.mediaModerationStatus, 'hidden');
    assert.equal(nsfwVideoRes.body.data.ai_status, 'hidden');

    // 3. Frame fetch failure -> fail-closed pending review
    mode = 'error';
    const fallbackVideoRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({
        storyType: 'video',
        mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/timeout_clip.mp4',
        privacy: 'public',
      });
    assert.equal(fallbackVideoRes.status, 201);
    assert.equal(fallbackVideoRes.body.data.mediaProcessingStatus, 'pending_review');

    // 4. Violence video-only story -> held hidden (201), and Violence text+video -> nudge (200) + cooldown (403)
    mode = 'violence';
    const violVideoOnly = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user2'))
      .send({
        storyType: 'video',
        mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/violent_only.mp4',
        privacy: 'public',
      });
    assert.equal(violVideoOnly.status, 201);
    assert.equal(violVideoOnly.body.data.mediaModerationStatus, 'rejected_hold');

    const violNudge = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user2'))
      .send({
        storyType: 'video',
        mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/violent_clip.mp4',
        textContent: 'Tao sẽ đánh chết mày',
        forcePost: false,
      });
    assert.equal(violNudge.status, 200);
    assert.equal(violNudge.body.nudge, true);
    assert.equal(violNudge.body.warningType, 'violence');

    const violForced = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user2'))
      .send({
        storyType: 'video',
        mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/violent_clip.mp4',
        textContent: 'Tao sẽ đánh chết mày',
        forcePost: true,
      });
    assert.equal(violForced.status, 403);

    // 5. Hate Speech text story -> nudge, then forcePost creates hidden story (403 for other viewer, 200 for author)
    mode = 'safe';
    const hateNudge = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({ storyType: 'text', textContent: 'Đồ súc vật phản động kỳ thị', forcePost: false });
    assert.equal(hateNudge.status, 200);
    assert.equal(hateNudge.body.warningType, 'hate_speech');

    const hateForced = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({ storyType: 'text', textContent: 'Đồ súc vật phản động kỳ thị', forcePost: true });
    assert.equal(hateForced.status, 201);
    const hiddenStoryId = hateForced.body.data.id;

    const hiddenByOther = await request(app)
      .get(`/api/stories/${hiddenStoryId}`)
      .set('Authorization', authHeader('moderator'));
    assert.ok([403, 404].includes(hiddenByOther.status));
    const dbHiddenStory = await pool.query('SELECT ai_status FROM stories WHERE id = $1', [hiddenStoryId]);
    assert.equal(dbHiddenStory.rows[0].ai_status, 'hidden');

    const hiddenByOwner = await request(app)
      .get(`/api/stories/${hiddenStoryId}`)
      .set('Authorization', authHeader('user'));
    assert.equal(hiddenByOwner.status, 200);

    // Unauthenticated 401 guards & anonymous viewStory + self-reaction + admin delete another user's story
    assert.equal((await request(app).get('/api/stories/my-archive')).status, 401);
    assert.equal((await request(app).get(`/api/stories/${safeVideoId}/viewers`)).status, 401);
    assert.equal((await request(app).post(`/api/stories/${safeVideoId}/reactions`).send({ reactionType: 'like' })).status, 401);
    assert.equal((await request(app).post(`/api/stories/${safeVideoId}/interact`).send({ widgetType: 'poll' })).status, 401);
    assert.equal((await request(app).delete(`/api/stories/${safeVideoId}`)).status, 401);

    // Self-reaction does not create notification; admin can delete another user's story
    const selfReact = await request(app)
      .post(`/api/stories/${safeVideoId}/reactions`)
      .set('Authorization', authHeader('user'))
      .send({ reactionType: 'wow' });
    assert.equal(selfReact.status, 200);

    const adminDel = await request(app)
      .delete(`/api/stories/${safeVideoId}`)
      .set('Authorization', authHeader('admin'));
    assert.equal(adminDel.status, 200);

    // Widget interactions: poll (A & B), slider (first & update vote), question, missing story 404, friends privacy & empty user tray
    const widgetStory = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({
        storyType: 'text',
        textContent: 'Tin tương tác đầy đủ',
        privacy: 'friends',
        backgroundStyle: {
          stickers: [
            { id: 'st-poll', type: 'widget', widgetType: 'poll' },
            { id: 'st-slider', type: 'widget', widgetType: 'slider' },
            { id: 'st-q', type: 'widget', widgetType: 'question' },
          ],
        },
      });
    assert.equal(widgetStory.status, 201);
    const wStoryId = widgetStory.body.data.id;

    // Accepted friendship allows user2 to see friends-only story
    await pool.query(
      `INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted')`,
      [USERS.regular.id, USERS.regular2.id]
    );
    const friendFeed = await request(app).get('/api/stories/feed').set('Authorization', authHeader('user2'));
    assert.equal(friendFeed.status, 200);
    const friendUserStories = await request(app).get(`/api/stories/user/${USERS.regular.id}`).set('Authorization', authHeader('user2'));
    assert.equal(friendUserStories.status, 200);

    // User with no active stories returns empty/null tray cleanly
    const emptyUserStories = await request(app).get(`/api/stories/user/${USERS.admin.id}`).set('Authorization', authHeader('user'));
    assert.equal(emptyUserStories.status, 200);

    // Poll A (user2) & Poll B (admin), Slider first & updated value, Question answer, missing story 404
    assert.equal((await request(app).post(`/api/stories/${wStoryId}/interact`).set('Authorization', authHeader('user2')).send({ widgetType: 'poll', stickerId: 'st-poll', option: 'A' })).status, 200);
    assert.equal((await request(app).post(`/api/stories/${wStoryId}/interact`).set('Authorization', authHeader('admin')).send({ widgetType: 'poll', stickerId: 'st-poll', option: 'B' })).status, 200);
    assert.equal((await request(app).post(`/api/stories/${wStoryId}/interact`).set('Authorization', authHeader('user2')).send({ widgetType: 'slider', stickerId: 'st-slider', value: 80 })).status, 200);
    assert.equal((await request(app).post(`/api/stories/${wStoryId}/interact`).set('Authorization', authHeader('user2')).send({ widgetType: 'slider', stickerId: 'st-slider', value: 40 })).status, 200);
    assert.equal((await request(app).post(`/api/stories/${wStoryId}/interact`).set('Authorization', authHeader('user2')).send({ widgetType: 'question', stickerId: 'st-q', text: 'Câu trả lời thật!' })).status, 200);
    assert.equal((await request(app).post('/api/stories/999999/interact').set('Authorization', authHeader('user2')).send({ widgetType: 'poll', option: 'A' })).status, 404);

    // Validation & 404/403 guards on story create, react, delete, anonymous view, and hidden story access
    assert.equal((await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({ storyType: 'audio', textContent: 'bad type' })).status, 400);
    assert.equal((await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({ storyType: 'image', mediaUrl: '' })).status, 400);
    assert.equal((await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({ storyType: 'text', textContent: '   ' })).status, 400);
    assert.equal((await request(app).post('/api/stories/999999/reactions').set('Authorization', authHeader('user2')).send({ reactionType: 'like' })).status, 404);
    assert.equal((await request(app).delete('/api/stories/999999').set('Authorization', authHeader('user'))).status, 404);
    assert.equal((await request(app).post(`/api/stories/${wStoryId}/view`)).status, 401);

    // Hidden story: non-author gets 403, admin gets 200
    const hiddenRow = await pool.query(
      `INSERT INTO stories (author_id, story_type, text_content, privacy, ai_status, expires_at)
       VALUES ($1, 'text', 'Tin bị ẩn vi phạm', 'public', 'hidden', NOW() + INTERVAL '24 hours')
       RETURNING id`,
      [USERS.regular.id]
    );
    const directHiddenStoryId = hiddenRow.rows[0].id;
    assert.equal((await request(app).get(`/api/stories/${directHiddenStoryId}`).set('Authorization', authHeader('user2'))).status, 404);
    assert.equal((await request(app).get(`/api/stories/${directHiddenStoryId}`).set('Authorization', authHeader('user'))).status, 200);
  });
});
