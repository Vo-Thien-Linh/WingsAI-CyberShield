import { describe, expect, it, vi } from 'vitest';
import {
  buildPostContentFingerprint,
  computeFeedRankScore,
  createPostGuardStore,
  decodeFeedCursor,
  encodeFeedCursor,
  normalizeIdempotencyKey,
  paginateAndRankPosts,
} from '../../src/utils/postGroup3Guards.js';
import { realtimeService } from '../../src/services/realtimeService.js';
import { createPostsController } from '../../../services/post-service/src/controllers/postsController.js';
import { createPostRepository } from '../../../services/post-service/src/repositories/postRepository.js';

describe('postGroup3Guards helpers (Idempotency, Rate Limit, Anti-Spam, Cursor & Ranking)', () => {
  it('validates Idempotency-Key and computes normalized content fingerprints', () => {
    expect(normalizeIdempotencyKey(null)).toBeNull();
    expect(normalizeIdempotencyKey('   ')).toBeNull();
    expect(() => normalizeIdempotencyKey('short')).toThrow(/độ dài/i);
    expect(() => normalizeIdempotencyKey('a'.repeat(130))).toThrow(/độ dài/i);
    expect(() => normalizeIdempotencyKey('bad key with space!')).toThrow(/chỉ được chứa/i);
    expect(normalizeIdempotencyKey('  wings-post-12345678  ')).toBe('wings-post-12345678');

    const fp1 = buildPostContentFingerprint({ content: '  Xin   chào  WINGS ', imageUrl: '/a.jpg' });
    const fp2 = buildPostContentFingerprint({ content: 'xin chào wings', imageUrls: ['/a.jpg'] });
    const fp3 = buildPostContentFingerprint({ content: 'xin chào wings', poll: { question: 'Q?', options: ['A', 'B'] } });
    expect(fp1).toBe(fp2);
    expect(fp1).not.toBe(fp3);
  });

  it('enforces idempotency lifecycle, TTL expiry, sliding rate limit & duplicate spam window', () => {
    let now = 1_000_000;
    const store = createPostGuardStore({
      maxPostsPerWindow: 2,
      rateLimitWindowMs: 60_000,
      duplicateWindowMs: 30_000,
      idempotencyTtlMs: 120_000,
      clock: () => now,
    });

    expect(store.beginIdempotentRequest(null, 'key-12345678')).toEqual({ state: 'none' });
    expect(store.beginIdempotentRequest('u1', 'key-12345678')).toEqual({ state: 'acquired' });
    expect(store.beginIdempotentRequest('u1', 'key-12345678')).toEqual({ state: 'in_flight' });

    store.completeIdempotentRequest('u1', 'key-12345678', { success: true, data: { id: '1' } });
    expect(store.beginIdempotentRequest('u1', 'key-12345678')).toEqual({
      state: 'replay',
      response: { success: true, data: { id: '1' } },
    });

    // Pending release works cleanly
    expect(store.beginIdempotentRequest('u1', 'key-pending1')).toEqual({ state: 'acquired' });
    store.releaseIdempotentRequest('u1', 'key-pending1');
    expect(store.beginIdempotentRequest('u1', 'key-pending1')).toEqual({ state: 'acquired' });

    // After TTL expires, key can be re-acquired
    now += 130_000;
    expect(store.beginIdempotentRequest('u1', 'key-12345678')).toEqual({ state: 'acquired' });

    // Duplicate content blocked within 30s
    expect(store.checkRateLimitAndDuplicate('u2', 'fp-aaa')).toEqual({ allowed: true });
    store.recordSuccessfulPost('u2', 'fp-aaa');
    expect(store.checkRateLimitAndDuplicate('u2', 'fp-aaa')).toMatchObject({
      allowed: false,
      reason: 'duplicate_spam',
      statusCode: 429,
    });

    // Different content allowed up to maxPostsPerWindow (2), then 3rd is rate limited
    expect(store.checkRateLimitAndDuplicate('u2', 'fp-bbb')).toEqual({ allowed: true });
    store.recordSuccessfulPost('u2', 'fp-bbb');
    expect(store.checkRateLimitAndDuplicate('u2', 'fp-ccc')).toMatchObject({
      allowed: false,
      reason: 'rate_limit',
      statusCode: 429,
    });

    // After window elapses, user can post again
    now += 61_000;
    expect(store.checkRateLimitAndDuplicate('u2', 'fp-ccc')).toEqual({ allowed: true });
    store.reset();
  });

  it('ranks posts by recency + engagement + author trust score and paginates cleanly with cursors', () => {
    const nowMs = new Date('2026-12-28T12:00:00.000Z').getTime();
    const posts = [
      { id: 1, created_at: '2026-12-28T10:00:00.000Z', likes_count: 1, comments_count: 0, shares_count: 0, author_trust_score: 40 },
      { id: 2, created_at: '2026-12-28T11:30:00.000Z', likes_count: 25, comments_count: 10, shares_count: 5, author_trust_score: 100 },
      { id: 3, created_at: '2026-12-28T11:55:00.000Z', likes_count: 0, comments_count: 0, shares_count: 0, author_trust_score: 80 },
    ];

    expect(computeFeedRankScore(posts[1], nowMs)).toBeGreaterThan(computeFeedRankScore(posts[0], nowMs));

    // Latest order + cursor pagination (limit 2 -> page 1: [3, 2], page 2: [1])
    const page1 = paginateAndRankPosts(posts, { sort: 'latest', limit: 2, nowMs });
    expect(page1.items.map((p) => p.id)).toEqual([3, 2]);
    expect(page1.pagination.hasMore).toBe(true);
    expect(page1.pagination.nextCursor).toBeTruthy();

    const page2 = paginateAndRankPosts(posts, { sort: 'latest', limit: 2, cursor: page1.pagination.nextCursor, nowMs });
    expect(page2.items.map((p) => p.id)).toEqual([1]);
    expect(page2.pagination.hasMore).toBe(false);
    expect(page2.pagination.nextCursor).toBeNull();

    // Ranked order puts viral high-trust post #2 first
    const ranked1 = paginateAndRankPosts(posts, { sort: 'ranked', limit: 2, nowMs });
    expect(ranked1.items[0].id).toBe(2);
    expect(ranked1.pagination.sort).toBe('ranked');
    const ranked2 = paginateAndRankPosts(posts, { sort: 'ranked', limit: 2, cursor: ranked1.pagination.nextCursor, nowMs });
    expect(ranked2.items).toHaveLength(1);

    // Fallback when cursor item was deleted from feed
    const deletedCursor = encodeFeedCursor({ createdAt: '2026-12-28T11:40:00.000Z', id: '999', sort: 'latest' });
    const afterDeleted = paginateAndRankPosts(posts, { sort: 'latest', cursor: deletedCursor, nowMs });
    expect(afterDeleted.items.map((p) => p.id)).toEqual([2, 1]);

    const rankedDeletedCursor = encodeFeedCursor({ createdAt: '2026-12-28T11:40:00.000Z', id: '999', score: 120, sort: 'ranked' });
    expect(paginateAndRankPosts(posts, { sort: 'ranked', cursor: rankedDeletedCursor, nowMs }).items.length).toBeGreaterThan(0);

    // Invalid cursor rejected with 400
    expect(decodeFeedCursor('')).toBeNull();
    expect(decodeFeedCursor('not-valid-base64!!!')).toBeNull();
    expect(() => paginateAndRankPosts(posts, { cursor: 'not-valid-base64!!!' })).toThrow(/cursor/i);

    // Edge tie-breakers & empty/non-array inputs
    expect(paginateAndRankPosts(null)).toEqual({
      items: [],
      pagination: { sort: 'latest', limit: null, hasMore: false, nextCursor: null },
    });
    expect(computeFeedRankScore({}, nowMs)).toBeGreaterThan(0);
    const sameTime = [
      { id: 'post-1', createdAtIso: '2026-12-28T10:00:00.000Z', totalReactions: 0, commentsCount: 0, sharesCount: 0, author: { trustScore: 80 } },
      { id: 'post-2', createdAtIso: '2026-12-28T10:00:00.000Z', totalReactions: 0, commentsCount: 0, sharesCount: 0, author: { trustScore: 80 } },
    ];
    expect(paginateAndRankPosts(sameTime, { sort: 'latest', nowMs }).items.map((p) => p.id)).toEqual(['post-2', 'post-1']);
    expect(paginateAndRankPosts(sameTime, { sort: 'ranked', nowMs }).items.map((p) => p.id)).toEqual(['post-2', 'post-1']);
    const sameScoreDiffTime = [
      { id: 10, created_at: '2026-12-28T10:00:00.000Z', likes_count: 0, author_trust_score: 100 },
      { id: 11, created_at: '2026-12-28T10:00:00.000Z', likes_count: 0, author_trust_score: 100 },
    ];
    expect(paginateAndRankPosts(sameScoreDiffTime, { sort: 'ranked', nowMs }).items[0].id).toBe(11);
    expect(buildPostContentFingerprint({ videoUrl: '/v.mp4', poll: { options: [{ text: 'Opt1' }] } })).toHaveLength(64);
  });
});

