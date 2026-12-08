import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { afterEach, test, vi } from 'vitest';
import { createAuthMiddleware } from '../../src/middleware/auth.js';

const ID = 'a0000000-0000-0000-0000-000000000001';
const SECRET = 'unit-test-secret-long-enough-for-jwt-validation';
const response = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
const req = (headers = {}, query = {}) => ({ query, header: (name) => headers[name] });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test('verified bearer identity reaches the repository and clears an expired temporary ban', async () => {
  vi.stubEnv('JWT_SECRET_KEY', SECRET);
  const user = { id: ID, role: 'USER', status: 'banned', banned_until: new Date(Date.now() - 60_000), ban_reason: 'expired' };
  const findById = vi.fn().mockResolvedValue(user);
  const { requireAuth } = createAuthMiddleware({ userRepository: { findById } });
  const token = jwt.sign({ sub: ID, exp: Math.floor(Date.now() / 1000) + 60 }, SECRET);
  const request = req({ authorization: `Bearer ${token}` });
  let proceeded = false;
  await requireAuth(request, response(), (error) => { assert.ifError(error); proceeded = true; });
  assert.equal(findById.mock.calls[0][0], ID);
  assert.equal(request.user.role, 'user');
  assert.equal(request.user.status, 'active');
  assert.equal(request.user.banned_until, null);
  assert.equal(proceeded, true);
});

test('accepts legacy user_id claim when the subject claim is absent', async () => {
  vi.stubEnv('JWT_SECRET_KEY', SECRET);
  const findById = vi.fn().mockResolvedValue({ id: ID, role: 'user', status: 'active' });
  const { requireAuth } = createAuthMiddleware({ userRepository: { findById } });
  const token = jwt.sign({ user_id: ID, exp: Math.floor(Date.now() / 1000) + 60 }, SECRET);
  const res = response();
  await requireAuth(req({ authorization: `Bearer ${token}` }), res, (error) => { assert.ifError(error); });
  assert.equal(findById.mock.calls[0][0], ID);
});

test('rejects malformed bearer formats and does not use development identity as fallback', async () => {
  vi.stubEnv('JWT_SECRET_KEY', SECRET);
  const { requireAuth } = createAuthMiddleware({ userRepository: { findById: vi.fn() } });
  for (const authorization of ['Basic token', 'Bearer   ']) {
    const res = response();
    await requireAuth(req({ authorization, 'x-user-id': ID }), res, (error) => { throw error; });
    assert.equal(res.statusCode, 401);
  }
});

test('development query identity provisions a user and safely handles malformed encoded headers', async () => {
  vi.stubEnv('NODE_ENV', 'development');
  const user = { id: ID, role: 'member', status: 'active' };
  const ensureUserExists = vi.fn().mockResolvedValue(user);
  const { optionalAuth } = createAuthMiddleware({ userRepository: { findById: vi.fn().mockResolvedValue(null), ensureUserExists } });
  const request = req({ 'x-user-name': '%E0%A4%A', 'x-user-avatar': 'https%3A%2F%2Fcdn.test%2Fa.png' }, { userId: ` ${ID} ` });
  let proceeded = false;
  await optionalAuth(request, response(), (error) => { assert.ifError(error); proceeded = true; });
  assert.equal(ensureUserExists.mock.calls[0][0].fullName, '%E0%A4%A');
  assert.equal(ensureUserExists.mock.calls[0][0].avatarUrl, 'https://cdn.test/a.png');
  assert.equal(request.user.role, 'user');
  assert.equal(proceeded, true);
});

test('permanently banned accounts are rejected with the optional reason', async () => {
  const { requireAuth } = createAuthMiddleware({ userRepository: { findById: vi.fn().mockResolvedValue({ id: ID, role: 'user', status: 'banned', banned_until: null, ban_reason: '' }) } });
  const res = response();
  await requireAuth(req({ 'x-user-id': ID }), res, (error) => { throw error; });
  assert.equal(res.statusCode, 403);
  assert.match(res.body.message, /bị khóa vĩnh viễn/);
});

test('production configuration rejects a missing or unsafe JWT secret immediately', () => {
  vi.stubEnv('NODE_ENV', 'production');
  for (const secret of ['', 'short', 'nexussocial-super-secret-jwt-key-2026-very-secure']) {
    vi.stubEnv('JWT_SECRET_KEY', secret);
    assert.throws(() => createAuthMiddleware({ userRepository: {} }), /JWT_SECRET_KEY/);
  }
});
