import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';
import {
  validateVideoMetadata,
  sampleVideoTimestamps,
  buildCloudinaryFrameUrl,
  extractVideoFrameUrls,
  moderateVideoFrames,
} from '../src/services/videoModerationService.js';
import { extractVideoFrames, moderateStoryMedia } from '../src/services/storyModerationService.js';
import { listReviewQueue } from '../../services/moderation-service/src/routes/imageModerationRouter.js';
import { attachRealtimePublisher, startRealtimeListener } from '../src/services/postgresRealtimeBridge.js';
import { moderationRejectionNotification, getModerationNoticeText } from '../../shared/moderationNoticeText.js';
import { normalizeSingleLineText, normalizeBioText, validateBackendProfileUpdate } from '../src/utils/profileValidation.js';

describe('Branch Coverage 80% Boost — Real HTTP + PostgreSQL Integration Flows', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  test('Reports API: post, comment & message reports across all resolution modes (Violence, Hate Speech, Toxic+NSFW, Normal restore, dismissed)', async () => {
    // Prepare post with image, comment with image, and a private message
    await pool.query(
      `UPDATE posts SET image_url = 'https://cdn.wings.test/p.jpg', image_moderation_status = 'safe', image_moderation_label = 'safe' WHERE id = $1`,
      [seed.seedPostId]
    );
    const cmtRes = await pool.query(
      `INSERT INTO comments (post_id, author_id, content, image_url, image_moderation_status, image_moderation_label, ai_label, ai_status)
       VALUES ($1, $2, 'Bình luận thử nghiệm', 'https://cdn.wings.test/c.jpg', 'sensitive', 'nsfw', 'Normal', 'approved')
       RETURNING id`,
      [seed.seedPostId, USERS.regular.id]
    );
    const commentId = cmtRes.rows[0].id;

    // Insert a conversation & message if messages table exists
    let messageId = null;
    try {
      const msgRes = await pool.query(
        `INSERT INTO messages (sender_id, receiver_id, content)
         VALUES ($1, $2, 'Liên hệ 0912345678 ngay')
         RETURNING id`,
        [USERS.regular.id, USERS.regular2.id]
      );
      messageId = msgRes.rows[0].id;
    } catch {
      // Some schemas require conversation_id
      try {
        const convRes = await pool.query(
          `INSERT INTO conversations (is_group, name) VALUES (FALSE, 'Direct') RETURNING id`
        );
        const msgRes = await pool.query(
          `INSERT INTO messages (conversation_id, sender_id, receiver_id, content)
           VALUES ($1, $2, $3, 'Liên hệ 0912345678 ngay')
           RETURNING id`,
          [convRes.rows[0].id, USERS.regular.id, USERS.regular2.id]
        );
        messageId = msgRes.rows[0].id;
      } catch {
        messageId = null;
      }
    }

    // 1. Report post (reason: violence)
    const rPost = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({
        targetType: 'post',
        targetId: String(seed.seedPostId),
        reason: 'violence',
        details: 'Đe dọa bạo lực',
        contentExcerpt: 'Bài viết bạo lực',
      });
    assert.equal(rPost.status, 200);
    const postRepId = rPost.body.data.id;

    // 2. Report comment (reason: nsfw)
    const rCmt = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({
        targetType: 'comment',
        targetId: String(commentId),
        reason: 'nsfw',
        details: 'Ảnh nhạy cảm',
        contentExcerpt: 'Bình luận thử nghiệm',
      });
    assert.equal(rCmt.status, 200);
    const cmtRepId = rCmt.body.data.id;

    // 3. Report message (reason: toxic)
    let msgRepId = null;
    if (messageId) {
      const rMsg = await request(app)
        .post('/api/reports')
        .set('Authorization', authHeader('user2'))
        .send({
          targetType: 'message',
          targetId: String(messageId),
          reason: 'toxic',
          details: 'Quấy rối qua tin nhắn',
          contentExcerpt: 'Liên hệ 0912345678 ngay',
        });
      assert.equal(rMsg.status, 200);
      msgRepId = rMsg.body.data.id;
    }

    // GET /api/reports exercises findAllReports read-model mapping for post, comment, message
    const listRes = await request(app)
      .get('/api/reports')
      .set('Authorization', authHeader('moderator'));
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.data.length >= 2);

    // Resolve post report as Violence + image Violence -> cooldown + trust penalty + text/image override logs
    const resPostViol = await request(app)
      .patch(`/api/reports/${postRepId}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Violence',
        oldLabel: 'Normal',
        newImageLabel: 'Violence',
        oldImageLabel: 'Clean',
        textAction: { changed: true, newLabel: 'Violence', oldLabel: 'Normal' },
        imageAction: { changed: true, newLabel: 'Violence', oldLabel: 'Clean' },
        adminNotes: 'Bạo lực nghiêm trọng',
      });
    assert.equal(resPostViol.status, 200);

    // Resolve post report back to Normal + Clean -> restores post, clears cooldown, refunds trust
    const resPostClean = await request(app)
      .patch(`/api/reports/${postRepId}`)
      .set('Authorization', authHeader('admin'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Normal',
        oldLabel: 'Violence',
        newImageLabel: 'Clean',
        oldImageLabel: 'Violence',
        adminNotes: 'Thẩm định lại an toàn',
      });
    assert.equal(resPostClean.status, 200);

    // Dismiss post report -> restoreReportedTextModeration + notify reporter
    const resPostDismiss = await request(app)
      .patch(`/api/reports/${postRepId}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'dismissed',
        adminNotes: 'Không vi phạm',
      });
    assert.equal(resPostDismiss.status, 200);

    // Comment report: Toxic + NSFW (soft hidden) -> Violence (hidden + cooldown) -> Normal (restore)
    const resCmtToxic = await request(app)
      .patch(`/api/reports/${cmtRepId}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Toxic',
        oldLabel: 'Normal',
        newImageLabel: 'NSFW',
        oldImageLabel: 'Clean',
        imageAction: { changed: true, newLabel: 'NSFW', oldLabel: 'Clean' },
      });
    assert.equal(resCmtToxic.status, 200);

    const resCmtViol = await request(app)
      .patch(`/api/reports/${cmtRepId}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Violence',
        oldLabel: 'Toxic',
        textAction: { changed: false, newLabel: 'Violence', oldLabel: 'Violence' },
        imageAction: { changed: false },
      });
    assert.equal(resCmtViol.status, 200);

    const resCmtClean = await request(app)
      .patch(`/api/reports/${cmtRepId}`)
      .set('Authorization', authHeader('admin'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Normal',
        oldLabel: 'Violence',
      });
    assert.equal(resCmtClean.status, 200);

    // Message report resolution
    if (msgRepId) {
      const resMsg = await request(app)
        .patch(`/api/reports/${msgRepId}`)
        .set('Authorization', authHeader('moderator'))
        .send({
          status: 'resolved_violation',
          newLabel: 'Toxic',
          oldLabel: 'Normal',
        });
      assert.equal(resMsg.status, 200);
    }
  });

  test('Appeals API: regular post/comment appeals + community_group_appeals across approved (Normal/Violence/Hate Speech/Toxic), rejected, 404 & 409', async () => {
    // Seed a comment and 4 appeals for comments + posts
    const cmtRes = await pool.query(
      `INSERT INTO comments (post_id, author_id, content, ai_label, is_hidden, ai_status)
       VALUES ($1, $2, 'Comment bị ẩn', 'Violence', TRUE, 'hidden') RETURNING id`,
      [seed.seedPostId, USERS.regular.id]
    );
    const commentId = cmtRes.rows[0].id;

    // Create & resolve regular appeals sequentially so idx_unique_pending_appeal allows each PG insert
    const makeAndResolveAppeal = async (contentType, contentId, label, resolveBody) => {
      const r = await request(app)
        .post('/api/appeals')
        .set('Authorization', authHeader('user'))
        .send({
          contentType,
          contentId: String(contentId),
          originalText: 'Nội dung kháng cáo',
          aiPredictedLabel: label,
          aiConfidence: 0.91,
          aiActionTaken: 'hidden',
          appealReason: 'Xin xem xét lại giúp tôi',
        });
      assert.equal(r.status, 200);
      const id = r.body.data.id;
      const res = await request(app)
        .patch(`/api/appeals/${id}`)
        .set('Authorization', authHeader('admin'))
        .send(resolveBody);
      assert.equal(res.status, 200, JSON.stringify(res.body));
      return id;
    };

    await makeAndResolveAppeal('post', seed.seedPostId, 'Toxic', { status: 'approved', newLabel: 'Violence' });
    await makeAndResolveAppeal('post', seed.seedPostId, 'Violence', { status: 'approved', newLabel: 'Hate Speech' });
    await makeAndResolveAppeal('post', seed.seedPostId, 'Hate Speech', { status: 'approved', newLabel: 'Toxic' });
    const aPostRej = await makeAndResolveAppeal('post', seed.seedPostId, 'Toxic', { status: 'rejected' });
    await makeAndResolveAppeal('comment', commentId, 'Violence', { status: 'approved', newLabel: 'Normal' });
    await makeAndResolveAppeal('comment', commentId, 'Toxic', { status: 'approved', newLabel: 'Violence' });
    await makeAndResolveAppeal('comment', commentId, 'Toxic', { status: 'approved', newLabel: 'Hate Speech' });
    await makeAndResolveAppeal('comment', commentId, 'Hate Speech', { status: 'approved', newLabel: 'Toxic' });
    await makeAndResolveAppeal('comment', commentId, 'Toxic', { status: 'rejected' });

    // Clear prior Violence cooldown from the comment-appeal checks above before testing group appeals
    await pool.query(
      `UPDATE users SET status = 'active', cooldown_until = NULL, cooldown_reason = NULL WHERE id = $1`,
      [USERS.regular.id]
    );

    // Create community group via API, group posts & community_group_appeals
    const grpRes = await request(app)
      .post('/api/groups')
      .set('Authorization', authHeader('user'))
      .send({ name: 'Nhóm Kháng Cáo', description: 'Mô tả', privacy: 'public' });
    assert.equal(grpRes.status, 201, JSON.stringify(grpRes.body));
    const groupId = grpRes.body.data.id;
    const gPost1 = await pool.query(
      `INSERT INTO community_group_posts (group_id, author_id, content, image_url, review_status, ai_label, ai_confidence, image_moderation)
       VALUES ($1, $2, 'Bài nhóm bị ẩn', 'https://cdn.wings.test/gp.jpg', 'rejected', 'Normal', 0.88, $3::jsonb) RETURNING id`,
      [groupId, USERS.regular.id, JSON.stringify({ decision: 'rejected', confidence: 0.91, confidenceLabel: 'Bạo lực' })]
    );
    const gPost2 = await pool.query(
      `INSERT INTO community_group_posts (group_id, author_id, content, review_status, ai_label, ai_confidence, image_moderation)
       VALUES ($1, $2, 'Bài nhóm nhạy cảm', 'pending', 'Normal', 0.85, $3::jsonb) RETURNING id`,
      [groupId, USERS.regular.id, JSON.stringify({ decision: 'pending_review', confidence: 0.85, confidenceLabel: 'Nhạy cảm' })]
    );
    const gpId1 = gPost1.rows[0].id;
    const gpId2 = gPost2.rows[0].id;

    const mkGroupAppeal = async (postId) => {
      const r = await pool.query(
        `INSERT INTO community_group_appeals (group_id, post_id, user_id, appeal_reason, status)
         VALUES ($1, $2, $3, 'Kháng cáo bài viết nhóm', 'pending') RETURNING id`,
        [groupId, postId, USERS.regular.id]
      );
      return `group-appeal-${r.rows[0].id}`;
    };
    const gaNorm = await mkGroupAppeal(gpId1);
    const gaViol = await mkGroupAppeal(gpId2);

    // GET /api/appeals lists both core and group appeals with effectiveLabel mapping
    const listRes = await request(app)
      .get('/api/appeals')
      .set('Authorization', authHeader('admin'));
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.data.some((a) => a.id === gaNorm && a.aiPredictedLabel === 'Violence'));
    assert.ok(listRes.body.data.some((a) => a.id === gaViol && a.aiPredictedLabel === 'Toxic'));

    // 409 duplicate & 404 missing on regular appeals
    assert.equal((await request(app).patch(`/api/appeals/${aPostRej}`).set('Authorization', authHeader('admin')).send({ status: 'approved', newLabel: 'Normal' })).status, 409);
    assert.equal((await request(app).patch(`/api/appeals/999999`).set('Authorization', authHeader('admin')).send({ status: 'approved', newLabel: 'Normal' })).status, 404);

    // Resolve group appeals sequentially so idx_unique_pending_group_appeal is satisfied
    assert.equal((await request(app).patch(`/api/appeals/${gaNorm}`).set('Authorization', authHeader('admin')).send({ status: 'approved', newLabel: 'Normal' })).status, 200);
    assert.equal((await request(app).patch(`/api/appeals/${gaViol}`).set('Authorization', authHeader('admin')).send({ status: 'approved', newLabel: 'Violence' })).status, 200);
    const gaHate = await mkGroupAppeal(gpId1);
    assert.equal((await request(app).patch(`/api/appeals/${gaHate}`).set('Authorization', authHeader('admin')).send({ status: 'approved', newLabel: 'Hate Speech' })).status, 200);
    const gaToxic = await mkGroupAppeal(gpId2);
    assert.equal((await request(app).patch(`/api/appeals/${gaToxic}`).set('Authorization', authHeader('admin')).send({ status: 'approved', newLabel: 'Toxic' })).status, 200);
    const gaRej = await mkGroupAppeal(gpId1);
    assert.equal((await request(app).patch(`/api/appeals/${gaRej}`).set('Authorization', authHeader('admin')).send({ status: 'rejected' })).status, 200);
    assert.equal((await request(app).patch(`/api/appeals/${gaNorm}`).set('Authorization', authHeader('admin')).send({ status: 'rejected' })).status, 409);
    assert.equal((await request(app).patch(`/api/appeals/group-appeal-999999`).set('Authorization', authHeader('admin')).send({ status: 'approved', newLabel: 'Normal' })).status, 404);
  });

  test('Users API: expired cooldown auto-clear, posts with reactions/saved/nested comments, admin list/role/verification/trust-score/sanction edges', async () => {
    // 1. Expired cooldown auto-clears when fetching profile
    await pool.query(
      `UPDATE users SET status = 'cooldown', cooldown_until = CURRENT_TIMESTAMP - INTERVAL '5 minutes', cooldown_reason = 'Old' WHERE id = $1`,
      [USERS.regular.id]
    );
    const profRes = await request(app).get(`/api/users/${USERS.regular.id}/profile`);
    assert.equal(profRes.status, 200);
    assert.equal(profRes.body.data.status, 'active');

    // 2. Seed post reactions, saved_posts, nested comment + comment reactions
    await pool.query(
      `UPDATE posts SET image_url = 'https://cdn.wings.test/p2.jpg', image_moderation_status = 'safe', image_moderation_label = 'safe' WHERE id = $1`,
      [seed.seedPostId]
    );
    await pool.query(
      `INSERT INTO post_reactions (post_id, user_id, reaction_type) VALUES ($1, $2, 'love') ON CONFLICT DO NOTHING`,
      [seed.seedPostId, USERS.regular2.id]
    );
    try {
      await pool.query(
        `INSERT INTO saved_posts (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [seed.seedPostId, USERS.regular2.id]
      );
    } catch {}
    const parentCmt = await pool.query(
      `INSERT INTO comments (post_id, author_id, content, image_url, image_moderation_status, image_moderation_label)
       VALUES ($1, $2, 'Parent cmt', 'https://cdn.wings.test/c1.jpg', 'safe', 'safe') RETURNING id`,
      [seed.seedPostId, USERS.regular.id]
    );
    const childCmt = await pool.query(
      `INSERT INTO comments (post_id, parent_id, author_id, content)
       VALUES ($1, $2, $3, 'Child reply') RETURNING id`,
      [seed.seedPostId, parentCmt.rows[0].id, USERS.regular2.id]
    );
    try {
      await pool.query(
        `INSERT INTO comment_reactions (comment_id, user_id, reaction_type) VALUES ($1, $2, 'like') ON CONFLICT DO NOTHING`,
        [childCmt.rows[0].id, USERS.regular.id]
      );
    } catch {}

    // Fetch user posts both authenticated and anonymous
    const postsAuth = await request(app)
      .get(`/api/users/${USERS.regular.id}/posts`)
      .set('Authorization', authHeader('user2'));
    assert.equal(postsAuth.status, 200);
    assert.ok(postsAuth.body.data.length >= 1);

    const postsAnon = await request(app).get(`/api/users/${USERS.regular.id}/posts`);
    assert.equal(postsAnon.status, 200);

    // 3. Admin list users with search & role filters
    const listAll = await request(app)
      .get('/api/users?search=regular&role=user&page=1&limit=5')
      .set('Authorization', authHeader('admin'));
    assert.equal(listAll.status, 200);
    assert.ok(listAll.body.data.length >= 1);

    // 4. Role update validation & self-role guard + valid change
    const missingRole = await request(app)
      .patch(`/api/users/${USERS.regular2.id}/role`)
      .set('Authorization', authHeader('admin'))
      .send({});
    assert.equal(missingRole.status, 400);

    const selfRole = await request(app)
      .patch(`/api/users/${USERS.admin.id}/role`)
      .set('Authorization', authHeader('admin'))
      .send({ role: 'user' });
    assert.equal(selfRole.status, 400);

    const okRole = await request(app)
      .patch(`/api/users/${USERS.regular2.id}/role`)
      .set('Authorization', authHeader('admin'))
      .send({ role: 'moderator' });
    assert.equal(okRole.status, 200);

    // 5. Verification toggle & trust-score adjustment edges
    const badVer = await request(app)
      .patch(`/api/users/${USERS.regular.id}/verification`)
      .set('Authorization', authHeader('admin'))
      .send({ isVerified: 'yes' });
    assert.equal(badVer.status, 400);

    const verOk = await request(app)
      .patch(`/api/users/${USERS.regular.id}/verification`)
      .set('Authorization', authHeader('admin'))
      .send({ isVerified: true });
    assert.equal(verOk.status, 200);

    const verOff = await request(app)
      .patch(`/api/users/${USERS.regular.id}/verification`)
      .set('Authorization', authHeader('admin'))
      .send({ isVerified: false });
    assert.equal(verOff.status, 200);

    const badTrust = await request(app)
      .patch(`/api/users/${USERS.regular.id}/trust-score`)
      .set('Authorization', authHeader('admin'))
      .send({ trustScore: 999 });
    assert.equal(badTrust.status, 400);

    const okTrust = await request(app)
      .patch(`/api/users/${USERS.regular.id}/trust-score`)
      .set('Authorization', authHeader('admin'))
      .send({ trustScore: 85, reason: 'Admin manual adjust' });
    assert.equal(okTrust.status, 200);

    // 6. Sanctions: ban temp, ban perm, unban, clear_cooldown, invalid action, self-ban guard, moderator-cannot-ban guard
    const invalidSanction = await request(app)
      .post(`/api/users/${USERS.regular.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'invalid_op' });
    assert.equal(invalidSanction.status, 400);

    const selfSanction = await request(app)
      .post(`/api/users/${USERS.admin.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'ban', durationDays: 1, reason: 'Self' });
    assert.equal(selfSanction.status, 400);

    const modBan = await request(app)
      .post(`/api/users/${USERS.regular.id}/sanction`)
      .set('Authorization', authHeader('moderator'))
      .send({ action: 'ban', durationDays: 1, reason: 'Try' });
    assert.equal(modBan.status, 403);

    const banTemp = await request(app)
      .post(`/api/users/${USERS.regular.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'ban', durationDays: 7, reason: 'Spam' });
    assert.equal(banTemp.status, 200);

    const unban = await request(app)
      .post(`/api/users/${USERS.regular.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'unban', reason: 'Lifted' });
    assert.equal(unban.status, 200);

    const banPerm = await request(app)
      .post(`/api/users/${USERS.regular.id}/sanction`)
      .set('Authorization', authHeader('admin'))
      .send({ action: 'ban', reason: 'Severe' });
    assert.equal(banPerm.status, 200);

    const clearCd = await request(app)
      .post(`/api/users/${USERS.cooldown.id}/sanction`)
      .set('Authorization', authHeader('moderator'))
      .send({ action: 'clear_cooldown', reason: 'Cleared' });
    assert.equal(clearCd.status, 200);
  });

  test('Admin API: stats, override-ai-label (post/comment/message across Normal/Violence/Hate Speech), CSV/Excel exports & uncertain images export', async () => {
    const cmtRes = await pool.query(
      `INSERT INTO comments (post_id, author_id, content, image_url, image_moderation_status, image_moderation_safe, image_moderation_nsfw, image_moderation_violence)
       VALUES ($1, $2, 'Bình luận phân vân', 'https://cdn.wings.test/u_cmt.jpg', 'pending_review', 0.4, 0.3, 0.3) RETURNING id`,
      [seed.seedPostId, USERS.regular.id]
    );
    const commentId = cmtRes.rows[0].id;
    await pool.query(
      `UPDATE posts SET image_url = 'https://cdn.wings.test/u_post.jpg', image_moderation_status = 'pending_review', image_moderation_safe = 0.5, image_moderation_nsfw = 0.25, image_moderation_violence = 0.25 WHERE id = $1`,
      [seed.seedPostId]
    );

    const statsRes = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', authHeader('admin'));
    assert.equal(statsRes.status, 200);

    // Override AI labels across post (Violence -> Hate Speech -> Normal), comment (Violence -> Normal), message, and default fallback
    const ov1 = await request(app).post('/api/admin/override-ai-label').set('Authorization', authHeader('admin')).send({
      contentType: 'post', contentId: String(seed.seedPostId), rawText: 'Post violent text', originalAiLabel: 'Normal', correctedLabel: 'Violence', overrideReason: 'Manual violence',
    });
    assert.equal(ov1.status, 200);
    const ov2 = await request(app).post('/api/admin/override-ai-label').set('Authorization', authHeader('admin')).send({
      contentType: 'post', contentId: String(seed.seedPostId), rawText: 'Post hate', originalAiLabel: 'Violence', correctedLabel: 'Hate Speech',
    });
    assert.equal(ov2.status, 200);
    const ov3 = await request(app).post('/api/admin/override-ai-label').set('Authorization', authHeader('admin')).send({
      contentType: 'post', contentId: String(seed.seedPostId), rawText: 'Post clean', originalAiLabel: 'Hate Speech', correctedLabel: 'Normal',
    });
    assert.equal(ov3.status, 200);
    const ov4 = await request(app).post('/api/admin/override-ai-label').set('Authorization', authHeader('admin')).send({
      contentType: 'comment', contentId: String(commentId), rawText: 'Comment viol', originalAiLabel: 'Normal', correctedLabel: 'Violence',
    });
    assert.equal(ov4.status, 200);
    const ov5 = await request(app).post('/api/admin/override-ai-label').set('Authorization', authHeader('admin')).send({
      contentType: 'comment', contentId: String(commentId), rawText: '', originalAiLabel: 'Violence', correctedLabel: 'Normal',
    });
    assert.equal(ov5.status, 200);
    const ov6 = await request(app).post('/api/admin/override-ai-label').set('Authorization', authHeader('admin')).send({
      contentType: 'message', contentId: '999', rawText: 'Msg toxic', originalAiLabel: 'Normal', correctedLabel: 'Toxic',
    });
    assert.equal(ov6.status, 200);
    const ov7 = await request(app).post('/api/admin/override-ai-label').set('Authorization', authHeader('admin')).send({
      contentType: 'invalid_type', contentId: 'abc',
    });
    assert.equal(ov7.status, 400);

    // List overrides
    const listOvr = await request(app).get('/api/admin/ai-overrides').set('Authorization', authHeader('admin'));
    assert.equal(listOvr.status, 200);
    assert.ok(listOvr.body.data.length >= 6);

    const firstId = ov1.body.data.id;
    // Export CSV: all rows, filtered by ids/label/contentType/search, and zero-match fallback to in-memory filter
    assert.equal((await request(app).get('/api/admin/ai-overrides/export').set('Authorization', authHeader('admin'))).status, 200);
    assert.equal((await request(app).get(`/api/admin/ai-overrides/export?ids=${firstId}&label=Violence&contentType=post&search=violent`).set('Authorization', authHeader('admin'))).status, 200);
    assert.equal((await request(app).get('/api/admin/ai-overrides/export?label=Toxic&contentType=message&search=zzznomatch').set('Authorization', authHeader('admin'))).status, 200);

    // Export Excel: all rows & filtered
    assert.equal((await request(app).get('/api/admin/ai-overrides/export-excel').set('Authorization', authHeader('admin'))).status, 200);
    assert.equal((await request(app).get(`/api/admin/ai-overrides/export-excel?ids=${firstId}&label=Violence&contentType=post&search=violent`).set('Authorization', authHeader('admin'))).status, 200);

    // Re-mark post & comment as pending_review so uncertain excel export includes both post & comment rows
    await pool.query(`UPDATE posts SET image_moderation_status = 'pending_review' WHERE id = $1`, [seed.seedPostId]);
    await pool.query(`UPDATE comments SET image_moderation_status = 'pending_review' WHERE id = $1`, [commentId]);
    const uncRes = await request(app).get('/api/admin/moderation/export-uncertain-excel').set('Authorization', authHeader('admin'));
    assert.equal(uncRes.status, 200);
  });

  test('Posts & Gateway edge branches: post nudges, violence cooldown, edit/pin/share/delete guards, and gateway HTTP error/health routes', async () => {
    // 1. Nudge for toxic/hate/violence content without confirmToxic
    const nudgeHate = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'đồ súc vật cút đi' });
    assert.ok([200, 201, 400, 403].includes(nudgeHate.status));

    const nudgeViol = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'tao sẽ giết mày đâm chết mày' });
    assert.ok([200, 201, 400, 403].includes(nudgeViol.status));

    // Confirm violence -> triggers cooldown 403 + hidden post + trust penalty + notification
    const forceViol = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'tao sẽ giết mày đâm chết mày', confirmToxic: true, privacy: 'friends' });
    assert.ok([200, 201, 403].includes(forceViol.status));

    // Clear cooldown so user can create normal posts & test share/pin/edit/delete
    await pool.query(`UPDATE users SET status = 'active', cooldown_until = NULL WHERE id = $1`, [USERS.regular.id]);

    // Missing post 404, non-owner edit/delete/pin 403, invalid privacy
    assert.equal((await request(app).get('/api/posts/999999').set('Authorization', authHeader('user'))).status, 404);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}`).set('Authorization', authHeader('user2')).send({ content: 'Hack' })).status, 403);
    assert.equal((await request(app).delete(`/api/posts/${seed.seedPostId}`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/pin`).set('Authorization', authHeader('user2')).send({ isPinned: true })).status, 403);

    // Owner edit, pin, unpin, save, saved list, share, comment edit
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}`).set('Authorization', authHeader('user')).send({ content: 'Updated #wings', privacy: 'friends' })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/pin`).set('Authorization', authHeader('user')).send({ isPinned: true })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/pin`).set('Authorization', authHeader('user')).send({ isPinned: false })).status, 200);
    assert.equal((await request(app).post(`/api/posts/${seed.seedPostId}/save`).set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).get('/api/posts/saved').set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).post(`/api/posts/${seed.seedPostId}/share`).set('Authorization', authHeader('user')).send({ content: 'Không share friends', privacy: 'public' })).status, 403);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}`).set('Authorization', authHeader('user')).send({ content: 'Updated public #wings', privacy: 'public' })).status, 200);
    assert.equal((await request(app).post(`/api/posts/${seed.seedPostId}/share`).set('Authorization', authHeader('user')).send({ content: 'Chia sẻ hay', privacy: 'public' })).status, 201);

    // Empty post validation 400
    assert.equal((await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: '   ' })).status, 400);

    // Comment on missing post 404 + empty comment 400 + valid comment + edit comment (403 non-owner & 200 owner)
    assert.equal((await request(app).post('/api/posts/999999/comments').set('Authorization', authHeader('user')).send({ content: 'hi' })).status, 404);
    assert.equal((await request(app).post(`/api/posts/${seed.seedPostId}/comments`).set('Authorization', authHeader('user')).send({ content: '   ' })).status, 400);
    const cCreate = await request(app).post(`/api/posts/${seed.seedPostId}/comments`).set('Authorization', authHeader('user')).send({ content: 'Bình luận mới' });
    assert.equal(cCreate.status, 201);
    const cid = cCreate.body.data.id;
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/comments/${cid}`).set('Authorization', authHeader('user2')).send({ content: 'Hack' })).status, 403);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/comments/${cid}`).set('Authorization', authHeader('user')).send({ content: 'Đã sửa bình luận' })).status, 200);

    // Feed pagination/sort/search/hashtag params
    assert.equal((await request(app).get('/api/posts?hashtag=wings&limit=5&offset=0').set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).get('/api/posts')).status, 200);
  });

  test('Image Moderation Review Router & Service on PostgreSQL: pending/appeals queues, approve/reject/decide for post, comment & story', async () => {
    // 1. Post pending -> approve (safe) -> broadcasts POST_CREATED
    await pool.query(
      `UPDATE posts SET image_url = 'https://cdn.wings.test/im1.jpg', image_moderation_status = 'pending_review', image_moderation_label = 'pending_review', ai_status = 'approved' WHERE id = $1`,
      [seed.seedPostId]
    );
    // 2. Second post pending -> reject (violence) -> appeal_pending -> final reject (rejected_final)
    const p2 = await pool.query(
      `INSERT INTO posts (author_id, content, image_url, image_moderation_status, image_moderation_label, ai_status)
       VALUES ($1, 'Post 2 img', 'https://cdn.wings.test/im2.jpg', 'pending_review', 'pending_review', 'approved') RETURNING id`,
      [USERS.regular.id]
    );
    const post2Id = p2.rows[0].id;
    // 3. Comment pending -> approve (broadcasts COMMENT_CREATED)
    const c1 = await pool.query(
      `INSERT INTO comments (post_id, author_id, content, image_url, image_moderation_status, image_moderation_label, is_hidden)
       VALUES ($1, $2, 'Cmt img', 'https://cdn.wings.test/cim1.jpg', 'pending_review', 'pending_review', FALSE) RETURNING id`,
      [seed.seedPostId, USERS.regular.id]
    );
    const cmt1Id = c1.rows[0].id;
    // 4. Story pending -> approve (broadcasts STORY_CREATED)
    const s1 = await pool.query(
      `INSERT INTO stories (author_id, story_type, media_url, media_thumbnail_url, media_moderation_status, media_moderation_label, ai_status, expires_at)
       VALUES ($1, 'image', 'https://cdn.wings.test/st1.jpg', 'https://cdn.wings.test/st1.jpg', 'pending_review', 'pending_review', 'approved', CURRENT_TIMESTAMP + INTERVAL '24 hours') RETURNING id`,
      [USERS.regular.id]
    );
    const story1Id = s1.rows[0].id;

    // List pending queues with valid & invalid type filters
    assert.equal((await request(app).get('/api/admin/image-moderation/pending?type=all&page=1&limit=10').set('Authorization', authHeader('moderator'))).status, 200);
    assert.equal((await request(app).get('/api/admin/image-moderation/pending?type=post').set('Authorization', authHeader('moderator'))).status, 200);
    assert.equal((await request(app).get('/api/admin/image-moderation/pending?type=story').set('Authorization', authHeader('moderator'))).status, 200);
    assert.equal((await request(app).get('/api/admin/image-moderation/pending?type=invalid_type').set('Authorization', authHeader('moderator'))).status, 200);

    // Approve post, comment, story
    assert.equal((await request(app).post(`/api/admin/image-moderation/post/${seed.seedPostId}/approve`).set('Authorization', authHeader('moderator'))).status, 200);
    assert.equal((await request(app).post(`/api/admin/image-moderation/comment/${cmt1Id}/approve`).set('Authorization', authHeader('moderator'))).status, 200);
    assert.equal((await request(app).post(`/api/admin/image-moderation/story/${story1Id}/approve`).set('Authorization', authHeader('moderator'))).status, 200);

    // Reject post2 -> move to appeal_pending -> list appeals -> final reject (rejected_final)
    assert.equal((await request(app).post(`/api/admin/image-moderation/post/${post2Id}/reject`).set('Authorization', authHeader('moderator'))).status, 200);
    await pool.query(`UPDATE posts SET image_moderation_status = 'appeal_pending', image_moderation_appealed_at = CURRENT_TIMESTAMP WHERE id = $1`, [post2Id]);
    assert.equal((await request(app).get('/api/admin/image-moderation/appeals').set('Authorization', authHeader('moderator'))).status, 200);
    assert.equal((await request(app).post(`/api/admin/image-moderation/post/${post2Id}/decide`).set('Authorization', authHeader('moderator')).send({ stage: 'final', decision: 'violence' })).status, 200);

    // Invalid content type / decision / missing item guards
    assert.equal((await request(app).post(`/api/admin/image-moderation/post/${post2Id}/decide`).set('Authorization', authHeader('moderator')).send({ stage: 'first', decision: 'invalid' })).status, 400);
    assert.equal((await request(app).post('/api/admin/image-moderation/post/999999/approve').set('Authorization', authHeader('moderator'))).status, 404);

    // Author appeals a rejected_admin post image via moderation-appeal route (hits appealImageModeration)
    const p3 = await pool.query(
      `INSERT INTO posts (author_id, content, image_url, image_moderation_status, image_moderation_label, ai_status)
       VALUES ($1, 'Post 3 appeal', 'https://cdn.wings.test/im3.jpg', 'rejected_admin', 'violence', 'approved') RETURNING id`,
      [USERS.regular.id]
    );
    const post3Id = p3.rows[0].id;
    assert.equal((await request(app).post(`/api/posts/${post3Id}/appeal`).set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).post(`/api/posts/${post3Id}/appeal`).set('Authorization', authHeader('user'))).status, 409);
    assert.equal((await request(app).post(`/api/posts/${post3Id}/appeal`).set('Authorization', authHeader('user2'))).status, 404);
  });

  test('VideoModerationService edge branches & Hashtags/Reactions integration routes', async () => {
    // validateVideoMetadata all failure & success branches
    assert.equal(validateVideoMetadata({ mediaType: 'image' }).valid, false);
    assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/avi' }).valid, false);
    assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/mp4', size: 0, durationSeconds: 5 }).valid, false);
    assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/mp4', size: 1024, durationSeconds: 999, scope: 'story' }).valid, false);
    assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/mp4', size: 1024, durationSeconds: 10, scope: 'unknown' }).valid, true);
    assert.deepEqual(sampleVideoTimestamps(0, 2), []);
    assert.deepEqual(sampleVideoTimestamps(10, 0), []);
    assert.throws(() => buildCloudinaryFrameUrl('not-a-url', 1));
    assert.throws(() => buildCloudinaryFrameUrl('https://example.com/video/upload/a.mp4', 1));
    assert.throws(() => buildCloudinaryFrameUrl('https://res.cloudinary.com/demo/video/upload/a.mp4', -1));
    assert.throws(() => extractVideoFrameUrls('https://res.cloudinary.com/demo/video/upload/a.mp4', 0));

    const validUrl = 'https://res.cloudinary.com/demo/video/upload/v1/test.mp4';
    // moderateVideoFrames: bad URL, missing client, invalid scores, violence, nsfw, low-safe, all-safe
    const badUrlRes = await moderateVideoFrames({ videoUrl: 'bad', durationSeconds: 1 });
    assert.equal(badUrlRes.decision, 'pending_review');
    const noClientRes = await moderateVideoFrames({ videoUrl: validUrl, durationSeconds: 1 });
    assert.equal(noClientRes.decision, 'pending_review');
    const badScoreRes = await moderateVideoFrames({ videoUrl: validUrl, durationSeconds: 1, fps: 1, imageModerationClient: async () => ({ scores: { safe: 0.5, nsfw: 0.5, violence: 0.5 } }) });
    assert.equal(badScoreRes.decision, 'pending_review');
    const violRes = await moderateVideoFrames({ videoUrl: validUrl, durationSeconds: 1, fps: 1, imageModerationClient: async () => ({ images: [{ scores: { safe: 0.05, nsfw: 0.05, violence: 0.90 } }] }) });
    assert.equal(violRes.decision, 'rejected_hold');
    const nsfwRes = await moderateVideoFrames({ videoUrl: validUrl, durationSeconds: 1, fps: 1, imageModerationClient: async () => ({ scores: { safe: 0.10, nsfw: 0.85, violence: 0.05 } }) });
    assert.equal(nsfwRes.decision, 'hidden');
    const belowRiskRes = await moderateVideoFrames({ videoUrl: validUrl, durationSeconds: 1, fps: 1, imageModerationClient: async () => ({ scores: { safe: 0.50, nsfw: 0.30, violence: 0.20 } }) });
    assert.equal(belowRiskRes.decision, 'safe');
    const safeRes = await moderateVideoFrames({ videoUrl: validUrl, durationSeconds: 1, fps: 1, imageModerationClient: async () => ({ scores: { safe: 0.95, nsfw: 0.03, violence: 0.02 } }) });
    assert.equal(safeRes.decision, 'safe');

    // StoryModerationService legacy & fallback branches
    assert.deepEqual(extractVideoFrames(null), []);
    assert.deepEqual(extractVideoFrames('https://cdn.example.com/a.mp4'), ['https://cdn.example.com/a.mp4']);
    assert.equal(await moderateStoryMedia({ mediaUrl: null, storyType: 'text' }), null);
    assert.equal(await moderateStoryMedia({ mediaUrl: 'https://cdn.wings.test/i.jpg', storyType: 'image', imageModerationClient: null }), null);
    const noClientVid = await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'video', imageModerationClient: null });
    assert.equal(noClientVid.decision, 'pending_review');
    const errVid = await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'video', imageModerationClient: async () => { throw new Error('boom'); } });
    assert.equal(errVid.decision, 'pending_review');
    const violLegacyVid = await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'video', durationSeconds: 1, imageModerationClient: async () => ({ scores: { safe: 0.05, nsfw: 0.05, violence: 0.90 } }) });
    assert.equal(violLegacyVid.decision, 'rejected_hold');
    const nsfwLegacyVid = await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'video', durationSeconds: 1, imageModerationClient: async () => ({ scores: { safe: 0.10, nsfw: 0.85, violence: 0.05 } }) });
    assert.equal(nsfwLegacyVid.decision, 'hidden');
    const safeLegacyVid = await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'video', durationSeconds: 1, imageModerationClient: async () => ({ scores: { safe: 0.95, nsfw: 0.03, violence: 0.02 } }) });
    assert.equal(safeLegacyVid.decision, 'safe');

    // Trending hashtags + Post reactions toggle & list
    assert.equal((await request(app).get('/api/hashtags/trending?limit=5').set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'like' })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'love' })).status, 200);
    assert.equal((await request(app).get(`/api/posts/${seed.seedPostId}/reactions`).set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'love' })).status, 200);

    // Comment appeal + comment reactions toggle + listReviewQueue legacy view fallback (42703)
    const c2 = await pool.query(
      `INSERT INTO comments (post_id, author_id, content, image_url, image_moderation_status, image_moderation_label, is_hidden)
       VALUES ($1, $2, 'Cmt appeal', 'https://cdn.wings.test/ca.jpg', 'rejected_admin', 'violence', FALSE) RETURNING id`,
      [seed.seedPostId, USERS.regular.id]
    );
    const cmt2Id = c2.rows[0].id;
    assert.equal((await request(app).post(`/api/posts/${seed.seedPostId}/comments/${cmt2Id}/appeal`).set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/comments/${cmt2Id}/reaction`).set('Authorization', authHeader('user')).send({ type: 'haha' })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${seed.seedPostId}/comments/${cmt2Id}/reaction`).set('Authorization', authHeader('user')).send({ type: 'haha' })).status, 200);

    // listReviewQueue legacy fallback when view throws 42703
    let firstQ = true;
    const legacyPool = {
      query: async (sql, params) => {
        if (firstQ) {
          firstQ = false;
          const e = new Error('missing col');
          e.code = '42703';
          throw e;
        }
        return pool.query(sql, params);
      },
    };
    const legacyQ = await listReviewQueue(legacyPool, 'pending_review', { type: 'all', page: 1, limit: 5 });
    assert.ok(Array.isArray(legacyQ.data));

    // Story routes: create text story, feed, user stories, archive, getStory (200/404), view, viewers (owner/403), react, interact (poll/slider/question), delete (403/200)
    const stRes = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({
        storyType: 'text',
        textContent: 'Xin chào buổi sáng #wings',
        privacy: 'public',
        backgroundStyle: {
          stickers: [
            { id: 'w-poll', type: 'widget', widgetType: 'poll', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] },
            { id: 'w-slider', type: 'widget', widgetType: 'slider' },
            { id: 'w-q', type: 'widget', widgetType: 'question' },
          ],
        },
      });
    assert.ok([200, 201].includes(stRes.status), JSON.stringify(stRes.body));
    const storyId = stRes.body.data.id;
    assert.equal((await request(app).get('/api/stories/feed')).status, 200);
    assert.equal((await request(app).get(`/api/stories/user/${USERS.regular.id}`)).status, 200);
    assert.equal((await request(app).get('/api/stories/my-archive').set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).get(`/api/stories/${storyId}`)).status, 200);
    assert.equal((await request(app).get('/api/stories/999999')).status, 404);
    assert.equal((await request(app).post(`/api/stories/${storyId}/view`).set('Authorization', authHeader('user2'))).status, 200);
    assert.equal((await request(app).get(`/api/stories/${storyId}/viewers`).set('Authorization', authHeader('user'))).status, 200);
    assert.equal((await request(app).get(`/api/stories/${storyId}/viewers`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).post(`/api/stories/${storyId}/reactions`).set('Authorization', authHeader('user2')).send({ reactionType: 'love' })).status, 200);
    assert.equal((await request(app).post(`/api/stories/${storyId}/interact`).set('Authorization', authHeader('user2')).send({ widgetId: 'w-poll', widgetType: 'poll', value: 'a' })).status, 200);
    assert.equal((await request(app).post(`/api/stories/${storyId}/interact`).set('Authorization', authHeader('user2')).send({ widgetId: 'w-slider', widgetType: 'slider', value: 80 })).status, 200);
    assert.equal((await request(app).post(`/api/stories/${storyId}/interact`).set('Authorization', authHeader('user2')).send({ widgetId: 'w-q', widgetType: 'question', value: 'Tuyệt vời!' })).status, 200);
    assert.equal((await request(app).delete(`/api/stories/${storyId}`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).delete(`/api/stories/${storyId}`).set('Authorization', authHeader('user'))).status, 200);

    // shared/moderationNoticeText, profileValidation, storyModerationService & postgresRealtimeBridge edge branches
    assert.ok(moderationRejectionNotification('comment').includes('Bình luận'));
    assert.ok(getModerationNoticeText('post', 'sensitive').includes('Ảnh'));
    assert.ok(getModerationNoticeText('comment', 'sensitive').includes('Bình luận'));
    assert.equal(getModerationNoticeText('post', 'appeal_pending').length > 0, true);
    assert.equal(getModerationNoticeText('post', 'pending_review').length > 0, true);
    assert.equal(getModerationNoticeText('post', 'rejected_hold').length > 0, true);
    assert.equal(getModerationNoticeText('post', 'unknown'), '');
    assert.equal(normalizeSingleLineText(null), '');
    assert.equal(normalizeBioText(undefined), '');
    validateBackendProfileUpdate({
      full_name: 'a',
      bio: 'x'.repeat(250),
      workplace: '@@@@',
      job_title: 'qwertyuiop',
      location: 'bbbbbbbb',
      hometown: '123456',
      education: 'aaaaaaa',
      high_school: 'z',
      relationship_status: 'invalid_rel',
      avatar_url: 'javascript:alert(1)',
      cover_url: 'ftp://bad',
    });
    const uncLegacyVid = await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'video', imageModerationClient: async () => ({ scores: { safe: 0.5, nsfw: 0.25, violence: 0.25 } }) });
    assert.equal(uncLegacyVid.decision, 'pending_review');
    const badSumVid = await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'video', imageModerationClient: async () => ({ scores: { safe: 0.9, nsfw: 0.9, violence: 0.9 } }) });
    assert.equal(badSumVid.decision, 'pending_review');
    assert.equal(await moderateStoryMedia({ mediaUrl: validUrl, storyType: 'other' }), null);

    // postgresRealtimeBridge oversized payload + listener notification/error/reconnect/stop
    let capturedPub = null;
    const localEvents = [];
    const fakeRt = {
      setPublisher: (fn) => { capturedPub = fn; },
      broadcastLocal: (e) => { localEvents.push(e); },
    };
    attachRealtimePublisher({ pool, realtimeService: fakeRt });
    await assert.rejects(() => capturedPub({ big: 'x'.repeat(9000) }));

    const handlers = {};
    const fakeListener = {
      on: (ev, cb) => { handlers[ev] = cb; },
      query: async () => ({ rows: [] }),
      release: () => {},
    };
    let connCount = 0;
    const fakePool = {
      connect: async () => {
        connCount += 1;
        if (connCount === 2) throw new Error('connect err');
        return fakeListener;
      },
    };
    const stopListener = startRealtimeListener({ pool: fakePool, realtimeService: fakeRt, retryDelayMs: 10 });
    await new Promise((r) => setTimeout(r, 20));
    handlers.notification?.({ channel: 'other', payload: '{}' });
    handlers.notification?.({ channel: 'nexussocial_realtime', payload: '{bad json' });
    handlers.notification?.({ channel: 'nexussocial_realtime', payload: JSON.stringify({ source: 'other-node', event: { type: 'PING' } }) });
    assert.equal(localEvents.length, 1);
    handlers.error?.(new Error('conn lost'));
    await new Promise((r) => setTimeout(r, 30));
    await stopListener();
  });
});
