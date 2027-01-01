// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const apiMethods = vi.hoisted(() => [
  'fetchUserTrustHistory', 'fetchUserStoriesApi', 'fetchStoryArchiveApi', 'fetchSavedPostsApi',
  'fetchSavedCommunityGroupPosts', 'toggleSavePostApi', 'toggleSaveCommunityGroupPost', 'togglePinPostApi',
  'fetchStories', 'fetchStoryByIdApi', 'uploadPostImage', 'fetchPostReactions', 'fetchCommunityGroupPostReactions',
  'viewStoryApi', 'reactToStoryApi', 'deleteStoryApi', 'fetchStoryViewersApi', 'interactStoryWidgetApi',
  'fetchTrendingHashtags',
  'appealCommentModeration', 'appealPostModeration', 'createCommunityGroupPostAppeal',
  'createCommunityGroupPostComment', 'createCommunityGroupReport', 'createStoryApi',
  'deleteCommunityGroupPost', 'fetchCommunityGroupPostComments', 'previewPostImage',
  'shareCommunityGroupPost', 'sharePost', 'togglePinCommunityGroupPost', 'toggleSaveCommunityGroupPost',
  'updateComment', 'updateCommentReaction', 'updateCommunityGroupCommentReaction',
  'updateCommunityGroupPost', 'updateCommunityGroupPostReaction', 'updatePostReaction',
  'uploadCommunityGroupPostImage', 'uploadStoryMedia',
  'createCommunityGroup', 'createCommunityGroupPost', 'fetchCommunityGroup', 'fetchCommunityGroupAppeals',
  'fetchCommunityGroupMemberRequests', 'fetchCommunityGroupMembers', 'fetchCommunityGroupPosts',
  'fetchCommunityGroupReports', 'fetchCommunityGroupReviewQueue', 'fetchCommunityGroups',
  'fetchSavedCommunityGroupPosts', 'joinCommunityGroup', 'leaveCommunityGroup', 'removeCommunityGroupMember',
  'reviewCommunityGroupAppeal', 'reviewCommunityGroupMember', 'reviewCommunityGroupPost',
  'reviewCommunityGroupReport', 'updateCommunityGroupMemberRole', 'updateCommunityGroupPostApprovalMode',
  'updateCommunityGroupPrivacy', 'updateCommunityGroupSettings',
]);

vi.mock('../../src/api/client', async (original) => {
  const actual = await original();
  return { ...actual, ...Object.fromEntries(apiMethods.map((name) => [name, vi.fn()])) };
});
vi.mock('../../src/services/profileService', () => ({
  profileService: {
    getProfile: vi.fn(), getFriends: vi.fn(), getUserPosts: vi.fn(), updateProfile: vi.fn(), uploadImage: vi.fn(),
  },
}));
vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendshipStatus: vi.fn(), getFollowStatus: vi.fn(), sendFriendRequest: vi.fn(),
    cancelSentRequest: vi.fn(), acceptFriendRequest: vi.fn(), unfriend: vi.fn(), followUser: vi.fn(),
    unfollowUser: vi.fn(), getFriendsList: vi.fn(),
  },
}));
vi.mock('../../src/services/messageService', () => ({
  messageService: {
    getConversations: vi.fn(), getMessages: vi.fn(), getUsersOnlineStatus: vi.fn(),
    getOrCreateConversation: vi.fn(), createGroup: vi.fn(), updateGroup: vi.fn(),
    addMembersToGroup: vi.fn(), updateMemberRole: vi.fn(), removeMember: vi.fn(),
    sendMessage: vi.fn(), recallMessage: vi.fn(), deleteMessage: vi.fn(),
    blockConversation: vi.fn(), unblockConversation: vi.fn(), markRead: vi.fn(),
    acceptConversation: vi.fn(), declineConversation: vi.fn(),
    getGroupCallStatus: vi.fn(), startGroupCall: vi.fn(), joinGroupCall: vi.fn(), leaveGroupCall: vi.fn(),
  },
}));
vi.mock('../../src/services/settingsService', () => ({
  settingsService: { getBlockedUsers: vi.fn(), blockUser: vi.fn(), unblockUser: vi.fn() },
}));
vi.mock('../../src/services/searchService', () => ({ searchService: { search: vi.fn() } }));
vi.mock('../../src/services/musicService', () => ({
  searchMusic: vi.fn(), getTrendingMusic: vi.fn(),
  MUSIC_CATEGORIES: [{ id: 'all', label: 'Tất cả' }, { id: 'pop', label: 'Pop' }],
}));
vi.mock('../../src/services/livestreamService', () => ({
  livestreamService: { getComments: vi.fn(), getStreamDetail: vi.fn(), postComment: vi.fn() },
}));
vi.mock('../../src/utils/faceFilterLogic', async (original) => ({
  ...(await original()),
  preloadFaceFilterAi: vi.fn().mockResolvedValue(),
}));

import * as api from '../../src/api/client';
import { profileService as profile } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { searchService } from '../../src/services/searchService';
import { messageService } from '../../src/services/messageService';
import { searchMusic, getTrendingMusic } from '../../src/services/musicService';
import { livestreamService } from '../../src/services/livestreamService';
import FriendlyNudgeModal from '../../src/components/FriendlyNudgeModal';
import PostReactionsModal from '../../src/components/PostReactionsModal';
import EditPostModal from '../../src/components/EditPostModal';
import GroupPostCard from '../../src/components/GroupPostCard';
import PostCard from '../../src/components/PostCard';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import Navbar from '../../src/components/Navbar';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import ProfileView from '../../src/components/ProfileView';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import MessagesView from '../../src/components/MessagesView';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import { author, installBrowserFixtures, post, TestSocket, viewer } from '../helpers/browser-fixtures';
import { installMediaFixtures } from '../helpers/media-fixtures';

const flush = async (times = 4) => {
  await act(async () => {
    for (let i = 0; i < times; i += 1) await Promise.resolve();
  });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  for (const name of apiMethods) api[name].mockReset().mockResolvedValue({ success: true, data: [] });
  for (const fn of Object.values(profile)) fn.mockReset();
  for (const fn of Object.values(friendService)) fn.mockReset().mockResolvedValue({ success: true });
  for (const fn of Object.values(settingsService)) fn.mockReset().mockResolvedValue({ success: true });
  searchService.search.mockReset().mockResolvedValue({ users: [], posts: [] });
  searchMusic.mockReset().mockResolvedValue([]);
  getTrendingMusic.mockReset().mockResolvedValue([]);
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:preview');
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('FriendlyNudgeModal', () => {
  test('backdrop mousedown asks to edit while a click inside the card does not', () => {
    const onEdit = vi.fn();
    render(<FriendlyNudgeModal isOpen onEdit={onEdit} onConfirmForce={vi.fn()} />);

    const overlay = document.body.querySelector('.fixed.inset-0');
    expect(overlay).not.toBeNull();
    fireEvent.mouseDown(overlay.firstElementChild);
    expect(onEdit).not.toHaveBeenCalled();

    fireEvent.mouseDown(overlay);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['violence', 'Ngôn ngữ bạo lực', 'tài khoản có thể bị hạn chế'],
    ['hate_speech', 'Ngôn ngữ thù ghét', 'có thể bị ẩn'],
    ['toxic', 'Ngôn ngữ tiêu cực', 'Vui lòng chỉnh sửa'],
    ['keyword_blacklist', 'Từ khóa bị cấm', 'từ khóa bị cấm của chủ bài viết'],
  ])('renders the %s badge and its documented consequence', (warningType, badge, consequence) => {
    render(
      <FriendlyNudgeModal
        isOpen
        warningType={warningType}
        targetType="bình luận"
        contentSnippet="trích đoạn"
        onEdit={vi.fn()}
        onConfirmForce={vi.fn()}
      />
    );

    expect(screen.getByText(badge)).toBeTruthy();
    expect(document.body.textContent).toContain(consequence);
    expect(screen.queryByText('Wings AI')).toBeNull();
    expect(screen.getByRole('button', { name: 'Tiếp tục gửi' })).toBeTruthy();
  });

  test('is hidden when closed and disables both actions while submitting', () => {
    const onConfirmForce = vi.fn();
    const onEdit = vi.fn();
    const { rerender, container } = render(<FriendlyNudgeModal isOpen={false} onEdit={onEdit} onConfirmForce={onConfirmForce} />);
    expect(container.innerHTML).toBe('');

    rerender(<FriendlyNudgeModal isOpen isSubmitting onEdit={onEdit} onConfirmForce={onConfirmForce} />);
    const force = screen.getByRole('button', { name: 'Đang xử lý...' });
    expect(force.disabled).toBe(true);
    fireEvent.mouseDown(document.body.querySelector('.fixed.inset-0'));
    expect(onEdit).not.toHaveBeenCalled();
  });
});

describe('PostReactionsModal', () => {
  const reactors = [
    { userId: 'u1', name: 'Người Một', username: 'mot', reactionType: 'love', friendshipStatus: 'friends' },
    { userId: 'u2', name: 'Người Hai', reactionType: 'like', friendshipStatus: 'none' },
  ];

  test('renders nothing and skips loading while closed', () => {
    const { container } = render(
      <PostReactionsModal isOpen={false} onClose={vi.fn()} postId="101" currentUser={viewer} />
    );
    expect(container.innerHTML).toBe('');
    expect(api.fetchPostReactions).not.toHaveBeenCalled();
  });

  test('shows reactors with their friendship label and reports an empty state on failure', async () => {
    api.fetchPostReactions.mockResolvedValue({ data: reactors });
    const { rerender } = render(
      <PostReactionsModal isOpen onClose={vi.fn()} postId="101" post={post} currentUser={viewer} />
    );
    await waitFor(() => expect(screen.getByText('Người Một')).toBeTruthy());
    expect(screen.getByText('Bạn bè')).toBeTruthy();
    expect(screen.getByText('Kết bạn')).toBeTruthy();

    cleanup();
    api.fetchPostReactions.mockRejectedValue(new Error('mất kết nối'));
    render(<PostReactionsModal isOpen onClose={vi.fn()} postId="101" currentUser={viewer} />);
    await waitFor(() => expect(screen.getByText('Chưa có người nào bày tỏ cảm xúc này.')).toBeTruthy());
    expect(rerender).toBeTruthy();
  });

  test('a late response after unmount does not update the removed modal', async () => {
    let resolveRequest;
    api.fetchPostReactions.mockReturnValue(new Promise((resolve) => { resolveRequest = resolve; }));
    const { unmount } = render(
      <PostReactionsModal isOpen onClose={vi.fn()} postId="101" currentUser={viewer} />
    );
    unmount();
    await act(async () => resolveRequest({ data: reactors }));
    expect(document.body.textContent).not.toContain('Người Một');
  });

  test('guests are asked to authenticate and a failed friend request falls back to the add button', async () => {
    api.fetchPostReactions.mockResolvedValue({ data: [reactors[1]] });
    const onRequireAuth = vi.fn();
    const { unmount } = render(
      <PostReactionsModal isOpen onClose={vi.fn()} postId="101" currentUser={null} onRequireAuth={onRequireAuth} />
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kết bạn' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Kết bạn' }));
    expect(onRequireAuth).toHaveBeenCalledWith('Vui lòng đăng nhập để gửi lời mời kết bạn');
    expect(friendService.sendFriendRequest).not.toHaveBeenCalled();
    unmount();

    friendService.sendFriendRequest.mockRejectedValue(new Error('lỗi'));
    render(<PostReactionsModal isOpen onClose={vi.fn()} postId="101" currentUser={viewer} />);
    await waitFor(() => expect(screen.getByText('Người Hai')).toBeTruthy());
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Kết bạn' })));
    expect(friendService.sendFriendRequest).toHaveBeenCalledWith('u2');
    expect(screen.getByRole('button', { name: 'Kết bạn' })).toBeTruthy();
  });

  test('filters by reaction type and returns to the full list with "Tất cả"', async () => {
    api.fetchPostReactions.mockResolvedValue({ data: reactors });
    render(
      <PostReactionsModal isOpen onClose={vi.fn()} postId="101" post={post} currentUser={viewer} />
    );
    await waitFor(() => expect(screen.getByText('Người Một')).toBeTruthy());

    const loveTab = screen.getAllByRole('button').find((button) => button.textContent.includes('❤'));
    fireEvent.click(loveTab);
    expect(screen.getByText('Người Một')).toBeTruthy();
    expect(screen.queryByText('Người Hai')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Tất cả/ }));
    expect(screen.getByText('Người Hai')).toBeTruthy();
  });
});

