import { loadTestEnv } from './testEnv.js';
import { resetAllPostGuardStores } from '../../src/utils/postGroup3Guards.js';

// Force process.env.DATABASE_URL to safe local *_test URL BEFORE importing db.js
export const TEST_DB_URL = loadTestEnv();

const { default: pool } = await import('../../src/config/db.js');
export { pool };

export const USERS = {
  regular: {
    id: '11111111-1111-4111-8111-111111111111',
    username: 'test_regular',
    email: 'regular@wings.test',
    full_name: 'Nguyen Regular',
    avatar_url: 'https://cdn.wings.test/avatars/regular.png',
    role: 'user',
    status: 'active',
    trust_score: 100,
  },
  regular2: {
    id: '22222222-2222-4222-8222-222222222222',
    username: 'test_regular2',
    email: 'regular2@wings.test',
    full_name: 'Tran Member',
    avatar_url: 'https://cdn.wings.test/avatars/regular2.png',
    role: 'user',
    status: 'active',
    trust_score: 100,
  },
  moderator: {
    id: '33333333-3333-4333-8333-333333333333',
    username: 'test_moderator',
    email: 'mod@wings.test',
    full_name: 'Le Moderator',
    avatar_url: 'https://cdn.wings.test/avatars/mod.png',
    role: 'moderator',
    status: 'active',
    trust_score: 100,
  },
  admin: {
    id: '44444444-4444-4444-8444-444444444444',
    username: 'test_admin',
    email: 'admin@wings.test',
    full_name: 'Pham Admin',
    avatar_url: 'https://cdn.wings.test/avatars/admin.png',
    role: 'admin',
    status: 'active',
    trust_score: 100,
  },
  bannedPerm: {
    id: '55555555-5555-4555-8555-555555555555',
    username: 'test_banned_perm',
    email: 'banned_perm@wings.test',
    full_name: 'Banned Permanently',
    avatar_url: null,
    role: 'user',
    status: 'banned',
    banned_until: null,
    ban_reason: 'Vi phạm nghiêm trọng',
    trust_score: 10,
  },
  bannedTemp: {
    id: '66666666-6666-4666-8666-666666666666',
    username: 'test_banned_temp',
    email: 'banned_temp@wings.test',
    full_name: 'Banned Temporarily',
    avatar_url: null,
    role: 'user',
    status: 'banned',
    banned_until: () => new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    ban_reason: 'Spam liên tiếp',
    trust_score: 25,
  },
  bannedExpired: {
    id: '77777777-7777-4777-8777-777777777777',
    username: 'test_banned_expired',
    email: 'banned_expired@wings.test',
    full_name: 'Expired Ban User',
    avatar_url: null,
    role: 'user',
    status: 'banned',
    banned_until: () => new Date(Date.now() - 60 * 1000).toISOString(),
    ban_reason: 'Đã hết hạn khóa',
    trust_score: 60,
  },
  cooldown: {
    id: '88888888-8888-4888-8888-888888888888',
    username: 'test_cooldown',
    email: 'cooldown@wings.test',
    full_name: 'Cooldown User',
    avatar_url: null,
    role: 'user',
    status: 'cooldown',
    cooldown_until: () => new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    trust_score: 20,
  },
};

let cachedTableList = null;

async function getPublicBaseTables() {
  if (cachedTableList) return cachedTableList;
  const res = await pool.query(`
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
    ORDER BY tablename
  `);
  cachedTableList = res.rows.map((r) => `"public"."${r.tablename.replaceAll('"', '""')}"`);
  return cachedTableList;
}

/**
 * Truncates all public tables with RESTART IDENTITY CASCADE and seeds minimal deterministic fixtures.
 */
export async function resetDb() {
  resetAllPostGuardStores();
  const tables = await getPublicBaseTables();
  if (tables.length > 0) {
    await pool.query(`TRUNCATE TABLE ${tables.join(', ')} RESTART IDENTITY CASCADE`);
  }

  for (const user of Object.values(USERS)) {
    const bannedUntil = typeof user.banned_until === 'function' ? user.banned_until() : (user.banned_until ?? null);
    const cooldownUntil = typeof user.cooldown_until === 'function' ? user.cooldown_until() : (user.cooldown_until ?? null);
    await pool.query(
      `INSERT INTO users (
         id, username, email, password_hash, full_name, avatar_url,
         role, status, trust_score, banned_until, ban_reason, cooldown_until, is_verified
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        user.id,
        user.username,
        user.email,
        '$2a$10$integrationtestdummyhashonly000000000000000000000000',
        user.full_name,
        user.avatar_url,
        user.role,
        user.status,
        user.trust_score,
        bannedUntil,
        user.ban_reason ?? null,
        cooldownUntil,
        user.role === 'admin',
      ]
    );
  }

  // Seed 1 baseline public approved post owned by USERS.regular
  const postRes = await pool.query(
    `INSERT INTO posts (author_id, content, privacy, ai_label, ai_status)
     VALUES ($1, $2, 'public', 'Normal', 'approved')
     RETURNING id`,
    [USERS.regular.id, 'Bài viết mẫu khởi tạo #wings #welcome']
  );
  const seedPostId = postRes.rows[0].id;

  // Seed 1 baseline public community group owned by USERS.regular
  const groupRes = await pool.query(
    `INSERT INTO community_groups (name, description, privacy, is_discoverable, post_approval_mode, created_by)
     VALUES ($1, $2, 'public', TRUE, 'manual', $3)
     RETURNING id`,
    ['Nhóm Cộng Đồng Mẫu', 'Nhóm kiểm thử tích hợp', USERS.regular.id]
  );
  const seedGroupId = groupRes.rows[0].id;

  await pool.query(
    `INSERT INTO community_group_members (group_id, user_id, role, status)
     VALUES ($1, $2, 'owner', 'active')`,
    [seedGroupId, USERS.regular.id]
  );

  return {
    users: USERS,
    seedPostId,
    seedGroupId,
  };
}
