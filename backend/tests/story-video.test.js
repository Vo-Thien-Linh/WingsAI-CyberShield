import test from 'node:test';
import assert from 'node:assert/strict';
import { createStoryService } from '../src/services/storyService.js';
import { moderateStoryMedia } from '../src/services/storyModerationService.js';
import { validateVideoMetadata } from '../src/services/videoModerationService.js';

test('story video metadata uses the 60 second and 60MB limits', () => {
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/webm', size: 1024, durationSeconds: 60, scope: 'story' }).valid, true);
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/webm', size: 1024, durationSeconds: 60.01, scope: 'story' }).valid, false);
});

test('story video moderation preserves 2 FPS aggregation and fail-closed status', async () => {
  const result = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    durationSeconds: 2,
    imageModerationClient: async (url) => url.includes('so_0.5')
      ? { scores: { safe: 0.1, nsfw: 0.7, violence: 0.2 } }
      : { scores: { safe: 0.8, nsfw: 0.1, violence: 0.1 } },
  });
  assert.equal(result.decision, 'rejected_hold');
  assert.equal(result.summary.sampling_fps, 2);
  assert.equal(result.summary.total_frames, 4);
});

test('story creation stores a pending video and never publishes failed moderation', async () => {
  let saved;
  const service = createStoryService({
    storyRepository: {
      async createStory(input) {
        saved = input;
        return { id: 'story-1', ...input, ai_status: input.aiStatus || 'approved' };
      },
    },
    imageModerationClient: async () => ({ failed: true }),
  });

  const story = await service.createStory({
    user: { id: 'u1' },
    storyType: 'video',
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    videoDurationSeconds: 1,
  });

  assert.equal(story.id, 'story-1');
  assert.equal(saved.mediaModeration.decision, 'pending_review');
  assert.equal(saved.mediaProcessingStatus, 'pending_review');
});
