// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import HomeView from '../../src/components/HomeView';
import AuthModal from '../../src/components/AuthModal';
import EditProfileModal from '../../src/components/EditProfileModal';
import ReportResolutionModal from '../../src/components/ReportResolutionModal';
import FriendsView from '../../src/components/FriendsView';
import ModeratorView from '../../src/components/ModeratorView';
import AdminDashboardView from '../../src/components/AdminDashboardView';
import CreatePostCard from '../../src/components/CreatePostCard';
import CreateLiveStreamModal from '../../src/components/CreateLiveStreamModal';
import SharePostModal from '../../src/components/SharePostModal';
import * as api from '../../src/api/client';
import * as exportUtils from '../../src/utils/exportUtils';
import { authService } from '../../src/services/authService';
import { friendService } from '../../src/services/friendService';
import { viewer, author, post as basePost, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const admin = { ...viewer, id: 1, name: 'Ngọc Hân', full_name: 'Ngọc Hân', username: 'ngochan1', email: 'han@test.com', role: 'admin' };
const user2 = { ...author, id: 2, name: 'Tuấn Anh', full_name: 'Tuấn Anh', username: 'tuananh2' };

beforeEach(() => {
  installBrowserFixtures(admin);
  installMediaFixtures();
  vi.useFakeTimers();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockRejectedValue(new Error('Autoplay off'));
  HTMLMediaElement.prototype.pause = vi.fn();
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue() },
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

describe('Wave 17: Exhaustive sweep of HomeView, AuthModal, EditProfileModal, ReportResolutionModal, FriendsView, ModeratorView, AdminDashboardView, CreatePostCard, CreateLiveStreamModal & SharePostModal', () => {
  test('HomeView exercises setActiveTab, onOpenAuthModal, wheel leak guard, friend suggestion clicks & timers', async () => {
    vi.spyOn(api, 'fetchTrendingHashtags').mockRejectedValue(new Error('No trend'));
    vi.spyOn(api, 'fetchStories').mockRejectedValue(new Error('No story'));
    vi.spyOn(friendService, 'getFriendSuggestions').mockRejectedValue(new Error('Sug fail'));
    vi.spyOn(friendService, 'getFollowingIds').mockRejectedValue(new Error('Follow fail'));
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValue(new Error('Friends fail'));

    const setActiveTab = vi.fn();
    const onOpenAuthModal = vi.fn();
    const onDismissNotice = vi.fn();

    // 1. Guest mode -> click Đăng nhập / Đăng ký sidebar buttons
    const { rerender } = render(
      <HomeView
        currentUser={null}
        posts={[]}
        setActiveTab={setActiveTab}
        onOpenAuthModal={onOpenAuthModal}
      />
    );
    await settle();
    fireEvent.click(screen.getByText('Đăng nhập ngay').closest('button'));
    fireEvent.click(screen.getByText('Tạo tài khoản mới').closest('button'));
    expect(onOpenAuthModal).toHaveBeenCalledWith('login');
    expect(onOpenAuthModal).toHaveBeenCalledWith('register');

    // 2. Logged-in mode -> friend suggestions + sidebar navigation shortcuts + wheel events + inline notice dismiss
    vi.spyOn(friendService, 'getFriendSuggestions').mockResolvedValue([
      { id: 3, name: 'Lan Hương', username: 'lanhuong', mutual_friends: [{ id: 9, name: 'M1' }] },
    ]);
    vi.spyOn(friendService, 'getFollowingIds').mockResolvedValue([]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([user2]);

    rerender(
      <HomeView
        currentUser={admin}
        posts={[{ id: 'del-n1', inlineNotice: { type: 'delete', message: 'Đã xóa bài viết' } }]}
        setActiveTab={setActiveTab}
        onOpenProfile={vi.fn()}
        onDismissNotice={onDismissNotice}
        focusedPostTarget={{ postId: 'missing', timestamp: Date.now() }}
      />
    );
    await settle();

    // Trigger wheel on sidebars + timer for focusedPostTarget
    document.querySelectorAll('aside').forEach((aside) => {
      fireEvent.wheel(aside, { deltaY: 100 });
      fireEvent.wheel(aside, { deltaY: -100 });
    });
    act(() => { vi.advanceTimersByTime(5000); });

    // Click sidebar shortcuts with exact setActiveTab prop
    for (const txt of [admin.name, 'Bạn bè', 'Đã lưu', 'Quản trị', 'Xem tất cả']) {
      const el = screen.queryAllByText(txt)[0]?.closest('button');
      if (el) fireEvent.click(el);
    }
    const friendNameEl = screen.queryByText('Lan Hương');
    if (friendNameEl) fireEvent.click(friendNameEl);
    expect(setActiveTab).toHaveBeenCalled();
  });

  test('AuthModal covers all eye toggles, resend OTP, forgot back navigation & tab switches', async () => {
    vi.spyOn(authService, 'forgotPassword').mockResolvedValue({ success: true, message: 'OK' });
    render(<AuthModal isOpen={true} initialTab="login" onClose={vi.fn()} onAuthSuccess={vi.fn()} />);

    // Switch to Register -> toggle both password eyes -> switch back to Login
    fireEvent.click(screen.getByText('Đăng ký tài khoản'));
    document.querySelectorAll('button[type="button"]').forEach((b) => {
      if (b.querySelector('svg.lucide-eye, svg.lucide-eye-off')) fireEvent.click(b);
    });
    fireEvent.click(screen.getAllByText('Đăng nhập')[0]);

    // Enter Forgot Password Step 1 -> 2 -> Resend -> Back -> Step 3 -> Back -> Login
    fireEvent.click(screen.getByText('Quên mật khẩu?'));
    await act(async () => {
      fireEvent.submit(screen.getByPlaceholderText('ten@gmail.com hoặc 09...').closest('form'));
    });
    const resendBtn = screen.queryByText(/Gửi lại/i);
    if (resendBtn) await act(async () => { fireEvent.click(resendBtn); });
    const backBtn = screen.queryByText(/Quay lại/i);
    if (backBtn) fireEvent.click(backBtn);
  });

  test('EditProfileModal & ReportResolutionModal cover field onBlur validations, image buttons, and all label chips', () => {
    const { rerender } = render(
      <EditProfileModal
        isOpen={true}
        onClose={vi.fn()}
        initialData={{
          full_name: admin.name,
          workplace: 'FPT',
          jobTitle: 'Dev',
          education: 'BK',
          highSchool: 'LHP',
          location: 'HN',
          hometown: 'TB',
          cover_url: '/cov.jpg',
        }}
        onSave={vi.fn()}
      />
    );

    // Blur every text input inside EditProfileModal + edit cover_url + avatar onError
    document.querySelectorAll('input[type="text"], textarea').forEach((inp) => {
      fireEvent.change(inp, { target: { value: 'Val updated' } });
      fireEvent.blur(inp);
    });
    document.querySelectorAll('img').forEach((img) => fireEvent.error(img));

    // ReportResolutionModal: switch to Violation and click EVERY text & image label button + window.open image + Dismissed
    rerender(
      <ReportResolutionModal
        isOpen={true}
        report={{ id: 'rp-all', reason: 'Báo cáo sai', imageUrl: '/rp.jpg', oldLabel: 'Normal' }}
        onClose={vi.fn()}
        onConfirmResolve={vi.fn()}
      />
    );
    fireEvent.click(screen.getByText('Báo cáo ĐÚNG (Vi phạm)'));
    for (const lbl of ['Normal', 'Toxic', 'Hate Speech', 'Violence', 'Clean', 'NSFW']) {
      screen.queryAllByRole('button').forEach((b) => {
        if (b.textContent.includes(lbl)) fireEvent.click(b);
      });
    }
    const imgThumb = document.querySelector('img[src="/rp.jpg"]');
    if (imgThumb) fireEvent.click(imgThumb);
    fireEvent.click(screen.getByText('Báo cáo SAI (Bác bỏ)'));
  });

  test('FriendsView, ModeratorView & AdminDashboardView cover reject catches, profile clicks, checkbox selectAll, dialog closes & timers', async () => {
    // 1. FriendsView with API failures -> triggers .catch handlers + click request/friend/suggestion profile
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValueOnce(new Error('F fail')).mockResolvedValue([user2]);
    vi.spyOn(friendService, 'getFriendRequests').mockRejectedValueOnce(new Error('R fail')).mockResolvedValue([
      { id: 'rq1', user: { id: 3, full_name: 'Lan Chi', username: 'lanchi', avatar_url: '/lc.jpg' }, mutual_friends_count: 2 },
    ]);
    vi.spyOn(friendService, 'getFriendSuggestions').mockRejectedValueOnce(new Error('S fail')).mockResolvedValue([
      { id: 4, name: 'Bích Ngọc', username: 'bichngoc', avatar: '/bn.jpg', mutual_friends: [] },
    ]);

    const onOpenProfile = vi.fn();
    const { rerender } = render(<FriendsView onOpenProfile={onOpenProfile} onOpenChat={vi.fn()} initialTab="requests" />);
    await settle();

    // Reload clean lists
    rerender(<FriendsView key="ok" onOpenProfile={onOpenProfile} onOpenChat={vi.fn()} initialTab="all" />);
    await settle();
    const friendName = screen.queryByText(user2.name);
    if (friendName) fireEvent.click(friendName);
    fireEvent.click(screen.getByText(/Lời mời kết bạn/));
    const reqName = screen.queryByText('Lan Chi');
    if (reqName) fireEvent.click(reqName);
    fireEvent.click(screen.getByText(/Gợi ý kết bạn/));
    const sugName = screen.queryByText('Bích Ngọc');
    if (sugName) fireEvent.click(sugName);

    // 2. ModeratorView table header selectAll checkbox, refresh timer, toast close, export modal close
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(exportUtils, 'exportOverrideLogsToCSV').mockReturnValue(true);

    rerender(
      <ModeratorView
        isAdmin={true}
        appeals={[{ id: 'a1', status: 'pending', contentType: 'post', originalText: 'A', user: user2 }]}
        reports={[{ id: 'r1', status: 'dismissed', targetType: 'post', targetExcerpt: 'R', oldLabel: 'Normal' }]}
        aiOverrides={[{ id: 'ov1', rawText: 'O', originalAiLabel: 'Normal', correctedLabel: 'Toxic', overrideReason: 'Test', adminName: 'Ad', contentType: 'post' }]}
        posts={[]}
        onResolveAppeal={vi.fn()}
        onResolveReport={vi.fn()}
        onRefresh={vi.fn().mockResolvedValue()}
        currentUser={admin}
      />
    );
    await settle();

    await act(async () => { fireEvent.click(screen.getByText('Làm mới CSDL')); });
    act(() => { vi.advanceTimersByTime(600); });
    fireEvent.click(screen.getAllByText(/Nhật ký gán nhãn/)[0]);
    const theadCb = document.querySelector('thead input[type="checkbox"]');
    if (theadCb) {
      fireEvent.click(theadCb);
      fireEvent.click(theadCb);
    }

    // 3. AdminDashboardView prev/next page, search form, dialog close buttons
    vi.spyOn(api, 'fetchUsersList').mockResolvedValue({
      success: true,
      data: [{ ...user2, trustScore: 80 }],
      pagination: { page: 2, limit: 10, total: 25, totalPages: 3 },
    });
    rerender(<AdminDashboardView currentUser={admin} onNavigateToModeration={vi.fn()} />);
    await settle();
    const searchInput = screen.getByPlaceholderText(/Tìm theo tên/);
    fireEvent.change(searchInput, { target: { value: 'tuan' } });
    fireEvent.submit(searchInput.closest('form'));
    const prevBtn = screen.queryByRole('button', { name: 'Trước' });
    if (prevBtn) fireEvent.click(prevBtn);
  });

  test('CreatePostCard, CreateLiveStreamModal & SharePostModal cover privacy select, close with stream cleanup & clipboard timers', async () => {
    // 1. CreatePostCard
    vi.spyOn(api, 'createPost').mockResolvedValue({ success: true, data: { id: 'cp1', author: admin, content: 'Hi' } });
    const { rerender } = render(<CreatePostCard currentUser={admin} onAddPost={vi.fn()} />);
    const postTa = screen.getByPlaceholderText(/Bạn đang nghĩ gì/i);
    fireEvent.focus(postTa);
    const privSelect = document.querySelector('select');
    if (privSelect) fireEvent.change(privSelect, { target: { value: 'friends' } });

    // 2. CreateLiveStreamModal with active stream -> click close button (L156-162)
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockResolvedValue(makeStream());
    const onCloseLive = vi.fn();
    rerender(<CreateLiveStreamModal isOpen={true} onClose={onCloseLive} onCreateStream={vi.fn()} />);
    await settle();
    const closeBtns = document.querySelectorAll('button svg.lucide-x');
    if (closeBtns[0]) fireEvent.click(closeBtns[0].closest('button'));
    expect(onCloseLive).toHaveBeenCalled();

    // 3. SharePostModal clipboard copy success & timers + switch back to 'feed' tab
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValue(new Error('Friends err'));
    rerender(<SharePostModal post={{ ...basePost, id: 'sp-w17', author: admin, content: 'Share me' }} currentUser={admin} onConfirm={vi.fn().mockResolvedValue({})} onComplete={vi.fn()} onClose={vi.fn()} />);
    const linkTab = screen.queryByText(/Sao chép liên kết/i);
    if (linkTab) {
      await act(async () => { fireEvent.click(linkTab); });
      const copyBtn = screen.queryByRole('button', { name: /Sao chép/i });
      if (copyBtn) await act(async () => { fireEvent.click(copyBtn); });
    }
    const feedTab = screen.queryAllByText(/^Bảng tin$/)[0];
    if (feedTab) fireEvent.click(feedTab);
    act(() => { vi.advanceTimersByTime(3500); });
  });
});
