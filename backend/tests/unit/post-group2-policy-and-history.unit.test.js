import { describe, expect, it, vi } from 'vitest';
import {
  canCommentOnPost,
  canViewEditHistory,
  normalizeCommentPermission,
  normalizeImageAltTexts,
} from '../../src/utils/postGroup2Policy.js';
import { createPostService } from '../../src/services/postService.js';
import { realtimeService } from '../../src/services/realtimeService.js';
import { createPostsController } from '../../../services/post-service/src/controllers/postsController.js';
import { createPostRepository } from '../../../services/post-service/src/repositories/postRepository.js';

describe('postGroup2Policy helpers (Restricted Edit History & Comment Permissions)', () => {
  it('validates commentPermission and normalizes imageAltTexts', () => {
    expect(normalizeCommentPermission(null)).toBe('everyone');
    expect(normalizeCommentPermission('FRIENDS')).toBe('friends');
    expect(normalizeCommentPermission('off')).toBe('off');
    expect(normalizeCommentPermission('invalid')).toBe('everyone');
    expect(() => normalizeCommentPermission('invalid', { strict: true })).toThrow(/không hợp lệ/i);

    expect(normalizeImageAltTexts(null)).toBeNull();
    expect(normalizeImageAltTexts(['  ', ''])).toBeNull();
    expect(normalizeImageAltTexts(['  Ảnh hoàng hôn  ', 'a'.repeat(400), '3', '4', '5', '6'])).toEqual([
      'Ảnh hoàng hôn',
      'a'.repeat(300),
      '3',
      '4',
      '5',
    ]);
  });

  it('strictly restricts edit history viewing to author and report handlers (admin/moderator)', () => {
    expect(canViewEditHistory({ viewer: null, authorId: 'u-1' })).toMatchObject({ allowed: false, statusCode: 401 });
    expect(canViewEditHistory({ viewer: { id: 'u-2', role: 'user' }, authorId: 'u-1' })).toMatchObject({
      allowed: false,
      statusCode: 403,
      reason: 'forbidden',
    });
    expect(canViewEditHistory({ viewer: { id: 'u-1', role: 'user' }, authorId: 'u-1' })).toEqual({
      allowed: true,
      reason: 'author',
    });
    expect(canViewEditHistory({ viewer: { id: 'u-mod', role: 'moderator' }, authorId: 'u-1' })).toEqual({
      allowed: true,
      reason: 'moderator',
    });
    expect(canViewEditHistory({ viewer: { id: 'u-admin', role: 'admin' }, authorId: 'u-1' })).toEqual({
      allowed: true,
      reason: 'moderator',
    });
  });

  it('enforces comment permissions (everyone, friends, off)', () => {
    expect(canCommentOnPost({ commentPermission: 'everyone', viewerId: 'u-2', authorId: 'u-1' })).toEqual({ allowed: true });
    expect(canCommentOnPost({ commentPermission: 'off', viewerId: 'u-1', authorId: 'u-1' })).toMatchObject({ allowed: false, statusCode: 403 });
    expect(canCommentOnPost({ commentPermission: 'friends', viewerId: 'u-1', authorId: 'u-1', isFriend: false })).toEqual({ allowed: true });
    expect(canCommentOnPost({ commentPermission: 'friends', viewerId: 'u-2', authorId: 'u-1', isFriend: true })).toEqual({ allowed: true });
    expect(canCommentOnPost({ commentPermission: 'friends', viewerId: 'u-2', authorId: 'u-1', isFriend: false })).toMatchObject({
      allowed: false,
      statusCode: 403,
    });
  });
});

