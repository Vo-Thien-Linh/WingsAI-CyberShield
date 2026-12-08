import { expect, test } from 'vitest';
import { upload, uploadVideo, uploadStoryMedia } from '../../src/config/cloudinary.js';

test.each(['video/mp4','video/webm','video/quicktime','video/x-m4v'])('post video upload accepts supported MIME %s', mimetype => {
  let result;
  uploadVideo.fileFilter({}, { mimetype }, (...args) => { result = args; });
  expect(result).toEqual([null, true]);
});
test.each(['text/plain','application/javascript','image/png',''])('post video upload rejects MIME %s as a client error', mimetype => {
  let result;
  uploadVideo.fileFilter({}, { mimetype }, (...args) => { result = args; });
  expect(result[0]).toMatchObject({ statusCode: 400 });
  expect(result[1]).toBe(false);
});
test.each(['image/png','image/jpeg','video/mp4','video/webm'])('story upload accepts MIME %s and selects the matching external resource type', async mimetype => {
  let result;
  uploadStoryMedia.fileFilter({}, { mimetype }, (...args) => { result = args; });
  expect(result).toEqual([null, true]);
  expect(await uploadStoryMedia.storage.params({}, { mimetype })).toMatchObject({ resource_type: mimetype.startsWith('video') ? 'video' : 'image' });
});
test.each(['text/plain','application/pdf',undefined])('story upload rejects MIME %s as a client error', mimetype => {
  let result;
  uploadStoryMedia.fileFilter({}, { mimetype }, (...args) => { result = args; });
  expect(result[0]).toMatchObject({ statusCode: 400 });
  expect(result[1]).toBe(false);
});
test('upload limits distinguish images, story media and post videos', () => {
  expect(upload.limits.fileSize).toBe(10 * 1024 * 1024);
  expect(uploadStoryMedia.limits.fileSize).toBe(60 * 1024 * 1024);
  expect(uploadVideo.limits.fileSize).toBe(100 * 1024 * 1024);
});
