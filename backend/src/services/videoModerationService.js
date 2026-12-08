const CLOUDINARY_HOST = /(^|\.)cloudinary\.com$/i;

export const VIDEO_LIMITS = Object.freeze({
  post: Object.freeze({ maxBytes: 100 * 1024 * 1024, maxDurationSeconds: 120 }),
  story: Object.freeze({ maxBytes: 60 * 1024 * 1024, maxDurationSeconds: 60 }),
});

export const VIDEO_MIME_TYPES = Object.freeze(new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
]));

// Video auto-approval is based only on the two independent risk scores below.
// A frame at either boundary is not eligible for automatic approval.
export const VIDEO_NSFW_THRESHOLD = 0.75;
export const VIDEO_VIOLENCE_THRESHOLD = 0.80;

export const VIDEO_MODERATION_THRESHOLDS = Object.freeze({
  samplingFps: 2,
  nsfwHidden: VIDEO_NSFW_THRESHOLD,
  nsfwAutoApprove: VIDEO_NSFW_THRESHOLD,
  violenceReject: VIDEO_VIOLENCE_THRESHOLD,
  violenceAutoApprove: VIDEO_VIOLENCE_THRESHOLD,
});

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateVideoMetadata({
  mediaType = 'video',
  mimetype,
  size,
  durationSeconds,
  scope = 'post',
} = {}) {
  if (mediaType !== 'video') return { valid: false, message: 'Tệp media không phải video.' };
  if (!VIDEO_MIME_TYPES.has(String(mimetype || '').toLowerCase())) {
    return { valid: false, message: 'Chỉ hỗ trợ video MP4, WebM, MOV hoặc M4V.' };
  }
  const limits = VIDEO_LIMITS[scope] || VIDEO_LIMITS.post;
  if (!finiteNumber(size) || size <= 0 || size > limits.maxBytes) {
    return { valid: false, message: `Video không được vượt quá ${Math.round(limits.maxBytes / (1024 * 1024))}MB.` };
  }
  if (!finiteNumber(durationSeconds) || durationSeconds <= 0 || durationSeconds > limits.maxDurationSeconds) {
    return { valid: false, message: `Thời lượng video phải lớn hơn 0 và không quá ${limits.maxDurationSeconds} giây.` };
  }
  return {
    valid: true,
    durationSeconds,
    maxBytes: limits.maxBytes,
    maxDurationSeconds: limits.maxDurationSeconds,
  };
}

export function sampleVideoTimestamps(durationSeconds, fps = VIDEO_MODERATION_THRESHOLDS.samplingFps) {
  if (!finiteNumber(durationSeconds) || durationSeconds <= 0 || !finiteNumber(fps) || fps <= 0) return [];
  const frameCount = Math.ceil(durationSeconds * fps);
  return Array.from({ length: frameCount }, (_, index) => Number((index / fps).toFixed(3)))
    .filter((timestamp) => timestamp < durationSeconds);
}

function assertCloudinaryVideoUrl(videoUrl) {
  let parsed;
  try {
    parsed = new URL(videoUrl);
  } catch {
    throw new Error('URL video không hợp lệ.');
  }
  if (parsed.protocol !== 'https:' || !CLOUDINARY_HOST.test(parsed.hostname) || !parsed.pathname.includes('/video/upload/')) {
    throw new Error('Video phải được lưu trên Cloudinary.');
  }
  return parsed;
}

export function buildCloudinaryFrameUrl(videoUrl, timestamp, { width = 720 } = {}) {
  const parsed = assertCloudinaryVideoUrl(videoUrl);
  if (!finiteNumber(timestamp) || timestamp < 0) throw new Error('Timestamp video không hợp lệ.');
  const marker = `/video/upload/`;
  const index = parsed.pathname.indexOf(marker);
  const transformation = `so_${Number(timestamp.toFixed(3))},w_${width},c_limit,f_jpg`;
  parsed.pathname = `${parsed.pathname.slice(0, index + marker.length)}${transformation}/${parsed.pathname.slice(index + marker.length)}`;
  return parsed.toString();
}

export function extractVideoFrameUrls(videoUrl, durationSeconds, { fps = VIDEO_MODERATION_THRESHOLDS.samplingFps } = {}) {
  const timestamps = sampleVideoTimestamps(durationSeconds, fps);
  if (timestamps.length === 0) throw new Error('Không thể xác định thời lượng video để trích xuất frame.');
  return timestamps.map((timestamp) => ({ timestamp, url: buildCloudinaryFrameUrl(videoUrl, timestamp) }));
}

function scoresFromResult(result) {
  return result?.scores || result?.images?.[0]?.scores || null;
}

function validScores(scores) {
  if (!scores || !['safe', 'nsfw', 'violence'].every((key) => Object.hasOwn(scores, key))) return false;
  const values = ['safe', 'nsfw', 'violence'].map((key) => Number(scores[key]));
  return values.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)
    && Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) <= 0.01;
}

