import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { formatImageModerationForViewer } from '../src/services/imageModerationResponse.js';

describe('Image Moderation Viewer Response & Sensitive Author Notices', () => {
  test('missing image moderation status is omitted', () => {
    assert.equal(formatImageModerationForViewer(null, 'post', 'author-1', 'author-1'), null);
    assert.equal(formatImageModerationForViewer({}, 'post', 'author-1', 'author-1'), null);
    assert.equal(formatImageModerationForViewer({ status: 'unknown' }, 'post', 'author-1', 'viewer-1'), null);
  });

  // From sensitive-author-notice-api.test.js
  test('author gets sensitive notice for own sensitive post', () => {
    const result = formatImageModerationForViewer({ status: 'sensitive', label: 'NSFW' }, 'post', 'author-1', 'author-1');
    assert.equal(result.noticeType, 'sensitive_author');
    assert.equal(result.noticeText, 'Ảnh trong bài viết của bạn được gắn nhãn nhạy cảm nên những người dùng khác sẽ thấy ảnh này bị che mờ.');
  });

  // From sensitive-comment-author-notice.test.js
  test('author sees own comment sensitive notice with comment wording', () => {
    const result = formatImageModerationForViewer({ status: 'sensitive' }, 'comment', 'author-1', 'author-1');
    assert.equal(result.noticeType, 'sensitive_author');
    assert.equal(result.noticeText, 'Bình luận của bạn được gắn nhãn nhạy cảm nên những người dùng khác sẽ thấy nội dung này bị che mờ.');
  });

  // From sensitive-notice-private-to-author.test.js
  test('other viewers get no author sensitive notice', () => {
    const result = formatImageModerationForViewer({ status: 'sensitive', label: 'NSFW' }, 'post', 'author-1', 'viewer-2');
    assert.equal(result.status, 'sensitive');
    assert.equal('noticeText' in result, false);
    assert.equal('noticeType' in result, false);
  });
});
