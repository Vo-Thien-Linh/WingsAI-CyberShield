import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader, tokenOf } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('HTTP + PostgreSQL Full Chain & Auth/RBAC Middleware Integration', () => {
  const app = createTestApp();

  beforeEach(async () => {
    await resetDb();
  });

  test('POST /api/groups rejects unauthenticated request (401) and persists real group + owner membership (201)', async () => {
    const groupName = 'Integration Chain Public Group';

    const unauth = await request(app)
      .post('/api/groups')
      .send({ name: groupName, privacy: 'public' });
    assert.equal(unauth.status, 401);

    const dbBefore = await pool.query('SELECT id FROM community_groups WHERE name = $1', [groupName]);
    assert.equal(dbBefore.rowCount, 0);

    const created = await request(app)
      .post('/api/groups')
      .set('Authorization', authHeader('user'))
      .send({ name: groupName, description: 'Real HTTP->PG chain', privacy: 'public' });

    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.success, true);
    assert.equal(created.body.data.name, groupName);
    assert.equal(created.body.data.createdBy, USERS.regular.id);
    assert.equal(created.body.data.currentRole, 'owner');

    const persisted = await pool.query(
      `SELECT g.name, g.created_by, gm.role, gm.status
       FROM community_groups g
       JOIN community_group_members gm ON gm.group_id = g.id
       WHERE g.id = $1 AND gm.user_id = $2`,
      [created.body.data.id, USERS.regular.id]
    );
    assert.deepEqual(persisted.rows, [{
      name: groupName,
      created_by: USERS.regular.id,
      role: 'owner',
      status: 'active',
    }]);
  });

  test('JWT auth middleware rejects malformed, bad-signature, expired, and unknown-user tokens with 401', async () => {
    const badAuthHeaders = [
      'Basic invalid-scheme',
      'Bearer ',
      `Bearer ${tokenOf('user', { secret: 'wrong-jwt-secret-key-at-least-32-chars-long' })}`,
      `Bearer ${tokenOf('user', { expiresIn: '-10s' })}`,
      `Bearer ${tokenOf('not-a-uuid')}`,
    ];

    for (const authorization of badAuthHeaders) {
      const res = await request(app)
        .get('/api/notifications')
        .set('Authorization', authorization);
      assert.equal(res.status, 401, `Expected 401 for ${authorization.slice(0, 24)}`);
      assert.equal(res.body.success, false);
    }

    // optionalAuth allows anonymous visitor (200) but rejects tampered Bearer token (401)
    const anonFeed = await request(app).get('/api/posts');
    assert.equal(anonFeed.status, 200);

    const badOptional = await request(app)
      .get('/api/posts')
      .set('Authorization', 'Bearer malformed.jwt.value');
    assert.equal(badOptional.status, 401);
  });

  test('Auth middleware enforces permanent ban (403), temporary ban (403), and auto-lifts expired ban (200)', async () => {
    const permRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', authHeader('bannedPerm'));
    assert.equal(permRes.status, 403);
    assert.match(permRes.body.message, /khóa vĩnh viễn/i);

    const tempRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', authHeader('bannedTemp'));
    assert.equal(tempRes.status, 403);
    assert.match(tempRes.body.message, /tạm thời bị khóa/i);

    const expiredRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', authHeader('bannedExpired'));
    assert.equal(expiredRes.status, 200);
    assert.equal(expiredRes.body.success, true);
  });

  test('RBAC requireRole re-reads fresh role from PostgreSQL after admin role change', async () => {
    // Initially regular user cannot access moderator endpoint
    const beforePromote = await request(app)
      .get('/api/reports')
      .set('Authorization', authHeader('user'));
    assert.equal(beforePromote.status, 403);

    // Admin promotes user to moderator in real DB
    const promoteRes = await request(app)
      .patch(`/api/users/${USERS.regular.id}/role`)
      .set('Authorization', authHeader('admin'))
      .send({ role: 'moderator' });
    assert.equal(promoteRes.status, 200);

    // Same existing JWT immediately gains moderator access because requireRole reads fresh DB row
    const afterPromote = await request(app)
      .get('/api/reports')
      .set('Authorization', authHeader('user'));
    assert.equal(afterPromote.status, 200);

    // Still cannot access admin-only endpoint
    const adminOnlyRes = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', authHeader('user'));
    assert.equal(adminOnlyRes.status, 403);
  });

  test('Auth middleware handles dev x-user-id auto-provisioning, invalid UUIDs, NotBeforeError, and banned moderator in requireRole', async () => {
    const newDevUuid = '10000000-0000-4000-8000-000000000099';

    // Dev x-user-id resolves existing user in non-production mode (200)
    const devExistingRes = await request(app)
      .get('/api/notifications')
      .set('x-user-id', USERS.regular.id);
    assert.equal(devExistingRes.status, 200);

    // Dev x-user-id for non-existent UUID auto-provisions dev user with valid email & password_hash (200)
    const autoCreateRes = await request(app)
      .get('/api/notifications')
      .set('x-user-id', newDevUuid)
      .set('x-user-name', encodeURIComponent('Dev Auto User'))
      .set('x-user-avatar', encodeURIComponent('https://cdn.wings.test/dev.png'));
    assert.equal(autoCreateRes.status, 200);

    const dbDevUser = await pool.query('SELECT id, username, email, password_hash, full_name, avatar_url, role FROM users WHERE id = $1', [newDevUuid]);
    assert.equal(dbDevUser.rowCount, 1);
    assert.equal(dbDevUser.rows[0].username, 'user_10000000000040008000000000000099');
    assert.equal(dbDevUser.rows[0].email, 'user_10000000000040008000000000000099@dev.wings.local');
    assert.ok(dbDevUser.rows[0].password_hash);
    assert.equal(dbDevUser.rows[0].full_name, 'Dev Auto User');
    assert.equal(dbDevUser.rows[0].avatar_url, 'https://cdn.wings.test/dev.png');
    assert.equal(dbDevUser.rows[0].role, 'user');

    // Second UUID sharing the same 8-char prefix + raw non-URI-encoded x-user-name degrades gracefully (200, no username collision, no URI malformed)
    const samePrefixUuid = '10000000-0000-4000-8000-000000000098';
    const rawHeaderRes = await request(app)
      .get('/api/notifications')
      .set('x-user-id', samePrefixUuid)
      .set('x-user-name', '%E0%A4%A');
    assert.equal(rawHeaderRes.status, 200);
    const dbSecondDev = await pool.query('SELECT username, full_name FROM users WHERE id = $1', [samePrefixUuid]);
    assert.equal(dbSecondDev.rowCount, 1);
    assert.equal(dbSecondDev.rows[0].username, 'user_10000000000040008000000000000098');
    assert.equal(dbSecondDev.rows[0].full_name, '%E0%A4%A');

    // Invalid UUID via query userId on optionalAuth -> treated as anonymous (200), on requireAuth -> 401
    assert.equal((await request(app).get('/api/posts?userId=not-a-uuid')).status, 200);
    assert.equal((await request(app).get('/api/notifications?userId=not-a-uuid')).status, 401);

    // NotBeforeError token (nbf in future) -> 401
    const jwt = (await import('jsonwebtoken')).default;
    const futureToken = jwt.sign(
      { sub: USERS.regular.id, nbf: Math.floor(Date.now() / 1000) + 3600 },
      process.env.JWT_SECRET_KEY,
      { algorithm: 'HS256', expiresIn: '2h' }
    );
    const nbfRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${futureToken}`);
    assert.equal(nbfRes.status, 401);

    // Banned moderator rejected by requireRole with 403
    await pool.query("UPDATE users SET status = 'banned', banned_until = NULL WHERE id = $1", [USERS.moderator.id]);
    const bannedModRes = await request(app)
      .get('/api/reports')
      .set('Authorization', authHeader('moderator'));
    assert.equal(bannedModRes.status, 403);

    // Short temp ban (< 1h, no ban_reason) & perm ban without ban_reason
    await pool.query(
      "UPDATE users SET status = 'banned', banned_until = NOW() + INTERVAL '20 minutes', ban_reason = NULL WHERE id = $1",
      [USERS.regular2.id]
    );
    const shortTempBan = await request(app).get('/api/notifications').set('Authorization', authHeader('user2'));
    assert.equal(shortTempBan.status, 403);
    assert.match(shortTempBan.body.message, /phút/i);

    await pool.query("UPDATE users SET ban_reason = NULL WHERE id = $1", [USERS.bannedPerm.id]);
    const permNoReason = await request(app).get('/api/notifications').set('Authorization', authHeader('bannedPerm'));
    assert.equal(permNoReason.status, 403);

    // requireRole unauthenticated (401), invalid token (401), admin satisfies moderator (200), regular user rejected (403)
    assert.equal((await request(app).get('/api/reports')).status, 401);
    assert.equal((await request(app).get('/api/reports').set('Authorization', 'Bearer bad.jwt')).status, 401);
    assert.equal((await request(app).get('/api/reports').set('Authorization', authHeader('admin'))).status, 200);
    assert.equal((await request(app).get('/api/reports').set('Authorization', authHeader('user'))).status, 403);

    // optionalAuth with non-existent UUID auto-provisions dev user cleanly (same 8-char prefix, no username collision)
    assert.equal((await request(app).get('/api/posts?userId=10000000-0000-4000-8000-000000000088')).status, 200);

    // In production mode, unknown UUID in valid JWT does NOT auto-provision -> 401 on requireAuth, anonymous 200 on optionalAuth
    const savedNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const ghostToken = jwt.sign(
        { sub: '99999999-9999-4999-8999-999999999991' },
        process.env.JWT_SECRET_KEY,
        { algorithm: 'HS256', expiresIn: '1h' }
      );
      assert.equal((await request(app).get('/api/notifications').set('Authorization', `Bearer ${ghostToken}`)).status, 401);
      assert.equal((await request(app).get('/api/posts').set('Authorization', `Bearer ${ghostToken}`)).status, 200);
      assert.equal((await pool.query('SELECT id FROM users WHERE id = $1', ['99999999-9999-4999-8999-999999999991'])).rowCount, 0);
    } finally {
      process.env.NODE_ENV = savedNodeEnv;
    }

    // Misconfigured JWT_SECRET_KEY rejected cleanly with 401
    const savedSecret = process.env.JWT_SECRET_KEY;
    try {
      process.env.JWT_SECRET_KEY = 'short';
      const badConfig = await request(app).get('/api/notifications').set('Authorization', authHeader('user'));
      assert.equal(badConfig.status, 401);
    } finally {
      process.env.JWT_SECRET_KEY = savedSecret;
    }
  });
});
