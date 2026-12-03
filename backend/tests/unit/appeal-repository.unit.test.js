import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppealRepository } from '../../../services/moderation-service/src/repositories/appealRepository.js';
import { createReportRepository } from '../../../services/moderation-service/src/repositories/reportRepository.js';
import { createAdminRepository } from '../../../services/moderation-service/src/repositories/adminRepository.js';
import { createAdminController } from '../../../services/moderation-service/src/controllers/adminController.js';
import { broadcastPublishedItem, listReviewQueue } from '../../../services/moderation-service/src/routes/imageModerationRouter.js';

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const ADMIN = '33333333-3333-4333-8333-333333333333';

function makeMockPool(queryHandler) {
  const query = async (sql, params = []) => queryHandler(String(sql), params);
  return {
    query,
    connect: async () => ({
      query,
      release: () => {},
    }),
  };
}

function makeRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    status(c) { this.statusCode = c; return this; },
    setHeader(k, v) { this.headers[k] = v; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
  };
  return res;
}

describe('AppealRepository unit tests', () => {
  test('appealRepository covers findAllAppeals, createAppeal, resolveAppeal (core + group-appeal-* + in-memory + errors)', async () => {
    // 1. In-memory fallback when pool is null
    const memRepo = createAppealRepository({ pool: null });
    const createdMem = await memRepo.createAppeal({
      userId: U1,
      contentType: 'post',
      contentId: '10',
      originalText: 'text',
      aiPredictedLabel: 'Toxic',
      appealReason: 'reason',
    });
    assert.equal(createdMem.fromDb, false);
    assert.ok(Array.isArray(await memRepo.findAllAppeals()));

    const resolvedMem = await memRepo.resolveAppeal({
      id: createdMem.data.id,
      status: 'approved',
      newLabel: 'Normal',
      adminNotes: 'ok',
      reviewerId: ADMIN,
    });
    assert.equal(resolvedMem.appeal.status, 'approved');
    await assert.rejects(
      () => memRepo.resolveAppeal({ id: createdMem.data.id, status: 'rejected', reviewerId: ADMIN }),
      { statusCode: 409 }
    );

    // 2. Pool-backed SQL paths (core appeals + group appeals + all decision branches)
    let mode = 'normal';
    const pool = makeMockPool((sql, params) => {
      if (sql.includes('FROM moderation_appeal_read_model')) {
        return {
          rows: [{
            id: 1,
            user_id: U1,
            user_name: 'Alice',
            user_avatar: null,
            username: 'alice',
            content_type: 'post',
            content_id: 10,
            target_post_id: 10,
            target_post_content: 'Post text',
            target_post_image: 'https://cdn/img.jpg',
            target_post_ai_status: 'hidden',
            target_post_image_status: null,
            target_post_ai_label: 'Violence',
            original_text: 'Post text',
            image_url: null,
            ai_predicted_label: 'Violence',
            ai_confidence: 0.9,
            ai_action_taken: 'hide',
            appeal_reason: 'Mistake',
            status: 'pending',
            admin_notes: '',
            created_at: new Date().toISOString(),
          }],
        };
      }
      if (sql.includes('FROM community_group_appeals a') && !sql.includes('FOR UPDATE')) {
        return {
          rows: [
            { id: 1, group_id: 5, group_name: 'G', post_id: 20, user_id: U1, user_name: 'Alice', appeal_reason: 'r', status: 'pending', created_at: new Date().toISOString(), post_content: 'c', ai_label: 'Normal', image_moderation: { decision: 'rejected', confidence: 0.9 } },
            { id: 2, group_id: 5, group_name: 'G', post_id: 21, user_id: U1, user_name: 'Alice', appeal_reason: 'r', status: 'approved', created_at: new Date().toISOString(), post_content: 'c', ai_label: 'Normal', image_moderation: { decision: 'sensitive', confidence: 0.8 } },
          ],
        };
      }
      if (sql.includes('SELECT id FROM users LIMIT 1')) return { rows: [{ id: U1 }] };
      if (sql.includes('INSERT INTO appeals')) {
        return { rows: [{ id: 55, content_type: params[1], content_id: params[2], original_text: params[3], ai_predicted_label: params[4], ai_confidence: params[5], ai_action_taken: params[6], appeal_reason: params[7], status: 'pending' }] };
      }
      if (sql.includes('FROM community_group_appeals a') && sql.includes('FOR UPDATE')) {
        if (mode === 'missing') return { rows: [] };
        if (mode === 'already') return { rows: [{ id: 1, status: 'approved' }] };
        return { rows: [{ id: 1, group_id: 5, post_id: 20, user_id: U1, status: 'pending', post_content: 'x', post_ai_label: 'Violence', post_ai_confidence: 0.9 }] };
      }
      if (sql.includes('UPDATE community_group_appeals')) {
        return { rows: [{ id: 1, group_id: 5, post_id: 20, user_id: U1, status: params[0], admin_notes: params[1] }] };
      }
      if (sql.includes('SELECT * FROM appeals WHERE id = $1 FOR UPDATE')) {
        if (mode === 'missing') return { rows: [] };
        if (mode === 'already') return { rows: [{ id: 55, status: 'rejected' }] };
        return { rows: [{ id: 55, status: 'pending' }] };
      }
      if (sql.includes('UPDATE appeals')) {
        if (mode === 'race') return { rows: [] };
        return { rows: [{ id: 55, user_id: U1, content_type: mode === 'comment' ? 'comment' : 'post', content_id: 10, original_text: 'txt', ai_predicted_label: 'Violence', ai_confidence: 0.9, status: params[0], admin_notes: params[1], appeal_reason: 'r' }] };
      }
      if (sql.includes('SELECT post_id FROM comments')) return { rows: [{ post_id: 10 }] };
      if (sql.includes('SELECT change_amount FROM user_trust_logs')) return { rows: [{ change_amount: -35 }] };
      if (sql.includes('UPDATE users') && sql.includes('RETURNING id, trust_score')) return { rows: [{ id: U1, trust_score: 100 }] };
      if (sql.includes('INSERT INTO ai_override_logs')) {
        return { rows: [{ id: 9, content_type: params[1], content_id: params[2], raw_text: params[3], original_ai_label: params[4], original_confidence: params[5], corrected_label: params[6], override_reason: params[7], is_exported_for_retraining: false, created_at: new Date().toISOString() }] };
      }
      return { rows: [] };
    });

    const repo = createAppealRepository({ pool });
    const all = await repo.findAllAppeals();
    assert.equal(all.length, 3);

    const created = await repo.createAppeal({ userId: null, contentType: 'post', contentId: '10', originalText: 'a', aiPredictedLabel: 'Toxic', appealReason: 'r' });
    assert.equal(created.fromDb, true);

    // group-appeal-* branches: missing 404, already 409, rejected, approved Normal/Violence/Hate Speech/Toxic
    mode = 'missing';
    await assert.rejects(() => repo.resolveAppeal({ id: 'group-appeal-1', status: 'rejected', reviewerId: ADMIN }), { statusCode: 404 });
    mode = 'already';
    await assert.rejects(() => repo.resolveAppeal({ id: 'group-appeal-1', status: 'rejected', reviewerId: ADMIN }), { statusCode: 409 });
    mode = 'normal';
    for (const [st, lbl] of [['rejected', null], ['approved', 'Normal'], ['approved', 'Violence'], ['approved', 'Hate Speech'], ['approved', 'Toxic']]) {
      const r = await repo.resolveAppeal({ id: 'group-appeal-1', status: st, newLabel: lbl, reviewerId: ADMIN });
      assert.equal(r.appeal.status, st);
    }

    // Core appeal branches: missing 404, already 409, race 409, post & comment Normal/Violence/Hate Speech/Toxic/rejected
    mode = 'missing';
    await assert.rejects(() => repo.resolveAppeal({ id: '55', status: 'rejected', reviewerId: ADMIN }), { statusCode: 404 });
    mode = 'already';
    await assert.rejects(() => repo.resolveAppeal({ id: '55', status: 'rejected', reviewerId: ADMIN }), { statusCode: 409 });
    mode = 'race';
    await assert.rejects(() => repo.resolveAppeal({ id: '55', status: 'rejected', reviewerId: ADMIN }), { statusCode: 409 });

    for (const m of ['post', 'comment']) {
      mode = m;
      for (const [st, lbl] of [['rejected', null], ['approved', 'Normal'], ['approved', 'Violence'], ['approved', 'Hate Speech'], ['approved', 'Toxic']]) {
        const r = await repo.resolveAppeal({ id: '55', status: st, newLabel: lbl, reviewerId: ADMIN });
        assert.equal(r.appeal.status, st);
      }
    }
  });

});
