// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  buildPollPayload,
  clearPostDraft,
  extractFirstUrl,
  findActiveMentionQuery,
  formatScheduledDateTime,
  getPostDraftKey,
  hasDraftContent,
  insertMentionAtCursor,
  insertTextAtCursor,
  loadPostDraft,
  savePostDraft,
  splitTextWithMentionsAndHashtags,
  toDatetimeLocalValue,
} from '../../src/utils/postComposerExtras';
import { handleRealtimeFeedEvent } from '../../src/utils/realtimeFeedLogic';
import HashtagText from '../../src/components/HashtagText';
import CreatePostCard from '../../src/components/CreatePostCard';
import CommentInputBar from '../../src/components/CommentInputBar';
import PostCard from '../../src/components/PostCard';

const apiMocks = vi.hoisted(() => ({
  createPost: vi.fn(),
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

const friendMocks = vi.hoisted(() => ({
  getFriendsList: vi.fn(),
}));

vi.mock('../../src/api/client', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    ...apiMocks,
  };
});

vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendsList: friendMocks.getFriendsList,
  },
}));

const demoUser = {
  id: 'user-a-1',
  name: 'Minh Anh',
  username: 'minhanh',
  avatar: 'https://example.com/a.jpg',
};

describe('postComposerExtras utilities & realtime poll reducer', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('handles draft save, load, clear and invalid storage gracefully', () => {
    expect(getPostDraftKey(null)).toBeNull();
    expect(hasDraftContent(null)).toBe(false);
    expect(hasDraftContent({ content: '   ' })).toBe(false);
    expect(hasDraftContent({ feeling: '😊 Vui' })).toBe(true);
    expect(hasDraftContent({ showPoll: true, pollOptions: ['A', ''] })).toBe(true);

    expect(savePostDraft(null, { content: 'hi' })).toBe(false);
    expect(savePostDraft('u1', { content: '   ' })).toBe(false);
    expect(loadPostDraft('u1')).toBeNull();

    expect(savePostDraft('u1', {
      content: 'Nháp bài viết',
      privacy: 'friends',
      feeling: '☕ Đang uống cà phê',
      location: 'Hà Nội',
      showPoll: true,
      pollQuestion: 'Ăn gì?',
      pollOptions: ['Phở', 'Bún'],
      pollDurationHours: 6,
      pollAllowMultiple: true,
      scheduledAt: '2026-12-30T09:00',
    })).toBe(true);

    const loaded = loadPostDraft('u1');
    expect(loaded.content).toBe('Nháp bài viết');
    expect(loaded.pollOptions).toEqual(['Phở', 'Bún']);
    expect(loaded.pollAllowMultiple).toBe(true);

    localStorage.setItem(getPostDraftKey('u-bad'), '{invalid-json');
    expect(loadPostDraft('u-bad')).toBeNull();

    clearPostDraft('u1');
    expect(loadPostDraft('u1')).toBeNull();
  });

  it('parses mentions, inserts mention/emoji at cursor, extracts URLs, builds polls & formats dates', () => {
    expect(findActiveMentionQuery('Chào @th', 8)).toEqual({ query: 'th', startIndex: 5, endIndex: 8 });
    expect(findActiveMentionQuery('email@test.com', 14)).toBeNull();
    expect(findActiveMentionQuery(null, 0)).toBeNull();

    expect(insertMentionAtCursor('Chào @th', 8, 'thutrang')).toEqual({
      nextText: 'Chào @thutrang ',
      nextCursor: 15,
    });
    expect(insertMentionAtCursor('Không có mention', 5, 'bob')).toEqual({
      nextText: 'Không có mention',
      nextCursor: 5,
    });

    expect(insertTextAtCursor('Hello world', 5, 5, ' 🎉')).toEqual({
      nextText: 'Hello 🎉 world',
      nextCursor: 8,
    });

    expect(extractFirstUrl('Đọc tại https://wings.dev/news?id=1).')).toBe('https://wings.dev/news?id=1');
    expect(extractFirstUrl('không có link')).toBeNull();

    const parts = splitTextWithMentionsAndHashtags('Chào @bob cùng #wings nhé!');
    expect(parts.some((p) => p.type === 'mention' && p.username === 'bob')).toBe(true);
    expect(parts.some((p) => p.type === 'hashtag' && p.tag === 'wings')).toBe(true);

    expect(buildPollPayload({ options: ['Chỉ 1'] }).error).toMatch(/ít nhất 2/i);
    expect(buildPollPayload({ options: ['1', '2', '3', '4', '5'] }).error).toMatch(/tối đa 4/i);
    expect(buildPollPayload({ options: ['A', 'a'] }).error).toMatch(/trùng nhau/i);
    expect(buildPollPayload({ question: 'Chọn?', options: ['A', 'B'], durationHours: 24, allowMultiple: true }).poll).toEqual({
      question: 'Chọn?',
      options: ['A', 'B'],
      durationHours: 24,
      allowMultiple: true,
    });

    expect(formatScheduledDateTime('')).toBe('');
    expect(formatScheduledDateTime('bad-date')).toBe('');
    expect(formatScheduledDateTime('2026-12-30T09:00:00.000Z')).toBeTruthy();
    expect(toDatetimeLocalValue('bad')).toBe('');
    expect(toDatetimeLocalValue(new Date(2026, 11, 30, 9, 5))).toBe('2026-12-30T09:05');
  });

  it('merges POST_POLL_UPDATED realtime events while preserving viewer myVotes', () => {
    const initial = [{ id: 'post-1', poll: { totalVotes: 1, myVotes: ['opt_1'], options: [] } }, { id: 'post-2' }];
    const next = handleRealtimeFeedEvent(initial, {
      type: 'POST_POLL_UPDATED',
      postId: 'post-1',
      poll: { totalVotes: 3, myVotes: [], options: [{ id: 'opt_1', votesCount: 2 }] },
    });
    expect(next[0].poll.totalVotes).toBe(3);
    expect(next[0].poll.myVotes).toEqual(['opt_1']);
    expect(next[1]).toEqual({ id: 'post-2' });
    expect(handleRealtimeFeedEvent(initial, { type: 'POST_POLL_UPDATED' })).toBe(initial);
  });
});

