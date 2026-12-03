import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTrustPenalty,
  calculateTrustDeduction,
  checkAndRecoverTrustScore,
  getTrustTier,
  getUserTrustHistory,
  refundTrustPoints,
} from '../../src/services/trustScoreService.js';

test('trust tiers and multimodal deductions cover severity boundaries', () => {
  assert.equal(getTrustTier(), 'good');
  assert.equal(getTrustTier(90), 'good');
  assert.equal(getTrustTier(89), 'fair');
  assert.equal(getTrustTier(70), 'fair');
  assert.equal(getTrustTier(69), 'warning');
  assert.equal(getTrustTier(50), 'warning');
  assert.equal(getTrustTier(49), 'restricted');
  assert.equal(getTrustTier('invalid'), 'restricted');

  assert.equal(calculateTrustDeduction('Normal', 'safe'), 0);
  assert.equal(calculateTrustDeduction('Toxic', 'pending_review'), 5);
  assert.equal(calculateTrustDeduction('Hate Speech', 'safe'), 20);
  assert.equal(calculateTrustDeduction('Violence', 'safe'), 35);
  assert.equal(calculateTrustDeduction('Normal', 'sensitive'), 10);
  assert.equal(calculateTrustDeduction('Normal', 'rejected'), 35);
  assert.equal(calculateTrustDeduction('Normal', 'rejected_hold'), 35);
  assert.equal(calculateTrustDeduction('Normal', 'rejected_admin'), 35);
  assert.equal(calculateTrustDeduction('Normal', 'rejected_final'), 35);
  assert.equal(calculateTrustDeduction('unknown', 'unknown'), 0);
  assert.equal(calculateTrustDeduction('Toxic', 'sensitive'), 14);
  assert.equal(calculateTrustDeduction('Hate Speech', 'rejected'), 49);
});

test('trust service guards invalid inputs and missing records', async () => {
  assert.equal(await applyTrustPenalty({ pool: null, userId: 'user', amount: 5 }), null);
  assert.equal(await applyTrustPenalty({ pool: {}, userId: null, amount: 5 }), null);
  assert.equal(await applyTrustPenalty({ pool: {}, userId: 'user', amount: 0 }), null);
  assert.equal(await applyTrustPenalty({ pool: {}, userId: 'user', amount: -1 }), null);
  assert.equal(await refundTrustPoints({ pool: null, userId: 'user', amount: 5 }), null);
  assert.equal(await refundTrustPoints({ pool: {}, userId: null, amount: 5 }), null);
  assert.equal(await refundTrustPoints({ pool: {}, userId: 'user', amount: 0 }), null);
  assert.equal(await refundTrustPoints({ pool: {}, userId: 'user', amount: -1 }), null);
  assert.deepEqual(await getUserTrustHistory({ pool: null, userId: 'user' }), []);
  assert.deepEqual(await getUserTrustHistory({ pool: {}, userId: null }), []);
  assert.equal(await checkAndRecoverTrustScore({ pool: null, userId: 'user' }), null);
  assert.equal(await checkAndRecoverTrustScore({ pool: {}, userId: null }), null);

  const missingUserPool = { query: async () => ({ rows: [] }) };
  assert.equal(await applyTrustPenalty({ pool: missingUserPool, userId: 'missing', amount: 5 }), null);
  assert.equal(await refundTrustPoints({ pool: missingUserPool, userId: 'missing', amount: 5 }), null);
  assert.equal(await checkAndRecoverTrustScore({ pool: missingUserPool, userId: 'missing' }), null);
});

test('trust penalties handle cooldown thresholds, banned users, and notification failure', async () => {
  const queries = [];
  const pool = {
    async query(sql, params) {
      queries.push({ sql, params });
      if (/trust_score = GREATEST/i.test(sql)) {
        return { rows: [{ id: 'user-1', trust_score: 0, status: 'active' }] };
      }
      if (/INSERT INTO notifications/i.test(sql)) throw new Error('notification unavailable');
      return { rows: [] };
    },
  };

  const result = await applyTrustPenalty({ pool, userId: 'user-1', amount: 100, reason: 'test', actionType: 'story_violation', contentId: '550e8400-e29b-41d4-a716-446655440000' });
  assert.equal(result.trustScore, 0);
  assert.equal(result.trustTier, 'restricted');
  assert.ok(queries.some(({ sql, params }) => /SET status = 'cooldown'/i.test(sql) && params[0] === 72));
  const storyNotifQuery = queries.find(({ sql }) => /INSERT INTO notifications/i.test(sql));
  assert.equal(storyNotifQuery.params[3], null);

  // Explicit targetPostId overrides non-post actionType, and non-numeric/UUID contentId becomes null
  const postTargetQueries = [];
  const postTargetPool = {
    async query(sql, params) {
      postTargetQueries.push({ sql, params });
      if (/trust_score = GREATEST/i.test(sql)) return { rows: [{ id: 'user-4', trust_score: 80, status: 'active' }] };
      return { rows: [] };
    },
  };
  await applyTrustPenalty({ pool: postTargetPool, userId: 'user-4', amount: 20, reason: 'comment', actionType: 'comment_violation', contentId: 999, targetPostId: 'post-42' });
  assert.equal(postTargetQueries.find(({ sql }) => /INSERT INTO notifications/i.test(sql)).params[3], 42);

  postTargetQueries.length = 0;
  await applyTrustPenalty({ pool: postTargetPool, userId: 'user-4', amount: 5, reason: 'post', actionType: 'post_violation', contentId: 'not-a-number' });
  assert.equal(postTargetQueries.find(({ sql }) => /INSERT INTO notifications/i.test(sql)).params[3], null);

  const bannedQueries = [];
  const bannedPool = {
    async query(sql, params) {
      bannedQueries.push({ sql, params });
      if (/trust_score = GREATEST/i.test(sql)) {
        return { rows: [{ id: 'user-2', trust_score: 25, status: 'banned' }] };
      }
      return { rows: [] };
    },
  };
  const bannedResult = await applyTrustPenalty({
    pool: bannedPool,
    userId: 'user-2',
    amount: 5,
    reason: 'test',
    notify: false,
  });
  assert.equal(bannedResult.trustScore, 25);
  assert.equal(bannedQueries.some(({ sql }) => /SET status = 'cooldown'/i.test(sql)), false);
  assert.equal(bannedQueries.some(({ sql }) => /INSERT INTO notifications/i.test(sql)), false);

  const cooldownPool = {
    async query(sql) {
      if (/trust_score = GREATEST/i.test(sql)) {
        return { rows: [{ id: 'user-3', trust_score: 25, status: 'active' }] };
      }
      return { rows: [] };
    },
  };
  const cooldownQueries = [];
  const originalQuery = cooldownPool.query;
  cooldownPool.query = async (sql, params) => {
    cooldownQueries.push({ sql, params });
    return originalQuery(sql, params);
  };
  await applyTrustPenalty({ pool: cooldownPool, userId: 'user-3', amount: 5, reason: 'test', notify: false });
  assert.ok(cooldownQueries.some(({ sql, params }) => /SET status = 'cooldown'/i.test(sql) && params[0] === 24));
});