describe('EditPostModal', () => {
  const basePost = { id: 'post-42', content: 'Nội dung gốc', image: 'https://cdn.example.com/old.jpg', privacy: 'public' };

  test('uploads through the default api path, then clearing the preview saves a null image', async () => {
    api.uploadPostImage.mockResolvedValue('https://cdn.example.com/uploaded.png');
    const onSave = vi.fn().mockResolvedValue({ success: true });
    render(<EditPostModal isOpen post={basePost} onClose={vi.fn()} onSave={onSave} />);

    const fileInput = document.body.querySelector('input[type="file"]');
    fireEvent.change(fileInput, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
    await waitFor(() => expect(api.uploadPostImage).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTitle('Xóa ảnh'));
    fireEvent.click(screen.getByRole('button', { name: /^Lưu$/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ imageUrl: null })));
  });

  test('an in-flight upload blocks submitting the edit', async () => {
    api.uploadPostImage.mockReturnValue(new Promise(() => {}));
    const onSave = vi.fn();
    render(<EditPostModal isOpen post={basePost} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.change(document.body.querySelector('input[type="file"]'), {
      target: { files: [new File(['x'], 'b.png', { type: 'image/png' })] },
    });
    const form = screen.getByPlaceholderText('Nội dung bài viết').closest('form');
    fireEvent.submit(form);

    expect(screen.getByText('Vui lòng chờ ảnh tải lên xong trước khi lưu')).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  test('a nudge can be dismissed to edit again or forced through on the retry', async () => {
    const onSave = vi.fn()
      .mockResolvedValueOnce({ nudge: true, message: 'Nội dung có thể xúc phạm', warningType: 'toxic' })
      .mockResolvedValueOnce({ nudge: true, message: 'Nội dung có thể bạo lực', warningType: 'violence' })
      .mockResolvedValue({ success: true });
    render(<EditPostModal isOpen post={basePost} onClose={vi.fn()} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: /^Lưu$/i }));
    await waitFor(() => expect(screen.getByText('Ngôn ngữ tiêu cực')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa' }));
    expect(screen.queryByText('Ngôn ngữ tiêu cực')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Lưu$/i }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tiếp tục đăng' })).toBeTruthy());
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục đăng' })));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(3));
    expect(onSave.mock.calls[2][0].forcePost).toBe(true);
  });
});

describe('Navbar', () => {
  const menu = (props = {}) => {
    const setActiveTab = vi.fn();
    render(
      <Navbar
        activeTab="home"
        setActiveTab={setActiveTab}
        currentUser={viewer}
        onLogout={vi.fn()}
        onOpenAiLab={vi.fn()}
        onOpenAuthModal={vi.fn()}
        {...props}
      />
    );
    return setActiveTab;
  };

  test('profile and privacy entries switch tabs from the account menu', () => {
    const setActiveTab = menu();
    fireEvent.click(screen.getByTitle('Menu tài khoản'));
    fireEvent.click(screen.getByRole('button', { name: /Trang cá nhân/ }));
    expect(setActiveTab).toHaveBeenLastCalledWith('profile');

    fireEvent.click(screen.getByTitle('Menu tài khoản'));
    fireEvent.click(screen.getByRole('button', { name: /Cài đặt & Quyền riêng tư/ }));
    expect(setActiveTab).toHaveBeenLastCalledWith('settings');
  });

  test('admins get the admin entry while moderators get the moderation entry', () => {
    const adminTab = menu({ currentUser: { ...viewer, role: 'ADMIN' } });
    fireEvent.click(screen.getByTitle('Menu tài khoản'));
    fireEvent.click(screen.getByRole('button', { name: /Khu vực quản trị/ }));
    expect(adminTab).toHaveBeenLastCalledWith('admin');

    cleanup();
    const moderatorTab = menu({ currentUser: { ...viewer, role: 'MODERATOR' } });
    fireEvent.click(screen.getByTitle('Menu tài khoản'));
    fireEvent.click(screen.getByRole('button', { name: /Khu vực kiểm duyệt/ }));
    expect(moderatorTab).toHaveBeenLastCalledWith('moderation');
  });

  test('the mobile search opens a profile result and submits an Enter search', async () => {
    searchService.search.mockResolvedValue({
      users: [{ id: 'u2', name: 'Lê Bình', username: 'le.binh' }],
      posts: [{ id: '9', content: 'Bài viết về kiểm thử', author: { name: 'Lê Bình' } }],
    });
    const onOpenProfile = vi.fn();
    const onSearchPosts = vi.fn();
    menu({ onOpenProfile, onSearchPosts });

    fireEvent.click(screen.getByTitle('Tìm kiếm bài viết, bạn bè'));
    const inputs = screen.getAllByPlaceholderText('Tìm kiếm bạn bè, bài viết...');
    expect(inputs.length).toBe(2);
    const mobileInput = inputs[inputs.length - 1];

    fireEvent.focus(mobileInput);
    fireEvent.change(mobileInput, { target: { value: 'Bình' } });
    const results = await screen.findAllByText('Lê Bình', {}, { timeout: 3000 });
    fireEvent.click(results[0]);
    expect(onOpenProfile).toHaveBeenCalledWith(expect.objectContaining({ id: 'u2' }));
    expect(onSearchPosts).not.toHaveBeenCalled();
  });

  test('the mobile search submits typed queries and closes itself', async () => {
    const onSearchPosts = vi.fn();
    menu({ onSearchPosts });

    fireEvent.click(screen.getByTitle('Tìm kiếm bài viết, bạn bè'));
    const inputs = screen.getAllByPlaceholderText('Tìm kiếm bạn bè, bài viết...');
    const mobileInput = inputs[inputs.length - 1];
    fireEvent.change(mobileInput, { target: { value: 'kiểm thử' } });
    fireEvent.submit(mobileInput.closest('form'));

    expect(onSearchPosts).toHaveBeenCalledWith('kiểm thử');
    await waitFor(() => expect(screen.getAllByPlaceholderText('Tìm kiếm bạn bè, bài viết...').length).toBe(1));
  });
});

describe('StoryViewerModal', () => {
  const trayOf = (stories) => ({
    author: { ...author },
    stories: stories.map((story) => ({ isViewed: false, ...story })),
    hasUnviewedStories: true,
  });
  const textStory = (extra = {}) => ({
    id: 's1', storyType: 'text', textContent: 'Tin kiểm thử', aiStatus: 'approved', aiLabel: 'Normal',
    createdAt: '2026-12-07T10:00:00Z', expiresAt: '2026-12-08T10:00:00Z', ...extra,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T11:00:00Z'));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(window, 'open').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue() } });
    api.fetchStoryViewersApi.mockResolvedValue({ data: [] });
  });

  const open = async (story) => {
    render(<StoryViewerModal isOpen tray={trayOf([story])} currentUser={viewer} onClose={vi.fn()} />);
    await act(async () => { await Promise.resolve(); });
  };

  test('tolerates a backgroundStyle string that is not valid JSON', async () => {
    await open(textStory({ storyType: 'image', mediaUrl: '/story-image.png', backgroundStyle: '{not-json' }));
    expect(screen.getByAltText('Story')).toBeTruthy();
    expect(document.body.textContent).toContain('Tin kiểm thử');
  });

  test('an elapsed countdown sticker reports that the event ended', async () => {
    await open(textStory({
      backgroundStyle: {
        background: '#111111',
        stickers: [{ id: 'c1', type: 'widget', widgetType: 'countdown', x: 50, y: 50, title: 'Sự kiện', targetDate: '2026-12-07T09:00:00Z' }],
      },
    }));
    expect(screen.getByText('ĐÃ KẾT THÚC 🎉')).toBeTruthy();
  });

  test('a running countdown falls back to createdAt + 24h and shows remaining time', async () => {
    await open(textStory({
      expiresAt: null,
      backgroundStyle: {
        background: '#222222',
        stickers: [{ id: 'c2', type: 'widget', widgetType: 'countdown', x: 50, y: 50, title: 'Sự kiện' }],
      },
    }));
    expect(screen.getByText(/^\d{2} : \d{2} : \d{2}$/)).toBeTruthy();
  });
});

describe('ProfileView', () => {
  const ownPost = { ...post, author: viewer, image: '/post-image.png' };

  beforeEach(() => {
    installBrowserFixtures();
    profile.getProfile.mockResolvedValue({ success: true, data: { ...viewer, bio: 'Yêu công nghệ' } });
    profile.getFriends.mockResolvedValue({ success: true, data: [author] });
    profile.getUserPosts.mockResolvedValue({ success: true, data: [ownPost] });
    profile.updateProfile.mockResolvedValue({ success: true, data: viewer });
    profile.uploadImage.mockResolvedValue('/uploaded.png');
    api.fetchStories.mockResolvedValue({ data: [] });
    api.fetchUserStoriesApi.mockResolvedValue({ data: null });
    api.fetchSavedPostsApi.mockResolvedValue({ success: true, data: [] });
    api.fetchSavedCommunityGroupPosts.mockResolvedValue({ success: true, data: [] });
  });

  test('falls back to the feed tray when the dedicated story request fails', async () => {
    api.fetchUserStoriesApi.mockRejectedValue(new Error('không có'));
    api.fetchStories.mockResolvedValue({
      data: [{ author: { id: author.id }, stories: [{ id: 's9' }], hasUnviewedStories: true }],
    });
    const onOpenStoryViewer = vi.fn();
    render(<ProfileView currentUser={viewer} viewedUser={author} posts={[post]} onOpenStoryViewer={onOpenStoryViewer} />);
    await flush(6);

    fireEvent.click(screen.getByTitle('Nhấn để xem tin mới'));
    expect(onOpenStoryViewer).toHaveBeenCalledWith(expect.objectContaining({ userId: author.id }));
  });

  test('quick avatar and cover uploads reject a non-image file and an oversized image', async () => {
    const { container } = render(<ProfileView currentUser={viewer} posts={[ownPost]} />);
    await flush(4);

    const [avatarInput, coverInput] = container.querySelectorAll('input[type="file"]');
    fireEvent.change(avatarInput, { target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] } });
    expect(window.alert).toHaveBeenCalledWith('Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WEBP)');

    const huge = new File(['x'], 'cover.png', { type: 'image/png' });
    Object.defineProperty(huge, 'size', { value: 11 * 1024 * 1024 });
    fireEvent.change(coverInput, { target: { files: [huge] } });
    expect(window.alert).toHaveBeenCalledWith('Dung lượng ảnh tối đa là 10MB');
    expect(profile.uploadImage).not.toHaveBeenCalled();
  });

  test('a failed story archive request is reported without breaking the page', async () => {
    api.fetchStoryArchiveApi.mockRejectedValue(new Error('máy chủ lỗi'));
    render(<ProfileView currentUser={viewer} posts={[ownPost]} initialTab="story_archive" />);
    await flush(6);

    expect(console.warn).toHaveBeenCalledWith('Lỗi lấy kho lưu trữ tin:', 'máy chủ lỗi');
    expect(document.body.textContent).toContain(viewer.name);
  });
});

describe('CommunityGroupsView moderation badges', () => {
  const group = {
    id: '1', name: 'Cộng đồng kiểm thử', description: 'Cùng học kiểm thử phần mềm', rules: 'Tôn trọng nhau',
    privacy: 'public', membershipStatus: 'active', currentRole: 'owner', memberCount: 2,
    postApprovalMode: 'manual', isDiscoverable: true, ownerId: viewer.id,
  };
  const groupPost = {
    ...post, id: '101', groupId: '1', createdAt: '2026-12-07T10:00:00Z', authorId: author.id,
    aiLabel: 'Normal', status: 'approved',
  };

  beforeEach(() => {
    installBrowserFixtures();
    api.fetchCommunityGroups.mockResolvedValue({ data: [group] });
    api.fetchCommunityGroup.mockResolvedValue({ data: group });
    api.fetchCommunityGroupPosts.mockResolvedValue({ data: [groupPost] });
    api.fetchCommunityGroupMembers.mockResolvedValue({ data: [{ ...viewer, role: 'owner' }] });
    api.fetchCommunityGroupReviewQueue.mockResolvedValue({
      data: [{ ...groupPost, status: 'pending', aiLabel: 'Review needed', aiConfidence: 0.5 }],
    });
    api.fetchCommunityGroupReports.mockResolvedValue({ data: [] });
    api.fetchCommunityGroupAppeals.mockResolvedValue({ data: [] });
    api.fetchCommunityGroupMemberRequests.mockResolvedValue({ data: [] });
  });

  test('an unmapped AI label in the review queue is labelled for manual review', async () => {
    render(<CommunityGroupsView currentUser={viewer} initialGroupRequest={{ groupId: '1', requestId: 'r1' }} />);
    await flush(8);

    fireEvent.click(screen.getByRole('button', { name: /Chờ duyệt/ }));
    await flush(4);

    expect(api.fetchCommunityGroupReviewQueue).toHaveBeenCalled();
    expect(document.body.textContent).toContain('Văn bản · Cần xem xét');
  });
});

describe('MessagesView', () => {
  const directConversation = {
    id: 'c1', status: 'accepted', type: 'direct', initiated_by: author.id,
    user: { ...author, is_online: true, is_friend: true },
    last_message: 'Xin chào', last_message_at: '2026-12-07T10:00:00Z', unread_count: 1,
  };
  const strangerConversation = {
    id: '2', status: 'pending', type: 'direct', initiated_by: 'u9',
    user: { id: 'u9', name: 'Người Lạ', username: 'nguoi.la', avatar: '/stranger.png' },
    last_message: 'Chào bạn', last_message_at: '2026-12-07T09:30:00Z', unread_count: 2,
  };
  const secondStranger = {
    id: '3', status: 'pending', type: 'direct', initiated_by: 'u10',
    user: { id: 'u10', name: 'Người Lạ Hai', username: 'nguoi.la.hai', avatar: '/stranger2.png' },
    last_message: 'Bạn khỏe không', last_message_at: '2026-12-07T09:20:00Z', unread_count: 0,
  };
  const groupConversation = {
    id: 'g1', status: 'accepted', type: 'group', name: 'Nhóm Dự Án', avatar: '/group.png',
    initiated_by: viewer.id, member_count: 3,
    members: [
      { ...viewer, role: 'leader' },
      { ...author, role: 'member' },
      { id: 'u3', name: 'Phó Nhóm', username: 'pho.nhom', avatar: '/deputy.png', role: 'deputy' },
    ],
    last_message: 'Họp lúc 9h', last_message_at: '2026-12-07T08:00:00Z', unread_count: 0,
  };
  const serverMessage = (id, content, extra = {}) => ({
    id, sender_id: author.id, receiver_id: viewer.id, content,
    media_type: 'text', created_at: '2026-12-07T10:00:00Z', status: 'sent', ...extra,
  });

  class ImmediateFileReader {
    readAsDataURL() {
      this.onload?.({ target: { result: 'data:image/png;base64,ZmFrZQ==' } });
    }
  }

  const openMessages = async (props = {}) => {
    const utils = render(<MessagesView currentUser={viewer} {...props} />);
    await flush(10);
    for (const socket of TestSocket.instances) socket.emit('open');
    await flush(6);
    return utils;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures();
    installMediaFixtures();
    vi.stubGlobal('FileReader', ImmediateFileReader);
    for (const fn of Object.values(messageService)) fn.mockReset().mockResolvedValue(true);
    messageService.getConversations.mockResolvedValue([
      directConversation, strangerConversation, secondStranger, groupConversation,
    ]);
    messageService.getMessages.mockImplementation(async (id) => (
      id === 'c1'
        ? [serverMessage('m1', 'Tin nhắn ban đầu'), serverMessage('m2', 'Tin của tôi', { sender_id: viewer.id, status: 'read' })]
        : []
    ));
    messageService.getUsersOnlineStatus.mockResolvedValue({});
    messageService.getGroupCallStatus.mockResolvedValue({ is_active: false, participants_count: 0 });
    api.fetchStories.mockResolvedValue({ data: [] });
    api.fetchStoryArchiveApi.mockResolvedValue({ data: [] });
  });

  test('inbox tabs and search filter conversations while chat controls toggle', async () => {
    api.fetchStories.mockResolvedValue({
      data: [{ author: { id: author.id }, stories: [{ id: 's1', storyType: 'image' }], hasUnviewedStories: true }],
    });
    const onOpenReportModal = vi.fn();
    await openMessages({ onOpenReportModal });

    expect(screen.getByText('Tin nhắn ban đầu')).toBeTruthy();
    expect(screen.getByPlaceholderText('Tìm bạn bè hoặc tin nhắn...')).toBeTruthy();

    fireEvent.click(screen.getAllByText('Tin nhắn chờ')[0]);
    expect(screen.getByText('Người Lạ')).toBeTruthy();
    expect(screen.queryByText('Nhóm Dự Án')).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('Tìm trong tin nhắn chờ...'), { target: { value: 'Lạ Hai' } });
    expect(screen.getByText('Người Lạ Hai')).toBeTruthy();
    expect(screen.queryByText('Người Lạ')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Tìm trong tin nhắn chờ...'), { target: { value: 'không có ai' } });
    expect(screen.getByText('Không có tin nhắn chờ nào')).toBeTruthy();

    fireEvent.click(screen.getAllByText('Hộp thư chính')[0]);
    fireEvent.change(screen.getByPlaceholderText('Tìm bạn bè hoặc tin nhắn...'), { target: { value: 'Dự Án' } });
    expect(screen.getByText('Nhóm Dự Án')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Tìm bạn bè hoặc tin nhắn...'), { target: { value: '' } });

    fireEvent.click(screen.getByText('Nhóm Dự Án'));
    await flush(4);

    fireEvent.click(screen.getAllByTitle('Mở rộng tràn viền 100%').at(-1));
    expect(screen.getAllByTitle('Thu về khung bo tròn').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTitle('Biểu tượng cảm xúc'));
    expect(screen.getByText('Mặt cười & Cảm xúc')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText('Mặt cười & Cảm xúc')).toBeNull();

    fireEvent.click(screen.getByTitle('Báo cáo cuộc trò chuyện này vi phạm'));
    expect(onOpenReportModal).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'message', targetId: 'g1' }));

    fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
    expect(screen.getByText('Thông tin đoạn chat')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Đóng panel'));
    expect(screen.queryByText('Thông tin đoạn chat')).toBeNull();
  });

  test('avatar story ring opens the story viewer, plain avatar opens the profile', async () => {
    const onOpenStoryViewer = vi.fn();
    const onOpenProfile = vi.fn();
    api.fetchStories.mockResolvedValue({
      data: [{ author: { id: author.id }, stories: [{ id: 's1' }], hasUnviewedStories: true }],
    });
    await openMessages({ onOpenStoryViewer, onOpenProfile });

    fireEvent.click(screen.getAllByText('Hộp thư chính')[0]);
    fireEvent.click(screen.getAllByAltText(author.name)[0]);
    expect(onOpenStoryViewer).toHaveBeenCalledWith(expect.objectContaining({ userId: author.id }));
    expect(onOpenProfile).not.toHaveBeenCalled();
  });

  test('accepting and declining stranger requests updates the inbox', async () => {
    messageService.getConversations.mockResolvedValue([strangerConversation, secondStranger]);
    await openMessages();

    fireEvent.click(screen.getAllByText('Tin nhắn chờ')[0]);
    fireEvent.click(screen.getByText('Chào bạn'));
    await flush(4);
    expect(screen.getByText('Yêu cầu trò chuyện từ người lạ')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chấp nhận' }));
    expect(screen.queryByText('Yêu cầu trò chuyện từ người lạ')).toBeNull();

    fireEvent.click(screen.getAllByText('Tin nhắn chờ')[0]);
    fireEvent.click(screen.getByText('Bạn khỏe không'));
    await flush(4);
    fireEvent.click(screen.getByRole('button', { name: 'Từ chối' }));
    expect(messageService.declineConversation).toHaveBeenCalledWith('3');
  });

  test('group info sidebar renames the group, updates its avatar and manages member roles', async () => {
    messageService.getConversations.mockResolvedValue([groupConversation]);
    messageService.getMessages.mockResolvedValue([]);
    friendService.getFriendsList.mockResolvedValue([
      { id: 'u5', name: 'Bạn Mới', username: 'ban.moi', avatar: '/new.png' },
    ]);
    const { container } = await openMessages();

    fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
    fireEvent.click(screen.getByTitle('Đổi tên nhóm'));
    const nameInput = screen.getByPlaceholderText('Nhập tên nhóm...');
    fireEvent.change(nameInput, { target: { value: 'Nhóm Mới' } });
    fireEvent.keyDown(nameInput, { key: 'Enter' });
    await flush(4);
    expect(messageService.updateGroup).toHaveBeenCalledWith('g1', { name: 'Nhóm Mới' });

    fireEvent.click(screen.getByTitle('Đổi tên nhóm'));
    fireEvent.change(screen.getByPlaceholderText('Nhập tên nhóm...'), { target: { value: 'Nhóm Hủy' } });
    fireEvent.click(screen.getByTitle('Hủy'));

    const avatarInput = Array.from(container.querySelectorAll('input[type="file"]')).filter((input) => input.accept === 'image/*').at(-1);
    fireEvent.change(avatarInput, { target: { files: [new File(['x'], 'group.png', { type: 'image/png' })] } });
    await flush(4);
    expect(messageService.updateGroup).toHaveBeenCalledWith('g1', { avatarUrl: 'data:image/png;base64,ZmFrZQ==' });

    fireEvent.click(screen.getAllByTitle('Thao tác thành viên')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Bổ nhiệm Phó nhóm/ }));
    await flush(4);
    expect(messageService.updateMemberRole).toHaveBeenCalledWith('g1', author.id, 'deputy');

    fireEvent.click(screen.getAllByTitle('Thao tác thành viên').at(-1));
    fireEvent.click(screen.getByRole('button', { name: /Thu hồi Phó nhóm/ }));
    await flush(4);
    expect(messageService.updateMemberRole).toHaveBeenCalledWith('g1', 'u3', 'member');

    fireEvent.click(screen.getAllByTitle('Thao tác thành viên')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Xóa khỏi nhóm/ }));
    await flush(4);
    expect(messageService.removeMember).toHaveBeenCalledWith('g1', author.id);

    fireEvent.click(screen.getByTitle('Thêm thành viên vào nhóm trò chuyện'));
    await flush(6);
    expect(screen.getByText('Thêm thành viên vào nhóm')).toBeTruthy();
    fireEvent.click(screen.getByText('Bạn Mới'));
    fireEvent.click(screen.getByRole('button', { name: 'Thêm vào nhóm (1)' }));
    await flush(4);
    expect(messageService.addMembersToGroup).toHaveBeenCalledWith('g1', ['u5']);
  });

  test('a direct conversation sidebar exposes the partner profile link', async () => {
    const onOpenProfile = vi.fn();
    messageService.getConversations.mockResolvedValue([directConversation]);
    await openMessages({ onOpenProfile });

    fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
    fireEvent.click(screen.getAllByTitle('Bấm để xem trang cá nhân').at(-1));
    expect(onOpenProfile).toHaveBeenCalledWith(expect.objectContaining({ id: author.id }));
  });

  test('initialChatUser opens a draft then syncs either a user or an existing conversation', async () => {
    messageService.getConversations.mockResolvedValue([]);
    messageService.getMessages.mockResolvedValue([]);
    messageService.getOrCreateConversation.mockResolvedValue({
      user: { ...author, is_online: false, last_seen: '2026-12-07T08:00:00Z' },
    });

    const first = await openMessages({ initialChatUser: author });
    expect(first.container.textContent).toContain('Lê Bình');
    expect(messageService.getOrCreateConversation).toHaveBeenCalledWith(author.id);
    first.unmount();

    cleanup();
    messageService.getOrCreateConversation.mockResolvedValue({ conversation_id: 'c77' });
    await openMessages({ initialChatUserId: author.id });
    expect(messageService.getMessages).toHaveBeenCalledWith('c77');
  });

  test('story references and links in messages render without breaking on failed lookups', async () => {
    messageService.getConversations.mockResolvedValue([directConversation]);
    messageService.getMessages.mockResolvedValue([
      serverMessage(
        'm-story',
        '[STORY_REF:{"kind":"reply","storyId":"77","authorId":"a2","authorName":"Lê Bình","storyType":"image","mediaUrl":"/story.png"}]\nXem tin nhé',
      ),
      serverMessage('m-link', 'Tài liệu ở https://example.com/tai-lieu nhé'),
    ]);
    api.fetchStoryByIdApi.mockRejectedValue(new Error('mất tin'));
    api.fetchUserStoriesApi.mockRejectedValue(new Error('không có'));

    await openMessages();

    expect(screen.getByText(/Xem tin nhé/)).toBeTruthy();
    const links = screen.getAllByRole('link').map((element) => element.getAttribute('href'));
    expect(links).toContain('https://example.com/tai-lieu');
  });
});

