import { describe, expect, it, vi } from 'vitest';
import {
  applyPollVote,
  extractFirstUrl,
  extractMentionUsernames,
  fetchLinkPreview,
  formatPollForViewer,
  isPrivateOrReservedIp,
  normalizeFeeling,
  normalizeLinkPreview,
  normalizeLocation,
  normalizeMentions,
  normalizePollInput,
  normalizeScheduledAt,
  parseOpenGraphHtml,
} from '../../src/utils/postComposerExtras.js';
import { createPostService } from '../../src/services/postService.js';
import { realtimeService } from '../../src/services/realtimeService.js';
import { createPostsController } from '../../../services/post-service/src/controllers/postsController.js';
import { createPostRepository } from '../../../services/post-service/src/repositories/postRepository.js';

describe('postComposerExtras helpers (Group 1)', () => {
  it('normalizes feeling and location with trimming and length caps', () => {
    expect(normalizeFeeling(null)).toBeNull();
    expect(normalizeFeeling('   ')).toBeNull();
    expect(normalizeFeeling('  😊 Vui vẻ  ')).toBe('😊 Vui vẻ');
    expect(normalizeFeeling('a'.repeat(150)).length).toBe(100);

    expect(normalizeLocation(undefined)).toBeNull();
    expect(normalizeLocation('   ')).toBeNull();
    expect(normalizeLocation('  Hà Nội  ')).toBe('Hà Nội');
    expect(normalizeLocation('b'.repeat(200)).length).toBe(150);
  });

  it('extracts and normalizes @mentions without duplicates and caps at 20', () => {
    expect(extractMentionUsernames(null)).toEqual([]);
    expect(extractMentionUsernames('Chào @Alice, (@bob.dev) và @ALICE! email test@mail.com')).toEqual(['alice', 'bob.dev']);

    const many = Array.from({ length: 25 }, (_, i) => `@user${i}`).join(' ');
    expect(extractMentionUsernames(many)).toHaveLength(20);

    expect(normalizeMentions(null)).toEqual([]);
    expect(normalizeMentions([
      null,
      { userId: '', username: '' },
      { userId: 'u-1', username: 'alice', fullName: 'Alice' },
      { userId: 'u-1', username: 'alice', fullName: 'Duplicate' },
      { userId: 'u-2', username: '@bob', name: 'Bob Tran' },
      { username: 'charlie' },
    ])).toEqual([
      { userId: 'u-1', username: 'alice', fullName: 'Alice' },
      { userId: 'u-2', username: 'bob', fullName: 'Bob Tran' },
      { username: 'charlie', fullName: 'charlie' },
    ]);
  });

  it('validates and normalizes polls, formats for viewer, and handles single/multi/expired votes', () => {
    expect(normalizePollInput(null)).toBeNull();
    expect(() => normalizePollInput('bad')).toThrow(/không hợp lệ/i);
    expect(() => normalizePollInput({ options: ['Chỉ 1'] })).toThrow(/ít nhất 2/i);
    expect(() => normalizePollInput({ options: ['Cafe', 'cafe'] })).toThrow(/ít nhất 2/i);

    const now = new Date('2026-12-28T10:00:00.000Z');
    const created = normalizePollInput({
      question: '  Trưa nay ăn gì? ',
      options: ['Phở', { text: 'Bún chả' }, 'Cơm tấm', 'Bánh mì', 'Bỏ qua thứ 5'],
      durationHours: 999,
      allowMultiple: false,
    }, now);
    expect(created.question).toBe('Trưa nay ăn gì?');
    expect(created.options).toHaveLength(4);
    // Out-of-range durationHours defaults to 24h
    expect(created.expiresAt).toBe(new Date(now.getTime() + 24 * 3600 * 1000).toISOString());

    const customHours = normalizePollInput({ options: ['A', 'B'], durationHours: 72 }, now);
    expect(customHours.expiresAt).toBe(new Date(now.getTime() + 72 * 3600 * 1000).toISOString());

    expect(formatPollForViewer(null, 'u1')).toBeNull();
    const view0 = formatPollForViewer(created, 'u1', now);
    expect(view0.totalVotes).toBe(0);
    expect(view0.myVotes).toEqual([]);
    expect(view0.isExpired).toBe(false);

    // Single-choice: vote opt_1 -> switch to opt_2 -> toggle off opt_2
    const v1 = applyPollVote(created, { userId: 'u1', optionId: 'opt_1', now });
    expect(formatPollForViewer(v1, 'u1', now).myVotes).toEqual(['opt_1']);
    expect(formatPollForViewer(v1, 'u1', now).options[0].voteCount).toBe(1);
    expect(formatPollForViewer(v1, 'u1', now).options[0].percentage).toBe(100);

    const v2 = applyPollVote(v1, { userId: 'u1', optionId: 'opt_2', now });
    expect(formatPollForViewer(v2, 'u1', now).myVotes).toEqual(['opt_2']);
    expect(formatPollForViewer(v2, 'u1', now).totalVotes).toBe(1);

    const v3 = applyPollVote(v2, { userId: 'u1', optionId: 'opt_2', now });
    expect(formatPollForViewer(v3, 'u1', now).myVotes).toEqual([]);
    expect(formatPollForViewer(v3, 'u1', now).totalVotes).toBe(0);

    // Multi-choice: add both, then remove one
    const multiPoll = normalizePollInput({ options: ['A', 'B'], allowMultiple: true }, now);
    const m1 = applyPollVote(multiPoll, { userId: 'u1', optionId: 'opt_1', now });
    const m2 = applyPollVote(m1, { userId: 'u1', optionId: 'opt_2', now });
    expect(formatPollForViewer(m2, 'u1', now).myVotes).toEqual(['opt_1', 'opt_2']);
    const m3 = applyPollVote(m2, { userId: 'u1', optionId: 'opt_1', now });
    expect(formatPollForViewer(m3, 'u1', now).myVotes).toEqual(['opt_2']);

    // Error cases
    expect(() => applyPollVote(null, { userId: 'u1', optionId: 'opt_1', now })).toThrow(/không có khảo sát/i);
    expect(() => applyPollVote(created, { userId: 'u1', optionId: 'opt_99', now })).toThrow(/không tồn tại/i);
    const afterExpiry = new Date('2027-01-10T00:00:00.000Z');
    expect(() => applyPollVote(created, { userId: 'u1', optionId: 'opt_1', now: afterExpiry })).toThrow(/kết thúc/i);
    expect(formatPollForViewer(created, 'u1', afterExpiry).isExpired).toBe(true);
  });

  it('validates scheduledAt boundaries', () => {
    const now = new Date('2026-12-28T10:00:00.000Z');
    expect(normalizeScheduledAt(null, now)).toEqual({ scheduledAt: null, publishStatus: 'published' });
    expect(() => normalizeScheduledAt('not-a-date', now)).toThrow(/không hợp lệ/i);
    expect(() => normalizeScheduledAt(new Date(now.getTime() + 10_000).toISOString(), now)).toThrow(/ít nhất 1 phút/i);
    expect(() => normalizeScheduledAt(new Date(now.getTime() + 40 * 86400_000).toISOString(), now)).toThrow(/30 ngày/i);

    const validIso = new Date(now.getTime() + 3600_000).toISOString();
    expect(normalizeScheduledAt(validIso, now)).toEqual({ scheduledAt: validIso, publishStatus: 'scheduled' });
  });

  it('detects private/reserved IPs for SSRF protection and parses OpenGraph HTML', async () => {
    expect(extractFirstUrl('')).toBeNull();
    expect(extractFirstUrl('xem https://example.com/post?a=1).')).toBe('https://example.com/post?a=1');
    expect(extractFirstUrl('ftp://example.com/file')).toBeNull();

    for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.5.1', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fc00::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', 'not-an-ip', '']) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);

    expect(normalizeLinkPreview(null)).toBeNull();
    expect(normalizeLinkPreview({ url: '' })).toBeNull();
    expect(normalizeLinkPreview({ url: 'not-a-url' })).toBeNull();
    expect(normalizeLinkPreview({ url: 'javascript:alert(1)' })).toBeNull();
    expect(normalizeLinkPreview({ url: 'https://user:pass@example.com' })).toBeNull();
    expect(normalizeLinkPreview({
      url: 'https://www.news.example.com/article',
      title: 'Tiêu đề bài báo',
      description: 'Mô tả ngắn',
      image: 'https://cdn.example.com/cover.jpg',
    })).toEqual({
      url: 'https://www.news.example.com/article',
      domain: 'news.example.com',
      title: 'Tiêu đề bài báo',
      description: 'Mô tả ngắn',
      image: 'https://cdn.example.com/cover.jpg',
    });

    const parsed = parseOpenGraphHtml(
      `<html><head>
        <meta property="og:title" content="WINGS &amp; Friends &quot;2026&quot;">
        <meta content="Mạng xã hội an toàn &#39;AI&#39;" name="description">
        <meta property="og:image" content="/og-cover.png">
        <meta property="og:site_name" content="WINGS">
      </head></html>`,
      'https://wings.example.com/blog/1'
    );
    expect(parsed.title).toBe('WINGS & Friends "2026"');
    expect(parsed.description).toBe("Mạng xã hội an toàn 'AI'");
    expect(parsed.image).toBe('https://wings.example.com/og-cover.png');
    expect(parsed.domain).toBe('WINGS');

    const titleFallback = parseOpenGraphHtml('<html><head><title>Plain &lt;Title&gt;</title></head></html>', 'https://example.com');
    expect(titleFallback.title).toBe('Plain <Title>');

    // fetchLinkPreview SSRF & fetch paths
    await expect(fetchLinkPreview('')).rejects.toMatchObject({ statusCode: 400 });
    await expect(fetchLinkPreview('not-a-url')).rejects.toMatchObject({ statusCode: 400 });
    await expect(fetchLinkPreview('ftp://example.com')).rejects.toMatchObject({ statusCode: 400 });
    await expect(fetchLinkPreview('http://localhost:5000/api')).rejects.toMatchObject({ statusCode: 400 });
    await expect(fetchLinkPreview('http://127.0.0.1/admin')).rejects.toMatchObject({ statusCode: 400 });

    const failDns = vi.fn().mockRejectedValue(new Error('ENOTFOUND'));
    await expect(fetchLinkPreview('https://unresolvable.example.com', { lookupImpl: failDns })).rejects.toMatchObject({ statusCode: 422 });

    const blockedDns = vi.fn().mockResolvedValue([{ address: '10.0.0.5' }]);
    await expect(fetchLinkPreview('https://internal.example.com', { lookupImpl: blockedDns })).rejects.toMatchObject({ statusCode: 400 });

    const emptyDns = vi.fn().mockResolvedValue([]);
    await expect(fetchLinkPreview('https://missing.example.com', { lookupImpl: emptyDns })).rejects.toMatchObject({ statusCode: 400 });

    const publicDns = vi.fn().mockResolvedValue([{ address: '93.184.216.34' }]);
    const htmlFetch = vi.fn().mockResolvedValue({
      ok: true,
      url: 'https://example.com/post',
      headers: { get: () => 'text/html; charset=utf-8' },
      text: async () => '<html><head><meta property="og:title" content="Public Page"></head></html>',
    });
    const okPreview = await fetchLinkPreview('https://example.com/post', { lookupImpl: publicDns, fetchImpl: htmlFetch });
    expect(okPreview.title).toBe('Public Page');
    expect(okPreview.domain).toBe('example.com');

    // Direct public IP skips DNS lookup
    const ipPreview = await fetchLinkPreview('https://93.184.216.34/page', { fetchImpl: htmlFetch });
    expect(ipPreview.title).toBe('Public Page');

    const nonHtmlFetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/pdf' },
      text: async () => '',
    });
    const pdfPreview = await fetchLinkPreview('https://example.com/doc.pdf', { lookupImpl: publicDns, fetchImpl: nonHtmlFetch });
    expect(pdfPreview.domain).toBe('example.com');

    const failFetch = vi.fn().mockResolvedValue({ ok: false, status: 500, headers: { get: () => 'text/html' } });
    await expect(fetchLinkPreview('https://example.com/err', { lookupImpl: publicDns, fetchImpl: failFetch })).rejects.toMatchObject({ statusCode: 422 });

    const throwFetch = vi.fn().mockRejectedValue(new Error('timeout'));
    await expect(fetchLinkPreview('https://example.com/timeout', { lookupImpl: publicDns, fetchImpl: throwFetch })).rejects.toMatchObject({ statusCode: 422 });
  });
});

