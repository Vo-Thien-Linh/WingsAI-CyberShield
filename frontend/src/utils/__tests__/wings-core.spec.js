import { describe, expect, it } from 'vitest';
import { isHardHiddenPost, countVisiblePosts } from '../noticeLogic.js';
import { splitHashtagText, normalizeHashtag } from '../hashtag.js';
import { getHashtagHighlightParts } from '../hashtagHighlight.js';
import { selectGroupModerationPreview } from '../groupModerationPreview.js';

describe('noticeLogic (Vitest)', () => {
  it('detects hard-hidden personal and group posts across text and image moderation', () => {
    expect(isHardHiddenPost({ ai_status: 'hidden', ai_label: 'Violence' })).toBe(true);
    expect(isHardHiddenPost({ status: 'rejected', aiLabel: 'Hate Speech' })).toBe(true);
    expect(isHardHiddenPost({ imageModeration: { decision: 'pending_review', confidenceLabel: 'Bạo lực' } })).toBe(true);
    expect(isHardHiddenPost({ imageModeration: { decision: 'pending_review', confidenceLabel: 'An toàn' } })).toBe(false);
    expect(isHardHiddenPost({ ai_status: 'approved', ai_label: 'Normal' })).toBe(false);
  });

  it('counts only visible posts excluding deleted notices and hard-hidden posts', () => {
    const list = [
      { id: 1, ai_status: 'approved', ai_label: 'Normal' },
      { id: 2, ai_status: 'hidden', ai_label: 'Violence' },
      { id: 3, inlineNotice: { type: 'delete' } },
      { id: 4, ai_status: 'approved', ai_label: 'Toxic' },
    ];
    expect(countVisiblePosts(list)).toBe(2);
  });
});

describe('hashtag utilities (Vitest)', () => {
  it('splits and normalizes Vietnamese hashtags accurately', () => {
    expect(normalizeHashtag('#WINGS_2026')).toBe('wings_2026');
    const parts = splitHashtagText('Chào mừng #WINGS2026 đến với #CongDong!');
    expect(parts.filter((p) => p.type === 'hashtag').map((p) => p.tag)).toEqual(['wings2026', 'congdong']);
  });

  it('decorates hashtag parts with highlight classes', () => {
    const highlighted = getHashtagHighlightParts('Bài viết #test');
    const tagPart = highlighted.find((p) => p.type === 'hashtag');
    expect(tagPart?.className).toContain('text-blue-600');
  });
});

describe('groupModerationPreview (Vitest)', () => {
  it('picks the higher-severity result between text and image moderation', () => {
    const preview = selectGroupModerationPreview(
      { label: 'Normal', confidence: 0.96, source: 'phobert' },
      { decision: 'rejected', confidence: 0.88, confidenceLabel: 'Bạo lực', source: 'efficientnet-b1' }
    );
    expect(preview?.type).toBe('image');
    expect(preview?.label).toBe('VIOLATION');
    expect(preview?.severity).toBe(4);
  });
});