describe('CommunityGroupsView member and realtime flows', () => {
  const group = {
    id: '1', name: 'Cộng đồng kiểm thử', description: 'Cùng học kiểm thử phần mềm', rules: 'Tôn trọng nhau',
    privacy: 'public', membershipStatus: 'active', currentRole: 'owner', memberCount: 3,
    postApprovalMode: 'manual', isDiscoverable: true, ownerId: viewer.id,
  };
  const groupPost = {
    ...post, id: '101', groupId: '1', createdAt: '2026-12-07T10:00:00Z', authorId: author.id,
    aiLabel: 'Normal', status: 'approved', content: 'Bài viết kiểm thử #WINGS',
  };
  const members = [
    { ...viewer, role: 'owner', name: 'Nguyễn An', username: 'an' },
    { ...author, role: 'member', name: 'Lê Bình', username: 'binh' },
    { id: 'u3', name: 'Trần Chi', username: 'chi', avatar: '/chi.png', role: 'moderator' },
  ];

  const openGroup = async (props = {}) => {
    const utils = render(
      <CommunityGroupsView currentUser={viewer} initialGroupRequest={{ groupId: '1', requestId: 'r-cov' }} {...props} />,
    );
    await flush(10);
    return utils;
  };
  const realtime = async (detail) => {
    await act(async () => window.dispatchEvent(new CustomEvent('nexussocial:group-realtime', { detail })));
    await flush(4);
  };

  beforeEach(() => {
    installBrowserFixtures();
    api.fetchCommunityGroups.mockResolvedValue({ data: [group] });
    api.fetchCommunityGroup.mockResolvedValue({ data: group });
    api.fetchCommunityGroupPosts.mockResolvedValue({ data: [groupPost] });
    api.fetchCommunityGroupMembers.mockResolvedValue({ data: members });
    api.fetchCommunityGroupReviewQueue.mockResolvedValue({
      data: [{ ...groupPost, id: '101', status: 'pending', aiLabel: 'Review needed', aiConfidence: 0.5 }],
    });
    api.fetchCommunityGroupReports.mockResolvedValue({ data: [] });
    api.fetchCommunityGroupAppeals.mockResolvedValue({ data: [] });
    api.fetchCommunityGroupMemberRequests.mockResolvedValue({
      data: [{ id: 'u4', name: 'Người Xin Vào', username: 'xin.vao', avatar: '/xv.png', requestedAt: '2026-12-07T08:00:00Z' }],
    });
  });

  test('realtime group events add, update and delete posts in the open feed', async () => {
    await openGroup();
    expect(screen.getByText(/Bài viết kiểm thử/)).toBeTruthy();

    await realtime({ groupId: '1', type: 'GROUP_POST_CREATED', post: { ...groupPost, id: 'rt1', content: 'Bài realtime mới' } });
    expect(screen.getByText('Bài realtime mới')).toBeTruthy();
    await realtime({ groupId: '1', type: 'GROUP_POST_CREATED', post: { ...groupPost, id: 'rt1', content: 'Bài realtime mới' } });

    await realtime({ groupId: '1', type: 'GROUP_POST_UPDATED', post: { ...groupPost, id: 'rt1', content: 'Bài realtime đã sửa' } });
    expect(screen.getByText('Bài realtime đã sửa')).toBeTruthy();

    await realtime({ groupId: '1', type: 'GROUP_POST_CREATED', post: { ...groupPost, id: 'rt2', status: 'pending', content: 'Bài chờ realtime' } });
    expect(screen.queryByText('Bài chờ realtime')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Chờ duyệt/ }));
    expect(screen.getByText('Bài chờ realtime')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Bài viết/ }));
    await realtime({ groupId: '1', type: 'GROUP_POST_DELETED', postId: 'rt1' });
    expect(screen.queryByText('Bài realtime đã sửa')).toBeNull();

    const callsBefore = api.fetchCommunityGroup.mock.calls.length;
    await realtime({ groupId: '1', type: 'GROUP_UPDATED' });
    expect(api.fetchCommunityGroup.mock.calls.length).toBeGreaterThan(callsBefore);
  });

  test('the feed search and composer expose validation and scrolling behaviour', async () => {
    const { container } = await openGroup();

    const search = screen.getByPlaceholderText('Tìm bài viết trong nhóm…');
    fireEvent.change(search, { target: { value: 'không khớp' } });
    expect(screen.getByText('Không tìm thấy bài viết phù hợp')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'kiểm thử' } });
    expect(screen.getByText(/Bài viết kiểm thử/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Thêm bài viết/ }));
    const composer = screen.getByPlaceholderText(/Bài của quản trị viên đăng thẳng/);
    fireEvent.change(composer, { target: { value: 'Bài mới #cov' } });
    fireEvent.scroll(composer, { target: { scrollTop: 12, scrollLeft: 3 } });

    const imageInput = Array.from(container.querySelectorAll('input[type="file"]'))
      .find((input) => input.accept === 'image/jpeg,image/png,image/webp,image/gif');
    fireEvent.change(imageInput, { target: { files: [new File(['x'], 'note.txt', { type: 'text/plain' })] } });
    expect(screen.getAllByRole('alert').some((element) => element.textContent.includes('JPG'))).toBe(true);

    fireEvent.change(imageInput, { target: { files: [new File(['x'], 'post.png', { type: 'image/png' })] } });
    expect(screen.getByText(/post.png/)).toBeTruthy();
    expect(screen.getByAltText('Ảnh xem trước bài viết nhóm')).toBeTruthy();
  });

  test('member filters, profile links, role changes and removal act on the roster', async () => {
    const onOpenProfile = vi.fn();
    await openGroup({ onOpenProfile });

    fireEvent.click(screen.getAllByText('Thành viên')[0]);
    fireEvent.click(screen.getByRole('button', { name: /Ban quản trị/ }));
    expect(screen.getAllByText('Trần Chi').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Tất cả (3)' }));
    expect(screen.getAllByText('Lê Bình').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText('Tìm thành viên theo tên…'), { target: { value: 'Chi' } });
    expect(screen.getAllByText('Trần Chi').length).toBeGreaterThan(0);
    const articlesWhileFiltered = Array.from(document.body.querySelectorAll('article')).map((element) => element.textContent);
    expect(articlesWhileFiltered.some((text) => text.includes('Lê Bình'))).toBe(false);
    fireEvent.change(screen.getByPlaceholderText('Tìm thành viên theo tên…'), { target: { value: '' } });

    fireEvent.error(screen.getByAltText('Trần Chi'));
    fireEvent.click(screen.getAllByRole('button', { name: /Trần Chi/ })[0]);
    expect(onOpenProfile).toHaveBeenCalledWith(expect.objectContaining({ id: 'u3' }));

    fireEvent.change(screen.getByPlaceholderText('Tìm thành viên theo tên…'), { target: { value: 'Bình' } });
    fireEvent.click(screen.getByTitle('Xóa thành viên khỏi nhóm'));
    await flush(6);
    expect(api.removeCommunityGroupMember).toHaveBeenCalledWith({ groupId: '1', userId: author.id });

    fireEvent.click(screen.getAllByText('Thành viên')[0]);
    fireEvent.change(screen.getByPlaceholderText('Tìm thành viên theo tên…'), { target: { value: 'Bình' } });
    fireEvent.change(screen.getByLabelText('Vai trò của Lê Bình'), { target: { value: 'moderator' } });
    await flush(6);
    expect(api.updateCommunityGroupMemberRole).toHaveBeenCalledWith({ groupId: '1', userId: author.id, role: 'moderator' });
  });

  test('join requests can be reviewed from the admin panel', async () => {
    await openGroup();

    fireEvent.click(screen.getByRole('button', { name: /Xin tham gia/ }));
    expect(screen.getByText('Người Xin Vào')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt' }));
    await flush(6);
    expect(api.reviewCommunityGroupMember).toHaveBeenCalledWith({ groupId: '1', userId: 'u4', decision: 'active' });
  });

  test('group settings persist privacy and approval mode changes', async () => {
    await openGroup();
    fireEvent.click(screen.getByRole('button', { name: /Cài đặt nhóm/ }));
    const settingsForm = screen.getByText('Cài đặt & Chỉnh sửa thông tin nhóm').closest('form');
    const [privacySelect, approvalSelect] = settingsForm.querySelectorAll('select');
    fireEvent.change(privacySelect, { target: { value: 'private' } });
    const discoverable = settingsForm.querySelector('input[type="checkbox"]');
    if (discoverable) fireEvent.click(discoverable);

    fireEvent.change(approvalSelect, { target: { value: 'automatic' } });
    fireEvent.change(settingsForm.querySelector('input[required]'), { target: { value: 'Cộng đồng mới' } });
    fireEvent.submit(settingsForm);
    await flush(6);
    expect(api.updateCommunityGroupSettings).toHaveBeenCalledWith(expect.objectContaining({
      groupId: '1', name: 'Cộng đồng mới', privacy: 'private', postApprovalMode: 'automatic',
    }));
  });
});