describe('Group 1 service, controller & repository integration unit tests', () => {
  it('postService handles Group 1 createPost (feeling, location, mentions + notif, poll, linkPreview, schedule) & votePostPoll', async () => {
    const queryMock = vi.fn().mockResolvedValue({ rows: [] });
    const now = new Date('2026-12-28T10:00:00.000Z');
    const futureIso = new Date(now.getTime() + 3600_000).toISOString();

    const storedPosts = new Map();
    const postRepository = {
      pool: { query: queryMock },
      resolveMentionedUsers: vi.fn().mockResolvedValue([
        { userId: 'u-bob', username: 'bob', fullName: 'Bob' },
        { userId: 'u-alice', username: 'alice', fullName: 'Alice' },
      ]),
      createPost: vi.fn(async (data) => {
        const post = {
          id: `post-${storedPosts.size + 1}`,
          author_id: data.authorId,
          content: data.content,
          ai_status: data.aiStatus,
          feeling: data.feeling,
          location: data.location,
          mentions: data.mentions,
          poll: data.poll,
          link_preview: data.linkPreview,
          scheduled_at: data.scheduledAt,
          publish_status: data.publishStatus,
          created_at: now.toISOString(),
        };
        storedPosts.set(post.id, post);
        return post;
      }),
      publishDueScheduledPosts: vi.fn().mockResolvedValue(undefined),
      findVisiblePosts: vi.fn(async () => Array.from(storedPosts.values())),
      findById: vi.fn(async (id) => storedPosts.get(id) || null),
      findByIdForOwnerAction: vi.fn(async (id) => storedPosts.get(id) || null),
      updatePostPoll: vi.fn(async ({ postId, poll }) => {
        const p = storedPosts.get(postId);
        if (!p) return null;
        p.poll = poll;
        return p;
      }),
    };

    const service = createPostService({
      postRepository,
      textModerator: { analyzeText: vi.fn().mockResolvedValue({ label: 'Normal', confidence: 0.99 }) },
      moderationHook: { afterPostCreated: vi.fn().mockResolvedValue(undefined) },
      clock: () => now,
    });

    const alice = { id: 'u-alice', full_name: 'Alice', username: 'alice', role: 'user' };
    const bob = { id: 'u-bob', full_name: 'Bob', username: 'bob', role: 'user' };

    const published = await service.createPost({
      user: alice,
      content: 'Hôm nay đi cà phê với @bob và @alice nhé!',
      feeling: '☕ Đang uống cà phê',
      location: 'Quận 1, TP.HCM',
      poll: { question: 'Uống gì?', options: ['Bạc xỉu', 'Matcha'], durationHours: 24 },
      linkPreview: { url: 'https://wings.example.com', title: 'WINGS' },
    });
    expect(published.feeling).toBe('☕ Đang uống cà phê');
    expect(published.location).toBe('Quận 1, TP.HCM');
    expect(published.mentions).toHaveLength(2);
    const mentionNotifCalls = () => queryMock.mock.calls.filter(([sql]) => String(sql).includes('INSERT INTO notifications'));
    expect(mentionNotifCalls()).toHaveLength(1);
    expect(mentionNotifCalls()[0][1][0]).toBe('u-bob');

    // Scheduled post in future (skips mention notification, hidden from Bob)
    const scheduled = await service.createPost({
      user: alice,
      content: 'Bài viết hẹn giờ cho @bob',
      scheduledAt: futureIso,
    });
    expect(scheduled.publish_status).toBe('scheduled');
    expect(mentionNotifCalls()).toHaveLength(1);

    const aliceFeed = await service.listVisiblePosts({ user: alice });
    expect(aliceFeed).toHaveLength(2);
    const bobFeed = await service.listVisiblePosts({ user: bob });
    expect(bobFeed).toHaveLength(1);

    await expect(service.getVisiblePost({ user: bob, postId: scheduled.id })).rejects.toMatchObject({ statusCode: 404 });
    const authorView = await service.getVisiblePost({ user: alice, postId: scheduled.id });
    expect(authorView.id).toBe(scheduled.id);

    await expect(service.createPost({ user: alice, content: 'Bad poll', poll: { options: ['Only 1'] } })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.createPost({ user: alice, content: 'Bad schedule', scheduledAt: '2020-01-01T00:00:00Z' })).rejects.toMatchObject({ statusCode: 400 });

    // Vote poll
    await expect(service.votePostPoll({ user: null, postId: published.id, optionId: 'opt_1' })).rejects.toMatchObject({ statusCode: 401 });
    await expect(service.votePostPoll({ user: { id: 'u-ban', status: 'banned' }, postId: published.id, optionId: 'opt_1' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.votePostPoll({ user: bob, postId: 'missing', optionId: 'opt_1' })).rejects.toMatchObject({ statusCode: 404 });

    const voted = await service.votePostPoll({ user: bob, postId: published.id, optionId: 'opt_1' });
    expect(voted.poll.myVotes).toEqual(['opt_1']);
    expect(voted.rawPoll.options[0].votes).toContain('u-bob');
    expect(postRepository.updatePostPoll).toHaveBeenCalledOnce();
  });

  it('postsController exposes Group 1 endpoints (votePostPoll, getLinkPreview) and skips broadcast for scheduled posts', async () => {
    const broadcastSpy = vi.spyOn(realtimeService, 'broadcast').mockImplementation(() => {});
    const rawPoll = {
      question: 'Chọn?',
      options: [{ id: 'opt_1', text: 'Có', votes: ['u-1'] }, { id: 'opt_2', text: 'Không', votes: [] }],
      allowMultiple: false,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };
    const postService = {
      createPost: vi.fn().mockResolvedValue({
        id: 'post-9',
        author_id: 'u-1',
        content: 'Scheduled post',
        feeling: '🥳 Hào hứng',
        location: 'Đà Nẵng',
        mentions: [{ userId: 'u-2', username: 'bob', fullName: 'Bob' }],
        poll: rawPoll,
        link_preview: { url: 'https://example.com', domain: 'example.com', title: 'Example' },
        scheduled_at: new Date(Date.now() + 3600_000).toISOString(),
        publish_status: 'scheduled',
        created_at: new Date().toISOString(),
      }),
      votePostPoll: vi.fn().mockResolvedValue({
        postId: 'post-9',
        poll: formatPollForViewer(rawPoll, 'u-1'),
        rawPoll,
      }),
    };

    const controller = createPostsController({
      postService,
      postRepository: { pool: { query: vi.fn().mockResolvedValue({ rows: [] }) } },
    });

    const makeRes = () => {
      const res = { statusCode: 200, body: null };
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (payload) => { res.body = payload; return res; };
      return res;
    };

    try {
      const resCreate = makeRes();
      await controller.createPost(
        { user: { id: 'u-1' }, body: { content: 'Scheduled post', feeling: '🥳 Hào hứng', scheduledAt: new Date(Date.now() + 3600_000).toISOString() } },
        resCreate,
        vi.fn()
      );
      expect(resCreate.statusCode).toBe(201);
      expect(resCreate.body.data.feeling).toBe('🥳 Hào hứng');
      expect(resCreate.body.data.location).toBe('Đà Nẵng');
      expect(resCreate.body.data.publishStatus).toBe('scheduled');
      expect(resCreate.body.data.poll.myVotes).toEqual(['opt_1']);
      expect(broadcastSpy).not.toHaveBeenCalled();

      // Valid vote broadcasts POST_POLL_UPDATED
      const resVote = makeRes();
      await controller.votePostPoll({ user: { id: 'u-1' }, params: { postId: '9' }, body: { optionId: 'opt_1' } }, resVote, vi.fn());
      expect(resVote.statusCode).toBe(200);
      expect(resVote.body.data.poll.totalVotes).toBe(1);
      expect(broadcastSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'POST_POLL_UPDATED', postId: 'post-9' }));

      // Service error forwards to next
      postService.votePostPoll.mockRejectedValueOnce(Object.assign(new Error('not found'), { statusCode: 404 }));
      const nextVoteErr = vi.fn();
      await controller.votePostPoll({ user: { id: 'u-1' }, params: { postId: '9' }, body: { optionId: 'opt_1' } }, makeRes(), nextVoteErr);
      expect(nextVoteErr).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));

      // SSRF link preview error forwards to next
      const nextErr = vi.fn();
      await controller.getLinkPreview({ user: { id: 'u-1' }, body: { url: 'http://127.0.0.1/secret' } }, makeRes(), nextErr);
      expect(nextErr).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    } finally {
      broadcastSpy.mockRestore();
    }
  });

  it('postRepository executes Group 1 helper queries cleanly', async () => {
    const query = vi.fn(async (sql) => {
      if (sql.includes('LOWER(username) = ANY')) {
        return { rows: [{ id: 'u-2', username: 'bob', full_name: 'Bob' }] };
      }
      if (sql.includes("RETURNING id, to_jsonb(posts)->'poll'")) {
        return { rows: [{ id: 10, poll: { options: [] } }] };
      }
      if (sql.includes('INSERT INTO posts')) {
        return { rows: [{ id: 10 }] };
      }
      if (sql.includes('FROM posts p')) {
        return { rows: [{ id: 10, author_id: 'u-1', content: 'hi', feeling: '😊 Vui', publish_status: 'published' }] };
      }
      return { rows: [] };
    });

    const repo = createPostRepository({ pool: { query } });
    expect(await repo.resolveMentionedUsers([])).toEqual([]);
    const resolved = await repo.resolveMentionedUsers(['bob']);
    expect(resolved).toEqual([{ userId: 'u-2', username: 'bob', fullName: 'Bob' }]);

    await repo.publishDueScheduledPosts();
    const created = await repo.createPost({
      authorId: 'u-1',
      content: 'hi',
      feeling: '😊 Vui',
      location: 'HN',
      mentions: resolved,
      poll: { options: [] },
      linkPreview: { url: 'https://example.com' },
      scheduledAt: null,
      publishStatus: 'published',
    });
    expect(created.id).toBe(10);

    const updated = await repo.updatePostPoll({ postId: 'post-10', poll: { options: [] } });
    expect(updated.id).toBe(10);
    expect(await repo.updatePostPoll({ postId: 'bad', poll: {} })).toBeNull();

    // createComment with mentions & linkPreview persists extras cleanly
    const cmtQuery = vi.fn(async (sql) => {
      if (sql.includes('INSERT INTO comments')) return { rows: [{ id: 77 }] };
      if (sql.includes('FROM comments c')) {
        return {
          rows: [{
            id: 77,
            post_id: 10,
            author_id: 'u-1',
            full_name: 'Alice',
            username: 'alice',
            content: 'Xem @bob https://wings.example.com',
            created_at: new Date().toISOString(),
          }],
        };
      }
      if (sql.includes('SELECT author_id FROM posts')) return { rows: [{ author_id: 'u-1' }] };
      return { rows: [] };
    });
    const cmtRepo = createPostRepository({ pool: { query: cmtQuery } });
    const createdCmt = await cmtRepo.createComment({
      postId: 10,
      authorId: 'u-1',
      content: 'Xem @bob https://wings.example.com',
      mentions: [{ userId: 'u-2', username: 'bob', fullName: 'Bob' }],
      linkPreview: { url: 'https://wings.example.com', title: 'WINGS', domain: 'wings.example.com' },
    });
    expect(createdCmt.mentions).toEqual([{ userId: 'u-2', username: 'bob', fullName: 'Bob' }]);
    expect(createdCmt.link_preview.url).toBe('https://wings.example.com');
  });

  it('postsController.createComment persists mentions & linkPreview and notifies mentioned users', async () => {
    const broadcastSpy = vi.spyOn(realtimeService, 'broadcast').mockImplementation(() => {});
    const poolQuery = vi.fn().mockResolvedValue({ rows: [] });
    const postRepository = {
      pool: { query: poolQuery },
      findById: vi.fn().mockResolvedValue({ id: 10, author_id: 'u-1', privacy: 'public' }),
      resolveMentionedUsers: vi.fn().mockResolvedValue([
        { userId: 'u-bob', username: 'bob', fullName: 'Bob' },
        { userId: 'u-1', username: 'alice', fullName: 'Alice' },
      ]),
      createComment: vi.fn(async (data) => ({
        id: 88,
        post_id: data.postId,
        parent_id: data.parentId,
        author_id: data.authorId,
        full_name: 'Alice',
        avatar_url: 'https://example.com/a.jpg',
        content: data.content,
        image_url: null,
        is_hidden: false,
        is_soft_hidden: false,
        ai_label: 'Normal',
        ai_status: 'approved',
        mentions: data.mentions,
        link_preview: data.linkPreview,
        created_at: new Date().toISOString(),
      })),
    };

    const controller = createPostsController({
      postService: {},
      postRepository,
    });
    const res = { statusCode: 200, body: null };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (payload) => { res.body = payload; return res; };

    try {
      await controller.createComment(
        {
          user: { id: 'u-1', full_name: 'Alice', username: 'alice' },
          params: { postId: '10' },
          body: {
            content: 'Hay quá @bob ơi! https://wings.example.com',
            linkPreview: { url: 'https://wings.example.com', title: 'WINGS', description: 'Link preview' },
          },
        },
        res,
        vi.fn()
      );
      expect(res.statusCode).toBe(201);
      expect(res.body.data.mentions).toHaveLength(2);
      expect(res.body.data.linkPreview.domain).toBe('wings.example.com');

      const mentionNotifs = poolQuery.mock.calls.filter(([sql]) => String(sql).includes("'mention'"));
      expect(mentionNotifs).toHaveLength(1);
      expect(mentionNotifs[0][1][0]).toBe('u-bob');
      expect(broadcastSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'COMMENT_CREATED', postId: '10' }));
    } finally {
      broadcastSpy.mockRestore();
    }
  });
});
