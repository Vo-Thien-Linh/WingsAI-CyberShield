import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import cloudinary from '../../src/config/cloudinary.js';
import { createCloudinaryCleanupTicket } from '../../src/utils/cloudinaryCleanupTicket.js';
import { createCommunityGroupsRouter } from '../../../services/post-service/src/routes/communityGroupsRouter.js';
import { createHashtagsRouter } from '../../../services/post-service/src/routes/hashtagsRouter.js';
import { createImagePreviewRouter } from '../../../services/post-service/src/routes/imagePreviewRouter.js';
import { createModerationAppealRouter } from '../../../services/post-service/src/routes/moderationAppealRouter.js';
import { createPostReactionsRouter } from '../../../services/post-service/src/routes/postReactionsRouter.js';
import { createPostsRouter } from '../../../services/post-service/src/routes/postsRouter.js';
import { createStoriesRouter } from '../../../services/post-service/src/routes/storiesRouter.js';
import { createUploadRouter } from '../../../services/post-service/src/routes/uploadRouter.js';
import { createUsersRouter } from '../../../services/user-service/src/routes/usersRouter.js';
import { createNotificationsRouter } from '../../../services/notification-service/src/routes/notificationsRouter.js';
import { createRealtimeRouter } from '../../../services/notification-service/src/routes/realtimeRouter.js';
import { createImageModerationRouter } from '../../../services/moderation-service/src/routes/imageModerationRouter.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const JWT_SECRET = 'unit-test-router-jwt-secret-key-at-least-32-chars';

function makeAuth() {
  return `Bearer ${jwt.sign({ sub: U1, role: 'admin' }, JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' })}`;
}

function makeMockPool() {
  const userRow = {
    id: U1, username: 'admin', full_name: 'Admin', role: 'admin', status: 'active',
    avatar_url: null, is_verified: true, trust_score: 100, created_at: new Date().toISOString(),
  };
  const groupRow = {
    id: 1, name: 'G1', description: 'D', rules: 'R', privacy: 'public', is_discoverable: true,
    post_approval_mode: 'manual', created_by: U1, member_count: 2, current_role: 'owner',
    membership_status: 'active', created_at: new Date().toISOString(),
  };
  const postRow = {
    id: 10, group_id: 1, group_name: 'G1', author_id: U1, full_name: 'Admin', username: 'admin',
    content: 'Hello #wings', privacy: 'public', ai_status: 'approved', ai_label: 'Normal',
    review_status: 'approved', image_moderation_status: 'rejected_admin', image_moderation_appealed_at: null,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };
  const query = async (sql) => {
    const s = String(sql);
    if (s.includes('FROM users') && s.includes('WHERE id = $1')) return { rows: [userRow] };
    if (s.includes('FROM community_group_reports') || s.includes('INSERT INTO community_group_reports') || s.includes('UPDATE community_group_reports')) {
      return { rows: [{ id: 30, group_id: 1, target_type: 'post', target_id: 10, status: 'pending', ai_label: 'Toxic' }] };
    }
    if (s.includes('FROM community_group_appeals') || s.includes('INSERT INTO community_group_appeals') || s.includes('UPDATE community_group_appeals')) {
      return { rows: [{ id: 40, group_id: 1, post_id: 10, user_id: U1, status: 'pending', appeal_reason: 'r' }] };
    }
    if (s.includes('FROM community_group_post_comments') || s.includes('INSERT INTO community_group_post_comments')) {
      return { rows: [{ id: 20, group_id: 1, post_id: 10, author_id: U1, content: 'c', ai_status: 'approved', created_at: new Date().toISOString() }] };
    }
    if (s.includes('FROM community_group_posts') || s.includes('INSERT INTO community_group_posts') || s.includes('UPDATE community_group_posts') || s.includes('DELETE FROM community_group_posts')) {
      return { rows: [{ ...postRow, review_status: s.includes('FOR UPDATE') || s.includes('review_status = \'pending\'') ? 'pending' : 'approved' }] };
    }
    if (s.includes('FROM community_group_members') || s.includes('INSERT INTO community_group_members') || s.includes('UPDATE community_group_members') || s.includes('DELETE FROM community_group_members')) {
      return { rows: [{ user_id: U2, role: 'member', status: 'active' }] };
    }
    if (s.includes('FROM community_groups') || s.includes('INSERT INTO community_groups') || s.includes('UPDATE community_groups')) {
      return { rows: [groupRow] };
    }
    if (s.includes('FROM hashtags')) return { rows: [{ tag: 'wings', display_tag: 'wings', post_count: 1 }] };
    if (s.includes('FROM posts') || s.includes('UPDATE posts')) return { rows: [postRow] };
    if (s.includes('FROM comments') || s.includes('UPDATE comments')) return { rows: [{ id: 20, post_id: 10, author_id: U1, content: 'c', image_moderation_status: 'rejected_admin', image_moderation_appealed_at: null }] };
    return { rows: [] };
  };
  return { query, connect: async () => ({ query, release: () => {} }) };
}

