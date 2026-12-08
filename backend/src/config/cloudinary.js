import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import dotenv from 'dotenv';

dotenv.config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'nexussocial_uploads',
    allowed_formats: ['jpg', 'png', 'jpeg', 'webp', 'gif'],
    transformation: [{ width: 1920, height: 1920, crop: 'limit', quality: 'auto' }],
  },
});

export const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

const videoStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'nexussocial_videos',
    resource_type: 'video',
    allowed_formats: ['mp4', 'mov', 'webm', 'm4v'],
  },
});

export const uploadVideo = multer({
  storage: videoStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
    if (allowed.includes(file.mimetype)) return cb(null, true);
    const error = new Error('Chỉ chấp nhận video MP4, WebM, MOV hoặc M4V!');
    error.statusCode = 400;
    return cb(error, false);
  },
});

const storyStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: async (req, file) => {
    const isVideo = file.mimetype && file.mimetype.startsWith('video/');
    if (isVideo) {
      return {
        folder: 'nexussocial_stories',
        resource_type: 'video',
        allowed_formats: ['mp4', 'mov', 'webm', 'm4v'],
      };
    }
    return {
      folder: 'nexussocial_stories',
      resource_type: 'image',
      allowed_formats: ['jpg', 'png', 'jpeg', 'webp', 'gif'],
      transformation: [{ width: 1080, height: 1920, crop: 'limit', quality: 'auto' }],
    };
  },
});

export const uploadStoryMedia = multer({
  storage: storyStorage,
  limits: { fileSize: 60 * 1024 * 1024 }, // 60MB max cho video tối đa 60s
  fileFilter: (req, file, cb) => {
    const allowedVideos = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
    if (file.mimetype && (file.mimetype.startsWith('image/') || allowedVideos.includes(file.mimetype))) {
      cb(null, true);
    } else {
      const error = new Error('Chỉ chấp nhận file định dạng hình ảnh hoặc video!');
      error.statusCode = 400;
      cb(error, false);
    }
  },
});

export default cloudinary;

