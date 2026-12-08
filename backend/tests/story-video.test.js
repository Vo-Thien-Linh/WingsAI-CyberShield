import test from 'node:test';
import assert from 'node:assert/strict';
import { createStoryService } from '../src/services/storyService.js';
import { moderateStoryMedia } from '../src/services/storyModerationService.js';
import { validateVideoMetadata } from '../src/services/videoModerationService.js';

test('story video metadata uses the 60 second and 60MB limits', () => {
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/webm', size: 1024, durationSeconds: 60, scope: 'story' }).valid, true);
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/webm', size: 1024, durationSeconds: 60.01, scope: 'story' }).valid, false);
});

test('story video moderation preserves 2 FPS aggregation and threshold priority', async () => {
  const result = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    durationSeconds: 2,
    imageModerationClient: async (url) => url.includes('so_0.5')
      ? { scores: { safe: 0.8, nsfw: 0.1, violence: 0.1 } }
      : { scores: { safe: 0.8, nsfw: 0.1, violence: 0.1 } },
  });
  assert.equal(result.decision, 'safe');
  assert.equal(result.summary.sampling_fps, 2);
  assert.equal(result.summary.total_frames, 4);
});

test('story NSFW video at or above 0.75 is stored hidden and values below it auto-approve', async () => {
  const hidden = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.1, nsfw: 0.75, violence: 0.15 } }),
  });
  assert.equal(hidden.decision, 'hidden');
  assert.equal(hidden.label, 'nsfw');

  const atThreshold = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.2, nsfw: 0.70, violence: 0.10 } }),
  });
  assert.equal(atThreshold.decision, 'safe');
});

test('story video without a complete frame result fails closed', async () => {
  const result = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    imageModerationClient: async () => { throw new Error('timeout'); },
  });
  assert.equal(result.decision, 'pending_review');
  assert.equal(result.failed, true);
});

test('VIDEO-SEC-STORY-01: Story uses the shared 2 FPS policy and strict boundaries', async () => {
  const approved = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    durationSeconds: 1,
    imageModerationClient: async (url) => url.includes('so_0.5')
      ? { scores: { safe: 0.1501, nsfw: 0.7499, violence: 0.1 } }
      : { scores: { safe: 0.1001, nsfw: 0.1, violence: 0.7999 } },
  });
  assert.equal(approved.decision, 'safe');
  assert.equal(approved.summary.sampling_fps, 2);

  const violenceBoundary = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.1, nsfw: 0.1, violence: 0.8 } }),
  });
  assert.equal(violenceBoundary.decision, 'rejected_hold');

  const nsfwBoundary = await moderateStoryMedia({
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    storyType: 'video',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.15, nsfw: 0.75, violence: 0.1 } }),
  });
  assert.equal(nsfwBoundary.decision, 'hidden');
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

test('story creation stores an NSFW video as hidden instead of rejecting the upload', async () => {
  let saved;
  const service = createStoryService({
    storyRepository: {
      async createStory(input) {
        saved = input;
        return { id: 'story-hidden', ...input, ai_status: input.aiStatus || 'approved' };
      },
    },
    imageModerationClient: async () => ({ scores: { safe: 0.1, nsfw: 0.75, violence: 0.15 } }),
  });

  const story = await service.createStory({
    user: { id: 'u1' },
    storyType: 'video',
    mediaUrl: 'https://res.cloudinary.com/demo/video/upload/v1/story.mp4',
    videoDurationSeconds: 1,
  });

  assert.equal(story.id, 'story-hidden');
  assert.equal(saved.mediaModeration.decision, 'hidden');
  assert.equal(saved.mediaProcessingStatus, 'hidden');
  assert.equal(saved.aiStatus, 'hidden');
});

test('moderator can read a hidden story through the privileged path', async () => {
  let receivedCanReview;
  const hiddenStory = { id: 'story-hidden', author_id: 'author-1', ai_status: 'hidden' };
  const service = createStoryService({
    storyRepository: {
      async getStoryById(_storyId, _viewerId, canReviewHiddenMedia) {
        receivedCanReview = canReviewHiddenMedia;
        return hiddenStory;
      },
    },
  });

  assert.equal(await service.getStoryById({ user: { id: 'moderator', role: 'moderator' }, storyId: 'story-hidden' }), hiddenStory);
  assert.equal(receivedCanReview, true);
});
