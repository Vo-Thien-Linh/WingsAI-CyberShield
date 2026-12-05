import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractUrlsAndDomain,
  validateImageAttachment,
  insertEmojiAtCursor,
} from '../src/utils/messageLogic.js';

describe('Message Media & Links utils (real src/utils/messageLogic.js)', () => {
  test('extractUrlsAndDomain: parses http and https links and extracts domain for preview', () => {
    const res1 = extractUrlsAndDomain('Hãy tham gia dự án tại https://github.com/wings/social-network nhé!');
    assert.equal(res1.urls.length, 1);
    assert.equal(res1.urls[0], 'https://github.com/wings/social-network');
    assert.equal(res1.primaryDomain, 'github.com');

    const res2 = extractUrlsAndDomain('Tham khảo https://vitejs.dev và http://localhost:5173/feed ngay');
    assert.equal(res2.urls.length, 2);
    assert.equal(res2.primaryDomain, 'vitejs.dev');

    const res3 = extractUrlsAndDomain('Tin nhắn văn bản thuần không có liên kết nào');
    assert.equal(res3.urls.length, 0);
    assert.equal(res3.primaryDomain, null);
  });

  test('validateImageAttachment: checks file type and 5MB size limit', () => {
    assert.deepEqual(validateImageAttachment({ type: 'image/png', size: 1024 * 1024 }), { valid: true });
    assert.deepEqual(validateImageAttachment({ type: 'image/jpeg', size: 4.9 * 1024 * 1024 }), { valid: true });

    const badType = validateImageAttachment({ type: 'application/pdf', size: 500 * 1024 });
    assert.equal(badType.valid, false);
    assert.match(badType.error, /hình ảnh hợp lệ/);

    const tooLarge = validateImageAttachment({ type: 'image/png', size: 6 * 1024 * 1024 });
    assert.equal(tooLarge.valid, false);
    assert.match(tooLarge.error, /5MB/);
  });

  test('insertEmojiAtCursor: appends or inserts emoji smoothly', () => {
    assert.equal(insertEmojiAtCursor('Xin chào', ' 😊'), 'Xin chào 😊');
    assert.equal(insertEmojiAtCursor('Chào bạn nhé', '👋 ', 5), 'Chào 👋 bạn nhé');
  });
});