function moderationThresholds(thresholds = VIDEO_MODERATION_THRESHOLDS) {
  const nsfwThreshold = thresholds.nsfwAutoApprove
    ?? thresholds.nsfwHidden
    ?? thresholds.nsfwReject
    ?? VIDEO_NSFW_THRESHOLD;
  const violenceThreshold = thresholds.violenceAutoApprove
    ?? thresholds.violenceReject
    ?? VIDEO_VIOLENCE_THRESHOLD;

  // Keep both naming conventions in the stored audit snapshot. Older readers
  // use snake_case while the video service uses camelCase.
  return {
    ...thresholds,
    nsfwHidden: nsfwThreshold,
    nsfwAutoApprove: nsfwThreshold,
    nsfw_blur: nsfwThreshold,
    violenceReject: violenceThreshold,
    violenceAutoApprove: violenceThreshold,
    violence_reject: violenceThreshold,
  };
}

export function evaluateVideoFrameResults(frameResults, {
  thresholds = VIDEO_MODERATION_THRESHOLDS,
  expectedFrames = frameResults?.length,
} = {}) {
  const effectiveThresholds = moderationThresholds(thresholds);
  const frames = Array.isArray(frameResults) ? frameResults : [];
  const complete = frames.length > 0 && frames.length === expectedFrames;
  const normalized = [];

  if (!complete) {
    return {
      decision: 'pending_review',
      label: 'pending_review',
      failed: true,
      thresholds: effectiveThresholds,
      frames: normalized,
      summary: {
        sampling_fps: effectiveThresholds.samplingFps,
        total_frames: expectedFrames ?? 0,
        processed_frames: frames.length,
        moderation_status: 'pending_review',
      },
    };
  }

  for (const frame of frames) {
    const scores = scoresFromResult(frame);
    if (!validScores(scores)) {
      return {
        decision: 'pending_review',
        label: 'pending_review',
        failed: true,
        thresholds: effectiveThresholds,
        frames: normalized,
        summary: {
          sampling_fps: effectiveThresholds.samplingFps,
          total_frames: expectedFrames,
          processed_frames: normalized.length,
          moderation_status: 'pending_review',
        },
      };
    }
    normalized.push({
      timestamp: frame.timestamp,
      scores: {
        safe: Number(scores.safe),
        nsfw: Number(scores.nsfw),
        violence: Number(scores.violence),
      },
    });
  }

  const maxNsfw = Math.max(...normalized.map((item) => item.scores.nsfw));
  const maxViolence = Math.max(...normalized.map((item) => item.scores.violence));
  const minSafe = Math.min(...normalized.map((item) => item.scores.safe));
  const decision = maxViolence >= effectiveThresholds.violenceReject
    ? 'rejected_hold'
    : maxNsfw >= effectiveThresholds.nsfwHidden
      ? 'hidden'
      : 'safe';
  const label = decision === 'rejected_hold' ? 'violence' : decision === 'hidden' ? 'nsfw' : 'safe';

  return {
    decision,
    label,
    scores: { safe: minSafe, nsfw: maxNsfw, violence: maxViolence },
    thresholds: effectiveThresholds,
    frames: normalized,
    framesChecked: normalized.length,
    summary: {
      sampling_fps: effectiveThresholds.samplingFps,
      total_frames: expectedFrames,
      processed_frames: normalized.length,
      max_nsfw: maxNsfw,
      max_violence: maxViolence,
      min_safe: minSafe,
      moderation_status: decision,
      auto_approved: decision === 'safe',
    },
  };
}

export async function moderateVideoFrames({
  videoUrl,
  durationSeconds,
  imageModerationClient,
  fps = VIDEO_MODERATION_THRESHOLDS.samplingFps,
  thresholds = VIDEO_MODERATION_THRESHOLDS,
} = {}) {
  const effectiveThresholds = moderationThresholds(thresholds);
  let frames;
  try {
    frames = extractVideoFrameUrls(videoUrl, durationSeconds, { fps });
  } catch (error) {
    return {
      decision: 'pending_review',
      label: 'pending_review',
      failed: true,
      error,
      thresholds: effectiveThresholds,
      summary: { sampling_fps: fps, total_frames: 0, processed_frames: 0, moderation_status: 'pending_review' },
    };
  }
  const processed = [];

  if (typeof imageModerationClient !== 'function') {
    return {
      decision: 'pending_review',
      label: 'pending_review',
      failed: true,
      thresholds: effectiveThresholds,
      summary: { sampling_fps: fps, total_frames: frames.length, processed_frames: 0, moderation_status: 'pending_review' },
    };
  }

  for (const frame of frames) {
    try {
      const result = await imageModerationClient(frame.url);
      const scores = scoresFromResult(result);
      if (result?.failed || !validScores(scores)) throw new Error('Kết quả kiểm duyệt frame không hợp lệ.');
      processed.push({ timestamp: frame.timestamp, scores });
    } catch (error) {
      return {
        decision: 'pending_review',
        label: 'pending_review',
        failed: true,
        error,
        thresholds: effectiveThresholds,
        frames: processed,
        summary: {
          sampling_fps: fps,
          total_frames: frames.length,
          processed_frames: processed.length,
          max_nsfw: Math.max(0, ...processed.map((item) => item.scores.nsfw)),
          max_violence: Math.max(0, ...processed.map((item) => item.scores.violence)),
          min_safe: processed.length ? Math.min(...processed.map((item) => item.scores.safe)) : null,
          moderation_status: 'pending_review',
        },
      };
    }
  }

  return evaluateVideoFrameResults(processed, {
    thresholds: { ...effectiveThresholds, samplingFps: fps },
    expectedFrames: frames.length,
  });
}
