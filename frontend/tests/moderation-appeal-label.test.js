import { describe, expect, test } from 'vitest';
import { hasNonNormalModerationLabel } from '../src/utils/imageModerationReviewLogic';

describe('appeal visibility by moderation label', () => {
  test.each([{}, { aiStatus: { label: 'Normal' } }, { ai_label: ' normal ' },
    { aiLabel: 'No text', imageLabel: 'Clean' }, { image_label: 'SAFE' }])
  ('hides appeal for neutral or missing labels %j', (post) => {
    expect(hasNonNormalModerationLabel(post)).toBe(false);
  });

  test.each([{ aiStatus: { label: 'Toxic' } }, { ai_label: 'Hate Speech' },
    { aiLabel: 'Violence' }, { aiLabel: 'Normal', imageLabel: 'NSFW' }])
  ('shows appeal for flagged labels %j', (post) => {
    expect(hasNonNormalModerationLabel(post)).toBe(true);
  });
});
