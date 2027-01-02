import assert from 'node:assert/strict';
import { createReportRepository } from '../../../services/moderation-service/src/repositories/reportRepository.js';
import { createAppealRepository } from '../../../services/moderation-service/src/repositories/appealRepository.js';
import { createAdminRepository } from '../../../services/moderation-service/src/repositories/adminRepository.js';
import { createPostRepository } from '../../../services/post-service/src/repositories/postRepository.js';
import { createStoryRepository } from '../../../services/post-service/src/repositories/storyRepository.js';
import { createCommunityGroupsRepository } from '../../../services/post-service/src/repositories/communityGroupsRepository.js';
import { createPostsController, mapPostToResponse } from '../../../services/post-service/src/controllers/postsController.js';
import { createPostService } from '../../src/services/postService.js';
import { createStoryService } from '../../src/services/storyService.js';
import { createCommunityGroupsService } from '../../src/services/communityGroupsService.js';
import { appealImageModeration, reviewImageModeration } from '../../src/services/imageModerationReviewService.js';
import { createUserRepository } from '../../../services/user-service/src/repositories/userRepository.js';
import { createUsersController, formatUserProfile } from '../../../services/user-service/src/controllers/usersController.js';
import { reportsStore, appealsStore, aiOverrideLogsStore } from '../../src/repositories/memoryStore.js';

function createRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

