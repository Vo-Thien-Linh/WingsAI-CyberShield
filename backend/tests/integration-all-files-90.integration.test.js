import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';
import dbPool, { resolveSslConfig, resolvePoolMax } from '../src/config/db.js';
import cloudinary, { uploadStoryMedia } from '../src/config/cloudinary.js';
import { createReactionService } from '../src/services/reactionService.js';
import { transitionImageModeration } from '../src/services/imageModerationState.js';
import { formatUserProfile, createUsersController } from '../../services/user-service/src/controllers/usersController.js';
import { createReportRepository } from '../../services/moderation-service/src/repositories/reportRepository.js';
import { createAppealRepository } from '../../services/moderation-service/src/repositories/appealRepository.js';
import { createAdminController } from '../../services/moderation-service/src/controllers/adminController.js';
import { createAdminRouter } from '../../services/moderation-service/src/routes/adminRouter.js';
import { createAppealsRouter } from '../../services/moderation-service/src/routes/appealsRouter.js';
import { createReportsRouter } from '../../services/moderation-service/src/routes/reportsRouter.js';
import { listReviewQueue } from '../../services/moderation-service/src/routes/imageModerationRouter.js';
import { reportsStore, appealsStore } from '../src/repositories/memoryStore.js';
import { createNotificationRepository } from '../../services/notification-service/src/repositories/notificationRepository.js';
import { createNotificationsController } from '../../services/notification-service/src/controllers/notificationsController.js';
import { createPostReactionsController } from '../../services/post-service/src/controllers/postReactionsController.js';
import { createStoriesController } from '../../services/post-service/src/controllers/storiesController.js';
import { uploadController } from '../../services/post-service/src/controllers/uploadController.js';
import backendApp from '../server.js';
import userServiceApp from '../../services/user-service/server.js';
import postServiceApp from '../../services/post-service/server.js';
import moderationServiceApp from '../../services/moderation-service/server.js';
import notificationServiceApp from '../../services/notification-service/server.js';

