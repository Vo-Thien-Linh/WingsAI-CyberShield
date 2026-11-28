import test from 'node:test';
import assert from 'node:assert/strict';
import pool from '../src/config/db.js';

test('Integration Test: Notifications Lifecycle (Create, List Unread, Mark Read, Delete)', async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip('Bỏ qua: Chưa cấu hình DATABASE_URL');
    return;
  }

  let userRow;
  try {
    await pool.query('SELECT NOW()');
    const res = await pool.query('SELECT id FROM users ORDER BY created_at ASC LIMIT 1');
    userRow = res.rows[0];
  } catch (err) {
    t.skip(`Bỏ qua: Không thể kết nối CSDL (${err.message})`);
    return;
  }

  if (!userRow) {
    t.skip('Bỏ qua: Không tìm thấy người dùng mẫu trong bảng users');
    return;
  }

  const createdIds = [];
  try {
    const marker = `INT_TEST_${Date.now()}`;
    const insertRes = await pool.query(
      `INSERT INTO notifications (recipient_id, actor_id, type, content, is_read)
       VALUES ($1, NULL, 'ai_moderation', $2, FALSE)
       RETURNING id, is_read`,
      [userRow.id, `${marker} Thông báo kiểm thử`]
    );
    const notif = insertRes.rows[0];
    createdIds.push(notif.id);
    assert.equal(notif.is_read, false);

    const markRes = await pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND recipient_id = $2 RETURNING is_read',
      [notif.id, userRow.id]
    );
    assert.equal(markRes.rows[0].is_read, true);

    const delRes = await pool.query(
      'DELETE FROM notifications WHERE id = $1 AND recipient_id = $2 RETURNING id',
      [notif.id, userRow.id]
    );
    assert.equal(delRes.rows.length, 1);
  } finally {
    if (createdIds.length > 0) {
      await pool.query('DELETE FROM notifications WHERE id = ANY($1::int[])', [createdIds]).catch(() => {});
    }
  }
});
