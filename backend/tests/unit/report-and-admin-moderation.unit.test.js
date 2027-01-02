import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppealRepository } from '../../../services/moderation-service/src/repositories/appealRepository.js';
import { createReportRepository } from '../../../services/moderation-service/src/repositories/reportRepository.js';
import { createAdminRepository } from '../../../services/moderation-service/src/repositories/adminRepository.js';
import { createAdminController } from '../../../services/moderation-service/src/controllers/adminController.js';
import { createReportsController } from '../../../services/moderation-service/src/controllers/reportsController.js';
import { broadcastPublishedItem, listReviewQueue } from '../../../services/moderation-service/src/routes/imageModerationRouter.js';
import { createAdminRouter } from '../../../services/moderation-service/src/routes/adminRouter.js';
import { createAppealsRouter } from '../../../services/moderation-service/src/routes/appealsRouter.js';
import { createReportsRouter } from '../../../services/moderation-service/src/routes/reportsRouter.js';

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

describe('ReportRepository, AdminRepository and AdminController unit tests', () => {
  test('moderation routers construct with injected and default repository dependencies', () => {
    const pool = makeMockPool(() => ({ rows: [] }));
    const injectedUserRepository = { findById: async () => null };
    assert.equal(createAdminRouter({ pool, userRepository: injectedUserRepository }).stack.length, 8);
    assert.equal(createAdminRouter({ pool }).stack.length, 8);
    assert.equal(createAppealsRouter({ pool, userRepository: injectedUserRepository }).stack.length, 3);
    assert.equal(createAppealsRouter({ pool }).stack.length, 3);
    assert.equal(createReportsRouter({ pool, userRepository: injectedUserRepository, postRepository: {} }).stack.length, 3);
    assert.equal(createReportsRouter({ pool }).stack.length, 3);
  });

  test('admin controller forwards stats, AI override and listing results and passes repository errors to next', async () => {
    const adminRepository = {
      getStats: async () => ({ reports: 2 }),
      createAiOverride: async (input) => input,
      findAllAiOverrides: async () => [{ id: 7 }],
    };
    const controller = createAdminController({ adminRepository });
    const stats = makeRes();
    await controller.getStats({}, stats, (error) => { throw error; });
    assert.deepEqual(stats.body, { success: true, data: { reports: 2 } });

    const override = makeRes();
    await controller.createAiOverride({ user: { id: ADMIN, full_name: 'Reviewer' }, body: { contentType: 'post', contentId: 5, correctedLabel: 'Toxic' } }, override, (error) => { throw error; });
    assert.deepEqual(override.body.data, { adminId: ADMIN, adminName: 'Reviewer', contentType: 'post', contentId: 5, rawText: undefined, originalAiLabel: undefined, correctedLabel: 'Toxic', overrideReason: undefined });

    const listed = makeRes();
    await controller.listAiOverrides({}, listed, (error) => { throw error; });
    assert.deepEqual(listed.body.data, [{ id: 7 }]);

    const failure = Error('repository unavailable');
    for (const action of ['getStats', 'createAiOverride', 'listAiOverrides']) {
      const broken = createAdminController({ adminRepository: { getStats: async () => { throw failure; }, createAiOverride: async () => { throw failure; }, findAllAiOverrides: async () => { throw failure; } } });
      let forwarded;
      await broken[action]({ body: {} }, makeRes(), (error) => { forwarded = error; });
      assert.equal(forwarded, failure);
    }
  });

  test('reportRepository & adminRepository cover SQL + in-memory + filter + export + controller error branches', async () => {
    let targetType = 'post';
    const pool = makeMockPool((sql, params) => {
      if (sql.includes('SELECT COUNT(*)')) return { rows: [{ count: '3' }] };
      if (sql.includes('FROM reports')) return { rows: [{ id: 1, reporter_id: U2, target_type: targetType, target_id: 10, reason: 'spam', details: 'd', status: 'pending', created_at: new Date().toISOString() }] };
      if (sql.includes('INSERT INTO reports')) return { rows: [{ id: 2, reporter_id: U2, target_type: targetType, target_id: 10, reason: 'spam', details: 'd', status: 'pending', created_at: new Date().toISOString() }] };
      if (sql.includes('UPDATE reports')) return { rows: [{ id: 2, reporter_id: U2, target_type: targetType, target_id: 10, status: params[0], admin_notes: params[1] }] };
      if (sql.includes('SELECT author_id FROM')) return { rows: [{ author_id: U1 }] };
      if (sql.includes('SELECT post_id FROM comments')) return { rows: [{ post_id: 10 }] };
      if (sql.includes('SELECT image_url FROM')) return { rows: [{ image_url: 'https://cdn/a.jpg' }] };
      if (sql.includes('SELECT change_amount FROM user_trust_logs')) return { rows: [{ change_amount: -20 }] };
      if (sql.includes('UPDATE posts') && sql.includes('RETURNING author_id')) return { rows: [{ author_id: U1 }] };
      if (sql.includes('UPDATE comments') && sql.includes('RETURNING author_id')) return { rows: [{ author_id: U1 }] };
      if (sql.includes('UPDATE users') && sql.includes('RETURNING id, trust_score')) return { rows: [{ id: U1, trust_score: 80, status: 'active' }] };
      if (sql.includes('INSERT INTO ai_override_logs')) {
        return { rows: [{ id: 1, content_type: params[1], content_id: params[2], raw_text: params[3], original_ai_label: params[4], original_confidence: 0.95, corrected_label: params[6], override_reason: params[7], is_exported_for_retraining: false, created_at: new Date().toISOString() }] };
      }
      if (sql.includes('FROM ai_override_logs')) {
        return { rows: [{ id: 1, content_type: 'post', content_id: 10, raw_text: 'txt', original_ai_label: 'Normal', original_confidence: 0.95, corrected_label: 'Toxic', override_reason: 'r', is_exported_for_retraining: false, admin_name: 'Admin', created_at: new Date().toISOString() }] };
      }
      if (sql.includes('FROM moderation_content_read_model')) {
        return { rows: [{ id: 1, content_type: 'post', content: 'c', image_url: 'https://cdn/a.jpg', image_moderation_status: 'pending_review', image_moderation_safe: 0.4, image_moderation_nsfw: 0.3, image_moderation_violence: 0.3, created_at: new Date().toISOString(), author_name: 'Alice' }] };
      }
      return { rows: [] };
    });

    const repRepo = createReportRepository({ pool });
    // Cover findAllReports, createReport, findTargetAuthorId (post/comment/message) + updateReportStatus
    assert.ok(Array.isArray(await repRepo.findAllReports()));
    assert.ok(await repRepo.createReport({ reporterId: U2, targetType: 'post', targetId: '10', targetAuthor: 'Alice', contentExcerpt: 'bad', reason: 'spam', details: 'd' }));
    assert.ok(await repRepo.createReport({ reporterId: U2, targetType: 'comment', targetId: '20', targetAuthor: 'Alice', contentExcerpt: 'bad', reason: 'toxic', details: 'd' }));
    assert.ok(await repRepo.createReport({ reporterId: U2, targetType: 'message', targetId: '30', targetAuthor: 'Alice', contentExcerpt: 'Gọi 0912345678', reason: 'harassment', details: 'd' }));
    assert.equal(await repRepo.findTargetAuthorId('post', '10'), U1);
    assert.equal(await repRepo.findTargetAuthorId('comment', '20'), U1);

    const repMemRepo = createReportRepository({ pool: null });
    const memRep = await repMemRepo.createReport({ reporterId: U2, targetType: 'post', targetId: '10', reason: 'spam', contentExcerpt: 'x', details: 'd' });
    assert.ok(Array.isArray(await repMemRepo.findAllReports()));
    await repMemRepo.updateReportStatus({ id: memRep.data.id, status: 'resolved_violation', textAction: { changed: true, oldLabel: 'Normal', newLabel: 'Toxic' }, imageAction: { changed: true, oldLabel: 'Clean', newLabel: 'NSFW' }, reviewerId: ADMIN });
    await repMemRepo.updateReportStatus({ id: memRep.data.id, status: 'resolved_violation', newLabel: 'Violence', oldLabel: 'Normal', reviewerId: ADMIN });

    for (const t of ['post', 'comment', 'message']) {
      targetType = t;
      await repRepo.updateReportStatus({ id: '2', status: 'resolved_violation', newLabel: 'Normal', oldLabel: 'Violence', reviewerId: ADMIN });
      await repRepo.updateReportStatus({ id: '2', status: 'resolved_violation', textAction: { changed: true, oldLabel: 'Normal', newLabel: 'Violence' }, imageAction: { changed: true, oldLabel: 'Clean', newLabel: 'Violence' }, reviewerId: ADMIN });
      await repRepo.updateReportStatus({ id: '2', status: 'resolved_violation', textAction: { changed: false, oldLabel: 'Normal', newLabel: 'Toxic' }, imageAction: { changed: true, oldLabel: 'Clean', newLabel: 'NSFW' }, reviewerId: ADMIN });
      await repRepo.updateReportStatus({ id: '2', status: 'resolved_violation', newLabel: 'Hate Speech', oldLabel: 'Normal', reviewerId: ADMIN });
      await repRepo.updateReportStatus({ id: '2', status: 'dismissed', reviewerId: ADMIN });
    }

    // adminRepository SQL + in-memory
    const admRepo = createAdminRepository({ pool });
    assert.equal((await admRepo.getStats()).pendingReports, 3);
    for (const [ct, lbl] of [['post', 'Normal'], ['post', 'Violence'], ['post', 'Toxic'], ['comment', 'Normal'], ['comment', 'Violence']]) {
      const ovr = await admRepo.createAiOverride({ adminId: ADMIN, adminName: 'Admin', contentType: ct, contentId: '10', rawText: 'x', originalAiLabel: 'Normal', correctedLabel: lbl });
      assert.equal(ovr.correctedLabel, lbl);
    }
    assert.equal((await admRepo.findAllAiOverrides()).length, 1);
    assert.equal((await admRepo.findAiOverridesForExport({ ids: [1], label: 'Toxic', contentType: 'post', search: 'txt' })).length, 1);
    assert.equal((await admRepo.findUncertainImages()).length, 1);

    const admMemRepo = createAdminRepository({ pool: null });
    await assert.rejects(() => admMemRepo.getStats(), (err) => err.statusCode === 503);
    assert.ok(await admMemRepo.createAiOverride({ adminId: ADMIN, contentType: 'post', contentId: '1', correctedLabel: 'Toxic', rawText: 'hello' }));
    assert.ok(Array.isArray(await admMemRepo.findAiOverridesForExport({ label: 'Toxic', contentType: 'post', search: 'hello' })));
    assert.deepEqual(await admMemRepo.findUncertainImages(), []);

    // adminController direct invocation (including CSV/Excel/uncertain & next(err))
    const admCtrl = createAdminController({ adminRepository: admRepo });
    const r1 = makeRes();
    await admCtrl.getStats({}, r1, () => {});
    assert.equal(r1.body.success, true);

    const r2 = makeRes();
    await admCtrl.exportAiOverridesCsv({ query: { ids: '1,2', label: 'Toxic', contentType: 'post', search: 'txt' } }, r2, () => {});
    assert.ok(String(r2.body).includes('A: STT'));

    const r3 = makeRes();
    await admCtrl.exportAiOverridesExcel({ query: { ids: '1', label: 'Toxic', contentType: 'post', search: 'txt' } }, r3, () => {});
    assert.ok(Buffer.isBuffer(r3.body));

    const r4 = makeRes();
    await admCtrl.exportUncertainExcel({}, r4, () => {});
    assert.ok(Buffer.isBuffer(r4.body));

    // imageModerationRouter helpers: broadcastPublishedItem (story/post/comment) + listReviewQueue legacy 42P01 fallback
    const rtPool = makeMockPool((sql) => {
      if (sql.includes('FROM stories')) return { rows: [{ id: 1, ai_status: 'approved' }] };
      if (sql.includes('FROM posts p JOIN users')) return { rows: [{ id: 1, author_id: U1, content: 'x', ai_status: 'approved', image_moderation_status: 'safe' }] };
      if (sql.includes('FROM comments c JOIN users')) return { rows: [{ id: 2, post_id: 1, author_id: U1, content: 'c', is_hidden: false, image_moderation_status: 'safe' }] };
      if (sql.includes('SELECT id, ai_status FROM posts')) return { rows: [{ id: 1, ai_status: 'approved' }] };
      if (sql.includes('FROM moderation_content_read_model')) {
        const err = new Error('missing view');
        err.code = '42P01';
        throw err;
      }
      return { rows: [{ id: 1, content_type: 'post', author_id: U1, author_name: 'A', content: 'x', image_url: 'https://cdn/1.jpg', status: 'pending_review' }] };
    });
    await broadcastPublishedItem(rtPool, { id: 1, type: 'story' });
    await broadcastPublishedItem(rtPool, { id: 1, type: 'post' });
    await broadcastPublishedItem(rtPool, { id: 2, type: 'comment' });
    const q = await listReviewQueue(rtPool, 'pending_review', { type: 'all', page: '1', limit: '10' }, true);
    assert.equal(q.data.length, 1);
  });

  test('adminController export fallbacks/errors and reportsController status/error branches', async () => {
    const variedRepo = {
      findAiOverridesForExport: async () => [
        { contentType: 'post', rawText: 'post text', originalAiLabel: 'Toxic', correctedLabel: 'Normal', overrideReason: 'ok', adminName: 'Mod A', createdAt: '2026-01-01' },
        { contentType: 'comment', imageUrl: 'https://cdn/c.jpg', originalAiLabel: '', correctedLabel: '', overrideReason: '', adminName: '', createdAt: '' },
        { contentType: 'image', rawText: '', imageUrl: '', originalAiLabel: null, correctedLabel: null, overrideReason: null, adminName: null, createdAt: null },
      ],
      findUncertainImages: async () => [
        { content_type: 'post', author_name: 'An', content: 'abc', image_url: 'https://cdn/1.jpg', image_moderation_safe: 0.5, image_moderation_nsfw: 0.3, image_moderation_violence: 0.2 },
        { content_type: 'comment', author_name: null, content: '', image_url: null, image_moderation_safe: null, image_moderation_nsfw: null, image_moderation_violence: null },
      ],
    };
    const ctrl = createAdminController({ adminRepository: variedRepo });
    const csvRes = makeRes();
    await ctrl.exportAiOverridesCsv({ query: {} }, csvRes, (e) => { throw e; });
    assert.ok(String(csvRes.body).includes('Bài viết') && String(csvRes.body).includes('Bình luận'));

    const xlsRes = makeRes();
    await ctrl.exportAiOverridesExcel({ query: {} }, xlsRes, (e) => { throw e; });
    assert.ok(Buffer.isBuffer(xlsRes.body));

    const uncRes = makeRes();
    await ctrl.exportUncertainExcel({}, uncRes, (e) => { throw e; });
    assert.ok(Buffer.isBuffer(uncRes.body));

    const boom = new Error('export failed');
    const brokenCtrl = createAdminController({
      adminRepository: {
        findAiOverridesForExport: async () => { throw boom; },
        findUncertainImages: async () => { throw boom; },
      },
    });
    for (const fn of ['exportAiOverridesCsv', 'exportAiOverridesExcel', 'exportUncertainExcel']) {
      let caught = null;
      await brokenCtrl[fn]({ query: {} }, makeRes(), (e) => { caught = e; });
      assert.equal(caught, boom);
    }

    const rptCtrl = createReportsController({
      reportRepository: {
        findAllReports: async () => { throw boom; },
        create: async () => { throw boom; },
        updateReportStatus: async () => { throw boom; },
      },
    });
    const badStatusRes = makeRes();
    await rptCtrl.resolveReport({ params: { id: '1' }, body: { status: 'invalid' }, user: null }, badStatusRes, () => {});
    assert.equal(badStatusRes.statusCode, 400);

    let rptErr = null;
    await rptCtrl.listReports({}, makeRes(), (e) => { rptErr = e; });
    assert.equal(rptErr, boom);
    rptErr = null;
    await rptCtrl.resolveReport({ params: { id: '1' }, body: { status: 'dismissed' }, user: { id: ADMIN } }, makeRes(), (e) => { rptErr = e; });
    assert.equal(rptErr, boom);
  });
});
