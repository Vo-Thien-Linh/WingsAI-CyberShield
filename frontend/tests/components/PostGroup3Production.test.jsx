// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import CreatePostCard from '../../src/components/CreatePostCard';
import HomeView from '../../src/components/HomeView';
import PostCard from '../../src/components/PostCard';

const apiMocks = vi.hoisted(() => ({
  createPost: vi.fn(),
  updatePostReaction: vi.fn(),
  fetchCommunityGroupFeed: vi.fn().mockResolvedValue({ success: true, data: [] }),
  fetchStories: vi.fn().mockResolvedValue({ success: true, data: [] }),
  fetchTrendingHashtags: vi.fn().mockResolvedValue({ success: true, data: [] }),
  fetchPostLinkPreview: vi.fn(),
  previewPostImage: vi.fn(),
  uploadPostImage: vi.fn(),
  uploadPostVideo: vi.fn(),
}));

vi.mock('../../src/api/client', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, ...apiMocks };
});

vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendsList: vi.fn().mockResolvedValue([]),
    getFriendSuggestions: vi.fn().mockResolvedValue([]),
    getFollowingIds: vi.fn().mockResolvedValue([]),
  },
}));

const demoUser = { id: 'u-1', name: 'Minh Anh', username: 'minhanh', role: 'user' };

describe('Group 3 Frontend Production Readiness (Idempotency-Key, Feed Sort & Cursor Load More)', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    apiMocks.fetchCommunityGroupFeed.mockResolvedValue({ success: true, data: [] });
    apiMocks.fetchStories.mockResolvedValue({ success: true, data: [] });
    apiMocks.fetchTrendingHashtags.mockResolvedValue({ success: true, data: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('CreatePostCard reuses the same Idempotency-Key on retry after network failure and rotates after success', async () => {
    apiMocks.createPost
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValueOnce({ success: true, data: { id: 'p-1', content: 'Bài test idempotency' } })
      .mockResolvedValueOnce({ success: true, data: { id: 'p-2', content: 'Bài thứ hai' } });

    render(<CreatePostCard currentUser={demoUser} onAddPost={vi.fn()} />);

    const textarea = screen.getByPlaceholderText(/bạn đang nghĩ gì thế/i);
    fireEvent.change(textarea, { target: { value: 'Bài test idempotency' } });

    // Attempt 1 fails -> keeps same idempotencyKey for retry
    fireEvent.click(screen.getByRole('button', { name: /đăng bài/i }));
    await waitFor(() => expect(apiMocks.createPost).toHaveBeenCalledTimes(1));
    const key1 = apiMocks.createPost.mock.calls[0][0].idempotencyKey;
    expect(key1).toMatch(/^wings-post-/);

    // Retry attempt 2 succeeds with EXACT SAME idempotencyKey
    fireEvent.click(screen.getByRole('button', { name: /đăng bài/i }));
    await waitFor(() => expect(apiMocks.createPost).toHaveBeenCalledTimes(2));
    const key2 = apiMocks.createPost.mock.calls[1][0].idempotencyKey;
    expect(key2).toBe(key1);

    // Next post gets a brand-new idempotencyKey
    fireEvent.change(textarea, { target: { value: 'Bài thứ hai' } });
    fireEvent.click(screen.getByRole('button', { name: /đăng bài/i }));
    await waitFor(() => expect(apiMocks.createPost).toHaveBeenCalledTimes(3));
    const key3 = apiMocks.createPost.mock.calls[2][0].idempotencyKey;
    expect(key3).not.toBe(key1);
  });

  it('HomeView exposes Ranked/Latest feed sort toggle and cursor Load More posts button', () => {
    const onChangeFeedSort = vi.fn();
    const onLoadMorePosts = vi.fn();
    render(
      <HomeView
        currentUser={demoUser}
        posts={[
          {
            id: 'p-1',
            author: demoUser,
            content: 'Bài viết trên bảng tin',
            privacy: 'public',
            createdAt: new Date().toISOString(),
            comments: [],
          },
        ]}
        onAddPost={vi.fn()}
        feedSort="latest"
        onChangeFeedSort={onChangeFeedSort}
        hasMorePosts
        isLoadingMorePosts={false}
        onLoadMorePosts={onLoadMorePosts}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Đề xuất' }));
    expect(onChangeFeedSort).toHaveBeenCalledWith('ranked');

    fireEvent.click(screen.getByRole('button', { name: 'Xem thêm bài viết' }));
    expect(onLoadMorePosts).toHaveBeenCalledTimes(1);
  });

  it('PostCard direct click (mouseDown + mouseUp + click) on any active reaction removes it immediately without resetting to like', async () => {
    apiMocks.updatePostReaction.mockResolvedValueOnce({
      success: true,
      data: {
        myReaction: null,
        reactionCounts: { like: 0, love: 0, haha: 0, wow: 0, sad: 0, angry: 0 },
      },
    });

    render(
      <PostCard
        currentUser={demoUser}
        post={{
          id: '101',
          author: demoUser,
          content: 'Bài viết đã thả tim',
          privacy: 'public',
          myReaction: 'love',
          reactionCounts: { like: 0, love: 1, haha: 0, wow: 0, sad: 0, angry: 0 },
          totalReactions: 1,
          createdAt: new Date().toISOString(),
          comments: [],
        }}
      />
    );

    const reactionBtn = screen.getByRole('button', { name: /Yêu thích/i });
    fireEvent.mouseDown(reactionBtn, { button: 0 });
    fireEvent.mouseUp(reactionBtn, { button: 0 });
    fireEvent.click(reactionBtn);

    await waitFor(() => expect(apiMocks.updatePostReaction).toHaveBeenCalledTimes(1));
    expect(apiMocks.updatePostReaction).toHaveBeenCalledWith({
      userId: demoUser.id,
      postId: '101',
      type: null,
      action: 'remove',
    });
    expect(screen.getByText('0 cảm xúc')).toBeTruthy();
  });
});
