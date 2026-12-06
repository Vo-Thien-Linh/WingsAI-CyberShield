import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldHideContentForViewer, canSubmitImageAppeal, getImageReviewNotice, getImageReviewLoadFailure, shouldShowPostAiLabel } from '../src/utils/imageModerationReviewLogic.js';
import { getModerationNoticeText } from '../src/utils/moderationNoticeLogic.js';
import { readFile } from 'node:fs/promises';

describe('Image & Text Moderation Visibility Rules for Author vs Viewer', () => {
  // From author-rejected-admin-visible.test.js
  test('author sees own rejected admin post without overlay but with notice', () => {
    assert.equal(shouldHideContentForViewer({ isAuthor: true, status: 'rejected_admin', isSensitive: true }), false);
    assert.equal(getModerationNoticeText('post', 'rejected_admin'), 'Bài viết của bạn đã vi phạm tiêu chuẩn cộng đồng.');
    assert.equal(canSubmitImageAppeal('rejected_admin'), true);
  });

  // From author-sensitive-comment-visible.test.js
  test('author sees own comment without overlay', () => {
    assert.equal(shouldHideContentForViewer({ isAuthor: true, status: 'sensitive', isSensitive: true }), false);
    assert.equal(shouldHideContentForViewer({ isAuthor: true, status: 'rejected_hold', isSensitive: true }), false);
  });

  // From author-sensitive-post-visible.test.js
  test('author sees own sensitive post without overlay', () => {
    assert.equal(shouldHideContentForViewer({ isAuthor: true, status: 'sensitive', isSensitive: true }), false);
  });

  test('post card renders the owner\'s pending video while keeping review media hidden from others', async () => {
    const source = await readFile(new URL('../src/components/PostCard.jsx', import.meta.url), 'utf8');
    assert.match(source, /post\.video\?\.url && \(!adminVideoReviewStatus \|\| \(isAuthor && postVideoStatus === 'pending_review'\)\)/);
  });

  test('admin image moderation queue renders video fields with an HTML5 player', async () => {
    const source = await readFile(new URL('../src/components/ImageModerationQueue.jsx', import.meta.url), 'utf8');
    assert.match(source, /const isVideo = item\.mediaType === 'video' \|\| Boolean\(item\.videoUrl\)/);
    assert.match(source, /<video/);
    assert.match(source, /poster=\{item\.videoThumbnailUrl/);
  });

  // From other-viewer-sensitive-post-overlay.test.js
  test('other users still see the overlay for a sensitive post', () => {
    assert.equal(shouldHideContentForViewer({ isAuthor: false, status: 'sensitive', isSensitive: true }), true);
  });

  // From text-moderation-author-overlay.test.js
  test('text moderation overlay is not shown to the author', () => {
    assert.equal(shouldHideContentForViewer({ isAuthor: true, status: null, isSensitive: true }), false);
    assert.equal(shouldHideContentForViewer({ isAuthor: false, status: null, isSensitive: true }), true);
  });

  // From held-item-appeal-without-countdown.test.js
  test('held item shows appeal button without countdown', async () => {
    const notice = getImageReviewNotice('rejected_hold', 'post', true);
    const source = await readFile(new URL('../src/components/PostCard.jsx', import.meta.url), 'utf8');

    assert.equal(notice.visible, true);
    assert.equal(notice.showAppealButton, true);
    assert.match(source, /post\.imageModeration\?\.status === 'rejected_hold'/);
    assert.match(source, /Khiếu nại/);
    assert.doesNotMatch(source, /remainingSeconds|Sẽ bị xóa sau/);
  });

  // From image-review-queue-load-failure.test.js
  test('image review queue load failure returns a clear Vietnamese error toast', () => {
    assert.deepEqual(getImageReviewLoadFailure(), {
      type: 'error',
      message: 'Không thể tải hàng đợi duyệt ảnh. Vui lòng thử lại.',
    });
  });

  // From post-ai-label-review-priority.test.js
  test('moderation notice takes priority over the normal ai label', () => {
    const post = { aiStatus: { label: 'Normal' } };
    for (const status of ['pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending']) {
      assert.equal(shouldShowPostAiLabel({ ...post, imageModeration: { status } }), false);
    }
    assert.equal(shouldShowPostAiLabel({ ...post, imageModeration: { status: 'sensitive' } }), true);
    assert.equal(shouldShowPostAiLabel(post), true);
  });

  // From published-toxic-label-unchanged.test.js
  test('toxic label is unchanged for published posts', () => {
    const post = { aiStatus: { label: 'Toxic' }, imageModeration: null };
    assert.equal(shouldShowPostAiLabel(post), true);
    assert.equal(post.aiStatus.label, 'Toxic');
  });
});
