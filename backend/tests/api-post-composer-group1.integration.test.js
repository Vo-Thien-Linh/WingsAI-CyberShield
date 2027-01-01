import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('Post Composer Group 1 (Mentions, Poll, Feeling/Location, Schedule, Link Preview) Integration', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  afterEach(async () => {
    // Cleanup handled by resetDb in beforeEach
  });

  test('Create post with feeling, location, @mention, poll & linkPreview + vote poll + mention notification on PG17', async () => {
    const mentionedUsername = USERS.regular2.username;
    const createRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({
        content: `Đi cà phê sáng cùng @${mentionedUsername} nào! #morning`,
        privacy: 'public',
        feeling: '☕ Đang uống cà phê',
        location: 'Quận 1, TP. Hồ Chí Minh',
        poll: {
          question: 'Mọi người thích uống gì?',
          options: ['Bạc xỉu', 'Trà đào'],
          durationHours: 24,
          allowMultiple: false,
        },
        linkPreview: {
          url: 'https://wings.example.com/guide',
          title: 'Hướng dẫn cộng đồng WINGS',
          description: 'Mạng xã hội tích hợp AI bảo vệ người dùng',
          siteName: 'WINGS',
        },
      });

    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const post = createRes.body.data;
    assert.equal(post.feeling, '☕ Đang uống cà phê');
    assert.equal(post.location, 'Quận 1, TP. Hồ Chí Minh');
    assert.equal(post.linkPreview.domain, 'wings.example.com');
    assert.equal(post.poll.options.length, 2);
    assert.equal(post.poll.totalVotes, 0);
    assert.ok(Array.isArray(post.mentions) && post.mentions.some((m) => m.username === mentionedUsername));

    // Mention notification was persisted in PostgreSQL for user2
    const notifRes = await pool.query(
      `SELECT type, recipient_id, actor_id FROM notifications WHERE recipient_id = $1 AND type = 'mention'`,
      [USERS.regular2.id]
    );
    assert.equal(notifRes.rows.length, 1);
    assert.equal(String(notifRes.rows[0].actor_id), String(USERS.regular.id));

    // Unauthenticated vote -> 401
    assert.equal(
      (await request(app).post(`/api/posts/${post.id}/poll/vote`).send({ optionId: 'opt_1' })).status,
      401
    );

    // Invalid option -> 404
    assert.equal(
      (await request(app)
        .post(`/api/posts/${post.id}/poll/vote`)
        .set('Authorization', authHeader('user2'))
        .send({ optionId: 'opt_999' })).status,
      404
    );

    // Valid vote by user2 -> opt_1 has 1 vote
    const voteRes = await request(app)
      .post(`/api/posts/${post.id}/poll/vote`)
      .set('Authorization', authHeader('user2'))
      .send({ optionId: 'opt_1' });
    assert.equal(voteRes.status, 200, JSON.stringify(voteRes.body));
    assert.equal(voteRes.body.data.poll.totalVotes, 1);
    assert.deepEqual(voteRes.body.data.poll.myVotes, ['opt_1']);

    // Switch vote to opt_2 (single-choice)
    const switchRes = await request(app)
      .post(`/api/posts/${post.id}/poll/vote`)
      .set('Authorization', authHeader('user2'))
      .send({ optionId: 'opt_2' });
    assert.equal(switchRes.status, 200);
    assert.equal(switchRes.body.data.poll.totalVotes, 1);
    assert.deepEqual(switchRes.body.data.poll.myVotes, ['opt_2']);

    // Profile posts endpoint also exposes Group 1 fields
    const profilePosts = await request(app)
      .get(`/api/users/${USERS.regular.id}/posts`)
      .set('Authorization', authHeader('user2'));
    assert.equal(profilePosts.status, 200);
    const matched = profilePosts.body.data.find((p) => String(p.id) === String(post.id));
    assert.ok(matched);
    assert.equal(matched.feeling, '☕ Đang uống cà phê');
    assert.equal(matched.location, 'Quận 1, TP. Hồ Chí Minh');
    assert.equal(matched.poll.totalVotes, 1);
    assert.deepEqual(matched.poll.myVotes, ['opt_2']);

    // Comment with @mention & linkPreview persists extras and creates 'mention' notification
    const commentRes = await request(app)
      .post(`/api/posts/${post.id}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({
        content: `Chuẩn luôn @${USERS.regular.username} xem thêm https://wings.example.com/docs`,
        linkPreview: {
          url: 'https://wings.example.com/docs',
          title: 'Tài liệu WINGS',
          description: 'Chi tiết tính năng bình luận',
        },
      });
    assert.equal(commentRes.status, 201, JSON.stringify(commentRes.body));
    assert.ok(Array.isArray(commentRes.body.data.mentions) && commentRes.body.data.mentions.some((m) => m.username === USERS.regular.username));
    assert.equal(commentRes.body.data.linkPreview.domain, 'wings.example.com');

    const cmtMentionNotifs = await pool.query(
      `SELECT type, recipient_id, actor_id FROM notifications WHERE recipient_id = $1 AND type = 'mention'`,
      [USERS.regular.id]
    );
    assert.equal(cmtMentionNotifs.rows.length, 1);
    assert.equal(String(cmtMentionNotifs.rows[0].actor_id), String(USERS.regular2.id));
  });

  test('Scheduled post is visible only to author until due and SSRF link-preview rejects localhost/private IPs', async () => {
    const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const schedRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Bài viết hẹn giờ ra mắt tính năng mới',
        privacy: 'public',
        scheduledAt: futureIso,
      });

    assert.equal(schedRes.status, 201, JSON.stringify(schedRes.body));
    const schedPost = schedRes.body.data;
    assert.equal(schedPost.publishStatus, 'scheduled');
    assert.ok(schedPost.scheduledAt);

    // Author sees it in feed, single get & profile
    const authorFeed = await request(app).get('/api/posts').set('Authorization', authHeader('user'));
    assert.equal(authorFeed.status, 200);
    assert.ok(authorFeed.body.data.some((p) => String(p.id) === String(schedPost.id)));

    const authorSingle = await request(app).get(`/api/posts/${schedPost.id}`).set('Authorization', authHeader('user'));
    assert.equal(authorSingle.status, 200);

    // Other user CANNOT see future scheduled post in feed, single get, or author's profile
    const otherFeed = await request(app).get('/api/posts').set('Authorization', authHeader('user2'));
    assert.equal(otherFeed.status, 200);
    assert.equal(otherFeed.body.data.some((p) => String(p.id) === String(schedPost.id)), false);

    const otherSingle = await request(app).get(`/api/posts/${schedPost.id}`).set('Authorization', authHeader('user2'));
    assert.equal(otherSingle.status, 404);

    const otherProfileView = await request(app)
      .get(`/api/users/${USERS.regular.id}/posts`)
      .set('Authorization', authHeader('user2'));
    assert.equal(otherProfileView.status, 200);
    assert.equal(otherProfileView.body.data.some((p) => String(p.id) === String(schedPost.id)), false);

    // Link preview SSRF validation
    const ssrfLocal = await request(app)
      .post('/api/posts/link-preview')
      .set('Authorization', authHeader('user'))
      .send({ url: 'http://127.0.0.1:5000/api/posts' });
    assert.equal(ssrfLocal.status, 400);

    const ssrfInvalid = await request(app)
      .post('/api/posts/link-preview')
      .set('Authorization', authHeader('user'))
      .send({ url: 'javascript:alert(1)' });
    assert.equal(ssrfInvalid.status, 400);
  });

  test('Group 2: Restricted Edit History (403 for member, 200 for author & admin) and Comment Permissions (off/friends) on PG17', async () => {
    // Create post with commentPermission='everyone' then edit it
    const createRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Bản gốc trước khi sửa',
        privacy: 'public',
        imageAltTexts: ['Ảnh kiểm thử trợ năng'],
      });
    assert.equal(createRes.status, 201);
    const postId = createRes.body.data.id;

    const editRes = await request(app)
      .put(`/api/posts/${postId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bản mới đã chỉnh sửa sạch sẽ' });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.data.isEdited, true);

    // Regular member CANNOT view edit history -> 403
    const memberHist = await request(app)
      .get(`/api/posts/${postId}/edit-history`)
      .set('Authorization', authHeader('user2'));
    assert.equal(memberHist.status, 403);

    // Author CAN view edit history -> 200
    const authorHist = await request(app)
      .get(`/api/posts/${postId}/edit-history`)
      .set('Authorization', authHeader('user'));
    assert.equal(authorHist.status, 200);
    assert.equal(authorHist.body.data.accessReason, 'author');
    assert.equal(authorHist.body.data.history.length, 1);
    assert.equal(authorHist.body.data.history[0].previousContent, 'Bản gốc trước khi sửa');

    // Admin (report handler) CAN view edit history -> 200
    const adminHist = await request(app)
      .get(`/api/posts/${postId}/edit-history`)
      .set('Authorization', authHeader('admin'));
    assert.equal(adminHist.status, 200);
    assert.equal(adminHist.body.data.accessReason, 'moderator');

    // Turn off comments -> user2 gets 403 when commenting
    const permRes = await request(app)
      .put(`/api/posts/${postId}/comment-permission`)
      .set('Authorization', authHeader('user'))
      .send({ commentPermission: 'off' });
    assert.equal(permRes.status, 200);
    assert.equal(permRes.body.data.commentPermission, 'off');

    const blockedCmt = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Thử bình luận khi đã tắt' });
    assert.equal(blockedCmt.status, 403);
  });

  test('Group 3: Idempotency-Key replay, duplicate content spam 429 & cursor pagination with feed ranking on PG17', async () => {
    const idemKey = `pg17-idem-${Date.now()}`;
    const firstRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .set('Idempotency-Key', idemKey)
      .send({ content: 'Bài viết chống đăng trùng bằng Idempotency-Key', privacy: 'public' });
    assert.equal(firstRes.status, 201);

    // Same Idempotency-Key replays cached post (200) without creating a duplicate row
    const replayRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .set('Idempotency-Key', idemKey)
      .send({ content: 'Bài viết chống đăng trùng bằng Idempotency-Key', privacy: 'public' });
    assert.equal(replayRes.status, 200);
    assert.equal(replayRes.body.idempotentReplay, true);
    assert.equal(String(replayRes.body.data.id), String(firstRes.body.data.id));

    // Exact same content without matching Idempotency-Key within 30s -> 429 duplicate spam
    const dupRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài viết chống đăng trùng bằng Idempotency-Key', privacy: 'public' });
    assert.equal(dupRes.status, 429);

    // Create 2 more distinct posts to test cursor pagination + ranked sort
    await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: 'Bài phân trang cursor #2' });
    await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: 'Bài phân trang cursor #3' });

    const page1 = await request(app)
      .get('/api/posts?sort=ranked&limit=2')
      .set('Authorization', authHeader('user'));
    assert.equal(page1.status, 200);
    assert.equal(page1.body.data.length, 2);
    assert.equal(page1.body.pagination.sort, 'ranked');
    assert.equal(page1.body.pagination.hasMore, true);
    assert.ok(page1.body.pagination.nextCursor);

    const page2 = await request(app)
      .get(`/api/posts?sort=ranked&limit=2&cursor=${encodeURIComponent(page1.body.pagination.nextCursor)}`)
      .set('Authorization', authHeader('user'));
    assert.equal(page2.status, 200);
    assert.ok(page2.body.data.length >= 1);
    const idsPage1 = new Set(page1.body.data.map((p) => String(p.id)));
    assert.equal(page2.body.data.some((p) => idsPage1.has(String(p.id))), false);
  });
});
