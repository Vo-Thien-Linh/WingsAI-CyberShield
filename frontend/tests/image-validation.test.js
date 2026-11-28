import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { validateImageFile, MAX_IMAGE_SIZE_BYTES } from '../src/utils/imageLogic.js';

describe('Image File Validation (size & MIME type)', () => {
  // From image-supported-size.test.js
  test('accept supported image within size limit', () => {
    const result = validateImageFile({
      name: 'photo.webp',
      type: 'image/webp',
      size: 1024,
    });

    assert.deepEqual(result, { valid: true, message: '' });
  });

  // From image-large-size.test.js
  test('reject image larger than size limit', () => {
    const result = validateImageFile({
      name: 'photo.jpg',
      type: 'image/jpeg',
      size: MAX_IMAGE_SIZE_BYTES + 1,
    });

    assert.equal(result.valid, false);
    assert.equal(result.message, 'Ảnh không được vượt quá 10MB');
  });

  // From image-unsupported-type.test.js
  test('reject image with unsupported file type', () => {
    const result = validateImageFile({
      name: 'document.pdf',
      type: 'application/pdf',
      size: 1024,
    });

    assert.equal(result.valid, false);
    assert.equal(result.message, 'Chỉ hỗ trợ ảnh JPG, PNG, WEBP hoặc GIF');
  });
});
