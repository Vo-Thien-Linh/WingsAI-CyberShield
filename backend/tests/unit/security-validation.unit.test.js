import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCorsOptions,
  getAllowedOrigins,
  isAllowedOrigin,
  securityHeaders,
} from '../../src/middleware/security.js';
import { createAuthMiddleware } from '../../src/middleware/auth.js';
import { createStoriesController } from '../../../services/post-service/src/controllers/storiesController.js';
import { createNotificationsController } from '../../../services/notification-service/src/controllers/notificationsController.js';

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('backend security middleware validates CORS origins and emits security headers', () => {
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: 'development' }), [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);
  assert.deepEqual(getAllowedOrigins({ NODE_ENV: 'production' }), []);
  assert.deepEqual(getAllowedOrigins({ CORS_ALLOWED_ORIGINS: ' https://app.example, ,https://admin.example ' }), [
    'https://app.example',
    'https://admin.example',
  ]);

  assert.equal(isAllowedOrigin(undefined, { NODE_ENV: 'production' }), true);
  assert.equal(isAllowedOrigin('https://app.example', { CORS_ALLOWED_ORIGINS: 'https://app.example' }), true);
  assert.equal(isAllowedOrigin('https://evil.example', { CORS_ALLOWED_ORIGINS: 'https://app.example' }), false);

  const options = createCorsOptions({ CORS_ALLOWED_ORIGINS: 'https://app.example' });
  assert.deepEqual(options.methods, ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
  assert.deepEqual(options.allowedHeaders, ['Content-Type', 'Authorization', 'x-user-id', 'x-user-name', 'x-user-avatar']);
  assert.equal(options.credentials, false);
  assert.equal(options.optionsSuccessStatus, 204);

  const callbacks = [];
  options.origin(undefined, (...args) => callbacks.push(args));
  options.origin('https://app.example', (...args) => callbacks.push(args));
  options.origin('https://evil.example', (...args) => callbacks.push(args));
  assert.deepEqual(callbacks, [[null, true], [null, true], [null, false]]);

  const headers = new Map();
  let nextCalled = false;
  securityHeaders({}, { setHeader(name, value) { headers.set(name, value); } }, () => { nextCalled = true; });
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('X-Frame-Options'), 'DENY');
  assert.equal(headers.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(headers.get('Permissions-Policy'), 'camera=(self), microphone=(self), geolocation=()');
  assert.equal(headers.get('Content-Security-Policy'), "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'");
  assert.equal(nextCalled, true);
});

test('auth role guard blocks a currently banned moderator', async () => {
  const { requireRole } = createAuthMiddleware({
    userRepository: {
      async findById(id) {
        return {
          id,
          role: 'moderator',
          status: 'banned',
          banned_until: new Date(Date.now() + 60_000).toISOString(),
        };
      },
    },
  });
  const req = {
    query: {},
    header(name) {
      return name === 'x-user-id' ? '11111111-1111-4111-8111-111111111111' : undefined;
    },
  };
  const res = responseRecorder();
  let nextCalled = false;
  await requireRole('moderator')(req, res, () => { nextCalled = true; });
  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
  assert.match(res.body.message, /đang bị khóa/i);
});

test('story user endpoint rejects group IDs before repository access', async () => {
  let called = false;
  const controller = createStoriesController({ storyService: { getUserStories: async () => { called = true; } } });
  const res = responseRecorder();
  await controller.getUserStories({ params: { userId: 'group_7' }, user: null }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
});

test('notification controller returns 400 for a non-numeric ID', async () => {
  let called = false;
  const controller = createNotificationsController({ notificationRepository: { markAsRead: async () => { called = true; } } });
  const res = responseRecorder();
  await controller.markAsRead({ user: { id: 'user-1' }, params: { id: 'invalid_bigint_id' } }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 400);
  assert.equal(called, false);
});
