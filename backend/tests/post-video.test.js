import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIDEO_MODERATION_THRESHOLDS,
  buildCloudinaryFrameUrl,
  moderateVideoFrames,
  sampleVideoTimestamps,
  validateVideoMetadata,
} from '../src/services/videoModerationService.js';
import { createPostService } from '../src/services/postService.js';

function frameScores(violence, nsfw) {
  return { safe: 1 - violence - nsfw, nsfw, violence };
}

function moderateTestFrames(frames, imageModerationClient = async (_url, index) => ({ scores: frames[index] })) {
  let index = 0;
  return moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: frames.length / 2,
    imageModerationClient: async (url) => imageModerationClient(url, index++),
  });
}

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

test('video moderation auto-approves valid frames when violence and NSFW stay below their thresholds', async () => {
  const lowSafe = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.4, nsfw: 0.3, violence: 0.3 } }),
  });
  assert.equal(lowSafe.decision, 'safe');

  const safe = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.8, nsfw: 0.1, violence: 0.1 } }),
  });
  assert.equal(safe.decision, 'safe');
});

test('video NSFW at or above 0.75 is hidden while values below 0.75 are auto-approved', async () => {
  const hidden = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.1, nsfw: 0.75, violence: 0.15 } }),
  });
  assert.equal(hidden.decision, 'hidden');
  assert.equal(hidden.label, 'nsfw');

  for (const nsfw of [0.7499, 0.70, 0.69]) {
    const result = await moderateVideoFrames({
      videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
      durationSeconds: 1,
      imageModerationClient: async () => ({ scores: { safe: 1 - nsfw - (0.1 + (0.75 - nsfw)), nsfw, violence: 0.1 + (0.75 - nsfw) } }),
    });
    assert.notEqual(result.decision, 'hidden');
  }
});

test('video moderation uses the configured NSFW and violence thresholds', () => {
  assert.equal(VIDEO_MODERATION_THRESHOLDS.nsfwHidden, 0.75);
  assert.equal(VIDEO_MODERATION_THRESHOLDS.nsfwAutoApprove, 0.75);
  assert.equal(VIDEO_MODERATION_THRESHOLDS.violenceReject, 0.80);
  assert.equal(VIDEO_MODERATION_THRESHOLDS.violenceAutoApprove, 0.80);
});

test('video violence at or above 0.80 is rejected and low safe does not block approval', async () => {
  const violenceAtThreshold = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.1, nsfw: 0.1, violence: 0.8 } }),
  });
  assert.equal(violenceAtThreshold.decision, 'rejected_hold');

  const lowSafe = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 1,
    imageModerationClient: async () => ({ scores: { safe: 0.01, nsfw: 0.49, violence: 0.50 } }),
  });
  assert.equal(lowSafe.decision, 'safe');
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

test('VIDEO-SEC-01: all low-risk frames are auto-approved', async () => {
  const result = await moderateTestFrames([
    frameScores(0.10, 0.10),
    frameScores(0.20, 0.20),
    frameScores(0.30, 0.30),
  ]);
  assert.equal(result.decision, 'safe');
});

test('VIDEO-SEC-02: risk scores below both thresholds are auto-approved', async () => {
  const result = await moderateTestFrames([frameScores(0.79, 0.10), frameScores(0.10, 0.74)]);
  assert.equal(result.decision, 'safe');
});

test('VIDEO-SEC-03: scores just below each threshold are auto-approved', async () => {
  const result = await moderateTestFrames([frameScores(0.7999, 0.10), frameScores(0.10, 0.7499)]);
  assert.equal(result.decision, 'safe');
});

test('VIDEO-SEC-04: violence at the threshold is not auto-approved', async () => {
  const result = await moderateTestFrames([frameScores(0.80, 0.10)]);
  assert.equal(result.decision, 'rejected_hold');
});

test('VIDEO-SEC-05: NSFW at the threshold is not auto-approved', async () => {
  const result = await moderateTestFrames([frameScores(0.10, 0.75)]);
  assert.equal(result.decision, 'hidden');
});

test('VIDEO-SEC-06: violence above the threshold is not auto-approved', async () => {
  const result = await moderateTestFrames([frameScores(0.81, 0.10)]);
  assert.equal(result.decision, 'rejected_hold');
});

test('VIDEO-SEC-07: NSFW above the threshold is not auto-approved', async () => {
  const result = await moderateTestFrames([frameScores(0.10, 0.76)]);
  assert.equal(result.decision, 'hidden');
});

test('VIDEO-SEC-08: one violent frame blocks an otherwise safe video', async () => {
  const result = await moderateTestFrames([frameScores(0.10, 0.10), frameScores(0.90, 0.05), frameScores(0.10, 0.10)]);
  assert.equal(result.decision, 'rejected_hold');
});