describe('Service Express routers unit tests', () => {
  test('Mounts all 11 service routers and exercises route wiring with mock pool', async () => {
    const prevSecret = process.env.JWT_SECRET_KEY;
    const prevCloud = process.env.CLOUDINARY_API_SECRET;
    const origDestroy = cloudinary.uploader.destroy;
    const origFetch = globalThis.fetch;
    process.env.JWT_SECRET_KEY = JWT_SECRET;
    process.env.CLOUDINARY_API_SECRET = JWT_SECRET;
    cloudinary.uploader.destroy = async () => ({ result: 'ok' });
    globalThis.fetch = async () => new Response(JSON.stringify({ category: 'SAFE', decision: 'safe' }), { status: 200 });

    try {
      const pool = makeMockPool();
      const app = express();
      app.use(express.json());
      app.use('/api/groups', createCommunityGroupsRouter({ pool }));
      app.use('/api/hashtags', createHashtagsRouter({ pool, postRepository: { findVisiblePostsByIds: async () => [] } }));
      app.use('/api/posts/preview-image', createImagePreviewRouter({ pool }));
      app.use('/api/posts', createModerationAppealRouter({ pool }));
      app.use('/api/posts', createPostReactionsRouter({ pool }));
      app.use('/api/posts', createPostsRouter({ pool }));
      app.use('/api/stories', createStoriesRouter({ pool }));
      app.use('/api/upload', createUploadRouter({ pool }));
      app.use('/api/users', createUsersRouter({ pool }));
      app.use('/api/notifications', createNotificationsRouter({ pool }));
      app.use('/api/realtime', createRealtimeRouter());
      app.use('/api/admin/image-moderation', createImageModerationRouter({ pool }));
      app.use((err, _req, res, _next) => {
        res.status(err.statusCode || 500).json({ success: false, message: err.message });
      });

      const auth = makeAuth();

      // CommunityGroupsRouter: hit every single registered endpoint handler
      const groupCalls = [
        request(app).get('/api/groups').set('Authorization', auth),
        request(app).post('/api/groups').set('Authorization', auth).send({ name: 'Unit Group' }),
        request(app).get('/api/groups/feed').set('Authorization', auth),
        request(app).get('/api/groups/saved').set('Authorization', auth),
        request(app).get('/api/groups/1').set('Authorization', auth),
        request(app).post('/api/groups/1/join').set('Authorization', auth),
        request(app).post('/api/groups/1/leave').set('Authorization', auth),
        request(app).put('/api/groups/1/post-approval-mode').set('Authorization', auth).send({ postApprovalMode: 'manual' }),
        request(app).get('/api/groups/1/members').set('Authorization', auth),
        request(app).get('/api/groups/1/posts').set('Authorization', auth),
        request(app).post('/api/groups/1/posts').set('Authorization', auth).send({ content: 'Hi' }),
        request(app).put('/api/groups/1/posts/10').set('Authorization', auth).send({ content: 'Edit' }),
        request(app).delete('/api/groups/1/posts/10').set('Authorization', auth),
        request(app).post('/api/groups/1/posts/10/save').set('Authorization', auth),
        request(app).post('/api/groups/1/posts/10/appeal').set('Authorization', auth).send({ appealReason: 'r' }),
        request(app).get('/api/groups/1/posts/10/comments').set('Authorization', auth),
        request(app).get('/api/groups/1/posts/10/reactions').set('Authorization', auth),
        request(app).post('/api/groups/1/posts/10/comments').set('Authorization', auth).send({ content: 'Hi' }),
        request(app).put('/api/groups/1/posts/10/reaction').set('Authorization', auth).send({ type: 'like', action: 'set' }),
        request(app).put('/api/groups/1/posts/10/comments/20/reaction').set('Authorization', auth).send({ type: 'like', action: 'set' }),
        request(app).post('/api/groups/1/posts/10/share').set('Authorization', auth),
        request(app).get('/api/groups/1/review-queue').set('Authorization', auth),
        request(app).post('/api/groups/1/posts/10/review').set('Authorization', auth).send({ decision: 'approved' }),
        request(app).get('/api/groups/1/member-requests').set('Authorization', auth),
        request(app).post(`/api/groups/1/member-requests/${U2}/review`).set('Authorization', auth).send({ decision: 'active' }),
        request(app).get('/api/groups/1/reports').set('Authorization', auth),
        request(app).post('/api/groups/1/reports').set('Authorization', auth).send({ targetType: 'post', targetId: '10', reason: 'spam' }),
        request(app).post('/api/groups/1/reports/30/review').set('Authorization', auth).send({ decision: 'dismissed' }),
        request(app).get('/api/groups/1/appeals').set('Authorization', auth),
        request(app).post('/api/groups/1/appeals/40/review').set('Authorization', auth).send({ decision: 'approved' }),
        request(app).put(`/api/groups/1/members/${U2}/role`).set('Authorization', auth).send({ role: 'moderator' }),
        request(app).delete(`/api/groups/1/members/${U2}`).set('Authorization', auth),
        request(app).put('/api/groups/1/privacy').set('Authorization', auth).send({ privacy: 'public' }),
        request(app).put('/api/groups/1/settings').set('Authorization', auth).send({ name: 'G2' }),
        request(app).put('/api/groups/1/posts/10/pin').set('Authorization', auth).send({ isPinned: true }),
      ];
      for (const reqPromise of groupCalls) {
        const r = await reqPromise;
        assert.ok(r.status < 500, `Unexpected 500 on groups route: ${JSON.stringify(r.body)}`);
      }

      // Hashtags, ImagePreview, ModerationAppeal, Upload cleanup
      assert.equal((await request(app).get('/api/hashtags/trending').set('Authorization', auth)).status, 200);
      assert.equal((await request(app).get('/api/hashtags/wings/posts').set('Authorization', auth)).status, 200);
      assert.equal((await request(app).get('/api/hashtags/!!!/posts').set('Authorization', auth)).status, 400);
      assert.equal((await request(app).post('/api/posts/preview-image').set('Authorization', auth)).status, 400);
      assert.equal(
        (await request(app).post('/api/posts/preview-image').set('Authorization', auth).attach('image', Buffer.from([1, 2, 3]), { filename: 'a.png', contentType: 'image/png' })).status,
        200
      );
      assert.equal((await request(app).post('/api/posts/10/appeal').set('Authorization', auth)).status, 200);
      assert.equal((await request(app).post('/api/posts/10/comments/20/appeal').set('Authorization', auth)).status, 200);

      const url = 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/u1.png';
      const ticket = createCloudinaryCleanupTicket({ userId: U1, publicId: 'nexussocial_uploads/u1', secret: JWT_SECRET });
      const cleanOk = await request(app).post('/api/upload/cleanup').set('Authorization', auth).send({ cleanupToken: ticket, imageUrl: url });
      assert.equal(cleanOk.body.deleted, true);
      const cleanInvalid = await request(app).post('/api/upload/cleanup').set('Authorization', auth).send({ cleanupToken: 'bad', imageUrl: url });
      assert.equal(cleanInvalid.body.deleted, false);

      // ImageModerationRouter: exercise pending, appeals, decide, approve, reject routes
      assert.equal((await request(app).get('/api/admin/image-moderation/pending').set('Authorization', auth)).status, 200);
      assert.equal((await request(app).get('/api/admin/image-moderation/appeals').set('Authorization', auth)).status, 200);
      assert.ok((await request(app).post('/api/admin/image-moderation/post/10/decide').set('Authorization', auth).send({ decision: 'safe' })).status < 500);
      assert.ok((await request(app).post('/api/admin/image-moderation/post/10/approve').set('Authorization', auth)).status < 500);
      assert.ok((await request(app).post('/api/admin/image-moderation/post/10/reject').set('Authorization', auth)).status < 500);

      // Realtime SSE router stream
      const server = http.createServer(app);
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      try {
        const { port } = server.address();
        await new Promise((resolve) => {
          const req = http.get(`http://127.0.0.1:${port}/api/realtime/stream?userId=${U1}`, (res) => {
            assert.equal(res.statusCode, 200);
            res.once('data', () => { req.destroy(); resolve(); });
          });
          req.on('error', () => resolve());
        });
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    } finally {
      process.env.JWT_SECRET_KEY = prevSecret;
      process.env.CLOUDINARY_API_SECRET = prevCloud;
      cloudinary.uploader.destroy = origDestroy;
      globalThis.fetch = origFetch;
    }
  });
});
