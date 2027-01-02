import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReportRepository } from '../../services/moderation-service/src/repositories/reportRepository.js';
import { createAppealRepository } from '../../services/moderation-service/src/repositories/appealRepository.js';
import { createUserRepository } from '../../services/user-service/src/repositories/userRepository.js';
import { reportsStore, appealsStore, aiOverrideLogsStore } from '../src/repositories/memoryStore.js';

function makeMockPool(handler) {
  const query = vi.fn(handler);
  const client = {
    query: vi.fn(handler),
    release: vi.fn(),
  };
  return {
    query,
    connect: vi.fn().mockResolvedValue(client),
    _client: client,
  };
}

describe('Branch Coverage 80% Boost — Moderation & User Repositories (Unit)', () => {
  const origReportsLen = reportsStore.length;
  const origAppealsLen = appealsStore.length;
  const origLogsLen = aiOverrideLogsStore.length;

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    reportsStore.length = origReportsLen;
    appealsStore.length = origAppealsLen;
    aiOverrideLogsStore.length = origLogsLen;
    vi.restoreAllMocks();
  });

  it('reportRepository.findAllReports covers post/comment/message rows, image labels, reasons and fallbacks', async () => {
    const now = new Date().toISOString();
    const rows = [
      {
        id: 1,
        reporter_id: 10,
        reporter_name: null,
        reporter_avatar: null,
        target_type: 'post',
        target_id: 101,
        parent_post_id: null,
        post_content: 'Post text',
        post_image: '/p1.jpg',
        post_ai_label: null,
        post_ai_status: 'hidden',
        post_image_label: 'violence',
        post_image_status: 'rejected_admin',
        target_author_name: null,
        target_author_username: null,
        target_modality: null,
        reason: 'toxic',
        details: null,
        status: 'pending',
        admin_notes: null,
        action_taken: null,
        created_at: now,
      },
      {
        id: 2,
        reporter_id: 11,
        reporter_name: 'Rep2',
        reporter_avatar: '/r2.jpg',
        target_type: 'message',
        target_id: 202,
        content_excerpt: null,
        message_content: 'Call 0912345678',
        message_ai_label: null,
        target_author_name: null,
        target_author_username: null,
        reason: 'hate_speech',
        details: 'det',
        status: 'pending',
        created_at: now,
      },
      {
        id: 3,
        reporter_id: 12,
        target_type: 'message',
        target_id: 203,
        content_excerpt: null,
        message_content: null,
        details: 'fallback details',
        message_ai_label: 'Toxic',
        target_author_name: 'Sender3',
        target_author_username: 'sender3',
        reason: 'violence',
        status: 'dismissed',
        created_at: now,
      },
      {
        id: 4,
        reporter_id: 13,
        target_type: 'message',
        target_id: 204,
        content_excerpt: 'Masked excerpt',
        details: null,
        reason: 'nsfw',
        status: 'pending',
        created_at: now,
      },
      {
        id: 5,
        reporter_id: 14,
        target_type: 'comment',
        target_id: 305,
        parent_post_id: 99,
        parent_post_content: 'Parent',
        parent_post_image: '/par.jpg',
        parent_post_ai_status: 'hidden',
        comment_content: null,
        comment_image: '/c5.jpg',
        comment_ai_label: null,
        comment_image_label: 'nsfw',
        comment_image_status: 'sensitive',
        target_author_name: 'CmtUser',
        target_author_username: 'cmtuser',
        reason: 'other',
        status: 'pending',
        created_at: now,
      },
      {
        id: 6,
        reporter_id: 15,
        target_type: 'comment',
        target_id: 306,
        parent_post_id: null,
        parent_post_content: null,
        parent_post_image: null,
        parent_post_ai_status: 'approved',
        parent_post_image_status: 'rejected_hold',
        comment_content: 'Clean comment',
        comment_image: '/c6.jpg',
        comment_ai_label: 'Normal',
        comment_image_label: 'safe',
        comment_image_status: 'safe',
        reason: 'spam',
        status: 'pending',
        created_at: now,
      },
    ];

    const pool = makeMockPool(async (sql) => (
      String(sql || '').includes('community_group_reports') ? { rows: [] } : { rows }
    ));
    const repo = createReportRepository({ pool });
    const list = await repo.findAllReports();
    expect(list).toHaveLength(6);
    expect(list.find((r) => r.id === '1')?.imageLabel).toBe('Violence');
    expect(list.find((r) => r.id === '2')?.targetAuthor?.name).toBe('Người gửi tin nhắn');
    expect(list.find((r) => r.id === '5')?.imageLabel).toBe('NSFW');
    expect(list.find((r) => r.id === '6')?.imageLabel).toBe('Clean');

    // DB error fallback + no-pool fallback
    const errRepo = createReportRepository({ pool: makeMockPool(async () => { throw new Error('db fail'); }) });
    expect(Array.isArray(await errRepo.findAllReports())).toBe(true);
    const memRepo = createReportRepository({ pool: null });
    expect(Array.isArray(await memRepo.findAllReports())).toBe(true);
  });

  it('reportRepository.createReport & findTargetAuthorId cover all fallback branches', async () => {
    // 1. columnErr fallback + missing reporterId lookup + invalid reason + message masking
    let insertAttempt = 0;
    const pool = makeMockPool(async (sql) => {
      if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 77 }] };
      if (sql.includes('INSERT INTO reports')) {
        insertAttempt += 1;
        if (insertAttempt === 1) throw new Error('column content_excerpt does not exist');
        return { rows: [{ id: 501, target_type: 'message', target_id: 1, reason: 'toxic', details: 'd', status: 'pending', target_modality: null }] };
      }
      if (sql.includes('FROM posts')) return { rows: [{ author_id: 11 }] };
      if (sql.includes('FROM comments')) return { rows: [{ author_id: 12 }] };
      if (sql.includes('FROM messages')) return { rows: [{ author_id: 13 }] };
      return { rows: [] };
    });

    const repo = createReportRepository({ pool });
    const created = await repo.createReport({
      reporterId: null,
      targetType: 'message',
      targetId: 'msg-abc',
      contentExcerpt: '0987654321',
      reason: 'unknown_reason',
      details: '',
    });
    expect(created.fromDb).toBe(true);
    expect(await repo.findTargetAuthorId('post', 1)).toBe(11);
    expect(await repo.findTargetAuthorId('comment', 2)).toBe(12);
    expect(await repo.findTargetAuthorId('message', 3)).toBe(13);
    expect(await repo.findTargetAuthorId('unknown', 4)).toBe(null);

    // 2. DB error on createReport + findTargetAuthorId + empty users
    const failPool = makeMockPool(async () => { throw new Error('pg down'); });
    const failRepo = createReportRepository({ pool: failPool });
    const memCreated = await failRepo.createReport({ targetType: 'post', targetId: '10', reason: 'toxic' });
    expect(memCreated.fromDb).toBe(false);
    expect(await failRepo.findTargetAuthorId('post', 1)).toBe(null);

    // 3. No pool at all
    const noPoolRepo = createReportRepository({ pool: null });
    expect(await noPoolRepo.findTargetAuthorId('post', 1)).toBe(null);
    const noPoolCreated = await noPoolRepo.createReport({});
    expect(noPoolCreated.fromDb).toBe(false);
  });

  it('reportRepository.updateReportStatus covers clean restore, violation variants, dismissed, and in-memory sync', async () => {
    const runScenario = async ({ targetType, status, newLabel, oldLabel, newImageLabel, oldImageLabel, textAction, imageAction, trustLogFail = false, msgRecallFail = false, reporterSameAsAuthor = false }) => {
      const pool = makeMockPool(async (sql) => {
        if (sql.includes('UPDATE reports')) {
          return {
            rows: [{
              id: 88,
              target_type: targetType,
              target_id: 44,
              reporter_id: reporterSameAsAuthor ? 9 : 5,
              status,
              admin_notes: 'note',
              details: 'det',
            }],
          };
        }
        if (sql.includes('SELECT author_id FROM posts') || sql.includes('SELECT author_id FROM comments') || sql.includes('SELECT sender_id AS author_id FROM messages')) {
          return { rows: [{ author_id: 9 }] };
        }
        if (sql.includes('SELECT post_id FROM comments')) return { rows: [{ post_id: 77 }] };
        if (sql.includes('FROM user_trust_logs')) {
          if (trustLogFail) throw new Error('trust lookup fail');
          return { rows: [{ change_amount: -20 }] };
        }
        if (sql.includes('SELECT COALESCE(trust_score')) return { rows: [{ trust_score: 80 }] };
        if (sql.includes('UPDATE messages SET is_recalled')) {
          if (msgRecallFail) throw new Error('recall fail');
          return { rows: [] };
        }
        if (sql.includes('SELECT image_url FROM')) return { rows: [{ image_url: '/img.jpg' }] };
        return { rows: [] };
      });

      const repo = createReportRepository({ pool });
      return repo.updateReportStatus({
        id: '88',
        status,
        adminNotes: undefined,
        newLabel,
        oldLabel,
        newImageLabel,
        oldImageLabel,
        textAction,
        imageAction,
        reviewerId: 1,
        rawText: '',
      });
    };

    // Add a matching in-memory item so store sync branches execute too
    reportsStore.unshift({ id: '88', targetType: 'post', targetId: '44', status: 'pending', contentExcerpt: 'ex', imageUrl: '/i.jpg' });

    await runScenario({ targetType: 'post', status: 'resolved_violation', newLabel: 'Normal', oldLabel: 'Violence', newImageLabel: 'Clean', oldImageLabel: 'Violence' });
    await runScenario({ targetType: 'comment', status: 'resolved_violation', newLabel: 'Normal', oldLabel: 'Unknown', trustLogFail: true });
    await runScenario({ targetType: 'post', status: 'resolved_violation', newLabel: 'Hate Speech', oldLabel: 'Normal', newImageLabel: 'NSFW', oldImageLabel: 'Clean', imageAction: { changed: true, newLabel: 'NSFW', oldLabel: 'Clean' } });
    await runScenario({ targetType: 'post', status: 'resolved_violation', newLabel: 'Toxic', oldLabel: 'Toxic', textAction: { changed: false, newLabel: 'Toxic', oldLabel: 'Toxic' }, imageAction: { changed: false } });
    await runScenario({ targetType: 'comment', status: 'resolved_violation', newLabel: 'Toxic', oldLabel: 'Normal', newImageLabel: 'NSFW', oldImageLabel: 'Clean' });
    await runScenario({ targetType: 'comment', status: 'resolved_violation', newLabel: 'Violence', oldLabel: 'Normal', newImageLabel: 'Violence', oldImageLabel: 'Clean', reporterSameAsAuthor: true });
    await runScenario({ targetType: 'message', status: 'resolved_violation', newLabel: 'Toxic', oldLabel: 'Normal', msgRecallFail: true });
    await runScenario({ targetType: 'post', status: 'dismissed', newLabel: 'Normal', oldLabel: 'Normal' });

    // DB failure catch in updateReportStatus
    const errRepo = createReportRepository({ pool: makeMockPool(async () => { throw new Error('err'); }) });
    const res = await errRepo.updateReportStatus({ id: '88', status: 'resolved_violation', newLabel: 'Toxic', oldLabel: 'Normal', adminNotes: 'done' });
    expect(res.finalNewLabel).toBe('Toxic');
  });

  it('appealRepository covers findAllAppeals, createAppeal, group appeals and regular resolveAppeal branches', async () => {
    const now = new Date().toISOString();
    // 1. findAllAppeals with core + group appeals (Violence/Toxic/Normal + sort pending/resolved)
    const listPool = makeMockPool(async (sql) => {
      if (sql.includes('moderation_appeal_read_model')) {
        return {
          rows: [
            {
              id: 1, user_id: 2, user_name: null, user_avatar: null, username: null,
              content_type: 'comment', content_id: 10, target_post_id: 50,
              target_post_content: null, target_post_image: '/tp.jpg',
              target_post_ai_status: 'hidden', target_post_image_status: null, target_post_ai_label: null,
              original_text: 'orig', image_url: null, ai_predicted_label: 'Toxic',
              ai_confidence: 0, ai_action_taken: 'warn', appeal_reason: 'r',
              status: 'approved', admin_notes: null, created_at: now,
            },
            {
              id: 2, user_id: 3, user_name: 'U3', user_avatar: '/u3.jpg', username: 'u3',
              content_type: 'post', content_id: 11, target_post_id: null,
              target_post_image: '/tp2.jpg', target_post_ai_status: 'approved', target_post_image_status: 'safe',
              target_post_ai_label: 'Normal', original_text: 'orig2', image_url: '/i2.jpg',
              ai_predicted_label: 'Violence', ai_confidence: 0.92, ai_action_taken: 'hide',
              appeal_reason: 'r2', status: 'pending', admin_notes: 'n', created_at: now,
            },
          ],
        };
      }
      if (sql.includes('community_group_appeals')) {
        return {
          rows: [
            {
              id: 7, group_id: 1, group_name: null, post_id: 70, user_id: 4,
              user_name: null, user_avatar: null, username: null,
              appeal_reason: 'gr1', status: 'pending', admin_notes: null, created_at: now,
              post_content: null, post_image_url: '/g.jpg', ai_label: null, ai_confidence: null,
              ai_action: null, image_moderation: { decision: 'rejected', confidence: 0.88 },
            },
            {
              id: 8, group_id: 1, group_name: 'G1', post_id: 71, user_id: 5,
              user_name: 'U5', user_avatar: '/u5.jpg', username: 'u5',
              appeal_reason: 'gr2', status: 'rejected', admin_notes: 'no', created_at: now,
              post_content: 'G text', post_image_url: null, ai_label: 'Normal', ai_confidence: 0,
              ai_action: 'warn', image_moderation: { decision: 'pending_review', confidenceLabel: 'Nhạy cảm' },
            },
          ],
        };
      }
      return { rows: [] };
    });
    const listRepo = createAppealRepository({ pool: listPool });
    const allAppeals = await listRepo.findAllAppeals();
    expect(allAppeals).toHaveLength(4);
    expect(allAppeals.find(a => a.id === 'group-appeal-7').aiPredictedLabel).toBe('Violence');
    expect(allAppeals.find(a => a.id === 'group-appeal-8').aiPredictedLabel).toBe('Toxic');

    // Group query fails + outer DB fails + no pool
    const grpErrPool = makeMockPool(async (sql) => {
      if (sql.includes('community_group_appeals')) throw new Error('no group table');
      return { rows: [] };
    });
    expect(await createAppealRepository({ pool: grpErrPool }).findAllAppeals()).toEqual([]);
    expect(Array.isArray(await createAppealRepository({ pool: makeMockPool(async () => { throw new Error('down'); }) }).findAllAppeals())).toBe(true);
    expect(Array.isArray(await createAppealRepository({ pool: null }).findAllAppeals())).toBe(true);

    // 2. createAppeal fallback branches
    const createPool = makeMockPool(async (sql) => {
      if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 9 }] };
      return { rows: [{ id: 301, content_type: 'post', content_id: 1, original_text: 'x', ai_predicted_label: 'Toxic', ai_confidence: 0.9, ai_action_taken: 'warn_user', appeal_reason: 'r', status: 'pending' }] };
    });
    const cRes = await createAppealRepository({ pool: createPool }).createAppeal({ contentType: 'bad_type', contentId: 'abc' });
    expect(cRes.fromDb).toBe(true);
    const cMem = await createAppealRepository({ pool: makeMockPool(async () => { throw new Error('ins err'); }) }).createAppeal({});
    expect(cMem.fromDb).toBe(false);

    // 3. resolveAppeal: group-appeal 404, 409, rejected, approved (Normal, Violence, Hate Speech, Toxic)
    const runGroupResolve = async (status, newLabel, rowOverride = {}) => {
      const pool = makeMockPool(async (sql) => {
        if (sql.includes('FOR UPDATE OF a')) {
          if (rowOverride.missing) return { rows: [] };
          return { rows: [{ id: 7, group_id: 1, post_id: 70, user_id: 4, status: rowOverride.status || 'pending', post_content: rowOverride.post_content ?? 'p', post_ai_label: rowOverride.ai_label ?? 'Violence', post_ai_confidence: 0.9 }] };
        }
        if (sql.includes('UPDATE community_group_appeals')) {
          return { rows: [{ id: 7, group_id: 1, post_id: 70, user_id: 4, status, admin_notes: '' }] };
        }
        if (sql.includes('SELECT COALESCE(trust_score')) return { rows: [{ trust_score: 70 }] };
        if (sql.includes('INSERT INTO ai_override_logs')) {
          return {
            rows: [{
              id: 88,
              content_type: 'group_post',
              content_id: 70,
              raw_text: rowOverride.post_content ?? 'p',
              original_ai_label: rowOverride.ai_label ?? 'Violence',
              original_confidence: 0.9,
              corrected_label: newLabel || 'Normal',
              override_reason: 'Khiếu nại bài viết nhóm',
              created_at: new Date().toISOString(),
            }],
          };
        }
        return { rows: [] };
      });
      return createAppealRepository({ pool }).resolveAppeal({ id: 'group-appeal-7', status, newLabel, reviewerId: 1 });
    };

    await expect(runGroupResolve('approved', 'Normal', { missing: true })).rejects.toThrow();
    await expect(runGroupResolve('approved', 'Normal', { status: 'approved' })).rejects.toThrow();
    await expect(runGroupResolve('approved', 'Normal', { status: 'rejected' })).rejects.toThrow();
    await runGroupResolve('rejected', null);
    await runGroupResolve('approved', 'Normal');
    await runGroupResolve('approved', 'Violence', { post_content: '' });
    await runGroupResolve('approved', 'Hate Speech');
    await runGroupResolve('approved', 'Toxic');

    // 4. resolveAppeal: regular appeal 404, 409, race 409, rejected, approved (Normal/Violence/Hate Speech/Toxic for post & comment), 500 error
    const runRegularResolve = async ({ status, newLabel, contentType = 'post', rowStatus = 'pending', missing = false, race = false, trustErr = false, dbCrash = false }) => {
      const pool = makeMockPool(async (sql) => {
        if (dbCrash && sql.includes('FOR UPDATE')) throw new Error('unexpected pg crash');
        if (sql.includes('SELECT * FROM appeals WHERE id')) {
          if (missing) return { rows: [] };
          return { rows: [{ id: 55, user_id: 4, content_type: contentType, content_id: 90, original_text: 'txt', ai_predicted_label: 'Toxic', ai_confidence: 0.9, appeal_reason: 'please', status: rowStatus }] };
        }
        if (sql.includes('UPDATE appeals')) {
          if (race) return { rows: [] };
          return { rows: [{ id: 55, user_id: 4, content_type: contentType, content_id: 90, original_text: 'txt', ai_predicted_label: 'Toxic', ai_confidence: 0.9, appeal_reason: 'please', status, admin_notes: '' }] };
        }
        if (sql.includes('SELECT post_id FROM comments')) return { rows: [{ post_id: 77 }] };
        if (sql.includes('FROM user_trust_logs')) {
          if (trustErr) throw new Error('trust err');
          return { rows: [{ change_amount: -5 }] };
        }
        if (sql.includes('SELECT COALESCE(trust_score')) return { rows: [{ trust_score: 90 }] };
        if (sql.includes('INSERT INTO ai_override_logs')) {
          return { rows: [{ id: 1, content_type: contentType, content_id: 90, raw_text: 'txt', original_ai_label: 'Toxic', original_confidence: 0, corrected_label: newLabel, override_reason: 'r', is_exported_for_retraining: false, created_at: now }] };
        }
        return { rows: [] };
      });
      return createAppealRepository({ pool }).resolveAppeal({ id: '55', status, newLabel, reviewerId: 1 });
    };

    await expect(runRegularResolve({ status: 'approved', newLabel: 'Normal', missing: true })).rejects.toThrow();
    await expect(runRegularResolve({ status: 'approved', newLabel: 'Normal', rowStatus: 'approved' })).rejects.toThrow();
    await expect(runRegularResolve({ status: 'approved', newLabel: 'Normal', rowStatus: 'rejected' })).rejects.toThrow();
    await expect(runRegularResolve({ status: 'approved', newLabel: 'Normal', race: true })).rejects.toThrow();
    await expect(runRegularResolve({ status: 'approved', newLabel: 'Normal', dbCrash: true })).rejects.toThrow();
    await runRegularResolve({ status: 'rejected', newLabel: null, contentType: 'comment' });
    await runRegularResolve({ status: 'approved', newLabel: 'Normal', contentType: 'post' });
    await runRegularResolve({ status: 'approved', newLabel: 'Normal', contentType: 'comment', trustErr: true });
    await runRegularResolve({ status: 'approved', newLabel: 'Violence', contentType: 'post' });
    await runRegularResolve({ status: 'approved', newLabel: 'Violence', contentType: 'comment' });
    await runRegularResolve({ status: 'approved', newLabel: 'Hate Speech', contentType: 'post' });
    await runRegularResolve({ status: 'approved', newLabel: 'Hate Speech', contentType: 'comment' });
    await runRegularResolve({ status: 'approved', newLabel: 'Toxic', contentType: 'post' });
    await runRegularResolve({ status: 'approved', newLabel: 'Toxic', contentType: 'comment' });

    // In-memory store sync + already-processed 409
    appealsStore.unshift({ id: 'mem-1', status: 'pending', contentType: 'post', contentId: '1', originalText: 'm' });
    const memRepo = createAppealRepository({ pool: null });
    await memRepo.resolveAppeal({ id: 'mem-1', status: 'approved', newLabel: 'Toxic' });
    await expect(memRepo.resolveAppeal({ id: 'mem-1', status: 'approved', newLabel: 'Normal' })).rejects.toThrow();
  });

  it('userRepository covers cooldown auto-clear, ensureUserExists, updateProfile and findUserPosts branches', async () => {
    const pastIso = new Date(Date.now() - 60000).toISOString();
    const futureIso = new Date(Date.now() + 600000).toISOString();

    // 1. findById & findProfileById expired cooldown + update error + active future cooldown
    const cdPool = makeMockPool(async (sql, params) => {
      if (sql.includes('UPDATE users')) throw new Error('update err');
      if (params?.[0] === 1) return { rows: [{ id: 1, status: 'cooldown', cooldown_until: pastIso }] };
      if (params?.[0] === 2) return { rows: [{ id: 2, status: 'cooldown', cooldown_until: futureIso }] };
      if (params?.[0] === 3) return { rows: [{ id: 3, status: 'cooldown', cooldown_until: null }] };
      return { rows: [] };
    });
    const cdRepo = createUserRepository({ pool: cdPool });
    expect((await cdRepo.findById(1)).id).toBe(1);
    expect((await cdRepo.findById(2)).status).toBe('cooldown');
    expect(await cdRepo.findById(99)).toBe(null);
    expect((await cdRepo.findProfileById(3, 1)).id).toBe(3);

    // 2. ensureUserExists (insert fallback defaults & empty return) + updateProfile
    const insPool = makeMockPool(async (sql) => {
      if (sql.includes('INSERT INTO users')) return { rows: [] };
      if (sql.includes('UPDATE users')) return { rows: [] };
      return { rows: [] };
    });
    const insRepo = createUserRepository({ pool: insPool });
    expect(await insRepo.ensureUserExists({ id: 'abc-123' })).toBe(null);
    expect(await insRepo.updateProfile(1, {})).toBe(null);
    expect(await insRepo.updateProfile(1, { full_name: 'New' })).toBe(null);

    // 3. findUserPosts: empty, then full posts + comments + reactions + viewerId + null viewerId + saved/comment-reaction errors
    const emptyPool = makeMockPool(async () => ({ rows: [] }));
    expect(await createUserRepository({ pool: emptyPool }).findUserPosts(1, null)).toEqual([]);

    const postsPool = makeMockPool(async (sql) => {
      if (sql.includes('FROM posts p')) {
        return {
          rows: [
            { id: 10, content: 'P1', image_moderation_status: 'safe', image_moderation_label: null, image_moderation_safe: 0.99, image_moderation_nsfw: 0, image_moderation_violence: 0, image_moderation_thresholds: null, image_moderation_appealed_at: null },
            { id: 11, content: 'P2', image_moderation_status: null },
          ],
        };
      }
      if (sql.includes('FROM post_reactions') && sql.includes('GROUP BY')) {
        return { rows: [{ post_id: 10, reaction_type: 'like', count: 2 }, { post_id: 10, reaction_type: 'unknown', count: 1 }] };
      }
      if (sql.includes('FROM post_reactions')) return { rows: [{ post_id: 10, reaction_type: 'love' }] };
      if (sql.includes('FROM saved_posts')) throw new Error('no saved_posts');
      if (sql.includes('FROM comments c')) {
        return {
          rows: [
            { id: 50, post_id: 10, parent_id: 49, content: 'C1', image_url: '/c.jpg', image_moderation_status: 'sensitive', image_moderation_label: null, image_moderation_safe: 0.5, image_moderation_nsfw: 0.5, image_moderation_violence: 0, image_moderation_thresholds: null, image_moderation_appealed_at: null, is_hidden: false, is_soft_hidden: true, ai_label: null, ai_status: null, author_id: 1, full_name: 'A', username: 'a', avatar_url: null, is_verified: true, created_at: pastIso },
            { id: 51, post_id: 10, parent_id: null, content: 'C2', image_url: null, image_moderation_status: null, is_hidden: false, is_soft_hidden: false, ai_label: 'Normal', ai_status: 'approved', author_id: 2, full_name: 'B', username: 'b', avatar_url: '/b.jpg', is_verified: false, created_at: pastIso },
          ],
        };
      }
      if (sql.includes('FROM comment_reactions') && sql.includes('GROUP BY')) {
        return { rows: [{ comment_id: 50, reaction_type: 'like', count: 3 }, { comment_id: 50, reaction_type: 'bad_type', count: 1 }] };
      }
      if (sql.includes('FROM comment_reactions')) return { rows: [{ comment_id: 50, reaction_type: 'like' }] };
      return { rows: [] };
    });

    const pRepo = createUserRepository({ pool: postsPool });
    const withViewer = await pRepo.findUserPosts(1, 99);
    expect(withViewer).toHaveLength(2);
    expect(withViewer[0].comments).toHaveLength(2);
    const noViewer = await pRepo.findUserPosts(1, null);
    expect(noViewer).toHaveLength(2);
  });
});
