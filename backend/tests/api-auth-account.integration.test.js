import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createUsersRouter } from '../src/routes/usersRouter.js';

const TEST_JWT_SECRET = 'integration-test-jwt-secret-key-at-least-32-chars';

test('API Integration (1. Auth & Account): JWT Verification, Profile Privacy Masking, Update Profile & Admin Account Sanctions', async () => {
  const prevSecret = process.env.JWT_SECRET_KEY;
  process.env.JWT_SECRET_KEY = TEST_JWT_SECRET;

  const ownerId = '11111111-1111-4111-a111-111111111111';
  const strangerId = '22222222-2222-4222-a222-222222222222';
  const adminId = '99999999-9999-4999-a999-999999999999';

  const mockUsers = {
    [ownerId]: {
      id: ownerId,
      username: 'linh.user',
      full_name: 'Võ Thiện Linh',
      email: 'linh@wings.vn',
      phone: '0912345678',
      role: 'user',
      status: 'active',
      is_verified: false,
      bio: 'Sinh viên CNTT',
      location: 'TP.HCM',
      show_email: false,
      show_phone: false,
      trust_score: 95,
      posts_count: 3,
      friends_count: 5,
    },
    [strangerId]: {
      id: strangerId,
      username: 'trang.user',
      full_name: 'Lê Thu Trang',
      email: 'trang@wings.vn',
      phone: '0987654321',
      role: 'user',
      status: 'active',
      is_verified: true,
      trust_score: 100,
    },
    [adminId]: {
      id: adminId,
      username: 'admin.system',
      full_name: 'Quản Trị Viên',
      email: 'admin@wings.vn',
      phone: '0909999999',
      role: 'admin',
      status: 'active',
      is_verified: true,
      trust_score: 100,
    },
  };

  const roleAuditLogs = [];

  const mockPool = {
    async query(sql, params = []) {
      // 1. Truy vấn thông tin profile chi tiết
      if (/FROM users u[\s\S]*LEFT JOIN user_settings us/i.test(sql)) {
        const u = mockUsers[params[0]];
        return { rows: u ? [{ ...u }] : [] };
      }

      // 2. Truy vấn user theo id trong auth middleware / repository
      if (/FROM users\s+WHERE id = \$1/i.test(sql)) {
        const u = mockUsers[params[0]];
        return { rows: u ? [{ ...u }] : [] };
      }

      // 3. Cập nhật thông tin hồ sơ cá nhân (PATCH /api/users/:userId/profile)
      if (/UPDATE users[\s\S]*SET[\s\S]*WHERE id =/i.test(sql) && !/SET role =/i.test(sql) && !/SET status =/i.test(sql) && !/SET is_verified =/i.test(sql)) {
        const targetId = params[params.length - 1];
        const u = mockUsers[targetId];
        if (!u) return { rows: [] };
        if (/full_name =/i.test(sql)) u.full_name = params[0];
        if (/bio =/i.test(sql)) u.bio = params[1] ?? u.bio;
        if (/location =/i.test(sql)) u.location = params[2] ?? u.location;
        return { rows: [{ ...u }] };
      }

      // 4. Đếm số lượng admin active
      if (/SELECT COUNT\(\*\)::int AS count FROM users WHERE LOWER\(role\) = 'admin'/i.test(sql)) {
        const count = Object.values(mockUsers).filter(
          (u) => u.role.toLowerCase() === 'admin' && u.status === 'active'
        ).length;
        return { rows: [{ count }] };
      }

      // 5. Cập nhật vai trò (PATCH /api/users/:userId/role)
      if (/UPDATE users[\s\S]*SET role = \$1/i.test(sql)) {
        const [newRole, targetId] = params;
        const u = mockUsers[targetId];
        if (!u) return { rows: [] };
        u.role = newRole;
        return { rows: [{ ...u }] };
      }

      // 6. Ghi log thay đổi vai trò
      if (/INSERT INTO role_audit_logs/i.test(sql)) {
        roleAuditLogs.push({
          actorId: params[0],
          targetUserId: params[1],
          oldRole: params[2],
          newRole: params[3],
        });
        return { rows: [] };
      }

      // 7. Cập nhật trạng thái xử phạt (POST /api/users/:userId/sanction)
      if (/UPDATE users[\s\S]*SET status = \$1, banned_until = \$2/i.test(sql)) {
        const [status, bannedUntil, banReason, cooldownUntil, cooldownReason, cooldownViolationText, targetId] = params;
        const u = mockUsers[targetId];
        if (!u) return { rows: [] };
        u.status = status;
        u.banned_until = bannedUntil;
        u.ban_reason = banReason;
        u.cooldown_until = cooldownUntil;
        u.cooldown_reason = cooldownReason;
        u.cooldown_violation_text = cooldownViolationText;
        return { rows: [{ ...u }] };
      }

      return { rows: [] };
    },
  };

  const app = express();
  app.use(express.json());
  app.use('/api/users', createUsersRouter({ pool: mockPool }));
  app.use((err, _req, res, _next) => {
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Lỗi hệ thống',
    });
  });

  const server = app.listen(0);
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/users`;

  const ownerJwt = jwt.sign(
    { sub: ownerId, email: 'linh@wings.vn', role: 'USER' },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );
  const strangerJwt = jwt.sign(
    { sub: strangerId, email: 'trang@wings.vn', role: 'USER' },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );
  const adminJwt = jwt.sign(
    { sub: adminId, email: 'admin@wings.vn', role: 'ADMIN' },
    TEST_JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );

  try {
    // 1. Người lạ xem trang cá nhân của Owner khi show_email=false, show_phone=false -> Phải ẩn email & SĐT
    const resStrangerView = await fetch(`${baseUrl}/${ownerId}/profile`, {
      headers: { Authorization: `Bearer ${strangerJwt}` },
    });
    assert.equal(resStrangerView.status, 200);
    const strangerViewBody = await resStrangerView.json();
    assert.equal(strangerViewBody.success, true);
    assert.equal(strangerViewBody.data.email, '', 'Email phải được ẩn đối với người lạ khi show_email = false');
    assert.equal(strangerViewBody.data.phone, '', 'Số điện thoại phải được ẩn đối với người lạ khi show_phone = false');

    // 2. Chính chủ xem trang cá nhân của mình -> Hiển thị đầy đủ email & SĐT
    const resOwnerView = await fetch(`${baseUrl}/${ownerId}/profile`, {
      headers: { Authorization: `Bearer ${ownerJwt}` },
    });
    assert.equal(resOwnerView.status, 200);
    const ownerViewBody = await resOwnerView.json();
    assert.equal(ownerViewBody.data.email, 'linh@wings.vn');
    assert.equal(ownerViewBody.data.phone, '0912345678');

    // 3. Người lạ cố tình chỉnh sửa hồ sơ của Owner -> 403 Forbidden
    const resStrangerEdit = await fetch(`${baseUrl}/${ownerId}/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${strangerJwt}`,
      },
      body: JSON.stringify({ full_name: 'Tên Bị Hack' }),
    });
    assert.equal(resStrangerEdit.status, 403);

    // 4a. Chính chủ cập nhật họ tên chứa ký tự đặc biệt/số không hợp lệ -> 400 Bad Request
    const resInvalidName = await fetch(`${baseUrl}/${ownerId}/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerJwt}`,
      },
      body: JSON.stringify({
        full_name: 'Võ Thiện Linh (123)',
      }),
    });
    assert.equal(resInvalidName.status, 400);

    // 4b. Chính chủ cập nhật hồ sơ hợp lệ -> 200 OK
    const resOwnerEdit = await fetch(`${baseUrl}/${ownerId}/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerJwt}`,
      },
      body: JSON.stringify({
        full_name: 'Võ Thiện Linh Mới',
        bio: 'Kỹ sư Phần mềm & Bảo mật AI',
        location: 'Hà Nội',
      }),
    });
    assert.equal(resOwnerEdit.status, 200);
    const ownerEditBody = await resOwnerEdit.json();
    assert.equal(ownerEditBody.success, true);
    assert.equal(ownerEditBody.data.full_name, 'Võ Thiện Linh Mới');
    assert.equal(ownerEditBody.data.bio, 'Kỹ sư Phần mềm & Bảo mật AI');

    // 5. Token JWT không hợp lệ -> 401 Unauthorized
    const resInvalidJwt = await fetch(`${baseUrl}/${ownerId}/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.jwt.token',
      },
      body: JSON.stringify({ bio: 'Test' }),
    });
    assert.equal(resInvalidJwt.status, 401);

    // 6. Admin nâng quyền người dùng lên moderator -> Ghi vào role_audit_logs
    const resRoleUpdate = await fetch(`${baseUrl}/${strangerId}/role`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJwt}`,
      },
      body: JSON.stringify({ role: 'moderator' }),
    });
    assert.equal(resRoleUpdate.status, 200);
    assert.equal(roleAuditLogs.length, 1);
    assert.equal(roleAuditLogs[0].newRole, 'moderator');

    // 7. Admin khóa tài khoản (Ban) -> Tài khoản bị khóa không thể gọi API cần xác thực (403)
    const resBan = await fetch(`${baseUrl}/${ownerId}/sanction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJwt}`,
      },
      body: JSON.stringify({
        action: 'ban',
        durationDays: 3,
        reason: 'Tái phạm quy tắc ứng xử',
      }),
    });
    assert.equal(resBan.status, 200);

    const resBannedAttempt = await fetch(`${baseUrl}/${ownerId}/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerJwt}`,
      },
      body: JSON.stringify({ bio: 'Cố gắng sửa khi bị ban' }),
    });
    assert.equal(resBannedAttempt.status, 403);
    const bannedBody = await resBannedAttempt.json();
    assert.match(bannedBody.message, /tạm thời bị khóa/i);

    // 8. Admin mở khóa tài khoản (Unban) -> Người dùng hoạt động trở lại bình thường
    const resUnban = await fetch(`${baseUrl}/${ownerId}/sanction`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminJwt}`,
      },
      body: JSON.stringify({ action: 'unban' }),
    });
    assert.equal(resUnban.status, 200);
    assert.equal(mockUsers[ownerId].status, 'active');
  } finally {
    server.close();
    if (prevSecret === undefined) {
      delete process.env.JWT_SECRET_KEY;
    } else {
      process.env.JWT_SECRET_KEY = prevSecret;
    }
  }
});