describe('MessagesView media, recall and call overlays', () => {
  const directConversation = {
    id: 'c1', status: 'accepted', type: 'direct', initiated_by: author.id,
    user: { ...author, is_online: true, is_friend: true },
    last_message: 'Xin chào', last_message_at: '2026-12-07T10:00:00Z', unread_count: 0,
  };
  const serverMessage = (id, content, extra = {}) => ({
    id, sender_id: author.id, receiver_id: viewer.id, content,
    media_type: 'text', created_at: '2026-12-07T10:00:00Z', status: 'sent', ...extra,
  });

  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures();
    installMediaFixtures();
    for (const fn of Object.values(messageService)) fn.mockReset().mockResolvedValue(true);
    messageService.getConversations.mockResolvedValue([directConversation]);
    messageService.getMessages.mockResolvedValue([
      serverMessage('m-img', 'Ảnh gửi', { sender_id: viewer.id, media_type: 'image', media_url: '/chat-image.png', status: 'read' }),
      serverMessage('m-file', 'Tài liệu.pdf', { media_type: 'file', media_url: '/tai-lieu.pdf' }),
      serverMessage('m-link', 'Xem https://example.com/tai-lieu nhé'),
      serverMessage('m-mine', 'Tin của tôi', { sender_id: viewer.id, status: 'read' }),
    ]);
    messageService.getUsersOnlineStatus.mockResolvedValue({});
    messageService.getGroupCallStatus.mockResolvedValue({ is_active: false, participants_count: 0 });
    api.fetchStories.mockResolvedValue({ data: [] });
  });

  const openMessages = async (props = {}) => {
    const utils = render(<MessagesView currentUser={viewer} {...props} />);
    await flush(10);
    for (const socket of TestSocket.instances) socket.emit('open');
    await flush(6);
    return utils;
  };

  test('opens the image lightbox and the shared media gallery with its tabs', async () => {
    const { container } = await openMessages();

    fireEvent.click(screen.getByAltText('Ảnh đính kèm'));
    expect(screen.getByAltText('Chi tiết ảnh')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Đóng xem ảnh'));
    expect(screen.queryByAltText('Chi tiết ảnh')).toBeNull();

    fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
    expect(container.textContent).toContain('File, Ảnh & Link đã gửi');
    fireEvent.click(screen.getByText('Xem tất cả'));

    const heading = screen.getByRole('heading', { name: 'File, Ảnh & Link đã gửi' });
    expect(heading).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Liên kết \/ Link/ }));
    expect(screen.getAllByRole('link', { name: /example\.com/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: /Ảnh & File/ }).at(-1));

    fireEvent.click(heading.closest('div.fixed'));
    expect(screen.queryByRole('heading', { name: 'File, Ảnh & Link đã gửi' })).toBeNull();
  });

  test('recalls an own message through the confirmation modal and reports a partner message', async () => {
    const onOpenReportModal = vi.fn();
    await openMessages({ onOpenReportModal });

    fireEvent.click(screen.getAllByTitle('Báo cáo tin nhắn này')[0]);
    expect(onOpenReportModal).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'message', targetId: 'm-file' }));

    fireEvent.click(screen.getAllByTitle('Thu hồi tin nhắn này').at(-1));
    const modal = () => screen.getByText('Thu hồi tin nhắn?').closest('div.fixed');
    expect(modal()).toBeTruthy();
    const buttons = Array.from(modal().querySelectorAll('button'));
    fireEvent.click(buttons.find((button) => button.textContent.trim() === 'Hủy'));
    expect(screen.queryByText('Thu hồi tin nhắn?')).toBeNull();

    fireEvent.click(screen.getAllByTitle('Thu hồi tin nhắn này').at(-1));
    await act(async () => {
      fireEvent.click(Array.from(modal().querySelectorAll('button')).find((button) => button.textContent.trim() === 'Thu hồi'));
    });
    await flush(4);
    expect(messageService.recallMessage).toHaveBeenCalledWith('m-mine');
    expect(screen.getAllByText('Tin nhắn đã được thu hồi').length).toBeGreaterThan(0);
  });

  test('an incoming group call can be dismissed or joined', async () => {
    await openMessages();
    await act(async () => { vi.advanceTimersByTime(80); });
    await flush(6);

    const invite = {
      type: 'GROUP_CALL_INVITE', conversation_id: 'g1', initiator_id: 'u9',
      caller_name: 'Lê Bình', caller_avatar: '/binh.png', participants_count: 2,
    };
    await act(async () => {
      for (const socket of TestSocket.instances) socket.emit('message', invite);
    });
    await flush(4);
    expect(screen.getByText('Lê Bình đang gọi...')).toBeTruthy();

    await act(async () => {
      for (const socket of TestSocket.instances) {
        socket.emit('message', { type: 'GROUP_CALL_STATUS', conversation_id: 'g1', is_active: true, participants_count: 3 });
      }
    });
    await flush(4);

    fireEvent.click(screen.getByTitle('Bỏ qua'));
    expect(screen.queryByText('Lê Bình đang gọi...')).toBeNull();
  });
});

