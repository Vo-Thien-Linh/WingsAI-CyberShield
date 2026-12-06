import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import request from 'supertest';
import cloudinary from '../src/config/cloudinary.js';
import { createCloudinaryCleanupTicket } from '../src/utils/cloudinaryCleanupTicket.js';
import { realtimeService } from '../src/services/realtimeService.js';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('Notifications, Upload Cleanup & Realtime SSE Integration', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  test('GET/PATCH/DELETE /api/notifications full lifecycle with PostgreSQL persistence & auth isolation', async () => {
    // 401 when unauthenticated
    const unauth = await request(app).get('/api/notifications');
    assert.equal(unauth.status, 401);

    // Trigger real notifications via post reactions & comment from regular2 on regular's post
    const reactRes = await request(app)
      .put(`/api/posts/${seed.seedPostId}/reaction`)
      .set('Authorization', authHeader('user2'))
      .send({ type: 'love' });
    assert.equal(reactRes.status, 200);

    const commentRes = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận tạo thông báo thật' });
    assert.equal(commentRes.status, 201);

    // List notifications & verify unread count
    const listRes = await request(app)
      .get('/api/notifications')
      .set('Authorization', authHeader('user'));
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.success, true);
    assert.ok(listRes.body.data.length >= 2, 'Phải có ít nhất 2 thông báo thật từ reaction + comment');

    const unreadBefore = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', authHeader('user'));
    assert.equal(unreadBefore.status, 200);
    assert.ok(unreadBefore.body.unreadCount >= 2);

    const firstId = listRes.body.data[0].id;
    const secondId = listRes.body.data[1].id;

    // Another user cannot mark or delete regular's notification
    const otherMark = await request(app)
      .patch(`/api/notifications/${firstId}/read`)
      .set('Authorization', authHeader('user2'));
    assert.ok([403, 404].includes(otherMark.status));

    // Mark single notification as read and verify DB
    const markOne = await request(app)
      .patch(`/api/notifications/${firstId}/read`)
      .set('Authorization', authHeader('user'));
    assert.equal(markOne.status, 200);

    const dbOne = await pool.query('SELECT is_read FROM notifications WHERE id = $1', [firstId]);
    assert.equal(dbOne.rows[0].is_read, true);

    // Mark all read and verify unreadCount = 0
    const markAll = await request(app)
      .patch('/api/notifications/read-all')
      .set('Authorization', authHeader('user'));
    assert.equal(markAll.status, 200);

    const unreadAfter = await request(app)
      .get('/api/notifications/unread-count')
      .set('Authorization', authHeader('user'));
    assert.equal(unreadAfter.body.unreadCount, 0);

    // Delete single notification and verify DB removal
    const delOne = await request(app)
      .delete(`/api/notifications/${firstId}`)
      .set('Authorization', authHeader('user'));
    assert.equal(delOne.status, 200);

    const dbDeleted = await pool.query('SELECT id FROM notifications WHERE id = $1', [firstId]);
    assert.equal(dbDeleted.rowCount, 0);

    // Clear all read notifications
    const clearRead = await request(app)
      .delete('/api/notifications/read')
      .set('Authorization', authHeader('user'));
    assert.equal(clearRead.status, 200);

    const dbSecond = await pool.query('SELECT id FROM notifications WHERE id = $1', [secondId]);
    assert.equal(dbSecond.rowCount, 0);

    // Edge cases: mismatched x-user-id 401, 404 missing mark/delete, filter=unread/read, hidden post & diverse notification ages
    assert.equal((await request(app).get('/api/notifications').set('Authorization', authHeader('user')).set('x-user-id', USERS.regular2.id)).status, 401);
    assert.equal((await request(app).get('/api/notifications/unread-count').set('Authorization', authHeader('user')).set('x-user-id', USERS.regular2.id)).status, 401);
    assert.equal((await request(app).patch('/api/notifications/999999/read').set('Authorization', authHeader('user'))).status, 404);
    assert.equal((await request(app).delete('/api/notifications/999999').set('Authorization', authHeader('user'))).status, 404);

    // Seed notifications across relative time buckets + system/null-actor + hidden post
    const hiddenPost = await pool.query(
      `INSERT INTO posts (author_id, content, privacy, ai_status, ai_label) VALUES ($1, $2, 'public', 'hidden', 'Violence') RETURNING id`,
      [USERS.regular.id, 'A'.repeat(90)]
    );
    const intervals = ['5 minutes', '3 hours', '2 days', '10 days', '60 days', '400 days'];
    for (const [idx, iv] of intervals.entries()) {
      await pool.query(
        `INSERT INTO notifications (recipient_id, actor_id, type, content, target_post_id, is_read, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW() - $7::interval)`,
        [
          USERS.regular.id,
          idx === 0 ? null : USERS.regular2.id,
          idx === 1 ? 'system' : 'like',
          `Thông báo ${iv}`,
          idx === 2 ? hiddenPost.rows[0].id : seed.seedPostId,
          idx % 2 === 0,
          iv,
        ]
      );
    }
    const unreadFiltered = await request(app).get('/api/notifications?filter=unread').set('Authorization', authHeader('user'));
    assert.equal(unreadFiltered.status, 200);
    const readFiltered = await request(app).get('/api/notifications?filter=read').set('Authorization', authHeader('user'));
    assert.equal(readFiltered.status, 200);
    const systemFiltered = await request(app).get('/api/notifications?filter=system').set('Authorization', authHeader('user'));
    assert.equal(systemFiltered.status, 200);
    const allFiltered = await request(app).get('/api/notifications?filter=all').set('Authorization', authHeader('user'));
    assert.equal(allFiltered.status, 200);
    assert.ok(allFiltered.body.data.length >= 6);
  });

  test('POST /api/upload/cleanup verifies signed cleanup ticket, mocks external Cloudinary destroy, and blocks replay', async () => {
    const unauth = await request(app).post('/api/upload/cleanup').send({});
    assert.equal(unauth.status, 401);

    const originalDestroy = cloudinary.uploader.destroy;
    const destroyedIds = [];
    cloudinary.uploader.destroy = async (publicId) => {
      destroyedIds.push(publicId);
      if (publicId === 'nexussocial_uploads/fail_asset') return { result: 'error' };
      return { result: 'ok' };
    };

    try {
      const imageUrl = 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/test_cleanup.png';
      const ticket = createCloudinaryCleanupTicket({
        userId: USERS.regular.id,
        publicId: 'nexussocial_uploads/test_cleanup',
      });

      // Wrong user cannot use another user's ticket
      const wrongUser = await request(app)
        .post('/api/upload/cleanup')
        .set('Authorization', authHeader('user2'))
        .send({ cleanupToken: ticket, imageUrl });
      assert.equal(wrongUser.status, 200);
      assert.equal(wrongUser.body.deleted, false);

      // Owner deletes successfully
      const ok = await request(app)
        .post('/api/upload/cleanup')
        .set('Authorization', authHeader('user'))
        .send({ cleanupToken: ticket, imageUrl });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.deleted, true);
      assert.deepEqual(destroyedIds, ['nexussocial_uploads/test_cleanup']);

      // Replaying the consumed ticket returns deleted: false
      const replay = await request(app)
        .post('/api/upload/cleanup')
        .set('Authorization', authHeader('user'))
        .send({ cleanupToken: ticket, imageUrl });
      assert.equal(replay.status, 200);
      assert.equal(replay.body.deleted, false);

      // External Cloudinary failure returns 502
      const failUrl = 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/fail_asset.png';
      const failTicket = createCloudinaryCleanupTicket({
        userId: USERS.regular.id,
        publicId: 'nexussocial_uploads/fail_asset',
      });
      const failRes = await request(app)
        .post('/api/upload/cleanup')
        .set('Authorization', authHeader('user'))
        .send({
          cleanupToken: failTicket,
          imageUrl: failUrl,
        });
      assert.equal(failRes.status, 502);

      // Security edge cases for cleanup ticket verification (all return deleted: false)
      const expiredTicket = createCloudinaryCleanupTicket({
        userId: USERS.regular.id,
        publicId: 'nexussocial_uploads/expired_img',
        now: Date.now() - 20 * 60 * 1000,
      });
      const invalidCases = [
        { cleanupToken: 'malformed-no-dot', imageUrl },
        { cleanupToken: 'a.b.c', imageUrl },
        { cleanupToken: `${ticket.split('.')[0]}.tampered_sig`, imageUrl },
        { cleanupToken: expiredTicket, imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/expired_img.png' },
        { cleanupToken: failTicket, imageUrl: 'not-a-valid-url' },
        { cleanupToken: failTicket, imageUrl: 'https://evil.example.com/upload/v1/nexussocial_uploads/fail_asset.png' },
        { cleanupToken: failTicket, imageUrl: 'https://res.cloudinary.com/demo/image/raw/no_version.png' },
        { cleanupToken: failTicket, imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/other_folder/fail_asset.png' },
      ];
      for (const body of invalidCases) {
        const res = await request(app)
          .post('/api/upload/cleanup')
          .set('Authorization', authHeader('user'))
          .send(body);
        assert.equal(res.status, 200);
        assert.equal(res.body.deleted, false);
      }

      // Also test POST /api/upload & POST /api/upload/story-media (missing file 400 + mocked external Cloudinary upload_stream)
      assert.equal((await request(app).post('/api/upload').set('Authorization', authHeader('user'))).status, 400);
      assert.equal((await request(app).post('/api/upload/story-media').set('Authorization', authHeader('user'))).status, 400);

      const originalUploadStream = cloudinary.uploader.upload_stream;
      let nextPublicId = 'nexussocial_uploads/uploaded_img';
      cloudinary.uploader.upload_stream = (opts, cb) => {
        const stream = new PassThrough();
        stream.on('finish', () => {
          cb(null, {
            secure_url: `https://res.cloudinary.com/demo/image/upload/v1/${nextPublicId}.png`,
            public_id: nextPublicId,
            bytes: 128,
          });
        });
        return stream;
      };
      try {
        const upImg = await request(app)
          .post('/api/upload')
          .set('Authorization', authHeader('user'))
          .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 'ok.png', contentType: 'image/png' });
        assert.equal(upImg.status, 200, JSON.stringify(upImg.body));
        assert.ok(upImg.body.cleanupToken);

        // When public_id is outside allowed folder, cleanup ticket fails -> destroys uploaded file & returns 503
        nextPublicId = 'outside_folder/bad_id';
        const upFailTicket = await request(app)
          .post('/api/upload')
          .set('Authorization', authHeader('user'))
          .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 'bad.png', contentType: 'image/png' });
        assert.equal(upFailTicket.status, 503);

        // Story media upload: image & video
        nextPublicId = 'nexussocial_stories/story_img';
        const upStoryImg = await request(app)
          .post('/api/upload/story-media')
          .set('Authorization', authHeader('user'))
          .attach('media', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 's.png', contentType: 'image/png' });
        assert.equal(upStoryImg.status, 200);
        assert.equal(upStoryImg.body.mediaType, 'image');

        nextPublicId = 'nexussocial_stories/story_vid';
        const upStoryVid = await request(app)
          .post('/api/upload/story-media')
          .set('Authorization', authHeader('user'))
          .field('durationSeconds', '10')
          .attach('media', Buffer.from([0x00, 0x00, 0x00, 0x18]), { filename: 's.mp4', contentType: 'video/mp4' });
        assert.equal(upStoryVid.status, 200);
        assert.equal(upStoryVid.body.mediaType, 'video');
      } finally {
        cloudinary.uploader.upload_stream = originalUploadStream;
      }
    } finally {
      cloudinary.uploader.destroy = originalDestroy;
    }
  });

  test('GET /api/realtime/stream establishes SSE stream, delivers broadcast events, and cleans up client on close', async () => {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    try {
      const receivedChunks = [];
      await new Promise((resolve, reject) => {
        const req = http.get(
          `http://127.0.0.1:${port}/api/realtime/stream?userId=${USERS.regular.id}`,
          (res) => {
            assert.equal(res.statusCode, 200);
            assert.match(res.headers['content-type'] || '', /text\/event-stream/);
            res.setEncoding('utf8');
            res.on('data', (chunk) => {
              receivedChunks.push(chunk);
              const joined = receivedChunks.join('');
              if (joined.includes('"CONNECTED"') && !joined.includes('"INTEGRATION_PING"')) {
                realtimeService.broadcast({ type: 'INTEGRATION_PING', postId: '1' });
              }
              if (joined.includes('"INTEGRATION_PING"')) {
                req.destroy();
                resolve();
              }
            });
          }
        );
        req.on('error', (err) => {
          if (err.code === 'ECONNRESET') resolve();
          else reject(err);
        });
      });

      const fullStream = receivedChunks.join('');
      assert.ok(fullStream.includes('"type":"CONNECTED"'));
      assert.ok(fullStream.includes('"type":"INTEGRATION_PING"'));
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }

    // Also verify audience filtering, publisher error resilience, and broken SSE client cleanup
    const deliveredA = [];
    const deliveredB = [];
    const clientA = { write: (msg) => deliveredA.push(msg) };
    const clientB = { write: (msg) => deliveredB.push(msg) };
    const brokenClient = { write: () => { throw new Error('socket closed'); } };
    realtimeService.addClient(clientA, USERS.regular.id);
    realtimeService.addClient(clientB, USERS.regular2.id);
    realtimeService.addClient(brokenClient, USERS.admin.id);

    const published = [];
    realtimeService.setPublisher(async (evt) => {
      published.push(evt.type);
      if (evt.type === 'FAIL_PUBLISH') throw new Error('Simulated pg notify failure');
    });

    try {
      realtimeService.broadcast({
        type: 'PRIVATE_ALERT',
        audienceUserIds: [USERS.regular.id],
        msg: 'Only for regular',
      });
      realtimeService.broadcast({ type: 'FAIL_PUBLISH' });
      await new Promise((r) => setTimeout(r, 15));

      assert.ok(deliveredA.some((c) => c.includes('PRIVATE_ALERT') && !c.includes('audienceUserIds')));
      assert.ok(!deliveredB.some((c) => c.includes('PRIVATE_ALERT')));
      assert.ok(published.includes('PRIVATE_ALERT'));
      assert.ok(published.includes('FAIL_PUBLISH'));
    } finally {
      realtimeService.setPublisher(null);
      realtimeService.removeClient(clientA);
      realtimeService.removeClient(clientB);
    }
  });
});
