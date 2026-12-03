import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp } from './helpers/createTestApp.js';

describe('Post Create/Edit Trust Penalty End-to-End PostgreSQL Integration', () => {
  const app = createTestApp();
  let seed;

  beforeEach(async () => {
    seed = await resetDb();
  });

  test('POST /api/posts: applies trust penalty in PostgreSQL when publishing a toxic post with forcePost', async () => {
    const res = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Đồ chó ngu ngốc', forcePost: true });

    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.ok(res.body.data.id);

    const dbUser = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.ok(Number(dbUser.rows[0].trust_score) < 100);

    const logs = await pool.query('SELECT change_amount, action_type FROM user_trust_logs WHERE user_id = $1', [USERS.regular.id]);
    assert.ok(logs.rowCount >= 1);
    assert.ok(logs.rows[0].change_amount < 0);
  });

  test('POST /api/posts: blocks violent post (403), deducts -35 trust score, and puts user on cooldown in PostgreSQL', async () => {
    const res = await request(app)
      .post('/api/posts')
      .set('Authorization', authHeader('user'))
      .send({ content: 'Tao sẽ giết mày và đánh đập mày', forcePost: true });

    assert.equal(res.status, 403);
    assert.match(res.body.message, /bạo lực/i);

    const dbUser = await pool.query('SELECT trust_score, status FROM users WHERE id = $1', [USERS.regular.id]);
    assert.equal(Number(dbUser.rows[0].trust_score), 65);
    assert.equal(dbUser.rows[0].status, 'cooldown');
  });

  test('PUT /api/posts/:postId: applies trust penalty in PostgreSQL when editing to a violating post with forcePost', async () => {
    const res = await request(app)
      .put(`/api/posts/${seed.seedPostId}`)
      .set('Authorization', authHeader('user'))
      .send({ content: 'Đồ chó khốn nạn', forcePost: true });

    assert.equal(res.status, 200, JSON.stringify(res.body));

    const dbPost = await pool.query('SELECT content, ai_label FROM posts WHERE id = $1', [seed.seedPostId]);
    assert.equal(dbPost.rows[0].content, 'Đồ chó khốn nạn');

    const dbUser = await pool.query('SELECT trust_score FROM users WHERE id = $1', [USERS.regular.id]);
    assert.ok(Number(dbUser.rows[0].trust_score) < 100);
  });
});
