import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { createReportsController } from '../src/controllers/reportsController.js';
import { createAdminController } from '../src/controllers/adminController.js';

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      headers[String(name).toLowerCase()] = value;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('ReportsController — Real controller unit tests', () => {
  test('listReports: returns reports list from repository', async () => {
    const mockReports = [{ id: 'rep-1', status: 'pending', targetType: 'post' }];
    const controller = createReportsController({
      reportRepository: { async findAllReports() { return mockReports; } },
    });
    const res = createMockRes();
    let nextErr = null;

    await controller.listReports({}, res, (err) => { nextErr = err; });

    assert.equal(nextErr, null);
    assert.deepEqual(res.body, { success: true, data: mockReports });
  });

  test('createReport: blocks reporting own post with 400 error', async () => {
    let created = false;
    const controller = createReportsController({
      reportRepository: {
        async createReport() {
          created = true;
          return { fromDb: true, data: {} };
        },
      },
      postRepository: {
        async findById() {
          return { id: 'post-1', author_id: 'user-1' };
        },
      },
    });

    const req = {
      user: { id: 'user-1', full_name: 'Alice', avatar_url: '/a.png' },
      body: { targetType: 'post', targetId: 'post-1', reason: 'spam' },
    };
    const res = createMockRes();
    let capturedErr = null;

    await controller.createReport(req, res, (err) => { capturedErr = err; });

    assert.equal(created, false);
    assert.equal(capturedErr?.statusCode, 400);
    assert.match(capturedErr?.message || '', /không thể tự báo cáo bài viết/i);
  });

  test('createReport: blocks reporting own comment with 400 error', async () => {
    const controller = createReportsController({
      reportRepository: { async createReport() { return { fromDb: true, data: {} }; } },
      postRepository: {
        pool: {
          async query() {
            return { rows: [{ post_id: 'post-9', author_id: 'user-1' }] };
          },
        },
        async findById() {
          return { id: 'post-9', author_id: 'user-2' };
        },
      },
    });

    const req = {
      user: { id: 'user-1', full_name: 'Alice', avatar_url: null },
      body: { targetType: 'comment', targetId: 'cmt-1', reason: 'toxic' },
    };
    let capturedErr = null;

    await controller.createReport(req, createMockRes(), (err) => { capturedErr = err; });

    assert.equal(capturedErr?.statusCode, 400);
    assert.match(capturedErr?.message || '', /không thể tự báo cáo bình luận/i);
  });

  test('createReport: returns 404 when target post is missing or hidden from reporter', async () => {
    const controller = createReportsController({
      reportRepository: { async createReport() { return { fromDb: true, data: {} }; } },
      postRepository: {
        async findById() { return null; },
      },
    });

    const req = {
      user: { id: 'user-1', full_name: 'Alice', avatar_url: null },
      body: { targetType: 'post', targetId: 'post-404', reason: 'hate_speech' },
    };
    let capturedErr = null;

    await controller.createReport(req, createMockRes(), (err) => { capturedErr = err; });

    assert.equal(capturedErr?.statusCode, 404);
  });

  test('createReport: saves report with authenticated reporter info and default modality', async () => {
    let savedPayload = null;
    const controller = createReportsController({
      reportRepository: {
        async createReport(payload) {
          savedPayload = payload;
          return { fromDb: true, data: { id: 'rep-10', ...payload } };
        },
      },
      postRepository: {
        async findById(id, viewerId) {
          assert.equal(id, 'post-2');
          assert.equal(viewerId, 'user-1');
          return { id: 'post-2', author_id: 'user-2' };
        },
      },
    });

    const req = {
      user: { id: 'user-1', full_name: 'Alice', avatar_url: '/alice.png' },
      body: {
        targetType: 'post',
        targetId: 'post-2',
        contentExcerpt: 'Nội dung vi phạm',
        reason: 'hate_speech',
        details: 'Thù ghét',
      },
    };
    const res = createMockRes();

    await controller.createReport(req, res, (err) => { throw err; });

    assert.equal(res.body.success, true);
    assert.equal(savedPayload.reporterId, 'user-1');
    assert.deepEqual(savedPayload.reporter, { id: 'user-1', name: 'Alice', avatar: '/alice.png' });
    assert.equal(savedPayload.targetModality, 'both');
  });

  test('resolveReport: dismissed false report keeps original label without overrideLog', async () => {
    let updateArgs = null;
    const controller = createReportsController({
      reportRepository: {
        async updateReportStatus(args) {
          updateArgs = args;
          return {
            report: { id: args.id, status: 'dismissed', actionTaken: 'dismissed_keep_original_label' },
            overrideLog: null,
            overrideLogs: [],
            finalNewLabel: null,
          };
        },
      },
    });

    const req = {
      params: { id: 'rep-1' },
      user: { id: 'mod-1', full_name: 'Mod Lan' },
      body: { status: 'dismissed', adminNotes: 'Nội dung bình thường' },
    };
    const res = createMockRes();

    await controller.resolveReport(req, res, (err) => { throw err; });

    assert.equal(updateArgs.reviewerId, 'mod-1');
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, 'dismissed');
    assert.equal(res.body.overrideLog, undefined);
    assert.match(res.body.message, /giữ nguyên nhãn ban đầu/i);
  });

  test('resolveReport: resolved_violation attaches reviewer full_name to overrideLog and overrideLogs', async () => {
    const controller = createReportsController({
      reportRepository: {
        async updateReportStatus(args) {
          return {
            report: { id: args.id, status: 'resolved_violation', newLabel: args.newLabel },
            overrideLog: { id: 'ovr-1', originalAiLabel: 'Normal', correctedLabel: args.newLabel },
            overrideLogs: [
              { id: 'ovr-1', originalAiLabel: 'Normal', correctedLabel: args.newLabel },
              { id: 'ovr-2', originalAiLabel: 'Safe', correctedLabel: 'Violence' },
            ],
            finalNewLabel: args.newLabel,
          };
        },
      },
    });

    const req = {
      params: { id: 'rep-2' },
      user: { id: 'admin-1', full_name: 'Admin Minh' },
      body: {
        status: 'resolved_violation',
        newLabel: 'Hate Speech',
        oldLabel: 'Normal',
        adminNotes: 'Xác nhận thù ghét',
      },
    };
    const res = createMockRes();

    await controller.resolveReport(req, res, (err) => { throw err; });

    assert.equal(res.body.success, true);
    assert.equal(res.body.data.status, 'resolved_violation');
    assert.equal(res.body.overrideLog.adminName, 'Admin Minh');
    assert.equal(res.body.overrideLogs.length, 2);
    assert.ok(res.body.overrideLogs.every((l) => l.adminName === 'Admin Minh'));
  });
});

