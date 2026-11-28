import test from 'node:test';
import assert from 'node:assert/strict';
import pool from '../src/config/db.js';
import { createPostRepository } from '../src/repositories/postRepository.js';
import { createPostService } from '../src/services/postService.js';
import { createHashtagRepository } from '../../services/post-service/src/repositories/hashtagRepository.js';

test('Integration Test: Home Posts, Hashtag Trending, Save Toggle & Pin Limit 3 on PostgreSQL', async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip('Bỏ qua: Chưa cấu hình DATABASE_URL');
    return;
  }

  let userRow;
  try {
    await pool.query('SELECT NOW()');
    const res = await pool.query('SELECT id, full_name, username, role, status FROM users ORDER BY created_at ASC LIMIT 1');
    userRow = res.rows[0];
  } catch (err) {
    t.skip(`Bỏ qua: Không thể kết nối CSDL (${err.message})`);
    return;
  }

  if (!userRow) {
    t.skip('Bỏ qua: Không tìm thấy người dùng mẫu trong bảng users');
    return;
  }

  const user = { id: userRow.id, full_name: userRow.full_name, username: userRow.username, role: userRow.role, status: 'active' };
  const postRepository = createPostRepository({ pool });
  const hashtagRepository = createHashtagRepository({ pool, postRepository });
  const postService = createPostService({
    postRepository,
    moderationHook: {
      afterPostCreated: async () => ({}),
      afterPostEdited: async () => ({}),
    },
    imageModerationClient: async () => ({ decision: 'safe', scores: { safe: 0.99, nsfw: 0.01, violence: 0.01 } }),
  });

  const createdPostIds = [];
  const uniqueTag = `wingsint${Date.now()}`;
  let existingPinnedPosts = [];

  try {
    // Lưu lại các bài ghim hiện có của user để khôi phục nguyên trạng trong finally
    const prevPinnedRes = await pool.query(
      'SELECT id, pinned_at FROM posts WHERE author_id = $1 AND is_pinned = TRUE',
      [user.id]
    );
    existingPinnedPosts = prevPinnedRes.rows || [];

    // 1. Tạo 4 bài viết công khai kèm hashtag
    for (let i = 1; i <= 4; i++) {
      const created = await postService.createPost({
        user,
        content: `Bài kiểm thử tích hợp #${i} #${uniqueTag}`,
        privacy: 'public',
      });
      assert.ok(created?.id);
      createdPostIds.push(created.id);
    }

    // 2. Kiểm tra Hashtag Trending nhận diện được hashtag mới
    const trending = await hashtagRepository.findTrending({ limit: 50, days: 7 });
    assert.equal(trending.some((item) => item.tag === uniqueTag), true, 'Hashtag mới đăng phải xuất hiện trong danh sách trending');

    // 3. Ghim cả 4 bài viết -> DB phải tự giữ tối đa 3 bài mới nhất
    for (const id of createdPostIds) {
      await postService.togglePinPost({ user, postId: id, isPinned: true });
      await new Promise((r) => setTimeout(r, 15));
    }

    const pinnedRes = await pool.query(
      'SELECT id FROM posts WHERE author_id = $1 AND is_pinned = TRUE AND id = ANY($2::int[])',
      [user.id, createdPostIds]
    );
    assert.equal(pinnedRes.rows.length, 3, 'Trang cá nhân chỉ giữ tối đa 3 bài viết ghim');
    assert.equal(
      pinnedRes.rows.some((r) => Number(r.id) === Number(createdPostIds[0])),
      false,
      'Bài ghim cũ nhất phải tự động bỏ ghim'
    );

    // 4. Lưu & bỏ lưu bài viết
    const targetId = createdPostIds[0];
    const savedState = await postRepository.toggleSavePost({ postId: targetId, userId: user.id });
    assert.equal(savedState.isSaved, true);
    const unsavedState = await postRepository.toggleSavePost({ postId: targetId, userId: user.id });
    assert.equal(unsavedState.isSaved, false);

    // 5. Cập nhật nội dung bài viết
    const updated = await postService.editPost({
      user,
      postId: targetId,
      content: `Nội dung đã cập nhật #${uniqueTag}`,
      privacy: 'public',
    });
    assert.ok(updated.content.includes('Nội dung đã cập nhật'));
  } finally {
    if (createdPostIds.length > 0) {
      await pool.query('DELETE FROM posts WHERE id = ANY($1::int[])', [createdPostIds]).catch(() => {});
    }
    for (const pinned of existingPinnedPosts) {
      await pool
        .query('UPDATE posts SET is_pinned = TRUE, pinned_at = $1 WHERE id = $2', [pinned.pinned_at, pinned.id])
        .catch(() => {});
    }
  }
});
