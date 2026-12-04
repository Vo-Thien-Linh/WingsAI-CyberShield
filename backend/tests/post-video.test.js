import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIDEO_MODERATION_THRESHOLDS,
  buildCloudinaryFrameUrl,
  moderateVideoFrames,
  sampleVideoTimestamps,
  validateVideoMetadata,
} from '../src/services/videoModerationService.js';

test('video metadata validation enforces MIME, size and post duration limits', () => {
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/mp4', size: 1024, durationSeconds: 10, scope: 'post' }).valid, true);
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/mp4', size: 1024, durationSeconds: 121, scope: 'post' }).valid, false);
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'image/png', size: 1024, durationSeconds: 10 }).valid, false);
});

test('video timestamps sample exactly 2 FPS using timestamps rather than source FPS', () => {
  assert.deepEqual(sampleVideoTimestamps(1), [0, 0.5]);
  assert.equal(sampleVideoTimestamps(5).length, 10);
  assert.equal(sampleVideoTimestamps(10).length, 20);
  assert.equal(sampleVideoTimestamps(2.3).length, 5);
  assert.equal(VIDEO_MODERATION_THRESHOLDS.samplingFps, 2);
});

test('Cloudinary frame URL preserves the video asset and requested timestamp', () => {
  const url = buildCloudinaryFrameUrl('https://res.cloudinary.com/demo/video/upload/v1/clip.mp4', 2.5);
  assert.match(url, /video\/upload\/so_2\.5,w_720,c_limit,f_jpg\/v1\/clip\.mp4/);
  assert.throws(() => buildCloudinaryFrameUrl('https://example.com/video.mp4', 0), /Cloudinary/);
});

test('video moderation rejects when one frame crosses either violation threshold', async () => {
  const seen = [];
  const result = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async (url) => {
      seen.push(url);
      return url.includes('so_0.5')
        ? { scores: { safe: 0.1, nsfw: 0.1, violence: 0.8 } }
        : { scores: { safe: 0.95, nsfw: 0.03, violence: 0.02 } };
    },
  });
  assert.equal(seen.length, 2);
  assert.equal(result.decision, 'rejected_hold');
  assert.equal(result.summary.max_violence, 0.8);
  assert.equal(result.summary.total_frames, 2);
});

test('video moderation requires every frame to be safe before auto-approval', async () => {
  const pending = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.6, nsfw: 0.2, violence: 0.2 } }),
  });
  assert.equal(pending.decision, 'pending_review');

  const safe = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.7, nsfw: 0.2, violence: 0.1 } }),
  });
  assert.equal(safe.decision, 'safe');
});

test('video moderation fails closed on timeout, malformed scores or missing frames', async () => {
  const failed = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ failed: true }),
  });
  assert.equal(failed.decision, 'pending_review');
  assert.equal(failed.failed, true);
  assert.equal((await moderateVideoFrames({ videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4', durationSeconds: 1 })).decision, 'pending_review');
  assert.equal((await moderateVideoFrames({ videoUrl: 'https://example.com/clip.mp4', durationSeconds: 1, imageModerationClient: async () => ({ scores: { safe: 1, nsfw: 0, violence: 0 } }) })).decision, 'pending_review');
});
