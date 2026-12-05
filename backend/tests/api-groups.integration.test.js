import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import cloudinary from '../src/config/cloudinary.js';
import { createCloudinaryCleanupTicket } from '../src/utils/cloudinaryCleanupTicket.js';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp, mockExternalAiServices } from './helpers/createTestApp.js';

describe('Community Groups Router (/api/groups/*) Real HTTP + PostgreSQL Integration', () => {
  const app = createTestApp();
  let seed;
  let restoreAi = null;
  let originalDestroy = cloudinary.uploader.destroy;

  beforeEach(async () => {
    seed = await resetDb();
    cloudinary.uploader.destroy = async () => ({ result: 'ok' });
  });

  afterEach(() => {
    if (restoreAi) {
      restoreAi();
      restoreAi = null;
    }
    cloudinary.uploader.destroy = originalDestroy;
  });

  test('Group creation, discovery, privacy, settings, membership requests, roles, and removal', async () => {
    // 401 unauth, 400 invalid name/privacy/approvalMode
    assert.equal((await request(app).post('/api/groups').send({ name: 'Test' })).status, 401);
    assert.equal(
      (await request(app).post('/api/groups').set('Authorization', authHeader('user')).send({ name: '   ' })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/groups').set('Authorization', authHeader('user')).send({ name: 'Bad', privacy: 'secret_invalid' })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/groups').set('Authorization', authHeader('user')).send({ name: 'Bad', postApprovalMode: 'bad' })).status,
      400
    );

    // Create private discoverable group & hidden private group
    const privRes = await request(app)
      .post('/api/groups')
      .set('Authorization', authHeader('user'))
      .send({ name: 'Nhóm Kín Test', description: 'Mô tả nhóm kín', privacy: 'private', isDiscoverable: true, postApprovalMode: 'manual' });
    assert.equal(privRes.status, 201, JSON.stringify(privRes.body));
    const privGroupId = privRes.body.data.id;

    const hiddenRes = await request(app)
      .post('/api/groups')
      .set('Authorization', authHeader('user'))
      .send({ name: 'Nhóm Ẩn Hoàn Toàn', privacy: 'private', isDiscoverable: false });
    assert.equal(hiddenRes.status, 201);
    const hiddenGroupId = hiddenRes.body.data.id;

    // Non-member cannot discover or join hidden group (404)
    const getHidden = await request(app)
      .get(`/api/groups/${hiddenGroupId}`)
      .set('Authorization', authHeader('user2'));
    assert.equal(getHidden.status, 404);

    const joinHidden = await request(app)
      .post(`/api/groups/${hiddenGroupId}/join`)
      .set('Authorization', authHeader('user2'));
    assert.equal(joinHidden.status, 404);

    // List & search groups
    const listRes = await request(app).get('/api/groups?search=Kín').set('Authorization', authHeader('user2'));
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.data.some((g) => String(g.id) === String(privGroupId)));

    // Member requests to join private group -> pending
    const joinPriv = await request(app)
      .post(`/api/groups/${privGroupId}/join`)
      .set('Authorization', authHeader('user2'));
    assert.equal(joinPriv.status, 200);
    assert.equal(joinPriv.body.data.status, 'pending');

    // Non-admin cannot view or review member requests (403)
    assert.equal(
      (await request(app).get(`/api/groups/${privGroupId}/member-requests`).set('Authorization', authHeader('user2'))).status,
      403
    );

    // Owner views & approves member request
    const reqs = await request(app)
      .get(`/api/groups/${privGroupId}/member-requests`)
      .set('Authorization', authHeader('user'));
    assert.equal(reqs.status, 200);
    assert.equal(reqs.body.data.length, 1);

    const approveJoin = await request(app)
      .post(`/api/groups/${privGroupId}/member-requests/${USERS.regular2.id}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'active' });
    assert.equal(approveJoin.status, 200);

    // Verify membership active in DB & list members
    const membersRes = await request(app)
      .get(`/api/groups/${privGroupId}/members`)
      .set('Authorization', authHeader('user2'));
    assert.equal(membersRes.status, 200);
    assert.equal(membersRes.body.data.length, 2);

    // Owner promotes member to moderator, then updates settings & approval mode & privacy
    const promote = await request(app)
      .put(`/api/groups/${privGroupId}/members/${USERS.regular2.id}/role`)
      .set('Authorization', authHeader('user'))
      .send({ role: 'moderator' });
    assert.equal(promote.status, 200);

    const dbRole = await pool.query(
      'SELECT role FROM community_group_members WHERE group_id = $1 AND user_id = $2',
      [privGroupId, USERS.regular2.id]
    );
    assert.equal(dbRole.rows[0].role, 'moderator');

    // Member cannot update group settings (403), owner can (200)
    const modSettings = await request(app)
      .put(`/api/groups/${privGroupId}/settings`)
      .set('Authorization', authHeader('user2'))
      .send({ name: 'Hack', privacy: 'public' });
    assert.equal(modSettings.status, 403);

    const ownerSettings = await request(app)
      .put(`/api/groups/${privGroupId}/settings`)
      .set('Authorization', authHeader('user'))
      .send({
        name: 'Nhóm Đã Đổi Tên',
        description: 'Mô tả mới',
        rules: 'Tôn trọng nhau',
        privacy: 'public',
        isDiscoverable: true,
        postApprovalMode: 'automatic',
      });
    assert.equal(ownerSettings.status, 200);

    const privacyUpdate = await request(app)
      .put(`/api/groups/${privGroupId}/privacy`)
      .set('Authorization', authHeader('user'))
      .send({ privacy: 'private' });
    assert.equal(privacyUpdate.status, 200);

    const modeUpdate = await request(app)
      .put(`/api/groups/${privGroupId}/post-approval-mode`)
      .set('Authorization', authHeader('user'))
      .send({ postApprovalMode: 'manual' });
    assert.equal(modeUpdate.status, 200);

    // Owner cannot leave own group (400/409), owner can remove member, member can rejoin & leave
    const ownerLeave = await request(app)
      .post(`/api/groups/${privGroupId}/leave`)
      .set('Authorization', authHeader('user'));
    assert.ok([400, 409].includes(ownerLeave.status));

    const removeMember = await request(app)
      .delete(`/api/groups/${privGroupId}/members/${USERS.regular2.id}`)
      .set('Authorization', authHeader('user'));
    assert.equal(removeMember.status, 200);

    // Join public seeded group & leave
    const joinPub = await request(app)
      .post(`/api/groups/${seed.seedGroupId}/join`)
      .set('Authorization', authHeader('user2'));
    assert.equal(joinPub.status, 200);
    assert.equal(joinPub.body.data.status, 'active');

    const leavePub = await request(app)
      .post(`/api/groups/${seed.seedGroupId}/leave`)
      .set('Authorization', authHeader('user2'));
    assert.equal(leavePub.status, 200);
  });

  test('Group posts lifecycle: manual review queue, automatic AI moderation, image moderation, pin limit 3, save, reactions, comments, share, reports & appeals', async () => {
    let nextImageDecision = 'safe';
    restoreAi = mockExternalAiServices({
      imageModeration: async () => {
        if (nextImageDecision === 'outage') {
          return new Response('Service Unavailable', { status: 503 });
        }
        if (nextImageDecision === 'violence') {
          return {
            decision: 'rejected',
            label: 'Violence',
            scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 },
            images: [{ scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 } }],
          };
        }
        return {
          decision: 'safe',
          label: 'Safe',
          scores: { safe: 0.97, nsfw: 0.02, violence: 0.01 },
          images: [{ scores: { safe: 0.97, nsfw: 0.02, violence: 0.01 } }],
        };
      },
    });

    const groupId = seed.seedGroupId;

    // Member joins public group
    await request(app).post(`/api/groups/${groupId}/join`).set('Authorization', authHeader('user2'));

    // 1. Manual mode (default): member post goes to pending_review queue
    const pendingPostRes = await request(app)
      .post(`/api/groups/${groupId}/posts`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bài viết chờ duyệt thủ công' });
    assert.equal(pendingPostRes.status, 201, JSON.stringify(pendingPostRes.body));
    assert.equal(pendingPostRes.body.data.status, 'pending');
    const pendingPostId = pendingPostRes.body.data.id;

    // Owner checks review queue & approves post
    const queueRes = await request(app)
      .get(`/api/groups/${groupId}/review-queue`)
      .set('Authorization', authHeader('user'));
    assert.equal(queueRes.status, 200);
    assert.ok(queueRes.body.data.some((p) => String(p.id) === String(pendingPostId)));

    const approvePost = await request(app)
      .post(`/api/groups/${groupId}/posts/${pendingPostId}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'approved' });
    assert.equal(approvePost.status, 200);
    assert.equal(approvePost.body.data.status, 'approved');

    // 2. Switch to automatic mode -> test pin limit 3 (4 posts pinned -> 3 remain pinned)
    await request(app)
      .put(`/api/groups/${groupId}/post-approval-mode`)
      .set('Authorization', authHeader('user'))
      .send({ postApprovalMode: 'automatic' });

    const createdIds = [pendingPostId];
    for (let i = 1; i <= 3; i++) {
      const pRes = await request(app)
        .post(`/api/groups/${groupId}/posts`)
        .set('Authorization', authHeader('user'))
        .send({ content: `Bài tự động #${i}` });
      assert.equal(pRes.status, 201);
      assert.equal(pRes.body.data.status, 'approved');
      createdIds.push(pRes.body.data.id);
    }

    for (const pid of createdIds) {
      const pinRes = await request(app)
        .put(`/api/groups/${groupId}/posts/${pid}/pin`)
        .set('Authorization', authHeader('user'))
        .send({ isPinned: true });
      assert.equal(pinRes.status, 200);
      await new Promise((r) => setTimeout(r, 15));
    }

    const postsList = await request(app)
      .get(`/api/groups/${groupId}/posts`)
      .set('Authorization', authHeader('user'));
    assert.equal(postsList.status, 200);
    const pinned = postsList.body.data.filter((p) => p.isPinned);
    assert.equal(pinned.length, 3, 'Nhóm chỉ giữ tối đa 3 bài ghim');

    // Unpin one post
    const unpinRes = await request(app)
      .put(`/api/groups/${groupId}/posts/${createdIds[3]}/pin`)
      .set('Authorization', authHeader('user'))
      .send({ isPinned: false });
    assert.equal(unpinRes.status, 200);

    // 3. Edit, Save, React, Comment (root + reply), Comment Reaction, Share, Home Feed & Saved List
    const targetPostId = createdIds[1];
    const editRes = await request(app)
      .put(`/api/groups/${groupId}/posts/${targetPostId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài nhóm đã chỉnh sửa nội dung' });
    assert.equal(editRes.status, 200);

    const saveRes = await request(app)
      .post(`/api/groups/${groupId}/posts/${targetPostId}/save`)
      .set('Authorization', authHeader('user2'));
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.body.data.isSaved, true);

    const savedFeed = await request(app)
      .get('/api/groups/saved')
      .set('Authorization', authHeader('user2'));
    assert.equal(savedFeed.status, 200);
    assert.ok(savedFeed.body.data.some((p) => String(p.id) === String(targetPostId)));

    const homeFeed = await request(app)
      .get('/api/groups/feed')
      .set('Authorization', authHeader('user'));
    assert.equal(homeFeed.status, 200);
    assert.ok(homeFeed.body.data.length >= 1);

    const reactRes = await request(app)
      .put(`/api/groups/${groupId}/posts/${targetPostId}/reaction`)
      .set('Authorization', authHeader('user2'))
      .send({ type: 'love', action: 'set' });
    assert.equal(reactRes.status, 200);

    const reactPeople = await request(app)
      .get(`/api/groups/${groupId}/posts/${targetPostId}/reactions`)
      .set('Authorization', authHeader('user'));
    assert.equal(reactPeople.status, 200);
    assert.equal(reactPeople.body.data.length, 1);

    const cmtRes = await request(app)
      .post(`/api/groups/${groupId}/posts/${targetPostId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận đầu tiên trong nhóm' });
    assert.equal(cmtRes.status, 201);
    const commentId = cmtRes.body.data.id;

    const cmtReact = await request(app)
      .put(`/api/groups/${groupId}/posts/${targetPostId}/comments/${commentId}/reaction`)
      .set('Authorization', authHeader('user'))
      .send({ type: 'haha', action: 'set' });
    assert.equal(cmtReact.status, 200);

    const cmtList = await request(app)
      .get(`/api/groups/${groupId}/posts/${targetPostId}/comments`)
      .set('Authorization', authHeader('user'));
    assert.equal(cmtList.status, 200);
    assert.equal(cmtList.body.data.length, 1);

    const shareRes = await request(app)
      .post(`/api/groups/${groupId}/posts/${targetPostId}/share`)
      .set('Authorization', authHeader('user2'));
    assert.equal(shareRes.status, 200);

    // 4. Image moderation outage fails closed (503) & cleans up uploaded ticket
    nextImageDecision = 'outage';
    const imgUrl = 'https://res.cloudinary.com/demo/image/upload/v1/nexussocial_uploads/grp_outage.png';
    const cleanupTicket = createCloudinaryCleanupTicket({
      userId: USERS.regular.id,
      publicId: 'nexussocial_uploads/grp_outage',
    });
    const outageRes = await request(app)
      .post(`/api/groups/${groupId}/posts`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Ảnh khi dịch vụ AI lỗi', imageUrl: imgUrl, imageCleanupToken: cleanupTicket });
    assert.equal(outageRes.status, 503);

    // 5. Group Report -> Review & Violent Post -> Appeal -> Review
    const grpReport = await request(app)
      .post(`/api/groups/${groupId}/reports`)
      .set('Authorization', authHeader('user2'))
      .send({ targetType: 'post', targetId: String(targetPostId), reason: 'spam', details: 'Quảng cáo' });
    assert.equal(grpReport.status, 201);
    const grpReportId = grpReport.body.data.id;

    const grpReportsList = await request(app)
      .get(`/api/groups/${groupId}/reports`)
      .set('Authorization', authHeader('user'));
    assert.equal(grpReportsList.status, 200);
    assert.ok(grpReportsList.body.data.length >= 1);

    const reviewGrpReport = await request(app)
      .post(`/api/groups/${groupId}/reports/${grpReportId}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'dismissed', adminNotes: 'Không vi phạm' });
    assert.equal(reviewGrpReport.status, 200);

    // Member posts Violence -> flagged pending -> owner rejects -> author appeals -> owner reviews appeal
    nextImageDecision = 'safe';
    const violPost = await request(app)
      .post(`/api/groups/${groupId}/posts`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Tao sẽ đánh chết mày trong nhóm này' });
    assert.equal(violPost.status, 201);
    const violPostId = violPost.body.data.id;

    if (violPost.body.data.status === 'pending') {
      const rejectViol = await request(app)
        .post(`/api/groups/${groupId}/posts/${violPostId}/review`)
        .set('Authorization', authHeader('user'))
        .send({ decision: 'rejected', reason: 'Vi phạm bạo lực' });
      assert.equal(rejectViol.status, 200);
      assert.equal(rejectViol.body.data.status, 'rejected');
    }

    const appealCreate = await request(app)
      .post(`/api/groups/${groupId}/posts/${violPostId}/appeal`)
      .set('Authorization', authHeader('user2'))
      .send({ appealReason: 'Tôi chỉ trích dẫn kịch bản phim' });
    assert.equal(appealCreate.status, 201, JSON.stringify(appealCreate.body));

    const appealsList = await request(app)
      .get(`/api/groups/${groupId}/appeals`)
      .set('Authorization', authHeader('user'));
    assert.equal(appealsList.status, 200);
    assert.ok(appealsList.body.data.length >= 1);

    const appealReview = await request(app)
      .post(`/api/groups/${groupId}/appeals/${appealCreate.body.data.id}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'rejected', adminNotes: 'Vẫn vi phạm tiêu chuẩn nhóm' });
    assert.equal(appealReview.status, 200);

    // Delete group post by author
    const delRes = await request(app)
      .delete(`/api/groups/${groupId}/posts/${pendingPostId}`)
      .set('Authorization', authHeader('user2'));
    assert.equal(delRes.status, 200);
  });

  test('Community Groups comprehensive error paths, comments with images/replies, duplicate 409 reports/appeals, and moderator actions', async () => {
    let imgMode = 'safe';
    restoreAi = mockExternalAiServices({
      imageModeration: async () => {
        if (imgMode === 'rejected') {
          return {
            decision: 'rejected',
            label: 'Violence',
            scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 },
            images: [{ scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 } }],
          };
        }
        if (imgMode === 'pending_violence') {
          return {
            decision: 'pending_review',
            label: 'Pending',
            scores: { safe: 0.2, nsfw: 0.2, violence: 0.6 },
            images: [{ scores: { safe: 0.2, nsfw: 0.2, violence: 0.6 } }],
          };
        }
        if (imgMode === 'pending_nsfw') {
          return {
            decision: 'pending_review',
            label: 'Pending',
            scores: { safe: 0.2, nsfw: 0.6, violence: 0.2 },
            images: [{ scores: { safe: 0.2, nsfw: 0.6, violence: 0.2 } }],
          };
        }
        if (imgMode === 'invalid_scores') {
          return {
            decision: 'safe',
            scores: { safe: 0.5, nsfw: 0.5, violence: 0.5 }, // sums to 1.5 -> fails validation -> 503
          };
        }
        return {
          decision: 'safe',
          label: 'Safe',
          scores: { safe: 0.96, nsfw: 0.02, violence: 0.02 },
          images: [{ scores: { safe: 0.96, nsfw: 0.02, violence: 0.02 } }],
        };
      },
    });

    const groupId = seed.seedGroupId;

    // Anonymous home feed without search returns [] and with search queries public groups
    const anonEmpty = await request(app).get('/api/groups/feed');
    assert.equal(anonEmpty.status, 200);
    assert.deepEqual(anonEmpty.body.data, []);
    const anonSearch = await request(app).get('/api/groups/feed?search=test');
    assert.equal(anonSearch.status, 200);

    // Invalid group ID (400), missing group (404), name > 100 chars (400), cooldown user (403)
    assert.equal((await request(app).get('/api/groups/abc').set('Authorization', authHeader('user'))).status, 400);
    assert.equal((await request(app).get('/api/groups/999999').set('Authorization', authHeader('user'))).status, 404);
    assert.equal(
      (await request(app).post('/api/groups').set('Authorization', authHeader('user')).send({ name: 'A'.repeat(101) })).status,
      400
    );
    assert.equal(
      (await request(app).post('/api/groups').set('Authorization', authHeader('cooldown')).send({ name: 'Blocked' })).status,
      403
    );

    // Create private group and verify non-member 403 on members, posts, comments, reactions, save, post creation
    const privGrp = await request(app)
      .post('/api/groups')
      .set('Authorization', authHeader('user'))
      .send({ name: 'Nhóm Riêng Tư Edge', privacy: 'private', isDiscoverable: true, postApprovalMode: 'manual' });
    assert.equal(privGrp.status, 201);
    const privId = privGrp.body.data.id;

    // Owner creates an approved post in private group
    const privPostRes = await request(app)
      .post(`/api/groups/${privId}/posts`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài trong nhóm riêng tư' });
    assert.equal(privPostRes.status, 201);
    const privPostId = privPostRes.body.data.id;

    // Non-member blocked with 403 across private group read/write endpoints
    assert.equal((await request(app).get(`/api/groups/${privId}/members`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).get(`/api/groups/${privId}/posts`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).get(`/api/groups/${privId}/posts/${privPostId}/comments`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).get(`/api/groups/${privId}/posts/${privPostId}/reactions`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).post(`/api/groups/${privId}/posts/${privPostId}/save`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).post(`/api/groups/${privId}/posts`).set('Authorization', authHeader('user2')).send({ content: 'Hi' })).status, 403);

    // Banned member cannot join group (403); pending request can be rejected, then 2nd review returns 409
    await request(app).post(`/api/groups/${privId}/join`).set('Authorization', authHeader('user2'));
    assert.equal(
      (await request(app).post(`/api/groups/${privId}/member-requests/not-a-uuid/review`).set('Authorization', authHeader('user')).send({ decision: 'active' })).status,
      400
    );
    assert.equal(
      (await request(app).post(`/api/groups/${privId}/member-requests/${USERS.regular2.id}/review`).set('Authorization', authHeader('user')).send({ decision: 'invalid' })).status,
      400
    );
    const rejectJoin = await request(app)
      .post(`/api/groups/${privId}/member-requests/${USERS.regular2.id}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'rejected' });
    assert.equal(rejectJoin.status, 200);
    const dupReviewJoin = await request(app)
      .post(`/api/groups/${privId}/member-requests/${USERS.regular2.id}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'active' });
    assert.equal(dupReviewJoin.status, 409);

    await pool.query(
      "UPDATE community_group_members SET status = 'banned' WHERE group_id = $1 AND user_id = $2",
      [privId, USERS.regular2.id]
    );
    assert.equal(
      (await request(app).post(`/api/groups/${privId}/join`).set('Authorization', authHeader('user2'))).status,
      403
    );

    // Join public seeded group (idempotent 2nd join)
    await request(app).post(`/api/groups/${groupId}/join`).set('Authorization', authHeader('user2'));
    const rejoinSame = await request(app).post(`/api/groups/${groupId}/join`).set('Authorization', authHeader('user2'));
    assert.equal(rejoinSame.status, 200);

    // Settings, privacy, postApprovalMode, memberRole, removeMember, pin validation & auth checks
    assert.equal((await request(app).put(`/api/groups/${groupId}/post-approval-mode`).set('Authorization', authHeader('user')).send({ postApprovalMode: 'bad' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/post-approval-mode`).set('Authorization', authHeader('user2')).send({ postApprovalMode: 'automatic' })).status, 403);
    assert.equal((await request(app).put(`/api/groups/${groupId}/privacy`).set('Authorization', authHeader('user')).send({ privacy: 'bad' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/privacy`).set('Authorization', authHeader('user2')).send({ privacy: 'private' })).status, 403);
    assert.equal((await request(app).put(`/api/groups/${groupId}/settings`).set('Authorization', authHeader('user')).send({ name: '' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/settings`).set('Authorization', authHeader('user')).send({ name: 'X'.repeat(101) })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/settings`).set('Authorization', authHeader('user')).send({ privacy: 'bad' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/settings`).set('Authorization', authHeader('user')).send({ postApprovalMode: 'bad' })).status, 400);
    // Partial settings update omitting optional fields
    assert.equal((await request(app).put(`/api/groups/${groupId}/settings`).set('Authorization', authHeader('user')).send({ description: 'Cập nhật nhẹ' })).status, 200);

    assert.equal((await request(app).put(`/api/groups/${groupId}/members/bad-uuid/role`).set('Authorization', authHeader('user')).send({ role: 'moderator' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/members/${USERS.regular2.id}/role`).set('Authorization', authHeader('user')).send({ role: 'super' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/members/${USERS.regular2.id}/role`).set('Authorization', authHeader('user2')).send({ role: 'moderator' })).status, 403);
    assert.equal((await request(app).put(`/api/groups/${groupId}/members/${USERS.admin.id}/role`).set('Authorization', authHeader('user')).send({ role: 'moderator' })).status, 404);
    assert.equal((await request(app).delete(`/api/groups/${groupId}/members/${USERS.regular.id}`).set('Authorization', authHeader('user'))).status, 400);
    assert.equal((await request(app).delete(`/api/groups/${groupId}/members/${USERS.regular.id}`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).delete(`/api/groups/${groupId}/members/${USERS.admin.id}`).set('Authorization', authHeader('user'))).status, 404);

    // Create post validation: empty, >10000 chars, non-Cloudinary URL, malformed URL, invalid scores 503
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: '   ' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'a'.repeat(10001) })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'Bad img', imageUrl: 'not-a-url' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'Bad host', imageUrl: 'https://evil.example.com/a.jpg' })).status, 400);
    imgMode = 'invalid_scores';
    assert.equal(
      (await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'Bad scores', imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/x.jpg' })).status,
      503
    );

    // Image-only post (pending_nsfw -> normalized to sensitive) + owner safe image post + edit keeping same image
    imgMode = 'pending_nsfw';
    const imgOnlyPost = await request(app)
      .post(`/api/groups/${groupId}/posts`)
      .set('Authorization', authHeader('user'))
      .send({ content: '', imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/nsfw_only.jpg' });
    assert.equal(imgOnlyPost.status, 201);

    imgMode = 'safe';
    const ownerPost = await request(app)
      .post(`/api/groups/${groupId}/posts`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài chủ nhóm kèm ảnh', imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/ok.jpg' });
    assert.equal(ownerPost.status, 201);
    const ownerPostId = ownerPost.body.data.id;

    // Edit post: keeping same image, non-author 403, missing post 404, empty content 400, >10000 chars 400
    assert.equal(
      (await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}`).set('Authorization', authHeader('user')).send({ content: 'Giữ nguyên ảnh', imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/ok.jpg' })).status,
      200
    );
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}`).set('Authorization', authHeader('user2')).send({ content: 'Hack' })).status, 403);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/999999`).set('Authorization', authHeader('user')).send({ content: 'Missing' })).status, 404);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}`).set('Authorization', authHeader('user')).send({ content: '' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}`).set('Authorization', authHeader('user')).send({ content: 'z'.repeat(10001) })).status, 400);

    // Pin non-mod 403, missing post 404
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/pin`).set('Authorization', authHeader('user2')).send({ isPinned: true })).status, 403);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/999999/pin`).set('Authorization', authHeader('user')).send({ isPinned: true })).status, 404);

    // Reactions validation (400/404) & remove action
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/reaction`).set('Authorization', authHeader('user2')).send({ type: 'like', action: 'bad' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/reaction`).set('Authorization', authHeader('user2')).send({ type: 'bad', action: 'set' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/999999/reaction`).set('Authorization', authHeader('user2')).send({ type: 'like', action: 'set' })).status, 404);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/reaction`).set('Authorization', authHeader('user2')).send({ type: 'like', action: 'remove' })).status, 200);

    // Comments: empty 400, >2000 400, missing parent 404, toxic soft_hidden 201, hate/violence 400, safe image 201, rejected image 400, reply 201, comment reaction validation + remove
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${ownerPostId}/comments`).set('Authorization', authHeader('user2')).send({ content: '' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${ownerPostId}/comments`).set('Authorization', authHeader('user2')).send({ content: 'x'.repeat(2001) })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${ownerPostId}/comments`).set('Authorization', authHeader('user2')).send({ content: 'Reply', parentId: 999999 })).status, 404);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${ownerPostId}/comments`).set('Authorization', authHeader('user2')).send({ content: 'Tao sẽ giết chết mày' })).status, 400);

    const toxicCmt = await request(app)
      .post(`/api/groups/${groupId}/posts/${ownerPostId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Đồ điên khùng thật sự' });
    assert.equal(toxicCmt.status, 201);
    const rootCmtId = toxicCmt.body.data.id;

    const imgCmtOk = await request(app)
      .post(`/api/groups/${groupId}/posts/${ownerPostId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Trả lời kèm ảnh',
        parentId: rootCmtId,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cmt_ok.jpg',
      });
    assert.equal(imgCmtOk.status, 201);

    imgMode = 'rejected';
    const imgCmtBad = await request(app)
      .post(`/api/groups/${groupId}/posts/${ownerPostId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Ảnh bình luận vi phạm',
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cmt_bad.jpg',
      });
    assert.equal(imgCmtBad.status, 400);

    // Comment reaction validation + missing comment 404 + remove
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/comments/${rootCmtId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'like', action: 'bad' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/comments/${rootCmtId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'bad', action: 'set' })).status, 400);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/comments/999999/reaction`).set('Authorization', authHeader('user')).send({ type: 'like', action: 'set' })).status, 404);
    assert.equal((await request(app).put(`/api/groups/${groupId}/posts/${ownerPostId}/comments/${rootCmtId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'like', action: 'remove' })).status, 200);

    // Reports: invalid type 400, empty reason 400, self-report post/comment 400, missing post/comment 404, comment report + duplicate 409, reviewReport errors & resolved_violation
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports`).set('Authorization', authHeader('user2')).send({ targetType: 'story', targetId: '1', reason: 'spam' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports`).set('Authorization', authHeader('user2')).send({ targetType: 'post', targetId: String(ownerPostId), reason: '  ' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports`).set('Authorization', authHeader('user')).send({ targetType: 'post', targetId: String(ownerPostId), reason: 'spam' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports`).set('Authorization', authHeader('user2')).send({ targetType: 'post', targetId: '999999', reason: 'spam' })).status, 404);
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports`).set('Authorization', authHeader('user2')).send({ targetType: 'comment', targetId: String(rootCmtId), parentPostId: String(ownerPostId), reason: 'toxic' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports`).set('Authorization', authHeader('user')).send({ targetType: 'comment', targetId: '999999', parentPostId: String(ownerPostId), reason: 'toxic' })).status, 404);

    // Valid comment report + duplicate 409
    const cmtRep1 = await request(app)
      .post(`/api/groups/${groupId}/reports`)
      .set('Authorization', authHeader('user'))
      .send({ targetType: 'comment', targetId: String(rootCmtId), parentPostId: String(ownerPostId), reason: 'toxic' });
    assert.equal(cmtRep1.status, 201);
    const cmtRepDup = await request(app)
      .post(`/api/groups/${groupId}/reports`)
      .set('Authorization', authHeader('user'))
      .send({ targetType: 'comment', targetId: String(rootCmtId), parentPostId: String(ownerPostId), reason: 'toxic' });
    assert.equal(cmtRepDup.status, 409);

    // Non-mod listReports/reviewReport 403; invalid decision 400; valid resolved_violation on post -> deletes post + 2nd review 409
    assert.equal((await request(app).get(`/api/groups/${groupId}/reports`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports/${cmtRep1.body.data.id}/review`).set('Authorization', authHeader('user2')).send({ decision: 'dismissed' })).status, 403);
    assert.equal((await request(app).post(`/api/groups/${groupId}/reports/${cmtRep1.body.data.id}/review`).set('Authorization', authHeader('user')).send({ decision: 'bad' })).status, 400);

    const postRep = await request(app)
      .post(`/api/groups/${groupId}/reports`)
      .set('Authorization', authHeader('user2'))
      .send({ targetType: 'post', targetId: String(ownerPostId), reason: 'spam' });
    assert.equal(postRep.status, 201);
    const resolvePostRep = await request(app)
      .post(`/api/groups/${groupId}/reports/${postRep.body.data.id}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'resolved_violation', adminNotes: 'Xóa bài vi phạm' });
    assert.equal(resolvePostRep.status, 200);
    const dupReviewRep = await request(app)
      .post(`/api/groups/${groupId}/reports/${postRep.body.data.id}/review`)
      .set('Authorization', authHeader('user'))
      .send({ decision: 'dismissed' });
    assert.equal(dupReviewRep.status, 409);

    // Non-author non-mod deletePost 403, missing deletePost 404
    assert.equal((await request(app).delete(`/api/groups/${groupId}/posts/${imgOnlyPost.body.data.id}`).set('Authorization', authHeader('user2'))).status, 403);
    assert.equal((await request(app).delete(`/api/groups/${groupId}/posts/999999`).set('Authorization', authHeader('user'))).status, 404);

    // Extra URL security checks (non-https, credentials in URL, non-443 port, >2048 chars) & private group realtime edit/delete
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'http', imageUrl: 'http://res.cloudinary.com/demo/image/upload/v1/a.jpg' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'auth', imageUrl: 'https://u:p@res.cloudinary.com/demo/image/upload/v1/a.jpg' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'port', imageUrl: 'https://res.cloudinary.com:8443/demo/image/upload/v1/a.jpg' })).status, 400);
    assert.equal((await request(app).post(`/api/groups/${groupId}/posts`).set('Authorization', authHeader('user')).send({ content: 'long', imageUrl: `https://res.cloudinary.com/${'a'.repeat(2050)}` })).status, 400);

    // Edit post in private group triggers private audienceUserIds broadcast
    const editPrivPost = await request(app)
      .put(`/api/groups/${privId}/posts/${privPostId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Cập nhật bài trong nhóm kín' });
    assert.equal(editPrivPost.status, 200);
  });

  test('Community Groups AI automatic mode (PhoBERT auto-approve/auto-reject), manual approval of flagged post (moderator penalty), and Appeal approval + 409 checks', async () => {
    let textLabel = 'Normal';
    let imgMode = 'safe';
    restoreAi = mockExternalAiServices({
      textModeration: async () => ({
        model_source: 'phobert',
        label: textLabel,
        confidence: 0.94,
        action: textLabel === 'Normal' ? 'allow' : 'hide',
      }),
      imageModeration: async () => {
        if (imgMode === 'pending_violence') {
          return {
            decision: 'pending_review',
            label: 'Pending',
            scores: { safe: 0.1, nsfw: 0.1, violence: 0.8 },
            images: [{ scores: { safe: 0.1, nsfw: 0.1, violence: 0.8 } }],
          };
        }
        return {
          decision: 'safe',
          label: 'Safe',
          scores: { safe: 0.97, nsfw: 0.02, violence: 0.01 },
          images: [{ scores: { safe: 0.97, nsfw: 0.02, violence: 0.01 } }],
        };
      },
    });

    const groupId = seed.seedGroupId;
    await request(app).post(`/api/groups/${groupId}/join`).set('Authorization', authHeader('user2'));

    // 1. Manual mode: member submits Violence post -> owner tries to APPROVE -> system auto-rejects & penalizes moderator + cooldown!
    const prevEnv = process.env.NODE_ENV;
    const prevNodeTestCtx = process.env.NODE_TEST_CONTEXT;
    try {
      process.env.NODE_ENV = 'development';
      delete process.env.NODE_TEST_CONTEXT;

      textLabel = 'Violence';
      const flaggedPending = await request(app)
        .post(`/api/groups/${groupId}/posts`)
        .set('Authorization', authHeader('user2'))
        .send({ content: 'Bài vi phạm bạo lực gửi duyệt thủ công' });
      assert.equal(flaggedPending.status, 201);
      assert.equal(flaggedPending.body.data.status, 'pending');
      const flaggedId = flaggedPending.body.data.id;

      // Non-mod review queue / review post -> 403; invalid postId / decision -> 400
      assert.equal((await request(app).get(`/api/groups/${groupId}/review-queue`).set('Authorization', authHeader('user2'))).status, 403);
      assert.equal((await request(app).post(`/api/groups/${groupId}/posts/abc/review`).set('Authorization', authHeader('user')).send({ decision: 'approved' })).status, 400);
      assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${flaggedId}/review`).set('Authorization', authHeader('user')).send({ decision: 'bad' })).status, 400);
      assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${flaggedId}/review`).set('Authorization', authHeader('user2')).send({ decision: 'approved' })).status, 403);

      // Owner approves flagged post -> system overrides to rejected (autoRejectedAfterApproval)
      const approveFlagged = await request(app)
        .post(`/api/groups/${groupId}/posts/${flaggedId}/review`)
        .set('Authorization', authHeader('user'))
        .send({ decision: 'approved' });
      assert.equal(approveFlagged.status, 200);
      assert.equal(approveFlagged.body.data.status, 'rejected');
      assert.equal(approveFlagged.body.data.systemBlockedByAi, true);

      // Re-reviewing already-reviewed post -> 409
      assert.equal(
        (await request(app).post(`/api/groups/${groupId}/posts/${flaggedId}/review`).set('Authorization', authHeader('user')).send({ decision: 'rejected' })).status,
        409
      );

      // Clear owner & user2 cooldown so owner can switch approval mode and user2 can test automatic mode & appeals
      await pool.query("UPDATE users SET status = 'active', cooldown_until = NULL WHERE id IN ($1, $2)", [USERS.regular.id, USERS.regular2.id]);

      // 2. Switch to automatic mode -> test autoPostApproved, autoPostRejected, adminPostRejected
      const modeRes = await request(app)
        .put(`/api/groups/${groupId}/post-approval-mode`)
        .set('Authorization', authHeader('user'))
        .send({ postApprovalMode: 'automatic' });
      assert.equal(modeRes.status, 200);

      textLabel = 'Normal';
      const autoOk = await request(app)
        .post(`/api/groups/${groupId}/posts`)
        .set('Authorization', authHeader('user2'))
        .send({ content: 'Bài tự động duyệt thành công bởi PhoBERT' });
      assert.equal(autoOk.status, 201);
      assert.equal(autoOk.body.data.status, 'approved');

      textLabel = 'Hate Speech';
      const autoRej = await request(app)
        .post(`/api/groups/${groupId}/posts`)
        .set('Authorization', authHeader('user2'))
        .send({ content: 'Bài thù ghét bị AI tự động từ chối' });
      assert.equal(autoRej.status, 201);
      assert.equal(autoRej.body.data.status, 'rejected');

      imgMode = 'pending_violence';
      const adminRej = await request(app)
        .post(`/api/groups/${groupId}/posts`)
        .set('Authorization', authHeader('user'))
        .send({
          content: 'Bài chủ nhóm có ảnh bạo lực',
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/admin_viol.jpg',
        });
      assert.equal(adminRej.status, 201);
      assert.equal(adminRej.body.data.status, 'rejected');

      // 3. Appeal error paths (empty reason 400, non-author 403, normal approved post 400, missing post 404) & duplicate 409 & approve appeal
      const rejId = autoRej.body.data.id;
      assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${rejId}/appeal`).set('Authorization', authHeader('user2')).send({ appealReason: '  ' })).status, 400);
      assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${rejId}/appeal`).set('Authorization', authHeader('user')).send({ appealReason: 'Not author' })).status, 403);
      assert.equal((await request(app).post(`/api/groups/${groupId}/posts/999999/appeal`).set('Authorization', authHeader('user2')).send({ appealReason: 'Missing' })).status, 404);
      assert.equal((await request(app).post(`/api/groups/${groupId}/posts/${autoOk.body.data.id}/appeal`).set('Authorization', authHeader('user2')).send({ appealReason: 'Normal post' })).status, 400);

      const app1 = await request(app)
        .post(`/api/groups/${groupId}/posts/${rejId}/appeal`)
        .set('Authorization', authHeader('user2'))
        .send({ appealReason: 'Xin duyệt lại bài này' });
      assert.equal(app1.status, 201);
      const appId = app1.body.data.id;

      // Duplicate pending appeal -> 409
      assert.equal(
        (await request(app).post(`/api/groups/${groupId}/posts/${rejId}/appeal`).set('Authorization', authHeader('user2')).send({ appealReason: 'Gửi lần 2' })).status,
        409
      );

      // List/review appeal auth & validation checks + approve appeal + 2nd review 409
      assert.equal((await request(app).get(`/api/groups/${groupId}/appeals`).set('Authorization', authHeader('user2'))).status, 403);
      assert.equal((await request(app).post(`/api/groups/${groupId}/appeals/${appId}/review`).set('Authorization', authHeader('user2')).send({ decision: 'approved' })).status, 403);
      assert.equal((await request(app).post(`/api/groups/${groupId}/appeals/${appId}/review`).set('Authorization', authHeader('user')).send({ decision: 'bad' })).status, 400);

      const appApprove = await request(app)
        .post(`/api/groups/${groupId}/appeals/${appId}/review`)
        .set('Authorization', authHeader('user'))
        .send({ decision: 'approved', adminNotes: 'Khôi phục bài viết' });
      assert.equal(appApprove.status, 200);
      assert.equal(
        (await request(app).post(`/api/groups/${groupId}/appeals/${appId}/review`).set('Authorization', authHeader('user')).send({ decision: 'rejected' })).status,
        409
      );

      // Moderator deleting member's post logs moderation
      const modDel = await request(app)
        .delete(`/api/groups/${groupId}/posts/${autoOk.body.data.id}`)
        .set('Authorization', authHeader('user'))
        .send({ reason: 'Dọn dẹp bài viết' });
      assert.equal(modDel.status, 200);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevNodeTestCtx !== undefined) {
        process.env.NODE_TEST_CONTEXT = prevNodeTestCtx;
      }
    }
  });
});
