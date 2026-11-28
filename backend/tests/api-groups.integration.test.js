import test from 'node:test';
import assert from 'node:assert/strict';
import pool from '../src/config/db.js';
import { createCommunityGroupsRepository } from '../src/repositories/communityGroupsRepository.js';
import { createCommunityGroupsService } from '../src/services/communityGroupsService.js';
import { createAppealRepository } from '../../services/moderation-service/src/repositories/appealRepository.js';

test('Integration Test: Community Groups (Create, Join, Auto/Manual Moderation, Pin Limit 3, Hard-Hide & System Appeal)', async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip('Bỏ qua: Chưa cấu hình DATABASE_URL');
    return;
  }

  let usersRes;
  try {
    await pool.query('SELECT NOW()');
    usersRes = await pool.query('SELECT id, full_name, username, role, status, trust_score FROM users ORDER BY created_at ASC LIMIT 2');
  } catch (err) {
    t.skip(`Bỏ qua: Không thể kết nối CSDL (${err.message})`);
    return;
  }

  if (usersRes.rows.length < 2) {
    t.skip('Bỏ qua: Cần ít nhất 2 người dùng trong bảng users');
    return;
  }

  const ownerRow = usersRes.rows[0];
  const memberRow = usersRes.rows[1];
  const owner = { id: ownerRow.id, full_name: ownerRow.full_name, username: ownerRow.username, role: ownerRow.role, status: 'active' };
  const member = { id: memberRow.id, full_name: memberRow.full_name, username: memberRow.username, role: memberRow.role, status: 'active' };

  const repository = createCommunityGroupsRepository({ pool });
  let nextAiLabel = 'Normal';
  const service = createCommunityGroupsService({
    repository,
    moderateTextContent: async () => ({
      label: nextAiLabel,
      confidence: 0.96,
      action: nextAiLabel === 'Normal' ? 'allow' : 'hide',
      source: 'phobert',
    }),
    moderateImageUrl: async () => ({
      decision: 'safe',
      scores: { safe: 0.98, nsfw: 0.01, violence: 0.01 },
      thresholds: {},
      source: 'efficientnet-b1',
    }),
  });
  const appealRepo = createAppealRepository({ pool });

  let createdGroupId = null;
  const memberOriginalTrust = Number(memberRow.trust_score ?? 100);
  const memberOriginalStatus = memberRow.status || 'active';

  try {
    // 1. Tạo nhóm công khai (mặc định duyệt thủ công) & thành viên tham gia
    const group = await service.createGroup({
      user: owner,
      name: `Integration Group ${Date.now()}`,
      description: 'Nhóm kiểm thử tích hợp',
      privacy: 'public',
      postApprovalMode: 'automatic',
    });
    createdGroupId = group.id;
    assert.equal(group.currentRole, 'owner');
    assert.equal(group.postApprovalMode, 'automatic');

    const joinRes = await service.joinGroup({ groupId: createdGroupId, user: member });
    assert.equal(joinRes.status, 'active');

    // 2. Đăng 4 bài bình thường và kiểm tra ghim tối đa 3 bài (bài cũ nhất tự bỏ ghim)
    nextAiLabel = 'Normal';
    const postIds = [];
    for (let i = 1; i <= 4; i++) {
      const p = await service.createPost({ groupId: createdGroupId, user: member, content: `Bài viết nhóm sạch #${i}` });
      assert.equal(p.status, 'approved');
      postIds.push(p.id);
    }

    for (const id of postIds) {
      await service.togglePinPost({ groupId: createdGroupId, postId: id, user: owner, isPinned: true });
      await new Promise((r) => setTimeout(r, 15));
    }

    const postsAfterPin = await service.listPosts({ groupId: createdGroupId, user: owner });
    const pinnedIds = postsAfterPin.filter((p) => p.isPinned).map((p) => p.id);
    assert.equal(pinnedIds.length, 3, 'Nhóm chỉ được phép ghim tối đa 3 bài');
    assert.equal(pinnedIds.includes(postIds[0]), false, 'Bài ghim cũ nhất phải tự bị bỏ ghim');

    // 3. Thành viên đăng bài Violence ở chế độ tự động -> bị AI từ chối & ẩn khỏi người khác + trang chủ
    nextAiLabel = 'Violence';
    const violentPost = await service.createPost({
      groupId: createdGroupId,
      user: member,
      content: 'Nội dung bạo lực kiểm thử tích hợp',
    });
    assert.equal(violentPost.status, 'rejected');

    const homePosts = await service.listHomePosts({ user: owner });
    assert.equal(homePosts.some((p) => String(p.id) === String(violentPost.id)), false, 'Bài ẩn cứng không được xuất hiện trên Trang chủ');

    const ownerViewPosts = await service.listPosts({ groupId: createdGroupId, user: owner });
    assert.equal(ownerViewPosts.some((p) => String(p.id) === String(violentPost.id)), false, 'Người khác không thấy bài ẩn cứng trong nhóm');

    const authorViewPosts = await service.listPosts({ groupId: createdGroupId, user: member });
    assert.equal(authorViewPosts.some((p) => String(p.id) === String(violentPost.id)), true, 'Chính tác giả thấy thẻ ẩn cứng để gửi khiếu nại');

    // 4. Tác giả gửi khiếu nại & Admin tổng chấp thuận khôi phục
    const appeal = await service.createAppeal({
      groupId: createdGroupId,
      postId: violentPost.id,
      user: member,
      appealReason: 'Test minh oan bài viết nhóm',
    });
    assert.equal(appeal.status, 'pending');

    const allAppeals = await appealRepo.findAllAppeals();
    const groupAppeal = allAppeals.find((a) => a.id === `group-appeal-${appeal.id}`);
    assert.ok(groupAppeal, 'Admin tổng phải nhìn thấy đơn khiếu nại bài viết nhóm');

    const resolved = await appealRepo.resolveAppeal({
      id: groupAppeal.id,
      status: 'approved',
      adminNotes: 'Đã kiểm tra hợp lệ',
      newLabel: 'Normal',
      reviewerId: owner.id,
      reviewerName: owner.full_name || 'Admin',
    });
    assert.equal(resolved.appeal.status, 'approved');

    const restoredPosts = await service.listPosts({ groupId: createdGroupId, user: owner });
    const restored = restoredPosts.find((p) => String(p.id) === String(violentPost.id));
    assert.ok(restored, 'Bài viết phải được khôi phục hiển thị sau khi Admin tổng chấp thuận khiếu nại');
    assert.equal(restored.aiLabel, 'Normal');
  } finally {
    if (createdGroupId) {
      await pool.query('DELETE FROM notifications WHERE content LIKE $1', [`%nhóm #${createdGroupId}%`]).catch(() => {});
      await pool.query('DELETE FROM community_groups WHERE id = $1', [createdGroupId]).catch(() => {});
    }
    await pool.query(
      'UPDATE users SET trust_score = $1, status = $2, cooldown_until = NULL, cooldown_reason = NULL WHERE id = $3',
      [memberOriginalTrust, memberOriginalStatus, member.id]
    ).catch(() => {});
  }
});