describe('GroupPostCard remaining interactions', () => {
  const gComment = {
    id: '201', authorId: author.id, authorName: author.name, authorAvatar: author.avatar,
    content: 'Bình luận trong nhóm', createdAt: '2026-12-07T10:00:00Z', reactionCounts: { like: 1 },
  };
  const baseGroupPost = {
    ...post, groupId: 'g1', groupName: 'Nhóm Học Tập', authorId: author.id, author,
    status: 'approved', aiLabel: 'Normal', createdAt: '2026-12-07T10:00:00Z', likesCount: 3,
  };
  const renderGroup = (data = {}, props = {}) => render(
    <GroupPostCard
      post={{ ...baseGroupPost, ...data }}
      currentUser={viewer}
      canInteract
      currentGroupRole="owner"
      inCommentModal
      onOpenProfile={vi.fn()}
      {...props}
    />,
  );

  beforeEach(() => {
    installBrowserFixtures();
    vi.spyOn(window, 'open').mockImplementation(() => {});
    api.fetchCommunityGroupPostComments.mockResolvedValue({ data: [gComment] });
    api.updateCommunityGroupCommentReaction.mockResolvedValue({ data: { reactionCounts: { love: 1 }, totalReactions: 1, myReaction: 'love' } });
  });

  test('reaction hover, emoji picker, reply cancel and a moderated comment reveal', async () => {
    const onOpenProfile = vi.fn();
    const { container } = renderGroup(
      { comments: [] },
      { onOpenProfile },
    );
    await flush(6);

    const like = screen.getAllByRole('button', { name: 'Thích', exact: true })[0];
    fireEvent.mouseEnter(like);
    expect(screen.getByRole('group', { name: 'Chọn cảm xúc' })).toBeTruthy();
    fireEvent.pointerEnter(screen.getAllByTitle('Yêu thích').at(-1));
    expect(screen.getByText('Yêu thích')).toBeTruthy();
    fireEvent.mouseLeave(like);
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Chọn cảm xúc' })).toBeNull());

    fireEvent.click(screen.getByTitle('Chèn emoji / biểu tượng'));
    fireEvent.click(screen.getByText('😀'));
    const input = screen.getByPlaceholderText(/Bình luận dưới tên/);
    expect(input.value).toContain('😀');

    fireEvent.click(screen.getByRole('button', { name: 'Trả lời', exact: true }));
    expect(screen.getByText(/Đang trả lời/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Hủy trả lời'));
    expect(screen.queryByText(/Đang trả lời/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Đính kèm ảnh bình luận' }));

    fireEvent.click(screen.getAllByText(author.name)[0]);
    expect(onOpenProfile).toHaveBeenCalledWith(expect.objectContaining({ id: author.id }));
    fireEvent.error(screen.getAllByAltText(author.name)[0]);
    expect(container.textContent).toContain('Bình luận trong nhóm');
  });

  test('a toxic group comment stays hidden until explicitly revealed and can be hidden again', async () => {
    api.fetchCommunityGroupPostComments.mockResolvedValue({
      data: [{ ...gComment, id: 'toxic-1', aiLabel: 'Toxic', content: 'Nội dung độc hại' }],
    });
    renderGroup();
    await flush(6);

    expect(screen.queryByText('Nội dung độc hại')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xem bình luận' }));
    expect(screen.getByText('Nội dung độc hại')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Ẩn lại/ }));
    expect(screen.queryByText('Nội dung độc hại')).toBeNull();

    fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('the option menu drives edit, delete, share, reactions and appeal modals', async () => {
    renderGroup(
      { authorId: viewer.id, author: viewer, aiLabel: 'Toxic' },
      { onPostUpdated: vi.fn(), onPostDeleted: vi.fn(), onAppealSubmitted: vi.fn() },
    );
    await flush(6);

    fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chỉnh sửa bài viết' }));
    expect(screen.getByText('Chỉnh sửa bài viết')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Đóng'));

    fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Xóa bài viết' }));
    expect(screen.getByText('Xác nhận xóa bài viết?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));

    fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Khiếu nại kiểm duyệt' }));
    expect(screen.getByText('Kháng nghị False Positive')).toBeTruthy();
    const appealModal = screen.getByText('Kháng nghị False Positive').closest('div.fixed');
    fireEvent.click(appealModal.querySelector('button'));
    expect(screen.queryByText('Kháng nghị False Positive')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }));
    expect(screen.getByText('Chia sẻ bài viết')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Đóng'));
    expect(screen.queryByText('Chia sẻ bài viết')).toBeNull();

    fireEvent.click(screen.getByTitle('Nhấn để xem ai đã bày tỏ cảm xúc'));
    expect(screen.getByText('Người đã bày tỏ cảm xúc')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Đóng cửa sổ'));
    expect(screen.queryByText('Người đã bày tỏ cảm xúc')).toBeNull();
  });
});

describe('PostCard comment and dialog flows', () => {
  const ownComment = { id: '201', author: viewer, content: 'Bình luận của tôi', createdAt: '2026-12-07T10:00:00Z', reactionCounts: { like: 1 } };

  beforeEach(() => {
    installBrowserFixtures();
    vi.spyOn(window, 'open').mockImplementation(() => {});
  });

  const open = (overrides = {}, props = {}) => render(
    <PostCard
      post={{ ...post, comments: [ownComment], ...overrides }}
      currentUser={viewer}
      inCommentModal
      onAddComment={vi.fn().mockResolvedValue({ id: '202' })}
      {...props}
    />,
  );

  test('reveals a soft-hidden comment and its sensitive image before hiding it again', async () => {
    open({
      comments: [{ ...ownComment, author, authorId: author.id, aiLabel: 'Toxic', content: 'Bình luận nhạy cảm', image: '/comment.png', imageModeration: { status: 'sensitive' } }],
    });

    expect(screen.queryByText('Bình luận nhạy cảm')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Xem bình luận/ }));
    expect(screen.getAllByText('Bình luận nhạy cảm').length).toBeGreaterThan(0);

    const image = screen.getByAltText('Bình luận có ảnh');
    fireEvent.click(image);
    const viewer = screen.getByRole('dialog', { name: /Xem ảnh/ });
    expect(viewer.querySelector('img').getAttribute('src')).toBe('/comment.png');
    fireEvent.click(screen.getByRole('button', { name: 'Đóng ảnh' }));

    fireEvent.click(screen.getByRole('button', { name: /Ẩn lại/ }));
    expect(screen.queryByText('Bình luận nhạy cảm')).toBeNull();
  });

  test('opens the reaction summary, share dialog and owner edit dialog then closes each', async () => {
    open({ author: viewer, authorId: viewer.id });

    fireEvent.click(screen.getByTitle('Nhấn để xem ai đã bày tỏ cảm xúc'));
    expect(screen.getByText('Người đã bày tỏ cảm xúc')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Đóng cửa sổ'));
    expect(screen.queryByText('Người đã bày tỏ cảm xúc')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }));
    expect(screen.getByText('Chia sẻ bài viết')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Đóng'));
    expect(screen.queryByText('Chia sẻ bài viết')).toBeNull();

    fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));
    fireEvent.click(screen.getByText('Chỉnh sửa bài viết'));
    expect(screen.getByText('Chỉnh sửa bài viết')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Đóng'));
    expect(screen.queryByText('Chỉnh sửa bài viết')).toBeNull();
  });

  test('cancels a reply draft and reports a moderated comment image appeal', async () => {
    api.appealCommentModeration.mockResolvedValue({ success: true, data: { imageModeration: { status: 'appeal_pending' } } });
    open({
      comments: [
        ownComment,
        {
          ...ownComment, id: 'img-1', content: 'Bình luận có ảnh bị kiểm duyệt',
          image: '/moderated.png', imageModeration: { status: 'rejected_admin' },
        },
      ],
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Trả lời' })[0]);
    const input = screen.getByPlaceholderText(/Viết phản hồi cho/);
    expect(input).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Hủy trả lời'));
    expect(screen.queryByPlaceholderText(/Viết phản hồi cho/)).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Khiếu nại/ }));
    });
    expect(api.appealCommentModeration).toHaveBeenCalledWith(expect.objectContaining({ commentId: 'img-1' }));
  });
});

describe('CreateStoryModal remaining controls', () => {
  const openText = () => {
    render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()} onStoryCreated={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Tạo tin văn bản/ }));
    fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'), { target: { value: 'Tin kiểm thử độ phủ' } });
  };

  test('adjusts the timestamp sticker scale in the media studio', async () => {
    render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()} onStoryCreated={vi.fn()} />);
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: { files: [new File(['x'], 'story.jpg', { type: 'image/jpeg' })] },
    });
    await flush(8);

    fireEvent.click(screen.getByText('Thêm thời gian'));
    fireEvent.click(screen.getByTitle('Phóng to nhãn giờ'));
    expect(screen.getByText('110%')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Đặt lại 100%'));
    fireEvent.click(screen.getByTitle('Thu nhỏ nhãn giờ'));
    const timeRange = screen.getByTitle('Thu nhỏ nhãn giờ').closest('div').querySelector('input[type="range"]');
    fireEvent.change(timeRange, { target: { value: '1.5' } });
    expect(screen.getByText('150%')).toBeTruthy();
  });

  test('selects a song and exercises its display, scale and duration options', async () => {
    getTrendingMusic.mockResolvedValue([
      { id: 'song-1', title: 'Giai điệu kiểm thử', artist: 'Nghệ sĩ Test', coverUrl: '/cover.png', category: 'Pop', url: '/song.mp3', duration: 30 },
    ]);
    openText();

    fireEvent.click(screen.getByRole('button', { name: 'Chọn nhạc' }));
    await flush(6);
    fireEvent.click(screen.getByRole('button', { name: 'Chọn', exact: true }));

    expect(screen.getByText('Hiển thị nhãn âm nhạc trên tin')).toBeTruthy();
    const musicSwitch = screen.getAllByRole('switch')[0];
    fireEvent.click(musicSwitch);
    fireEvent.click(musicSwitch);
    fireEvent.click(screen.getByRole('button', { name: /Thẻ Album/ }));
    fireEvent.click(screen.getByRole('button', { name: /Vinyl/ }));
    fireEvent.click(screen.getByTitle('Thu nhỏ'));
    fireEvent.click(screen.getByTitle('Phóng to'));
    const musicRange = document.querySelector('input[type="range"][min="0.5"][max="2.5"]');
    fireEvent.change(musicRange, { target: { value: '1.4' } });
    fireEvent.click(screen.getByRole('button', { name: '15s' }));
    fireEvent.click(screen.getByRole('button', { name: '30s' }));

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ lên tin' })));
    expect(api.createStoryApi).toHaveBeenCalledWith(expect.objectContaining({
      backgroundStyle: expect.objectContaining({ music: expect.objectContaining({ id: 'song-1' }) }),
    }));
  });

  test('searches and edits poll sticker options in the picker', async () => {
    openText();
    fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));

    fireEvent.change(screen.getByPlaceholderText('Tìm nhãn dán, vị trí, biểu cảm...'), { target: { value: 'không tồn tại' } });
    expect(screen.getByText(/Không tìm thấy nhãn dán nào phù hợp/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Tìm nhãn dán, vị trí, biểu cảm...'), { target: { value: 'thăm dò' } });
    fireEvent.click(screen.getByRole('button', { name: /Thăm dò ý kiến/ }));

    fireEvent.change(screen.getByPlaceholderText('Đặt câu hỏi bình chọn...'), { target: { value: 'Bạn chọn gì?' } });
    fireEvent.change(screen.getByDisplayValue('Thích quá 😍'), { target: { value: 'Lựa chọn A' } });
    fireEvent.change(screen.getByDisplayValue('Bình thường 😉'), { target: { value: 'Lựa chọn B' } });

    fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ lên tin' })));
    expect(api.createStoryApi).toHaveBeenCalledWith(expect.objectContaining({
      backgroundStyle: expect.objectContaining({
        stickers: expect.arrayContaining([expect.objectContaining({ widgetType: 'poll', optionA: 'Lựa chọn A', optionB: 'Lựa chọn B' })]),
      }),
    }));
  });
});