describe('AdminController — CSV & Excel export unit tests', () => {
  const sampleLogs = [
    {
      rawText: 'Nội dung "trích dẫn" độc hại',
      originalAiLabel: 'Normal',
      correctedLabel: 'Toxic',
      contentType: 'comment',
      overrideReason: 'Người dùng báo cáo đúng',
      adminName: 'Quản Trị Viên',
      createdAt: '2026-10-18 20:30',
    },
    {
      imageUrl: 'https://res.cloudinary.com/demo/violence.jpg',
      originalAiLabel: 'Safe',
      correctedLabel: 'Violence',
      contentType: 'post',
      overrideReason: 'Hình ảnh bạo lực',
      adminName: 'Quản Trị Viên',
      createdAt: '2026-10-18 20:35',
    },
  ];

  test('exportAiOverridesCsv: parses query filters, includes UTF-8 BOM, escapes quotes, sets headers', async () => {
    let receivedFilters = null;
    const controller = createAdminController({
      adminRepository: {
        async findAiOverridesForExport(filters) {
          receivedFilters = filters;
          return sampleLogs;
        },
      },
    });

    const req = {
      query: { ids: '1, 2, invalid, 5', label: 'Toxic', contentType: 'comment', search: 'độc hại' },
    };
    const res = createMockRes();

    await controller.exportAiOverridesCsv(req, res, (err) => { throw err; });

    assert.deepEqual(receivedFilters, {
      ids: [1, 2, 5],
      label: 'Toxic',
      contentType: 'comment',
      search: 'độc hại',
    });
    assert.equal(res.headers['content-type'], 'text/csv; charset=utf-8');
    assert.match(res.headers['content-disposition'], /Danh_sach_hieu_chinh_nhan_AI_\d{4}-\d{2}-\d{2}\.csv/);
    assert.ok(res.body.startsWith('\uFEFF"A: STT"'), 'CSV phải có UTF-8 BOM và header A -> H');
    assert.ok(res.body.includes('Nội dung ""trích dẫn"" độc hại'), 'Phải escape dấu ngoặc kép theo chuẩn CSV');
    assert.ok(res.body.includes('"Bình luận"'));
    assert.ok(res.body.includes('"Bài viết"'));
  });

  test('exportAiOverridesExcel: builds readable .xlsx buffer with columns A through H', async () => {
    const controller = createAdminController({
      adminRepository: {
        async findAiOverridesForExport() {
          return sampleLogs;
        },
      },
    });

    const res = createMockRes();
    await controller.exportAiOverridesExcel({ query: {} }, res, (err) => { throw err; });

    assert.equal(
      res.headers['content-type'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    assert.ok(Buffer.isBuffer(res.body), 'Excel export phải trả về Buffer hợp lệ');

    const wb = XLSX.read(res.body, { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('Nhat_Ky_Hieu_Chinh_Nhan'));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['Nhat_Ky_Hieu_Chinh_Nhan']);
    assert.equal(rows.length, 2);
    assert.equal(rows[0]['A: STT'], 1);
    assert.equal(rows[0]['C: Nhãn cũ'], 'Normal');
    assert.equal(rows[0]['D: Nhãn mới'], 'Toxic');
    assert.equal(rows[0]['E: Loại nội dung'], 'Bình luận');
    assert.equal(rows[1]['B: Nội dung câu / Hình ảnh gắn nhãn sai'], 'https://res.cloudinary.com/demo/violence.jpg');
  });

  test('exportUncertainExcel: builds readable .xlsx buffer for pending_review images', async () => {
    const controller = createAdminController({
      adminRepository: {
        async findUncertainImages() {
          return [
            {
              content_type: 'post',
              author_name: 'Nguyen Van A',
              content: 'Ảnh cần duyệt lại',
              image_url: 'https://cdn.example.com/uncertain.jpg',
              image_moderation_safe: 0.45123,
              image_moderation_nsfw: 0.34877,
              image_moderation_violence: 0.2,
              created_at: '2026-10-18T10:00:00.000Z',
            },
          ];
        },
      },
    });

    const res = createMockRes();
    await controller.exportUncertainExcel({}, res, (err) => { throw err; });

    assert.ok(Buffer.isBuffer(res.body));
    const wb = XLSX.read(res.body, { type: 'buffer' });
    assert.ok(wb.SheetNames.includes('Anh_Phan_Van_De_Train'));
    const rows = XLSX.utils.sheet_to_json(wb.Sheets['Anh_Phan_Van_De_Train']);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]['Loại nội dung'], 'Bài viết');
    assert.equal(rows[0]['Điểm An toàn (Safe)'], '0.4512');
    assert.equal(rows[0]['Điểm Bạo lực (Violence)'], '0.2000');
  });
});
