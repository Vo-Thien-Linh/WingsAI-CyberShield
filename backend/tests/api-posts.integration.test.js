import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { canViewerSeePost } from '../src/repositories/postVisibility.js';
import { splitHashtagText } from '../src/utils/hashtag.js';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp, mockExternalAiServices } from './helpers/createTestApp.js';

describe('Posts, Reactions, Hashtags & ImagePreview Routers Real HTTP + PostgreSQL Integration', () => {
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

  test('Home Posts CRUD, Privacy visibility, Save Toggle, Share & Pin Limit 3 on PostgreSQL', async () => {
    // 401 unauth create, 400 empty content
    assert.equal((await request(app).post('/api/posts').send({ content: 'No auth' })).status, 401);
    assert.equal(
      (await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: '   ' })).status,
      400
    );

    // Create 4 public posts with a unique hashtag
    const createdIds = [];
    for (let i = 1; i <= 4; i++) {
      const res = await request(app)
        .post('/api/posts')
        .set('Authorization', authHeader('user'))
        .send({ content: `Bài kiểm thử tích hợp #${i} #wingsinttag`, privacy: 'public' });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.ok(res.body.data.id);
      createdIds.push(Number(res.body.data.id));
    }

    // Create an only_me private post -> visible to author (200), hidden from other user (404)
    const privateRes = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Nhật ký riêng tư chỉ mình tôi', privacy: 'only_me' });
    assert.equal(privateRes.status, 201);
    const privatePostId = privateRes.body.data.id;

    assert.equal(
      (await request(app).get(`/api/posts/${privatePostId}`).set('Authorization', authHeader('user'))).status,
      200
    );
    assert.equal(
      (await request(app).get(`/api/posts/${privatePostId}`).set('Authorization', authHeader('user2'))).status,
      404
    );

    // Hashtag trending & posts by tag
    assert.equal((await request(app).get('/api/hashtags/trending')).status, 401);
    const trending = await request(app)
      .get('/api/hashtags/trending?limit=10')
      .set('Authorization', authHeader('user'));
    assert.equal(trending.status, 200);
    assert.equal(trending.body.data.some((item) => item.tag === 'wingsinttag'), true);

    const byTag = await request(app)
      .get('/api/hashtags/wingsinttag/posts?page=1&limit=10')
      .set('Authorization', authHeader('user'));
    assert.equal(byTag.status, 200);
    assert.equal(byTag.body.total, 4);

    const badTag = await request(app)
      .get('/api/hashtags/!!!/posts')
      .set('Authorization', authHeader('user'));
    assert.equal(badTag.status, 400);

    // Pin all 4 posts -> DB keeps max 3 newest and unpins oldest
    for (const id of createdIds) {
      const pinRes = await request(app)
        .put(`/api/posts/${id}/pin`)
        .set('Authorization', authHeader('user'))
        .send({ isPinned: true });
      assert.equal(pinRes.status, 200);
      await new Promise((r) => setTimeout(r, 15));
    }

    // Non-owner cannot pin another user's post (403)
    const pinForbidden = await request(app)
      .put(`/api/posts/${createdIds[0]}/pin`)
      .set('Authorization', authHeader('user2'))
      .send({ isPinned: true });
    assert.equal(pinForbidden.status, 403);

    const pinnedDb = await pool.query(
      'SELECT id FROM posts WHERE author_id = $1 AND is_pinned = TRUE AND id = ANY($2::int[])',
      [USERS.regular.id, createdIds]
    );
    assert.equal(pinnedDb.rows.length, 3, 'Trang cá nhân chỉ giữ tối đa 3 bài ghim');
    assert.equal(pinnedDb.rows.some((r) => Number(r.id) === createdIds[0]), false);

    // Save & Unsave toggle + GET /api/posts/saved
    const targetId = createdIds[0];
    const save1 = await request(app)
      .post(`/api/posts/${targetId}/save`)
      .set('Authorization', authHeader('user2'));
    assert.equal(save1.status, 200);
    assert.equal(save1.body.isSaved, true);

    const savedList = await request(app)
      .get('/api/posts/saved')
      .set('Authorization', authHeader('user2'));
    assert.equal(savedList.status, 200);
    assert.ok(savedList.body.data.some((p) => Number(p.id) === targetId));

    const save2 = await request(app)
      .post(`/api/posts/${targetId}/save`)
      .set('Authorization', authHeader('user2'));
    assert.equal(save2.status, 200);
    assert.equal(save2.body.isSaved, false);

    // Share post -> increments shares_count in DB
    const shareRes = await request(app)
      .post(`/api/posts/${targetId}/share`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Chia sẻ bài viết hay!' });
    assert.equal(shareRes.status, 201);
    const shareCountDb = await pool.query('SELECT shares_count FROM posts WHERE id = $1', [targetId]);
    assert.equal(Number(shareCountDb.rows[0].shares_count), 1);

    // Edit post: 403 other user, 404 missing, 200 owner
    assert.equal(
      (await request(app).put(`/api/posts/${targetId}`).set('Authorization', authHeader('user2')).send({ content: 'Hack' })).status,
      403
    );
    assert.equal(
      (await request(app).put('/api/posts/999999').set('Authorization', authHeader('user')).send({ content: 'Missing' })).status,
      404
    );

    const editOk = await request(app)
      .put(`/api/posts/${targetId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Nội dung đã cập nhật #wingsinttag', privacy: 'public' });
    assert.equal(editOk.status, 200);
    assert.ok(editOk.body.data.content.includes('Nội dung đã cập nhật'));

    // Delete post: 403 other user, 404 missing, 200 owner + verify DB deletion
    assert.equal(
      (await request(app).delete(`/api/posts/${targetId}`).set('Authorization', authHeader('user2'))).status,
      403
    );
    assert.equal(
      (await request(app).delete('/api/posts/999999').set('Authorization', authHeader('user'))).status,
      404
    );
    const delOk = await request(app)
      .delete(`/api/posts/${targetId}`)
      .set('Authorization', authHeader('user'));
    assert.equal(delOk.status, 200);
    const deletedRow = await pool.query('SELECT id FROM posts WHERE id = $1', [targetId]);
    assert.equal(deletedRow.rowCount, 0);
  });

  test('Post & Comment Reactions, Threaded Comments, Edit Comment, and Image Preview endpoint', async () => {
    restoreAi = mockExternalAiServices({
      imagePreview: {
        category: 'SAFE',
        decision: 'safe',
        confidence: 0.99,
        confidenceLabel: 'An toàn',
        source: 'efficientnet-b1',
      },
    });

    const postId = seed.seedPostId;

    // Reactions: 400 invalid type, 404 missing post, 200 create/change/remove
    const badReact = await request(app)
      .put(`/api/posts/${postId}/reaction`)
      .set('Authorization', authHeader('user2'))
      .send({ type: 'invalid_emoji' });
    assert.equal(badReact.status, 400);

    const missingReact = await request(app)
      .put('/api/posts/999999/reaction')
      .set('Authorization', authHeader('user2'))
      .send({ type: 'like' });
    assert.equal(missingReact.status, 404);

    const react1 = await request(app)
      .put(`/api/posts/${postId}/reaction`)
      .set('Authorization', authHeader('user2'))
      .send({ type: 'love' });
    assert.equal(react1.status, 200);
    assert.equal(react1.body.data.myReaction, 'love');

    const reactList = await request(app)
      .get(`/api/posts/${postId}/reactions`)
      .set('Authorization', authHeader('user'));
    assert.equal(reactList.status, 200);
    assert.equal(reactList.body.data.length, 1);

    // Toggle same reaction removes it
    const reactToggleOff = await request(app)
      .put(`/api/posts/${postId}/reaction`)
      .set('Authorization', authHeader('user2'))
      .send({ type: 'love', action: 'remove' });
    assert.equal(reactToggleOff.status, 200);
    assert.equal(reactToggleOff.body.data.myReaction, null);

    // Threaded comments + edit comment + comment reaction
    const rootCmt = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận gốc' });
    assert.equal(rootCmt.status, 201);
    const rootId = rootCmt.body.data.id;

    const replyCmt = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Trả lời bình luận gốc', parentId: rootId });
    assert.equal(replyCmt.status, 201);
    assert.equal(String(replyCmt.body.data.parentId), String(rootId));

    const editCmt = await request(app)
      .put(`/api/posts/${postId}/comments/${rootId}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận gốc đã sửa' });
    assert.equal(editCmt.status, 200);

    const cmtReact = await request(app)
      .put(`/api/posts/${postId}/comments/${rootId}/reaction`)
      .set('Authorization', authHeader('user'))
      .send({ type: 'wow' });
    assert.equal(cmtReact.status, 200);

    // Image Preview endpoint: 401 unauth, 400 missing file, 200 with uploaded image buffer
    assert.equal((await request(app).post('/api/posts/preview-image')).status, 401);
    assert.equal(
      (await request(app).post('/api/posts/preview-image').set('Authorization', authHeader('user'))).status,
      400
    );

    const previewOk = await request(app)
      .post('/api/posts/preview-image')
      .set('Authorization', authHeader('user'))
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), {
        filename: 'sample.png',
        contentType: 'image/png',
      });
    assert.equal(previewOk.status, 200);
    assert.equal(previewOk.body.data.category, 'SAFE');
  });

  test('Post moderation, default privacy, edit privacy/image/violence, share/pin/delete restrictions, friendship status & PhoBERT HTTP bridge', async () => {
    let imgDecision = 'safe';
    let textMode = 'phobert';
    restoreAi = mockExternalAiServices({
      imageModeration: async () => {
        if (imgDecision === 'sensitive') {
          return {
            decision: 'sensitive',
            label: 'NSFW',
            scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 },
            images: [{ scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 } }],
          };
        }
        if (imgDecision === 'rejected') {
          return {
            decision: 'rejected',
            label: 'Violence',
            scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 },
            images: [{ scores: { safe: 0.02, nsfw: 0.03, violence: 0.95 } }],
          };
        }
        if (imgDecision === 'pending') {
          return {
            decision: 'pending_review',
            label: 'Pending',
            scores: { safe: 0.45, nsfw: 0.25, violence: 0.3 },
            images: [{ scores: { safe: 0.45, nsfw: 0.25, violence: 0.3 } }],
          };
        }
        return {
          decision: 'safe',
          label: 'Safe',
          scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 },
          images: [{ scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 } }],
        };
      },
      textModeration: async () => {
        if (textMode === 'fallback') {
          return { model_source: 'fallback', label: 'Normal', confidence: 0.7, action: 'allow' };
        }
        if (textMode === 'error') {
          return new Response('AI error', { status: 500 });
        }
        return { model_source: 'phobert', label: 'Normal', confidence: 0.96, action: 'allow' };
      },
    });

    // Cooldown user cannot create or share posts (403)
    assert.equal(
      (await request(app).post('/api/posts').set('Authorization', authHeader('cooldown')).send({ content: 'Hi' })).status,
      403
    );
    assert.equal(
      (await request(app).post(`/api/posts/${seed.seedPostId}/share`).set('Authorization', authHeader('cooldown')).send({ content: 'Share' })).status,
      403
    );

    // Invalid privacy -> 400
    assert.equal(
      (await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: 'Test', privacy: 'aliens_only' })).status,
      400
    );

    // User default privacy from user_settings
    await pool.query(
      `INSERT INTO user_settings (user_id, post_default_privacy) VALUES ($1, 'friends')
       ON CONFLICT (user_id) DO UPDATE SET post_default_privacy = 'friends'`,
      [USERS.regular.id]
    );
    const defaultPrivPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài dùng quyền riêng tư mặc định', imageUrl: 'https://cdn.wings.test/p/safe1.jpg' });
    assert.equal(defaultPrivPost.status, 201);
    const imgPostId = defaultPrivPost.body.data.id;
    assert.equal(defaultPrivPost.body.data.privacy, 'friends');

    // Privacy-only edit (same content + same image -> updatePostPrivacy fast-path)
    const privOnlyEdit = await request(app)
      .put(`/api/posts/${imgPostId}`)
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Bài dùng quyền riêng tư mặc định',
        imageUrl: 'https://cdn.wings.test/p/safe1.jpg',
        privacy: 'public',
      });
    assert.equal(privOnlyEdit.status, 200);
    assert.equal(privOnlyEdit.body.data.privacy, 'public');

    // Edit content keeping image unchanged (reuses stored image moderation scores)
    const sameImgEdit = await request(app)
      .put(`/api/posts/${imgPostId}`)
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Đã sửa chữ nhưng giữ nguyên ảnh',
        imageUrl: 'https://cdn.wings.test/p/safe1.jpg',
        privacy: 'friends',
      });
    assert.equal(sameImgEdit.status, 200);

    // Edit validation errors: invalid privacy (400) and empty content (400)
    assert.equal(
      (await request(app).put(`/api/posts/${imgPostId}`).set('Authorization', authHeader('user')).send({ content: 'ok', privacy: 'bad' })).status,
      400
    );
    assert.equal(
      (await request(app).put(`/api/posts/${imgPostId}`).set('Authorization', authHeader('user')).send({ content: '   ' })).status,
      400
    );

    // Edit into Toxic / Hate Speech / Violence nudge, then forcePost Toxic (differential trust deduction), then remove image
    const editToxicNudge = await request(app)
      .put(`/api/posts/${imgPostId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Đồ ngu ngốc quá đi', imageUrl: null, forcePost: false });
    assert.equal(editToxicNudge.status, 200);
    assert.equal(editToxicNudge.body.nudge, true);

    const editHateNudge = await request(app)
      .put(`/api/posts/${imgPostId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Đồ súc vật phản động', imageUrl: null, forcePost: false });
    assert.equal(editHateNudge.status, 200);
    assert.equal(editHateNudge.body.warningType, 'hate_speech');

    const editViolNudge = await request(app)
      .put(`/api/posts/${imgPostId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Tao sẽ giết chết mày', imageUrl: null, forcePost: false });
    assert.equal(editViolNudge.status, 200);
    assert.equal(editViolNudge.body.warningType, 'violence');

    const editToxicForce = await request(app)
      .put(`/api/posts/${imgPostId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Đồ ngu ngốc quá đi', imageUrl: null, forcePost: true });
    assert.equal(editToxicForce.status, 200);

    // Create NSFW sensitive post -> 201 + trust deduction
    imgDecision = 'sensitive';
    const nsfwPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài viết có ảnh nhạy cảm', imageUrl: 'https://cdn.wings.test/p/nsfw.jpg', privacy: 'public' });
    assert.equal(nsfwPost.status, 201);

    // Create Hate Speech nudge -> then forcePost -> hidden post
    imgDecision = 'safe';
    const hateNudge = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Đồ phản động súc vật kỳ thị', privacy: 'public', forcePost: false });
    assert.equal(hateNudge.status, 200);
    assert.equal(hateNudge.body.warningType, 'hate_speech');

    const hatePost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Đồ phản động súc vật kỳ thị', privacy: 'public', forcePost: true });
    assert.equal(hatePost.status, 201);
    const hiddenPostId = hatePost.body.data.id;

    // Non-author viewing hidden post gets 404 (filtered by visibility predicate), author gets 200; cannot edit (403), pin (409), or share (403)
    const hiddenByOther = await request(app)
      .get(`/api/posts/${hiddenPostId}`)
      .set('Authorization', authHeader('user2'));
    assert.equal(hiddenByOther.status, 404);

    const hiddenByAuthor = await request(app)
      .get(`/api/posts/${hiddenPostId}`)
      .set('Authorization', authHeader('user'));
    assert.equal(hiddenByAuthor.status, 200);
    const dbHidden = await pool.query('SELECT ai_status FROM posts WHERE id = $1', [hiddenPostId]);
    assert.equal(dbHidden.rows[0].ai_status, 'hidden');

    assert.equal(
      (await request(app).put(`/api/posts/${hiddenPostId}`).set('Authorization', authHeader('user')).send({ content: 'Sửa bài ẩn' })).status,
      403
    );
    assert.equal(
      (await request(app).put(`/api/posts/${hiddenPostId}/pin`).set('Authorization', authHeader('user')).send({ isPinned: true })).status,
      409
    );
    assert.equal(
      (await request(app).post(`/api/posts/${hiddenPostId}/share`).set('Authorization', authHeader('user')).send({ content: 'Share hidden' })).status,
      403
    );

    // Share non-public (only_me) post -> 403; share missing post -> 404; pin missing post -> 404
    const onlyMePost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Chỉ mình tôi', privacy: 'only_me' });
    assert.equal(
      (await request(app).post(`/api/posts/${onlyMePost.body.data.id}/share`).set('Authorization', authHeader('user')).send({ content: 'Share private' })).status,
      403
    );
    assert.equal(
      (await request(app).post('/api/posts/999999/share').set('Authorization', authHeader('user')).send({ content: 'Missing' })).status,
      404
    );
    assert.equal(
      (await request(app).put('/api/posts/999999/pin').set('Authorization', authHeader('user')).send({ isPinned: true })).status,
      404
    );

    // Pending review post cannot be edited (409); rejected_final post cannot be deleted (404)
    imgDecision = 'pending';
    const pendPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Ảnh chờ duyệt', imageUrl: 'https://cdn.wings.test/p/pend.jpg', privacy: 'public' });
    assert.equal(pendPost.status, 201);
    const pendId = pendPost.body.data.id;
    assert.equal(
      (await request(app).put(`/api/posts/${pendId}`).set('Authorization', authHeader('user')).send({ content: 'Sửa ảnh chờ duyệt' })).status,
      409
    );
    await pool.query("UPDATE posts SET image_moderation_status = 'rejected_final' WHERE id = $1", [pendId]);
    assert.equal(
      (await request(app).delete(`/api/posts/${pendId}`).set('Authorization', authHeader('user'))).status,
      404
    );

    // Edit post into Violence with forcePost -> 403 cooldown on regular2
    imgDecision = 'safe';
    const user2Post = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bài bình thường của user2', privacy: 'public' });
    assert.equal(user2Post.status, 201);
    const editViolForce = await request(app)
      .put(`/api/posts/${user2Post.body.data.id}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Tao sẽ giết chết mày ngay bây giờ', forcePost: true });
    assert.equal(editViolForce.status, 403);

    // Violence image-only createPost -> held as hidden (201), then violent text+image -> nudge (200) & forcePost cooldown (403)
    imgDecision = 'rejected';
    const violImgOnly = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('moderator'))
      .send({ content: 'Ảnh cần kiểm duyệt', imageUrl: 'https://cdn.wings.test/p/viol-only.jpg', privacy: 'public' });
    assert.equal(violImgOnly.status, 201);
    const dbViolImg = await pool.query('SELECT ai_status, image_moderation_status FROM posts WHERE id = $1', [violImgOnly.body.data.id]);
    assert.equal(dbViolImg.rows[0].ai_status, 'hidden');
    assert.equal(dbViolImg.rows[0].image_moderation_status, 'rejected_hold');

    const violImgNudge = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('moderator'))
      .send({ content: 'Tao sẽ giết mày cùng ảnh bạo lực', imageUrl: 'https://cdn.wings.test/p/viol.jpg', privacy: 'public', forcePost: false });
    assert.equal(violImgNudge.status, 200);
    assert.equal(violImgNudge.body.warningType, 'violence');

    const violImgForce = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('moderator'))
      .send({ content: 'Tao sẽ giết mày cùng ảnh bạo lực', imageUrl: 'https://cdn.wings.test/p/viol.jpg', privacy: 'public', forcePost: true });
    assert.equal(violImgForce.status, 403);

    // Friendship statuses in GET /api/posts/:id/reactions (accepted, pending sent, pending received)
    await pool.query(
      `INSERT INTO friendships (requester_id, addressee_id, status) VALUES
       ($1, $2, 'accepted'),
       ($1, $3, 'pending'),
       ($4, $1, 'pending')`,
      [USERS.regular.id, USERS.regular2.id, USERS.moderator.id, USERS.admin.id]
    );
    await request(app).put(`/api/posts/${seed.seedPostId}/reaction`).set('Authorization', authHeader('user2')).send({ type: 'like' });
    await request(app).put(`/api/posts/${seed.seedPostId}/reaction`).set('Authorization', authHeader('admin')).send({ type: 'love' });
    const reactFriends = await request(app)
      .get(`/api/posts/${seed.seedPostId}/reactions`)
      .set('Authorization', authHeader('user'));
    assert.equal(reactFriends.status, 200);
    const byId = new Map(reactFriends.body.data.map((r) => [r.userId || r.user_id || r.id, r]));
    assert.ok(byId.size >= 2);

    // Exercise PhoBERT external HTTP bridge (model_source: phobert, fallback, and HTTP 500 error)
    imgDecision = 'safe';
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'development';
      textMode = 'phobert';
      const phobertPost = await request(app)
        .post('/api/posts')
        .set('Authorization', authHeader('admin'))
        .send({ content: 'Kiểm thử kết nối PhoBERT HTTP thật', privacy: 'public' });
      assert.equal(phobertPost.status, 201);

      textMode = 'fallback';
      const fallbackPost = await request(app)
        .post('/api/posts')
        .set('Authorization', authHeader('admin'))
        .send({ content: 'Kiểm thử kết nối PhoBERT fallback', privacy: 'public' });
      assert.equal(fallbackPost.status, 201);

      textMode = 'error';
      const errPost = await request(app)
        .post('/api/posts')
        .set('Authorization', authHeader('admin'))
        .send({ content: 'Kiểm thử kết nối PhoBERT lỗi 500', privacy: 'public' });
      assert.equal(errPost.status, 201);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }

    // Additional postService edge cases: cooldown editPost 403, replace image on edit, privacy='private' alias, togglePin without explicit body, Toxic+NSFW combo, GET missing post 404
    assert.equal((await request(app).get('/api/posts/999999').set('Authorization', authHeader('user'))).status, 404);

    // Create post for cooldown user by briefly activating then restoring cooldown
    await pool.query("UPDATE users SET status = 'active', cooldown_until = NULL WHERE id = $1", [USERS.cooldown.id]);
    const cdPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('cooldown'))
      .send({ content: 'Bài trước khi cooldown', privacy: 'private' });
    assert.equal(cdPost.status, 201);
    assert.equal(cdPost.body.data.privacy, 'only_me');
    await pool.query(
      "UPDATE users SET status = 'cooldown', cooldown_until = NOW() + INTERVAL '15 minutes' WHERE id = $1",
      [USERS.cooldown.id]
    );
    assert.equal(
      (await request(app).put(`/api/posts/${cdPost.body.data.id}`).set('Authorization', authHeader('cooldown')).send({ content: 'Sửa khi cooldown' })).status,
      403
    );

    // Replace image on edit + togglePin without explicit isPinned + Toxic + NSFW combo
    imgDecision = 'sensitive';
    const comboPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Đồ điên khùng kèm ảnh nhạy cảm',
        imageUrl: 'https://cdn.wings.test/p/combo1.jpg',
        privacy: 'public',
        forcePost: true,
      });
    assert.equal(comboPost.status, 201);

    imgDecision = 'safe';
    const replaceImgEdit = await request(app)
      .put(`/api/posts/${comboPost.body.data.id}`)
      .set('Authorization', authHeader('user'))
      .send({
        content: 'Đã đổi sang nội dung và ảnh an toàn',
        imageUrl: 'https://cdn.wings.test/p/new_safe.jpg',
        privacy: 'private',
      });
    assert.equal(replaceImgEdit.status, 200);

    const togglePinAuto = await request(app)
      .put(`/api/posts/${comboPost.body.data.id}/pin`)
      .set('Authorization', authHeader('user'))
      .send({});
    assert.equal(togglePinAuto.status, 200);

    // Unpin via togglePinAuto again
    const toggleUnpin = await request(app)
      .put(`/api/posts/${comboPost.body.data.id}/pin`)
      .set('Authorization', authHeader('user'))
      .send({});
    assert.equal(toggleUnpin.status, 200);
  });

  test('Image preview outage fallback, full friendshipStatus matrix, reaction edge inputs, cooldown boundary, and JS-vs-SQL postVisibility parity', async () => {
    let previewMode = 'http500';
    restoreAi = mockExternalAiServices({
      imagePreview: async () => {
        if (previewMode === 'http500') return new Response('Down', { status: 500 });
        throw new Error('ECONNREFUSED');
      },
    });

    // Image preview 500 & network error both fail-safe to PENDING_REVIEW
    const prev500 = await request(app)
      .post('/api/posts/preview-image')
      .set('Authorization', authHeader('user'))
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 'a.png', contentType: 'image/png' });
    assert.equal(prev500.status, 200);
    assert.equal(prev500.body.data.category, 'PENDING_REVIEW');

    previewMode = 'throw';
    const prevErr = await request(app)
      .post('/api/posts/preview-image')
      .set('Authorization', authHeader('user'))
      .attach('image', Buffer.from([0x89, 0x50, 0x4e, 0x47]), { filename: 'b.png', contentType: 'image/png' });
    assert.equal(prevErr.status, 200);
    assert.equal(prevErr.body.data.category, 'PENDING_REVIEW');

    // Full friendshipStatus matrix in GET /api/posts/:id/reactions: self, friends, pending_sent, pending_received, blocked, none, anonymous
    const postId = seed.seedPostId;
    await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'like' });
    await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('user2')).send({ type: 'love' });
    await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('moderator')).send({ type: 'haha' });
    await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('admin')).send({ type: 'wow' });
    await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('bannedExpired')).send({ type: 'sad' });

    await pool.query(
      `INSERT INTO friendships (requester_id, addressee_id, status) VALUES
       ($1, $2, 'accepted'),
       ($1, $3, 'pending'),
       ($4, $1, 'pending'),
       ($1, $5, 'blocked')`,
      [USERS.regular.id, USERS.regular2.id, USERS.moderator.id, USERS.admin.id, USERS.bannedExpired.id]
    );

    const reactViewer = await request(app)
      .get(`/api/posts/${postId}/reactions`)
      .set('Authorization', authHeader('user'));
    assert.equal(reactViewer.status, 200);
    const statusByUser = new Map(reactViewer.body.data.map((r) => [r.userId || r.id, r.friendshipStatus]));
    assert.equal(statusByUser.get(USERS.regular.id), 'self');
    assert.equal(statusByUser.get(USERS.regular2.id), 'friends');
    assert.equal(statusByUser.get(USERS.moderator.id), 'pending_sent');
    assert.equal(statusByUser.get(USERS.admin.id), 'pending_received');
    assert.equal(statusByUser.get(USERS.bannedExpired.id), 'blocked');

    // Unauthenticated viewer gets 401; another user with no friendship row to admin gets 'none'
    assert.equal((await request(app).get(`/api/posts/${postId}/reactions`)).status, 401);
    const reactUser2 = await request(app)
      .get(`/api/posts/${postId}/reactions`)
      .set('Authorization', authHeader('user2'));
    assert.equal(reactUser2.status, 200);
    const adminRow = reactUser2.body.data.find((r) => (r.userId || r.id) === USERS.admin.id);
    assert.equal(adminRow.friendshipStatus, 'none');

    // Reaction remove shorthands (type: 'none', '', null) & non-string invalid type (400)
    assert.equal((await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('user2')).send({ type: 'none' })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('moderator')).send({ type: '' })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('admin')).send({ type: null })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${postId}/reaction`).set('Authorization', authHeader('user')).send({ type: 999 })).status, 400);

    // Friends-only post visibility & blocked user parity between real PostgreSQL HTTP response and canViewerSeePost()
    const friendsPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài dành cho bạn bè #ViệtNam #ViệtNam', privacy: 'friends' });
    assert.equal(friendsPost.status, 201);
    const fPostId = friendsPost.body.data.id;

    const visCases = [
      { label: 'author', auth: authHeader('user'), params: { viewerId: USERS.regular.id, authorId: USERS.regular.id, privacy: 'friends' } },
      { label: 'accepted friend', auth: authHeader('user2'), params: { viewerId: USERS.regular2.id, authorId: USERS.regular.id, privacy: 'friends', friendshipStatus: 'accepted' } },
      { label: 'pending non-friend', auth: authHeader('cooldown'), params: { viewerId: USERS.cooldown.id, authorId: USERS.regular.id, privacy: 'friends', friendshipStatus: 'pending' } },
      { label: 'blocked user', auth: authHeader('bannedExpired'), params: { viewerId: USERS.bannedExpired.id, authorId: USERS.regular.id, privacy: 'friends', blocked: true } },
      { label: 'anonymous', auth: null, params: { viewerId: null, authorId: USERS.regular.id, privacy: 'friends' } },
    ];
    for (const vc of visCases) {
      const req = request(app).get(`/api/posts/${fPostId}`);
      if (vc.auth) req.set('Authorization', vc.auth);
      const res = await req;
      const expectedVisible = canViewerSeePost(vc.params);
      assert.equal(res.status === 200, expectedVisible, `Visibility mismatch for ${vc.label}`);
    }
    // Also check canViewerSeePost parity for public, blocked public, hidden, pending_review, rejected_final
    assert.equal(canViewerSeePost({ viewerId: USERS.regular2.id, authorId: USERS.regular.id, privacy: 'public' }), true);
    assert.equal(canViewerSeePost({ viewerId: USERS.bannedExpired.id, authorId: USERS.regular.id, privacy: 'public', blocked: true }), false);
    assert.equal(canViewerSeePost({ viewerId: USERS.regular2.id, authorId: USERS.regular.id, privacy: 'public', aiStatus: 'hidden' }), false);
    assert.equal(canViewerSeePost({ viewerId: USERS.regular.id, authorId: USERS.regular.id, privacy: 'public', imageModerationStatus: 'pending_review' }), true);
    assert.equal(canViewerSeePost({ viewerId: USERS.regular2.id, authorId: USERS.regular.id, privacy: 'public', imageModerationStatus: 'pending_review' }), false);
    assert.equal(canViewerSeePost({ viewerId: USERS.regular.id, authorId: USERS.regular.id, privacy: 'public', imageModerationStatus: 'rejected_final' }), false);

    // Cooldown boundary: active cooldown is blocked (403); expired cooldown_until auto-lifts in userRepository.findById (201)
    assert.equal(
      (await request(app).post('/api/posts').set('Authorization', authHeader('cooldown')).send({ content: 'Active cooldown blocked' })).status,
      403
    );
    await pool.query("UPDATE users SET status = 'cooldown', cooldown_until = NOW() - INTERVAL '1 minute' WHERE id = $1", [USERS.cooldown.id]);
    assert.equal(
      (await request(app).post('/api/posts').set('Authorization', authHeader('cooldown')).send({ content: 'Expired cooldown allowed' })).status,
      201
    );
    const dbLifted = await pool.query('SELECT status FROM users WHERE id = $1', [USERS.cooldown.id]);
    assert.equal(dbLifted.rows[0].status, 'active');

    // Hashtag parser parity: splitHashtagText matches hashtags persisted in PostgreSQL
    const sampleCaption = 'Chào #WINGS_2026 cùng #ViệtNam và #12345!';
    const tagPost = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: sampleCaption, privacy: 'public' });
    assert.equal(tagPost.status, 201);
    const segments = splitHashtagText(sampleCaption);
    const parsedTags = segments.filter((s) => s.type === 'hashtag').map((s) => s.tag);
    assert.deepEqual(parsedTags, ['wings_2026', 'việtnam']);
    assert.deepEqual(splitHashtagText(null), [{ type: 'text', value: '' }]);
    assert.deepEqual(splitHashtagText('Không có tag nào'), [{ type: 'text', value: 'Không có tag nào' }]);
    const byDbTag = await request(app)
      .get('/api/hashtags/wings_2026/posts')
      .set('Authorization', authHeader('user'));
    assert.equal(byDbTag.status, 200);
    assert.equal(byDbTag.body.total, 1);
  });

  test('Comments moderation (author blacklist, hate/violence nudge & cooldown, edit comment rules), shared posts in feed/saved, relative time formats & comment reaction toggle', async () => {
    const postId = seed.seedPostId;

    // 1. Author keyword blacklist intercepts comment: nudge without forceComment, auto-hidden with forceComment
    await pool.query(
      `INSERT INTO user_settings (user_id, filter_keywords) VALUES ($1, 'lừa đảo, spamlink')
       ON CONFLICT (user_id) DO UPDATE SET filter_keywords = 'lừa đảo, spamlink'`,
      [USERS.regular.id]
    );
    const blacklistedNudge = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bấm vào đây để nhận quà lừa đảo nhé', forceComment: false });
    assert.equal(blacklistedNudge.status, 200);
    assert.equal(blacklistedNudge.body.warningType, 'keyword_blacklist');

    const blacklistedCmt = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bấm vào đây để nhận quà lừa đảo nhé', forceComment: true });
    assert.equal(blacklistedCmt.status, 200);
    assert.equal(blacklistedCmt.body.isAuthorBlacklisted, true);

    // 2. Comment Hate Speech & Violence nudges -> Hate Speech forceComment (201 hidden) -> Violence forceComment (403 cooldown)
    const cmtHateNudge = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Đồ súc vật phản động kỳ thị', forceComment: false });
    assert.equal(cmtHateNudge.status, 200);
    assert.equal(cmtHateNudge.body.warningType, 'hate_speech');

    const cmtHateForce = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Đồ súc vật phản động kỳ thị', forceComment: true });
    assert.equal(cmtHateForce.status, 201);
    const hiddenCmtId = cmtHateForce.body.data.id;

    const cmtViolNudge = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('moderator'))
      .send({ content: 'Tao sẽ đánh chết mày', forceComment: false });
    assert.equal(cmtViolNudge.status, 200);
    assert.equal(cmtViolNudge.body.warningType, 'violence');

    const cmtViolForce = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('moderator'))
      .send({ content: 'Tao sẽ đánh chết mày', forceComment: true });
    assert.equal(cmtViolForce.status, 403);

    // Verify comment trust penalty notification was delivered with parent post target_post_id (no FK error)
    const cmtPenaltyNotif = await pool.query(
      `SELECT target_post_id, content FROM notifications
       WHERE recipient_id = $1 AND type = 'ai_moderation' AND content LIKE '%Điểm uy tín của bạn bị trừ%'
       ORDER BY id DESC LIMIT 1`,
      [USERS.moderator.id]
    );
    assert.equal(cmtPenaltyNotif.rowCount, 1);
    assert.equal(Number(cmtPenaltyNotif.rows[0].target_post_id), Number(postId));

    // 3. Edit comment error & moderation flows: 403 cooldown, 404 missing, 403 non-owner, 403 hidden, 400 empty, nudge, force Toxic delta penalty
    const okCmt = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận sạch sẽ ban đầu' });
    assert.equal(okCmt.status, 201);
    const okCmtId = okCmt.body.data.id;

    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${okCmtId}`).set('Authorization', authHeader('cooldown')).send({ content: 'x' })).status, 403);
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/999999`).set('Authorization', authHeader('user2')).send({ content: 'x' })).status, 404);
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${okCmtId}`).set('Authorization', authHeader('user')).send({ content: 'Hack' })).status, 403);
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${hiddenCmtId}`).set('Authorization', authHeader('user2')).send({ content: 'Sửa ẩn' })).status, 403);
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${okCmtId}`).set('Authorization', authHeader('user2')).send({ content: '   ' })).status, 400);

    const editCmtNudge = await request(app)
      .put(`/api/posts/${postId}/comments/${okCmtId}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Đồ điên khùng quá mức', forceComment: false });
    assert.equal(editCmtNudge.status, 200);
    assert.equal(editCmtNudge.body.nudge, true);

    const editCmtForce = await request(app)
      .put(`/api/posts/${postId}/comments/${okCmtId}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Đồ điên khùng quá mức', forceComment: true });
    assert.equal(editCmtForce.status, 200);

    // 4. Comment reaction full toggle lifecycle: set -> switch -> toggle same off -> remove
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${okCmtId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'like' })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${okCmtId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'love' })).status, 200);
    const toggleOffCmt = await request(app).put(`/api/posts/${postId}/comments/${okCmtId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'love' });
    assert.equal(toggleOffCmt.status, 200);
    assert.equal(toggleOffCmt.body.data.myReaction, null);
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${okCmtId}/reaction`).set('Authorization', authHeader('user')).send({ type: 'haha' })).status, 200);
    assert.equal((await request(app).put(`/api/posts/${postId}/comments/${okCmtId}/reaction`).set('Authorization', authHeader('user')).send({ action: 'remove' })).status, 200);

    // 5. Shared post saved & loaded in feed + saved posts + posts of varying ages to cover formatRelativeTime
    const sharedRes = await request(app)
      .post(`/api/posts/${postId}/share`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Chia sẻ để kiểm tra feed & saved' });
    assert.equal(sharedRes.status, 201);
    const sharedId = sharedRes.body.data.id;

    await request(app).post(`/api/posts/${sharedId}/save`).set('Authorization', authHeader('user'));
    const savedWithShare = await request(app).get('/api/posts/saved').set('Authorization', authHeader('user'));
    assert.equal(savedWithShare.status, 200);
    assert.ok(savedWithShare.body.data.some((p) => String(p.id) === String(sharedId) && p.originalPost));

    // Create posts with diverse timestamps to exercise relative time formatting (minutes, hours, days, weeks, months, years)
    const intervals = ['5 minutes', '3 hours', '2 days', '10 days', '60 days', '400 days'];
    for (const iv of intervals) {
      await pool.query(
        `INSERT INTO posts (author_id, content, privacy, ai_status, created_at)
         VALUES ($1, $2, 'public', 'approved', NOW() - $3::interval)`,
        [USERS.regular.id, `Bài cũ ${iv}`, iv]
      );
    }
    const feedRes = await request(app).get('/api/posts').set('Authorization', authHeader('user'));
    assert.equal(feedRes.status, 200);
    assert.ok(feedRes.body.data.length >= 7);

    // Invalid IDs for save (400) & pin (404)
    assert.equal((await request(app).post('/api/posts/abc/save').set('Authorization', authHeader('user'))).status, 400);
    assert.equal((await request(app).put('/api/posts/abc/pin').set('Authorization', authHeader('user')).send({ isPinned: true })).status, 404);

    // Extra comment guards (400 empty, 403 cooldown, 404 missing post) & GET saved when empty (user2 has no saved posts)
    assert.equal((await request(app).post(`/api/posts/${postId}/comments`).set('Authorization', authHeader('user2')).send({ content: '   ' })).status, 400);
    assert.equal((await request(app).post(`/api/posts/${postId}/comments`).set('Authorization', authHeader('cooldown')).send({ content: 'Hi' })).status, 403);
    assert.equal((await request(app).post('/api/posts/999999/comments').set('Authorization', authHeader('user2')).send({ content: 'Hi' })).status, 404);
    const emptySaved = await request(app).get('/api/posts/saved').set('Authorization', authHeader('user2'));
    assert.equal(emptySaved.status, 200);
    assert.deepEqual(emptySaved.body.data, []);

    // GET single shared post detail verifies original_post lookup in postRepository.findById
    const sharedDetail = await request(app).get(`/api/posts/${sharedId}`).set('Authorization', authHeader('user'));
    assert.equal(sharedDetail.status, 200);
    assert.ok(sharedDetail.body.data.originalPost);
  });

  test('postsController extra branches: authorFilterKeywords, invalid parentId, moderation 409, nested reply, image-only edit, deleted original share & held delete', async () => {
    restoreAi = mockExternalAiServices({
      textModeration: (_href, init) => {
        const raw = String(init?.body || '').toLowerCase();
        if (raw.includes('đánh chết')) return { model_source: 'phobert', label: 'Violence', confidence: 0.98 };
        if (raw.includes('đồ xúc phạm')) return { model_source: 'phobert', label: 'Hate Speech', confidence: 0.94 };
        return { model_source: 'phobert', label: 'Normal', confidence: 0.99 };
      },
      imageModeration: { decision: 'safe', label: 'Safe', scores: { safe: 0.97, nsfw: 0.02, violence: 0.01 } },
    });

    // Create a clean post and an old post (~3 weeks ago) to hit diffWeeks > 1
    const created = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bài test phủ nhánh postsController', privacy: 'public' });
    assert.equal(created.status, 201);
    const postId = created.body.data.id;

    await pool.query(
      `INSERT INTO posts (author_id, content, privacy, ai_status, created_at)
       VALUES ($1, 'Bài 3 tuần trước', 'public', 'approved', NOW() - '21 days'::interval)`,
      [USERS.regular.id]
    );

    // 1. authorFilterKeywords as array (non-matching) & as comma-separated string (matching)
    const kwArrayRes = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận hợp lệ không chứa từ cấm', authorFilterKeywords: ['tucam', '   '] });
    assert.equal(kwArrayRes.status, 201);
    const rootCommentId = kwArrayRes.body.data.id;

    const kwStringBlocked = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Bình luận có chứa tucam cần chặn', authorFilterKeywords: 'tucam, spamword' });
    assert.equal(kwStringBlocked.status, 200);
    assert.equal(kwStringBlocked.body.nudge, true);
    assert.equal(kwStringBlocked.body.warningType, 'keyword_blacklist');

    // 2. Reply to missing parentId (404) & valid nested reply (201) + edit nested reply
    const badParent = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Trả lời comment không tồn tại', parentId: 999999 });
    assert.equal(badParent.status, 404);

    const nestedReply = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Trả lời hợp lệ', parentId: rootCommentId });
    assert.equal(nestedReply.status, 201);
    const replyId = nestedReply.body.data.id;

    const editReply = await request(app)
      .put(`/api/posts/${postId}/comments/${replyId}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Trả lời đã chỉnh sửa' });
    assert.equal(editReply.status, 200);
    assert.equal(editReply.body.data.parentId, String(rootCommentId));

    // 3. Image-only comment (no text) & edit with empty text -> falls back to Normal textMod
    const imgComment = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user2'))
      .send({ content: '', imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/clean_cmt.jpg' });
    assert.equal(imgComment.status, 201);
    const imgCommentId = imgComment.body.data.id;

    const editImgOnly = await request(app)
      .put(`/api/posts/${postId}/comments/${imgCommentId}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: '' });
    assert.equal(editImgOnly.status, 200);

    // 4. Edit comment nudges for Violence & Hate Speech warningType branches
    const editViolenceNudge = await request(app)
      .put(`/api/posts/${postId}/comments/${rootCommentId}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Tao sẽ đánh chết mày', forceComment: false });
    assert.equal(editViolenceNudge.status, 200);
    assert.equal(editViolenceNudge.body.warningType, 'violence');

    const editHateNudge = await request(app)
      .put(`/api/posts/${postId}/comments/${rootCommentId}`)
      .set('Authorization', authHeader('user2'))
      .send({ content: 'Đồ súc vật phản động kỳ thị', forceComment: false });
    assert.equal(editHateNudge.status, 200);
    assert.equal(editHateNudge.body.warningType, 'hate_speech');

    // 5. Feed includes nested replies and 3-week-old post
    const feedRes = await request(app).get('/api/posts').set('Authorization', authHeader('user'));
    assert.equal(feedRes.status, 200);

    // 6. Share post with empty body (no content), then delete original post -> shared post renders deleted original
    const shareEmpty = await request(app)
      .post(`/api/posts/${postId}/share`)
      .set('Authorization', authHeader('user2'))
      .send({});
    assert.equal(shareEmpty.status, 201);
    const sharedId = shareEmpty.body.data.id;

    // 7. Comment on post in rejected_admin moderation status -> 409
    await pool.query("UPDATE posts SET image_moderation_status = 'rejected_admin' WHERE id = $1", [postId]);
    const cmtRejectedPost = await request(app)
      .post(`/api/posts/${postId}/comments`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Bình luận bài bị từ chối ảnh' });
    assert.equal(cmtRejectedPost.status, 409);

    // 8. Delete post while image_moderation_status is pending_review (skips public POST_DELETED broadcast)
    await pool.query("UPDATE posts SET image_moderation_status = 'pending_review' WHERE id = $1", [postId]);
    const delHeld = await request(app).delete(`/api/posts/${postId}`).set('Authorization', authHeader('user'));
    assert.equal(delHeld.status, 200);

    // Load shared post after original post deleted -> originalPost is absent/null
    const orphanShared = await request(app).get(`/api/posts/${sharedId}`).set('Authorization', authHeader('user2'));
    assert.equal(orphanShared.status, 200);
    assert.equal(orphanShared.body.data.originalPost ?? null, null);
  });
});
