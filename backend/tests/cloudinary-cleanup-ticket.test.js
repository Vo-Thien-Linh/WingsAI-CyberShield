import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumeCloudinaryCleanupTicket,
  createCloudinaryCleanupTicket,
  verifyCloudinaryCleanupTicket,
} from '../src/utils/cloudinaryCleanupTicket.js';

const secret = 'unit-test-secret';
const userId = 'cleanup-user';
const publicId = 'nexussocial_uploads/avatar/photo';
const imageUrl = 'https://res.cloudinary.com/demo/image/upload/v123/nexussocial_uploads/avatar/photo.png';

test('creates and verifies a one-time ticket for an owned Cloudinary upload', () => {
  const ticket = createCloudinaryCleanupTicket({ userId, publicId, secret, now: 100 });

  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl, secret, now: 101 }), publicId);
  consumeCloudinaryCleanupTicket(ticket, 102);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl, secret, now: 103 }), null);
});

test('rejects invalid ticket creation inputs', () => {
  // Explicitly clear the process secret so this unit test remains isolated
  // when the integration Vitest config loads backend/.env.test.
  assert.equal(createCloudinaryCleanupTicket({ userId, publicId, secret: '' }), null);
  assert.equal(createCloudinaryCleanupTicket({ userId: null, publicId, secret }), null);
  assert.equal(createCloudinaryCleanupTicket({ userId, publicId: 1, secret }), null);
  assert.equal(createCloudinaryCleanupTicket({ userId, publicId: 'other_folder/photo', secret }), null);
});

test('rejects tickets with missing arguments, invalid signatures, or wrong owner', () => {
  const ticket = createCloudinaryCleanupTicket({ userId, publicId, secret, now: 1000 });

  assert.equal(verifyCloudinaryCleanupTicket({ ticket: null, userId, imageUrl, secret }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl: null, secret }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket: `${ticket}extra`, userId, imageUrl, secret }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId: 'other-user', imageUrl, secret }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl, secret: 'wrong-secret' }), null);
});

test('requires a matching Cloudinary URL with a valid upload path and unexpired ticket', () => {
  const ticket = createCloudinaryCleanupTicket({ userId, publicId, secret, now: 1000 });

  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl: imageUrl.replace('photo.png', 'other.png'), secret, now: 1001 }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl: imageUrl.replace('https:', 'http:'), secret, now: 1001 }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl: imageUrl.replace('res.cloudinary.com', 'example.com'), secret, now: 1001 }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl: imageUrl.replace('/upload/', '/raw/'), secret, now: 1001 }), null);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl: imageUrl.replace('/v123/', '/no-version/'), secret, now: 1001 }), null);

  const expiredTicket = createCloudinaryCleanupTicket({ userId, publicId, secret, now: 0 });
  assert.equal(verifyCloudinaryCleanupTicket({ ticket: expiredTicket, userId, imageUrl, secret, now: 900_001 }), null);
});

test('consuming malformed or expired tickets is harmless', () => {
  assert.doesNotThrow(() => consumeCloudinaryCleanupTicket(null, 1));
  assert.doesNotThrow(() => consumeCloudinaryCleanupTicket('not-a-ticket', 1));

  const ticket = createCloudinaryCleanupTicket({ userId, publicId, secret, now: 10 });
  consumeCloudinaryCleanupTicket(ticket, 900_020);
  assert.equal(verifyCloudinaryCleanupTicket({ ticket, userId, imageUrl, secret, now: 900_021 }), null);
});