test('VIDEO-SEC-09: one NSFW frame blocks an otherwise safe video', async () => {
  const result = await moderateTestFrames([frameScores(0.10, 0.10), frameScores(0.10, 0.80), frameScores(0.10, 0.10)]);
  assert.equal(result.decision, 'hidden');
});

test('VIDEO-SEC-10: multiple frames remain approved when both maxima stay below thresholds', async () => {
  const result = await moderateTestFrames([frameScores(0.79, 0.10), frameScores(0.78, 0.10)]);
  assert.equal(result.decision, 'safe');
  assert.equal(result.summary.max_violence, 0.79);
});

test('VIDEO-SEC-11: an empty frame set fails closed', async () => {
  const result = await moderateVideoFrames({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    durationSeconds: 0,
    imageModerationClient: async () => ({ scores: frameScores(0.1, 0.1) }),
  });
  assert.equal(result.decision, 'pending_review');
  assert.equal(result.failed, true);
});

test('VIDEO-SEC-12: a missing violence score fails closed', async () => {
  const result = await moderateTestFrames([{ safe: 0.5, nsfw: 0.5 }]);
  assert.equal(result.decision, 'pending_review');
});

test('VIDEO-SEC-13: a missing NSFW score fails closed', async () => {
  const result = await moderateTestFrames([{ safe: 0.5, violence: 0.5 }]);
  assert.equal(result.decision, 'pending_review');
});

test('VIDEO-SEC-14: inference failure fails closed', async () => {
  const result = await moderateTestFrames([frameScores(0.1, 0.1)], async () => { throw new Error('inference timeout'); });
  assert.equal(result.decision, 'pending_review');
  assert.equal(result.failed, true);
});

test('VIDEO-SEC-15: out-of-range scores fail closed', async () => {
  const result = await moderateTestFrames([{ safe: -0.1, nsfw: 0.2, violence: 0.9 }]);
  assert.equal(result.decision, 'pending_review');
  assert.equal(result.failed, true);
});

test('VIDEO-SEC-16: exact boundary values never auto-approve', async () => {
  const violence = await moderateTestFrames([frameScores(0.8001, 0.1)]);
  const nsfw = await moderateTestFrames([frameScores(0.1, 0.7501)]);
  assert.notEqual(violence.decision, 'safe');
  assert.notEqual(nsfw.decision, 'safe');
});

test('VIDEO-SEC-17: complete valid frames produce no admin-review decision', async () => {
  const result = await moderateTestFrames([frameScores(0.20, 0.20), frameScores(0.30, 0.30)]);
  assert.equal(result.decision, 'safe');
  assert.equal(result.summary.auto_approved, true);
  assert.equal(result.framesChecked, 2);
});

test('VIDEO-SEC-18: low safe score alone does not penalize an otherwise low-risk video', async () => {
  let saved;
  const service = createPostService({
    postRepository: {
      async createPost(input) { saved = input; return { id: 'post-safe', ...input }; },
    },
    moderationHook: { async afterPostCreated() {} },
    imageModerationClient: async () => ({ scores: frameScores(0.20, 0.20) }),
  });
  const post = await service.createPost({
    user: { id: 'author-1' },
    content: 'safe video',
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    videoDurationSeconds: 1,
  });
  assert.equal(post.id, 'post-safe');
  assert.equal(saved.videoModeration.decision, 'safe');
});

test('VIDEO-SEC-19: an incomplete frame sequence fails closed', async () => {
  let calls = 0;
  const result = await moderateTestFrames([frameScores(0.1, 0.1), frameScores(0.1, 0.1)], async (_url) => {
    calls += 1;
    if (calls === 2) throw new Error('frame not ready');
    return { scores: frameScores(0.1, 0.1) };
  });
  assert.equal(result.decision, 'pending_review');
  assert.equal(result.framesChecked, undefined);
  assert.equal(result.summary.processed_frames, 1);
});

test('VIDEO-SEC-20: independent text moderation still applies to a low-risk video', async () => {
  const service = createPostService({
    postRepository: { async createPost(input) { return { id: 'post-text-violation', ...input }; } },
    moderationHook: { async afterPostCreated() {} },
    imageModerationClient: async () => ({ scores: frameScores(0.10, 0.10) }),
  });
  const result = await service.createPost({
    user: { id: 'author-1' },
    content: 'Tao sẽ giết mày',
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/v1/clip.mp4',
    videoDurationSeconds: 1,
  });
  assert.equal(result.nudge, true);
  assert.equal(result.warningType, 'violence');
});
