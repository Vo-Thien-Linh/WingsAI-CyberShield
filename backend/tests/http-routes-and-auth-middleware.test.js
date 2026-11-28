import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { createReportsRouter } from '../src/routes/reportsRouter.js';
import { createAppealsRouter } from '../src/routes/appealsRouter.js';
import { createAdminRouter } from '../src/routes/adminRouter.js';

const TEST_JWT_SECRET = 'unit-test-jwt-secret-key-for-wings-social-2026-secure';

const USERS = {
  '11111111-1111-4111-8111-111111111111': {
    id: '11111111-1111-4111-8111-111111111111',
    full_name: 'Regular User',
    avatar_url: '/user.png',
    role: 'USER',
    status: 'active',
  },
  '22222222-2222-4222-8222-222222222222': {
    id: '22222222-2222-4222-8222-222222222222',
    full_name: 'Moderator Lan',
    avatar_url: '/mod.png',
    role: 'moderator',
    status: 'active',
  },
  '33333333-3333-4333-8333-333333333333': {
    id: '33333333-3333-4333-8333-333333333333',
    full_name: 'Admin Minh',
    avatar_url: '/admin.png',
    role: 'admin',
    status: 'active',
  },
  '44444444-4444-4444-8444-444444444444': {
    id: '44444444-4444-4444-8444-444444444444',
    full_name: 'Perm Banned',
    avatar_url: null,
    role: 'user',
    status: 'banned',
    banned_until: null,
    ban_reason: 'Vi phạm nghiêm trọng',
  },
  '55555555-5555-4555-8555-555555555555': {
    id: '55555555-5555-4555-8555-555555555555',
    full_name: 'Temp Banned',
    avatar_url: null,
    role: 'user',
    status: 'banned',
    banned_until: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    ban_reason: 'Spam liên tiếp',
  },
  '66666666-6666-4666-8666-666666666666': {
    id: '66666666-6666-4666-8666-666666666666',
    full_name: 'Expired Ban User',
    avatar_url: null,
    role: 'user',
    status: 'banned',
    banned_until: new Date(Date.now() - 60 * 1000).toISOString(),
    ban_reason: 'Hết hạn phạt',
  },
};

function signToken(sub, { expiresIn = '1h', secret = TEST_JWT_SECRET } = {}) {
  return jwt.sign({ sub }, secret, { algorithm: 'HS256', expiresIn });
}