describe('HashtagText, CreatePostCard & PostCard Group 1 UI', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    friendMocks.getFriendsList.mockResolvedValue([
      { id: 'u-2', username: 'thutrang', full_name: 'Thu Trang', avatar_url: 'https://example.com/b.jpg' },
    ]);
    apiMocks.fetchPostLinkPreview.mockResolvedValue({
      success: true,
      data: {
        url: 'https://wings.example.com/blog',
        domain: 'wings.example.com',
        title: 'WINGS Blog',
        description: 'Cập nhật tính năng đăng bài',
        image: 'https://wings.example.com/og.png',
        siteName: 'WINGS',
      },
    });
    apiMocks.createPost.mockResolvedValue({
      success: true,
      data: { id: 'post-101', content: 'ok', publishStatus: 'published' },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('HashtagText renders clickable @mention button when profile callback & mention metadata match', () => {
    const onOpenProfile = vi.fn();
    render(
      <HashtagText
        text="Cảm ơn @thutrang và @unknown #wings"
        mentions={[{ userId: 'u-2', username: 'thutrang', fullName: 'Thu Trang' }]}
        onOpenProfile={onOpenProfile}
      />
    );
    const mentionBtn = screen.getByRole('button', { name: '@thutrang' });
    fireEvent.click(mentionBtn);
    expect(onOpenProfile).toHaveBeenCalledWith({ id: 'u-2', username: 'thutrang', name: 'Thu Trang' });
    expect(screen.getByText('@unknown')).toBeTruthy();
    expect(screen.getByRole('link', { name: '#wings' })).toBeTruthy();
  });

  it('CreatePostCard supports draft restore/clear, emoji, feeling/location, poll, @mention, link preview & submit', async () => {
    savePostDraft(demoUser.id, {
      content: 'Bản nháp đã lưu trước đó',
      feeling: '😊 Đang cảm thấy vui vẻ',
      location: 'Đà Nẵng',
    });

    const onAddPost = vi.fn();
    render(<CreatePostCard currentUser={demoUser} onAddPost={onAddPost} />);

    // Restores saved draft and allows clearing it
    const textarea = screen.getByPlaceholderText(/bạn đang nghĩ gì thế/i);
    await waitFor(() => expect(textarea.value).toBe('Bản nháp đã lưu trước đó'));
    expect(screen.getByText('Đã khôi phục bản nháp')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /xóa nháp/i }));
    expect(textarea.value).toBe('');

    // Type @mention -> select friend from dropdown
    fireEvent.change(textarea, { target: { value: 'Hẹn gặp @thu', selectionStart: 12 } });
    const friendOption = await screen.findByRole('option', { name: /Thu Trang/i });
    fireEvent.click(friendOption);
    expect(textarea.value).toContain('@thutrang ');

    // Open Emoji picker and insert emoji
    fireEvent.click(screen.getByRole('button', { name: /emoji/i }));
    fireEvent.click(screen.getByRole('button', { name: '🎉' }));
    expect(textarea.value).toContain('🎉');

    // Open Feeling/Location panel
    fireEvent.click(screen.getByRole('button', { name: /cảm xúc \/ vị trí/i }));
    fireEvent.click(screen.getByRole('button', { name: '☕ Đang uống cà phê' }));
    fireEvent.change(screen.getByPlaceholderText(/check-in địa điểm/i), { target: { value: 'TP.HCM' } });

    // Open Poll panel -> test validation error then fill 2 valid options + add/remove 3rd
    fireEvent.click(screen.getByRole('button', { name: /khảo sát/i }));
    fireEvent.click(screen.getByRole('button', { name: /đăng bài/i }));
    expect(await screen.findByText(/ít nhất 2 lựa chọn/i)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText(/câu hỏi khảo sát/i), { target: { value: 'Đi đâu?' } });
    fireEvent.change(screen.getByPlaceholderText('Lựa chọn 1'), { target: { value: 'Cà phê' } });
    fireEvent.change(screen.getByPlaceholderText('Lựa chọn 2'), { target: { value: 'Trà sữa' } });
    fireEvent.click(screen.getByRole('button', { name: /thêm lựa chọn/i }));
    fireEvent.click(screen.getByRole('button', { name: /xóa lựa chọn 3/i }));

    // Add URL to trigger debounced Link Preview
    fireEvent.change(textarea, {
      target: {
        value: 'Hẹn gặp @thutrang 🎉 xem https://wings.example.com/blog',
        selectionStart: 56,
      },
    });
    expect(await screen.findByText('WINGS Blog', {}, { timeout: 2000 })).toBeTruthy();

    // Submit full Group 1 post
    fireEvent.click(screen.getByRole('button', { name: /đăng bài/i }));
    await waitFor(() => expect(apiMocks.createPost).toHaveBeenCalledTimes(1));
    const submittedPayload = apiMocks.createPost.mock.calls[0][0];
    expect(submittedPayload.feeling).toBe('☕ Đang uống cà phê');
    expect(submittedPayload.location).toBe('TP.HCM');
    expect(submittedPayload.mentions).toEqual(['thutrang']);
    expect(submittedPayload.poll.options).toEqual(['Cà phê', 'Trà sữa']);
    expect(submittedPayload.linkPreview.url).toBe('https://wings.example.com/blog');
    expect(onAddPost).toHaveBeenCalledTimes(1);
  });

  it('CreatePostCard supports scheduling presets and rejects past schedule time', async () => {
    const scheduledIso = new Date(Date.now() + 3600_000).toISOString();
    apiMocks.createPost.mockResolvedValueOnce({
      success: true,
      data: { id: 'post-sched', content: 'Hẹn giờ', publishStatus: 'scheduled', scheduledAt: scheduledIso },
    });

    const onAddPost = vi.fn();
    render(<CreatePostCard currentUser={demoUser} onAddPost={onAddPost} />);

    const textarea = screen.getByPlaceholderText(/bạn đang nghĩ gì thế/i);
    fireEvent.change(textarea, { target: { value: 'Bài viết hẹn giờ ra mắt' } });
    fireEvent.click(screen.getByRole('button', { name: /hẹn giờ/i }));

    // Past date triggers error
    const scheduleInput = screen.getByLabelText(/thời gian hẹn đăng bài/i);
    fireEvent.change(scheduleInput, { target: { value: '2020-01-01T10:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hẹn giờ đăng' }));
    expect(await screen.findByText(/phải ở tương lai/i)).toBeTruthy();

    // Click "+1 giờ" preset and submit
    fireEvent.click(screen.getByRole('button', { name: '+1 giờ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hẹn giờ đăng' }));
    await waitFor(() => expect(apiMocks.createPost).toHaveBeenCalledTimes(1));
    expect(apiMocks.createPost.mock.calls[0][0].scheduledAt).toBeTruthy();
    expect(await screen.findByText(/đã hẹn giờ đăng bài vào/i)).toBeTruthy();
  });

  it('PostCard renders feeling, location, scheduled badge, interactive poll voting & link preview', async () => {
    const updatedPoll = {
      question: 'Chọn khung giờ?',
      options: [
        { id: 'opt_1', text: 'Sáng', votesCount: 1 },
        { id: 'opt_2', text: 'Chiều', votesCount: 0 },
      ],
      totalVotes: 1,
      myVotes: ['opt_1'],
      allowMultiple: false,
      expiresAt: new Date(Date.now() + 86400_000).toISOString(),
      isExpired: false,
    };
    apiMocks.votePostPoll.mockResolvedValueOnce({
      success: true,
      data: { id: 'post-50', poll: updatedPoll },
    });

    const onUpdatePost = vi.fn();
    const onOpenProfile = vi.fn();
    const post = {
      id: 'post-50',
      author: { id: 'u-other', name: 'Thu Trang', username: 'thutrang', avatar: 'https://example.com/b.jpg' },
      content: 'Hỏi ý kiến @minhanh nhé #poll',
      createdAt: new Date().toISOString(),
      privacy: 'public',
      feeling: '🥳 Hào hứng',
      location: 'Hà Nội',
      publishStatus: 'scheduled',
      scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
      mentions: [{ userId: demoUser.id, username: 'minhanh', fullName: 'Minh Anh' }],
      poll: {
        question: 'Chọn khung giờ?',
        options: [
          { id: 'opt_1', text: 'Sáng', votesCount: 0 },
          { id: 'opt_2', text: 'Chiều', votesCount: 0 },
        ],
        totalVotes: 0,
        myVotes: [],
        allowMultiple: false,
        expiresAt: new Date(Date.now() + 86400_000).toISOString(),
        isExpired: false,
      },
      linkPreview: {
        url: 'https://wings.example.com/event',
        domain: 'wings.example.com',
        title: 'Sự kiện cộng đồng',
        description: 'Gặp mặt cuối tuần',
        image: 'https://wings.example.com/event.jpg',
        siteName: 'WINGS',
      },
      comments: [],
    };

    render(
      <PostCard
        post={post}
        currentUser={demoUser}
        onUpdatePost={onUpdatePost}
        onOpenProfile={onOpenProfile}
      />
    );

    expect(screen.getByText(/🥳 Hào hứng/)).toBeTruthy();
    expect(screen.getByText('Hà Nội')).toBeTruthy();
    expect(screen.getByText(/Hẹn đăng:/i)).toBeTruthy();
    expect(screen.getByText('Sự kiện cộng đồng')).toBeTruthy();

    // Vote on poll option "Sáng"
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Sáng/i }));
    });
    await waitFor(() => expect(apiMocks.votePostPoll).toHaveBeenCalledWith({
      userId: demoUser.id,
      postId: 'post-50',
      optionId: 'opt_1',
    }));
    expect(await screen.findByText('100% (1)')).toBeTruthy();
    expect(onUpdatePost).toHaveBeenCalledTimes(1);
  });

  it('CommentInputBar & PostCard support comment @mention autocomplete, link preview & clickable comment mentions', async () => {
    const onChange = vi.fn();
    const onSelectMention = vi.fn();
    const onLinkPreviewChange = vi.fn();
    const { rerender } = render(
      <CommentInputBar
        userId={demoUser.id}
        userName={demoUser.name}
        value="Chào "
        onChange={onChange}
        onSubmit={(e) => e.preventDefault()}
        onSelectMention={onSelectMention}
        onLinkPreviewChange={onLinkPreviewChange}
      />
    );

    const input = screen.getByPlaceholderText(/viết bình luận công khai/i);
    fireEvent.change(input, { target: { value: 'Chào @thu', selectionStart: 9 } });
    rerender(
      <CommentInputBar
        userId={demoUser.id}
        userName={demoUser.name}
        value="Chào @thu"
        onChange={onChange}
        onSubmit={(e) => e.preventDefault()}
        onSelectMention={onSelectMention}
        onLinkPreviewChange={onLinkPreviewChange}
      />
    );
    const option = await screen.findByRole('option', { name: /Thu Trang/i });
    fireEvent.click(option);
    expect(onChange).toHaveBeenCalledWith('Chào @thutrang ');
    expect(onSelectMention).toHaveBeenCalledWith(expect.objectContaining({ username: 'thutrang' }));

    // Rerender with URL to trigger debounced comment link preview
    rerender(
      <CommentInputBar
        userId={demoUser.id}
        userName={demoUser.name}
        value="Xem https://wings.example.com/blog"
        onChange={onChange}
        onSubmit={(e) => e.preventDefault()}
        onSelectMention={onSelectMention}
        onLinkPreviewChange={onLinkPreviewChange}
      />
    );
    expect(await screen.findByText('WINGS Blog', {}, { timeout: 2000 })).toBeTruthy();
    expect(onLinkPreviewChange).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://wings.example.com/blog' }));

    fireEvent.click(screen.getByRole('button', { name: /xóa xem trước liên kết bình luận/i }));
    expect(screen.queryByText('WINGS Blog')).toBeNull();

    // PostCard renders clickable @mention and Link Preview inside a comment bubble
    const onOpenProfile = vi.fn();
    render(
      <PostCard
        currentUser={demoUser}
        onOpenProfile={onOpenProfile}
        post={{
          id: 'post-60',
          author: { id: 'u-other', name: 'Thu Trang', username: 'thutrang', avatar: 'https://example.com/b.jpg' },
          content: 'Bài viết có bình luận phong phú',
          createdAt: new Date().toISOString(),
          privacy: 'public',
          comments: [
            {
              id: 'cmt-1',
              author: { id: 'u-other', name: 'Thu Trang', username: 'thutrang', avatar: 'https://example.com/b.jpg' },
              content: 'Cảm ơn @minhanh nha! https://wings.example.com/blog',
              mentions: [{ userId: demoUser.id, username: 'minhanh', fullName: 'Minh Anh' }],
              linkPreview: {
                url: 'https://wings.example.com/blog',
                domain: 'wings.example.com',
                title: 'Thẻ liên kết bình luận',
                description: 'Xem trước link trong comment',
                image: 'https://wings.example.com/og.png',
              },
              createdAt: new Date().toISOString(),
            },
          ],
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Bình luận' }));
    const cmtMentionBtn = screen.getByRole('button', { name: '@minhanh' });
    fireEvent.click(cmtMentionBtn);
    expect(onOpenProfile).toHaveBeenCalledWith({ id: demoUser.id, username: 'minhanh', name: 'Minh Anh' });
    expect(screen.getByText('Thẻ liên kết bình luận')).toBeTruthy();
  });
});
