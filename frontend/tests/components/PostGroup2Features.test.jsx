// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  canViewerOpenEditHistory,
  getCommentPermissionLabel,
  moveArrayItem,
  rotateImageFile90,
} from '../../src/utils/postGroup2Helpers';
import { handleRealtimeFeedEvent } from '../../src/utils/realtimeFeedLogic';
import CreatePostCard from '../../src/components/CreatePostCard';
import PostCard from '../../src/components/PostCard';
import PostImageGallery from '../../src/components/PostImageGallery';

const apiMocks = vi.hoisted(() => ({
  createPost: vi.fn(),
  fetchPostEditHistory: vi.fn(),
  fetchCommentEditHistory: vi.fn(),
  updatePostCommentPermission: vi.fn(),
  fetchPostLinkPreview: vi.fn(),
  previewPostImage: vi.fn(),
  uploadPostImage: vi.fn(),
  uploadPostVideo: vi.fn(),
  votePostPoll: vi.fn(),
  toggleSavePostApi: vi.fn(),
  togglePinPostApi: vi.fn(),
  updatePostReaction: vi.fn(),
  sharePost: vi.fn(),
  updateComment: vi.fn(),
  updateCommentReaction: vi.fn(),
  appealCommentModeration: vi.fn(),
  appealPostModeration: vi.fn(),
}));

vi.mock('../../src/api/client', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, ...apiMocks };
});

vi.mock('../../src/services/friendService', () => ({
  friendService: { getFriendsList: vi.fn().mockResolvedValue([]) },
}));

const authorUser = { id: 'u-author', name: 'Minh Anh', username: 'minhanh', role: 'user' };
const regularMember = { id: 'u-member', name: 'Thu Trang', username: 'thutrang', role: 'user' };
const moderatorUser = { id: 'u-mod', name: 'Kiểm duyệt viên', username: 'mod1', role: 'moderator' };

