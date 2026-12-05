import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createAppealsController } from '../src/controllers/appealsController.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('AppealsController — Real controller unit tests', () => {
  test('listAppeals: returns appeals from repository', async () => {
    const mockAppeals = [{ id: 'app-1', status: 'pending', aiPredictedLabel: 'Toxic' }];
    const controller = createAppealsController({
      appealRepository: { async findAllAppeals() { return mockAppeals; } },
    });
    const res = createMockRes();

    await controller.listAppeals({}, res, (err) => { throw err; });

    assert.deepEqual(res.body, { success: true, data: mockAppeals });
  });

  test('createAppeal: forwards authenticated user metadata and returns PostgreSQL confirmation', async () => {
    let saved = null;
    const controller = createAppealsController({
      appealRepository: {
        async createAppeal(payload) {
          saved = payload;
          return { fromDb: true, data: { id: 'app-99', status: 'pending', ...payload } };
        },
      },
    });

    const req = {
      user: { id: 'u-1', full_name: 'Tran Binh', avatar_url: '/binh.png' },
      body: {
        contentType: 'post',
        contentId: 'post-502',
        originalText: 'Đùa vui với bạn thân',
        aiPredictedLabel: 'Toxic',
        aiConfidence: 0.88,
        aiActionTaken: 'hidden',
        appealReason: 'AI hiểu nhầm ngữ cảnh',
      },
    };
    const res = createMockRes();

    await controller.createAppeal(req, res, (err) => { throw err; });

    assert.equal(res.body.success, true);
    assert.match(res.body.message, /PostgreSQL/i);
    assert.equal(saved.userId, 'u-1');
    assert.deepEqual(saved.user, { id: 'u-1', name: 'Tran Binh', avatar: '/binh.png' });
    assert.equal(saved.aiPredictedLabel, 'Toxic');
  });

  test('resolveAppeal: rejects invalid status with 400 without calling repository', async () => {
    let called = false;
    const controller = createAppealsController({
      appealRepository: {
        async resolveAppeal() {
          called = true;
          return {};
        },
      },
    });

    const req = {
      params: { id: 'app-1' },
      user: { id: 'mod-1', full_name: 'Mod A' },
      body: { status: 'invalid_status', adminNotes: 'test' },
    };
    const res = createMockRes();

    await controller.resolveAppeal(req, res, (err) => { throw err; });

    assert.equal(called, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /Trạng thái xử lý không hợp lệ/i);
  });

  test('resolveAppeal: rejects invalid newLabel on approval with 400 without calling repository', async () => {
    let called = false;
    const controller = createAppealsController({
      appealRepository: {
        async resolveAppeal() {
          called = true;
          return {};
        },
      },
    });

    const req = {
      params: { id: 'app-2' },
      user: { id: 'mod-1', full_name: 'Mod A' },
      body: { status: 'approved', newLabel: 'NotAValidLabel', adminNotes: 'test' },
    };
    const res = createMockRes();

    await controller.resolveAppeal(req, res, (err) => { throw err; });

    assert.equal(called, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.message, /Nhãn mới không hợp lệ/i);
  });

  test('resolveAppeal: rejection sends newLabel=null and returns no overrideLog', async () => {
    let capturedArgs = null;
    const controller = createAppealsController({
      appealRepository: {
        async resolveAppeal(args) {
          capturedArgs = args;
          return {
            appeal: { id: args.id, status: 'rejected', adminNotes: args.adminNotes },
            createdOverrideLog: null,
          };
        },
      },
    });

    const req = {
      params: { id: 'app-3' },
      user: { id: 'mod-1', full_name: 'Mod A' },
      body: { status: 'rejected', newLabel: 'Normal', adminNotes: 'Thực sự vi phạm bạo lực' },
    };
    const res = createMockRes();

    await controller.resolveAppeal(req, res, (err) => { throw err; });

    assert.equal(capturedArgs.status, 'rejected');
    assert.equal(capturedArgs.newLabel, null, 'Khi từ chối khiếu nại không được đổi nhãn');
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, 'rejected');
    assert.equal(res.body.overrideLog, null);
    assert.match(res.body.message, /giữ nguyên nhãn ban đầu/i);
  });

  test('resolveAppeal: approval defaults omitted newLabel to Normal and returns overrideLog', async () => {
    let capturedArgs = null;
    const controller = createAppealsController({
      appealRepository: {
        async resolveAppeal(args) {
          capturedArgs = args;
          return {
            appeal: { id: args.id, status: 'approved', newLabel: args.newLabel },
            createdOverrideLog: {
              id: 'ovr-10',
              originalAiLabel: 'Toxic',
              correctedLabel: args.newLabel,
              adminName: args.reviewerName,
            },
          };
        },
      },
    });

    const req = {
      params: { id: 'app-4' },
      user: { id: 'admin-1', full_name: 'Admin Hùng' },
      body: { status: 'approved', adminNotes: 'AI nhận diện nhầm' },
    };
    const res = createMockRes();

    await controller.resolveAppeal(req, res, (err) => { throw err; });

    assert.equal(capturedArgs.newLabel, 'Normal');
    assert.equal(capturedArgs.reviewerId, 'admin-1');
    assert.equal(capturedArgs.reviewerName, 'Admin Hùng');
    assert.equal(res.body.success, true);
    assert.equal(res.body.overrideLog.correctedLabel, 'Normal');
    assert.match(res.body.message, /"Normal"/);
  });

  test('resolveAppeal: approval supports explicit valid relabel (e.g. Violence -> Toxic)', async () => {
    let capturedArgs = null;
    const controller = createAppealsController({
      appealRepository: {
        async resolveAppeal(args) {
          capturedArgs = args;
          return {
            appeal: { id: args.id, status: 'approved', newLabel: args.newLabel },
            createdOverrideLog: { id: 'ovr-11', originalAiLabel: 'Violence', correctedLabel: args.newLabel },
          };
        },
      },
    });

    const req = {
      params: { id: 'app-5' },
      user: { id: 'admin-2' },
      body: { status: 'approved', newLabel: 'Toxic', adminNotes: 'Hạ mức độ từ bạo lực xuống độc hại' },
    };
    const res = createMockRes();

    await controller.resolveAppeal(req, res, (err) => { throw err; });

    assert.equal(capturedArgs.newLabel, 'Toxic');
    assert.equal(capturedArgs.reviewerName, 'Điều Hành Viên Hệ Thống');
    assert.equal(res.body.overrideLog.correctedLabel, 'Toxic');
  });

  test('resolveAppeal: forwards unexpected repository errors to Express next(err)', async () => {
    const dbError = new Error('DB timeout');
    const controller = createAppealsController({
      appealRepository: {
        async resolveAppeal() { throw dbError; },
      },
    });

    const req = {
      params: { id: 'app-6' },
      user: { id: 'admin-1', full_name: 'Admin' },
      body: { status: 'approved', newLabel: 'Normal' },
    };
    let capturedErr = null;

    await controller.resolveAppeal(req, createMockRes(), (err) => { capturedErr = err; });

    assert.equal(capturedErr, dbError);
  });
});
