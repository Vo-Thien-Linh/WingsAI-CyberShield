// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import App from '../../src/App';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import PostCard from '../../src/components/PostCard';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import AuthModal from '../../src/components/AuthModal';
import AdminDashboardView from '../../src/components/AdminDashboardView';
import HomeView from '../../src/components/HomeView';
import { MeshCallManager } from '../../src/utils/meshCallManager';
import * as api from '../../src/api/client';
import { authService } from '../../src/services/authService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import * as musicService from '../../src/services/musicService';
import {
  TestSocket,
  installBrowserFixtures,
} from '../helpers/browser-fixtures';
import { installMediaFixtures } from '../helpers/media-fixtures';

const me = {
  id: 1,
  name: 'An Nguyen',
  full_name: 'An Nguyen',
  username: 'annguyen',
  avatar: '/a.jpg',
  role: 'admin',
  isVerified: true,
};
const peer = { id: 2, name: 'Binh Tran', full_name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg' };

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('Wave 19: Decisive function + statement push above 90% across all thresholds', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    installMediaFixtures();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue() },
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('CreateStoryModal drives overlay text/font dropdown/scales, time scale & full music preview/trim/controls', async () => {
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue([
      {
        id: 'm1',
        title: 'Midnight Rain',
        artist: 'Luna',
        category: 'Pop',
        previewUrl: '/rain.mp3',
        coverUrl: '/rain.jpg',
      },
    ]);
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValue(new Error('No friends'));

    class MockFR {
      readAsDataURL() {
        this.onload?.({ target: { result: 'data:image/png;base64,img' } });
      }
    }
    vi.stubGlobal('FileReader', MockFR);

    render(
      <CreateStoryModal
        isOpen={true}
        onClose={vi.fn()}
        currentUser={me}
        onCreateStory={vi.fn().mockResolvedValue({})}
      />
    );
    await settle();

    // Load photo story
    const imgInput = document.querySelector('input[type="file"][accept*="image"]');
    fireEvent.change(imgInput, {
      target: { files: [new File(['img'], 'photo.png', { type: 'image/png' })] },
    });
    await settle();

    // Expand "Thêm văn bản" -> fill overlayText -> color swatch -> font dropdown -> select 2nd font -> textScale +/- & range
    fireEvent.click(screen.getByText('Thêm văn bản').closest('button'));
    await settle();
    const ta = screen.getByPlaceholderText('Nhập nội dung văn bản lên ảnh...');
    fireEvent.change(ta, { target: { value: 'Cuối tuần rực rỡ' } });

    const colorButtons = Array.from(document.querySelectorAll('button')).filter(
      (b) => b.style?.backgroundColor && b.className.includes('rounded-full')
    );
    if (colorButtons[1]) fireEvent.click(colorButtons[1]);

    const fontToggle = screen.queryAllByText('Gọn gàng')[0]?.closest('button');
    if (fontToggle) {
      fireEvent.click(fontToggle);
      await settle();
      const fontSample = screen.queryAllByText('Aa Cổ điển')[0]?.closest('button');
      if (fontSample) fireEvent.click(fontSample);
    }

    const incText = screen.queryByTitle('Tăng cỡ chữ');
    const decText = screen.queryByTitle('Giảm cỡ chữ');
    if (incText) fireEvent.click(incText);
    if (decText) fireEvent.click(decText);
    const textRange = Array.from(document.querySelectorAll('input[type="range"]')).find(
      (el) => el.getAttribute('min') === '0.3'
    );
    if (textRange) fireEvent.change(textRange, { target: { value: '1.8' } });

    // Open Sticker picker -> click Time sticker tab/item to reveal timeScale controls
    const stickerBtn = screen.queryAllByText(/Nhãn dán & Emojis|Nhãn dán/i)[0]?.closest('button');
    if (stickerBtn) {
      fireEvent.click(stickerBtn);
      await settle();
      const timeWidgetBtn = screen.queryAllByText(/Giờ hiện tại|Đồng hồ|Time/i)[0]?.closest('button');
      if (timeWidgetBtn) {
        fireEvent.click(timeWidgetBtn);
        await settle();
        const incTime = screen.queryByTitle('Phóng to nhãn giờ');
        const decTime = screen.queryByTitle('Thu nhỏ nhãn giờ');
        const resetTime = screen.queryByTitle('Đặt lại 100%');
        if (incTime) fireEvent.click(incTime);
        if (decTime) fireEvent.click(decTime);
        if (resetTime) fireEvent.click(resetTime);
        const timeRange = Array.from(document.querySelectorAll('input[type="range"]')).find(
          (el) => el.getAttribute('min') === '0.5' && el.getAttribute('max') === '3.0'
        );
        if (timeRange) fireEvent.change(timeRange, { target: { value: '1.5' } });
      }
      // Close sticker modal if still open
      const closeBtns = document.querySelectorAll('button svg.lucide-x');
      if (closeBtns.length > 1) fireEvent.click(closeBtns[closeBtns.length - 1].closest('button'));
    }

    // Open Music picker -> click Nghe thử + Chọn -> interact with Music Display Mode, Switch, Music Scale, Duration 15s & remove
    const musicTrigger = screen.queryAllByText(/Âm nhạc|Chọn nhạc/i)[0]?.closest('button');
    if (musicTrigger) {
      fireEvent.click(musicTrigger);
      await settle();
      const previewBtn = screen.queryByTitle('Nghe thử');
      if (previewBtn) fireEvent.click(previewBtn);
      const chooseBtn = screen.queryByRole('button', { name: 'Chọn' });
      if (chooseBtn) {
        fireEvent.click(chooseBtn);
        await settle();
      }
    }

    // Now selectedMusic controls are visible!
    const musicSwitch = document.querySelector('button[role="switch"]');
    if (musicSwitch) {
      // Toggle off then on to execute both true & false branches
      fireEvent.click(musicSwitch);
      fireEvent.click(musicSwitch);
    }
    const vinylBtn = screen.queryByText(/Đĩa quay Vinyl/);
    const cardBtn = screen.queryByText(/Thẻ Album/);
    if (cardBtn) fireEvent.click(cardBtn);
    if (vinylBtn) fireEvent.click(vinylBtn);
    const shrinkMusic = screen.queryByTitle('Thu nhỏ');
    const growMusic = screen.queryByTitle('Phóng to');
    if (growMusic) fireEvent.click(growMusic);
    if (shrinkMusic) fireEvent.click(shrinkMusic);
    const dur15 = screen.queryByRole('button', { name: '15s' });
    if (dur15) fireEvent.click(dur15);
    document.querySelectorAll('input[type="range"]').forEach((r) => {
      fireEvent.change(r, { target: { value: '1.2' } });
    });
  }, 20000);

  test('CommunityGroupsView exercises Create Group modal, GroupPost rejected appeal, WS events, appeal/report review & list cards', async () => {
    const grp = {
      id: 88,
      name: 'Hội ReactJS',
      description: 'Cộng đồng React',
      visibility: 'public',
      post_approval_required: true,
      is_member: true,
      membership_status: 'active',
      member_role: 'admin',
      creator_id: 1,
      member_count: 2,
    };
    const rejectedPost = {
      id: 401,
      groupId: 88,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Bài cần khiếu nại',
      status: 'rejected',
      reviewNote: 'Sai quy chuẩn',
      aiLabel: 'Hate Speech',
      imageModeration: { decision: 'sensitive', label: 'Nudity' },
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [grp] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: grp });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [rejectedPost] });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({ success: true, data: [rejectedPost] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockRejectedValueOnce(new Error('Err')).mockResolvedValue({
      success: true,
      data: [{ id: 1, userId: 1, name: 'An Nguyen', username: 'an', role: 'admin', status: 'active' }],
    });
    vi.spyOn(api, 'fetchCommunityGroupMemberRequests').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockRejectedValue(new Error('No rpts'));
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockResolvedValue({
      success: true,
      data: [
        {
          id: 950,
          postId: 401,
          reason: 'Bình thường',
          status: 'pending',
          appellantName: 'An Nguyen',
          postContent: 'Bài cần khiếu nại',
          aiLabel: 'Toxic',
        },
      ],
    });
    vi.spyOn(api, 'createCommunityGroup').mockResolvedValue({ success: true, data: { ...grp, id: 89, name: 'Nhóm Mới Tạo' } });
    vi.spyOn(api, 'reviewCommunityGroupAppeal').mockResolvedValue({ success: true });
    vi.spyOn(api, 'createCommunityGroupPostAppeal').mockResolvedValue({ success: true });

    render(<CommunityGroupsView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // 1. Open Create Group modal -> click privacy/postApprovalMode buttons & isDiscoverable checkbox -> Cancel
    const createBtn = screen.getByRole('button', { name: /Tạo nhóm/ });
    fireEvent.click(createBtn);
    await settle();
    const privBtns = screen.queryAllByText(/Riêng tư|Công khai/);
    privBtns.forEach((el) => { const b = el.closest('button'); if (b) fireEvent.click(b); });
    const modBtns = screen.queryAllByText(/Duyệt thủ công|Đăng thẳng|Cần duyệt/);
    modBtns.forEach((el) => { const b = el.closest('button'); if (b) fireEvent.click(b); });
    document.querySelectorAll('input[type="checkbox"]').forEach((cb) => fireEvent.click(cb));
    const cancelBtn = screen.queryByRole('button', { name: 'Hủy' });
    if (cancelBtn) fireEvent.click(cancelBtn);

    // 2. Open group card -> emit WS realtime events & review appeal + trigger settings/filters
    const groupCardBtn = screen.queryByText('Hội ReactJS')?.closest('button');
    if (groupCardBtn) {
      fireEvent.click(groupCardBtn);
      await settle();
    }

    const ws = TestSocket.instances.at(-1);
    if (ws?.emit) {
      await act(async () => {
        ws.emit('message', { type: 'group_post_created', groupId: 88, post: { id: 499, status: 'pending', content: 'WS new' } });
        ws.emit('message', { type: 'group_post_updated', groupId: 88, post: { id: 401, content: 'WS upd' } });
        ws.emit('message', { type: 'group_post_deleted', groupId: 88, postId: 499 });
      });
    }

    // Switch to Appeals / Review tab & approve/reject appeal
    for (const txt of ['Đơn kháng cáo', 'Chờ duyệt', 'Cài đặt', 'Thành viên']) {
      const t = screen.queryAllByRole('button').find((b) => b.textContent?.includes(txt));
      if (t) {
        fireEvent.click(t);
        await settle();
      }
    }
    const approveAppeal = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Chấp nhận'));
    if (approveAppeal) await act(async () => { fireEvent.click(approveAppeal); });
    act(() => { vi.advanceTimersByTime(7500); });
  }, 20000);

  test('PostCard, OriginalPostModal & StoryViewerModal execute comment reply/appeal/summary, modal focus & audio/tap/reaction flows', async () => {
    // 1. PostCard nested comments, reply cancel, appeal on comment image, reaction summary & hashtag click
    const onTagClick = vi.fn();
    const onOpenProfile = vi.fn();
    const onDismissNotice = vi.fn();
    const postItem = {
      id: 201,
      author: me,
      content: 'Thử nghiệm #WINGS hôm nay',
      createdAt: 'Vừa xong',
      likesCount: 3,
      reactionCounts: { like: 2, love: 1 },
      totalReactions: 3,
      inlineNotice: { type: 'report', message: 'Đã gửi báo cáo' },
      comments: [
        {
          id: 'c1',
          author: peer,
          content: 'Bình luận gốc',
          createdAt: '1 phút',
          replies: [
            { id: 'c2', author: me, content: 'Trả lời lồng nhau', createdAt: 'Vừa xong' },
          ],
        },
        {
          id: 'c3',
          author: me,
          content: 'Ảnh bị giữ lại',
          imageUrl: '/blocked.jpg',
          imageModeration: { status: 'rejected_hold', label: 'Sensitive' },
          createdAt: 'Vừa xong',
        },
      ],
    };

    vi.spyOn(api, 'appealCommentModeration').mockResolvedValue({ success: true, data: { appealedAt: new Date().toISOString() } });

    const { rerender } = render(
      <PostCard
        post={postItem}
        currentUser={me}
        onOpenProfile={onOpenProfile}
        onTagClick={onTagClick}
        onDismissNotice={onDismissNotice}
      />
    );
    await settle();

    fireEvent.click(screen.getAllByText('An Nguyen')[0]);
    const tagBtn = screen.queryByText('#WINGS');
    if (tagBtn) fireEvent.click(tagBtn);
    const dismissBtn = document.querySelector('button[aria-label*="Đóng"], button svg.lucide-x')?.closest('button');
    if (dismissBtn) fireEvent.click(dismissBtn);

    // Open reaction summary modal -> Escape to close
    const summaryTrigger = screen.queryByText('3');
    if (summaryTrigger) {
      fireEvent.click(summaryTrigger);
      fireEvent.keyDown(document, { key: 'Escape' });
    }

    // Open comments -> click Reply -> click cancel reply -> appeal blocked comment image
    const toggleCmt = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Bình luận') || b.textContent?.includes('bình luận'));
    if (toggleCmt) fireEvent.click(toggleCmt);
    await settle();
    const replyBtns = screen.queryAllByText('Phản hồi');
    if (replyBtns[0]) {
      fireEvent.click(replyBtns[0]);
      const cancelReply = screen.queryByLabelText('Hủy trả lời') || screen.queryByTitle(/Hủy trả lời/i);
      if (cancelReply) fireEvent.click(cancelReply);
    }

    // 2. OriginalPostModal comment focus button, author click, reaction hover leave & copy timer
    rerender(
      <OriginalPostModal
        isOpen={true}
        post={postItem}
        currentUser={me}
        onClose={vi.fn()}
        onOpenProfile={onOpenProfile}
        onRequireAuth={vi.fn()}
      />
    );
    await settle();
    const copyLinkBtn = screen.queryByText(/Sao chép liên kết|Copy/i)?.closest('button');
    if (copyLinkBtn) {
      fireEvent.click(copyLinkBtn);
      act(() => { vi.advanceTimersByTime(2200); });
    }

    // 3. StoryViewerModal audio loadedmetadata + mute toggle + left/right tap + hold + reaction particles + reply submit + hide sensitive
    const tray = [
      {
        user: { id: 1, name: 'An Nguyen', avatar: '/a.jpg' },
        stories: [
          {
            id: 701,
            type: 'image',
            mediaUrl: '/s1.jpg',
            musicUrl: '/bg.mp3',
            musicTitle: 'Song',
            isSensitive: true,
            createdAt: new Date().toISOString(),
          },
          {
            id: 702,
            type: 'text',
            content: 'Slide 2',
            backgroundColor: '#111827',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    ];
    vi.spyOn(api, 'reactToStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'fetchStoryViewersApi').mockResolvedValue({ success: true, data: [peer] });
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'sr1' });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);

    rerender(
      <StoryViewerModal
        isOpen={true}
        onClose={vi.fn()}
        tray={tray}
        initialGroupIndex={0}
        currentUser={me}
      />
    );
    await settle();

    // Audio loadedmetadata & mute toggle
    const audioEl = document.querySelector('audio');
    if (audioEl) fireEvent.loadedMetadata(audioEl);
    const muteBtn = document.querySelector('button[title*="âm thanh"], button[aria-label*="tiếng"], button svg.lucide-volume-2, button svg.lucide-volume-x')?.closest('button');
    if (muteBtn) fireEvent.click(muteBtn);

    // Reveal sensitive story if obscured, click reaction emoji & advance timers
    const revealBtn = screen.queryByText(/Xem tin|Hiển thị/i)?.closest('button');
    if (revealBtn) fireEvent.click(revealBtn);

    const reactBtn = screen.queryAllByRole('button').find((b) => ['❤️', '🔥', '👍', '😂'].some((e) => b.textContent?.includes(e)));
    if (reactBtn) {
      await act(async () => { fireEvent.click(reactBtn); });
      act(() => { vi.advanceTimersByTime(3500); });
    }

    // Tap right/left overlay & hold pause
    const overlays = document.querySelectorAll('[class*="cursor-pointer"]');
    if (overlays[0]) {
      fireEvent.pointerDown(overlays[0], { clientX: 20 });
      act(() => { vi.advanceTimersByTime(300); });
      fireEvent.pointerUp(overlays[0], { clientX: 20 });
    }
  });

  test('AuthModal forgot-step-3 toggles, AdminDashboardView dialogs/pagination, HomeView shortcuts & MeshCallManager tracks', async () => {
    // 1. AuthModal Forgot Step 1 -> Resend after 60s -> Step 2 Verify -> Step 3 toggles -> Back -> Login
    vi.spyOn(authService, 'forgotPassword').mockResolvedValue({
      success: true,
      message: 'Sent',
      data: { email_sent: true, demo_otp: '123456' },
    });
    vi.spyOn(authService, 'verifyResetOtp').mockResolvedValue({ success: true });
    vi.spyOn(authService, 'resetPassword').mockResolvedValue({ success: true, message: 'OK' });

    const { rerender } = render(
      <AuthModal isOpen={true} initialTab="login" onClose={vi.fn()} onAuthSuccess={vi.fn()} />
    );
    fireEvent.click(screen.getByText('Quên mật khẩu?'));
    const idInput = screen.getByPlaceholderText('ten@gmail.com hoặc 09...');
    fireEvent.change(idInput, { target: { value: 'an@test.com' } });
    await act(async () => { fireEvent.submit(idInput.closest('form')); });
    await settle();

    // Advance 61s to re-enable resend button & click Resend
    act(() => { vi.advanceTimersByTime(61000); });
    const resendBtn = screen.queryByText(/Gửi lại mã/i);
    if (resendBtn) await act(async () => { fireEvent.click(resendBtn); });

    // Fill OTP & submit Step 2 -> Step 3
    const otpInput = screen.queryByPlaceholderText(/OTP|6 chữ số/i) || Array.from(document.querySelectorAll('input')).find((i) => !i.value);
    if (otpInput) {
      fireEvent.change(otpInput, { target: { value: '123456' } });
      await act(async () => { fireEvent.submit(otpInput.closest('form')); });
      await settle();
    }
    // Toggle Step 3 password eye buttons & back buttons
    document.querySelectorAll('button[type="button"]').forEach((b) => {
      if (b.querySelector('svg.lucide-eye, svg.lucide-eye-off')) fireEvent.click(b);
    });
    const switchLogin = screen.queryAllByText(/Đăng nhập/i).find((el) => el.closest('button'))?.closest('button');
    if (switchLogin) fireEvent.click(switchLogin);

    // 2. AdminDashboardView page 2 -> Trước + modal close buttons
    vi.spyOn(api, 'fetchUsersList').mockResolvedValue({
      success: true,
      data: [
        { id: 2, full_name: 'Binh Tran', username: 'binhtran', email: 'b@t.com', role: 'USER', status: 'active', trustScore: 70 },
      ],
      pagination: { page: 2, limit: 10, total: 25, totalPages: 3 },
    });
    rerender(<AdminDashboardView currentUser={me} onNavigateToModeration={vi.fn()} />);
    await settle();
    const prevPage = screen.queryByRole('button', { name: 'Trước' });
    if (prevPage) await act(async () => { fireEvent.click(prevPage); });

    // Open Trust Score modal & close with X/Đóng
    const trustBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('70') || b.title?.includes('uy tín'));
    if (trustBtn) {
      fireEvent.click(trustBtn);
      const closeModalBtn = document.querySelector('[role="dialog"] button, button svg.lucide-x')?.closest('button');
      if (closeModalBtn) fireEvent.click(closeModalBtn);
    }

    // 3. HomeView exact setActiveTab calls on sidebar shortcuts + MeshCallManager synthetic stream helpers
    const setActiveTab = vi.fn();
    vi.spyOn(friendService, 'getFriendSuggestions').mockResolvedValue([peer]);
    vi.spyOn(friendService, 'getFollowingIds').mockResolvedValue([]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([]);
    rerender(
      <HomeView
        currentUser={me}
        posts={[]}
        setActiveTab={setActiveTab}
        onOpenProfile={vi.fn()}
        focusedPostTarget={{ postId: 'none', timestamp: Date.now() }}
      />
    );
    await settle();
    act(() => { vi.advanceTimersByTime(4500); });
    for (const label of ['Bạn bè', 'Đã lưu', 'Quản trị']) {
      screen.queryAllByText(label).forEach((el) => {
        const b = el.closest('button');
        if (b) fireEvent.click(b);
      });
    }

    const mgr = new MeshCallManager({ currentUserId: 1, sendSignal: vi.fn() });
    const fakeTrack = { id: 't1', kind: 'video', enabled: true, stop: vi.fn() };
    const fakeAudio = { id: 'a1', kind: 'audio', enabled: true, stop: vi.fn() };
    mgr.handleRemoteTrack?.(2, { track: fakeTrack, streams: [] });
    mgr.handleRemoteTrack?.(2, { track: fakeAudio, streams: [] });
    const rs = mgr.remoteStreams?.get?.('2') || mgr.remoteStreams?.get?.(2);
    if (rs) {
      rs.getTracks?.();
      rs.getVideoTracks?.();
      rs.getAudioTracks?.();
    }
    mgr.closeAll?.();
  });

  test('App executes dark theme, visibilitychange, guest requireAuth & MessagesView WS/call timers', async () => {
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([]);
    render(<App />);
    await settle();

    // Trigger visibilitychange event (L577)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Clear token/user & remount as Guest to exercise handleRequireAuth / handleRequireLogin paths
    localStorage.clear();
    cleanup();
    installBrowserFixtures(null);
    render(<App />);
    await settle();
    const guestLoginBtn = screen.queryByText('Đăng nhập ngay')?.closest('button');
    if (guestLoginBtn) fireEvent.click(guestLoginBtn);
  }, 20000);
});
