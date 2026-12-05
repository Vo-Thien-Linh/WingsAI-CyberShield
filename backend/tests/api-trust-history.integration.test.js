import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('Users Router (/api/users/*) Real HTTP + PostgreSQL Integration', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  test('GET /api/users/:userId/trust-history enforces 401, 403 for others, 200 for owner & admin', async () => {
    await pool.query(
      `INSERT INTO user_trust_logs (user_id, change_amount, new_score, reason, action_type)
       VALUES ($1, -5, 95, 'Vi phạm Toxic', 'post_violation')`,
      [USERS.regular.id]
    );

    const noAuth = await request(app).get(`/api/users/${USERS.regular.id}/trust-history`);
    assert.equal(noAuth.status, 401);

    const forbidden = await request(app)
      .get(`/api/users/${USERS.regular.id}/trust-history`)
      .set('Authorization', authHeader('user2'));
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.body.success, false);

    const owner = await request(app)
      .get(`/api/users/${USERS.regular.id}/trust-history`)
      .set('Authorization', authHeader('user'));
    assert.equal(owner.status, 200);
    assert.equal(owner.body.success, true);
    assert.equal(owner.body.data.length, 1);
    assert.equal(owner.body.data[0].change_amount, -5);

    const admin = await request(app)
      .get(`/api/users/${USERS.regular.id}/trust-history`)
      .set('Authorization', authHeader('admin'));
    assert.equal(admin.status, 200);
    assert.equal(admin.body.data[0].new_score, 95);
  });

  test('GET/PATCH /api/users/:userId/profile validates fields, enforces owner auth, and persists in PostgreSQL', async () => {
    const missing = await request(app).get('/api/users/99999999-9999-4999-8999-999999999999/profile');
    assert.equal(missing.status, 404);

    const profile = await request(app)
      .get(`/api/users/${USERS.regular.id}/profile`)
      .set('Authorization', authHeader('user'));
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.username, USERS.regular.username);

    // Other user cannot edit profile (403)
    const otherEdit = await request(app)
      .patch(`/api/users/${USERS.regular.id}/profile`)
      .set('Authorization', authHeader('user2'))
      .send({ full_name: 'Hacked Name' });
    assert.equal(otherEdit.status, 403);

    // Invalid profile data returns 400 (uses profileValidation)
    const badProfile = await request(app)
      .patch(`/api/users/${USERS.regular.id}/profile`)
      .set('Authorization', authHeader('user'))
      .send({ full_name: '   ', website: 'javascript:alert(1)' });
    assert.equal(badProfile.status, 400);

    // Valid profile update persists to PostgreSQL
    const validEdit = await request(app)
      .patch(`/api/users/${USERS.regular.id}/profile`)
      .set('Authorization', authHeader('user'))
      .send({
        full_name: 'Nguyen Updated',
        bio: 'Software QA Engineer',
        location: 'Hồ Chí Minh',
        workplace: 'WINGS Corp',
        education: 'UIT',
        website: 'https://wings.example.com',
      });
    assert.equal(validEdit.status, 200, JSON.stringify(validEdit.body));

    const dbUser = await pool.query('SELECT full_name, bio, location FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(dbUser.rows[0].full_name, 'Nguyen Updated');
    assert.equal(dbUser.rows[0].bio, 'Software QA Engineer');

    // Friends & user posts endpoints
    const friendsRes = await request(app)
      .get(`/api/users/${USERS.regular.id}/friends`)
      .set('Authorization', authHeader('user'));
    assert.equal(friendsRes.status, 200);
    assert.ok(Array.isArray(friendsRes.body.data));

    const userPostsRes = await request(app)
      .get(`/api/users/${USERS.regular.id}/posts`)
      .set('Authorization', authHeader('user'));
    assert.equal(userPostsRes.status, 200);
    assert.ok(userPostsRes.body.data.some((p) => Number(p.id) === Number(seed.seedPostId)));
  });

  test('Admin management endpoints: list users, update role, verification, trust-score, and sanctions', async () => {
    // GET /api/users requires admin
    assert.equal((await request(app).get('/api/users').set('Authorization', authHeader('user'))).status, 403);
    assert.equal((await request(app).get('/api/users').set('Authorization', authHeader('moderator'))).status, 403);
    const listAdmin = await request(app).get('/api/users').set('Authorization', authHeader('admin'));
    assert.equal(listAdmin.status, 200);
    assert.ok(listAdmin.body.data.length >= 8);

    // PATCH /api/users/:id/role validation (empty role -> 400) & persistence
    const badRole = await request(app)
      .patch(`/api/users/${USERS.regular2.id}/role`)
      .set('Authorization', authHeader('admin'))
      .send({ role: '' });
    assert.equal(badRole.status, 400);

    const promote = await request(app)
      .patch(`/api/users/${USERS.regular2.id}/role`)
      .set('Authorization', authHeader('admin'))
      .send({ role: 'moderator' });
    assert.equal(promote.status, 200);
    const dbRole = await pool.query('SELECT role FROM users WHERE id = $1', [USERS.regular2.id]);
    assert.equal(dbRole.rows[0].role, 'moderator');

    // PATCH /api/users/:id/verification
    const verifyRes = await request(app)
      .patch(`/api/users/${USERS.regular.id}/verification`)
      .set('Authorization', authHeader('admin'))
      .send({ isVerified: true });
    assert.equal(verifyRes.status, 200);
    const dbVerified = await pool.query('SELECT is_verified FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(dbVerified.rows[0].is_verified, true);

    const verify404 = await request(app)
      .patch('/api/users/99999999-9999-4999-8999-999999999999/verification')
      .set('Authorization', authHeader('admin'))
      .send({ isVerified: true });
    assert.equal(verify404.status, 404);

    // PATCH /api/users/:id/trust-score
    const badTrust = await request(app)
      .patch(`/api/users/${USERS.regular.id}/trust-score`)
      .set('Authorization', authHeader('admin'))
      .send({ trustScore: 150, reason: 'Out of range' });
    assert.equal(badTrust.status, 400);

    const adjustTrust = await request(app)
      .patch(`/api/users/${USERS.regular.id}/trust-score`)
      .set('Authorization', authHeader('admin'))
      .send({ trustScore: 85, reason: 'Điều chỉnh kiểm thử' });
    assert.equal(adjustTrust.status, 200);
    const dbScore = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(Number(dbScore.rows[0].trust_score), 85);

    // POST /api/users/:id/sanction: self-ban rejected (400), ban/unban/clear_cooldown work
    const selfBan = await request(app)
      .post(`/api/users/${USERS.admin.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'ban', durationHours: 24, reason: 'Self' });
    assert.equal(selfBan.status, 400);

    const clearCooldown = await request(app)
      .post(`/api/users/${USERS.cooldown.id}/sanction`)
      .set('Authorization', authHeader('moderator'))
      .send({ action: 'clear_cooldown', reason: 'Gỡ cooldown' });
    assert.equal(clearCooldown.status, 200);
    const dbCooldown = await pool.query('SELECT status, cooldown_until FROM users WHERE id = $1', [USERS.cooldown.id]);
    assert.equal(dbCooldown.rows[0].status, 'active');
  });

  test('PATCH /api/users/:userId/profile validates structured fields, gibberish, relationship_status & image URLs', async () => {
    const invalidPayloads = [
      { full_name: 12345 }, // non-string
      { full_name: 'A' }, // too short
      { full_name: 'Nguyen '.repeat(15) }, // too long (>70)
      { full_name: 'Nguyennnnn' }, // repeated chars
      { full_name: '1a' }, // fewer than 2 letters
      { full_name: 'Nguyen 123!' }, // invalid name chars
      { full_name: 'Qwerty User' }, // keyboard mash
      { full_name: 'Bcdfghjkl' }, // consonant run
      { full_name: 'Đđđđđ' }, // repeated
      { bio: '123456' }, // bio without letters
      { bio: 'Bio qwerty test' }, // bio gibberish
      { location: 'Hanoi @#$%' }, // invalid place chars
      { location: 'Qwerty City' }, // place gibberish
      { workplace: 'Corp @@@' }, // invalid work_edu chars
      { relationship_status: 999 }, // non-string relationship
      { relationship_status: 'Hành tinh khác' }, // invalid option
      { avatar_url: 123 }, // non-string image URL
      { avatar_url: 'https://cdn.wings.test/has space.png' }, // space in URL
      { avatar_url: 'ftp://cdn.wings.test/a.png' }, // invalid protocol
      { cover_url: 'javascript:alert(1)' }, // invalid cover URL
    ];

    for (const payload of invalidPayloads) {
      const res = await request(app)
        .patch(`/api/users/${USERS.regular.id}/profile`)
        .set('Authorization', authHeader('user'))
        .send(payload);
      assert.equal(res.status, 400, `Expected 400 for payload ${JSON.stringify(payload)}, got ${res.status}`);
    }

    // Valid full profile update including relationship_status, relative/https URLs, empty optional fields
    const okRes = await request(app)
      .patch(`/api/users/${USERS.regular.id}/profile`)
      .set('Authorization', authHeader('user'))
      .send({
        full_name: 'Trần Minh Quang',
        bio: 'Yêu lập trình\n\n\nVà kiểm thử',
        workplace: 'WINGS Tech (VN)',
        jobTitle: 'QA Lead',
        location: 'Đà Nẵng',
        hometown: '',
        education: 'Đại học Bách Khoa',
        highSchool: null,
        relationship: 'Độc thân',
        avatar_url: '/uploads/avatar.png',
        cover_url: 'https://cdn.wings.test/cover.jpg',
      });
    assert.equal(okRes.status, 200, JSON.stringify(okRes.body));

    const dbRow = await pool.query(
      'SELECT full_name, relationship_status, avatar_url, cover_url FROM users WHERE id = $1',
      [USERS.regular.id]
    );
    assert.equal(dbRow.rows[0].full_name, 'Trần Minh Quang');
    assert.equal(dbRow.rows[0].relationship_status, 'Độc thân');
    assert.equal(dbRow.rows[0].avatar_url, '/uploads/avatar.png');
    assert.equal(dbRow.rows[0].cover_url, 'https://cdn.wings.test/cover.jpg');

    // Empty profile update returns 400
    assert.equal(
      (await request(app).patch(`/api/users/${USERS.regular.id}/profile`).set('Authorization', authHeader('user')).send({})).status,
      400
    );

    // Search & role filter on GET /api/users, friends list with accepted friendship, and user posts with comments/reactions/shared post
    const filteredUsers = await request(app)
      .get('/api/users?search=regular&role=user&page=1&limit=5')
      .set('Authorization', authHeader('admin'));
    assert.equal(filteredUsers.status, 200);
    assert.ok(filteredUsers.body.data.length >= 1);

    await pool.query(
      `INSERT INTO friendships (requester_id, addressee_id, status) VALUES ($1, $2, 'accepted')`,
      [USERS.regular.id, USERS.regular2.id]
    );
    const friendsList = await request(app)
      .get(`/api/users/${USERS.regular.id}/friends`)
      .set('Authorization', authHeader('user'));
    assert.equal(friendsList.status, 200);
    assert.equal(friendsList.body.data.length, 1);

    // Add comment + comment reaction + post reaction + shared post on regular's profile to cover findUserPosts & usersController formatting
    const cmt = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận trên trang cá nhân' });
    await request(app).put(`/api/posts/${seed.seedPostId}/comments/${cmt.body.data.id}/reaction`).set('Authorization', authHeader('user')).send({ type: 'love' });
    await request(app).put(`/api/posts/${seed.seedPostId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'like' });
    await request(app).post(`/api/posts/${seed.seedPostId}/share`).set('Authorization', authHeader('user')).send({ content: 'Tự chia sẻ' });

    const profilePosts = await request(app)
      .get(`/api/users/${USERS.regular.id}/posts`)
      .set('Authorization', authHeader('user'));
    assert.equal(profilePosts.status, 200);
    assert.ok(profilePosts.body.data.some((p) => (p.comments || []).length >= 1));
    assert.ok(profilePosts.body.data.some((p) => p.originalPost !== null));

    // Admin user management edge cases: self-demote 400, missing user 404, non-boolean verification 400, trust score increase/same, sanction 400/403/ban/unban
    assert.equal((await request(app).patch(`/api/users/${USERS.admin.id}/role`).set('Authorization', authHeader('admin')).send({ role: 'user' })).status, 400);
    assert.equal((await request(app).patch('/api/users/99999999-9999-4999-8999-999999999999/role').set('Authorization', authHeader('admin')).send({ role: 'moderator' })).status, 404);
    assert.equal((await request(app).patch(`/api/users/${USERS.regular.id}/verification`).set('Authorization', authHeader('admin')).send({ isVerified: 'yes' })).status, 400);
    assert.equal((await request(app).patch(`/api/users/${USERS.regular.id}/verification`).set('Authorization', authHeader('admin')).send({ isVerified: false })).status, 200);
    assert.equal((await request(app).patch('/api/users/99999999-9999-4999-8999-999999999999/trust-score').set('Authorization', authHeader('admin')).send({ trustScore: 80 })).status, 404);
    assert.equal((await request(app).patch(`/api/users/${USERS.regular.id}/trust-score`).set('Authorization', authHeader('admin')).send({ trustScore: 70, reason: 'Giảm' })).status, 200);
    assert.equal((await request(app).patch(`/api/users/${USERS.regular.id}/trust-score`).set('Authorization', authHeader('admin')).send({ trustScore: 95, reason: 'Tăng' })).status, 200);
    assert.equal((await request(app).patch(`/api/users/${USERS.regular.id}/trust-score`).set('Authorization', authHeader('admin')).send({ trustScore: 95, reason: 'Giữ nguyên' })).status, 200);

    assert.equal((await request(app).post(`/api/users/${USERS.regular2.id}/sanction`).set('Authorization', authHeader('admin')).send({ action: 'invalid' })).status, 400);
    assert.equal((await request(app).post(`/api/users/${USERS.regular2.id}/sanction`).set('Authorization', authHeader('moderator')).send({ action: 'ban', durationDays: 3 })).status, 403);
    assert.equal((await request(app).post('/api/users/99999999-9999-4999-8999-999999999999/sanction').set('Authorization', authHeader('admin')).send({ action: 'ban' })).status, 404);
    assert.equal((await request(app).post(`/api/users/${USERS.regular2.id}/sanction`).set('Authorization', authHeader('admin')).send({ action: 'ban', durationDays: 3, reason: 'Khóa tạm' })).status, 200);
    assert.equal((await request(app).post(`/api/users/${USERS.regular2.id}/sanction`).set('Authorization', authHeader('admin')).send({ action: 'ban' })).status, 200);
    assert.equal((await request(app).post(`/api/users/${USERS.regular2.id}/sanction`).set('Authorization', authHeader('admin')).send({ action: 'unban' })).status, 200);

    // Promote regular2 to admin -> demote back to user (exercises countAdmins > 1), plus profile viewed by non-owner
    assert.equal((await request(app).patch(`/api/users/${USERS.regular2.id}/role`).set('Authorization', authHeader('admin')).send({ role: 'admin' })).status, 200);
    assert.equal((await request(app).patch(`/api/users/${USERS.regular2.id}/role`).set('Authorization', authHeader('admin')).send({ role: 'user' })).status, 200);

    const otherProfile = await request(app)
      .get(`/api/users/${USERS.regular.id}/profile`)
      .set('Authorization', authHeader('user2'));
    assert.equal(otherProfile.status, 200);
    assert.equal(otherProfile.body.data.email, '');
  });
});
