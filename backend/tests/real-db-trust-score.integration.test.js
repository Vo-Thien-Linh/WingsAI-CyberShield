import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {
  applyTrustPenalty,
  refundTrustPoints,
  getUserTrustHistory,
  checkAndRecoverTrustScore,
  getTrustTier,
  calculateTrustDeduction,
} from '../src/services/trustScoreService.js';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('Real Database Trust Score, Logs & Automatic Recovery Integration', () => {
  const app = createTestApp();

  beforeEach(async () => {
    await resetDb();
  });

  test('applyTrustPenalty, getUserTrustHistory, refundTrustPoints, and HTTP trust-history on PostgreSQL', async () => {
    assert.equal(getTrustTier(95), 'good');
    assert.equal(getTrustTier(75), 'fair');
    assert.equal(getTrustTier(55), 'warning');
    assert.equal(getTrustTier(20), 'restricted');
    assert.equal(calculateTrustDeduction('Toxic', 'sensitive'), 14);
    assert.equal(calculateTrustDeduction('Violence', 'rejected_final'), 49);

    const penaltyRes = await applyTrustPenalty({
      pool,
      userId: USERS.regular.id,
      amount: 10,
      reason: 'Integration Test: Trừ điểm kiểm thử',
      actionType: 'integration_test_penalty',
      contentId: null,
    });
    assert.equal(penaltyRes.deducted, 10);
    assert.equal(penaltyRes.trustScore, 90);

    const dbCheck = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(Number(dbCheck.rows[0].trust_score), 90);

    const history = await getUserTrustHistory({ pool, userId: USERS.regular.id, limit: 5 });
    assert.equal(history.length, 1);
    assert.equal(history[0].change_amount, -10);

    const httpHistory = await request(app)
      .get(`/api/users/${USERS.regular.id}/trust-history`)
      .set('Authorization', authHeader('user'));
    assert.equal(httpHistory.status, 200);
    assert.equal(httpHistory.body.data.length, 1);

    const refundRes = await refundTrustPoints({
      pool,
      userId: USERS.regular.id,
      amount: 10,
      reason: 'Integration Test: Hoàn điểm',
      contentId: null,
    });
    assert.equal(refundRes.refunded, 10);
    assert.equal(refundRes.trustScore, 100);

    const restored = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(Number(restored.rows[0].trust_score), 100);
  });

  test('checkAndRecoverTrustScore handles full score, recent recovery, recent violations, and eligible +3 recovery on PostgreSQL', async () => {
    // 1. Score already 100 -> no recovery
    const full = await checkAndRecoverTrustScore({ pool, userId: USERS.regular.id });
    assert.deepEqual(full, { trustScore: 100, recovered: false });

    // 2. Score 80, recovered 1 hour ago -> too recent
    await pool.query(
      `UPDATE users SET trust_score = 80, last_trust_recovery_at = NOW() - INTERVAL '1 hour' WHERE id = $1`,
      [USERS.regular.id]
    );
    const recent = await checkAndRecoverTrustScore({ pool, userId: USERS.regular.id });
    assert.deepEqual(recent, { trustScore: 80, recovered: false });

    // 3. Score 80, last recovery 5 days ago, WITH recent violation -> resets timer, no recovery
    await pool.query(
      `UPDATE users SET trust_score = 80, last_trust_recovery_at = NOW() - INTERVAL '5 days' WHERE id = $1`,
      [USERS.regular.id]
    );
    await pool.query(
      `INSERT INTO user_trust_logs (user_id, change_amount, new_score, reason, action_type, created_at)
       VALUES ($1, -5, 80, 'Recent violation', 'post_violation', NOW() - INTERVAL '1 day')`,
      [USERS.regular.id]
    );
    const violated = await checkAndRecoverTrustScore({ pool, userId: USERS.regular.id });
    assert.deepEqual(violated, { trustScore: 80, recovered: false });

    // 4. Score 80, last recovery 5 days ago, NO violations in last 3 days -> recovers +3 to 83
    await pool.query('DELETE FROM user_trust_logs WHERE user_id = $1', [USERS.regular.id]);
    await pool.query(
      `UPDATE users SET trust_score = 80, last_trust_recovery_at = NOW() - INTERVAL '5 days' WHERE id = $1`,
      [USERS.regular.id]
    );
    const recovered = await checkAndRecoverTrustScore({ pool, userId: USERS.regular.id });
    assert.equal(recovered.recovered, true);
    assert.equal(recovered.trustScore, 83);
    assert.equal(recovered.added, 3);

    const dbAfter = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(Number(dbAfter.rows[0].trust_score), 83);
  });

  test('Trust score threshold auto-cooldown (24h under 30, 72h at 0) and guard/missing-user behavior on PostgreSQL', async () => {
    // Guard rails on invalid/missing inputs
    assert.equal(await applyTrustPenalty({ pool: null, userId: USERS.regular.id, amount: 5 }), null);
    assert.equal(await applyTrustPenalty({ pool, userId: USERS.regular.id, amount: 0 }), null);
    assert.equal(await applyTrustPenalty({ pool, userId: '99999999-9999-4999-8999-999999999999', amount: 5 }), null);
    assert.equal(await refundTrustPoints({ pool: null, userId: USERS.regular.id, amount: 5 }), null);
    assert.equal(await refundTrustPoints({ pool, userId: '99999999-9999-4999-8999-999999999999', amount: 5 }), null);
    assert.equal(await checkAndRecoverTrustScore({ pool: null, userId: USERS.regular.id }), null);
    assert.equal(await checkAndRecoverTrustScore({ pool, userId: '99999999-9999-4999-8999-999999999999' }), null);
    assert.deepEqual(await getUserTrustHistory({ pool: null, userId: USERS.regular.id }), []);

    // Drop score below 30 (to 25) -> automatic 24h cooldown (notify: false)
    await pool.query('UPDATE users SET trust_score = 35 WHERE id = $1', [USERS.regular.id]);
    const lowRes = await applyTrustPenalty({
      pool,
      userId: USERS.regular.id,
      amount: 10,
      reason: 'Nhiều vi phạm liên tiếp',
      notify: false,
    });
    assert.equal(lowRes.trustScore, 25);
    assert.equal(lowRes.trustTier, 'restricted');
    const dbLow = await pool.query('SELECT status, cooldown_until FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(dbLow.rows[0].status, 'cooldown');
    assert.ok(dbLow.rows[0].cooldown_until !== null);

    // Drop score to 0 -> automatic 72h cooldown
    const zeroRes = await applyTrustPenalty({
      pool,
      userId: USERS.regular.id,
      amount: 50,
      reason: 'Vi phạm cực nghiêm trọng',
      notify: false,
    });
    assert.equal(zeroRes.trustScore, 0);
  });
});