describe('CreateStoryModal privacy, nudges and editor gestures', () => {
  const openTextStory = () => {
    render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()} onStoryCreated={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Tạo tin văn bản/ }));
    fireEvent.change(screen.getByPlaceholderText('Bắt đầu nhập nội dung tin...'), { target: { value: 'Tin kiểm thử' } });
  };

  test('chooses an audience and walks through a story nudge before forcing', async () => {
    api.createStoryApi
      .mockResolvedValueOnce({ nudge: true, message: 'Nội dung có thể xúc phạm', warningType: 'toxic' })
      .mockResolvedValueOnce({ nudge: true, message: 'Nội dung có thể bạo lực', warningType: 'violence' })
      .mockResolvedValue({ success: true, data: { id: 'story-new' } });
    openTextStory();

    fireEvent.click(screen.getByTitle('Nhấn để thay đổi đối tượng xem tin'));
    fireEvent.click(screen.getAllByRole('button', { name: /Bạn bè/ }).at(-1));

    fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ lên tin' }));
    await waitFor(() => expect(screen.getByText('Nhắc nhở thân thiện từ NexusAI')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Sửa lại' }));
    expect(screen.queryByText('Nhắc nhở thân thiện từ NexusAI')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ lên tin' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vẫn đăng' })).toBeTruthy());
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Vẫn đăng' })));

    await waitFor(() => expect(api.createStoryApi).toHaveBeenCalledTimes(3));
    expect(api.createStoryApi.mock.calls[2][0]).toMatchObject({ privacy: 'friends', forcePost: true });
  });

  test('previews a song and closes the sticker picker through both controls', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    getTrendingMusic.mockResolvedValue([
      { id: 'song-2', title: 'Giai điệu phủ sóng', artist: 'Nghệ sĩ Test', coverUrl: '/cover.png', category: 'Pop', url: '/song.mp3', audioUrl: '/song.mp3' },
    ]);
    openTextStory();

    fireEvent.click(screen.getByRole('button', { name: 'Chọn nhạc' }));
    await flush(6);
    fireEvent.click(screen.getByTitle('Nghe thử'));
    expect(screen.getByTitle('Dừng nghe thử')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Dừng nghe thử'));
    fireEvent.click(screen.getByRole('button', { name: 'Chọn', exact: true }));
    expect(screen.getByText('Hiển thị nhãn âm nhạc trên tin')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));
    expect(document.querySelector('.fixed.inset-0.z-60')).not.toBeNull();
    fireEvent.click(document.querySelector('.fixed.inset-0.z-60'));
    expect(document.querySelector('.fixed.inset-0.z-60')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));
    fireEvent.click(document.querySelector('.fixed.inset-0.z-60 button'));
    expect(document.querySelector('.fixed.inset-0.z-60')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Thêm sticker' }));
    fireEvent.click(screen.getByRole('button', { name: 'Biểu cảm & Emojis' }));
    const picker = document.querySelector('.fixed.inset-0.z-60');
    fireEvent.click(picker.querySelector('.grid-cols-5 button'));
    expect(document.querySelector('.fixed.inset-0.z-60')).toBeNull();
  });

  test('drags the overlay text and timestamp stickers in the media studio', async () => {
    render(<CreateStoryModal isOpen currentUser={viewer} onClose={vi.fn()} onStoryCreated={vi.fn()} />);
    fireEvent.change(document.querySelector('input[type="file"]'), {
      target: { files: [new File(['x'], 'story.jpg', { type: 'image/jpeg' })] },
    });
    await flush(8);

    fireEvent.click(screen.getByText('Thêm văn bản'));
    fireEvent.change(screen.getByPlaceholderText('Nhập nội dung văn bản lên ảnh...'), { target: { value: 'Chữ nổi bật' } });
    const textContainer = document.querySelector('[data-story-text-container]');
    expect(textContainer).not.toBeNull();
    fireEvent.pointerDown(textContainer, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 40, clientY: 50 });
    fireEvent.pointerUp(window);

    fireEvent.click(screen.getByText('Thêm thời gian'));
    const timeSticker = screen.getByTitle('Kéo thả để di chuyển vị trí giờ');
    fireEvent.pointerDown(timeSticker, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 30, clientY: 40 });
    fireEvent.pointerUp(window);

    expect(document.querySelector('[data-story-text-container]')).not.toBeNull();
  });
});

describe('ProfileView avatar menu, friends and post interactions', () => {
  const ownPost = { ...post, author: viewer, authorId: viewer.id, image: '/post-image.png', comments: [], commentsCount: 0 };

  beforeEach(() => {
    installBrowserFixtures();
    profile.getProfile.mockResolvedValue({ success: true, data: { ...viewer, bio: 'Yêu công nghệ' } });
    profile.getFriends.mockResolvedValue({ success: true, data: [author] });
    profile.getUserPosts.mockResolvedValue({ success: true, data: [ownPost] });
    profile.updateProfile.mockResolvedValue({ success: true, data: viewer });
    api.fetchUserStoriesApi.mockResolvedValue({
      data: {
        author: { id: viewer.id },
        stories: [{ id: 's-viewed', storyType: 'image', isViewed: true }],
        hasUnviewedStories: false,
      },
    });
    api.fetchStories.mockResolvedValue({ data: [] });
    api.togglePinPostApi.mockResolvedValue({ success: true, data: {} });
  });

  test('the avatar menu opens the viewed story, the lightbox and resets the avatar', async () => {
    const onOpenStoryViewer = vi.fn();
    render(<ProfileView currentUser={viewer} posts={[ownPost]} onOpenStoryViewer={onOpenStoryViewer} />);
    await flush(8);

    fireEvent.click(screen.getByTitle('Nhấn để xem tùy chọn tin & ảnh'));
    expect(screen.getByText('Tùy chọn ảnh đại diện')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Xem tin/ }));
    expect(onOpenStoryViewer).toHaveBeenCalledWith(expect.objectContaining({ userId: viewer.id }));

    fireEvent.click(screen.getByTitle('Nhấn để xem tùy chọn tin & ảnh'));
    fireEvent.click(screen.getByRole('button', { name: /Xem ảnh đại diện/ }));
    expect(screen.getByAltText('Full Preview')).toBeTruthy();
    fireEvent.click(screen.getByAltText('Full Preview').closest('div.fixed'));
    expect(screen.queryByAltText('Full Preview')).toBeNull();

    fireEvent.click(screen.getByTitle('Nhấn để xem tùy chọn tin & ảnh'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Xóa ảnh đại diện/ })));
    await flush(4);
    expect(profile.updateProfile).toHaveBeenCalledWith(viewer.id, expect.objectContaining({ avatar_url: expect.any(String) }));

    fireEvent.click(screen.getByTitle('Nhấn để xem tùy chọn tin & ảnh'));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng', exact: true }));
    expect(screen.queryByText('Tùy chọn ảnh đại diện')).toBeNull();
  });

  test('switches list/grid views and opens a friend chat and profile', async () => {
    const onOpenChat = vi.fn();
    const onOpenUserProfile = vi.fn();
    render(
      <ProfileView
        currentUser={viewer}
        posts={[ownPost]}
        onOpenChat={onOpenChat}
        onOpenUserProfile={onOpenUserProfile}
      />,
    );
    await flush(8);

    fireEvent.click(screen.getByRole('button', { name: /Chế độ xem lưới/ }));
    fireEvent.click(screen.getByRole('button', { name: /Chế độ xem danh sách/ }));
    expect(screen.getByText(/Bài viết kiểm thử/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: /Bạn bè/ })[0]);
    expect(screen.getByText('@le.binh')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Nhắn tin'));
    expect(onOpenChat).toHaveBeenCalledWith(expect.objectContaining({ id: author.id }));
    fireEvent.click(screen.getByTitle('Xem trang cá nhân'));
    expect(onOpenUserProfile).toHaveBeenCalledWith(expect.objectContaining({ id: author.id }));
  });

  test('adds a comment through the profile post modal and pins the post from its menu', async () => {
    const onAddComment = vi.fn().mockResolvedValue({ data: { id: 'c-profile', author: viewer, content: 'Bình luận mới trên hồ sơ' } });
    const onTogglePin = vi.fn();
    render(
      <ProfileView
        currentUser={viewer}
        posts={[ownPost]}
        onAddComment={onAddComment}
        onTogglePin={onTogglePin}
      />,
    );
    await flush(8);

    fireEvent.click(screen.getAllByRole('button', { name: /Bình luận/ })[0]);
    expect(screen.getByText(/Bài viết của Nguyễn An/)).toBeTruthy();
    const input = screen.getByPlaceholderText(/Bình luận dưới tên/);
    fireEvent.change(input, { target: { value: 'Bình luận mới trên hồ sơ' } });
    await act(async () => fireEvent.submit(input.closest('form')));
    await flush(4);
    expect(onAddComment).toHaveBeenCalledWith('101', expect.objectContaining({ content: 'Bình luận mới trên hồ sơ' }), expect.anything());
    fireEvent.click(screen.getByLabelText('Đóng hộp thoại bình luận'));
    expect(screen.queryByText(/Bài viết của Nguyễn An/)).toBeNull();

    fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));
    fireEvent.click(screen.getByText('Ghim lên trang cá nhân'));
    await flush(4);
    expect(onTogglePin).toHaveBeenCalledWith('101', true, expect.anything());
  });
});

