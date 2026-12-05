import { moderateImageUrl } from './imageModerationClient.js';
import { moderateVideoFrames, VIDEO_MODERATION_THRESHOLDS } from './videoModerationService.js';

/**
 * Trích xuất các snapshot frames từ Cloudinary video URL để quét kiểm duyệt
 * @param {string} videoUrl 
 * @returns {string[]} Mảng các URL khung hình JPEG
 */
export function extractVideoFrames(videoUrl) {
  if (!videoUrl || typeof videoUrl !== 'string') return [];
  
  if (videoUrl.includes('/video/upload/')) {
    return [
      videoUrl.replace('/video/upload/', '/video/upload/so_1,w_720,c_limit,f_jpg/'),
      videoUrl.replace('/video/upload/', '/video/upload/so_5,w_720,c_limit,f_jpg/'),
      videoUrl.replace('/video/upload/', '/video/upload/so_auto,w_720,c_limit,f_jpg/'),
    ];
  }

  // Nếu không phải Cloudinary, trả về chính URL để client kiểm duyệt xử lý hoặc fallback
  return [videoUrl];
}

/**
 * Phân tích và kiểm duyệt nội dung Media của Tin (Hình ảnh hoặc Video)
 * @param {Object} params
 * @param {string} params.mediaUrl - Đường dẫn hình ảnh hoặc video
 * @param {'text'|'image'|'video'} params.storyType - Loại tin
 * @param {Function} [params.imageModerationClient] - Hàm gọi API kiểm duyệt ảnh
 * @returns {Promise<Object|null>} Kết quả kiểm duyệt hài hòa
 */
export async function moderateStoryMedia({ mediaUrl, storyType, imageModerationClient = moderateImageUrl, durationSeconds }) {
  if (!mediaUrl || storyType === 'text') {
    return null;
  }

  if (storyType === 'image') {
    if (!imageModerationClient) return null;
    return await imageModerationClient(mediaUrl);
  }

  if (storyType === 'video') {
    if (durationSeconds !== undefined && durationSeconds !== null) {
      return moderateVideoFrames({
        videoUrl: mediaUrl,
        durationSeconds: Number(durationSeconds),
        imageModerationClient,
      });
    }
    if (!imageModerationClient) {
      return { decision: 'pending_review', label: 'pending_review', failed: true, scores: null };
    }

    const frameUrls = extractVideoFrames(mediaUrl);
    const frameResults = [];
    let frameFailed = false;

    for (const frameUrl of frameUrls) {
      try {
        const res = await imageModerationClient(frameUrl);
        if (res) frameResults.push(res);
      } catch (err) {
        frameFailed = true;
        console.warn(`[Video Moderation] Lỗi quét frame: ${frameUrl} - ${err.message}`);
      }
    }

    if (frameFailed || frameResults.length !== frameUrls.length) {
      return {
        decision: 'pending_review',
        label: 'pending_review',
        failed: true,
        scores: null,
        framesChecked: frameResults.length,
      };
    }

    let maxViolence = 0;
    let maxNsfw = 0;
    let minSafe = 1.0;
    let hasViolenceViolation = false;
    let hasNsfwViolation = false;
    const safeThreshold = VIDEO_MODERATION_THRESHOLDS.safeMin;

    for (const res of frameResults) {
      const scores = res.scores || res.images?.[0]?.scores || {};
      const vScore = scores.violence || 0;
      const nScore = scores.nsfw || 0;
      const sScore = scores.safe !== undefined ? scores.safe : 1.0;
      const scoreValues = [scores.safe, scores.nsfw, scores.violence].map(Number);
      if (scoreValues.some((value) => !Number.isFinite(value) || value < 0)
        || Math.abs(scoreValues.reduce((sum, value) => sum + value, 0) - 1) > 0.01) {
        return {
          decision: 'pending_review',
          label: 'pending_review',
          failed: true,
          scores: null,
          framesChecked: frameResults.length,
        };
      }

      if (vScore > maxViolence) maxViolence = vScore;
      if (nScore > maxNsfw) maxNsfw = nScore;
      if (sScore < minSafe) minSafe = sScore;

      if (vScore > VIDEO_MODERATION_THRESHOLDS.violenceReject) {
        hasViolenceViolation = true;
      }
      if (nScore > VIDEO_MODERATION_THRESHOLDS.nsfwHidden) {
        hasNsfwViolation = true;
      }
    }

    if (hasViolenceViolation) {
      return {
        decision: 'rejected_hold',
        label: 'violence',
        scores: { safe: minSafe, nsfw: maxNsfw, violence: maxViolence || 0.95 },
        thresholds: {
          violence_reject: VIDEO_MODERATION_THRESHOLDS.violenceReject,
          nsfw_hidden: VIDEO_MODERATION_THRESHOLDS.nsfwHidden,
          safe_min: safeThreshold,
        },
        framesChecked: frameResults.length,
      };
    }

    if (hasNsfwViolation) {
      return {
        decision: 'hidden',
        label: 'nsfw',
        scores: { safe: minSafe, nsfw: maxNsfw || 0.85, violence: maxViolence },
        thresholds: {
          violence_reject: VIDEO_MODERATION_THRESHOLDS.violenceReject,
          nsfw_hidden: VIDEO_MODERATION_THRESHOLDS.nsfwHidden,
          safe_min: safeThreshold,
        },
        framesChecked: frameResults.length,
      };
    }

    const decision = minSafe > safeThreshold ? 'safe' : 'pending_review';
    return {
      decision,
      label: decision,
      scores: { safe: minSafe, nsfw: maxNsfw, violence: maxViolence },
      thresholds: {
        violence_reject: VIDEO_MODERATION_THRESHOLDS.violenceReject,
        nsfw_hidden: VIDEO_MODERATION_THRESHOLDS.nsfwHidden,
        safe_min: safeThreshold,
      },
      framesChecked: frameResults.length,
    };
  }

  return null;
}

