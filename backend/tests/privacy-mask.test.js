import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasSensitiveData,
  maskEmail,
  maskPhoneNumber,
  maskSensitiveData,
} from '../src/utils/privacyMask.js';

test('PII masks reject malformed short phone numbers and malformed email addresses', () => {
  assert.equal(maskPhoneNumber('123-45'), '****');
  assert.equal(maskEmail('not-an-email'), '***@***');
  assert.equal(maskEmail('a@example.test'), 'a***@example.test');
});

test('PII masking leaves empty and non-string values safe and masks supported values', () => {
  assert.equal(maskSensitiveData(''), '');
  assert.equal(maskSensitiveData(null), '');
  assert.equal(maskSensitiveData(12345), 12345);

  const masked = maskSensitiveData('Liên hệ 0901234567 hoặc mail ana@example.test; CCCD 012345678901.');
  assert.match(masked, /090\*\*\*\*67/);
  assert.match(masked, /an\*\*\*@example\.test/);
  assert.match(masked, /0123\*\*\*\*01/);
});

test('sensitive data detection handles empty input and phone, email, card, and ID values', () => {
  assert.equal(hasSensitiveData(''), false);
  assert.equal(hasSensitiveData(null), false);
  assert.equal(hasSensitiveData('gặp nhau lúc 9 giờ'), false);
  assert.equal(hasSensitiveData('gọi 0901234567'), true);
  assert.equal(hasSensitiveData('mail ana@example.test'), true);
  assert.equal(hasSensitiveData('thẻ 4111 1111 1111 1111'), true);
  assert.equal(hasSensitiveData('CCCD 012345678901'), true);
});