export function registerBranchCoverage90Suite(describeFn, testFn) {
  describeFn('Branch coverage >= 90% sweep across moderation, post, story & group layers', () => {
    testFn('reportRepository: findAllReports, createReport, findTargetAuthorId edge branches', async () => {
      const origReportsLen = reportsStore.length;
      try {
        const rows = [
          {
            id: 101,
            reporter_id: 'u1',
            reporter_name: null,
            reporter_avatar: null,
            target_type: 'message',
            target_id: 11,
            parent_post_id: null,
            content_excerpt: null,
            message_content: 'SDT 0912345678',
            message_ai_label: null,
            target_author_name: null,
            target_author_username: null,
            reason: 'toxic',
            details: null,
            status: 'pending',
            admin_notes: null,
            action_taken: null,
            created_at: new Date().toISOString(),
          },
          {
            id: 102,
            reporter_id: 'u1',
            reporter_name: 'Rep',
            reporter_avatar: 'av.jpg',
            target_type: 'message',
            target_id: 12,
            content_excerpt: null,
            message_content: null,
            details: 'detail fallback',
            target_author_name: 'Author',
            target_author_username: 'auth',
            reason: 'hate_speech',
            status: 'pending',
            created_at: new Date().toISOString(),
          },
          {
            id: 103,
            reporter_id: 'u1',
            target_type: 'post',
            target_id: 13,
            post_content: null,
            post_image: 'https://res.cloudinary.com/demo/a.jpg',
            post_ai_label: null,
            post_ai_status: 'hidden',
            post_image_label: null,
            post_image_status: 'rejected_hold',
            target_modality: null,
            reason: 'violence',
            details: null,
            status: 'pending',
            created_at: new Date().toISOString(),
          },
          {
            id: 104,
            reporter_id: 'u1',
            target_type: 'comment',
            target_id: 14,
            parent_post_id: 13,
            parent_post_content: null,
            parent_post_image: null,
            parent_post_ai_status: 'approved',
            parent_post_image_status: 'rejected_admin',
            comment_content: null,
            comment_image: 'https://res.cloudinary.com/demo/c.jpg',
            comment_ai_label: null,
            comment_image_label: 'nsfw',
            comment_image_status: 'sensitive',
            target_modality: null,
            reason: 'nsfw',
            details: 'x',
            status: 'pending',
            created_at: new Date().toISOString(),
          },
          {
            id: 105,
            reporter_id: 'u1',
            target_type: 'comment',
            target_id: 15,
            parent_post_id: null,
            comment_content: 'ok',
            comment_image: null,
            comment_ai_label: 'Normal',
            reason: 'custom_unknown',
            status: 'resolved',
            created_at: new Date().toISOString(),
          },
        ];

        const repo = createReportRepository({
          pool: {
            query: async (sql) => {
              if (sql.includes('moderation_report_read_model')) return { rows };
              if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 'fallback-u' }] };
              if (sql.includes('content_excerpt')) throw new Error('column content_excerpt does not exist');
              if (sql.includes('INSERT INTO reports')) {
                return {
                  rows: [{
                    id: 501,
                    target_type: 'post',
                    target_id: 1,
                    target_modality: null,
                    reason: 'toxic',
                    details: 'd',
                    status: 'pending',
                  }],
                };
              }
              return { rows: [] };
            },
          },
        });

        const listed = await repo.findAllReports();
        assert.equal(listed.length, 5);
        assert.equal(listed[0].targetAuthor.name, 'Người gửi tin nhắn');
        assert.equal(listed[2].imageLabel, 'Violence');
        assert.equal(listed[3].imageLabel, 'NSFW');
        assert.equal(listed[4].reasonLabel, 'Nội dung vi phạm');

        // Fallback column insert + null reporterId + unknown reason + null targetId
        const createdFallback = await repo.createReport({
          reporterId: null,
          targetType: 'message',
          targetId: 'abc',
          contentExcerpt: null,
          reason: 'unknown_reason',
          details: null,
        });
        assert.equal(createdFallback.fromDb, true);

        // No user row -> falls back to memory store
        const repoNoUser = createReportRepository({
          pool: { query: async () => ({ rows: [] }) },
        });
        const memRep = await repoNoUser.createReport({});
        assert.equal(memRep.fromDb, false);

        // findTargetAuthorId empty rows & null pool & error
        assert.equal(await createReportRepository({ pool: null }).findTargetAuthorId('post', 1), null);
        assert.equal(await repoNoUser.findTargetAuthorId('post', 1), null);
        assert.equal(await repoNoUser.findTargetAuthorId('comment', 1), null);
        assert.equal(await repoNoUser.findTargetAuthorId('message', 1), null);
        const repoErr = createReportRepository({
          pool: { query: async () => { throw new Error('boom'); } },
        });
        assert.equal(await repoErr.findTargetAuthorId('post', 1), null);
      } finally {
        reportsStore.length = origReportsLen;
      }
    });

    testFn('appealRepository: createAppeal & resolveAppeal (group-appeal all branches)', async () => {
      const origAppealsLen = appealsStore.length;
      try {
        // createAppeal with null userId, invalid contentType, empty defaults
        const repoCreate = createAppealRepository({
          pool: {
            query: async (sql) => {
              if (sql.includes('SELECT id FROM users')) return { rows: [{ id: 'u-first' }] };
              return {
                rows: [{
                  id: 77,
                  content_type: 'post',
                  content_id: 1,
                  original_text: 't',
                  ai_predicted_label: 'Toxic',
                  ai_confidence: 0.9,
                  ai_action_taken: 'warn_user',
                  appeal_reason: 'r',
                  status: 'pending',
                }],
              };
            },
          },
        });
        const created = await repoCreate.createAppeal({ contentType: 'other', contentId: 'non-num' });
        assert.equal(created.fromDb, true);

        // createAppeal DB error -> memory fallback
        const repoCreateErr = createAppealRepository({
          pool: { query: async () => { throw new Error('db fail'); } },
        });
        const memCreated = await repoCreateErr.createAppeal({});
        assert.equal(memCreated.fromDb, false);

        // Helper for group-appeal-* transaction branches
        const makeGroupAppealPool = ({ checkRows, failRefund = false }) => {
          const client = {
            released: false,
            async query(sql) {
              if (sql.includes('FROM community_group_appeals')) return { rows: checkRows };
              if (sql.includes('UPDATE community_group_appeals')) {
                return { rows: [{ ...checkRows[0], status: 'resolved' }] };
              }
              if (failRefund && sql.includes('trust_score')) throw new Error('trust refund failed');
              return { rows: [{ id: 'u1', trust_score: 80, score: 80 }] };
            },
            release() { this.released = true; },
          };
          return { connect: async () => client, query: client.query };
        };

        // 404 not found
        const repo404 = createAppealRepository({ pool: makeGroupAppealPool({ checkRows: [] }) });
        await assert.rejects(
          () => repo404.resolveAppeal({ id: 'group-appeal-99', status: 'approved', reviewerId: 'admin-1' }),
          (e) => e.statusCode === 404
        );

        // 409 already approved & already rejected
        for (const st of ['approved', 'rejected']) {
          const repo409 = createAppealRepository({
            pool: makeGroupAppealPool({ checkRows: [{ id: 1, status: st, post_id: 2, group_id: 3, user_id: 'u1' }] }),
          });
          await assert.rejects(
            () => repo409.resolveAppeal({ id: 'group-appeal-1', status: 'approved', reviewerId: 'admin-1' }),
            (e) => e.statusCode === 409
          );
        }

        // rejected with user_id & without user_id
        for (const uid of ['u1', null]) {
          const repoRej = createAppealRepository({
            pool: makeGroupAppealPool({
              checkRows: [{ id: 1, status: 'pending', post_id: 2, group_id: 3, user_id: uid, post_ai_label: null }],
            }),
          });
          await repoRej.resolveAppeal({ id: 'group-appeal-1', status: 'rejected', reviewerId: 'admin-1' });
        }

        // approved -> Normal (with refund error catch + without user_id), Violence (null content), Hate Speech, Toxic
        for (const [newLabel, uid, failRefund, postContent] of [
          ['Normal', 'u1', false, 'clean'],
          ['Normal', 'u1', true, 'clean'],
          ['Normal', null, false, 'clean'],
          ['Violence', 'u1', false, null],
          ['Violence', null, false, 'bad'],
          ['Hate Speech', 'u1', false, 'hate'],
          ['Toxic', 'u1', false, 'toxic'],
          ['Toxic', null, false, 'toxic'],
        ]) {
          const repoApp = createAppealRepository({
            pool: makeGroupAppealPool({
              checkRows: [{
                id: 5,
                status: 'pending',
                post_id: 9,
                group_id: 4,
                user_id: uid,
                post_content: postContent,
                post_ai_label: 'UnknownLabel',
              }],
              failRefund,
            }),
          });
          await repoApp.resolveAppeal({
            id: 'group-appeal-5',
            status: 'approved',
            newLabel,
            reviewerId: 'admin-1',
            reviewerName: 'Admin',
          });
        }
      } finally {
        appealsStore.length = origAppealsLen;
      }
    });

    testFn('adminRepository: createAiOverride all branches & export/stats fallbacks', async () => {
      const origLen = aiOverrideLogsStore.length;
      try {
        const makeTxPool = (queryFn) => ({
          query: queryFn,
          connect: async () => ({ query: queryFn, release: () => {} }),
        });

        for (const [contentType, correctedLabel, authorRows] of [
          ['post', 'Normal', [{ author_id: 'u1' }]],
          ['post', 'Violence', [{ author_id: 'u1' }]],
          ['comment', 'Toxic', [{ author_id: 'u1' }]],
          ['comment', 'Normal', []],
          ['message', 'Hate Speech', []],
        ]) {
          const repo = createAdminRepository({
            pool: makeTxPool(async (sql) => {
              if (sql.includes('SELECT content, ai_label')) {
                return { rowCount: 1, rows: [{ content: 'orig', ai_label: 'Toxic', ai_confidence: 0.85 }] };
              }
              if (sql.includes('INSERT INTO ai_override_logs')) {
                return {
                  rows: [{
                    id: 1,
                    content_type: contentType,
                    content_id: 10,
                    raw_text: 'orig',
                    original_ai_label: 'Toxic',
                    original_confidence: 0.85,
                    corrected_label: correctedLabel,
                    override_reason: 'r',
                    override_source: 'manual',
                    is_exported_for_retraining: false,
                    created_at: new Date().toISOString(),
                  }],
                };
              }
              if (sql.includes('UPDATE posts') || sql.includes('UPDATE comments')) return { rows: authorRows };
              return { rows: [] };
            }),
          });
          const log = await repo.createAiOverride({
            adminId: 'admin-1',
            contentType,
            contentId: '10',
            correctedLabel,
          });
          assert.ok(log);
        }

        // Invalid contentId / contentType -> 400
        const repoNull = createAdminRepository({ pool: null });
        await assert.rejects(
          () => repoNull.createAiOverride({ adminId: 'a1', contentType: 'invalid_type', contentId: 'abc' }),
          (err) => err.statusCode === 400
        );

        // Missing target row -> 404
        const repoMissing = createAdminRepository({
          pool: makeTxPool(async (sql) => {
            if (sql.includes('SELECT content, ai_label')) return { rowCount: 0, rows: [] };
            return { rows: [] };
          }),
        });
        await assert.rejects(
          () => repoMissing.createAiOverride({ adminId: 'a1', contentType: 'post', contentId: '10' }),
          (err) => err.statusCode === 404
        );

        // Update failure inside transaction rolls back & propagates error
        let rolledBack = false;
        const repoFailUpdate = createAdminRepository({
          pool: makeTxPool(async (sql) => {
            if (sql === 'ROLLBACK') { rolledBack = true; return { rows: [] }; }
            if (sql.includes('SELECT content, ai_label')) return { rowCount: 1, rows: [{ content: 'orig', ai_label: 'Toxic', ai_confidence: 0.9 }] };
            if (sql.includes('INSERT INTO ai_override_logs')) {
              return { rows: [{ id: 1, content_type: 'post', content_id: 10, raw_text: 'orig', original_ai_label: 'Toxic', original_confidence: 0.9, corrected_label: 'Normal', override_reason: 'r', override_source: 'manual', is_exported_for_retraining: false, created_at: new Date().toISOString() }] };
            }
            if (sql.includes('UPDATE posts')) throw new Error('update fail');
            return { rows: [] };
          }),
        });
        await assert.rejects(
          () => repoFailUpdate.createAiOverride({ adminId: 'a1', contentType: 'post', contentId: '10', correctedLabel: 'Normal' }),
          /update fail/
        );
        assert.equal(rolledBack, true);

        // Pool null in-memory fallback
        const fallback1 = await repoNull.createAiOverride({ adminId: 'a1', contentType: 'post', contentId: '10' });
        assert.ok(fallback1.id.startsWith('ovr-'));

        // Empty insert rows -> throws inside transaction
        const repoEmpty = createAdminRepository({
          pool: makeTxPool(async (sql) => {
            if (sql.includes('SELECT content, ai_label')) return { rowCount: 1, rows: [{ content: 'orig', ai_label: 'Normal', ai_confidence: null }] };
            return { rows: [] };
          }),
        });
        await assert.rejects(
          () => repoEmpty.createAiOverride({ adminId: 'a1', contentType: 'post', contentId: '10' }),
          /Không thể lưu lịch sử hiệu chỉnh/
        );

        // findAiOverridesForExport fallback & getStats error propagation
        const repoErr = createAdminRepository({ pool: { query: async () => { throw new Error('db err'); } } });
        const exported = await repoErr.findAiOverridesForExport();
        assert.ok(Array.isArray(exported));
        const allLogs = await repoErr.findAllAiOverrides();
        assert.ok(Array.isArray(allLogs));
        await assert.rejects(() => repoErr.getStats(), /db err/);
      } finally {
        aiOverrideLogsStore.length = origLen;
      }
    });

    testFn('storyRepository: getStoryById & interactWidget all branches', async () => {
      const baseStory = {
        id: 10,
        author_id: 'u-author',
        full_name: null,
        username: null,
        avatar_url: null,
        is_verified: false,
        story_type: 'text',
        privacy: 'public',
        ai_status: 'approved',
        ai_label: 'Normal',
        media_moderation_status: 'safe',
        media_moderation_label: 'safe',
        media_moderation_nsfw: 0.01,
        is_archived: false,
        expires_at: new Date(Date.now() + 3600_000).toISOString(),
        created_at: new Date().toISOString(),
        background_style: '{"color":"#000"}',
      };

      const makeRepo = (storyRows, friendRows = [], viewRows = [], reactRows = []) =>
        createStoryRepository({
          pool: {
            query: async (sql) => {
              if (sql.includes('FROM stories')) return { rows: storyRows };
              if (sql.includes('FROM friendships')) return { rows: friendRows };
              if (sql.includes('FROM story_views')) return { rows: viewRows };
              if (sql.includes('FROM story_reactions')) return { rows: reactRows };
              return { rows: [] };
            },
          },
        });

      assert.equal(await makeRepo([]).getStoryById(1, 'u2'), null);
      assert.equal(await makeRepo([{ ...baseStory, ai_status: 'hidden' }]).getStoryById(1, 'u2'), null);
      assert.equal(await makeRepo([{ ...baseStory, media_moderation_status: 'rejected_hold' }]).getStoryById(1, 'u2'), null);
      assert.equal(await makeRepo([{ ...baseStory, privacy: 'private' }]).getStoryById(1, 'u2'), null);
      assert.equal(await makeRepo([{ ...baseStory, privacy: 'friends' }]).getStoryById(1, null), null);
      assert.equal(await makeRepo([{ ...baseStory, privacy: 'friends' }], []).getStoryById(1, 'u2'), null);

      const expiredMeta = await makeRepo([{ ...baseStory, is_archived: true }]).getStoryById(1, 'u2');
      assert.equal(expiredMeta.isExpired, true);
      assert.equal(expiredMeta.author.name, 'Người dùng');

      const fullStory = await makeRepo(
        [{ ...baseStory, background_style: '{bad-json', media_moderation_nsfw: 0.9, ai_label: 'Toxic' }],
        [{ ok: 1 }],
        [{ ok: 1 }],
        [{ reaction_type: 'like' }, { reaction_type: 'love' }]
      ).getStoryById(1, 'u-author');
      assert.equal(fullStory.isViewed, true);
      assert.equal(fullStory.myReaction, 'love');

      // interactWidget 404
      await assert.rejects(
        () => makeRepo([]).interactWidget({ storyId: 1, userId: 'u2', widgetType: 'poll' }),
        (e) => e.statusCode === 404
      );

      // interactWidget with bad JSON bgStyle + poll A/B/dup + slider first/update/NaN + question + unknown
      let storedBg = '{invalid-json';
      const widgetRepo = createStoryRepository({
        pool: {
          query: async (sql, params) => {
            if (sql.includes('SELECT id, background_style')) return { rows: [{ id: 10, background_style: storedBg }] };
            if (sql.includes('UPDATE stories')) storedBg = params[0];
            return { rows: [] };
          },
        },
      });
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u1', widgetType: 'poll', stickerId: 'p1', option: 'A' });
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u1', widgetType: 'poll', stickerId: 'p1', option: 'B' }); // dup ignored
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u2', widgetType: 'poll', stickerId: 'p1', option: 'B' });
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u1', widgetType: 'slider', value: 'bad' });
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u1', widgetType: 'slider', value: 80 });
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u1', widgetType: 'question', text: 'Hello?' });
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u2', widgetType: 'question' });
      storedBg = null;
      await widgetRepo.interactWidget({ storyId: 10, userId: 'u1', widgetType: 'unknown' });
    });

    testFn('postsController: mapPostToResponse, createComment & editComment all branches', async () => {
      // mapPostToResponse & formatRelativeTime across all time buckets & minimal/full shapes
      const now = Date.now();
      for (const ts of [
        null,
        'not-a-date',
        new Date(now - 10_000).toISOString(),
        new Date(now - 5 * 60_000).toISOString(),
        new Date(now - 3 * 3600_000).toISOString(),
        new Date(now - 3 * 86400_000).toISOString(),
        new Date(now - 10 * 86400_000).toISOString(),
        new Date(now - 20 * 86400_000).toISOString(),
        new Date(now - 90 * 86400_000).toISOString(),
        new Date(now - 400 * 86400_000).toISOString(),
      ]) {
        const mapped = mapPostToResponse({
          id: 1,
          content: 'hi',
          created_at: ts,
          privacy: null,
          is_pinned: true,
          pinned_at: null,
          video_url: 'https://v.mp4',
          video_duration_seconds: null,
          video_width: null,
          video_height: null,
          comments: [
            {
              id: 2,
              parent_id: 1,
              author_id: 'u1',
              content: 'c',
              image_moderation_status: 'approved',
              created_at: ts,
            },
            {
              id: 3,
              parentId: 1,
              author: { id: 'u2', name: 'A', avatar: 'a.jpg', isVerified: true },
              content: 'c2',
              imageLabel: 'Clean',
              isHidden: true,
              isSoftHidden: true,
              aiLabel: 'Toxic',
              aiStatus: 'sensitive',
              created_at: ts,
            },
          ],
          original_post: { id: 9, content: 'orig', created_at: ts },
        }, 'u1');
        assert.equal(mapped.id, '1');
      }

      // createComment & editComment edge branches
      let visiblePostBehavior = async () => ({ id: 1, author_id: 'author-1', image_moderation_status: 'approved' });
      let findCommentResult = { id: 5, post_id: 1, author_id: 'u1', content: 'old', is_hidden: false, ai_status: 'approved', ai_label: 'Normal' };
      let updateCommentResult = { id: 5, post_id: 1, author_id: 'u1', full_name: 'U1', avatar_url: null, content: 'new', ai_label: 'Normal', ai_status: 'approved', created_at: new Date().toISOString() };
      let failPoolQuery = false;

      const fakeRepo = {
        pool: {
          query: async (sql) => {
            if (failPoolQuery) throw new Error('pool fail');
            if (sql.includes('user_settings')) return { rows: [{ filter_keywords: 'badword,spammer' }] };
            return { rows: [{ score: 80 }] };
          },
        },
        findById: async () => ({ id: 1, author_id: 'author-1' }),
        findCommentById: async () => findCommentResult,
        createComment: async (data) => ({
          id: 99,
          author_id: data.authorId,
          full_name: 'U1',
          avatar_url: null,
          content: data.content,
          image_url: data.imageUrl,
          is_hidden: data.isHidden,
          is_soft_hidden: data.isSoftHidden,
          ai_label: data.aiLabel,
          ai_status: data.aiStatus,
          parent_id: data.parentId,
          image_moderation_status: data.imageModeration?.decision || null,
          created_at: new Date().toISOString(),
        }),
        updateComment: async () => updateCommentResult,
      };

      const ctrl = createPostsController({
        postService: { getVisiblePost: (...a) => visiblePostBehavior(...a) },
        postRepository: fakeRepo,
        imageModerationClient: async () => ({ decision: 'rejected', label: 'violence', scores: { safe: 0.05, nsfw: 0.05, violence: 0.9 } }),
      });

      const run = async (fn, req) => {
        const res = createRes();
        let nextErr = null;
        await fn(req, res, (e) => { nextErr = e; });
        return { res, nextErr };
      };

      // 409 rejected_admin, 409 thrown, 404 thrown
      visiblePostBehavior = async () => ({ id: 1, author_id: 'author-1', image_moderation_status: 'rejected_admin' });
      assert.equal((await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: { content: 'hi' } })).res.statusCode, 409);

      visiblePostBehavior = async () => { const e = new Error('conflict'); e.statusCode = 409; throw e; };
      assert.equal((await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: { content: 'hi' } })).res.statusCode, 409);

      visiblePostBehavior = async () => { const e = new Error('not found'); e.statusCode = 404; throw e; };
      assert.equal((await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: { content: 'hi' } })).res.statusCode, 404);

      visiblePostBehavior = async () => ({ id: 1, author_id: 'author-1', image_moderation_status: 'approved' });

      // banned, cooldown, empty body, bad parentId
      assert.equal((await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1', status: 'banned' }, body: { content: 'hi' } })).res.statusCode, 403);
      assert.equal((await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1', status: 'cooldown', cooldown_until: new Date(Date.now() + 60_000).toISOString() }, body: { content: 'hi' } })).res.statusCode, 403);
      assert.equal((await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: {} })).res.statusCode, 400);

      findCommentResult = { id: 5, post_id: 999, is_hidden: false };
      assert.equal((await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: { content: 'hi', parentId: '5' } })).res.statusCode, 404);

      // Author keyword blacklist: array, string, DB user_settings, nudge & forceComment (with pool fail catch)
      let r = await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: { content: 'contains badkw here', authorFilterKeywords: ['badkw'] } });
      assert.equal(r.res.body.nudge, true);

      r = await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: { content: 'contains badkw here', authorFilterKeywords: 'badkw,other', forceComment: true } });
      assert.equal(r.res.body.isAuthorBlacklisted, true);

      // DB settings blacklist
      r = await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'u1' }, body: { content: 'this is spammer text' } });
      assert.equal(r.res.body.nudge, true);

      // AI violence nudge & forceComment -> 403 cooldown
      r = await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'author-1' }, body: { content: 'tao sẽ giết mày', imageUrl: 'https://res.cloudinary.com/demo/v.jpg' } });
      assert.equal(r.res.body.nudge, true);

      r = await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'author-1' }, body: { content: 'tao sẽ giết mày', imageUrl: 'https://res.cloudinary.com/demo/v.jpg', forceComment: true } });
      assert.equal(r.res.statusCode, 403);

      // AI hate speech nudge & toxic nudge
      r = await run(ctrl.createComment, { params: { postId: '1' }, user: { id: 'author-1' }, body: { content: 'đồ ngu khốn nạn' } });
      assert.equal(r.res.body.nudge, true);

      // editComment: 401, 403 banned, 403 cooldown, 404 wrong post, 403 not owner, 403 hidden, 400 empty, 404 update null
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: null, body: {} })).res.statusCode, 401);
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1', status: 'banned' }, body: {} })).res.statusCode, 403);
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1', status: 'cooldown', cooldown_until: new Date(Date.now() + 60_000).toISOString() }, body: {} })).res.statusCode, 403);

      findCommentResult = null;
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1' }, body: { content: 'x' } })).res.statusCode, 404);

      findCommentResult = { id: 5, post_id: 1, author_id: 'other', is_hidden: false };
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1' }, body: { content: 'x' } })).res.statusCode, 403);

      findCommentResult = { id: 5, post_id: 1, author_id: 'u1', is_hidden: true };
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1' }, body: { content: 'x' } })).res.statusCode, 403);

      findCommentResult = { id: 5, post_id: 1, author_id: 'u1', is_hidden: false, ai_status: 'approved', image_url: null };
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1' }, body: { content: '   ' } })).res.statusCode, 400);

      updateCommentResult = null;
      assert.equal((await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1' }, body: { content: 'Bình luận lịch sự đã chỉnh sửa' } })).res.statusCode, 404);

      // editComment nudge + forceComment with trust penalty error catch
      updateCommentResult = { id: 5, post_id: 1, author_id: 'u1', full_name: 'U1', avatar_url: null, content: 'đồ ngu khốn nạn', ai_label: 'Toxic', ai_status: 'sensitive', created_at: new Date().toISOString() };
      r = await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1' }, body: { content: 'đồ ngu khốn nạn' } });
      assert.equal(r.res.body.nudge, true);

      failPoolQuery = true;
      r = await run(ctrl.editComment, { params: { postId: '1', commentId: '5' }, user: { id: 'u1' }, body: { content: 'đồ ngu khốn nạn', forceComment: true } });
      assert.equal(r.res.statusCode, 200);
    });

    testFn('postService & storyService: auth, sanction, media validation, pool=null & hidden visibility branches', async () => {
      const postSvc = createPostService({
        postRepository: {
          pool: null,
          createPost: async (p) => ({ id: 'post-abc', ...p }),
          findVisiblePosts: async () => [],
          findById: async () => ({
            id: 1,
            author_id: 'other',
            ai_status: 'hidden',
            author_name: null,
            author_username: null,
            author_avatar: null,
            ai_label: null,
          }),
        },
        moderationHook: async () => ({ label: 'Violence', confidence: 0.99 }),
        imageModerationClient: async () => ({ decision: 'rejected', label: 'violence', scores: { safe: 0.01, nsfw: 0.01, violence: 0.98 } }),
      });

      await assert.rejects(() => postSvc.createPost({ user: null, content: 'hi' }), (e) => e.statusCode === 401);
      await assert.rejects(() => postSvc.createPost({ user: { id: 'u1', status: 'banned' }, content: 'hi' }), (e) => e.statusCode === 403);
      await assert.rejects(() => postSvc.createPost({ user: { id: 'u1', status: 'cooldown', cooldown_until: null }, content: 'hi' }), (e) => e.statusCode === 403);
      await assert.rejects(() => postSvc.createPost({ user: { id: 'u1' }, imageUrl: 'https://a.jpg', videoUrl: 'https://v.mp4' }), (e) => e.statusCode === 400);
      await assert.rejects(() => postSvc.createPost({ user: { id: 'u1' }, videoUrl: 'https://v.mp4', videoDurationSeconds: 0 }), (e) => e.statusCode === 400);

      // Hidden video post with forcePost + pool=null
      await assert.rejects(
        () => postSvc.createPost({
          user: { id: 'u1', status: 'active' },
          content: 'tao sẽ giết mày',
          videoUrl: 'https://v.mp4',
          videoDurationSeconds: 10,
          videoThumbnailUrl: null,
          videoWidth: 720,
          videoHeight: 1280,
          videoModeration: { decision: 'rejected_hold', label: 'violence', summary: 'v' },
          forcePost: true,
        }),
        (e) => e.statusCode === 403
      );

      // Visible posts & hidden post by non-author non-admin (returns redacted placeholder)
      assert.deepEqual(await postSvc.listVisiblePosts({ user: null }), []);
      const hiddenView = await postSvc.getVisiblePost({ user: { id: 'u1', role: 'USER' }, postId: 1 });
      assert.equal(hiddenView.author.name, 'Người dùng');
      const adminView = await postSvc.getVisiblePost({ user: { id: 'admin-1', role: 'ADMIN' }, postId: 1 });
      assert.equal(adminView.id, 1);

      // storyService edge branches
      const storySvc = createStoryService({
        storyRepository: {
          pool: null,
          createStory: async (s) => ({ id: 'story-1', ...s }),
          listFeedStories: async () => [],
          listUserStories: async () => [],
          getStoryById: async () => ({ id: 1, author_id: 'other', ai_status: 'hidden' }),
          markStoryAsViewed: async () => ({ ok: true }),
          reactToStory: async () => ({ reactions: null }),
          deleteStory: async () => ({ deleted: true }),
          interactWidget: async (x) => x,
        },
        imageModerationClient: async () => ({ decision: 'rejected', label: 'violence', scores: { safe: 0.01, nsfw: 0.01, violence: 0.98 } }),
      });

      await assert.rejects(() => storySvc.createStory({ user: null, storyType: 'text', textContent: 'hi' }), (e) => e.statusCode === 401);
      await assert.rejects(() => storySvc.createStory({ user: { id: 'u1', status: 'banned' }, storyType: 'text', textContent: 'hi' }), (e) => e.statusCode === 403);
      await assert.rejects(() => storySvc.createStory({ user: { id: 'u1', status: 'cooldown', cooldown_until: null }, storyType: 'text', textContent: 'hi' }), (e) => e.statusCode === 403);

      assert.deepEqual(await storySvc.listFeedStories({ user: null }), []);
      assert.deepEqual(await storySvc.getUserStories({ targetUserId: 'u2', user: null }), []);
      await assert.rejects(() => storySvc.listMyArchive({ user: null }), (e) => e.statusCode === 401);
      await assert.rejects(() => storySvc.getStoryById({ storyId: 1, user: { id: 'u1', role: 'USER' } }), (e) => e.statusCode === 403);
      assert.equal((await storySvc.viewStory({ storyId: 1, user: null })).success, false);
      await assert.rejects(() => storySvc.getStoryViewers({ storyId: 1, user: null }), (e) => e.statusCode === 401);
      await assert.rejects(() => storySvc.reactToStory({ storyId: 1, user: null, reactionType: 'like' }), (e) => e.statusCode === 401);
      await assert.rejects(() => storySvc.deleteStory({ storyId: 1, user: null }), (e) => e.statusCode === 401);
      await assert.rejects(() => storySvc.interactWidget({ storyId: 1, user: null, widgetType: 'poll' }), (e) => e.statusCode === 401);
      await storySvc.interactWidget({ storyId: 1, user: { id: 'u1' }, widgetType: 'poll' });
      await storySvc.deleteStory({ storyId: 1, user: { id: 'a1', isAdmin: true } });
    });

    testFn('communityGroupsRepository & postRepository: empty/null/branch edge paths', async () => {
      const emptyPool = {
        query: async () => ({ rows: [] }),
        connect: async () => ({
          query: async () => ({ rows: [] }),
          release() {},
        }),
      };

      const cgRepo = createCommunityGroupsRepository({ pool: emptyPool });
      assert.equal(await cgRepo.updateGroupSettings({ groupId: 1, name: 'G', description: '', rules: '', privacy: 'public', isDiscoverable: true, postApprovalMode: 'none', actorId: 'u1' }), null);
      assert.equal(await cgRepo.updateGroupPrivacy({ groupId: 1, privacy: 'public', actorId: 'u1' }), null);
      assert.equal(await cgRepo.setPostPinned({ groupId: 1, postId: 1, isPinned: false, actorId: 'u1' }), null);
      assert.equal(await cgRepo.reviewPost({ groupId: 1, postId: 1, reviewerId: 'u1', decision: 'approved' }), null);
      assert.equal(await cgRepo.reviewReport({ groupId: 1, reportId: 1, reviewerId: 'u1', status: 'dismissed' }), null);

      // Also test public privacy promotion branch on updateGroupSettings & updateGroupPrivacy
      const pubPool = {
        query: async () => ({ rows: [{ id: '1', name: 'G', privacy: 'public' }] }),
        connect: async () => ({
          query: async () => ({ rows: [{ id: '1', name: 'G', privacy: 'public' }] }),
          release() {},
        }),
      };
      const pubRepo = createCommunityGroupsRepository({ pool: pubPool });
      assert.ok(await pubRepo.updateGroupSettings({ groupId: 1, name: 'G', description: '', rules: '', privacy: 'public', isDiscoverable: true, postApprovalMode: 'none', actorId: 'u1' }));
      assert.ok(await pubRepo.updateGroupPrivacy({ groupId: 1, privacy: 'public', actorId: 'u1' }));
      assert.ok(await pubRepo.setPostPinned({ groupId: 1, postId: 1, isPinned: false, actorId: 'u1' }));

      // reviewReport for post & comment with resolved_violation and authorTrustPenalty = 0 vs > 0
      for (const [targetType, status, penalty] of [
        ['post', 'resolved_violation', 0],
        ['post', 'resolved_violation', 15],
        ['comment', 'resolved_violation', 10],
        ['comment', 'dismissed', 0],
      ]) {
        const client = {
          query: async (sql) => {
            if (sql.includes('UPDATE community_group_reports')) {
              return { rows: [{ id: 1, targetType, targetId: 2, parentPostId: 3, reporterId: 'u-rep', status }] };
            }
            if (sql.includes('UPDATE community_group_posts') || sql.includes('UPDATE community_group_comments')) {
              return { rows: [{ authorId: 'u-auth' }] };
            }
            return { rows: [{ id: 'u-auth', score: 90 }] };
          },
          release() {},
        };
        const rRepo = createCommunityGroupsRepository({ pool: { query: client.query, connect: async () => client } });
        const reviewed = await rRepo.reviewReport({
          groupId: 1,
          reportId: 1,
          reviewerId: 'u-mod',
          status,
          adminNotes: '',
          authorTrustPenalty: penalty,
        });
        assert.ok(reviewed);
      }

      // postRepository null/empty & rich sorting/reaction/media branches
      const pRepo = createPostRepository({ pool: emptyPool });
      assert.equal(await pRepo.findById('not-a-number', null), null);
      assert.equal(await pRepo.findById(999, null), null);
      await assert.rejects(
        () => pRepo.updatePost({ postId: 999, authorId: 'u1', content: 'hi' }),
        (e) => e.statusCode === 404
      );
      assert.equal(await pRepo.updateComment({ postId: 1, commentId: 999, authorId: 'u1', content: 'hi' }), null);

      // postRepository: createPost (privacy omitted vs set), updatePost (default ai fields), createComment (nsfw & violence), sharePost & findById with comments sorting
      const richPool = {
        connect: async () => ({ query: (...a) => richPool.query(...a), release() {} }),
        query: async (sql, params) => {
          if (sql.includes('INSERT INTO posts')) {
            return { rows: [{ id: 50, author_id: 'u1', content: 'x', privacy: 'friends' }] };
          }
          if (sql.includes('UPDATE posts')) {
            return { rows: [{ id: 50, author_id: 'u1', content: 'upd' }] };
          }
          if (sql.includes('INSERT INTO comments')) {
            return { rows: [{ id: 60, post_id: 50, author_id: 'u1', content: 'c' }] };
          }
          if (sql.includes('FROM comments') && sql.includes('WHERE c.id =')) {
            return { rows: [] };
          }
          if (sql.includes('FROM posts p') && sql.includes('WHERE p.id =')) {
            if (Number(params?.[0]) === 999) return { rows: [] };
            return {
              rows: [{
                id: 50,
                author_id: 'u1',
                content: 'hello',
                original_post_id: 999,
                created_at: new Date().toISOString(),
              }],
            };
          }
          if (sql.includes('FROM comments c') && sql.includes('post_id = ANY')) {
            return {
              rows: [
                { id: 'nan-a', post_id: 50, author_id: 'u1', is_soft_hidden: true, created_at: null },
                { id: 'nan-b', post_id: 50, author_id: 'u1', is_soft_hidden: false, created_at: null },
                { id: 10, post_id: 50, author_id: 'u1', is_soft_hidden: false, created_at: null, createdAt: null },
                { id: 12, post_id: 50, author_id: 'u1', is_soft_hidden: true, created_at: new Date().toISOString() },
              ],
            };
          }
          if (sql.includes('FROM post_reactions') && sql.includes('GROUP BY')) {
            return { rows: [{ post_id: 50, reaction_type: 'like', count: null }] };
          }
          if (sql.includes('FROM comment_reactions') && sql.includes('GROUP BY')) {
            return { rows: null };
          }
          if (sql.includes('FROM comment_reactions') && sql.includes('user_id =')) {
            return { rows: null };
          }
          return { rows: [] };
        },
      };
      const richPRepo = createPostRepository({ pool: richPool });
      await richPRepo.createPost({ authorId: 'u1', content: 'no privacy arg' });
      await richPRepo.createPost({ authorId: 'u1', content: 'with privacy', privacy: 'friends' });
      await richPRepo.updatePost({ postId: 50, authorId: 'u1', content: 'upd' });
      await richPRepo.createComment({
        postId: 50,
        authorId: 'u1',
        content: 'nsfw img',
        imageUrl: 'https://a.jpg',
        imageModeration: { decision: 'sensitive', scores: { nsfw: 0.9, violence: 0.01 } },
      });
      await richPRepo.createComment({
        postId: 50,
        authorId: 'u1',
        content: 'viol img',
        imageUrl: 'https://v.jpg',
        imageModeration: { decision: 'rejected', scores: { nsfw: 0.01, violence: 0.95 } },
      });
      const foundPost = await richPRepo.findById(50, 'u1');
      assert.ok(foundPost);
      assert.equal(foundPost.original_post, null);

      const sharedRes = await richPRepo.sharePost({ sharerId: 'u1', originalPostId: 999, content: 'share' });
      assert.ok(sharedRes);
    });

    testFn('imageModerationReviewService: story contentType, invalid type & 409 update branches', async () => {
      assert.equal((await appealImageModeration({ pool: null, contentType: 'invalid', contentId: 1, authorId: 'u1' })).statusCode, 400);
      assert.equal((await reviewImageModeration({ pool: null, contentType: 'invalid', contentId: 1, decision: 'approved', reviewerId: 'a1' })).statusCode, 400);

      const makeStoryReviewPool = ({ existingRow, updateRows }) => {
        const client = {
          async query(sql) {
            if (sql.includes('FOR UPDATE')) return { rows: existingRow ? [existingRow] : [] };
            if (sql.includes('UPDATE stories')) return { rows: updateRows };
            return { rows: [] };
          },
          release() {},
        };
        return { connect: async () => client, query: client.query };
      };

      // appeal story: fallback to media_processing_status + empty UPDATE -> 409
      const resAppeal409 = await appealImageModeration({
        pool: makeStoryReviewPool({
          existingRow: {
            id: 7,
            author_id: 'u1',
            content: 'story',
            image_moderation_status: null,
            media_processing_status: 'rejected_hold',
            image_moderation_appealed_at: null,
          },
          updateRows: [],
        }),
        contentType: 'story',
        contentId: 7,
        authorId: 'u1',
      });
      assert.equal(resAppeal409.statusCode, 409);

      // appeal story success
      const resAppealOk = await appealImageModeration({
        pool: makeStoryReviewPool({
          existingRow: {
            id: 7,
            author_id: 'u1',
            content: 'story',
            image_moderation_status: null,
            media_processing_status: 'rejected_hold',
            image_moderation_appealed_at: null,
          },
          updateRows: [{ id: 7 }],
        }),
        contentType: 'story',
        contentId: 7,
        authorId: 'u1',
      });
      assert.equal(resAppealOk.ok, true);

      // review story: empty UPDATE -> 409 & success
      const resRev409 = await reviewImageModeration({
        pool: makeStoryReviewPool({
          existingRow: {
            id: 7,
            author_id: 'u1',
            content: 'story',
            image_moderation_status: null,
            media_processing_status: 'pending_review',
            image_moderation_appealed_at: null,
          },
          updateRows: [],
        }),
        contentType: 'story',
        contentId: 7,
        stage: 'first',
        decision: 'safe',
        reviewerId: 'admin-1',
      });
      assert.equal(resRev409.statusCode, 409);

      const resRevOk = await reviewImageModeration({
        pool: makeStoryReviewPool({
          existingRow: {
            id: 7,
            author_id: 'u1',
            content: 'story',
            image_moderation_status: null,
            media_processing_status: 'pending_review',
            image_moderation_appealed_at: null,
          },
          updateRows: [{ id: 7 }],
        }),
        contentType: 'story',
        contentId: 7,
        stage: 'first',
        decision: 'safe',
        reviewerId: 'admin-1',
      });
      assert.equal(resRevOk.ok, true);
    });

    testFn('communityGroupsService: validation, null returns, error catches & settings branches', async () => {
      const uid = '11111111-1111-4111-8111-111111111111';
      const user = { id: uid, role: 'USER', status: 'active' };
      const baseGroup = {
        id: '1',
        name: 'G',
        description: null,
        rules: null,
        privacy: 'private',
        isDiscoverable: false,
        membershipStatus: 'active',
        currentRole: 'owner',
        postApprovalMode: 'manual',
      };

      const nullRepo = {
        listGroups: async () => [],
        findGroup: async () => baseGroup,
        findGroupById: async () => baseGroup,
        listPosts: async () => [],
        listGroupPosts: async () => [],
        updatePostApprovalMode: async () => null,
        createPostComment: async () => ({ id: '1', content: 'ok' }),
        createPost: async () => null,
        findPostForReview: async () => ({ id: '10', groupId: '1', authorId: uid, content: 'old', reviewStatus: 'pending', aiLabel: null }),
        findApprovedPost: async () => ({ id: '10', groupId: '1', authorId: uid, content: 'old', reviewStatus: 'approved', aiLabel: 'Normal' }),
        findPostById: async () => ({ id: '10', groupId: '1', authorId: uid, content: 'old', reviewStatus: 'pending', aiLabel: null }),
        updatePost: async () => null,
        deletePost: async () => null,
        reviewPost: async () => null,
        createReport: async () => { throw new Error('unexpected db err'); },
        findReport: async () => ({ id: '5', groupId: '1', targetType: 'comment', targetId: '2', status: 'pending', commentImageModeration: { decision: 'sensitive' } }),
        findReportById: async () => ({ id: '5', groupId: '1', targetType: 'comment', targetId: '2', status: 'pending', commentImageModeration: { decision: 'sensitive' } }),
        reviewReport: async () => null,
        createAppeal: async () => { const e = new Error('dup'); e.code = '23505'; throw e; },
        updateGroupPrivacy: async () => null,
        updateGroupSettings: async () => null,
        setPostPinned: async () => null,
      };

      const svc = createCommunityGroupsService({
        repository: nullRepo,
        moderateTextContent: async () => ({ label: null, confidence: 'nan', action: 'weird', source: null }),
        moderateImageUrl: async () => ({ decision: 'sensitive', confidenceLabel: 'Nhạy cảm', label: 'nsfw', scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 } }),
      });

      // Invalid IDs
      await assert.rejects(() => svc.getGroup({ groupId: '', user }), (e) => e.statusCode === 400);
      await assert.rejects(() => svc.deletePost({ groupId: '1', postId: '', user }), (e) => e.statusCode === 400);
      await assert.rejects(() => svc.reviewPost({ groupId: '1', postId: '', decision: 'approved', user }), (e) => e.statusCode === 400);
      await assert.rejects(() => svc.reviewReport({ groupId: '1', reportId: '', status: 'dismissed', user }), (e) => e.statusCode === 400);
      await assert.rejects(() => svc.updateMemberRole({ groupId: '1', targetUserId: '', role: 'admin', user }), (e) => e.statusCode === 400);

      // listGroups & listPosts with null user
      assert.deepEqual(await svc.listGroups({ user: null, search: ' test ' }), []);
      assert.deepEqual(await svc.listPosts({ groupId: '1', user: null }), []);

      // createGroup non-string name
      await assert.rejects(() => svc.createGroup({ name: null, user }), (e) => e.statusCode === 400);

      // updatePostApprovalMode -> 409 when null
      await assert.rejects(() => svc.updatePostApprovalMode({ groupId: '1', postApprovalMode: 'automatic', user }), (e) => e.statusCode === 409);

      // createPostComment with image only (non-string content) & no findPostComment on repo
      const c = await svc.createPostComment({ groupId: '1', postId: '10', content: null, imageUrl: 'https://res.cloudinary.com/demo/a.jpg', user });
      assert.ok(c);

      // createPost / editPost / deletePost null returns
      await assert.rejects(() => svc.createPost({ groupId: '1', content: null, imageUrl: 'https://res.cloudinary.com/demo/a.jpg', user }), (e) => e.statusCode === 500);
      await assert.rejects(() => svc.editPost({ groupId: '1', postId: '10', content: null, imageUrl: 'https://res.cloudinary.com/demo/a.jpg', user }), (e) => e.statusCode === 500);
      await assert.rejects(() => svc.deletePost({ groupId: '1', postId: '10', user }), (e) => e.statusCode === 404);

      // reviewPost -> 409 when null
      await assert.rejects(() => svc.reviewPost({ groupId: '1', postId: '10', decision: 'rejected', reason: '', user }), (e) => e.statusCode === 409);

      // createReport non-23505 rethrow & reviewReport null -> 409
      const repSvc = createCommunityGroupsService({
        repository: {
          ...nullRepo,
          findPostById: async () => ({ id: '10', groupId: '1', authorId: '22222222-2222-4222-8222-222222222222', status: 'approved', reviewStatus: 'approved' }),
        },
        moderateTextContent: async () => ({ label: 'Normal', confidence: 0.9, action: 'allow' }),
      });
      await assert.rejects(() => repSvc.createReport({ groupId: '1', targetType: 'post', targetId: '10', reason: 'toxic', user }), /unexpected db err/);
      await assert.rejects(() => svc.reviewReport({ groupId: '1', reportId: '5', decision: 'resolved_violation', user }), (e) => e.statusCode === 409);

      // createAppeal empty reason + 23505 -> 409 + non-23505 rethrow
      await assert.rejects(() => svc.createAppeal({ groupId: '1', postId: '10', appealReason: null, user }), (e) => e.statusCode === 400);
      const rejPostRepo = {
        ...nullRepo,
        findPost: async () => ({ id: '10', groupId: '1', authorId: uid, status: 'rejected', reviewStatus: 'rejected' }),
        findPostById: async () => ({ id: '10', groupId: '1', authorId: uid, status: 'rejected', reviewStatus: 'rejected' }),
      };
      const svcDup = createCommunityGroupsService({ repository: rejPostRepo, moderateTextContent: async () => ({ label: 'Normal', confidence: 0.9, action: 'allow' }) });
      await assert.rejects(() => svcDup.createAppeal({ groupId: '1', postId: '10', appealReason: 'please review again', user }), (e) => e.statusCode === 409);

      const svcErr = createCommunityGroupsService({
        repository: { ...rejPostRepo, createAppeal: async () => { throw new Error('appeal db boom'); } },
        moderateTextContent: async () => ({ label: 'Normal', confidence: 0.9, action: 'allow' }),
      });
      await assert.rejects(() => svcErr.createAppeal({ groupId: '1', postId: '10', appealReason: 'please review again', user }), /appeal db boom/);

      // updateGroupPrivacy, updateGroupSettings (private with undefined isDiscoverable/description), togglePinPost -> 404 when null
      await assert.rejects(() => svc.updateGroupPrivacy({ groupId: '1', privacy: 'public', user }), (e) => e.statusCode === 404);
      await assert.rejects(() => svc.updateGroupSettings({ groupId: '1', name: 'New Name', privacy: 'private', postApprovalMode: 'manual', user }), (e) => e.statusCode === 404);
      await assert.rejects(() => svc.togglePinPost({ groupId: '1', postId: '10', isPinned: true, user }), (e) => e.statusCode === 404);
    });

    testFn('userRepository & usersController: cooldown, pagination, role, trust & post formatting branches', async () => {
      const uid = '11111111-1111-4111-8111-111111111111';
      const uRepo = createUserRepository({
        pool: {
          query: async (sql) => {
            if (sql.includes('FROM users') && sql.includes('WHERE id =')) {
              return { rows: [{ id: uid, status: 'cooldown', cooldown_until: null, role: null, trust_score: null }] };
            }
            if (sql.includes('COUNT(*)::int AS total')) return { rows: [] };
            if (sql.includes('COUNT(*)::int AS count')) return { rows: [] };
            if (sql.includes('FROM posts p')) {
              return { rows: [{ id: 1, author_id: uid, content: 'p', created_at: new Date().toISOString() }] };
            }
            if (sql.includes('FROM comment_reactions')) return { rows: null };
            return { rows: [] };
          },
        },
      });

      const foundU = await uRepo.findById(uid);
      assert.ok(foundU);
      const foundProf = await uRepo.findProfileById(uid);
      assert.ok(foundProf);
      const uPosts = await uRepo.findUserPosts(uid, uid);
      assert.equal(uPosts.length, 1);
      const paged = await uRepo.findAllUsers({ page: 'bad', limit: 'bad' });
      assert.equal(paged.totalPages, 1);
      assert.equal(await uRepo.countAdmins(), 0);

      // updateUserRole with adminCount <= 1
      const adminRepo = createUserRepository({
        pool: {
          query: async (sql) => {
            if (sql.includes('FROM users') && sql.includes('WHERE id =')) return { rows: [{ id: uid, role: 'ADMIN' }] };
            if (sql.includes('COUNT(*)::int')) return { rows: [{ count: 1 }] };
            return { rows: [{ id: uid, role: 'user', trust_score: 50 }] };
          },
        },
      });
      await assert.rejects(() => adminRepo.updateUserRole({ targetUserId: uid, newRole: 'user', actorId: 'actor-1' }), (e) => e.statusCode === 400);

      // updateTrustScore with null trust_score, empty reason, null actorId
      const trustRepo = createUserRepository({
        pool: {
          query: async (sql) => {
            if (sql.includes('SELECT id, trust_score')) return { rows: [{ id: uid, trust_score: null }] };
            return { rows: [{ id: uid, trust_score: 80 }] };
          },
          connect: async () => ({
            query: async (sql) => {
              if (sql.includes('SELECT id, trust_score')) return { rows: [{ id: uid, trust_score: null }] };
              return { rows: [{ id: uid, trust_score: 80 }] };
            },
            release() {},
          }),
        },
      });
      await trustRepo.updateTrustScore({ targetUserId: uid, trustScore: 80, reason: '', actorId: null });

      // updateSanctionStatus self temporary_ban -> 400
      await assert.rejects(
        () => uRepo.updateSanctionStatus({ targetUserId: uid, action: 'temporary_ban', actorId: uid }),
        (e) => e.statusCode === 400
      );

      // formatUserProfile & usersController branches
      const prof = formatUserProfile({ id: uid, email: null, full_name: 'U', username: 'u' }, { isOwner: true });
      assert.equal(prof.email, '');

      const uCtrl = createUsersController({
        userRepository: {
          findAllUsers: async () => ({ users: [{ id: uid, trust_score: null, full_name: 'U', username: 'u', role: 'USER', status: 'active' }], pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } }),
          updateUserRole: async () => ({ id: uid, role: 'moderator' }),
          updateTrustScore: async () => ({ id: uid, trust_score: 80 }),
          updateSanctionStatus: async () => ({ id: uid, status: 'active' }),
          updateProfile: async () => ({ id: uid }),
          findUserPosts: async () => [{
            id: 1,
            author_id: uid,
            content: 'c',
            created_at: new Date().toISOString(),
            orig_id: 2,
            orig_content: 'o',
            orig_likes_count: null,
            orig_privacy: null,
            comments: [
              { id: 10, parentId: 1, author: { id: uid }, content: 'a', created_at: new Date().toISOString() },
              { id: 11, parent_id: 1, content: 'b', created_at: new Date().toISOString() },
            ],
          }],
        },
      });

      const runC = async (fn, req) => {
        const res = createRes();
        let nextErr = null;
        await fn(req, res, (e) => { nextErr = e; });
        return { res, nextErr };
      };
      assert.equal((await runC(uCtrl.listUsers, { query: {} })).res.statusCode, 200);
      await runC(uCtrl.updateRole, { params: { userId: uid }, body: { role: 'supergod' }, user: { id: 'a1' } });
      const badTrust = await runC(uCtrl.updateTrustScore, { params: { userId: uid }, body: undefined, user: undefined });
      assert.equal(badTrust.nextErr?.statusCode || badTrust.res.statusCode, 400);
      assert.equal((await runC(uCtrl.updateSanction, { params: { userId: uid }, body: { action: 'clear_cooldown' }, user: { id: 'a1' } })).res.statusCode, 200);
      assert.equal((await runC(uCtrl.updateProfile, { params: { userId: uid }, body: undefined, user: { id: uid } })).res.statusCode, 200);
      assert.equal((await runC(uCtrl.getUserPosts, { params: { userId: uid }, user: { id: uid } })).res.statusCode, 200);
    });

    testFn('postService editPost, deletePost & pinPost extra branches', async () => {
      const editSvc = createPostService({
        postRepository: {
          pool: null,
          findById: async () => ({
            id: 10,
            author_id: 'u1',
            content: 'old',
            image_url: 'https://a.jpg',
            image_moderation_status: 'approved',
            image_moderation_label: null,
            ai_label: null,
          }),
          updatePost: async (d) => ({ id: 'post-nonnum', ...d }),
          setPinStatus: async () => null,
        },
        moderationHook: async () => ({ label: 'Violence', confidence: 0.99 }),
        imageModerationClient: async () => ({ decision: 'rejected', label: 'violence', scores: { safe: 0.01, nsfw: 0.01, violence: 0.98 } }),
      });

      // editPost violence with pool=null -> forcePost 403
      await assert.rejects(
        () => editSvc.editPost({
          user: { id: 'u1', status: 'active' },
          postId: 10,
          content: 'tao sẽ giết mày',
          imageUrl: 'https://v.jpg',
          forcePost: true,
        }),
        (e) => e.statusCode === 403
      );

      // editPost with existing image kept & non-violent update
      const softSvc = createPostService({
        postRepository: {
          pool: { query: async () => ({ rows: [{ score: 80 }] }) },
          findById: async () => ({
            id: 10,
            author_id: 'u1',
            content: 'old',
            image_url: 'https://a.jpg',
            image_moderation_status: 'approved',
            image_moderation_label: null,
            ai_label: null,
          }),
          updatePost: async (d) => ({ id: 'post-abc', ...d }),
          setPostPinned: async () => null,
        },
        moderationHook: { afterPostCreated: async () => {}, afterPostEdited: async () => {} },
        imageModerationClient: async () => ({ decision: 'sensitive', label: 'nsfw', scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 } }),
      });
      await softSvc.editPost({
        user: { id: 'u1', status: 'active' },
        postId: 10,
        content: 'đồ ngu',
        imageUrl: 'https://a.jpg',
        forcePost: true,
      });

      // togglePinPost when setPostPinned returns null & when existingPost is null
      await assert.rejects(
        () => softSvc.togglePinPost({ user: { id: 'u1' }, postId: 10, isPinned: true }),
        (e) => e.statusCode === 409
      );
      const missingSvc = createPostService({
        postRepository: { pool: null, findById: async () => null },
      });
      await assert.rejects(
        () => missingSvc.togglePinPost({ user: { id: 'u1' }, postId: 999, isPinned: true }),
        (e) => e.statusCode === 404
      );
    });

    testFn('Final branch boost: postRepository, communityGroupsRepository & storyService remaining branches', async () => {
      const emptyPool = {
        query: async () => ({ rows: [] }),
        connect: async () => ({ query: async () => ({ rows: [] }), release() {} }),
      };

      // 1. postRepository null/invalid/comment/reaction/sort branches
      const pEmpty = createPostRepository({ pool: emptyPool });
      assert.equal(await pEmpty.findByIdForOwnerAction(999), null);
      assert.equal(await pEmpty.findCommentById('bad'), null);
      assert.equal(await pEmpty.findCommentById(999), null);
      assert.equal(await pEmpty.updateComment({ postId: 'bad', commentId: 'bad', authorId: 'u1', content: 'x' }), null);
      assert.equal(await pEmpty.updateComment({ postId: 1, commentId: 1, authorId: 'u1', content: null, aiLabel: 'Normal', aiConfidence: 0.9, isHidden: false, isSoftHidden: false, aiStatus: 'approved' }), null);
      await assert.rejects(() => pEmpty.deletePost({ postId: 999, authorId: 'u1' }), (e) => e.statusCode === 404);
      await assert.rejects(
        () => pEmpty.createComment({ postId: 1, authorId: 'u1', parentId: 'bad', content: 'x' }),
        (e) => e.statusCode === 400
      );

      // Rich postRepository: updatePost with aiStatus/aiLabel/imageModeration, createComment with parentId+isHidden, findVisiblePosts with comments & reactions
      const pRich = createPostRepository({
        pool: {
          query: async (sql) => {
            if (sql.includes('UPDATE posts')) return { rows: [{ id: 1, author_id: 'u1', content: 'u' }] };
            if (sql.includes('INSERT INTO comments')) return { rows: [{ id: 2, post_id: 1, author_id: 'u1' }] };
            if (sql.includes('SELECT author_id FROM posts')) return { rows: [{ author_id: 'u1' }] };
            if (sql.includes('FROM comments c') && sql.includes('WHERE c.id =')) {
              return { rows: [{ id: 2, post_id: 1, author_id: 'u1', content: '' }] };
            }
            if (sql.includes('FROM posts p') && sql.includes('ORDER BY')) {
              return { rows: [{ id: 1, author_id: 'u1', content: 'p1', created_at: new Date().toISOString() }, { id: 2, author_id: 'u1', content: 'p2', created_at: new Date().toISOString() }] };
            }
            if (sql.includes('FROM comments c') && sql.includes('post_id = ANY')) {
              return {
                rows: [
                  { id: 10, post_id: 1, parent_id: 5, author_id: 'u1', is_soft_hidden: false, created_at: '2026-01-01T00:00:00Z', image_moderation_status: 'approved', image_moderation_appealed_at: '2026-01-02T00:00:00Z' },
                  { id: 11, post_id: 1, parent_id: null, author_id: 'u1', is_soft_hidden: true, created_at: '2026-01-02T00:00:00Z', image_moderation_status: 'approved', image_moderation_appealed_at: null },
                  { id: 12, post_id: 1, parent_id: null, author_id: 'u1', is_soft_hidden: false, created_at: '2026-01-02T00:00:00Z', image_moderation_status: null },
                  { id: 'x', post_id: 1, parent_id: null, author_id: 'u1', is_soft_hidden: false, created_at: null },
                ],
              };
            }
            if (sql.includes('FROM comment_reactions') && sql.includes('GROUP BY')) {
              return { rows: [{ comment_id: 10, reaction_type: 'like', count: null }, { comment_id: 10, reaction_type: 'love', count: 2 }] };
            }
            if (sql.includes('FROM comment_reactions') && sql.includes('user_id =')) {
              return { rows: [{ comment_id: 10, reaction_type: 'like' }] };
            }
            if (sql.includes('FROM post_saves')) return { rows: [{ post_id: 1 }] };
            return { rows: [] };
          },
        },
      });
      await pRich.updatePost({
        postId: 1,
        authorId: 'u1',
        content: 'u',
        aiStatus: 'approved',
        aiLabel: 'Normal',
        aiConfidence: null,
        imageModeration: {},
      });
      await pRich.createComment({
        postId: 1,
        authorId: 'u1',
        parentId: '5',
        content: null,
        isHidden: true,
        imageModeration: { decision: 'pending_review' },
      });
      const feedNoViewer = await pRich.findVisiblePosts({ viewerId: null });
      assert.equal(feedNoViewer.length, 2);
      const feedWithViewer = await pRich.findVisiblePosts({ viewerId: 'u1' });
      assert.equal(feedWithViewer.length, 2);
      const savedById = await pRich.findById(1, 'u1');
      assert.equal(savedById, null);

      // 2. communityGroupsRepository null/empty returns & listPostComments/reviewPost/createPost/updatePost/deletePost/reviewAppeal
      const cgEmpty = createCommunityGroupsRepository({ pool: emptyPool });
      assert.equal(await cgEmpty.findGroup(1, 'u1'), null);
      assert.equal(await cgEmpty.findMembership(1, 'u1'), null);
      assert.equal(await cgEmpty.updatePostApprovalMode({ groupId: 1, postApprovalMode: 'manual', actorId: 'u1' }), null);
      assert.equal(await cgEmpty.upsertMembership({ groupId: 1, userId: 'u1', role: 'member', status: 'active' }), null);
      assert.equal(await cgEmpty.findPostById({ groupId: 1, postId: 1 }), null);
      assert.equal(await cgEmpty.findApprovedPost({ groupId: 1, postId: 1 }), null);
      assert.equal(await cgEmpty.findPostComment({ groupId: 1, postId: 1, commentId: 1 }), null);
      assert.equal(await cgEmpty.findPostForReview({ groupId: 1, postId: 1 }), null);
      assert.equal(await cgEmpty.findReportById({ groupId: 1, reportId: 1 }), null);
      assert.equal(await cgEmpty.createPostComment({ groupId: 1, postId: 1, authorId: 'u1', content: 'c', imageModeration: { decision: 'safe' } }), null);
      assert.equal(await cgEmpty.setCommentReaction({ groupId: 1, postId: 1, commentId: 1, userId: 'u1', reactionType: 'like' }), null);
      assert.equal(await cgEmpty.recordPostShare({ groupId: 1, postId: 1 }), null);
      assert.equal(await cgEmpty.createReport({ groupId: 1, reporterId: 'u1', targetType: 'post', targetId: 1, reason: 'toxic' }), null);
      assert.equal(await cgEmpty.createAppeal({ groupId: 1, postId: 1, userId: 'u1', reason: 'r' }), null);
      assert.equal(await cgEmpty.reviewAppeal({ groupId: 1, appealId: 1, reviewerId: 'u1', decision: 'rejected' }), null);
      assert.equal(await cgEmpty.reviewMemberRequest({ groupId: 1, targetUserId: 'u2', decision: 'approved', actorId: 'u1' }), null);
      assert.equal(await cgEmpty.updateMemberRole({ groupId: 1, targetUserId: 'u2', role: 'admin', actorId: 'u1' }), null);
      assert.equal(await cgEmpty.removeMember({ groupId: 1, targetUserId: 'u2', actorId: 'u1' }), null);
      assert.equal(await cgEmpty.updatePost({ groupId: 1, postId: 1, authorId: 'u1', content: 'c', imageModeration: { decision: 'safe' }, authorTrustPenalty: 5 }), null);
      assert.equal(await cgEmpty.deletePost({ groupId: 1, postId: 1, actorId: 'u1', logModeration: false }), null);

      // listPostComments & reviewPost with edge rows
      const cgRich = createCommunityGroupsRepository({
        pool: {
          query: async (sql) => {
            if (sql.includes('FROM community_group_comments')) return { rows: [{ id: '1', content: 'c' }] };
            if (sql.includes('FROM community_group_comment_reactions') && sql.includes('GROUP BY')) {
              return { rows: [{ commentId: '1', reactionType: 'like', count: null }, { commentId: '1', reactionType: 'love', count: 1 }] };
            }
            if (sql.includes('FROM community_group_comment_reactions') && sql.includes('user_id =')) {
              return { rows: null };
            }
            if (sql.includes('UPDATE community_group_posts')) {
              return { rows: [{ id: '1', authorId: 'u-auth', content: null }] };
            }
            if (sql.includes('UPDATE community_group_appeals')) {
              return { rows: [{ id: '1', postId: '1', userId: 'u-auth', status: 'rejected' }] };
            }
            return { rows: [] };
          },
          connect: async () => ({
            query: async (sql) => {
              if (sql.includes('UPDATE community_group_posts')) {
                return { rows: [{ id: '1', authorId: 'u-auth', content: null }] };
              }
              if (sql.includes('UPDATE community_group_appeals')) {
                return { rows: [{ id: '1', postId: '1', userId: 'u-auth', status: 'rejected' }] };
              }
              return { rows: [] };
            },
            release() {},
          }),
        },
      });
      await cgRich.listPostComments({ groupId: 1, postId: 1, viewerId: null });
      await cgRich.listPostComments({ groupId: 1, postId: 1, viewerId: 'u1' });
      await cgRich.reviewPost({
        groupId: 1,
        postId: 1,
        reviewerId: 'u-mod',
        decision: 'rejected',
        reason: 'bad',
        authorTrustPenalty: 0,
        moderatorTrustPenalty: 5,
        applyCooldown: true,
      });
      await cgRich.reviewAppeal({ groupId: 1, appealId: 1, reviewerId: 'u-mod', decision: 'rejected', adminNotes: '' });

      // 3. storyService video + mentions + reactToStory minimal user
      const storySvcRich = createStoryService({
        storyRepository: {
          pool: { query: async () => ({ rows: [{ score: 90 }] }) },
          createStory: async (s) => ({ id: 'story-99', ...s }),
          getStoryById: async () => ({ id: 'story-99', author_id: 'other', ai_status: 'approved' }),
          reactToStory: async () => ({ reactions: null }),
        },
        imageModerationClient: async () => ({ decision: 'sensitive', label: 'nsfw', scores: { safe: 0.1, nsfw: 0.85, violence: 0.05 } }),
      });
      await storySvcRich.createStory({
        user: { id: 'u1', status: 'active' },
        storyType: 'video',
        mediaUrl: 'https://v.mp4',
        videoDurationSeconds: 10,
        videoWidth: null,
        videoHeight: null,
        videoThumbnailUrl: null,
        textContent: 'clean video',
        mentions: [{ userId: 'u1' }, { userId: 'u2' }],
      });
      await storySvcRich.reactToStory({ storyId: 'story-99', user: { id: 'u1' }, reactionType: 'like' });
    });
  });
}