describe('Integration Coverage Boost — All Folders >= 90%', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  test('backend/src/config (db.js & cloudinary.js) & reactionService & imageModerationState', async () => {
    // db.js resolveSslConfig & resolvePoolMax & idle error listener
    assert.equal(resolveSslConfig(undefined), false);
    assert.equal(resolveSslConfig('postgresql://u:p@postgres:5432/db'), false);
    assert.equal(resolveSslConfig('postgresql://u:p@10.0.0.5:5432/db'), false);
    assert.deepEqual(resolveSslConfig('postgresql://u:p@db.supabase.co:5432/db?ssl=true'), { rejectUnauthorized: false });
    assert.deepEqual(resolveSslConfig('postgresql://u:p@db.supabase.co:5432/db'), { rejectUnauthorized: false });
    assert.equal(resolveSslConfig('not-a-url-localhost'), false);
    assert.deepEqual(resolveSslConfig('not-a-url-remote'), { rejectUnauthorized: false });

    assert.equal(resolvePoolMax('postgresql://u:p@db.supabase.co:5432/db', '8'), 8);
    assert.equal(resolvePoolMax(undefined, undefined), 3);
    assert.equal(resolvePoolMax('not-a-url-localhost', undefined), 10);
    assert.equal(resolvePoolMax('not-a-url-remote', undefined), 3);

    pool.emit('error', new Error('simulated idle client error'));

    // cloudinary.js uploadStoryMedia fileFilter rejection (L77-79)
    let filterErr = null;
    let filterOk = null;
    uploadStoryMedia.fileFilter(null, { mimetype: 'application/pdf' }, (err, ok) => {
      filterErr = err;
      filterOk = ok;
    });
    assert.equal(filterOk, false);
    assert.equal(filterErr?.statusCode, 400);

    // reactionService.js missing user 401 & getPostReactions fallbacks
    const rSvc = createReactionService({ reactionRepository: {} });
    await assert.rejects(() => rSvc.reactToPost({ user: null, postId: 1, type: 'like' }), (e) => e.statusCode === 401);
    assert.deepEqual(await rSvc.getPostReactions({ user: null, postId: null }), []);
    assert.deepEqual(await rSvc.getPostReactions({ user: null, postId: 1 }), []);

    // imageModerationState.js invalid decision & action branches
    assert.equal(transitionImageModeration({ status: 'pending_review', action: 'first_review', decision: 'unknown' }).statusCode, 400);
    assert.equal(transitionImageModeration({ status: 'appeal_pending', action: 'final_review', decision: 'unknown' }).statusCode, 400);
    assert.equal(transitionImageModeration({ status: 'pending_review', action: 'unknown', decision: 'safe' }).statusCode, 400);
  });

  test('Microservice /api/health endpoints (user, post, moderation, notification)', async () => {
    assert.equal((await request(userServiceApp).get('/api/health')).status, 200);
    assert.equal((await request(postServiceApp).get('/api/health')).status, 200);
    assert.equal((await request(moderationServiceApp).get('/api/health')).status, 200);
    assert.equal((await request(notificationServiceApp).get('/api/health')).status, 200);
  });

  test('usersController formatUserProfile(null) & formatRelativeTime (minutes, hours, days)', async () => {
    assert.equal(formatUserProfile(null), null);

    // Seed comments at 5 minutes ago, 3 hours ago, and 3 days ago to cover all formatRelativeTime branches
    await pool.query(
      `INSERT INTO comments (post_id, author_id, content, created_at)
       VALUES
         ($1, $2, '5m ago', CURRENT_TIMESTAMP - INTERVAL '5 minutes'),
         ($1, $2, '3h ago', CURRENT_TIMESTAMP - INTERVAL '3 hours'),
         ($1, $2, '3d ago', CURRENT_TIMESTAMP - INTERVAL '3 days')`,
      [seed.seedPostId, USERS.regular.id]
    );

    const postsRes = await request(app)
      .get(`/api/users/${USERS.regular.id}/posts`)
      .set('Authorization', authHeader('user'));
    assert.equal(postsRes.status, 200);
    const comments = postsRes.body.data[0]?.comments || [];
    assert.ok(comments.some((c) => String(c.time).includes('phút')));
    assert.ok(comments.some((c) => String(c.time).includes('giờ')));
    assert.ok(comments.some((c) => String(c.time).includes('ngày')));
  });

  test('moderation repositories in-memory & DB error fallback branches (reportRepository & appealRepository)', async () => {
    const origRepLen = reportsStore.length;
    const origAppLen = appealsStore.length;
    try {
      // No-pool & failing-pool fallbacks for reportRepository
      const memRep = createReportRepository({ pool: null });
      assert.ok(Array.isArray(await memRep.findAllReports()));
      assert.equal(await memRep.findTargetAuthorId('post', 1), null);
      const createdRep = await memRep.createReport({ targetType: 'post', targetId: 'mem-1', reason: 'toxic' });
      assert.equal(createdRep.fromDb, false);
      const updRep = await memRep.updateReportStatus({ id: createdRep.data.id, status: 'resolved_violation', newLabel: 'Toxic', oldLabel: 'Normal', adminNotes: 'ok' });
      assert.equal(updRep.finalNewLabel, 'Toxic');

      const errPool = { query: async () => { throw new Error('pg err'); }, connect: async () => { throw new Error('conn err'); } };
      const errRep = createReportRepository({ pool: errPool });
      assert.ok(Array.isArray(await errRep.findAllReports()));
      assert.equal(await errRep.findTargetAuthorId('post', 1), null);
      assert.equal((await errRep.createReport({ targetType: 'post', targetId: '1', reason: 'toxic' })).fromDb, false);
      await errRep.updateReportStatus({ id: '999', status: 'resolved_violation', newLabel: 'Toxic', oldLabel: 'Normal' });

      // No-pool & failing-pool fallbacks for appealRepository
      const memApp = createAppealRepository({ pool: null });
      assert.ok(Array.isArray(await memApp.findAllAppeals()));
      const createdApp = await memApp.createAppeal({ contentType: 'post', contentId: 'mem-1', appealReason: 'r' });
      assert.equal(createdApp.fromDb, false);
      const resApp = await memApp.resolveAppeal({ id: createdApp.data.id, status: 'approved', newLabel: 'Normal', adminNotes: 'ok' });
      assert.equal(resApp.finalNewLabel, 'Normal');
      await assert.rejects(() => memApp.resolveAppeal({ id: createdApp.data.id, status: 'rejected' }), (e) => e.statusCode === 409);

      const errApp = createAppealRepository({ pool: errPool });
      assert.ok(Array.isArray(await errApp.findAllAppeals()));
      assert.equal((await errApp.createAppeal({ contentType: 'post', contentId: '1' })).fromDb, false);
    } finally {
      reportsStore.length = origRepLen;
      appealsStore.length = origAppLen;
    }
  });

  test('notificationRepository (interaction filter & createNotification) & notificationsController error catches', async () => {
    const repo = createNotificationRepository({ pool });
    const created = await repo.createNotification({
      recipientId: USERS.regular.id,
      actorId: USERS.admin.id,
      type: 'like',
      content: 'liked your post',
      targetPostId: seed.seedPostId,
    });
    assert.ok(created?.id);

    const interactions = await repo.listByUser({
      recipientId: USERS.regular.id,
      filter: 'interaction',
    });
    assert.ok(interactions.some((item) => item.id === created.id));

    // Cover all 6 catch(error) -> next(error) branches in notificationsController
    const boom = new Error('repo failed');
    const failingRepo = {
      listByUser: async () => { throw boom; },
      getUnreadCount: async () => { throw boom; },
      markAsRead: async () => { throw boom; },
      markAllAsRead: async () => { throw boom; },
      deleteNotification: async () => { throw boom; },
      clearReadNotifications: async () => { throw boom; },
    };
    const ctrl = createNotificationsController({ notificationRepository: failingRepo });
    const calls = [];
    const next = (e) => calls.push(e);
    const req = {
      user: { id: USERS.regular.id },
      query: {},
      params: { id: '1' },
      header: () => null,
    };
    const res = { status: () => res, json: () => res };

    await ctrl.listNotifications(req, res, next);
    await ctrl.getUnreadCount(req, res, next);
    await ctrl.markAsRead(req, res, next);
    await ctrl.markAllAsRead(req, res, next);
    await ctrl.deleteNotification(req, res, next);
    await ctrl.clearReadNotifications(req, res, next);
    assert.equal(calls.length, 6);
  });

  test('post-service controllers (postReactionsController catches & uploadController missing/invalid branches)', async () => {
    const boom = new Error('reaction boom');
    const reactCtrl = createPostReactionsController({
      reactionService: {
        reactToPost: async () => { throw boom; },
        getPostReactions: async () => { throw boom; },
        reactToComment: async () => { throw boom; },
      },
    });
    const nextCalls = [];
    const next = (e) => nextCalls.push(e);
    const reqBase = { user: { id: USERS.regular.id }, params: { postId: '1', commentId: '2' }, body: { type: 'like' } };
    const resStub = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };

    await reactCtrl.listPostReactions(reqBase, resStub, next);
    await reactCtrl.reactToComment(reqBase, resStub, next);
    assert.equal(nextCalls.length, 2);

    // uploadController: missing video file (L36)
    const resNoVideo = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    await uploadController.uploadVideo({ file: null, body: {} }, resNoVideo);
    assert.equal(resNoVideo.statusCode, 400);

    // uploadController: story video > 60s (L72)
    const resBadStory = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    uploadController.uploadStoryMedia(
      { file: { mimetype: 'video/mp4', path: 'https://res.cloudinary.com/demo/v.mp4', filename: 'v1' }, body: { durationSeconds: 95 } },
      resBadStory
    );
    assert.equal(resBadStory.statusCode, 400);

    // uploadController: cleanupToken missing & cloudinary.uploader.destroy throws (L19)
    const origSecret = process.env.JWT_SECRET_KEY;
    const origJwt = process.env.JWT_SECRET;
    const origDestroy = cloudinary.uploader.destroy;
    try {
      process.env.JWT_SECRET_KEY = '';
      process.env.JWT_SECRET = '';
      cloudinary.uploader.destroy = async () => { throw new Error('cloudinary down'); };
      const resNoTicket = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
      await uploadController.uploadImage(
        { user: { id: USERS.regular.id }, file: { filename: 'img1', path: 'https://res.cloudinary.com/demo/img1.png' } },
        resNoTicket
      );
      assert.equal(resNoTicket.statusCode, 503);
    } finally {
      process.env.JWT_SECRET_KEY = origSecret;
      process.env.JWT_SECRET = origJwt;
      cloudinary.uploader.destroy = origDestroy;
    }
  });

  test('backend/server.js (/api/db-test failure & entrypoint) & user-service/server.js entrypoint', async () => {
    // 1. /api/db-test returns 500 when dbPool.connect fails (backend/server.js L60)
    const origConnect = dbPool.connect.bind(dbPool);
    dbPool.connect = async () => { throw new Error('db unreachable'); };
    try {
      const dbFailRes = await request(backendApp).get('/api/db-test');
      assert.equal(dbFailRes.status, 500);
      assert.equal(dbFailRes.body.success, false);
    } finally {
      dbPool.connect = origConnect;
    }

    // 2. Entrypoint boot branches for backend/server.js (L97-102) & services/user-service/server.js (L52-53)
    const origArgv1 = process.argv[1];
    const origNodeEnv = process.env.NODE_ENV;
    const origListen = express.application.listen;
    const listenCalls = [];
    try {
      express.application.listen = function (...args) {
        listenCalls.push(args[0]);
        const cb = args.find((a) => typeof a === 'function');
        if (cb) cb();
        return { close() {} };
      };

      const vitestMod = await import('vitest').catch(() => null);
      process.env.NODE_ENV = 'production';
      process.env.PORT = '5055';
      process.argv[1] = path.resolve(process.cwd(), 'server.js');
      vitestMod?.vi?.resetModules();
      await import('../server.js');

      process.argv[1] = path.resolve(process.cwd(), '../services/user-service/server.js');
      vitestMod?.vi?.resetModules();
      await import('../../services/user-service/server.js');

      process.argv[1] = path.resolve(process.cwd(), '../services/moderation-service/server.js');
      vitestMod?.vi?.resetModules();
      await import('../../services/moderation-service/server.js');

      process.argv[1] = path.resolve(process.cwd(), '../services/post-service/server.js');
      vitestMod?.vi?.resetModules();
      await import('../../services/post-service/server.js');

      assert.ok(listenCalls.length >= 4);
    } finally {
      express.application.listen = origListen;
      process.argv[1] = origArgv1;
      process.env.NODE_ENV = origNodeEnv;
      delete process.env.PORT;
    }

    // 3. backend/server.js centralized 500 error middleware without statusCode (L88, L91)
    const errLayer = backendApp._router?.stack?.find((l) => l.handle?.length === 4);
    if (errLayer) {
      let statusOut = 200;
      let bodyOut = null;
      errLayer.handle(
        new Error('unhandled boom'),
        {},
        { status(c) { statusOut = c; return this; }, json(b) { bodyOut = b; return this; } },
        () => {}
      );
      assert.equal(statusOut, 500);
      assert.equal(bodyOut?.message, 'Đã có lỗi hệ thống');
    }
  });

  test('Branch coverage >= 80% for all remaining folders (moderation routes/controllers/repos, post controllers, user controllers)', async () => {
    // 1. moderation-service/src/routes: default repo fallbacks + listReviewQueue video/null branches
    assert.ok(createAdminRouter({ pool }));
    assert.ok(createAppealsRouter({ pool }));
    assert.ok(createReportsRouter({ pool }));

    const queueRes = await listReviewQueue(
      {
        query: async () => ({
          rows: [
            {
              id: 101,
              content_type: 'post',
              author_id: USERS.regular.id,
              author_name: 'U',
              content: 'vid',
              image_url: null,
              media_type: null,
              video_url: 'https://res.cloudinary.com/demo/v.mp4',
              video_thumbnail_url: null,
              video_duration_seconds: 15,
              model_label: 'safe',
              safe: 0.9,
              nsfw: 0.05,
              violence: 0.05,
              thresholds: null,
              created_at: new Date(),
              status: 'pending_review',
              previous_decision: null,
              appealed_at: null,
            },
          ],
        }),
      },
      'pending_review',
      { type: 'all' }
    );
    assert.equal(queueRes.data[0].mediaType, 'video');
    assert.deepEqual(queueRes.data[0].imageUrls, []);
    assert.equal(queueRes.data[0].videoDurationSeconds, 15);

    // 2. moderation-service/src/controllers: adminController export sparse-field fallbacks (+18 branches)
    const sparseAdminCtrl = createAdminController({
      adminRepository: {
        findAiOverridesForExport: async () => [
          {
            rawText: null,
            imageUrl: null,
            originalAiLabel: null,
            correctedLabel: null,
            contentType: 'other',
            overrideReason: null,
            adminName: null,
            createdAt: null,
          },
        ],
        findUncertainImages: async () => [
          {
            content_type: 'comment',
            author_name: null,
            content: null,
            image_url: null,
            image_moderation_safe: null,
            image_moderation_nsfw: null,
            image_moderation_violence: null,
            created_at: new Date(),
          },
        ],
      },
    });
    const makeRes = () => ({
      headers: {},
      sent: null,
      setHeader(k, v) { this.headers[k] = v; },
      send(d) { this.sent = d; return this; },
      json(d) { this.sent = d; return this; },
      status() { return this; },
    });
    const rCsv = makeRes();
    await sparseAdminCtrl.exportAiOverridesCsv({ query: {} }, rCsv, (e) => { throw e; });
    assert.ok(String(rCsv.sent).includes('Điều Hành Viên Hệ Thống'));

    const rXls = makeRes();
    await sparseAdminCtrl.exportAiOverridesExcel({ query: {} }, rXls, (e) => { throw e; });
    assert.ok(Buffer.isBuffer(rXls.sent));

    const rUnc = makeRes();
    await sparseAdminCtrl.exportUncertainExcel({ query: {} }, rUnc, (e) => { throw e; });
    assert.ok(Buffer.isBuffer(rUnc.sent));

    // 3. moderation-service/src/repositories: appealRepository sparse rows (+24 branches)
    let callIdx = 0;
    const sparseAppealRepo = createAppealRepository({
      pool: {
        query: async () => {
          callIdx += 1;
          if (callIdx === 1) {
            return {
              rows: [
                {
                  id: 1,
                  user_id: USERS.regular.id,
                  user_name: null,
                  user_avatar: null,
                  username: null,
                  content_type: 'post',
                  content_id: 1,
                  target_post_id: null,
                  target_post_content: null,
                  target_post_image: null,
                  target_post_ai_status: 'approved',
                  target_post_image_status: 'safe',
                  target_post_ai_label: null,
                  original_text: 'txt',
                  image_url: null,
                  ai_predicted_label: 'Toxic',
                  ai_confidence: 0,
                  ai_action_taken: 'hide',
                  appeal_reason: 'r',
                  status: 'pending',
                  admin_notes: null,
                  created_at: 'invalid-date',
                },
              ],
            };
          }
          return {
            rows: [
              {
                id: 2,
                group_id: 10,
                group_name: null,
                post_id: 20,
                user_id: USERS.regular.id,
                user_name: null,
                user_avatar: null,
                username: null,
                appeal_reason: 'r2',
                status: 'approved',
                admin_notes: null,
                created_at: 'invalid-date',
                post_content: null,
                post_image_url: null,
                ai_label: null,
                ai_confidence: 0,
                ai_action: null,
                image_moderation: null,
              },
            ],
          };
        },
      },
    });
    const allAppeals = await sparseAppealRepo.findAllAppeals();
    assert.equal(allAppeals.length, 2);

    // 4. post-service/src/controllers: postReactionsController (null), uploadController (null width/height/path/mimetype), storiesController (defaults)
    const rCtrlNull = createPostReactionsController({
      reactionService: { getPostReactions: async () => null },
    });
    const rReact = makeRes();
    await rCtrlNull.listPostReactions({ user: { id: USERS.regular.id }, params: { postId: '1' } }, rReact, (e) => { throw e; });
    assert.deepEqual(rReact.sent?.data, []);

    const rVid = makeRes();
    await uploadController.uploadVideo(
      { file: { path: '', filename: 'v2', mimetype: 'video/mp4', size: 100 }, body: { durationSeconds: 10 } },
      rVid
    );
    assert.equal(rVid.sent?.thumbnailUrl, null);
    assert.equal(rVid.sent?.width, null);
    assert.equal(rVid.sent?.height, null);

    const rStory = makeRes();
    uploadController.uploadStoryMedia(
      { file: { path: 'https://res.cloudinary.com/demo/s.jpg', filename: 's1', mimetype: '' }, body: {} },
      rStory
    );
    assert.equal(rStory.sent?.mediaType, 'image');

    const storiesCtrl = createStoriesController({
      storyService: {
        createStory: async () => ({ nudge: true }),
        reactToStory: async (args) => ({ reactionType: args.reactionType }),
      },
    });
    const rStNudge = makeRes();
    await storiesCtrl.createStory({ user: { id: USERS.regular.id }, body: {} }, rStNudge, (e) => { throw e; });
    assert.equal(rStNudge.sent?.warningType, 'violence');
    const rStReact = makeRes();
    await storiesCtrl.reactToStory({ user: { id: USERS.regular.id }, params: { storyId: '1' }, body: {} }, rStReact, (e) => { throw e; });
    assert.equal(rStReact.sent?.data?.reactionType, 'like');

    // 5. user-service/src/controllers: usersController getUserPosts sparse post fields (+18 branches)
    const sparseUsersCtrl = createUsersController({
      userRepository: {
        findUserPosts: async () => [
          {
            id: 1,
            author_id: USERS.regular.id,
            full_name: 'U',
            username: 'u',
            avatar_url: null,
            is_verified: false,
            content: 'hi',
            image_url: null,
            privacy: null,
            image_moderation_status: 'safe',
            image_moderation_label: null,
            image_moderation_safe: 0.9,
            image_moderation_nsfw: 0.05,
            image_moderation_violence: 0.05,
            image_moderation_thresholds: null,
            image_moderation_appealed_at: null,
            created_at: new Date(),
            likes_count: 0,
            comments_count: 0,
            shares_count: 0,
            my_reaction: null,
            reaction_counts: null,
            is_saved: true,
            is_pinned: true,
            pinned_at: null,
            ai_status: null,
            ai_label: null,
            ai_confidence: null,
            comments: null,
          },
        ],
      },
    });
    const rUserPosts = makeRes();
    await sparseUsersCtrl.getUserPosts({ params: { userId: USERS.regular.id }, user: { id: USERS.regular.id } }, rUserPosts, (e) => { throw e; });
    assert.equal(rUserPosts.sent?.data?.length, 1);
    assert.equal(rUserPosts.sent?.data[0].privacy, 'public');
  });
});