describe('Express HTTP Routes & Auth/RBAC Middleware', () => {
  let server;
  let baseUrl;
  let savedJwtSecret;
  let savedNodeEnv;
  const userLookupCounts = new Map();

  before(async () => {
    savedJwtSecret = process.env.JWT_SECRET_KEY;
    savedNodeEnv = process.env.NODE_ENV;
    process.env.JWT_SECRET_KEY = TEST_JWT_SECRET;
    process.env.NODE_ENV = 'production';

    const userRepository = {
      async findById(id) {
        userLookupCounts.set(id, (userLookupCounts.get(id) || 0) + 1);
        const found = USERS[id];
        return found ? { ...found } : null;
      },
      async ensureUserExists() {
        return null;
      },
    };

    const mockPool = {
      async query(sql) {
        if (/FROM\s+ai_override_logs/i.test(sql)) {
          return {
            rows: [
              {
                id: 1,
                raw_text: 'Câu bị gắn nhãn nhầm',
                original_ai_label: 'Toxic',
                corrected_label: 'Normal',
                content_type: 'post',
                override_reason: 'Kiểm tra thủ công',
                admin_name: 'Moderator Lan',
                created_at: '2026-11-28T08:00:00.000Z',
              },
            ],
          };
        }
        return { rows: [] };
      },
    };

    const mockPostRepository = {
      pool: mockPool,
      async findById(postId) {
        if (postId === 'post-own') {
          return { id: 'post-own', author_id: '11111111-1111-4111-8111-111111111111' };
        }
        if (postId === 'post-other') {
          return { id: 'post-other', author_id: '22222222-2222-4222-8222-222222222222' };
        }
        return null;
      },
    };

    const app = express();
    app.use(express.json());

    const { requireAuth, optionalAuth, requireRole } = createAuthMiddleware({ userRepository });
    app.get('/test/protected', requireAuth, (req, res) => {
      res.json({ success: true, user: req.user });
    });
    app.get('/test/optional', optionalAuth, (req, res) => {
      res.json({ success: true, user: req.user });
    });
    app.get('/test/mod-only', requireRole('moderator'), (req, res) => {
      res.json({ success: true, role: req.user.role });
    });

    app.use('/api/reports', createReportsRouter({ pool: mockPool, userRepository, postRepository: mockPostRepository }));
    app.use('/api/appeals', createAppealsRouter({ pool: mockPool, userRepository }));
    app.use('/api/admin', createAdminRouter({ pool: mockPool, userRepository }));

    // Mirror production centralized error handler from backend/server.js
    app.use((err, _req, res, _next) => {
      res.status(err.statusCode || 500).json({
        success: false,
        code: err.code,
        message: err.statusCode ? err.message : 'Đã có lỗi hệ thống',
      });
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (savedJwtSecret === undefined) delete process.env.JWT_SECRET_KEY;
    else process.env.JWT_SECRET_KEY = savedJwtSecret;
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
  });

  describe('JWT Auth & Ban Enforcement Middleware', () => {
    test('rejects unauthenticated request on protected route with 401', async () => {
      const res = await fetch(`${baseUrl}/test/protected`);
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.success, false);
    });

    test('rejects malformed, wrong-signature, and expired Bearer tokens with 401', async () => {
      const badHeaders = [
        'Basic abc123',
        'Bearer ',
        `Bearer ${signToken('11111111-1111-4111-8111-111111111111', { secret: 'wrong-secret-key-at-least-32-chars-long' })}`,
        `Bearer ${signToken('11111111-1111-4111-8111-111111111111', { expiresIn: '-10s' })}`,
      ];

      for (const authorization of badHeaders) {
        const res = await fetch(`${baseUrl}/test/protected`, { headers: { authorization } });
        assert.equal(res.status, 401, `Expected 401 for header: ${authorization.slice(0, 20)}`);
      }
    });

    test('rejects x-user-id header spoofing in production mode without Bearer JWT', async () => {
      const res = await fetch(`${baseUrl}/test/protected`, {
        headers: { 'x-user-id': '33333333-3333-4333-8333-333333333333' },
      });
      assert.equal(res.status, 401);
    });

    test('authenticates valid Bearer JWT and normalizes user role to lowercase', async () => {
      const token = signToken('11111111-1111-4111-8111-111111111111');
      const res = await fetch(`${baseUrl}/test/protected`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.user.id, '11111111-1111-4111-8111-111111111111');
      assert.equal(body.user.role, 'user');
    });

    test('blocks permanently banned user with 403 and reason', async () => {
      const token = signToken('44444444-4444-4444-8444-444444444444');
      const res = await fetch(`${baseUrl}/test/protected`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const body = await res.json();

      assert.equal(res.status, 403);
      assert.match(body.message, /khóa vĩnh viễn/i);
      assert.match(body.message, /Vi phạm nghiêm trọng/i);
    });

    test('blocks temporarily banned user with 403 and remaining duration', async () => {
      const token = signToken('55555555-5555-4555-8555-555555555555');
      const res = await fetch(`${baseUrl}/test/protected`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const body = await res.json();

      assert.equal(res.status, 403);
      assert.match(body.message, /tạm thời bị khóa/i);
      assert.match(body.message, /Spam liên tiếp/i);
    });

    test('allows user whose temporary ban has expired and resets status to active', async () => {
      const token = signToken('66666666-6666-4666-8666-666666666666');
      const res = await fetch(`${baseUrl}/test/protected`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.user.status, 'active');
      assert.equal(body.user.banned_until, null);
    });

    test('optionalAuth allows anonymous visitor but still rejects tampered Bearer token with 401', async () => {
      const anonRes = await fetch(`${baseUrl}/test/optional`);
      const anonBody = await anonRes.json();
      assert.equal(anonRes.status, 200);
      assert.equal(anonBody.user, null);

      const tamperedRes = await fetch(`${baseUrl}/test/optional`, {
        headers: { authorization: 'Bearer invalid.jwt.token' },
      });
      assert.equal(tamperedRes.status, 401);
    });

    test('requireRole enforces RBAC and re-reads fresh role from repository', async () => {
      const userToken = signToken('11111111-1111-4111-8111-111111111111');
      const modToken = signToken('22222222-2222-4222-8222-222222222222');
      const adminToken = signToken('33333333-3333-4333-8333-333333333333');

      const userRes = await fetch(`${baseUrl}/test/mod-only`, {
        headers: { authorization: `Bearer ${userToken}` },
      });
      assert.equal(userRes.status, 403);

      const beforeCount = userLookupCounts.get('22222222-2222-4222-8222-222222222222') || 0;
      const modRes = await fetch(`${baseUrl}/test/mod-only`, {
        headers: { authorization: `Bearer ${modToken}` },
      });
      assert.equal(modRes.status, 200);
      const afterCount = userLookupCounts.get('22222222-2222-4222-8222-222222222222') || 0;
      assert.ok(afterCount - beforeCount >= 2, 'requireRole phải đọc lại role mới nhất từ repository');

      const adminRes = await fetch(`${baseUrl}/test/mod-only`, {
        headers: { authorization: `Bearer ${adminToken}` },
      });
      assert.equal(adminRes.status, 200);
    });
  });

  describe('Real Express Routers (/api/reports, /api/appeals, /api/admin)', () => {
    test('GET /api/admin/stats rejects anonymous (401), user (403), and moderator (403)', async () => {
      const userToken = signToken('11111111-1111-4111-8111-111111111111');
      const modToken = signToken('22222222-2222-4222-8222-222222222222');

      const r401 = await fetch(`${baseUrl}/api/admin/stats`);
      assert.equal(r401.status, 401);

      const rUser403 = await fetch(`${baseUrl}/api/admin/stats`, {
        headers: { authorization: `Bearer ${userToken}` },
      });
      assert.equal(rUser403.status, 403);

      const rMod403 = await fetch(`${baseUrl}/api/admin/stats`, {
        headers: { authorization: `Bearer ${modToken}` },
      });
      assert.equal(rMod403.status, 403);
    });

    test('GET /api/admin/ai-overrides/export enforces moderator role and streams UTF-8 BOM CSV', async () => {
      const userToken = signToken('11111111-1111-4111-8111-111111111111');
      const modToken = signToken('22222222-2222-4222-8222-222222222222');

      const forbidden = await fetch(`${baseUrl}/api/admin/ai-overrides/export`, {
        headers: { authorization: `Bearer ${userToken}` },
      });
      assert.equal(forbidden.status, 403);

      const ok = await fetch(`${baseUrl}/api/admin/ai-overrides/export`, {
        headers: { authorization: `Bearer ${modToken}` },
      });
      const rawBuf = Buffer.from(await ok.arrayBuffer());
      assert.equal(ok.status, 200);
      assert.match(ok.headers.get('content-type') || '', /text\/csv/i);
      assert.deepEqual([...rawBuf.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'HTTP CSV phải bắt đầu bằng UTF-8 BOM bytes');
      assert.ok(rawBuf.toString('utf8').startsWith('\uFEFF"A: STT"'));
    });

    test('POST /api/reports enforces auth (401), blocks self-report (400), and returns 404 for missing post', async () => {
      const userToken = signToken('11111111-1111-4111-8111-111111111111');

      const r401 = await fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ targetType: 'post', targetId: 'post-other', reason: 'spam' }),
      });
      assert.equal(r401.status, 401);

      const r400 = await fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ targetType: 'post', targetId: 'post-own', reason: 'spam' }),
      });
      const body400 = await r400.json();
      assert.equal(r400.status, 400);
      assert.equal(body400.success, false);

      const r404 = await fetch(`${baseUrl}/api/reports`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ targetType: 'post', targetId: 'post-does-not-exist', reason: 'spam' }),
      });
      const body404 = await r404.json();
      assert.equal(r404.status, 404);
      assert.equal(body404.success, false);
    });

    test('PATCH /api/appeals/:id enforces moderator role (403) and validates status & newLabel (400)', async () => {
      const userToken = signToken('11111111-1111-4111-8111-111111111111');
      const modToken = signToken('22222222-2222-4222-8222-222222222222');

      const r403 = await fetch(`${baseUrl}/api/appeals/app-1`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({ status: 'approved', newLabel: 'Normal' }),
      });
      assert.equal(r403.status, 403);

      const rBadStatus = await fetch(`${baseUrl}/api/appeals/app-1`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${modToken}`,
        },
        body: JSON.stringify({ status: 'pending' }),
      });
      assert.equal(rBadStatus.status, 400);

      const rBadLabel = await fetch(`${baseUrl}/api/appeals/app-1`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${modToken}`,
        },
        body: JSON.stringify({ status: 'approved', newLabel: 'BogusLabel' }),
      });
      assert.equal(rBadLabel.status, 400);
    });
  });
});
