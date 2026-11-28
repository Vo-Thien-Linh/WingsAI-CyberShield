import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createUsersRouter } from '../src/routes/usersRouter.js';
import { findRouteTarget } from '../../gateway/src/routeMatcher.js';

test('API Integration (2. Friend & Search): User Friends Endpoint, Admin User Search/Filter & Gateway Route Matching', async () => {
  const aliceId = '11111111-1111-4111-a111-111111111111';
  const bobId = '22222222-2222-4222-a222-222222222222';
  const charlieId = '33333333-3333-4333-a333-333333333333';
  const adminId = '99999999-9999-4999-a999-999999999999';

  const allUsers = [
    {
      id: aliceId,
      username: 'alice_nguyen',
      full_name: 'Alice Nguyễn',
      email: 'alice@wings.vn',
      phone: '0911111111',
      avatar_url: 'https://example.com/alice.jpg',
      role: 'user',
      status: 'active',
      is_verified: true,
      bio: 'AI Researcher',
      location: 'TP.HCM',
      trust_score: 100,
      created_at: new Date().toISOString(),
    },
    {
      id: bobId,
      username: 'bob_tran',
      full_name: 'Bob Trần',
      email: 'bob@wings.vn',
      phone: '0922222222',
      avatar_url: 'https://example.com/bob.jpg',
      role: 'user',
      status: 'active',
      is_verified: false,
      bio: 'Backend Developer',
      location: 'Đà Nẵng',
      trust_score: 90,
      created_at: new Date().toISOString(),
    },
    {
      id: charlieId,
      username: 'charlie_mod',
      full_name: 'Charlie Lê',
      email: 'charlie@wings.vn',
      phone: '0933333333',
      avatar_url: 'https://example.com/charlie.jpg',
      role: 'moderator',
      status: 'active',
      is_verified: true,
      bio: 'Kiểm duyệt viên',
      location: 'Hà Nội',
      trust_score: 100,
      created_at: new Date().toISOString(),
    },
    {
      id: adminId,
      username: 'wings_admin',
      full_name: 'Quản Trị Viên',
      email: 'admin@wings.vn',
      phone: '0999999999',
      avatar_url: null,
      role: 'admin',
      status: 'active',
      is_verified: true,
      bio: 'System Admin',
      location: 'TP.HCM',
      trust_score: 100,
      created_at: new Date().toISOString(),
    },
  ];

  // Quan hệ bạn bè đã chấp nhận của Alice: Bob và Charlie
  const aliceFriends = [allUsers[1], allUsers[2]];

  const mockPool = {
    async query(sql, params = []) {
      // 1. Tìm user theo ID
      if (/FROM users\s+WHERE id = \$1/i.test(sql)) {
        const found = allUsers.find((u) => u.id === params[0]);
        return { rows: found ? [{ ...found }] : [] };
      }

      // 2. Lấy danh sách bạn bè của userId (GET /api/users/:userId/friends)
      if (/FROM friendships f[\s\S]*JOIN users u/i.test(sql)) {
        const [targetUserId, limit] = params;
        if (targetUserId === aliceId) {
          return { rows: aliceFriends.slice(0, Number(limit) || 6) };
        }
        return { rows: [] };
      }

      // 3. Đếm tổng số người dùng theo bộ lọc tìm kiếm (GET /api/users?search=...&role=...)
      if (/SELECT COUNT\(\*\)::int AS total FROM users/i.test(sql)) {
        const filtered = filterMockUsers(allUsers, sql, params);
        return { rows: [{ total: filtered.length }] };
      }

      // 4. Lấy danh sách người dùng theo bộ lọc tìm kiếm và phân trang
      if (/SELECT id, username, email, full_name[\s\S]*FROM users/i.test(sql)) {
        const filterParams = params.slice(0, params.length - 2);
        const limit = Number(params[params.length - 2]) || 10;
        const offset = Number(params[params.length - 1]) || 0;
        const filtered = filterMockUsers(allUsers, sql, filterParams);
        return { rows: filtered.slice(offset, offset + limit) };
      }

      return { rows: [] };
    },
  };

  function filterMockUsers(users, sql, params) {
    let result = [...users];
    let idx = 0;
    if (/LIKE \$1/i.test(sql)) {
      const term = String(params[idx] || '').replace(/%/g, '').toLowerCase();
      idx++;
      result = result.filter(
        (u) =>
          u.username.toLowerCase().includes(term) ||
          u.full_name.toLowerCase().includes(term) ||
          u.email.toLowerCase().includes(term) ||
          u.phone.toLowerCase().includes(term)
      );
    }
    if (/LOWER\(role\) =/i.test(sql)) {
      const roleTerm = String(params[idx] || '').toLowerCase();
      result = result.filter((u) => u.role.toLowerCase() === roleTerm);
    }
    return result;
  }

  const app = express();
  app.use(express.json());
  app.use('/api/users', createUsersRouter({ pool: mockPool }));

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/users`;

  try {
    // 1. Lấy danh sách bạn bè của Alice qua GET /api/users/:userId/friends
    const resFriends = await fetch(`${baseUrl}/${aliceId}/friends?limit=10`);
    assert.equal(resFriends.status, 200);
    const friendsBody = await resFriends.json();
    assert.equal(friendsBody.success, true);
    assert.equal(friendsBody.data.length, 2);
    assert.equal(friendsBody.data[0].id, bobId);
    assert.equal(friendsBody.data[0].name, 'Bob Trần');
    assert.equal(friendsBody.data[1].id, charlieId);

    // Kiểm tra tham số giới hạn số lượng bạn bè (limit=1)
    const resFriendsLimit = await fetch(`${baseUrl}/${aliceId}/friends?limit=1`);
    const limitBody = await resFriendsLimit.json();
    assert.equal(limitBody.data.length, 1);

    // 2. Tìm kiếm người dùng theo từ khóa qua GET /api/users?search=bob
    const resSearchByKeyword = await fetch(`${baseUrl}?search=bob`, {
      headers: { 'x-user-id': adminId },
    });
    assert.equal(resSearchByKeyword.status, 200);
    const searchBody = await resSearchByKeyword.json();
    assert.equal(searchBody.success, true);
    assert.equal(searchBody.data.length, 1);
    assert.equal(searchBody.data[0].username, 'bob_tran');
    assert.equal(searchBody.pagination.total, 1);

    // 3. Lọc người dùng theo vai trò (role=moderator)
    const resFilterByRole = await fetch(`${baseUrl}?role=moderator`, {
      headers: { 'x-user-id': adminId },
    });
    assert.equal(resFilterByRole.status, 200);
    const roleBody = await resFilterByRole.json();
    assert.equal(roleBody.data.length, 1);
    assert.equal(roleBody.data[0].id, charlieId);

    // 4. Người dùng thường không được phép truy cập danh sách quản trị toàn hệ thống -> 403 Forbidden
    const resForbiddenList = await fetch(`${baseUrl}?search=alice`, {
      headers: { 'x-user-id': aliceId },
    });
    assert.equal(resForbiddenList.status, 403);

    // 5. Xác minh định tuyến API Gateway cho cả 2 phân hệ (Auth & Account, Friend & Search)
    const routeTable = [
      { prefix: '/api/auth', target: 'http://127.0.0.1:8000' },
      { prefix: '/api/settings', target: 'http://127.0.0.1:8000' },
      { prefix: '/api/friends', target: 'http://127.0.0.1:8000' },
      { prefix: '/api/search', target: 'http://127.0.0.1:8000' },
      { prefix: '/api/users', target: 'http://127.0.0.1:5001' },
    ];

    assert.equal(findRouteTarget('/api/auth/login', routeTable)?.target, 'http://127.0.0.1:8000');
    assert.equal(findRouteTarget('/api/settings/profile', routeTable)?.target, 'http://127.0.0.1:8000');
    assert.equal(findRouteTarget('/api/friends/suggestions?limit=10', routeTable)?.target, 'http://127.0.0.1:8000');
    assert.equal(findRouteTarget('/api/search?q=wings&type=all', routeTable)?.target, 'http://127.0.0.1:8000');
    assert.equal(findRouteTarget(`/api/users/${aliceId}/friends`, routeTable)?.target, 'http://127.0.0.1:5001');
  } finally {
    server.close();
  }
});
