import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import * as XLSX from 'xlsx';
import { hasSensitiveData } from '../src/utils/privacyMask.js';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp, mockExternalAiServices } from './helpers/createTestApp.js';

describe('Moderation, Reports, Appeals, Admin Exports & Image Review Routers Integration', () => {
  const app = createTestApp();
  let seed;
  let restoreAi = null;

  beforeEach(async () => {
    seed = await resetDb();
  });

  afterEach(() => {
    if (restoreAi) {
      restoreAi();
      restoreAi = null;
    }
  });

  test('Reports & Appeals endpoints: validation (400/403/404), resolve violation, dismiss report, and Admin CSV/Excel exports', async () => {
    // Self-report post rejected (400), missing post rejected (404)
    const selfReport = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user'))
      .send({ targetType: 'post', targetId: String(seed.seedPostId), reason: 'spam' });
    assert.equal(selfReport.status, 400);

    const missingReport = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({ targetType: 'post', targetId: '999999', reason: 'spam' });
    assert.equal(missingReport.status, 404);

    // Valid report by regular2 -> moderator resolves as violation -> creates ai_override_logs
    const createRep = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({
        targetType: 'post',
        targetId: String(seed.seedPostId),
        targetAuthor: USERS.regular.full_name,
        contentExcerpt: 'Bài viết mẫu khởi tạo #wings #welcome',
        reason: 'hate_speech',
        details: 'Nội dung vi phạm',
      });
    assert.equal(createRep.status, 200);
    const reportId = createRep.body.data.id;

    // Regular user cannot list reports (403); moderator can (200)
    assert.equal((await request(app).get('/api/reports').set('Authorization', authHeader('user'))).status, 403);
    const listReps = await request(app).get('/api/reports').set('Authorization', authHeader('moderator'));
    assert.equal(listReps.status, 200);
    assert.ok(listReps.body.data.some((r) => String(r.id) === String(reportId)));

    // Resolve violation -> hides post & logs AI override
    const resolveViol = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Hate Speech',
        oldLabel: 'Normal',
        adminNotes: 'Xác nhận thù ghét',
        rawText: 'Bài viết mẫu khởi tạo #wings #welcome',
      });
    assert.equal(resolveViol.status, 200);

    // Dismiss report flow -> restores text moderation
    const dismissRep = await request(app)
      .patch(`/api/reports/${reportId}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'dismissed',
        adminNotes: 'Xem xét lại: báo cáo sai',
      });
    assert.equal(dismissRep.status, 200);

    // Admin stats, manual override, list overrides, CSV UTF-8 BOM export & Excel .xlsx export
    assert.equal((await request(app).get('/api/admin/stats').set('Authorization', authHeader('moderator'))).status, 403);
    const statsRes = await request(app).get('/api/admin/stats').set('Authorization', authHeader('admin'));
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.body.success, true);

    const manualOvr = await request(app)
      .post('/api/admin/override-ai-label')
      .set('Authorization', authHeader('moderator'))
      .send({
        contentType: 'post',
        contentId: String(seed.seedPostId),
        rawText: 'Nội dung kiểm thử xuất báo cáo',
        originalAiLabel: 'Normal',
        correctedLabel: 'Toxic',
        overrideReason: 'Hiệu chỉnh thủ công',
      });
    assert.equal(manualOvr.status, 200);

    const listOvr = await request(app)
      .get('/api/admin/ai-overrides')
      .set('Authorization', authHeader('moderator'));
    assert.equal(listOvr.status, 200);
    assert.ok(listOvr.body.data.length >= 1);

    const csvRes = await request(app)
      .get('/api/admin/ai-overrides/export')
      .set('Authorization', authHeader('moderator'))
      .buffer(true);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers['content-type'] || '', /text\/csv/i);
    assert.ok(csvRes.text.includes('A: STT'));

    const xlsxRes = await request(app)
      .get('/api/admin/ai-overrides/export-excel')
      .set('Authorization', authHeader('moderator'))
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(xlsxRes.status, 200);
    const wb = XLSX.read(xlsxRes.body, { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('Nhat_Ky_Hieu_Chinh_Nhan'));

    // Appeals validation (400) & rejection flow
    const createApp = await request(app)
      .post('/api/appeals')
      .set('Authorization', authHeader('user'))
      .send({
        contentType: 'post',
        contentId: String(seed.seedPostId),
        originalText: 'Nội dung khiếu nại',
        aiPredictedLabel: 'Toxic',
        aiConfidence: 0.85,
        appealReason: 'Xin xem xét lại',
      });
    assert.equal(createApp.status, 200);
    const appealId = createApp.body.data.id;

    assert.equal(
      (await request(app).patch(`/api/appeals/${appealId}`).set('Authorization', authHeader('moderator')).send({ status: 'bad' })).status,
      400
    );
    assert.equal(
      (await request(app).patch(`/api/appeals/${appealId}`).set('Authorization', authHeader('moderator')).send({ status: 'approved', newLabel: 'Invalid' })).status,
      400
    );

    const rejectApp = await request(app)
      .patch(`/api/appeals/${appealId}`)
      .set('Authorization', authHeader('moderator'))
      .send({ status: 'rejected', adminNotes: 'Giữ nguyên quyết định' });
    assert.equal(rejectApp.status, 200);
    assert.equal(rejectApp.body.data.status, 'rejected');
  });

  test('Image Moderation Review & Appeal lifecycle (/api/admin/image-moderation/* + /api/posts/:id/appeal) on PostgreSQL', async () => {
    restoreAi = mockExternalAiServices({
      imageModeration: {
        decision: 'pending_review',
        label: 'Pending',
        scores: { safe: 0.45, nsfw: 0.25, violence: 0.30 },
        images: [{ scores: { safe: 0.45, nsfw: 0.25, violence: 0.30 } }],
        thresholds: { violence_reject: 0.8, nsfw_blur: 0.7, review_floor: 0.4, safe_min: 0.6 },
      },
    });

    // 1. User creates post with uncertain image -> stored as pending_review
    const postRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Bài viết có ảnh cần duyệt',
        imageUrl: 'https://cdn.wings.test/posts/uncertain.jpg',
        privacy: 'public',
      });
    assert.equal(postRes.status, 201);
    const postId = postRes.body.data.id;

    // Export uncertain images Excel
    const uncertainXlsx = await request(app)
      .get('/api/admin/moderation/export-uncertain-excel')
      .set('Authorization', authHeader('moderator'))
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(uncertainXlsx.status, 200);
    const uncertainWb = XLSX.read(uncertainXlsx.body, { type: 'buffer' });
    assert.ok(uncertainWb.SheetNames.includes('Anh_Phan_Van_De_Train'));

    // 2. Moderator fetches pending queue -> sees post
    const pendingRes = await request(app)
      .get('/api/admin/image-moderation/pending?type=post')
      .set('Authorization', authHeader('moderator'));
    assert.equal(pendingRes.status, 200);
    assert.ok(pendingRes.body.data.some((item) => String(item.id) === String(postId)));

    // 3. Moderator rejects in first review -> rejected_admin
    const firstReject = await request(app)
      .post(`/api/admin/image-moderation/post/${postId}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'first', decision: 'violence' });
    assert.equal(firstReject.status, 200);
    assert.equal(firstReject.body.data.status, 'rejected_admin');

    // Duplicate first review returns 409 conflict
    const dupFirst = await request(app)
      .post(`/api/admin/image-moderation/post/${postId}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'first', decision: 'safe' });
    assert.equal(dupFirst.status, 409);

    // 4. Other user cannot appeal (404 to avoid leaking rejected post existence); author appeals -> appeal_pending; 2nd appeal -> 409
    const otherAppeal = await request(app)
      .post(`/api/posts/${postId}/appeal`)
      .set('Authorization', authHeader('user2'));
    assert.ok([403, 404].includes(otherAppeal.status));

    const authorAppeal = await request(app)
      .post(`/api/posts/${postId}/appeal`)
      .set('Authorization', authHeader('user'));
    assert.equal(authorAppeal.status, 200);
    assert.equal(authorAppeal.body.data.status, 'appeal_pending');

    const secondAppeal = await request(app)
      .post(`/api/posts/${postId}/appeal`)
      .set('Authorization', authHeader('user'));
    assert.equal(secondAppeal.status, 409);

    // 5. Moderator views appeals queue and gives final decision (violence -> rejected_final)
    const appealsQueue = await request(app)
      .get('/api/admin/image-moderation/appeals?type=post')
      .set('Authorization', authHeader('moderator'));
    assert.equal(appealsQueue.status, 200);
    assert.ok(appealsQueue.body.data.some((item) => String(item.id) === String(postId)));

    const finalDecision = await request(app)
      .post(`/api/admin/image-moderation/post/${postId}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'final', decision: 'violence' });
    assert.equal(finalDecision.status, 200);
    assert.equal(finalDecision.body.data.status, 'rejected_final');

    const dbFinal = await pool.query('SELECT image_moderation_status FROM posts WHERE id = $1', [postId]);
    assert.equal(dbFinal.rows[0].image_moderation_status, 'rejected_final');
  });

  test('Message report PII masking, Comment report dismissal, and Comment/Post image moderation safe/nsfw/final branches', async () => {
    let imgMode = 'pending';
    restoreAi = mockExternalAiServices({
      imageModeration: async () => {
        if (imgMode === 'pending') {
          return {
            decision: 'pending_review',
            label: 'Pending',
            scores: { safe: 0.45, nsfw: 0.25, violence: 0.3 },
            images: [{ scores: { safe: 0.45, nsfw: 0.25, violence: 0.3 } }],
            thresholds: { violence_reject: 0.8, nsfw_blur: 0.7, review_floor: 0.4, safe_min: 0.6 },
          };
        }
        return {
          decision: 'safe',
          label: 'Safe',
          scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 },
          images: [{ scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 } }],
        };
      },
    });

    // 1. Report message containing PII (phone, email, 16-digit card, 12-digit CCCD) -> masked in PostgreSQL
    const msgReport = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({
        targetType: 'message',
        targetId: 'msg-pii-1',
        targetAuthor: USERS.regular.full_name,
        contentExcerpt: 'Gọi 0912345678 hoặc email victim@example.com thẻ 4111 2222 3333 4444 CCCD 079123456789',
        reason: 'harassment',
        details: 'Lộ thông tin cá nhân',
      });
    assert.equal(msgReport.status, 200, JSON.stringify(msgReport.body));
    const dbMsgRep = await pool.query('SELECT content_excerpt FROM reports WHERE id = $1', [msgReport.body.data.id]);
    const maskedText = dbMsgRep.rows[0].content_excerpt;
    assert.equal(hasSensitiveData('Gọi 0912345678 hoặc email victim@example.com'), true);
    assert.equal(hasSensitiveData('Chỉ có email victim@example.com'), true);
    assert.equal(hasSensitiveData('Thẻ 4111 2222 3333 4444'), true);
    assert.equal(hasSensitiveData('CCCD 079123456789'), true);
    assert.equal(hasSensitiveData('Tin nhắn hoàn toàn bình thường'), false);
    assert.equal(hasSensitiveData(null), false);
    assert.ok(!maskedText.includes('0912345678'), 'Phone must be masked');
    assert.ok(!maskedText.includes('victim@example.com'), 'Email must be masked');
    assert.ok(!maskedText.includes('4111 2222 3333 4444'), 'Card must be masked');
    assert.ok(!maskedText.includes('079123456789'), 'CCCD must be masked');
    assert.ok(maskedText.includes('****'));

    // Also test single-char email, unspaced card, 9-digit CMND, and clean message without PII
    const msgReport2 = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({
        targetType: 'message',
        targetId: 'msg-pii-2',
        targetAuthor: USERS.regular.full_name,
        contentExcerpt: 'Liên hệ a@b.vn thẻ 4111222233334444 CMND 123456789',
        reason: 'spam',
      });
    assert.equal(msgReport2.status, 200);
    const dbMsgRep2 = await pool.query('SELECT content_excerpt FROM reports WHERE id = $1', [msgReport2.body.data.id]);
    assert.ok(dbMsgRep2.rows[0].content_excerpt.includes('a***@b.vn'));

    // Dismissing a message report hits reportDismissal non-post/non-comment fallthrough
    const dismissMsgRep = await request(app)
      .patch(`/api/reports/${msgReport2.body.data.id}`)
      .set('Authorization', authHeader('moderator'))
      .send({ status: 'dismissed', adminNotes: 'Bỏ qua báo cáo tin nhắn' });
    assert.equal(dismissMsgRep.status, 200);

    // 2. Comment report -> resolve_violation -> dismiss (restores comment via reportDismissal)
    imgMode = 'safe';
    const cmtRes = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bình luận bị báo cáo để kiểm thử' });
    assert.equal(cmtRes.status, 201);
    const cmtId = cmtRes.body.data.id;

    const cmtRep = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({
        targetType: 'comment',
        targetId: String(cmtId),
        reason: 'toxic',
        details: 'Báo cáo bình luận',
      });
    assert.equal(cmtRep.status, 200);
    const cmtRepId = cmtRep.body.data.id;

    const resolveCmt = await request(app)
      .patch(`/api/reports/${cmtRepId}`)
      .set('Authorization', authHeader('moderator'))
      .send({ status: 'resolved_violation', newLabel: 'Toxic', oldLabel: 'Normal', adminNotes: 'Ẩn bình luận' });
    assert.equal(resolveCmt.status, 200);

    const dismissCmt = await request(app)
      .patch(`/api/reports/${cmtRepId}`)
      .set('Authorization', authHeader('moderator'))
      .send({ status: 'dismissed', adminNotes: 'Khôi phục bình luận' });
    assert.equal(dismissCmt.status, 200);

    const dbCmtRestored = await pool.query('SELECT ai_label, is_hidden FROM comments WHERE id = $1', [cmtId]);
    assert.equal(dbCmtRestored.rows[0].ai_label, 'Normal');
    assert.equal(dbCmtRestored.rows[0].is_hidden, false);

    // 3. Comment image moderation: pending_review -> first reject -> appeal -> final violence (rejected_final)
    imgMode = 'pending';
    const imgCmtRes = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bình luận kèm ảnh chờ duyệt', imageUrl: 'https://cdn.wings.test/c/uncertain.jpg' });
    assert.equal(imgCmtRes.status, 201, JSON.stringify(imgCmtRes.body));
    const imgCmtId = imgCmtRes.body.data.id;

    const pendingCmtQ = await request(app)
      .get('/api/admin/image-moderation/pending?type=comment')
      .set('Authorization', authHeader('moderator'));
    assert.equal(pendingCmtQ.status, 200);
    assert.ok(pendingCmtQ.body.data.some((c) => String(c.id) === String(imgCmtId)));

    const cmtFirstReject = await request(app)
      .post(`/api/admin/image-moderation/comment/${imgCmtId}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'first', decision: 'violence' });
    assert.equal(cmtFirstReject.status, 200);
    assert.equal(cmtFirstReject.body.data.status, 'rejected_admin');

    const cmtAppeal = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments/${imgCmtId}/appeal`)
      .set('Authorization', authHeader('user'));
    assert.equal(cmtAppeal.status, 200);
    assert.equal(cmtAppeal.body.data.status, 'appeal_pending');

    const cmtFinalReject = await request(app)
      .post(`/api/admin/image-moderation/comment/${imgCmtId}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'final', decision: 'violence' });
    assert.equal(cmtFinalReject.status, 200);
    assert.equal(cmtFinalReject.body.data.status, 'rejected_final');

    // 4. First review safe & nsfw decisions + final review safe & nsfw decisions on posts
    const pSafe = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Ảnh duyệt safe', imageUrl: 'https://cdn.wings.test/p/s1.jpg', privacy: 'public' });
    assert.equal(pSafe.status, 201);
    const decideSafe = await request(app)
      .post(`/api/admin/image-moderation/post/${pSafe.body.data.id}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'first', decision: 'safe' });
    assert.equal(decideSafe.status, 200);
    assert.equal(decideSafe.body.data.status, 'safe');

    const pNsfw = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Ảnh duyệt nsfw', imageUrl: 'https://cdn.wings.test/p/n1.jpg', privacy: 'public' });
    assert.equal(pNsfw.status, 201);
    const decideNsfw = await request(app)
      .post(`/api/admin/image-moderation/post/${pNsfw.body.data.id}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'first', decision: 'nsfw' });
    assert.equal(decideNsfw.status, 200);
    assert.equal(decideNsfw.body.data.status, 'sensitive');

    // Appeal -> final safe & final nsfw
    const pAppealSafe = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Ảnh kháng cáo safe', imageUrl: 'https://cdn.wings.test/p/as1.jpg', privacy: 'public' });
    await request(app)
      .post(`/api/admin/image-moderation/post/${pAppealSafe.body.data.id}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'first', decision: 'violence' });
    await request(app)
      .post(`/api/posts/${pAppealSafe.body.data.id}/appeal`)
      .set('Authorization', authHeader('user'));
    const finalSafe = await request(app)
      .post(`/api/admin/image-moderation/post/${pAppealSafe.body.data.id}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'final', decision: 'safe' });
    assert.equal(finalSafe.status, 200);
    assert.equal(finalSafe.body.data.status, 'safe');

    const pAppealNsfw = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Ảnh kháng cáo nsfw', imageUrl: 'https://cdn.wings.test/p/an1.jpg', privacy: 'public' });
    await request(app)
      .post(`/api/admin/image-moderation/post/${pAppealNsfw.body.data.id}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'first', decision: 'violence' });
    await request(app)
      .post(`/api/posts/${pAppealNsfw.body.data.id}/appeal`)
      .set('Authorization', authHeader('user'));
    const finalNsfw = await request(app)
      .post(`/api/admin/image-moderation/post/${pAppealNsfw.body.data.id}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'final', decision: 'nsfw' });
    assert.equal(finalNsfw.status, 200);
    assert.equal(finalNsfw.body.data.status, 'sensitive');

    // 5. Validation errors (400/404/409), comment approve incrementing comments_count, and story image moderation (/approve & /reject & final)
    assert.equal(
      (await request(app).post('/api/admin/image-moderation/invalid/1/decide').set('Authorization', authHeader('moderator')).send({ stage: 'first', decision: 'safe' })).status,
      400
    );
    assert.equal(
      (await request(app).post(`/api/admin/image-moderation/post/${pSafe.body.data.id}/decide`).set('Authorization', authHeader('moderator')).send({ stage: 'first', decision: 'bad_label' })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/admin/image-moderation/post/999999/decide').set('Authorization', authHeader('moderator')).send({ stage: 'first', decision: 'safe' })).status,
      404
    );
    // Appealing a safe post returns 409
    assert.equal(
      (await request(app).post(`/api/posts/${pSafe.body.data.id}/appeal`).set('Authorization', authHeader('user'))).status,
      409
    );

    // Comment approve -> visibleToOthers increments posts.comments_count
    const cmtBefore = await pool.query('SELECT comments_count FROM posts WHERE id = $1', [seed.seedPostId]);
    const cmtApproveItem = await request(app)
      .post(`/api/posts/${seed.seedPostId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bình luận chờ duyệt safe', imageUrl: 'https://cdn.wings.test/c/approve_me.jpg' });
    assert.equal(cmtApproveItem.status, 201);
    const cmtApproveRes = await request(app)
      .post(`/api/admin/image-moderation/comment/${cmtApproveItem.body.data.id}/approve`)
      .set('Authorization', authHeader('moderator'));
    assert.equal(cmtApproveRes.status, 200);
    const cmtAfter = await pool.query('SELECT comments_count FROM posts WHERE id = $1', [seed.seedPostId]);
    assert.equal(Number(cmtAfter.rows[0].comments_count), Number(cmtBefore.rows[0].comments_count) + 1);

    // Story image moderation: pending_review -> /approve (safe) and second story -> /reject -> appeal_pending -> final violence (returns null realtime event)
    const storyPend1 = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({ storyType: 'image', mediaUrl: 'https://cdn.wings.test/s/pend1.jpg', privacy: 'public' });
    assert.equal(storyPend1.status, 201);
    const approveStory = await request(app)
      .post(`/api/admin/image-moderation/story/${storyPend1.body.data.id}/approve`)
      .set('Authorization', authHeader('moderator'));
    assert.equal(approveStory.status, 200);
    assert.equal(approveStory.body.data.status, 'safe');

    const storyPend2 = await request(app)
      .post('/api/stories')
      .set('Authorization', authHeader('user'))
      .send({ storyType: 'image', mediaUrl: 'https://cdn.wings.test/s/pend2.jpg', privacy: 'public' });
    assert.equal(storyPend2.status, 201);
    const rejectStory = await request(app)
      .post(`/api/admin/image-moderation/story/${storyPend2.body.data.id}/reject`)
      .set('Authorization', authHeader('moderator'));
    assert.equal(rejectStory.status, 200);
    assert.equal(rejectStory.body.data.status, 'rejected_admin');

    // Simulate story appeal state and finalize rejection to verify story final branch
    await pool.query(
      "UPDATE stories SET media_moderation_status = 'appeal_pending', media_moderation_appealed_at = NOW() WHERE id = $1",
      [storyPend2.body.data.id]
    );
    const finalStoryRej = await request(app)
      .post(`/api/admin/image-moderation/story/${storyPend2.body.data.id}/decide`)
      .set('Authorization', authHeader('moderator'))
      .send({ stage: 'final', decision: 'violence' });
    assert.equal(finalStoryRej.status, 200);
    assert.equal(finalStoryRej.body.data.status, 'rejected_final');

    // Stage mismatch (final on pending_review -> 409) & appealing rejected_hold directly -> appeal_pending
    const pHold = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Ảnh hold để kiểm thử kháng cáo', imageUrl: 'https://cdn.wings.test/p/hold1.jpg', privacy: 'public' });
    assert.equal(pHold.status, 201);
    assert.equal(
      (await request(app).post(`/api/admin/image-moderation/post/${pHold.body.data.id}/decide`).set('Authorization', authHeader('moderator')).send({ stage: 'final', decision: 'safe' })).status,
      409
    );
    await pool.query("UPDATE posts SET image_moderation_status = 'rejected_hold' WHERE id = $1", [pHold.body.data.id]);
    const appealHold = await request(app)
      .post(`/api/posts/${pHold.body.data.id}/appeal`)
      .set('Authorization', authHeader('user'));
    assert.equal(appealHold.status, 200);
    assert.equal(appealHold.body.data.status, 'appeal_pending');
  });

  test('Full Appeals (core post/comment + group-appeal-*), Report clean/image/message/violence resolution, and Admin override/filter export on PostgreSQL', async () => {
    const groupId = seed.seedGroupId;
    const postId = seed.seedPostId;

    // 1. Create comments & group posts/appeals so GET /api/appeals exercises both core & group appeal read models
    const cmtRes = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bình luận để kiểm thử appeal & override' });
    assert.equal(cmtRes.status, 201);
    const cmtId = cmtRes.body.data.id;

    // Join user2 to group and create 4 rejected group posts -> 4 group appeals for System Admin resolution
    await request(app).post(`/api/groups/${groupId}/join`).set('Authorization', authHeader('user2'));
    const grpAppealIds = [];
    for (let i = 0; i < 4; i++) {
      const gp = await pool.query(
        `INSERT INTO community_group_posts
           (group_id, author_id, content, image_url, ai_label, ai_confidence, ai_action, review_status, image_moderation)
         VALUES ($1, $2, $3, $4, $5, 0.92, 'hide', 'rejected', $6::jsonb)
         RETURNING id`,
        [
          groupId,
          USERS.regular2.id,
          `Bài nhóm bị từ chối #${i}`,
          i === 0 ? 'https://res.cloudinary.com/demo/image/upload/v1/g0.jpg' : null,
          i === 1 ? 'Normal' : 'Violence',
          i === 1
            ? JSON.stringify({ decision: 'rejected', confidence: 0.91 })
            : i === 2
              ? JSON.stringify({ decision: 'sensitive', confidence: 0.85 })
              : null,
        ]
      );
      const ga = await pool.query(
        `INSERT INTO community_group_appeals (group_id, post_id, user_id, appeal_reason, status)
         VALUES ($1, $2, $3, $4, 'pending') RETURNING id`,
        [groupId, gp.rows[0].id, USERS.regular2.id, `Lý do kháng cáo nhóm #${i}`]
      );
      grpAppealIds.push(ga.rows[0].id);
    }

    // Create 6 core appeals on distinct posts & comments (respecting idx_unique_pending_appeal)
    const appealPostIds = [postId];
    for (let i = 0; i < 2; i++) {
      const pRow = await pool.query(
        `INSERT INTO posts (author_id, content, privacy, ai_status) VALUES ($1, $2, 'public', 'hidden') RETURNING id`,
        [USERS.regular.id, `Bài viết kháng cáo #${i}`]
      );
      appealPostIds.push(pRow.rows[0].id);
    }
    const appealCmtIds = [cmtId];
    for (let i = 0; i < 2; i++) {
      const cRow = await pool.query(
        `INSERT INTO comments (post_id, author_id, content, is_hidden, ai_status) VALUES ($1, $2, $3, TRUE, 'hidden') RETURNING id`,
        [postId, USERS.regular.id, `Bình luận kháng cáo #${i}`]
      );
      appealCmtIds.push(cRow.rows[0].id);
    }
    const coreTargets = [
      { contentType: 'post', contentId: appealPostIds[0] },
      { contentType: 'post', contentId: appealPostIds[1] },
      { contentType: 'post', contentId: appealPostIds[2] },
      { contentType: 'comment', contentId: appealCmtIds[0] },
      { contentType: 'comment', contentId: appealCmtIds[1] },
      { contentType: 'comment', contentId: appealCmtIds[2] },
    ];
    const coreAppealIds = [];
    for (const [idx, target] of coreTargets.entries()) {
      const aRes = await request(app)
        .post('/api/appeals')
        .set('Authorization', authHeader('user'))
        .send({
          contentType: target.contentType,
          contentId: String(target.contentId),
          originalText: `Nội dung khiếu nại #${idx}`,
          aiPredictedLabel: 'Violence',
          aiConfidence: 0.91,
          appealReason: `Kháng cáo #${idx}`,
        });
      assert.equal(aRes.status, 200);
      coreAppealIds.push(aRes.body.data.id);
    }

    // GET /api/appeals lists both core and group appeals sorted by pending + created_at
    const listAllAppeals = await request(app)
      .get('/api/appeals')
      .set('Authorization', authHeader('moderator'));
    assert.equal(listAllAppeals.status, 200);
    assert.ok(listAllAppeals.body.data.some((a) => String(a.id).startsWith('group-appeal-')));
    assert.ok(listAllAppeals.body.data.some((a) => String(a.id) === String(coreAppealIds[0])));

    // 2. Resolve group-appeal-* via PATCH /api/appeals/group-appeal-:id (404, approved Normal/Violence/Hate Speech/Toxic, rejected, 409)
    assert.equal(
      (await request(app).patch('/api/appeals/group-appeal-999999').set('Authorization', authHeader('admin')).send({ status: 'rejected' })).status,
      404
    );

    const gAppNormal = await request(app)
      .patch(`/api/appeals/group-appeal-${grpAppealIds[0]}`)
      .set('Authorization', authHeader('admin'))
      .send({ status: 'approved', newLabel: 'Normal', adminNotes: 'Minh oan bài nhóm' });
    assert.equal(gAppNormal.status, 200);

    // Duplicate resolution on same group appeal -> 409
    assert.equal(
      (await request(app).patch(`/api/appeals/group-appeal-${grpAppealIds[0]}`).set('Authorization', authHeader('admin')).send({ status: 'rejected' })).status,
      409
    );

    const gAppViol = await request(app)
      .patch(`/api/appeals/group-appeal-${grpAppealIds[1]}`)
      .set('Authorization', authHeader('admin'))
      .send({ status: 'approved', newLabel: 'Violence', adminNotes: 'Giữ nhãn bạo lực' });
    assert.equal(gAppViol.status, 200);

    const gAppHate = await request(app)
      .patch(`/api/appeals/group-appeal-${grpAppealIds[2]}`)
      .set('Authorization', authHeader('admin'))
      .send({ status: 'approved', newLabel: 'Hate Speech', adminNotes: 'Đổi sang thù ghét' });
    assert.equal(gAppHate.status, 200);

    const gAppRej = await request(app)
      .patch(`/api/appeals/group-appeal-${grpAppealIds[3]}`)
      .set('Authorization', authHeader('admin'))
      .send({ status: 'rejected', adminNotes: 'Từ chối khiếu nại nhóm' });
    assert.equal(gAppRej.status, 200);

    // 3. Resolve core appeals (post & comment): 404, 409, Normal, Violence, Hate Speech, Toxic
    assert.equal(
      (await request(app).patch('/api/appeals/999999').set('Authorization', authHeader('moderator')).send({ status: 'rejected' })).status,
      404
    );
    assert.equal((await request(app).patch(`/api/appeals/${coreAppealIds[0]}`).set('Authorization', authHeader('moderator')).send({ status: 'approved', newLabel: 'Violence' })).status, 200);
    assert.equal((await request(app).patch(`/api/appeals/${coreAppealIds[0]}`).set('Authorization', authHeader('moderator')).send({ status: 'rejected' })).status, 409);
    assert.equal((await request(app).patch(`/api/appeals/${coreAppealIds[1]}`).set('Authorization', authHeader('moderator')).send({ status: 'approved', newLabel: 'Hate Speech' })).status, 200);
    assert.equal((await request(app).patch(`/api/appeals/${coreAppealIds[2]}`).set('Authorization', authHeader('moderator')).send({ status: 'approved', newLabel: 'Toxic' })).status, 200);
    assert.equal((await request(app).patch(`/api/appeals/${coreAppealIds[3]}`).set('Authorization', authHeader('moderator')).send({ status: 'approved', newLabel: 'Normal' })).status, 200);
    assert.equal((await request(app).patch(`/api/appeals/${coreAppealIds[4]}`).set('Authorization', authHeader('moderator')).send({ status: 'approved', newLabel: 'Violence' })).status, 200);
    assert.equal((await request(app).patch(`/api/appeals/${coreAppealIds[5]}`).set('Authorization', authHeader('moderator')).send({ status: 'approved', newLabel: 'Toxic' })).status, 200);

    // 4. Report resolution matrix: fresh approved post & comment -> clean recovery (Normal), image change (NSFW/Violence), violence cooldown, message recall
    const freshRepPost = await pool.query(
      `INSERT INTO posts (author_id, content, image_url, privacy, ai_status)
       VALUES ($1, 'Bài viết để báo cáo kiểm thử', 'https://cdn.wings.test/p/rep.jpg', 'public', 'approved')
       RETURNING id`,
      [USERS.regular.id]
    );
    const repPostId = freshRepPost.rows[0].id;

    const rPost = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({ targetType: 'post', targetId: String(repPostId), reason: 'violence', details: 'Ảnh bạo lực' });
    assert.equal(rPost.status, 200);

    // Resolve with image change + Violence -> cooldown + image override log
    const resImgViol = await request(app)
      .patch(`/api/reports/${rPost.body.data.id}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'resolved_violation',
        textAction: { changed: true, oldLabel: 'Normal', newLabel: 'Violence' },
        imageAction: { changed: true, oldLabel: 'Clean', newLabel: 'Violence' },
        adminNotes: 'Bạo lực cả chữ và ảnh',
      });
    assert.equal(resImgViol.status, 200);

    // Resolve as all-clean Normal -> restores post, lifts cooldown, refunds trust
    const resPostClean = await request(app)
      .patch(`/api/reports/${rPost.body.data.id}`)
      .set('Authorization', authHeader('moderator'))
      .send({
        status: 'resolved_violation',
        newLabel: 'Normal',
        oldLabel: 'Violence',
        adminNotes: 'Thẩm định lại là an toàn',
      });
    assert.equal(resPostClean.status, 200);

    const freshRepCmt = await pool.query(
      `INSERT INTO comments (post_id, author_id, content, image_url, is_hidden, ai_status)
       VALUES ($1, $2, 'Bình luận để báo cáo ảnh', 'https://cdn.wings.test/c/rep.jpg', FALSE, 'approved')
       RETURNING id`,
      [repPostId, USERS.regular.id]
    );
    const repCmtId = freshRepCmt.rows[0].id;
    const rCmt = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({ targetType: 'comment', targetId: String(repCmtId), reason: 'nsfw', details: 'Ảnh nhạy cảm' });
    assert.equal(rCmt.status, 200);
    assert.equal(
      (await request(app).patch(`/api/reports/${rCmt.body.data.id}`).set('Authorization', authHeader('moderator')).send({
        status: 'resolved_violation',
        textAction: { changed: false, oldLabel: 'Normal', newLabel: 'Toxic' },
        imageAction: { changed: true, oldLabel: 'Clean', newLabel: 'NSFW' },
      })).status,
      200
    );
    assert.equal(
      (await request(app).patch(`/api/reports/${rCmt.body.data.id}`).set('Authorization', authHeader('moderator')).send({
        status: 'resolved_violation',
        newLabel: 'Normal',
        oldLabel: 'Toxic',
      })).status,
      200
    );

    const realMsg = await pool.query(
      `INSERT INTO messages (sender_id, receiver_id, content)
       VALUES ($1, $2, 'Tin nhắn vi phạm thật trong DB')
       RETURNING id`,
      [USERS.regular.id, USERS.regular2.id]
    );
    const realMsgId = realMsg.rows[0].id;
    const rMsg = await request(app)
      .post('/api/reports')
      .set('Authorization', authHeader('user2'))
      .send({ targetType: 'message', targetId: String(realMsgId), targetAuthor: USERS.regular.full_name, contentExcerpt: 'Tin nhắn vi phạm thật trong DB', reason: 'harassment' });
    assert.equal(rMsg.status, 200);
    assert.equal(
      (await request(app).patch(`/api/reports/${rMsg.body.data.id}`).set('Authorization', authHeader('moderator')).send({
        status: 'resolved_violation',
        newLabel: 'Hate Speech',
        oldLabel: 'Normal',
      })).status,
      200
    );
    const dbRecalledMsg = await pool.query('SELECT is_recalled, status FROM messages WHERE id = $1', [realMsgId]);
    assert.equal(dbRecalledMsg.rows[0].is_recalled, true);
    assert.equal(dbRecalledMsg.rows[0].status, 'recalled');

    // 5. Admin manual override for comment (Normal & Violence) and post (Normal & Violence) + filtered CSV/Excel exports
    for (const body of [
      { contentType: 'post', contentId: String(postId), rawText: 'Post override violence', originalAiLabel: 'Normal', correctedLabel: 'Violence' },
      { contentType: 'post', contentId: String(postId), rawText: 'Post override normal', originalAiLabel: 'Violence', correctedLabel: 'Normal' },
      { contentType: 'comment', contentId: String(cmtId), rawText: 'Comment override toxic', originalAiLabel: 'Normal', correctedLabel: 'Toxic' },
      { contentType: 'comment', contentId: String(cmtId), rawText: 'Comment override normal', originalAiLabel: 'Toxic', correctedLabel: 'Normal' },
    ]) {
      const ovrRes = await request(app)
        .post('/api/admin/override-ai-label')
        .set('Authorization', authHeader('moderator'))
        .send(body);
      assert.equal(ovrRes.status, 200);
    }

    const overridesList = await request(app).get('/api/admin/ai-overrides').set('Authorization', authHeader('moderator'));
    const firstOvrId = overridesList.body.data[0]?.id;
    const filteredCsv = await request(app)
      .get(`/api/admin/ai-overrides/export?ids=${firstOvrId}&label=Normal&contentType=comment&search=override`)
      .set('Authorization', authHeader('moderator'))
      .buffer(true);
    assert.equal(filteredCsv.status, 200);

    const filteredXlsx = await request(app)
      .get(`/api/admin/ai-overrides/export-excel?label=Normal&contentType=post&search=override`)
      .set('Authorization', authHeader('moderator'))
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    assert.equal(filteredXlsx.status, 200);

    // Extra validation & fallback branches: empty export filter, invalid report status (400), pending pagination limit=1
    const emptyCsv = await request(app)
      .get('/api/admin/ai-overrides/export?label=NonExistent&contentType=message&search=zzz')
      .set('Authorization', authHeader('moderator'))
      .buffer(true);
    assert.equal(emptyCsv.status, 200);

    const invalidStatusRes = await request(app)
      .patch(`/api/reports/${rPost.body.data.id}`)
      .set('Authorization', authHeader('moderator'))
      .send({ status: 'invalid_status' });
    assert.equal(invalidStatusRes.status, 400);
    const dbCheckRep = await pool.query('SELECT status FROM reports WHERE id = $1', [rPost.body.data.id]);
    assert.notEqual(dbCheckRep.rows[0].status, 'invalid_status');

    // Self-report comment (400), missing comment report (404), and invalid image-moderation type (400)
    assert.equal(
      (await request(app).post('/api/reports').set('Authorization', authHeader('user')).send({ targetType: 'comment', targetId: String(repCmtId), reason: 'spam' })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/reports').set('Authorization', authHeader('user2')).send({ targetType: 'comment', targetId: '999999', reason: 'spam' })).status,
      404
    );
    assert.equal(
      (await request(app).post('/api/admin/image-moderation/invalid/1/decide').set('Authorization', authHeader('moderator')).send({ stage: 'first', decision: 'safe' })).status,
      400
    );

    const pendPage = await request(app)
      .get('/api/admin/image-moderation/pending?type=all&page=1&limit=1')
      .set('Authorization', authHeader('moderator'));
    assert.equal(pendPage.status, 200);
  });
});
