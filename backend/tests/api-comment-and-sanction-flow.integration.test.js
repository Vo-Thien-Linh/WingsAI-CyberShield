import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('Comment Moderation Nudge & User Ban/Unban End-to-End Integration', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  test('INTEGRATION FLOW: Bình luận Toxic -> Cảnh báo Friendly Nudge -> Force Comment -> Trừ điểm & Tạo bình luận trong PostgreSQL', async () => {
    // 1. First attempt without forceComment -> Friendly Nudge (200), nothing inserted, score unchanged
    // Use toxic phrase not in author's default filter_keywords so AI Toxic nudge + trust penalty path runs
    const nudgeRes = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Thật là điên khùng quá mức', forceComment: false });

    assert.equal(nudgeRes.status, 200);
    assert.equal(nudgeRes.body.nudge, true);
    assert.ok(['toxic', 'hate_speech'].includes(nudgeRes.body.warningType), JSON.stringify(nudgeRes.body));

    const commentsBefore = await pool.query('SELECT id FROM comments WHERE post_id = $1', [seed.seedPostId]);
    assert.equal(commentsBefore.rowCount, 0);
    const scoreBefore = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular2.id]);
    assert.equal(Number(scoreBefore.rows[0].trust_score), 100);

    // 2. User forces comment -> created (201) + trust score deducted in real PostgreSQL
    const forceRes = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Thật là điên khùng quá mức', forceComment: true });

    assert.equal(forceRes.status, 201, JSON.stringify(forceRes.body));
    assert.equal(forceRes.body.success, true);
    assert.ok(forceRes.body.data.id);

    const dbComment = await pool.query(
      'SELECT id, ai_label, is_soft_hidden FROM comments WHERE id = $1',
      [forceRes.body.data.id]
    );
    assert.equal(dbComment.rowCount, 1);
    assert.equal(dbComment.rows[0].ai_label, 'Toxic');

    const scoreAfter = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular2.id]);
    assert.ok(Number(scoreAfter.rows[0].trust_score) < 100, 'Điểm uy tín phải bị trừ trong DB');

    const logs = await pool.query('SELECT change_amount FROM user_trust_logs WHERE user_id = $1', [USERS.regular2.id]);
    assert.ok(logs.rowCount >= 1);
    assert.ok(logs.rows[0].change_amount < 0);
  });

  test('INTEGRATION FLOW: Admin xử phạt Khóa tài khoản (Ban) -> Chặn người dùng tương tác (403) -> Gỡ phạt (Unban) -> Hoạt động lại (201)', async () => {
    // 1. Admin bans regular2 for 1 day (temporary ban)
    const banRes = await request(app)
      .post(`/api/users/${USERS.regular2.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'ban', durationDays: 1, reason: 'Vi phạm ngôn từ nhiều lần' });
    assert.equal(banRes.status, 200);

    const dbBanned = await pool.query('SELECT status, ban_reason, banned_until FROM users WHERE id = $1', [USERS.regular2.id]);
    assert.equal(dbBanned.rows[0].status, 'banned');
    assert.equal(dbBanned.rows[0].ban_reason, 'Vi phạm ngôn từ nhiều lần');
    assert.ok(dbBanned.rows[0].banned_until);

    // 2. Banned user is blocked 403 when trying to create post
    const blockedPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Thử đăng bài khi đang bị khóa' });
    assert.equal(blockedPost.status, 403);
    assert.match(blockedPost.body.message, /tạm thời bị khóa/i);

    // 3. Admin unbans regular2
    const unbanRes = await request(app)
      .post(`/api/users/${USERS.regular2.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'unban', reason: 'Đã xem xét gỡ phạt' });
    assert.equal(unbanRes.status, 200);

    const dbUnbanned = await pool.query('SELECT status, banned_until FROM users WHERE id = $1', [USERS.regular2.id]);
    assert.equal(dbUnbanned.rows[0].status, 'active');
    assert.equal(dbUnbanned.rows[0].banned_until, null);

    // 4. User can post again (201)
    const okPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Đăng bài bình thường sau khi gỡ khóa' });
    assert.equal(okPost.status, 201);
  });
});