describe('Group 2 service, controller & repository behavior', () => {
  it('postService snapshots edit history on editPost, restricts getPostEditHistory & updates commentPermission', async () => {
    const historyLog = [];
    const postState = {
      id: 42,
      author_id: 'u-author',
      content: 'Nội dung ban đầu',
      image_url: null,
      privacy: 'public',
      ai_status: 'approved',
      ai_label: 'Normal',
      comment_permission: 'everyone',
      edited_at: null,
    };

    const postRepository = {
      createPost: vi.fn(async (data) => ({ ...postState, ...data, id: 42 })),
      findById: vi.fn(async () => ({ ...postState })),
      findByIdForOwnerAction: vi.fn(async () => ({ ...postState })),
      recordPostEditHistory: vi.fn(async (entry) => {
        const rec = { id: historyLog.length + 1, version_number: historyLog.length + 1, ...entry, edited_at: '2026-12-28T15:00:00.000Z' };
        historyLog.push({
          id: rec.id,
          post_id: 42,
          editor_id: entry.editorId,
          previous_content: entry.previousContent,
          previous_image_url: entry.previousImageUrl,
          previous_image_attachments: entry.previousImageAttachments,
          previous_privacy: entry.previousPrivacy,
          version_number: rec.version_number,
          edited_at: rec.edited_at,
          editor_name: 'Author',
          editor_username: 'author',
        });
        return rec;
      }),
      findPostEditHistory: vi.fn(async () => [...historyLog].reverse()),
      countRelatedReports: vi.fn(async () => 2),
      updatePost: vi.fn(async ({ content }) => {
        postState.content = content;
        postState.edited_at = '2026-12-28T15:05:00.000Z';
        return { ...postState };
      }),
      updatePostCommentPermission: vi.fn(async ({ commentPermission }) => {
        postState.comment_permission = commentPermission;
        return { ...postState };
      }),
    };

    const service = createPostService({
      postRepository,
      moderationHook: { afterPostCreated: vi.fn(), afterPostEdited: vi.fn() },
    });

    const author = { id: 'u-author', role: 'user' };
    const regularMember = { id: 'u-member', role: 'user' };
    const moderator = { id: 'u-mod', role: 'moderator' };

    // Create post with commentPermission & imageAltTexts
    await expect(service.createPost({ user: author, content: 'Hi', commentPermission: 'bad' })).rejects.toMatchObject({ statusCode: 400 });
    const created = await service.createPost({
      user: author,
      content: 'Nội dung ban đầu',
      commentPermission: 'friends',
      imageAltTexts: ['Mô tả ảnh 1'],
    });
    expect(created.commentPermission).toBe('friends');
    expect(created.imageAltTexts).toEqual(['Mô tả ảnh 1']);

    // Edit post records previous snapshot
    await service.editPost({ user: author, postId: 42, content: 'Nội dung đã sửa sạch sẽ' });
    expect(postRepository.recordPostEditHistory).toHaveBeenCalledWith(expect.objectContaining({
      postId: 42,
      previousContent: 'Nội dung ban đầu',
    }));

    // Regular member is BLOCKED (403) from viewing edit history
    await expect(service.getPostEditHistory({ user: regularMember, postId: 42 })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.getPostEditHistory({ user: null, postId: 42 })).rejects.toMatchObject({ statusCode: 401 });

    // Author CAN view edit history
    const authorHistory = await service.getPostEditHistory({ user: author, postId: 42 });
    expect(authorHistory.accessReason).toBe('author');
    expect(authorHistory.history).toHaveLength(1);
    expect(authorHistory.history[0].previousContent).toBe('Nội dung ban đầu');

    // Moderator/Admin CAN view edit history with report count context
    const modHistory = await service.getPostEditHistory({ user: moderator, postId: 42 });
    expect(modHistory.accessReason).toBe('moderator');
    expect(modHistory.hasRelatedReport).toBe(true);
    expect(modHistory.relatedReportCount).toBe(2);

    // Update comment permission: non-author rejected, author succeeds
    await expect(service.updateCommentPermission({ user: null, postId: 42, commentPermission: 'off' })).rejects.toMatchObject({ statusCode: 401 });
    await expect(service.updateCommentPermission({ user: regularMember, postId: 42, commentPermission: 'off' })).rejects.toMatchObject({ statusCode: 403 });
    const permUpdated = await service.updateCommentPermission({ user: author, postId: 42, commentPermission: 'off' });
    expect(permUpdated.comment_permission).toBe('off');
  });

  it('postsController enforces comment permissions, records comment edit history & restricts comment history access', async () => {
    const broadcastSpy = vi.spyOn(realtimeService, 'broadcast').mockImplementation(() => {});
    const makeRes = () => {
      const res = { statusCode: 200, body: null };
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (payload) => { res.body = payload; return res; };
      return res;
    };

    const postRepository = {
      findAcceptedFriendIds: vi.fn().mockResolvedValue(['u-friend']),
      findCommentById: vi.fn().mockResolvedValue({
        id: 99,
        post_id: 10,
        author_id: 'u-cmt-author',
        content: 'Bình luận bản cũ',
        is_hidden: false,
        ai_status: 'approved',
      }),
      recordCommentEditHistory: vi.fn().mockResolvedValue({ id: 1, version_number: 1 }),
      findCommentEditHistory: vi.fn().mockResolvedValue([
        { id: 1, version_number: 1, previous_content: 'Bình luận bản cũ', edited_at: '2026-12-28T15:00:00.000Z' },
      ]),
      countRelatedReports: vi.fn().mockResolvedValue(1),
      updateComment: vi.fn().mockResolvedValue({
        id: 99,
        post_id: 10,
        author_id: 'u-cmt-author',
        full_name: 'Alice',
        content: 'Bình luận đã sửa',
        is_hidden: false,
        is_soft_hidden: false,
        ai_label: 'Normal',
        ai_status: 'approved',
        edited_at: '2026-12-28T15:10:00.000Z',
        created_at: '2026-12-28T14:00:00.000Z',
      }),
    };

    const postService = {
      getVisiblePost: vi.fn(),
      getPostEditHistory: vi.fn().mockResolvedValue({ postId: '10', accessReason: 'author', history: [] }),
      updateCommentPermission: vi.fn().mockResolvedValue({
        id: 10,
        author_id: 'u-author',
        content: 'Post',
        comment_permission: 'off',
        created_at: '2026-12-28T14:00:00.000Z',
      }),
    };

    const controller = createPostsController({ postService, postRepository });

    try {
      // 1. comment_permission = 'off' -> 403
      postService.getVisiblePost.mockResolvedValueOnce({ id: 10, author_id: 'u-author', comment_permission: 'off' });
      const resOff = makeRes();
      await controller.createComment({ user: { id: 'u-friend' }, params: { postId: '10' }, body: { content: 'Xin chào' } }, resOff, vi.fn());
      expect(resOff.statusCode).toBe(403);

      // 2. comment_permission = 'friends' -> stranger blocked 403
      postService.getVisiblePost.mockResolvedValueOnce({ id: 10, author_id: 'u-author', comment_permission: 'friends' });
      const resStranger = makeRes();
      await controller.createComment({ user: { id: 'u-stranger' }, params: { postId: '10' }, body: { content: 'Xin chào' } }, resStranger, vi.fn());
      expect(resStranger.statusCode).toBe(403);

      // 3. editComment records old content in comment_edit_history
      const resEdit = makeRes();
      await controller.editComment(
        { user: { id: 'u-cmt-author' }, params: { postId: '10', commentId: '99' }, body: { content: 'Bình luận đã sửa' } },
        resEdit,
        vi.fn()
      );
      expect(resEdit.statusCode).toBe(200);
      expect(resEdit.body.data.isEdited).toBe(true);
      expect(postRepository.recordCommentEditHistory).toHaveBeenCalledWith(expect.objectContaining({
        commentId: 99,
        previousContent: 'Bình luận bản cũ',
      }));

      // 4. getCommentEditHistory: regular member -> 403, author -> 200, admin -> 200
      const resMemberHist = makeRes();
      await controller.getCommentEditHistory({ user: { id: 'u-other', role: 'user' }, params: { postId: '10', commentId: '99' } }, resMemberHist, vi.fn());
      expect(resMemberHist.statusCode).toBe(403);

      const resModHist = makeRes();
      await controller.getCommentEditHistory({ user: { id: 'u-admin', role: 'admin' }, params: { postId: '10', commentId: '99' } }, resModHist, vi.fn());
      expect(resModHist.statusCode).toBe(200);
      expect(resModHist.body.data.accessReason).toBe('moderator');
      expect(resModHist.body.data.hasRelatedReport).toBe(true);
      expect(resModHist.body.data.history[0].previousContent).toBe('Bình luận bản cũ');

      // 5. getPostEditHistory & updateCommentPermission broadcast
      const resPostHist = makeRes();
      await controller.getPostEditHistory({ user: { id: 'u-author' }, params: { postId: '10' } }, resPostHist, vi.fn());
      expect(resPostHist.statusCode).toBe(200);

      const resPerm = makeRes();
      await controller.updateCommentPermission({ user: { id: 'u-author' }, params: { postId: '10' }, body: { commentPermission: 'off' } }, resPerm, vi.fn());
      expect(resPerm.statusCode).toBe(200);
      expect(broadcastSpy).toHaveBeenCalledWith(expect.objectContaining({
        type: 'POST_COMMENT_PERMISSION_UPDATED',
        postId: '10',
        commentPermission: 'off',
      }));
    } finally {
      broadcastSpy.mockRestore();
    }
  });

  it('postRepository executes Group 2 history, report count & comment permission queries', async () => {
    const query = vi.fn(async (sql) => {
      if (sql.includes('MAX(version_number)')) return { rows: [{ max_ver: 1 }] };
      if (sql.includes('INSERT INTO post_edit_history')) return { rows: [{ id: 1, version_number: 2 }] };
      if (sql.includes('FROM post_edit_history')) return { rows: [{ id: 1, version_number: 2, previous_content: 'old' }] };
      if (sql.includes('INSERT INTO comment_edit_history')) return { rows: [{ id: 5, version_number: 2 }] };
      if (sql.includes('FROM comment_edit_history')) return { rows: [{ id: 5, version_number: 2, previous_content: 'old cmt' }] };
      if (sql.includes('FROM reports')) return { rows: [{ total: 3 }] };
      if (sql.includes('SET comment_permission')) return { rows: [{ id: 10 }] };
      if (sql.includes('FROM posts p')) return { rows: [{ id: 10, author_id: 'u-1', comment_permission: 'off' }] };
      return { rows: [] };
    });

    const repo = createPostRepository({ pool: { query } });
    expect((await repo.recordPostEditHistory({ postId: 10, editorId: 'u-1', previousContent: 'old' })).version_number).toBe(2);
    expect(await repo.findPostEditHistory(10)).toHaveLength(1);
    expect((await repo.recordCommentEditHistory({ commentId: 5, postId: 10, editorId: 'u-1', previousContent: 'old cmt' })).version_number).toBe(2);
    expect(await repo.findCommentEditHistory(5)).toHaveLength(1);
    expect(await repo.countRelatedReports({ targetType: 'post', targetId: 10 })).toBe(3);
    expect((await repo.updatePostCommentPermission({ postId: 10, authorId: 'u-1', commentPermission: 'off' })).comment_permission).toBe('off');
  });
});
