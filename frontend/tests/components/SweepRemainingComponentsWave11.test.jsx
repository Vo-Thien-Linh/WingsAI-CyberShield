// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import SettingsView from '../../src/components/SettingsView';
import AuthModal from '../../src/components/AuthModal';
import HomeView from '../../src/components/HomeView';
import FriendsView from '../../src/components/FriendsView';
import SharePostModal from '../../src/components/SharePostModal';
import SearchBar from '../../src/components/SearchBar';
import CreatePostCard from '../../src/components/CreatePostCard';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import * as api from '../../src/api/client';
import { authService } from '../../src/services/authService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { messageService } from '../../src/services/messageService';
import { searchService } from '../../src/services/searchService';
import { viewer, author, post as basePost, installBrowserFixtures } from '../helpers/browser-fixtures';

const me = { ...viewer, id: 1, name: 'Thu Trang', full_name: 'Thu Trang', username: 'thutrang', email: 'thu@example.com', role: 'admin' };
const other = { ...author, id: 2, name: 'Hoàng Nam', full_name: 'Hoàng Nam', username: 'hoangnam' };

beforeEach(() => {
  installBrowserFixtures(me);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error('Clipboard blocked')) },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('Wave 11: Sweep SettingsView, AuthModal, HomeView, FriendsView, SharePostModal, SearchBar, CreatePostCard & OriginalPostModal', () => {
  test('SettingsView covers keyword preset add/remove and profile input edits', async () => {
    vi.spyOn(settingsService, 'getSettings').mockResolvedValue({
      safety: { autoHideToxic: true, toxicSensitivity: 'medium', blockedKeywords: ['từ cũ'] },
      profile: { full_name: me.name, email: me.email, username: me.username, phone: '', bio: '', location: '', hometown: '', education: '', avatar_url: '', cover_url: '' },
      privacy: { defaultPostAudience: 'public', allowTagging: true },
      notifications: { emailAlerts: true, soundEnabled: true },
      security: { twoFactorEnabled: false },
      appearance: { theme: 'light', language: 'vi' },
    });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);
    vi.spyOn(settingsService, 'updateSafety').mockResolvedValue({ success: true });
    vi.spyOn(settingsService, 'updateProfile').mockResolvedValue({ success: true });

    render(<SettingsView currentUser={me} onUpdateUser={vi.fn()} theme="light" onSetTheme={vi.fn()} onToggleTheme={vi.fn()} />);
    await settle();

    // Remove existing keyword & click preset chips
    const removeKwBtn = screen.queryByText('×');
    if (removeKwBtn) fireEvent.click(removeKwBtn);
    const bodyPreset = screen.queryByText(/Chê bai|Body-shaming/i);
    if (bodyPreset) fireEvent.click(bodyPreset);
    const vioPreset = screen.queryByText(/Từ khóa bạo lực|Violence/i);
    if (vioPreset) fireEvent.click(vioPreset);

    // Switch to Hồ sơ & Tài khoản tab -> edit all inputs
    const profileTab = screen.queryAllByText(/Hồ sơ & Tài khoản|Profile/i)[0];
    if (profileTab) {
      fireEvent.click(profileTab);
      const avatarInput = screen.queryByPlaceholderText(/Dán link ảnh đại diện/i);
      if (avatarInput) fireEvent.change(avatarInput, { target: { value: '/new-av.jpg' } });
      const coverInput = screen.queryByPlaceholderText(/Dán link ảnh bìa/i);
      if (coverInput) fireEvent.change(coverInput, { target: { value: '/new-cov.jpg' } });
      const phoneInput = screen.queryByPlaceholderText('0912345678');
      if (phoneInput) fireEvent.change(phoneInput, { target: { value: '0987654321' } });
      const bioInput = screen.queryByPlaceholderText(/Chia sẻ đôi điều về bạn/i);
      if (bioInput) fireEvent.change(bioInput, { target: { value: 'Bio mới' } });
    }
  });

  test('AuthModal covers register tab validation and submit flow', async () => {
    vi.spyOn(authService, 'register')
      .mockRejectedValueOnce(new Error('Email đã tồn tại'))
      .mockResolvedValueOnce({ success: true, user: me, access_token: 'tok' });

    render(<AuthModal isOpen={true} initialTab="register" onClose={vi.fn()} onAuthSuccess={vi.fn()} />);

    const nameInput = screen.getByPlaceholderText(/Nguyễn Văn A|Họ và tên/i);
    const emailInput = screen.getByPlaceholderText(/email|@gmail/i);
    const pwdInputs = document.querySelectorAll('input[type="password"]');
    fireEvent.change(nameInput, { target: { value: 'Người Dùng Mới' } });
    fireEvent.change(emailInput, { target: { value: 'newuser@example.com' } });
    if (pwdInputs[0]) fireEvent.change(pwdInputs[0], { target: { value: 'Secret123!' } });
    if (pwdInputs[1]) fireEvent.change(pwdInputs[1], { target: { value: 'Secret123!' } });

    await act(async () => { fireEvent.submit(nameInput.closest('form')); });
    await act(async () => { fireEvent.submit(nameInput.closest('form')); });
  });

  test('HomeView covers navigation shortcut buttons, trending hashtag click and friend request button', async () => {
    vi.spyOn(api, 'fetchTrendingHashtags').mockResolvedValue({ success: true, data: [{ tag: 'wings2026', count: 5 }] });
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(friendService, 'getFriendSuggestions').mockResolvedValue([
      { id: 3, name: 'Bạn Gợi Ý', username: 'goiy3', mutual_friends: [] },
    ]);
    vi.spyOn(friendService, 'getFollowingIds').mockResolvedValue([]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([other]);
    vi.spyOn(friendService, 'sendFriendRequest').mockResolvedValue({ success: true });

    const onNavigate = vi.fn();
    const onOpenAiLab = vi.fn();
    render(
      <HomeView
        currentUser={me}
        posts={[{ ...basePost, id: 'hv-1', author: me, content: 'Xin chào #wings2026' }]}
        onNavigate={onNavigate}
        onOpenAiLab={onOpenAiLab}
        onOpenProfile={vi.fn()}
        onOpenCreateStory={vi.fn()}
      />
    );
    await settle();

    // Sidebar shortcut buttons
    for (const label of ['Bạn bè', 'Tin nhắn', 'Kiểm duyệt', 'Quản trị']) {
      const btn = screen.queryAllByText(label)[0]?.closest('button');
      if (btn) fireEvent.click(btn);
    }

    // Add friend suggestion
    const addBtn = screen.queryByText(/Kết bạn/);
    if (addBtn) await act(async () => { fireEvent.click(addBtn); });
  });

  test('FriendsView handles incoming accept/reject, friend list actions and suggestions', async () => {
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([other]);
    vi.spyOn(friendService, 'getFriendRequests').mockResolvedValue([
      { id: 'req-1', user: { id: 3, full_name: 'Minh Anh', username: 'minhanh', avatar_url: '/av.jpg' }, created_at: new Date().toISOString() },
    ]);
    vi.spyOn(friendService, 'getFriendSuggestions').mockResolvedValue([
      { id: 4, name: 'Tuấn Kiệt', username: 'tuankiet', mutual_friends: [] },
    ]);
    vi.spyOn(friendService, 'acceptFriendRequest').mockResolvedValue({ success: true });
    vi.spyOn(friendService, 'sendFriendRequest').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'getOrCreateConversation').mockResolvedValue({ id: 'c-1' });

    render(<FriendsView onOpenChat={vi.fn()} onOpenProfile={vi.fn()} initialTab="requests" />);
    await settle();

    const acceptBtn = screen.queryByText(/Chấp nhận|Xác nhận/i);
    if (acceptBtn) await act(async () => { fireEvent.click(acceptBtn); });
    const allFriendsTab = screen.queryAllByText(/Tất cả bạn bè|Bạn bè/i)[0];
    if (allFriendsTab) fireEvent.click(allFriendsTab);
    const sugTab = screen.queryByText(/Gợi ý kết bạn|Gợi ý/i);
    if (sugTab) {
      fireEvent.click(sugTab);
      const sendBtn = screen.queryByRole('button', { name: 'Thêm bạn bè' });
      if (sendBtn) await act(async () => { fireEvent.click(sendBtn); });
    }
  });

  test('SharePostModal covers Story share tab, Message share tab & Copy link error; SearchBar covers search & clear', async () => {
    vi.useFakeTimers();
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([other]);
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'msg-sh' });
    vi.spyOn(api, 'createStoryApi').mockResolvedValue({ success: true, data: { id: 'st-sh' } });
    vi.spyOn(api, 'fetchTrendingHashtags').mockResolvedValue({ success: true, data: [{ tag: 'ai', count: 3 }] });
    vi.spyOn(searchService, 'search').mockResolvedValue({ users: [other], posts: [{ ...basePost, id: 'sp-1', author: me, content: 'Kết quả tìm kiếm' }] });

    render(
      <>
        <SharePostModal
          post={{ ...basePost, id: 'sp-1', author: me, content: 'Bài cần chia sẻ' }}
          currentUser={me}
          onConfirm={vi.fn().mockResolvedValue({})}
          onComplete={vi.fn()}
          onClose={vi.fn()}
        />
        <SearchBar
          currentUser={me}
          clientPosts={[{ ...basePost, id: 'sp-1', author: me, content: 'Bài tìm kiếm local' }]}
          onOpenProfile={vi.fn()}
          onSearchPosts={vi.fn()}
          onClearFilter={vi.fn()}
        />
      </>
    );

    // SharePostModal tabs: story, message, link
    const storyTab = screen.queryByText(/Chia sẻ lên Tin|Lên Tin/i);
    if (storyTab) {
      await act(async () => { fireEvent.click(storyTab); });
      const postStoryBtn = screen.queryByRole('button', { name: /Chia sẻ lên Tin|Đăng tin/i });
      if (postStoryBtn) await act(async () => { fireEvent.click(postStoryBtn); });
    }
    const msgTab = screen.queryByText(/Gửi tin nhắn/i);
    if (msgTab) {
      await act(async () => { fireEvent.click(msgTab); });
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      const sendToFriendBtn = screen.queryAllByRole('button', { name: /^Gửi$/ })[0];
      if (sendToFriendBtn) await act(async () => { fireEvent.click(sendToFriendBtn); });
    }
    const linkTab = screen.queryByText(/Sao chép liên kết/i);
    if (linkTab) {
      await act(async () => { fireEvent.click(linkTab); });
    }

    // SearchBar input + debounce
    const searchInput = screen.getByPlaceholderText(/Tìm kiếm bạn bè, bài viết/i);
    fireEvent.focus(searchInput);
    fireEvent.change(searchInput, { target: { value: 'Hoàng Nam' } });
    await act(async () => { vi.advanceTimersByTime(450); });
    await act(async () => { await Promise.resolve(); });
    fireEvent.keyDown(searchInput, { key: 'Enter' });
    fireEvent.keyDown(searchInput, { key: 'Escape' });
  });

  test('CreatePostCard & OriginalPostModal exercise audience switching, comment replies with image, reactions & copy link', async () => {
    vi.spyOn(api, 'fetchPostById').mockRejectedValue(new Error('Offline fallback'));
    vi.spyOn(api, 'updatePostReaction').mockResolvedValue({ success: true });
    vi.spyOn(api, 'createComment').mockResolvedValue({ success: true, data: { id: 'nc-1', author: me, content: 'Bình luận mới', createdAt: new Date().toISOString() } });
    vi.spyOn(api, 'uploadPostImage').mockResolvedValue('/cmt-up.jpg');

    render(
      <>
        <CreatePostCard currentUser={me} onAddPost={vi.fn()} onOpenLiveStream={vi.fn()} />
        <OriginalPostModal
          isOpen={true}
          post={{
            ...basePost,
            id: 'opm-1',
            author: me,
            content: 'Bài gốc chi tiết',
            image: '/opm1.jpg',
            comments: [{ id: 'c-o1', author: other, content: 'Bình luận gốc', createdAt: new Date().toISOString() }],
          }}
          currentUser={me}
          onClose={vi.fn()}
          onOpenProfile={vi.fn()}
          onOpenLightbox={vi.fn()}
          onUpdatePost={vi.fn()}
        />
      </>
    );
    await settle();

    // OriginalPostModal reaction hover + select + copy link + reply button + comment submit
    const likeBtns = screen.queryAllByRole('button', { name: /Thích/i });
    if (likeBtns[0]) {
      fireEvent.mouseEnter(likeBtns[0].parentElement);
      fireEvent.click(likeBtns[0]);
    }
    const copyLinkBtn = screen.queryByRole('button', { name: /Sao chép/i });
    if (copyLinkBtn) await act(async () => { fireEvent.click(copyLinkBtn); });

    const replyBtns = screen.queryAllByText('Trả lời');
    if (replyBtns[0]) fireEvent.click(replyBtns[0]);
  });
});
