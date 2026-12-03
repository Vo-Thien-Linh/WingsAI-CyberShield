import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import cloudinary from '../../src/config/cloudinary.js';
import { createUsersController, formatUserProfile, formatFriend } from '../../../services/user-service/src/controllers/usersController.js';
import { createUserRepository } from '../../../services/user-service/src/repositories/userRepository.js';
import { createNotificationsController } from '../../../services/notification-service/src/controllers/notificationsController.js';
import { createNotificationRepository } from '../../../services/notification-service/src/repositories/notificationRepository.js';
import { createStoriesController } from '../../../services/post-service/src/controllers/storiesController.js';
import { createPostsController } from '../../../services/post-service/src/controllers/postsController.js';
import { createPostReactionsController } from '../../../services/post-service/src/controllers/postReactionsController.js';
import { uploadController } from '../../../services/post-service/src/controllers/uploadController.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

function makeMockPool(handler) {
  return { query: async (sql, params = []) => handler(String(sql), params) };
}

describe('UserRepository and UsersController unit tests', () => {
  test('userRepository & usersController cover profile, friends, posts, listUsers, roles, verification, trustScore, sanctions & trustHistory', async () => {
    const sampleUser = {
      id: U1, username: 'alice', email: 'a@b.com', full_name: 'Alice', avatar_url: null, cover_url: null,
      role: 'user', status: 'cooldown', cooldown_until: new Date(Date.now() - 5000).toISOString(),
      is_verified: false, trust_score: 90, show_email: false, show_phone: false, created_at: new Date().toISOString(),
    };
    let findUserRow = sampleUser;
    let adminCount = 2;
    const pool = makeMockPool((sql) => {
      if (sql.includes('SELECT COUNT(*)::int AS count FROM users')) return { rows: [{ count: adminCount }] };
      if (sql.includes('SELECT COUNT(*)::int AS total FROM users')) return { rows: [{ total: 1 }] };
      if (sql.includes('FROM friendships f') && sql.includes('JOIN users u')) return { rows: [{ id: U2, username: 'bob', full_name: 'Bob', avatar_url: null, is_verified: true }] };
      if (sql.includes('FROM posts p') && sql.includes('WHERE p.author_id')) {
        return { rows: [{ id: 10, author_id: U1, content: 'Post', privacy: 'public', ai_status: 'approved', ai_label: 'Normal', original_post_id: 9, orig_id: 9, orig_content: 'Orig', orig_author_id: U2, orig_author_name: 'Bob', created_at: new Date().toISOString(), full_name: 'Alice', username: 'alice' }] };
      }
      if (sql.includes('FROM post_reactions') && sql.includes('GROUP BY')) return { rows: [{ post_id: 10, reaction_type: 'like', count: 1 }] };
      if (sql.includes('FROM post_reactions')) return { rows: [{ post_id: 10, reaction_type: 'like' }] };
      if (sql.includes('FROM comments c')) {
        return { rows: [{ id: 20, post_id: 10, parent_id: null, author_id: U2, content: 'Cmt', is_hidden: false, is_soft_hidden: false, ai_label: 'Normal', ai_status: 'approved', created_at: new Date(Date.now() - 120000).toISOString(), full_name: 'Bob', username: 'bob' }] };
      }
      if (sql.includes('FROM comment_reactions') && sql.includes('GROUP BY')) return { rows: [{ comment_id: 20, reaction_type: 'love', count: 1 }] };
      if (sql.includes('FROM comment_reactions')) return { rows: [{ comment_id: 20, reaction_type: 'love' }] };
      if (sql.includes('FROM saved_posts')) return { rows: [{ post_id: 10 }] };
      if (sql.includes('FROM user_trust_logs')) return { rows: [{ id: 1, change_amount: -5, new_score: 95 }] };
      if (sql.includes('UPDATE users') || sql.includes('INSERT INTO users') || sql.includes('FROM users')) {
        return { rows: findUserRow ? [findUserRow] : [] };
      }
      return { rows: [] };
    });

    const uRepo = createUserRepository({ pool });
    assert.equal((await uRepo.findById(U1)).status, 'active'); // expired cooldown auto-lifted
    assert.ok(await uRepo.ensureUserExists({ id: U1, username: 'alice', fullName: 'Alice' }));
    assert.ok(await uRepo.findProfileById(U1, U2));
    assert.ok(await uRepo.updateProfile(U1, { full_name: 'Alice 2', bio: 'Bio' }));
    assert.equal(await uRepo.updateProfile(U1, {}), null);
    assert.equal((await uRepo.findFriends(U1, 6)).length, 1);
    assert.equal((await uRepo.findUserPosts(U1, U1)).length, 1);
    assert.equal((await uRepo.findAllUsers({ search: 'alice', role: 'user', page: 1, limit: 10 })).total, 1);
    assert.ok(await uRepo.updateUserRole({ targetUserId: U1, newRole: 'moderator', actorId: ADMIN }));
    await assert.rejects(() => uRepo.updateUserRole({ targetUserId: U1, newRole: 'user', actorId: U1 }), { statusCode: 400 });
    findUserRow = { ...sampleUser, role: 'admin' };
    adminCount = 1;
    await assert.rejects(() => uRepo.updateUserRole({ targetUserId: U1, newRole: 'user', actorId: ADMIN }), { statusCode: 400 });
    findUserRow = sampleUser;
    assert.ok(await uRepo.updateVerification({ targetUserId: U1, isVerified: true }));
    assert.ok(await uRepo.updateTrustScore({ targetUserId: U1, trustScore: 80, reason: 'r', actorId: ADMIN }));
    assert.ok(await uRepo.updateTrustScore({ targetUserId: U1, trustScore: 95, reason: 'r', actorId: ADMIN }));
    assert.ok(await uRepo.updateSanctionStatus({ targetUserId: U1, action: 'ban', durationDays: 3, actorId: ADMIN }));
    assert.ok(await uRepo.updateSanctionStatus({ targetUserId: U1, action: 'ban', actorId: ADMIN }));
    assert.ok(await uRepo.updateSanctionStatus({ targetUserId: U1, action: 'unban', actorId: ADMIN }));
    assert.ok(await uRepo.updateSanctionStatus({ targetUserId: U1, action: 'clear_cooldown', actorId: ADMIN }));
    await assert.rejects(() => uRepo.updateSanctionStatus({ targetUserId: U1, action: 'bad', actorId: ADMIN }), { statusCode: 400 });

    assert.equal(formatUserProfile(null), null);
    assert.equal(formatUserProfile(sampleUser, { viewerId: U2 }).email, '');
    assert.equal(formatFriend({ id: U2, username: 'bob', full_name: 'Bob' }).name, 'Bob');

    const uCtrl = createUsersController({ userRepository: uRepo, pool });
    const reqAdmin = { user: { id: ADMIN, role: 'admin' }, params: { userId: U1 }, query: {}, body: {} };
    let res = makeRes();
    await uCtrl.listUsers(reqAdmin, res, () => {});
    assert.equal(res.body.success, true);

    res = makeRes();
    await uCtrl.updateRole({ ...reqAdmin, body: { role: '' } }, res, () => {});
    assert.equal(res.statusCode, 400);
    res = makeRes();
    await uCtrl.updateRole({ ...reqAdmin, body: { role: 'moderator' } }, res, () => {});
    assert.equal(res.body.success, true);

    res = makeRes();
    await uCtrl.updateVerification({ ...reqAdmin, body: { isVerified: 'no' } }, res, () => {});
    assert.equal(res.statusCode, 400);
    res = makeRes();
    await uCtrl.updateVerification({ ...reqAdmin, body: { isVerified: true } }, res, () => {});
    assert.equal(res.body.success, true);

    res = makeRes();
    await uCtrl.updateTrustScore({ ...reqAdmin, body: { trustScore: 150 } }, res, () => {});
    assert.equal(res.statusCode, 400);
    res = makeRes();
    await uCtrl.updateTrustScore({ ...reqAdmin, body: { trustScore: 85, reason: 'ok' } }, res, () => {});
    assert.equal(res.body.success, true);

    res = makeRes();
    await uCtrl.updateSanction({ ...reqAdmin, body: { action: 'bad' } }, res, () => {});
    assert.equal(res.statusCode, 400);
    res = makeRes();
    await uCtrl.updateSanction({ ...reqAdmin, user: { id: U2, role: 'moderator' }, body: { action: 'ban' } }, res, () => {});
    assert.equal(res.statusCode, 403);
    for (const body of [{ action: 'ban', durationDays: 2 }, { action: 'ban' }, { action: 'unban' }, { action: 'clear_cooldown' }]) {
      res = makeRes();
      await uCtrl.updateSanction({ ...reqAdmin, body }, res, () => {});
      assert.equal(res.body.success, true);
    }

    res = makeRes();
    await uCtrl.getProfile(reqAdmin, res, () => {});
    assert.equal(res.body.success, true);
    res = makeRes();
    await uCtrl.updateProfile({ ...reqAdmin, user: { id: U2 } }, res, () => {});
    assert.equal(res.statusCode, 403);
    res = makeRes();
    await uCtrl.updateProfile({ ...reqAdmin, user: { id: U1 }, body: { full_name: 'A' } }, res, () => {});
    assert.equal(res.statusCode, 400);
    res = makeRes();
    await uCtrl.updateProfile({ ...reqAdmin, user: { id: U1 }, body: { full_name: 'Nguyễn Minh' } }, res, () => {});
    assert.equal(res.body.success, true);

    res = makeRes();
    await uCtrl.getFriends(reqAdmin, res, () => {});
    assert.equal(res.body.data.length, 1);
    res = makeRes();
    await uCtrl.getUserPosts(reqAdmin, res, () => {});
    assert.equal(res.body.data.length, 1);
    res = makeRes();
    await uCtrl.getTrustHistory({ ...reqAdmin, user: { id: U2, role: 'user' } }, res, () => {});
    assert.equal(res.statusCode, 403);
    res = makeRes();
    await uCtrl.getTrustHistory(reqAdmin, res, () => {});
    assert.equal(res.body.success, true);
  });

});
