// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../src/api/client', () => ({
  createStoryApi: vi.fn().mockResolvedValue({ success: true }),
  fetchPostReactions: vi.fn().mockResolvedValue({
    data: [
      { userId: 'u-2', name: 'Bob Tran', username: 'bob', reactionType: 'love', friendshipStatus: 'none' },
      { userId: 'u-3', name: 'Lan Pham', username: 'lan', reactionType: 'like', friendshipStatus: 'friends' },
    ],
  }),
  fetchCommunityGroupPostReactions: vi.fn().mockResolvedValue({ data: [] }),
  fetchPostById: vi.fn().mockResolvedValue({
    id: 'post-99',
    content: 'Bài viết gốc chi tiết',
    author: { id: 'u-1', name: 'Alice Nguyen', username: 'alice' },
    comments: [],
    reactionCounts: { like: 1 },
    imageModeration: null,
  }),
  appealCommentModeration: vi.fn(),
  appealPostModeration: vi.fn(),
  createComment: vi.fn(),
  updateCommentReaction: vi.fn(),
  updatePostReaction: vi.fn(),
  sharePost: vi.fn(),
  uploadPostImage: vi.fn(),
}));

vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendsList: vi.fn().mockResolvedValue([]),
    sendFriendRequest: vi.fn().mockResolvedValue({ success: true }),
  },
}));

vi.mock('../../src/services/messageService', () => ({
  messageService: {
    sendMessage: vi.fn().mockResolvedValue({ success: true }),
  },
}));

import SharePostModal from '../../src/components/SharePostModal';
import PostReactionsModal from '../../src/components/PostReactionsModal';
import OriginalPostModal from '../../src/components/OriginalPostModal';

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('Modal Portals — Real DOM Portal & Interaction Tests', () => {
  const samplePost = {
    id: 'post-99',
    content: 'Bài viết gốc chi tiết',
    createdAt: 'Vừa xong',
    author: { id: 'u-1', name: 'Alice Nguyen', username: 'alice', avatar: '/a.png' },
    comments: [],
    reactionCounts: { like: 1 },
  };

  test('SharePostModal mounts via Portal into document.body and closes on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { container } = render(
      <SharePostModal
        post={samplePost}
        currentUser={{ id: 'me', full_name: 'Me' }}
        onConfirm={vi.fn().mockResolvedValue({})}
        onClose={onClose}
      />
    );

    expect(container.innerHTML).toBe('');
    expect(document.body.textContent).toContain('Chia sẻ');

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('PostReactionsModal mounts via Portal, fetches and renders reactors, and closes on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { container } = render(
      <PostReactionsModal
        isOpen={true}
        postId="post-99"
        post={samplePost}
        currentUser={{ id: 'me' }}
        onClose={onClose}
      />
    );

    expect(container.innerHTML).toBe('');
    expect(screen.getByText('Người đã bày tỏ cảm xúc')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText('Bob Tran')).toBeTruthy();
      expect(screen.getByText('Lan Pham')).toBeTruthy();
    });

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('OriginalPostModal mounts via Portal into document.body and displays original post content', async () => {
    const { container } = render(
      <OriginalPostModal
        isOpen={true}
        post={samplePost}
        currentUser={{ id: 'me', full_name: 'Me' }}
        onClose={vi.fn()}
        allPosts={[samplePost]}
      />
    );

    expect(container.innerHTML).toBe('');
    await waitFor(() => {
      expect(screen.getByText('Bài viết gốc chi tiết')).toBeTruthy();
    });
  });
});