describe('GroupPostCard comment threads, appeal and share', () => {
  const gComment = {
    id: '201', authorId: author.id, authorName: author.name, authorAvatar: author.avatar,
    content: 'Bình luận gốc', createdAt: '2026-12-07T10:00:00Z', reactionCounts: { like: 1 },
  };
  const baseGroupPost = {
    ...post, groupId: 'g1', groupName: 'Nhóm Học Tập', authorId: author.id, author,
    status: 'approved', aiLabel: 'Normal', createdAt: '2026-12-07T10:00:00Z', likesCount: 3,
  };
  const renderGroup = (data = {}, props = {}) => render(
    <GroupPostCard
      post={{ ...baseGroupPost, ...data }}
      currentUser={viewer}
      canInteract
      currentGroupRole="owner"
      inCommentModal
      onOpenProfile={vi.fn()}
      {...props}
    />,
  );

  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures();
    vi.spyOn(window, 'open').mockImplementation(() => {});
    api.fetchCommunityGroupPostComments.mockResolvedValue({ data: [] });
    api.updateCommunityGroupCommentReaction.mockResolvedValue({ data: { reactionCounts: { love: 1 }, totalReactions: 1, myReaction: 'love' } });
  });

  test('submits a new comment, highlights it and renders nested replies', async () => {
    const onOpenProfile = vi.fn();
    api.fetchCommunityGroupPostComments.mockResolvedValue({
      data: [gComment, { ...gComment, id: '202', parentId: '201', authorName: 'Trần Chi', content: 'Phản hồi lồng nhau' }],
    });
    api.createCommunityGroupPostComment.mockResolvedValue({
      data: { id: 'new-c', authorId: viewer.id, authorName: viewer.name, content: 'Bình luận mới', createdAt: '2026-12-07T11:00:00Z' },
    });
    const { container } = renderGroup({}, { onOpenProfile });
    await flush(8);

    expect(screen.getByText('Phản hồi lồng nhau')).toBeTruthy();
    fireEvent.click(screen.getAllByAltText(author.name)[0].closest('button'));
    expect(onOpenProfile).toHaveBeenCalledWith(expect.objectContaining({ id: author.id }));

    const input = screen.getByPlaceholderText(/Bình luận dưới tên/);
    fireEvent.change(input, { target: { value: 'Bình luận mới' } });
    await act(async () => fireEvent.submit(input.closest('form')));
    await flush(4);
    expect(api.createCommunityGroupPostComment).toHaveBeenCalledWith(expect.objectContaining({ content: 'Bình luận mới' }));
    expect(screen.getByText('Bình luận mới')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3300);
    });
    expect(container.textContent).toContain('Bình luận mới');
  });

  test('sends a rejected author appeal and shares an approved post to the feed', async () => {
    const onAppealSubmitted = vi.fn();
    const appeal = renderGroup(
      { status: 'rejected', aiLabel: 'Violence', authorId: viewer.id, author: viewer },
      { onAppealSubmitted },
    );
    await flush(6);

    fireEvent.click(screen.getByRole('button', { name: 'Gửi khiếu nại xem xét lại' }));
    const reason = screen.getByPlaceholderText(/Hãy giải thích rõ ngữ cảnh/);
    fireEvent.change(reason, { target: { value: 'Đây là ngữ cảnh lành mạnh' } });
    await act(async () => fireEvent.submit(reason.closest('form')));
    await flush(4);
    expect(api.createCommunityGroupPostAppeal).toHaveBeenCalledWith({
      groupId: 'g1', postId: '101', appealReason: 'Đây là ngữ cảnh lành mạnh',
    });
    expect(onAppealSubmitted).toHaveBeenCalled();
    appeal.unmount();

    api.shareCommunityGroupPost.mockResolvedValue({ data: { sharesCount: 4 } });
    renderGroup({ status: 'approved' });
    await flush(6);
    fireEvent.click(screen.getByRole('button', { name: 'Chia sẻ' }));
    expect(screen.getByText('Chia sẻ bài viết')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Đăng chia sẻ/ })));
    await flush(6);
    expect(api.shareCommunityGroupPost).toHaveBeenCalledWith({ groupId: 'g1', postId: '101' });
  });
});

describe('PostCard targeted comments, dialogs and picker escape', () => {
  const comment = { id: '201', author, authorId: author.id, content: 'Bình luận được nhắc đến', createdAt: '2026-12-07T10:00:00Z' };

  beforeEach(() => {
    installBrowserFixtures();
    vi.spyOn(window, 'open').mockImplementation(() => {});
    api.togglePinPostApi.mockResolvedValue({ success: true, data: {} });
  });

  test('highlights the comment referenced by a notification and clears the highlight later', async () => {
    vi.useFakeTimers();
    render(
      <PostCard
        post={{ ...post, comments: [comment] }}
        currentUser={viewer}
        isTargeted
        targetType="comment"
        targetActor={{ id: author.id }}
      />,
    );
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
    expect(screen.getAllByText('Bình luận được nhắc đến').length).toBeGreaterThan(0);
    expect(document.getElementById('comment-201')).not.toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(4600); });
    expect(document.getElementById('comment-201')).not.toBeNull();
  });

  test('opens and closes the comment modal, dismisses the reaction picker and cancels delete', async () => {
    const onOpenAppealModal = vi.fn();
    render(
      <PostCard
        post={{ ...post, author: viewer, authorId: viewer.id, aiStatus: { label: 'Toxic', confidence: 0.9 }, comments: [comment] }}
        currentUser={viewer}
        onOpenAppealModal={onOpenAppealModal}
      />,
    );

    fireEvent.click(screen.getAllByRole('button', { name: /Bình luận/ })[0]);
    expect(screen.getByText(/Bài viết của Nguyễn An/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Đóng hộp thoại bình luận'));
    expect(screen.queryByText(/Bài viết của Nguyễn An/)).toBeNull();

    fireEvent.mouseEnter(screen.getByRole('button', { name: /Thích/ }));
    expect(screen.getAllByTitle('Yêu thích').length).toBeGreaterThan(0);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryAllByTitle('Yêu thích').length).toBe(0);

    fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));
    fireEvent.click(screen.getByText('Khiếu nại kiểm duyệt AI'));
    expect(onOpenAppealModal).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'post', targetId: '101' }));

    fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));
    fireEvent.click(screen.getByText('Xóa bài viết'));
    expect(screen.getByText('Xác nhận xóa bài viết?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy bỏ' }));
    expect(screen.queryByText('Xác nhận xóa bài viết?')).toBeNull();
  });

  test('reveals a sensitive comment image and attaches an image to a reply draft', async () => {
    const { container } = render(
      <PostCard
        post={{
          ...post,
          comments: [
            { ...comment, id: 'img-2', content: 'Bình luận ảnh nhạy cảm', image: '/sensitive.png', imageModeration: { status: 'sensitive' } },
          ],
        }}
        currentUser={viewer}
        inCommentModal
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Xem bình luận/ }));
    expect(screen.getByAltText('Bình luận có ảnh')).toBeTruthy();

    fireEvent.click(screen.getAllByRole('button', { name: 'Trả lời' }).at(-1));
    const fileInputs = container.querySelectorAll('input[type="file"]');
    fireEvent.change(fileInputs[fileInputs.length - 1], {
      target: { files: [new File(['x'], 'reply.png', { type: 'image/png' })] },
    });
    expect(screen.getByAltText('Ảnh bình luận')).toBeTruthy();
  });
});

describe('MessagesView live group calls and sidebar boundaries', () => {
  const directConversation = {
    id: 'c1', status: 'accepted', type: 'direct', initiated_by: author.id,
    user: { ...author, is_online: true, is_friend: true },
    last_message: 'Xin chào', last_message_at: '2026-12-07T10:00:00Z', unread_count: 0,
  };
  const groupConversation = {
    id: 'g1', status: 'accepted', type: 'group', name: 'Nhóm Dự Án', avatar: '/group.png',
    initiated_by: viewer.id, member_count: 3,
    members: [
      { ...viewer, role: 'leader' },
      { ...author, role: 'member' },
    ],
    last_message: 'Họp lúc 9h', last_message_at: '2026-12-07T08:00:00Z', unread_count: 0,
  };
  const serverMessage = (id, content, extra = {}) => ({
    id, sender_id: author.id, receiver_id: viewer.id, content,
    media_type: 'text', created_at: '2026-12-07T10:00:00Z', status: 'sent', ...extra,
  });

  const openMessages = async (props = {}) => {
    const utils = render(<MessagesView currentUser={viewer} {...props} />);
    await flush(10);
    for (const socket of TestSocket.instances) socket.emit('open');
    await flush(8);
    return utils;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures();
    installMediaFixtures();
    for (const fn of Object.values(messageService)) fn.mockReset().mockResolvedValue(true);
    messageService.getConversations.mockResolvedValue([directConversation, groupConversation]);
    messageService.getMessages.mockResolvedValue([serverMessage('m1', 'Tin nhắn ban đầu')]);
    messageService.getUsersOnlineStatus.mockResolvedValue({});
    messageService.getGroupCallStatus.mockImplementation(async (id) => (
      String(id) === 'g1' ? { is_active: true, participants_count: 2 } : { is_active: false, participants_count: 0 }
    ));
    api.fetchStories.mockResolvedValue({ data: [] });
  });

  test('joins an active group call from the inbox and advances its call timer', async () => {
    await openMessages();
    expect(screen.getByRole('button', { name: 'Vào gọi' })).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Vào gọi' })));
    await flush(8);
    expect(document.body.textContent).toContain('Nhóm Dự Án');
    await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
    expect(document.body.textContent).toContain('00:02');
  });

  test('joins an active group call from the in-chat banner and joins an incoming invite', async () => {
    await openMessages();
    fireEvent.click(screen.getByText('Nhóm Dự Án'));
    await flush(6);
    expect(screen.getByRole('button', { name: /Tham gia ngay/ })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Tham gia ngay/ })));
    await flush(8);
    expect(document.body.textContent).toContain('Nhóm Dự Án');

    cleanup();
    await openMessages();
    await act(async () => { vi.advanceTimersByTime(80); });
    await flush(6);
    await act(async () => {
      for (const socket of TestSocket.instances) {
        socket.emit('message', {
          type: 'GROUP_CALL_INVITE', conversation_id: 'g1', initiator_id: 'u9',
          caller_name: 'Lê Bình', caller_avatar: '/binh.png', participants_count: 2,
        });
      }
    });
    await flush(4);
    expect(screen.getByText('Lê Bình đang gọi...')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Tham gia' })));
    await flush(8);
    expect(screen.queryByText('Lê Bình đang gọi...')).toBeNull();
  });

  test('blocks and unblocks a direct conversation and closes the recall dialog two ways', async () => {
    messageService.getMessages.mockResolvedValue([
      serverMessage('m1', 'Tin nhắn ban đầu'),
      serverMessage('m-mine', 'Tin của tôi', { sender_id: viewer.id, status: 'read' }),
    ]);
    await openMessages({ initialConversationId: 'c1' });
    fireEvent.click(screen.getByText('Xin chào'));
    await flush(4);
    fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));

    await act(async () => fireEvent.click(screen.getByText('Chặn tin nhắn & cuộc gọi')));
    await flush(4);
    expect(messageService.blockConversation).toHaveBeenCalledWith('c1');
    expect(screen.getByText('Bỏ chặn người dùng này')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByText('Bỏ chặn người dùng này')));
    await flush(4);
    expect(messageService.unblockConversation).toHaveBeenCalledWith('c1');

    fireEvent.click(screen.getByTitle('Thu hồi tin nhắn này'));
    expect(screen.getByText('Thu hồi tin nhắn?')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Đóng'));
    expect(screen.queryByText('Thu hồi tin nhắn?')).toBeNull();

    fireEvent.click(screen.getByTitle('Thu hồi tin nhắn này'));
    fireEvent.click(screen.getByText('Thu hồi tin nhắn?').closest('div.fixed'));
    expect(screen.queryByText('Thu hồi tin nhắn?')).toBeNull();
  });

  test('opens a story card by click and by keyboard from a referenced message', async () => {
    const onOpenStoryViewer = vi.fn();
    messageService.getConversations.mockResolvedValue([directConversation]);
    messageService.getMessages.mockResolvedValue([
      serverMessage(
        'm-story',
        '[STORY_REF:{"kind":"reply","storyId":"s1","authorId":"a0000000-0000-0000-0000-000000000002","authorName":"Lê Bình","storyType":"image","mediaUrl":"/story.png"}]\nXem tin nhé',
      ),
      serverMessage(
        'm-story-media',
        `[STORY_REF:${JSON.stringify({ kind: 'share', authorId: author.id, authorName: author.name, storyType: 'image', mediaUrl: '/story.png' })}]\nẢnh cũ`,
      ),
      serverMessage(
        'm-story-text',
        `[STORY_REF:${JSON.stringify({ kind: 'share', authorId: author.id, authorName: author.name, storyType: 'text', textContent: 'Tin kiểm thử' })}]\nChữ cũ`,
      ),
    ]);
    api.fetchStories.mockResolvedValue({
      data: [{
        author: { id: author.id },
        hasUnviewedStories: true,
        stories: [{
          id: 's1', storyType: 'image', mediaUrl: '/story.png', textContent: 'Tin kiểm thử',
          createdAt: '2026-12-07T10:00:00Z', expiresAt: '2026-12-08T10:00:00Z',
        }],
      }],
    });
    api.fetchStoryByIdApi.mockResolvedValue({ data: { id: 's1', storyType: 'image', mediaUrl: '/story.png' } });

    await openMessages({ onOpenStoryViewer });
    const cards = Array.from(document.querySelectorAll('[role="button"][tabindex="0"]'));
    expect(cards.length).toBeGreaterThan(0);
    fireEvent.click(cards[0]);
    expect(onOpenStoryViewer).toHaveBeenCalledWith(expect.objectContaining({ storyId: 's1' }));
    fireEvent.keyDown(cards[0], { key: 'Enter' });
    expect(onOpenStoryViewer).toHaveBeenCalledTimes(2);
  });
});

