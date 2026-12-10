import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import cloudinary from '../../src/config/cloudinary.js';
import { createUsersController, formatUserProfile, formatFriend } from '../../../services/user-service/src/controllers/usersController.js';
import { createUserRepository } from '../../../services/user-service/src/repositories/userRepository.js';
import { createNotificationsController } from '../../../services/notification-service/src/controllers/notificationsController.js';
import { createNotificationRepository } from '../../../services/notification-service/src/repositories/notificationRepository.js';
import { createStoriesController } from '../../../services/post-service/src/controllers/storiesController.js';
import { createPostsController } from '../../../services/post-service/src/controllers/postsController.js';
import { createPostReactionsController } from '../../../services/post-service/src/controllers/postReactionsController.js';
import { uploadController } from '../../../services/post-service/src/controllers/uploadController.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

function makeMockPool(handler) {
  return { query: async (sql, params = []) => handler(String(sql), params) };
}

describe('Notifications, Stories, Posts, Reactions and Upload controllers unit tests', () => {
  test('notificationRepository, notificationsController, storiesController, postReactionsController, postsController & uploadController unit coverage', async () => {
    const now = Date.now();
    const notifRows = [
      { id: 1, type: 'system', content: 'sys', is_read: false, created_at: new Date(now - 30000).toISOString(), actor_id: null, target_post_id: 10, post_content: 'A'.repeat(80), post_ai_status: 'approved' },
      { id: 2, type: 'like', content: 'liked', is_read: true, created_at: new Date(now - 300000).toISOString(), actor_id: U2, actor_name: 'Bob', target_post_id: 11, post_ai_status: 'hidden', post_ai_label: 'Violence' },
      { id: 3, type: 'comment', content: 'c', is_read: false, created_at: new Date(now - 7200000).toISOString(), actor_id: null },
      { id: 4, type: 'like', content: 'd', is_read: false, created_at: new Date(now - 3 * 86400000).toISOString(), actor_id: U2 },
      { id: 5, type: 'like', content: 'w', is_read: false, created_at: new Date(now - 14 * 86400000).toISOString(), actor_id: U2 },
      { id: 6, type: 'like', content: 'm', is_read: false, created_at: new Date(now - 60 * 86400000).toISOString(), actor_id: U2 },
      { id: 7, type: 'like', content: 'y', is_read: false, created_at: new Date(now - 400 * 86400000).toISOString(), actor_id: U2 },
    ];
    const nPool = makeMockPool((sql) => {
      if (sql.includes('SELECT COUNT')) return { rows: [{ count: 4 }] };
      if (sql.includes('INSERT INTO notifications')) return { rows: [{ id: 99 }] };
      if (sql.includes('UPDATE notifications') || sql.includes('DELETE FROM notifications')) return { rows: [{ id: 1 }] };
      return { rows: notifRows };
    });
    const nRepo = createNotificationRepository({ pool: nPool });
    for (const filter of ['all', 'unread', 'interaction', 'system']) {
      assert.equal((await nRepo.listByUser({ recipientId: U1, filter })).length, 7);
    }
    assert.equal(await nRepo.getUnreadCount(U1), 4);
    assert.ok(await nRepo.markAsRead({ id: 1, recipientId: U1 }));
    assert.equal(await nRepo.markAllAsRead({ recipientId: U1 }), 1);
    assert.ok(await nRepo.deleteNotification({ id: 1, recipientId: U1 }));
    assert.equal(await nRepo.clearReadNotifications({ recipientId: U1 }), 1);
    assert.equal((await nRepo.createNotification({ recipientId: U1, type: 'like', content: 'c' })).id, 99);

    const nCtrl = createNotificationsController({ notificationRepository: nRepo });
    let res = makeRes();
    await nCtrl.listNotifications({ user: { id: U1 }, header: () => U2, query: {} }, res, () => {});
    assert.equal(res.statusCode, 401);
    res = makeRes();
    await nCtrl.listNotifications({ user: { id: U1 }, header: () => null, query: {} }, res, () => {});
    assert.equal(res.body.data.length, 7);
    res = makeRes();
    await nCtrl.getUnreadCount({ user: { id: U1 }, header: () => U2 }, res, () => {});
    assert.equal(res.statusCode, 401);
    res = makeRes();
    await nCtrl.getUnreadCount({ user: { id: U1 }, header: () => null }, res, () => {});
    assert.equal(res.body.unreadCount, 4);
    res = makeRes();
    await nCtrl.markAsRead({ user: { id: U1 }, params: { id: 1 } }, res, () => {});
    assert.equal(res.body.success, true);
    res = makeRes();
    await nCtrl.markAllAsRead({ user: { id: U1 } }, res, () => {});
    assert.equal(res.body.unreadCount, 0);
    res = makeRes();
    await nCtrl.deleteNotification({ user: { id: U1 }, params: { id: 1 } }, res, () => {});
    assert.equal(res.body.success, true);
    res = makeRes();
    await nCtrl.clearReadNotifications({ user: { id: U1 } }, res, () => {});
    assert.equal(res.body.success, true);

    // storiesController
    let storyMode = 'ok';
    const sCtrl = createStoriesController({
      storyService: {
        createStory: async () => {
          if (storyMode === 'nudge') return { nudge: true, warningType: 'toxic' };
          if (storyMode === 'cooldown') { const e = new Error('cd'); e.cooldown = { status: 'cooldown' }; throw e; }
          return { id: 1, ai_status: 'approved' };
        },
        listFeedStories: async () => [],
        getUserStories: async () => null,
        listMyArchive: async () => [],
        getStoryById: async () => ({ id: 1 }),
        viewStory: async () => ({ success: true }),
        getStoryViewers: async () => [],
        reactToStory: async () => ({ reactionsCount: 1 }),
        deleteStory: async () => true,
        interactWidget: async () => ({ ok: true }),
      },
    });
    const sReq = { user: { id: U1 }, params: { storyId: '1', userId: U1 }, query: {}, body: { storyType: 'text', textContent: 'Hi' } };
    res = makeRes(); await sCtrl.createStory(sReq, res, () => {}); assert.equal(res.statusCode, 201);
    storyMode = 'nudge'; res = makeRes(); await sCtrl.createStory(sReq, res, () => {}); assert.equal(res.body.nudge, true);
    storyMode = 'cooldown'; res = makeRes(); await sCtrl.createStory(sReq, res, () => {}); assert.equal(res.statusCode, 403);
    for (const fn of ['listFeedStories', 'getUserStories', 'listMyArchive', 'getStory', 'markViewed', 'getViewers', 'reactToStory', 'deleteStory', 'interactWidget']) {
      res = makeRes();
      await sCtrl[fn](sReq, res, () => {});
      assert.equal(res.statusCode, 200);
    }

    // postReactionsController
    const prCtrl = createPostReactionsController({
      reactionService: {
        reactToPost: async () => ({ myReaction: 'like' }),
        getPostReactions: async () => [{ id: U1 }],
        reactToComment: async () => ({ myReaction: 'love' }),
      },
    });
    res = makeRes(); await prCtrl.reactToPost({ user: { id: U1 }, params: { postId: '1' }, body: { type: 'like' } }, res, () => {}); assert.equal(res.body.success, true);
    res = makeRes(); await prCtrl.listPostReactions({ user: { id: U1 }, params: { postId: '1' } }, res, () => {}); assert.equal(res.body.data.length, 1);
    res = makeRes(); await prCtrl.reactToComment({ user: { id: U1 }, params: { postId: '1', commentId: '2' }, body: { type: 'love' } }, res, () => {}); assert.equal(res.body.success, true);
    const noReactions = createPostReactionsController({ reactionService: { reactToPost: async () => ({}), getPostReactions: async () => null, reactToComment: async () => ({}) } });
    res = makeRes(); await noReactions.listPostReactions({ params: { postId: '1' } }, res, () => {}); assert.deepEqual(res.body.data, []);
    const reactionFailure = Error('reaction service failure');
    const failedReactions = createPostReactionsController({ reactionService: Object.fromEntries(['reactToPost', 'getPostReactions', 'reactToComment'].map((method) => [method, async () => { throw reactionFailure; }])) });
    for (const [method, request] of [['reactToPost', { params: { postId: '1' } }], ['listPostReactions', { params: { postId: '1' } }], ['reactToComment', { params: { postId: '1', commentId: '2' } }]]) {
      let forwarded;
      await failedReactions[method](request, makeRes(), (error) => { forwarded = error; });
      assert.equal(forwarded, reactionFailure);
    }
    const storyFailure = Error('story service failure');
    const failedStories = createStoriesController({ storyService: Object.fromEntries(['createStory', 'listFeedStories', 'getUserStories', 'listMyArchive', 'getStoryById', 'viewStory', 'getStoryViewers', 'reactToStory', 'deleteStory', 'interactWidget'].map((method) => [method, async () => { throw storyFailure; }])) });
    for (const method of ['createStory', 'listFeedStories', 'getUserStories', 'listMyArchive', 'getStory', 'markViewed', 'getViewers', 'reactToStory', 'deleteStory', 'interactWidget']) {
      let forwarded;
      await failedStories[method](sReq, makeRes(), (error) => { forwarded = error; });
      assert.equal(forwarded, storyFailure);
    }

    // uploadController
    const origDestroy = cloudinary.uploader.destroy;
    cloudinary.uploader.destroy = async () => ({ result: 'ok' });
    const prevSecret = process.env.CLOUDINARY_API_SECRET;
    process.env.CLOUDINARY_API_SECRET = 'unit-test-cloudinary-secret-key-at-least-32-chars';
    try {
      res = makeRes(); await uploadController.uploadImage({ user: { id: U1 } }, res); assert.equal(res.statusCode, 400);
      res = makeRes(); await uploadController.uploadImage({ user: { id: U1 }, file: { filename: 'nexussocial_uploads/a', path: 'https://res.cloudinary.com/a.png' } }, res); assert.equal(res.body.success, true);
      res = makeRes(); await uploadController.uploadImage({ user: { id: U1 }, file: { filename: 'bad/a', path: 'https://res.cloudinary.com/a.png' } }, res); assert.equal(res.statusCode, 503);
      cloudinary.uploader.destroy = async () => { throw new Error('destroy unavailable'); };
      res = makeRes(); await uploadController.uploadImage({ user: { id: U1 }, file: { filename: 'bad/b', path: 'https://res.cloudinary.com/b.png' } }, res); assert.equal(res.statusCode, 503);
      cloudinary.uploader.destroy = origDestroy;
      res = makeRes(); await uploadController.uploadVideo({}, res); assert.equal(res.statusCode, 400);
      res = makeRes(); await uploadController.uploadVideo({ file: { filename: 'vbad', path: 'https://res.cloudinary.com/vbad.mp4' }, body: { durationSeconds: '0' } }, res); assert.equal(res.statusCode, 400);
      res = makeRes(); await uploadController.uploadVideo({ file: { filename: 'v1', path: null, mimetype: 'video/mp4', size: 20 }, body: { durationSeconds: '5', width: 'invalid', height: '480' } }, res); assert.equal(res.body.mediaType, 'video'); assert.equal(res.body.thumbnailUrl, null); assert.equal(res.body.width, null); assert.equal(res.body.height, 480);
      res = makeRes(); uploadController.uploadStoryMedia({}, res); assert.equal(res.statusCode, 400);
      res = makeRes(); uploadController.uploadStoryMedia({ file: { filename: 'sbad', path: 'https://res.cloudinary.com/sbad.mp4', mimetype: 'video/mp4', size: 20 }, body: { durationSeconds: '0' } }, res); assert.equal(res.statusCode, 400);
      res = makeRes(); uploadController.uploadStoryMedia({ file: { filename: 's1', path: 'https://res.cloudinary.com/s1.png', mimetype: 'image/png', size: 10 } }, res); assert.equal(res.body.mediaType, 'image');
      res = makeRes(); uploadController.uploadStoryMedia({ body: { durationSeconds: '5' }, file: { filename: 's2', path: 'https://res.cloudinary.com/s2.mp4', mimetype: 'video/mp4', size: 20 } }, res); assert.equal(res.body.mediaType, 'video');
    } finally {
      cloudinary.uploader.destroy = origDestroy;
      process.env.CLOUDINARY_API_SECRET = prevSecret;
    }

    // postsController editComment, sharePost, toggleSavePost, getSavedPosts, togglePinPost, createComment blacklist/violence
    const cmtPool = makeMockPool((sql) => {
      if (sql.includes('filter_keywords')) return { rows: [{ filter_keywords: 'spamword' }] };
      if (sql.includes('UPDATE users') && sql.includes('trust_score')) return { rows: [{ id: U1, trust_score: 90, status: 'active' }] };
      return { rows: [] };
    });
    const fakePostRepo = {
      pool: cmtPool,
      findById: async () => ({ id: 10, author_id: U2, privacy: 'public', ai_status: 'approved' }),
      findCommentById: async () => ({ id: 30, post_id: 10, author_id: U1, content: 'old', ai_label: 'Normal', is_hidden: false, ai_status: 'approved' }),
      createComment: async (input) => ({ id: 31, post_id: 10, author_id: U1, full_name: 'Alice', content: input.content, ai_label: input.aiLabel, ai_status: input.aiStatus, is_hidden: input.isHidden, is_soft_hidden: input.isSoftHidden, created_at: new Date().toISOString() }),
      updateComment: async (input) => ({ id: 30, post_id: 10, author_id: U1, full_name: 'Alice', content: input.content, ai_label: input.aiLabel, ai_status: input.aiStatus, is_hidden: input.isHidden, is_soft_hidden: input.isSoftHidden, created_at: new Date().toISOString() }),
      toggleSavePost: async () => ({ isSaved: true }),
      getSavedPosts: async () => [{ id: 10, author_id: U1, content: 'saved', created_at: new Date().toISOString() }],
    };
    const fakePostSvc = {
      sharePost: async () => ({ id: 12, author_id: U1, content: 'shared', created_at: new Date().toISOString() }),
      togglePinPost: async () => ({ id: 10, author_id: U1, content: 'pinned', is_pinned: true, created_at: new Date().toISOString() }),
    };
    const pCtrl = createPostsController({ postService: fakePostSvc, postRepository: fakePostRepo });
    const cReq = { user: { id: U1, status: 'active' }, params: { postId: '10', commentId: '30' }, body: { content: 'contains spamword', forceComment: false } };
    res = makeRes(); await pCtrl.createComment(cReq, res, () => {}); assert.equal(res.body.warningType, 'keyword_blacklist');
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: 'contains spamword', forceComment: true } }, res, () => {}); assert.equal(res.body.isAuthorBlacklisted, true);
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: 'Tao sẽ giết chết mày', forceComment: true } }, res, () => {}); assert.equal(res.statusCode, 403);
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: 'Bình luận an toàn' } }, res, () => {}); assert.equal(res.statusCode, 201);
    res = makeRes(); await pCtrl.editComment({ ...cReq, body: { content: 'Đồ điên khùng', forceComment: false } }, res, () => {}); assert.equal(res.body.nudge, true);
    res = makeRes(); await pCtrl.editComment({ ...cReq, body: { content: 'Đồ điên khùng', forceComment: true } }, res, () => {}); assert.equal(res.body.success, true);

    // Extra createComment & editComment error/validation/nudge branches in postsController
    res = makeRes(); await pCtrl.createComment({ ...cReq, user: { id: U1, status: 'banned' } }, res, () => {}); assert.equal(res.statusCode, 403);
    res = makeRes(); await pCtrl.createComment({ ...cReq, user: { id: U1, status: 'cooldown', cooldown_until: new Date(Date.now() + 60000).toISOString() } }, res, () => {}); assert.equal(res.statusCode, 403);
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: '   ' } }, res, () => {}); assert.equal(res.statusCode, 400);
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: 'Đồ súc vật phản động', forceComment: false } }, res, () => {}); assert.equal(res.body.warningType, 'hate_speech');
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: 'Tao sẽ giết mày', forceComment: false } }, res, () => {}); assert.equal(res.body.warningType, 'violence');
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: 'Đồ điên khùng', forceComment: false } }, res, () => {}); assert.equal(res.body.warningType, 'toxic');
    res = makeRes(); await pCtrl.createComment({ ...cReq, body: { content: 'Đồ súc vật phản động', forceComment: true } }, res, () => {}); assert.equal(res.statusCode, 201);

    const pCtrlWithVisible = createPostsController({
      postService: { ...fakePostSvc, getVisiblePost: async () => ({ id: 10, author_id: U1, image_moderation_status: 'rejected_admin' }) },
      postRepository: fakePostRepo,
    });
    res = makeRes(); await pCtrlWithVisible.createComment(cReq, res, () => {}); assert.equal(res.statusCode, 409);
    const pCtrlMissingPost = createPostsController({
      postService: { ...fakePostSvc, getVisiblePost: async () => { const e = new Error('not found'); e.statusCode = 404; throw e; } },
      postRepository: fakePostRepo,
    });
    res = makeRes(); await pCtrlMissingPost.createComment(cReq, res, () => {}); assert.equal(res.statusCode, 404);

    res = makeRes(); await pCtrl.editComment({ ...cReq, user: null }, res, () => {}); assert.equal(res.statusCode, 401);
    res = makeRes(); await pCtrl.editComment({ ...cReq, user: { id: U1, status: 'banned' } }, res, () => {}); assert.equal(res.statusCode, 403);
    res = makeRes(); await pCtrl.editComment({ ...cReq, user: { id: U1, status: 'cooldown', cooldown_until: new Date(Date.now() + 60000).toISOString() } }, res, () => {}); assert.equal(res.statusCode, 403);
    res = makeRes(); await pCtrl.editComment({ ...cReq, user: { id: U2, status: 'active' } }, res, () => {}); assert.equal(res.statusCode, 403);
    res = makeRes(); await pCtrl.editComment({ ...cReq, body: { content: '   ' } }, res, () => {}); assert.equal(res.statusCode, 400);
    res = makeRes(); await pCtrl.editComment({ ...cReq, params: { postId: '999', commentId: '30' } }, res, () => {}); assert.equal(res.statusCode, 404);

    res = makeRes(); await pCtrl.sharePost(cReq, res, () => {}); assert.equal(res.statusCode, 201);
    res = makeRes(); await pCtrl.toggleSavePost(cReq, res, () => {}); assert.equal(res.body.isSaved, true);
    res = makeRes(); await pCtrl.getSavedPosts(cReq, res, () => {}); assert.equal(res.body.data.length, 1);
    res = makeRes(); await pCtrl.togglePinPost({ ...cReq, body: { isPinned: true } }, res, () => {}); assert.equal(res.body.isPinned, true);

    // Extra postsController guard branches (authorFilterKeywords array/string, banned/missing user, invalid parent, 409 review, next(err))
    res = makeRes();
    await pCtrl.createComment({ ...cReq, user: { ...cReq.user, status: 'banned' }, body: { content: 'hi' } }, res, () => {});
    assert.equal(res.statusCode, 403);

    const U3 = '99999999-9999-4999-8999-999999999999';
    res = makeRes();
    await pCtrl.createComment({ ...cReq, user: { id: U3, full_name: 'Other', status: 'active' }, body: { content: 'clean comment', authorFilterKeywords: ['spam', ' '] } }, res, () => {});
    assert.equal(res.statusCode, 201);

    res = makeRes();
    await pCtrl.createComment({ ...cReq, user: { id: U3, full_name: 'Other', status: 'active' }, body: { content: 'contains badword here', authorFilterKeywords: 'badword, other' } }, res, () => {});
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.warningType, 'keyword_blacklist');

    res = makeRes();
    await pCtrl.editComment({ ...cReq, user: null, params: { postId: '10', commentId: '30' }, body: { content: 'x' } }, res, () => {});
    assert.equal(res.statusCode, 401);

    res = makeRes();
    await pCtrl.editComment({ ...cReq, user: { id: U1, status: 'banned' }, params: { postId: '10', commentId: '30' }, body: { content: 'x' } }, res, () => {});
    assert.equal(res.statusCode, 403);

    const errCtrl = createPostsController({
      postService: {
        listVisiblePosts: async () => { throw new Error('list fail'); },
        getVisiblePost: async () => ({ id: 10, author_id: U1, image_moderation_status: 'rejected_admin' }),
        sharePost: async () => { throw new Error('share fail'); },
        togglePinPost: async () => { throw new Error('pin fail'); },
      },
      postRepository: {
        getSavedPosts: async () => { throw new Error('saved fail'); },
        toggleSavePost: async () => { throw new Error('toggle fail'); },
        findCommentById: async () => null,
        updateComment: async () => null,
      },
    });
    res = makeRes();
    await errCtrl.createComment({ ...cReq, params: { postId: '10' }, body: { content: 'hi' } }, res, () => {});
    assert.equal(res.statusCode, 409);

    let forwardedCount = 0;
    await errCtrl.listPosts(cReq, makeRes(), () => { forwardedCount++; });
    await errCtrl.sharePost(cReq, makeRes(), () => { forwardedCount++; });
    await errCtrl.getSavedPosts(cReq, makeRes(), () => { forwardedCount++; });
    await errCtrl.toggleSavePost(cReq, makeRes(), () => { forwardedCount++; });
    await errCtrl.togglePinPost(cReq, makeRes(), () => { forwardedCount++; });
    assert.equal(forwardedCount, 5);
  });
});
