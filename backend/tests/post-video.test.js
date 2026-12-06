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
  assert.equal(validateVideoMetadata({ mediaType: 'video', mimetype: 'video/mp4', size: 101 * 1024 * 1024, durationSeconds: 10, scope: 'post' }).valid, false);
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
  assert.throws(() => buildCloudinaryFrameUrl('not a url', 0), /URL video không hợp lệ/);
  assert.deepEqual(sampleVideoTimestamps(0), []);
  assert.deepEqual(sampleVideoTimestamps(1, 0), []);
});

test('video moderation rejects when one frame crosses the violence threshold', async () => {
  const seen = [];
  const result = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async (url) => {
      seen.push(url);
      return url.includes('so_0.5')
        ? { scores: { safe: 0.09, nsfw: 0.1, violence: 0.81 } }
        : { scores: { safe: 0.95, nsfw: 0.03, violence: 0.02 } };
    },
  });
  assert.equal(seen.length, 2);
  assert.equal(result.decision, 'rejected_hold');
  assert.equal(result.summary.max_violence, 0.81);
  assert.equal(result.summary.total_frames, 2);
});

test('video moderation allows valid frames when violence and NSFW stay below their thresholds', async () => {
  const lowSafe = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.4, nsfw: 0.3, violence: 0.3 } }),
  });
  assert.equal(lowSafe.decision, 'pending_review');

  const safe = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.8, nsfw: 0.1, violence: 0.1 } }),
  });
  assert.equal(safe.decision, 'safe');
});

test('video NSFW above 0.70 is hidden while values at or below 0.70 are not hidden by NSFW alone', async () => {
  const hidden = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.1, nsfw: 0.75, violence: 0.15 } }),
  });
  assert.equal(hidden.decision, 'hidden');
  assert.equal(hidden.label, 'nsfw');

  for (const nsfw of [0.70, 0.69]) {
    const result = await moderateVideoFrames({
      videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
      durationSeconds: 1,
      imageModerationClient: async () => ({ scores: { safe: 0.2, nsfw, violence: 0.1 + (0.7 - nsfw) } }),
    });
    assert.notEqual(result.decision, 'hidden');
  }
});

test('video moderation uses the configured NSFW and violence thresholds', () => {
  assert.equal(VIDEO_MODERATION_THRESHOLDS.nsfwHidden, 0.70);
  assert.equal(VIDEO_MODERATION_THRESHOLDS.violenceReject, 0.80);
  assert.equal(VIDEO_MODERATION_THRESHOLDS.safeMin, 0.70);
});

test('video violence must be above 0.80 and NSFW must be above 0.70 for automatic restrictions', async () => {
  const violenceAtThreshold = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.1, nsfw: 0.1, violence: 0.8 } }),
  });
  assert.notEqual(violenceAtThreshold.decision, 'rejected_hold');

  const lowSafe = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.01, nsfw: 0.49, violence: 0.50 } }),
  });
  assert.equal(lowSafe.decision, 'pending_review');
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

  let calls = 0;
  const partial = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => {
      calls += 1;
      if (calls === 1) return { scores: { safe: 0.8, nsfw: 0.1, violence: 0.1 } };
      throw new Error('second frame timeout');
    },
  });
  assert.equal(partial.decision, 'pending_review');
  assert.equal(partial.frames.length, 1);
  assert.equal(partial.summary.max_nsfw, 0.1);
  assert.equal(partial.summary.max_violence, 0.1);
  assert.equal(partial.summary.min_safe, 0.8);
});