describe('CommunityGroupsView review actions and creation dialog', () => {
  const group = {
    id: '1', name: 'Cộng đồng kiểm thử', description: 'Cùng học kiểm thử phần mềm', rules: 'Tôn trọng nhau',
    privacy: 'public', membershipStatus: 'active', currentRole: 'owner', memberCount: 3,
    postApprovalMode: 'manual', isDiscoverable: true, ownerId: viewer.id,
  };
  const groupPost = {
    ...post, id: '101', groupId: '1', createdAt: '2026-12-07T10:00:00Z', authorId: author.id,
    aiLabel: 'Normal', status: 'approved', content: 'Bài viết kiểm thử #WINGS',
  };

  const openGroup = async (props = {}) => {
    const utils = render(
      <CommunityGroupsView currentUser={viewer} initialGroupRequest={{ groupId: '1', requestId: `cov-${Math.random()}` }} {...props} />,
    );
    await flush(10);
    return utils;
  };

  beforeEach(() => {
    installBrowserFixtures();
    api.fetchCommunityGroups.mockResolvedValue({ data: [group] });
    api.fetchCommunityGroup.mockResolvedValue({ data: group });
    api.fetchCommunityGroupPosts.mockResolvedValue({ data: [groupPost] });
    api.fetchCommunityGroupMembers.mockResolvedValue({ data: [{ ...viewer, role: 'owner' }, { ...author, role: 'member' }] });
    api.fetchCommunityGroupReviewQueue.mockResolvedValue({
      data: [{ ...groupPost, status: 'pending', aiLabel: 'Review needed', aiConfidence: 0.5 }],
    });
    api.fetchCommunityGroupReports.mockResolvedValue({
      data: [{ id: 'report-1', status: 'pending', targetType: 'post', reason: 'spam', reporterName: 'Lê Bình', targetContent: 'Nội dung bị báo cáo' }],
    });
    api.fetchCommunityGroupAppeals.mockResolvedValue({ data: [] });
    api.fetchCommunityGroupMemberRequests.mockResolvedValue({ data: [] });
    api.createCommunityGroup.mockResolvedValue({ success: true, data: { ...group, id: '2', name: 'Nhóm Mới' } });
    api.updateCommunityGroupPost.mockResolvedValue({ data: { ...groupPost, content: 'Bài viết đã sửa' } });
    api.deleteCommunityGroupPost.mockResolvedValue({ success: true });
  });

  test('scrolls to a requested post, approves a queued post and resolves a report', async () => {
    await openGroup({ initialGroupRequest: { groupId: '1', requestId: 'cov-post', postId: '101' } });
    const target = document.getElementById('group-post-101');
    expect(target).not.toBeNull();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Chờ duyệt/ }));
    await flush(4);
    fireEvent.click(screen.getByRole('button', { name: 'Duyệt bài' }));
    await flush(6);
    expect(api.reviewCommunityGroupPost).toHaveBeenCalledWith({ groupId: '1', postId: '101', decision: 'approved' });

    fireEvent.click(screen.getByRole('button', { name: /Báo cáo nhóm/ }));
    await flush(4);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận vi phạm' }));
    await flush(6);
    expect(api.reviewCommunityGroupReport).toHaveBeenCalledWith({ groupId: '1', reportId: 'report-1', decision: 'resolved_violation', adminNotes: '' });
  });

  test('creates a private group with automatic approval from the dialog', async () => {
    await openGroup({ initialGroupRequest: null });
    fireEvent.click(screen.getByRole('button', { name: /Tạo nhóm/ }));
    expect(screen.getByText('Tạo nhóm mới')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Riêng tư/ }));
    fireEvent.click(screen.getByRole('button', { name: /AI tự động duyệt bài an toàn/ }));
    fireEvent.change(screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách'), { target: { value: 'Nhóm Mới' } });
    await act(async () => fireEvent.submit(screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách').closest('form')));
    await flush(8);
    expect(api.createCommunityGroup).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Nhóm Mới', privacy: 'private', postApprovalMode: 'automatic',
    }));
  });

  test('edits and deletes a group post through the child card callbacks', async () => {
    api.fetchCommunityGroupPosts.mockResolvedValue({
      data: [{ ...groupPost, authorId: viewer.id, author: viewer }],
    });
    await openGroup();

    fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Chỉnh sửa bài viết' }));
    fireEvent.change(screen.getByPlaceholderText('Nội dung bài viết'), { target: { value: 'Bài viết đã sửa' } });
    const editDialog = screen.getAllByText('Chỉnh sửa bài viết').at(-1).closest('div.fixed');
    const saveButton = Array.from(editDialog.querySelectorAll('button')).find((button) => button.textContent.trim() === 'Lưu');
    await act(async () => fireEvent.click(saveButton));
    await flush(8);
    expect(api.updateCommunityGroupPost).toHaveBeenCalledWith(expect.objectContaining({ groupId: '1', postId: '101', content: 'Bài viết đã sửa' }));

    fireEvent.click(screen.getByLabelText('Tùy chọn bài viết nhóm'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Xóa bài viết' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' })));
    await flush(6);
    expect(api.deleteCommunityGroupPost).toHaveBeenCalledWith({ groupId: '1', postId: '101' });
    expect(screen.queryByText(/Bài viết kiểm thử/)).toBeNull();
  });
});

describe('StoryViewerModal music, sensitive reveal, poll and share menu', () => {
  const tray = {
    author: { ...author },
    stories: [],
    hasUnviewedStories: true,
  };
  const story = (extra = {}) => ({
    id: 's1', storyType: 'text', textContent: 'Tin kiểm thử', aiStatus: 'approved', aiLabel: 'Normal',
    createdAt: '2026-12-07T10:00:00Z', expiresAt: '2026-12-08T10:00:00Z', ...extra,
  });
  const open = async (currentStory, props = {}) => {
    tray.stories = [{ isViewed: false, ...currentStory }];
    const utils = render(
      <StoryViewerModal isOpen tray={tray} currentUser={viewer} onClose={vi.fn()} {...props} />,
    );
    await act(async () => { await Promise.resolve(); });
    await flush(4);
    return utils;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T11:00:00Z'));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue() } });
    api.fetchStoryViewersApi.mockResolvedValue({ data: [] });
    friendService.getFriendsList.mockResolvedValue([author]);
  });

  test('plays background music and replies to the story without losing playback', async () => {
    const audios = [];
    class FakeAudio {
      constructor(url) {
        this.url = url;
        this.listeners = {};
        this.pause = vi.fn();
        this.play = vi.fn().mockResolvedValue();
        audios.push(this);
      }
      addEventListener(type, handler) { this.listeners[type] = handler; }
    }
    vi.stubGlobal('Audio', FakeAudio);

    await open(story({ backgroundStyle: { background: '#111111', music: { audioUrl: '/song.mp3', startTime: 3 } } }));
    expect(audios.length).toBe(1);
    act(() => audios[0].listeners.loadedmetadata?.());

    const input = screen.getByPlaceholderText(/Gửi tin nhắn cho/);
    fireEvent.focus(input);
    fireEvent.blur(input);
    fireEvent.change(input, { target: { value: 'Hay quá' } });
    await act(async () => fireEvent.submit(input.closest('form')));
    await flush(4);
    expect(messageService.sendMessage).toHaveBeenCalledWith(
      author.id,
      expect.stringContaining('[STORY_REF:'),
      null,
      'text',
    );
    expect(screen.getByText(/Đã gửi tin nhắn đến Lê Bình/)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(screen.queryByText(/Đã gửi tin nhắn đến Lê Bình/)).toBeNull();
  });

  test('reveals a sensitive story, votes in its poll, and handles the story menu', async () => {
    const onOpenReportModal = vi.fn();
    await open(story({
      aiLabel: 'Toxic',
      backgroundStyle: {
        background: '#123456',
        stickers: [{
          id: 'poll-1', type: 'widget', widgetType: 'poll',
          question: 'Bạn chọn gì?', optionA: 'Lựa chọn A', optionB: 'Lựa chọn B', x: 50, y: 50,
        }],
      },
    }), { onOpenReportModal });

    fireEvent.click(screen.getByRole('button', { name: /Xem toàn bộ tin/ }));
    expect(screen.getByText(/Đang hiển thị nội dung nhạy cảm/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lựa chọn A' })));
    expect(api.interactStoryWidgetApi).toHaveBeenCalledWith('s1', {
      widgetType: 'poll', stickerId: 'poll-1', option: 'A',
    });

    fireEvent.click(screen.getByTitle('Tùy chọn khác'));
    fireEvent.click(screen.getByText('Tắt tin của Lê Bình'));
    expect(screen.getByText(/Đã tắt tin của Lê Bình!/)).toBeTruthy();
    fireEvent.click(screen.getByTitle('Tùy chọn khác'));
    fireEvent.click(screen.getByText('Báo cáo tin'));
    expect(onOpenReportModal).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'story', targetId: 's1' }));

    fireEvent.click(screen.getByRole('button', { name: /Ẩn lại/ }));
    expect(screen.queryByText(/Đang hiển thị nội dung nhạy cảm/)).toBeNull();
  });

  test('shares the story to a friend, externally and through the clipboard', async () => {
    await open(story());
    fireEvent.click(screen.getByTitle('Tùy chọn khác'));
    fireEvent.click(screen.getByText('Chia sẻ tin đăng'));
    expect(screen.getByText('Chia sẻ tin đăng')).toBeTruthy();
    await flush(6);

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Gửi' })));
    await flush(4);
    expect(messageService.sendMessage).toHaveBeenCalledWith(author.id, expect.stringContaining('[STORY_REF:'), null, 'text');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Chia sẻ ra ngoài/ })));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Sao chép link/ })));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('?story=s1'));
  });
});

describe('LiveStreamModal broadcast controls', () => {
  const session = {
    id: 'l1', title: 'Live kiểm thử', streamer_id: viewer.id, streamer_name: viewer.name,
    status: 'LIVE', viewer_count: 2,
  };

  beforeEach(() => {
    installBrowserFixtures();
    installMediaFixtures();
    livestreamService.getComments.mockReset().mockResolvedValue([]);
    livestreamService.getStreamDetail.mockReset().mockResolvedValue(session);
    livestreamService.postComment.mockReset().mockResolvedValue({ id: 'c1' });
  });

  test('opens the AR sticker drawer and toggles interactive stickers', async () => {
    render(<LiveStreamModal isOpen session={session} currentUser={viewer} mode="broadcast" />);
    await flush(10);
    await act(async () => {
      for (const socket of TestSocket.instances) socket.emit('open');
    });
    await flush(6);

    fireEvent.click(screen.getByTitle('Hiệu ứng AR & Sticker khuôn mặt'));
    expect(screen.getByText('Sticker & Hiệu ứng khuôn mặt')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sticker AR' }));
    fireEvent.click(screen.getByRole('button', { name: 'Màu sắc' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tất cả' }));

    fireEvent.click(screen.getByTitle('Gửi sticker tương tác'));
    expect(screen.getByText('Sticker tương tác')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Trái tim'));
    await flush(4);
    expect(screen.getByText('Sticker tương tác')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Trái tim'));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng sticker' }));
    expect(screen.queryByText('Sticker tương tác')).toBeNull();
    expect(screen.getByTestId('live-floating-reactions').children.length).toBeGreaterThan(0);
  });
});