describe('Group 3 controller & repository integration unit tests', () => {
  it('postsController enforces Idempotency-Key replay, 409 in-flight, 429 anti-spam/rate-limit, and cursor listPosts', async () => {
    const broadcastSpy = vi.spyOn(realtimeService, 'broadcast').mockImplementation(() => {});
    const makeRes = () => {
      const headers = {};
      const res = { statusCode: 200, body: null, headers };
      res.setHeader = (k, v) => { headers[k] = v; };
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (payload) => { res.body = payload; return res; };
      return res;
    };

    let createdSeq = 0;
    const postService = {
      createPost: vi.fn(async ({ content }) => ({
        id: ++createdSeq,
        author_id: 'u-1',
        content,
        privacy: 'public',
        ai_status: 'approved',
        created_at: new Date().toISOString(),
      })),
      listVisiblePosts: vi.fn().mockResolvedValue([
        { id: 1, author_id: 'u-1', content: 'Old', likes_count: 0, author_trust_score: 50, created_at: '2026-12-28T09:00:00.000Z' },
        { id: 2, author_id: 'u-1', content: 'Hot', likes_count: 40, comments_count: 10, author_trust_score: 100, created_at: '2026-12-28T10:00:00.000Z' },
        { id: 3, author_id: 'u-1', content: 'New', likes_count: 0, author_trust_score: 80, created_at: '2026-12-28T11:00:00.000Z' },
      ]),
    };

    const postRepository = {
      findIdempotencyRecord: vi.fn().mockResolvedValue(null),
      saveIdempotencyRecord: vi.fn().mockResolvedValue(true),
    };

    const guardStore = createPostGuardStore({ maxPostsPerWindow: 2, duplicateWindowMs: 30_000 });
    const controller = createPostsController({ postService, postRepository, guardStore });

    try {
      // 1. Idempotency-Key: first call creates (201), second call replays (200) without calling postService again
      const res1 = makeRes();
      await controller.createPost(
        { user: { id: 'u-1' }, headers: { 'idempotency-key': 'idem-key-0001' }, body: { content: 'Bài đăng đầu tiên' } },
        res1,
        vi.fn()
      );
      expect(res1.statusCode).toBe(201);
      expect(postRepository.saveIdempotencyRecord).toHaveBeenCalledOnce();

      const resReplay = makeRes();
      await controller.createPost(
        { user: { id: 'u-1' }, headers: { 'idempotency-key': 'idem-key-0001' }, body: { content: 'Bài đăng đầu tiên' } },
        resReplay,
        vi.fn()
      );
      expect(resReplay.statusCode).toBe(200);
      expect(resReplay.body.idempotentReplay).toBe(true);
      expect(resReplay.headers['X-Idempotent-Replay']).toBe('true');
      expect(postService.createPost).toHaveBeenCalledTimes(1);

      // 2. Duplicate content spam without same Idempotency-Key -> 429
      const resDup = makeRes();
      await controller.createPost(
        { user: { id: 'u-1' }, headers: {}, body: { content: 'Bài đăng đầu tiên' } },
        resDup,
        vi.fn()
      );
      expect(resDup.statusCode).toBe(429);
      expect(resDup.body.reason).toBe('duplicate_spam');
      expect(resDup.headers['Retry-After']).toBeTruthy();

      // 3. Second unique post passes, 3rd hits rate limit (maxPostsPerWindow = 2) -> 429
      const res2 = makeRes();
      await controller.createPost({ user: { id: 'u-1' }, headers: {}, body: { content: 'Bài thứ hai khác biệt' } }, res2, vi.fn());
      expect(res2.statusCode).toBe(201);

      const resRate = makeRes();
      await controller.createPost({ user: { id: 'u-1' }, headers: {}, body: { content: 'Bài thứ ba vượt giới hạn' } }, resRate, vi.fn());
      expect(resRate.statusCode).toBe(429);
      expect(resRate.body.reason).toBe('rate_limit');

      // 4. Persisted DB idempotency record replays cleanly on fresh memory store
      const freshController = createPostsController({
        postService,
        postRepository: {
          findIdempotencyRecord: vi.fn().mockResolvedValue({ success: true, data: { id: '99' } }),
          saveIdempotencyRecord: vi.fn(),
        },
      });
      const resDbReplay = makeRes();
      await freshController.createPost(
        { user: { id: 'u-2' }, headers: { 'idempotency-key': 'idem-db-00001' }, body: { content: 'Hi' } },
        resDbReplay,
        vi.fn()
      );
      expect(resDbReplay.statusCode).toBe(200);
      expect(resDbReplay.body.idempotentReplay).toBe(true);

      // 5. listPosts: legacy call (no query) vs cursor & ranked call
      const resLegacy = makeRes();
      await controller.listPosts({ user: { id: 'u-1' }, query: {} }, resLegacy, vi.fn());
      expect(resLegacy.body.data).toHaveLength(3);
      expect(resLegacy.body.pagination).toBeUndefined();

      const resRanked = makeRes();
      await controller.listPosts({ user: { id: 'u-1' }, query: { sort: 'ranked', limit: '2' } }, resRanked, vi.fn());
      expect(resRanked.body.data).toHaveLength(2);
      expect(resRanked.body.data[0].id).toBe('2');
      expect(resRanked.body.pagination.hasMore).toBe(true);
      expect(resRanked.body.pagination.nextCursor).toBeTruthy();
    } finally {
      broadcastSpy.mockRestore();
    }
  });

  it('postRepository executes Group 3 idempotency persistence methods cleanly', async () => {
    const query = vi.fn(async (sql) => {
      if (sql.includes('SELECT response_payload')) {
        return { rows: [{ response_payload: { success: true, data: { id: '5' } } }] };
      }
      return { rows: [] };
    });
    const repo = createPostRepository({ pool: { query } });
    expect(await repo.findIdempotencyRecord({ userId: 'u-1', key: 'idem-key-1234' })).toEqual({ success: true, data: { id: '5' } });
    expect(await repo.saveIdempotencyRecord({ userId: 'u-1', key: 'idem-key-1234', postId: '5', responsePayload: { success: true } })).toBe(true);
    expect(await repo.findIdempotencyRecord({ userId: null, key: 'k' })).toBeNull();
  });
});