test('trust penalty and refund database errors follow their documented fallbacks', async () => {
  const failingPool = { query: async () => { throw new Error('database unavailable'); } };
  assert.equal(await applyTrustPenalty({ pool: failingPool, userId: 'user', amount: 5 }), null);
  await assert.rejects(
    applyTrustPenalty({ pool: failingPool, userId: 'user', amount: 5, rethrow: true }),
    /database unavailable/,
  );
  assert.equal(await refundTrustPoints({ pool: failingPool, userId: 'user', amount: 5 }), null);
  assert.deepEqual(await getUserTrustHistory({ pool: failingPool, userId: 'user' }), []);
  assert.equal(await checkAndRecoverTrustScore({ pool: failingPool, userId: 'user' }), null);

  const notificationFailurePool = {
    async query(sql) {
      if (/UPDATE users[\s\S]*trust_score = LEAST/i.test(sql)) {
        return { rows: [{ id: 'user', trust_score: 95 }] };
      }
      if (/INSERT INTO notifications/i.test(sql)) throw new Error('notification unavailable');
      return { rows: [] };
    },
  };
  const refunded = await refundTrustPoints({ pool: notificationFailurePool, userId: 'user', amount: 5 });
  assert.equal(refunded.trustScore, 95);
});

test('trust recovery covers full, recent, violated, and eligible histories', async () => {
  const base = Date.now();
  const recoveryPool = ({ score, lastRecovery, violations = [], updatedScore = score + 3 }) => ({
    async query(sql) {
      if (/SELECT id, trust_score, last_trust_recovery_at/i.test(sql)) {
        return { rows: [{ id: 'user', current_score: score, last_trust_recovery_at: lastRecovery }] };
      }
      if (/SELECT id FROM user_trust_logs/i.test(sql)) return { rows: violations };
      if (/trust_score = LEAST/i.test(sql)) return { rows: [{ trust_score: updatedScore }] };
      return { rows: [] };
    },
  });

  const full = await checkAndRecoverTrustScore({
    pool: recoveryPool({ score: 100, lastRecovery: new Date(base) }),
    userId: 'user',
  });
  assert.deepEqual(full, { trustScore: 100, recovered: false });

  const recent = await checkAndRecoverTrustScore({
    pool: recoveryPool({ score: 80, lastRecovery: new Date(base - 1000) }),
    userId: 'user',
  });
  assert.deepEqual(recent, { trustScore: 80, recovered: false });

  const violationQueries = [];
  const violatedPool = recoveryPool({
    score: 80,
    lastRecovery: new Date(base - 4 * 24 * 60 * 60 * 1000),
    violations: [{ id: 1 }],
  });
  const violatedQuery = violatedPool.query;
  violatedPool.query = async (sql, params) => {
    violationQueries.push({ sql, params });
    return violatedQuery(sql, params);
  };
  const violated = await checkAndRecoverTrustScore({ pool: violatedPool, userId: 'user' });
  assert.deepEqual(violated, { trustScore: 80, recovered: false });
  assert.ok(violationQueries.some(({ sql }) => /SET last_trust_recovery_at/i.test(sql)));

  const recovered = await checkAndRecoverTrustScore({
    pool: recoveryPool({
      score: 80,
      lastRecovery: new Date(base - 4 * 24 * 60 * 60 * 1000),
    }),
    userId: 'user',
  });
  assert.deepEqual(recovered, { trustScore: 83, recovered: true, added: 3 });

  const fallback = await checkAndRecoverTrustScore({
    pool: recoveryPool({
      score: 80,
      lastRecovery: null,
      updatedScore: 0,
    }),
    userId: 'user',
  });
  assert.deepEqual(fallback, { trustScore: 80, recovered: true, added: 3 });
});
