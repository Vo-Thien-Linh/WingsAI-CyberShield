import { createCloudinaryCleanupTicket } from '../../../../backend/src/utils/cloudinaryCleanupTicket.js';
import cloudinary from '../../../../backend/src/config/cloudinary.js';

export const uploadController = {
  /**
   * POST /api/upload
   * Nhận file ảnh tải lên và trả về URL Cloudinary
   */
  async uploadImage(req, res) {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Chưa có file nào được tải lên!' });
    }

    const cleanupToken = createCloudinaryCleanupTicket({ userId: req.user?.id, publicId: req.file.filename });
    if (!cleanupToken) {
      try {
        await cloudinary.uploader.destroy(req.file.filename);
      } catch (error) {
        console.error('Không thể xóa ảnh tải lên khi không tạo được mã dọn ảnh:', error.message);
      }
      return res.status(503).json({ success: false, error: 'Không thể bảo vệ ảnh tải lên; vui lòng thử lại.' });
    }

    console.log('Đã upload ảnh thành công lên Cloudinary:', req.file.path);

    res.json({
      success: true,
      url: req.file.path,
      filename: req.file.filename,
      cleanupToken,
    });
  },

  async uploadVideo(req, res) {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Chưa có video nào được tải lên!' });
    }
    const durationSeconds = Number(req.body?.durationSeconds);
    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 120) {
      try { await cloudinary.uploader.destroy(req.file.filename, { resource_type: 'video' }); } catch {}
      return res.status(400).json({ success: false, error: 'Video bài viết phải dài hơn 0 và không quá 120 giây.' });
    }
    const width = req.body?.width == null ? null : Number(req.body.width);
    const height = req.body?.height == null ? null : Number(req.body.height);
    return res.json({
      success: true,
      url: req.file.path,
      thumbnailUrl: req.file.path ? req.file.path.replace('/video/upload/', '/video/upload/so_0,w_720,c_limit,f_jpg/') : null,
      filename: req.file.filename,
      mediaType: 'video',
      mimetype: req.file.mimetype,
      size: req.file.size,
      durationSeconds,
      width: Number.isFinite(width) ? width : null,
      height: Number.isFinite(height) ? height : null,
      processingStatus: 'pending_review',
    });
  },

  /**
   * POST /api/upload/story-media
   * Nhận file ảnh hoặc video ngắn tải lên cho Tin và trả về URL
   */
  uploadStoryMedia(req, res) {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'Chưa có file nào được tải lên!' });
    }

    const isVideo = req.file.mimetype ? req.file.mimetype.startsWith('video/') : false;
    const durationSeconds = isVideo ? Number(req.body?.durationSeconds) : null;
    if (isVideo && (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 60)) {
      return res.status(400).json({ success: false, error: 'Video Tin phải dài hơn 0 và không quá 60 giây.' });
    }
    console.log(`Đã upload ${isVideo ? 'video' : 'ảnh'} Story thành công lên Cloudinary:`, req.file.path);

    res.json({
      success: true,
      url: req.file.path,
      filename: req.file.filename,
      mediaType: isVideo ? 'video' : 'image',
      mimetype: req.file.mimetype,
      size: req.file.size,
      thumbnailUrl: isVideo && req.file.path ? req.file.path.replace('/video/upload/', '/video/upload/so_0,w_720,c_limit,f_jpg/') : null,
      durationSeconds,
      width: req.body?.width == null ? null : Number(req.body.width),
      height: req.body?.height == null ? null : Number(req.body.height),
      processingStatus: isVideo ? 'pending_review' : null,
    });
  },
};

