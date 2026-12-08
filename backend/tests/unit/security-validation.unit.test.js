import test from 'node:test';
import assert from 'node:assert/strict';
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
