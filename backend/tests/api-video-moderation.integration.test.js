import { afterEach, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { Writable } from 'node:stream';
import { vi } from 'vitest';
import cloudinary from '../src/config/cloudinary.js';
import { pool, resetDb, USERS } from './helpers/testDb.js';
import { authHeader } from './helpers/authHelper.js';
import { createTestApp, mockExternalAiServices } from './helpers/createTestApp.js';

const VIDEO_URL = 'https://res.cloudinary.com/wings-test/video/upload/v1/integration.mp4';
const scenarios = [
  { name: 'safe', scores: { safe: 0.99, nsfw: 0.005, violence: 0.005 }, expected: 'safe', status: 201 },
  { name: 'nsfw', scores: { safe: 0.15, nsfw: 0.8, violence: 0.05 }, expected: 'hidden', status: 201 },
  { name: 'violence', scores: { safe: 0.05, nsfw: 0.05, violence: 0.9 }, expected: 'rejected_hold', status: 422 },
  { name: 'below-risk-thresholds auto-approved', scores: { safe: 0.6, nsfw: 0.25, violence: 0.15 }, expected: 'safe', status: 201 },
  { name: 'invalid inference scores', scores: { safe: 4, nsfw: -2, violence: 0 }, expected: 'pending_review', status: 201 },
];

describe('Video moderation integrates REST, sampled frame inference and PostgreSQL persistence', () => {
  const app = createTestApp();
  let restoreAi;
  beforeEach(async () => {
    await resetDb();
    // Cloudinary is an external boundary. HTTP routing, multipart parsing,
    // authentication, business logic and PostgreSQL remain real.
    vi.spyOn(cloudinary.uploader, 'upload_stream').mockImplementation((_options, callback) => new Writable({
      write(_chunk, _encoding, done) { done(); },
      final(done) { callback(null, { secure_url: VIDEO_URL, bytes: 16, public_id: 'integration/test-asset' }); done(); },
    }));
    vi.spyOn(cloudinary.uploader, 'destroy').mockResolvedValue({ result: 'ok' });
  });
  afterEach(() => { restoreAi?.(); restoreAi = undefined; vi.restoreAllMocks(); });

  for (const scenario of scenarios) {
    test(`post video: ${scenario.name} result is persisted or rejected atomically`, async () => {
      restoreAi = mockExternalAiServices({ imageModeration: { scores: scenario.scores } });
      const res = await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({
        content: 'Video cho kiểm thử tích hợp', videoUrl: VIDEO_URL,
        videoDurationSeconds: 1, videoWidth: 640, videoHeight: 360, videoThumbnailUrl: '/thumbnail.jpg', privacy: 'friends',
      });
      assert.equal(res.status, scenario.status, JSON.stringify(res.body));
      const stored = await pool.query('SELECT * FROM posts WHERE author_id = $1 AND video_url = $2', [USERS.regular.id, VIDEO_URL]);
      if (scenario.status === 422) {
        assert.equal(res.body.code, 'CONTENT_VIOLATION');
        assert.equal(stored.rowCount, 0, 'Rejected videos must not be stored as published posts');
      } else {
        assert.equal(stored.rowCount, 1);
        assert.equal(stored.rows[0].media_type, 'video');
        assert.equal(stored.rows[0].video_moderation_status, scenario.expected);
        assert.equal(Number(stored.rows[0].video_duration_seconds), 1);
        assert.equal(res.body.data.video.moderationStatus, scenario.expected);
        assert.equal(stored.rows[0].video_moderation_summary.processed_frames, scenario.name === 'invalid inference scores' ? 0 : 2);
      }
    });
  }

  for (const scenario of scenarios) {
    test(`story video: ${scenario.name} result is persisted or rejected atomically`, async () => {
      restoreAi = mockExternalAiServices({ imageModeration: { scores: scenario.scores } });
      const res = await request(app).post('/api/stories').set('Authorization', authHeader('user')).send({
        storyType: 'video', mediaUrl: VIDEO_URL, videoDurationSeconds: 1,
        videoWidth: 640, videoHeight: 360, videoThumbnailUrl: '/thumbnail.jpg',
      });
      assert.equal(res.status, scenario.status, JSON.stringify(res.body));
      const stored = await pool.query('SELECT * FROM stories WHERE author_id = $1 AND media_url = $2', [USERS.regular.id, VIDEO_URL]);
      if (scenario.status === 422) assert.equal(stored.rowCount, 0);
      else {
        assert.equal(stored.rowCount, 1);
        assert.equal(stored.rows[0].media_moderation_status, scenario.expected);
        assert.equal(stored.rows[0].media_processing_status, scenario.expected);
      }
    });
  }

  test('inference outage holds a video for review rather than silently approving it', async () => {
    restoreAi = mockExternalAiServices({ imageModeration: async () => { throw new Error('AI temporarily unavailable'); } });
    const res = await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: 'Video pending review', videoUrl: VIDEO_URL, videoDurationSeconds: 1 });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const stored = await pool.query('SELECT video_moderation_status FROM posts WHERE id = $1', [res.body.data.id]);
    assert.equal(stored.rows[0].video_moderation_status, 'pending_review');
  });

  for (const duration of [0, -1, 121, 'invalid']) {
    test(`invalid post video duration ${duration} is rejected before writing content`, async () => {
      const res = await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: 'Invalid video', videoUrl: VIDEO_URL, videoDurationSeconds: duration });
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.equal((await pool.query('SELECT id FROM posts WHERE video_url = $1', [VIDEO_URL])).rowCount, 0);
    });
  }

  test('a post cannot attach both an image and a video', async () => {
    const res = await request(app).post('/api/posts').set('Authorization', authHeader('user')).send({ content: 'Ambiguous media', imageUrl: '/image.png', videoUrl: VIDEO_URL, videoDurationSeconds: 1 });
    assert.equal(res.status, 400);
    assert.match(res.body.message, /tối đa 5 ảnh hoặc một video|một ảnh hoặc một video/);
  });

  test('story type, missing media and video duration boundaries fail before persistence', async () => {
    const invalidStories = [
      { storyType: 'unsupported', textContent: 'Text' },
      { storyType: 'image' },
      { storyType: 'video' },
      { storyType: 'video', mediaUrl: VIDEO_URL, videoDurationSeconds: 0 },
      { storyType: 'video', mediaUrl: VIDEO_URL, videoDurationSeconds: 61 },
      { storyType: 'video', mediaUrl: VIDEO_URL, videoDurationSeconds: 'invalid' },
    ];
    const before = await pool.query('SELECT COUNT(*) AS total FROM stories');
    for (const body of invalidStories) {
      const res = await request(app).post('/api/stories').set('Authorization', authHeader('user')).send(body);
      assert.equal(res.status, 400, JSON.stringify(res.body));
    }
    const after = await pool.query('SELECT COUNT(*) AS total FROM stories');
    assert.equal(after.rows[0].total, before.rows[0].total);
  });

  test('unsupported video uploads fail validation and invalid durations clean up the external asset', async () => {
    for (const [mime, duration] of [['text/plain', '1'], ['video/mp4', '121'], ['video/mp4', '0']]) {
      const res = await request(app).post('/api/upload/video').set('Authorization', authHeader('user'))
        .field('durationSeconds', duration).attach('video', Buffer.from('fake-video-bytes'), { filename: 'test.mp4', contentType: mime });
      assert.equal(res.status, 400, JSON.stringify(res.body));
    }
    assert.equal(cloudinary.uploader.destroy.mock.calls.length, 2);
  });

  test('multipart video and story uploads return normalized metadata and preview URLs', async () => {
    const video = await request(app).post('/api/upload/video').set('Authorization', authHeader('user'))
      .field('durationSeconds', '2').field('width', '640').field('height', '360')
      .attach('video', Buffer.from('test-video'), { filename: 'test.mp4', contentType: 'video/mp4' });
    assert.equal(video.status, 200, JSON.stringify(video.body));
    assert.equal(video.body.mediaType, 'video');
    assert.equal(video.body.width, 640);
    assert.match(video.body.thumbnailUrl, /so_0,w_720,c_limit,f_jpg/);
    for (const contentType of ['image/png', 'video/mp4']) {
      const story = await request(app).post('/api/upload/story-media').set('Authorization', authHeader('user'))
        .field('durationSeconds', '2').field('width', '640').field('height', '360')
        .attach('media', Buffer.from('test-story-media'), { filename: 'story', contentType });
      assert.equal(story.status, 200, JSON.stringify(story.body));
      assert.equal(story.body.mediaType, contentType.startsWith('video') ? 'video' : 'image');
      assert.equal(story.body.durationSeconds, contentType.startsWith('video') ? 2 : null);
    }
  });
});