describe('Group 2 helpers & realtime comment-permission reducer', () => {
  it('evaluates restricted edit history permissions, comment permission labels & array reorder', async () => {
    expect(getCommentPermissionLabel('everyone')).toMatch(/mọi người/i);
    expect(getCommentPermissionLabel('friends')).toMatch(/chỉ bạn bè/i);
    expect(getCommentPermissionLabel('off')).toMatch(/tắt bình luận/i);
    expect(getCommentPermissionLabel('unknown')).toMatch(/mọi người/i);

    expect(canViewerOpenEditHistory(null, 'u-author')).toBe(false);
    expect(canViewerOpenEditHistory(regularMember, 'u-author')).toBe(false);
    expect(canViewerOpenEditHistory(authorUser, 'u-author')).toBe(true);
    expect(canViewerOpenEditHistory(moderatorUser, 'u-author')).toBe(true);
    expect(canViewerOpenEditHistory({ id: 'u-a', role: 'admin' }, 'u-author')).toBe(true);

    expect(moveArrayItem(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moveArrayItem(['a', 'b'], -1, 0)).toEqual(['a', 'b']);

    const mockFile = new File(['abc'], 'photo.jpg', { type: 'image/jpeg' });
    expect(await rotateImageFile90(mockFile)).toBe(mockFile);

    const posts = [{ id: 'p-1', commentPermission: 'everyone' }, { id: 'p-2' }];
    const updated = handleRealtimeFeedEvent(posts, {
      type: 'POST_COMMENT_PERMISSION_UPDATED',
      postId: 'p-1',
      commentPermission: 'off',
    });
    expect(updated[0].commentPermission).toBe('off');
    expect(updated[1]).toEqual({ id: 'p-2' });
  });
});

describe('Group 2 Restricted Edit History, Comment Permissions & Media ALT UI', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    apiMocks.createPost.mockResolvedValue({ success: true, data: { id: 'post-99', content: 'ok' } });
    apiMocks.updatePostCommentPermission.mockResolvedValue({ success: true, data: { id: 'post-10', commentPermission: 'everyone' } });
    apiMocks.fetchPostEditHistory.mockResolvedValue({
      success: true,
      data: {
        postId: 'post-10',
        accessReason: 'moderator',
        hasRelatedReport: true,
        relatedReportCount: 2,
        current: { content: 'Bài viết đã sửa sạch sẽ', editedAt: '2026-12-28T15:10:00.000Z' },
        history: [
          { id: '1', versionNumber: 1, previousContent: 'Phiên bản cũ trước khi chỉnh sửa', editedAt: '2026-12-28T15:00:00.000Z' },
        ],
      },
    });
    apiMocks.fetchCommentEditHistory.mockResolvedValue({
      success: true,
      data: {
        commentId: 'cmt-1',
        postId: 'post-10',
        accessReason: 'author',
        hasRelatedReport: false,
        relatedReportCount: 0,
        current: { content: 'Bình luận bản mới' },
        history: [
          { id: '11', versionNumber: 1, previousContent: 'Bình luận bản cũ', editedAt: '2026-12-28T15:00:00.000Z' },
        ],
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('regular member only sees static "Đã chỉnh sửa" badge and CANNOT open edit history modal', () => {
    render(
      <PostCard
        currentUser={regularMember}
        post={{
          id: 'post-10',
          author: authorUser,
          content: 'Bài viết đã sửa sạch sẽ',
          isEdited: true,
          createdAt: new Date().toISOString(),
          privacy: 'public',
          comments: [
            {
              id: 'cmt-1',
              author: authorUser,
              content: 'Bình luận bản mới',
              isEdited: true,
              createdAt: new Date().toISOString(),
            },
          ],
        }}
      />
    );

    expect(screen.getByText('Đã chỉnh sửa')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /đã chỉnh sửa/i })).toBeNull();
    expect(apiMocks.fetchPostEditHistory).not.toHaveBeenCalled();

    // Open comments: edited comment also shows plain non-clickable badge for regular member
    fireEvent.click(screen.getByRole('button', { name: 'Bình luận' }));
    expect(screen.getAllByText('Đã chỉnh sửa').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole('button', { name: /đã chỉnh sửa/i })).toBeNull();
  });

  it('moderator and author CAN open restricted EditHistoryModal for edited posts and comments', async () => {
    render(
      <PostCard
        currentUser={moderatorUser}
        post={{
          id: 'post-10',
          author: authorUser,
          content: 'Bài viết đã sửa sạch sẽ',
          isEdited: true,
          createdAt: new Date().toISOString(),
          privacy: 'public',
          comments: [
            {
              id: 'cmt-1',
              author: authorUser,
              content: 'Bình luận bản mới',
              isEdited: true,
              createdAt: new Date().toISOString(),
            },
          ],
        }}
      />
    );

    const postHistBtn = screen.getByRole('button', { name: /đã chỉnh sửa/i });
    fireEvent.click(postHistBtn);
    await waitFor(() => expect(apiMocks.fetchPostEditHistory).toHaveBeenCalledWith({
      userId: moderatorUser.id,
      postId: 'post-10',
    }));
    expect(await screen.findByText('Phiên bản cũ trước khi chỉnh sửa')).toBeTruthy();
    expect(screen.getByText(/Có 2 báo cáo liên quan/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /đóng lịch sử chỉnh sửa/i }));

    // Open comment section and inspect edited comment history
    fireEvent.click(screen.getByRole('button', { name: 'Bình luận' }));
    const historyBtns = screen.getAllByRole('button', { name: /đã chỉnh sửa/i });
    fireEvent.click(historyBtns[historyBtns.length - 1]);
    await waitFor(() => expect(apiMocks.fetchCommentEditHistory).toHaveBeenCalledWith({
      userId: moderatorUser.id,
      postId: 'post-10',
      commentId: 'cmt-1',
    }));
    expect(await screen.findByText('Bình luận bản cũ')).toBeTruthy();
  });

  it('CreatePostCard sends commentPermission and PostCard enforces off/friends comment UI', async () => {
    render(<CreatePostCard currentUser={authorUser} onAddPost={vi.fn()} />);

    const textarea = screen.getByPlaceholderText(/bạn đang nghĩ gì thế/i);
    fireEvent.change(textarea, { target: { value: 'Thông báo khóa bình luận' } });
    fireEvent.change(screen.getByLabelText('Quyền bình luận'), { target: { value: 'off' } });
    fireEvent.click(screen.getByRole('button', { name: /đăng bài/i }));

    await waitFor(() => expect(apiMocks.createPost).toHaveBeenCalledTimes(1));
    expect(apiMocks.createPost.mock.calls[0][0].commentPermission).toBe('off');

    cleanup();

    const onUpdatePost = vi.fn();
    render(
      <PostCard
        currentUser={authorUser}
        onUpdatePost={onUpdatePost}
        post={{
          id: 'post-10',
          author: authorUser,
          content: 'Bài viết đã tắt bình luận',
          commentPermission: 'off',
          createdAt: new Date().toISOString(),
          privacy: 'public',
          comments: [],
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Bình luận' }));
    expect(screen.getByText(/tác giả đã tắt bình luận cho bài viết này/i)).toBeTruthy();
    expect(screen.queryByPlaceholderText(/viết bình luận công khai/i)).toBeNull();

    // Author re-enables comments
    fireEvent.click(screen.getByRole('button', { name: /bật lại bình luận/i }));
    await waitFor(() => expect(apiMocks.updatePostCommentPermission).toHaveBeenCalledWith({
      userId: authorUser.id,
      postId: 'post-10',
      commentPermission: 'everyone',
    }));
    expect(onUpdatePost).toHaveBeenCalled();
  });

  it('PostImageGallery renders custom ALT text and ALT accessibility badge', () => {
    render(
      <PostImageGallery
        imageUrls={['https://example.com/1.jpg', 'https://example.com/2.jpg']}
        altTexts={['Hoàng hôn trên biển', '']}
      />
    );
    expect(screen.getByAltText('Hoàng hôn trên biển')).toBeTruthy();
    expect(screen.getAllByText('ALT')).toHaveLength(1);
  });
});
