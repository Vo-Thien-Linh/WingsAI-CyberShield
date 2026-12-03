import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { applyTrustPenalty } from '../src/services/trustScoreService.js';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('Report -> Moderator Penalty -> Author Appeal -> Admin Refund & Cooldown Integration', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  test('INTEGRATION FLOW: Báo cáo vi phạm -> Moderator duyệt phạt -> Tác giả kháng cáo -> Admin minh oan & hoàn điểm trên PostgreSQL thật', async () => {
    // 1. regular2 reports regular's post
    const reportRes = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({
        targetType: 'post',
        targetId: String(seed.seedPostId),
        targetAuthor: USERS.regular.full_name,
        contentExcerpt: 'Bài viết mẫu khởi tạo #wings #welcome',
        reason: 'hate_speech',
        reasonLabel: 'Ngôn từ thù ghét',
        details: 'Nghi ngờ nội dung thù ghét',
      });
    assert.equal(reportRes.status, 200, JSON.stringify(reportRes.body));
    assert.equal(reportRes.body.success, true);
    const reportId = reportRes.body.data.id;

    // 2. Moderator resolves report as violation (Hate Speech -> hides post & deducts trust)
    const resolveRes = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Hate Speech',
        oldLabel: 'Normal',
        adminNotes: 'Xác nhận vi phạm thù ghét',
        rawText: 'Bài viết mẫu khởi tạo #wings #welcome',
      });
    assert.equal(resolveRes.status, 200, JSON.stringify(resolveRes.body));
    assert.equal(resolveRes.body.data.status, 'resolved_violation');

    const postHidden = await pool.query('SELECT ai_label, ai_status FROM posts WHERE id = $1', [seed.seedPostId]);
    assert.equal(postHidden.rows[0].ai_label, 'Hate Speech');
    assert.equal(postHidden.rows[0].ai_status, 'hidden');

    const scoreAfterPenalty = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.ok(Number(scoreAfterPenalty.rows[0].trust_score) < 100);

    // 3. Author submits appeal
    const appealRes = await request(app)
      .post('/api/appeals')
      .set('Authorization', authHeader('user'))
      .send({
        contentType: 'post',
        contentId: String(seed.seedPostId),
        originalText: 'Bài viết mẫu khởi tạo #wings #welcome',
        aiPredictedLabel: 'Hate Speech',
        aiConfidence: 0.92,
        aiActionTaken: 'hidden',
        appealReason: 'Nội dung này hoàn toàn bình thường, không thù ghét',
      });
    assert.equal(appealRes.status, 200, JSON.stringify(appealRes.body));
    const appealId = appealRes.body.data.id;

    // 4. Admin approves appeal -> restores post & refunds trust points
    const approveRes = await request(app)
      .patch(`/api/appeals/${appealId}`)
      .set('Authorization', authHeader('admin'))
      .send({
        status: 'approved',
        newLabel: 'Normal',
        adminNotes: 'Xác nhận minh oan',
      });
    assert.equal(approveRes.status, 200, JSON.stringify(approveRes.body));
    assert.equal(approveRes.body.data.status, 'approved');

    const postRestored = await pool.query('SELECT ai_label, ai_status FROM posts WHERE id = $1', [seed.seedPostId]);
    assert.equal(postRestored.rows[0].ai_label, 'Normal');
    assert.equal(postRestored.rows[0].ai_status, 'approved');

    const scoreAfterRefund = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(Number(scoreAfterRefund.rows[0].trust_score), 100);
  });

  test('INTEGRATION FLOW: Vi phạm nhiều lần liên tiếp -> Điểm tụt dưới 30 -> Tự động kích hoạt hạn chế Cooldown trên PostgreSQL thật', async () => {
    await pool.query('UPDATE users SET trust_score = 45 WHERE id = $1', [USERS.regular2.id]);

    const penalty1 = await applyTrustPenalty({
      pool,
      userId: USERS.regular2.id,
      amount: 20,
      reason: 'Vi phạm Hate Speech liên tiếp',
      actionType: 'post_violation',
    });
    assert.equal(penalty1.trustScore, 25);

    const dbUser24 = await pool.query('SELECT trust_score, status, cooldown_until FROM users WHERE id = $1', [USERS.regular2.id]);
    assert.equal(Number(dbUser24.rows[0].trust_score), 25);
    assert.equal(dbUser24.rows[0].status, 'cooldown');
    assert.ok(dbUser24.rows[0].cooldown_until);

    // Dropping further to 0 triggers extended 72h cooldown
    const penalty2 = await applyTrustPenalty({
      pool,
      userId: USERS.regular2.id,
      amount: 35,
      reason: 'Vi phạm bạo lực nghiêm trọng',
      actionType: 'post_violation',
    });
    assert.equal(penalty2.trustScore, 0);
    assert.equal(penalty2.trustTier, 'restricted');

    const dbUser0 = await pool.query('SELECT trust_score, status FROM users WHERE id = $1', [USERS.regular2.id]);
    assert.equal(Number(dbUser0.rows[0].trust_score), 0);
    assert.equal(dbUser0.rows[0].status, 'cooldown');
  });
});
