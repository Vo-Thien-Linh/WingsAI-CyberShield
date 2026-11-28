import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthMiddleware } from '../src/middleware/auth.js';

describe('Auth Middleware Validation, Seed UUID & Logging', () => {
  // From auth-invalid-user-id.test.js
  test('reject user id with angle brackets before querying database', async () => {
    let queried = false;
    const { requireAuth } = createAuthMiddleware({
      userRepository: {
        async findById() {
          queried = true;
          throw new Error('should not query malformed uuid');
        },
      },
    });

    const req = {
      header(name) {
        return name === 'x-user-id' ? '<a0000000-0000-0000-0000-000000000001>' : undefined;
      },
    };
    const res = {
      statusCode: null,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };

    await requireAuth(req, res, (error) => {
      throw error || new Error('next should not be called');
    });

    assert.equal(queried, false);
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, {
      success: false,
      message: 'Bạn cần đăng nhập để tiếp tục',
    });
  });

  // From auth-missing-user-id-log.test.js
  test('log reason when a bearer token is missing', async () => {
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (message) => warnings.push(message);

    try {
      const { requireAuth } = createAuthMiddleware({
        userRepository: {
          async findById() {
            throw new Error('should not query without a valid bearer token');
          },
        },
      });

      const req = {
        header() {
          return undefined;
        },
      };
      const res = {
        statusCode: null,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(body) {
          this.body = body;
          return this;
        },
      };

      await requireAuth(req, res, (error) => {
        throw error || new Error('next should not be called');
      });

      assert.equal(res.statusCode, 401);
      assert.equal(warnings.some((message) => message.includes('thiếu Bearer token hợp lệ')), true);
    } finally {
      console.warn = originalWarn;
    }
  });

  // From auth-seed-style-uuid.test.js
  test('accept seed style uuid that is not rfc 4122 compliant', async () => {
    const seedUserId = 'a0000000-0000-0000-0000-000000000001';
    let queriedUserId;
    let nextCalled = false;
    const user = { id: seedUserId, username: 'seed_user' };
    const { requireAuth } = createAuthMiddleware({
      userRepository: {
        async findById(userId) {
          queriedUserId = userId;
          return user;
        },
      },
    });

    const req = {
      user: null,
      header(name) {
        return name === 'x-user-id' ? seedUserId : undefined;
      },
    };
    const res = {
      status() {
        throw new Error('response should not be used');
      },
    };

    await requireAuth(req, res, (error) => {
      if (error) throw error;
      nextCalled = true;
    });

    assert.equal(queriedUserId, seedUserId);
    assert.equal(req.user, user);
    assert.equal(nextCalled, true);
  });

  // From auth-user-not-found-log.test.js
  test('log reason when user is not found', async () => {
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (message) => warnings.push(message);

    try {
      const { requireAuth } = createAuthMiddleware({
        userRepository: {
          async findById() {
            return null;
          },
        },
      });

      const req = {
        header(name) {
          return name === 'x-user-id' ? 'a0000000-0000-0000-0000-000000000099' : undefined;
        },
      };
      const res = {
        statusCode: null,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(body) {
          this.body = body;
          return this;
        },
      };

      await requireAuth(req, res, (error) => {
        throw error || new Error('next should not be called');
      });

      assert.equal(res.statusCode, 401);
      assert.equal(warnings.some((message) => message.includes('không tìm thấy user trong DB')), true);
    } finally {
      console.warn = originalWarn;
    }
  });
});
