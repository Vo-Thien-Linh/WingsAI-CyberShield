import { moderateImageUrl } from './imageModerationClient.js';
import { moderateVideoFrames } from './videoModerationService.js';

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
    // Duration is required so both Post and Story videos use the same 2 FPS
    // extraction path. Without it we cannot prove that every required frame
    // was analyzed, so the shared service fails closed to pending_review.
    return moderateVideoFrames({
      videoUrl: mediaUrl,
      durationSeconds: Number(durationSeconds),
      imageModerationClient,
    });
  }

  return null;
}

