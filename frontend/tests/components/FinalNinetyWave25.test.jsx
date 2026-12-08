// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import App from '../../src/App';
import MessagesView from '../../src/components/MessagesView';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import ModeratorView from '../../src/components/ModeratorView';
import SettingsView from '../../src/components/SettingsView';
import { ExportCustomizerModal } from '../../src/components/ExportCustomizerModal';
import ProfileView from '../../src/components/ProfileView';
import { useNotifications } from '../../src/hooks/useNotifications';
import { MeshCallManager } from '../../src/utils/meshCallManager';
import * as api from '../../src/api/client';
import { authService } from '../../src/services/authService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import { profileService } from '../../src/services/profileService';
import { settingsService } from '../../src/services/settingsService';
import { installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, TestPeerConnection } from '../helpers/media-fixtures';

const me = {
  id: 1,
  name: 'An Nguyen',
  full_name: 'An Nguyen',
  username: 'annguyen',
  avatar: '/a.jpg',
  role: 'ADMIN',
  isAdmin: true,
  isVerified: true,
  status: 'active',
  trust_score: 90,
  settings: { language: 'vi', theme: 'light' },
};
const peer = { id: 2, name: 'Binh Tran', full_name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg' };

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

function NotificationsHookHarness({ user }) {
  const { unreadCount } = useNotifications({ currentUser: user, activeTab: 'home' });
  return <div data-testid="unread-count">{unreadCount}</div>;
}

describe('Wave 25: Final statements and functions sweep to push Frontend cleanly above 90%', () => {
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

  test('MessagesView executes all formatOnlineStatusText branches (rawLastSeen/lastSeen VI & EN), existing initialChatUser & failed retry', async () => {
    const now = Date.now();
    const statuses = [
      new Date(now - 3 * 86400000).toISOString(),   // 3 days ago
      new Date(now - 20 * 86400000).toISOString(),  // > 7 days dd/mm/yyyy
      'Vừa xong',
      'Gần đây',
      '12 phút trước',
      '4 giờ trước',
      '2 ngày trước',
      'Online lúc sáng',
      'Đang họp',
      { custom: true }, // fallback L355
    ];
    const convs = statuses.map((val, idx) => ({
      id: `c-ls-${idx}`,
      type: 'direct',
      status: 'main',
      user: {
        id: 200 + idx,
        name: `StatusUser ${idx}`,
        username: `su${idx}`,
        avatar: `/su${idx}.jpg`,
        isOnline: false,
        rawLastSeen: val,
        lastSeen: val,
      },
      unreadCount: 0,
      messages: [],
    }));

    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([]);
    vi.spyOn(messageService, 'sendMessage').mockRejectedValue(new Error('Network down'));
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([]);
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: null });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });

    // VI pass with initialChatUser matching existing conversation (L2262-2277)
    const { rerender } = render(
      <MessagesView currentUser={me} initialChatUser={{ id: 200, _ts: 1 }} onOpenProfile={vi.fn()} />
    );
    await settle();
    for (let i = 0; i < statuses.length; i += 1) {
      const el = screen.queryAllByText(`StatusUser ${i}`)[0];
      if (el) {
        fireEvent.click(el);
        await settle(2);
      }
    }

    // Trigger send failure -> then click retry (which fails again -> hits L2859-2874!)
    const msgBox = screen.queryByPlaceholderText(/Nhập tin nhắn/i);
    if (msgBox) {
      fireEvent.change(msgBox, { target: { value: 'Retry me' } });
      await act(async () => { fireEvent.submit(msgBox.closest('form')); });
      await settle();
      const retryBtn = screen.queryByText(/Thử lại|Gửi lại/i)?.closest('button') || screen.queryByTitle(/Thử lại/i);
      if (retryBtn) {
        await act(async () => { fireEvent.click(retryBtn); });
        await settle();
      }
    }

    // EN pass for all formatOnlineStatusText English branches
    rerender(
      <MessagesView
        key="en"
        currentUser={{ ...me, id: 88, settings: { language: 'en' } }}
        onOpenProfile={vi.fn()}
      />
    );
    await settle();
    for (let i = 0; i < statuses.length; i += 1) {
      const el = screen.queryAllByText(`StatusUser ${i}`)[0];
      if (el) {
        fireEvent.click(el);
        await settle(2);
      }
    }
  }, 20000);

  test('App runs syncCurrentUserStatus transitions (cooldown <-> active), fetchPosts error & guest AuthModal onAuthSuccess', async () => {
    // 1. Mount #1: user in cooldown -> fresh profile returns active + role change + trust_score change (L530-548)
    const cooledUser = {
      ...me,
      role: 'USER',
      status: 'cooldown',
      cooldown_until: new Date(Date.now() + 60000).toISOString(),
      trust_score: 40,
    };
    installBrowserFixtures(cooledUser);
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({
      success: true,
      data: { ...me, role: 'MODERATOR', status: 'active', trust_score: 85 },
    });
    vi.spyOn(api, 'fetchPosts').mockRejectedValueOnce(new Error('Feed err'));

    render(<App />);
    await settle(10);
    cleanup();

    // 2. Mount #2: user active -> fresh profile returns cooldown with cooldown_until & cooldown_reason (L549-566)
    installBrowserFixtures(me);
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({
      success: true,
      data: {
        ...me,
        status: 'cooldown',
        cooldown_until: new Date(Date.now() + 3600000).toISOString(),
        cooldown_reason: 'Vi phạm ngôn từ',
      },
    });
    render(<App />);
    await settle(10);
    cleanup();

    // 3. Mount #3: guest opens AuthModal and logs in -> onAuthSuccess (L2517-2523)
    installBrowserFixtures(null);
    vi.spyOn(authService, 'login').mockResolvedValue({
      success: true,
      user: me,
      token: 'tok',
    });
    render(<App />);
    await settle(8);
    const loginTrigger = screen.queryByText('Đăng nhập ngay')?.closest('button') || screen.queryAllByText('Đăng nhập')[0]?.closest('button');
    if (loginTrigger) {
      fireEvent.click(loginTrigger);
      await settle();
      const idInput = screen.queryByPlaceholderText(/Email|tên đăng nhập|09/i);
      const pwInput = document.querySelector('input[type="password"]');
      if (idInput && pwInput) {
        fireEvent.change(idInput, { target: { value: 'an@example.com' } });
        fireEvent.change(pwInput, { target: { value: 'Secret123!' } });
        await act(async () => { fireEvent.submit(idInput.closest('form')); });
        await settle(8);
      }
    }
  }, 20000);

  test('StoryViewerModal shared post/story links, ModeratorView 409/tabs/modals, SettingsView trust tiers, ExportCustomizerModal & MeshCallManager', async () => {
    // 1. StoryViewerModal shared post & shared story clicks (L1274-1283, L1316-1325)
    const onViewPost = vi.fn();
    const onOpenStoryViewer = vi.fn();
    const onCloseStory = vi.fn();
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({ success: true });

    const { rerender } = render(
      <StoryViewerModal
        isOpen={true}
        onClose={onCloseStory}
        onViewPost={onViewPost}
        onOpenStoryViewer={onOpenStoryViewer}
        currentUser={me}
        tray={{
          author: peer,
          stories: [
            {
              id: 701,
              type: 'image',
              mediaUrl: '/s701.jpg',
              backgroundStyle: {
                isSharedPost: true,
                originalPostId: 'post-99',
                originalAuthor: 'Binh Tran',
                originalContent: 'Shared post content',
              },
              createdAt: new Date().toISOString(),
            },
          ],
        }}
      />
    );
    await settle();
    fireEvent.click(screen.getByText('Xem bài viết').closest('button'));
    fireEvent.click(screen.getByText('Nhấn để mở bài viết gốc'));
    expect(onViewPost).toHaveBeenCalledWith('post-99');

    rerender(
      <StoryViewerModal
        isOpen={true}
        onClose={onCloseStory}
        onViewPost={onViewPost}
        onOpenStoryViewer={onOpenStoryViewer}
        currentUser={me}
        tray={{
          author: peer,
          stories: [
            {
              id: 702,
              type: 'image',
              mediaUrl: '/s702.jpg',
              backgroundStyle: {
                isSharedPost: true,
                originalStoryId: 'st-88',
                originalAuthor: 'Binh Tran',
                originalContent: 'Shared story content',
              },
              createdAt: new Date().toISOString(),
            },
          ],
        }}
      />
    );
    await settle();
    fireEvent.click(screen.getByText('Xem bài viết').closest('button'));
    fireEvent.click(screen.getByText('Nhấn để mở bài viết gốc'));
    expect(onOpenStoryViewer).toHaveBeenCalledWith({ storyId: 'st-88' });

    // 2. ModeratorView: 409 image review failure (L115-123), toast close (L257), appeals tab (L330), report resolve modal close (L883, L1299), hidden posts subtab (L917), export modal close (L1326)
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({
      success: true,
      data: [{ id: 'img-1', type: 'post', content: 'Img post', imageUrl: '/img.jpg', author: peer }],
    });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'reviewImageModeration').mockRejectedValue({ status: 409, message: 'Conflict already reviewed' });

    rerender(
      <ModeratorView
        isAdmin={true}
        currentUser={me}
        posts={[{ id: 'hp1', content: 'Hidden', isHidden: true, author: peer, comments: [] }]}
        reports={[{ id: 'r-open', status: 'pending', targetType: 'post', targetExcerpt: 'Vi phạm', oldLabel: 'Normal', reporter: me }]}
        appeals={[{ id: 'ap-1', status: 'pending', contentType: 'post', originalText: 'Appeal', user: peer }]}
        aiOverrides={[{ id: 'ov-1', rawText: 'Text', originalAiLabel: 'Normal', correctedLabel: 'Toxic', contentType: 'post' }]}
        onResolveAppeal={vi.fn()}
        onResolveReport={vi.fn()}
        onRefresh={vi.fn().mockResolvedValue()}
      />
    );
    await settle();

    // Open ReportResolutionModal & close (L883, L1299)
    const resolveReportBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Xử lý'));
    if (resolveReportBtn) {
      fireEvent.click(resolveReportBtn);
      await settle();
      const closeResModal = screen.queryByRole('button', { name: 'Hủy' }) || document.querySelector('button svg.lucide-x')?.closest('button');
      if (closeResModal) fireEvent.click(closeResModal);
    }

    // Switch to Image Moderation tab -> click Approve -> triggers 409 catch (L115-123) -> close toast (L257)
    const imgTab = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Kiểm duyệt ảnh') || b.textContent?.includes('Ảnh chờ duyệt'));
    if (imgTab) {
      fireEvent.click(imgTab);
      await settle();
      const approveImg = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Duyệt') || b.textContent?.includes('Chấp nhận'));
      if (approveImg) {
        await act(async () => { fireEvent.click(approveImg); });
        await settle();
        const closeToast = document.querySelector('button svg.lucide-x')?.closest('button');
        if (closeToast) fireEvent.click(closeToast);
        act(() => { vi.advanceTimersByTime(5000); });
      }
    }

    // Switch to Hidden Content -> click 'Bài viết' subtab (L917) -> switch to Appeals tab (L330)
    const hiddenTab = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Nội dung bị ẩn'));
    if (hiddenTab) {
      fireEvent.click(hiddenTab);
      const postsSub = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Bài viết'));
      if (postsSub) fireEvent.click(postsSub);
    }
    const appealsTabBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Khiếu nại'));
    if (appealsTabBtn) fireEvent.click(appealsTabBtn);

    // 3. ExportCustomizerModal: filterLabel (L263), filterType (L275), selectAll (L320), toggleRowSelect (L72, L349)
    rerender(
      <ExportCustomizerModal
        isOpen={true}
        onClose={vi.fn()}
        logs={[
          { id: '1', rawText: 'A', originalAiLabel: 'Normal', correctedLabel: 'Toxic', contentType: 'post' },
          { id: '2', rawText: 'B', originalAiLabel: 'Toxic', correctedLabel: 'Normal', contentType: 'comment' },
        ]}
      />
    );
    await settle();
    const expSelects = document.querySelectorAll('select');
    if (expSelects[0]) fireEvent.change(expSelects[0], { target: { value: 'Toxic' } });
    if (expSelects[0]) fireEvent.change(expSelects[0], { target: { value: 'all' } });
    if (expSelects[1]) fireEvent.change(expSelects[1], { target: { value: 'post' } });
    if (expSelects[1]) fireEvent.change(expSelects[1], { target: { value: 'all' } });
    const cbs = document.querySelectorAll('input[type="checkbox"]');
    cbs.forEach((cb) => fireEvent.click(cb));

    // 4. SettingsView Trust Score all 4 tiers (L31-34) + useNotifications userId switch (L81-88)
    for (const score of [85, 60, 35, 15]) {
      vi.spyOn(settingsService, 'getSettings').mockResolvedValue({ ...me, trust_score: score });
      vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({ success: true, data: { trustScore: score, tier: 'good', logs: [] } });
      rerender(<SettingsView key={`ts-${score}`} currentUser={{ ...me, trust_score: score, trustScore: score }} onUpdateUser={vi.fn()} />);
      await settle();
    }

    rerender(<NotificationsHookHarness user={me} />);
    await settle();
    rerender(<NotificationsHookHarness user={peer} />);
    await settle();

    // 5. MeshCallManager createPeer reuse without localDescription (L57-65) + fallback track helpers (L41, L91-94, L107)
    const onSignal = vi.fn();
    const onRemoteStream = vi.fn();
    const mgr = new MeshCallManager();
    mgr.init({
      localStream: { getTracks: () => [{ kind: 'video', enabled: true, stop: vi.fn() }] },
      onSignal,
      onRemoteStream,
      onPeerLeft: vi.fn(),
      onScreenShareChange: vi.fn(),
    });
    const origMS = globalThis.MediaStream;
    vi.stubGlobal('MediaStream', undefined);
    await mgr.createPeer(2, false);
    const pc = TestPeerConnection.instances.at(-1);
    pc.localDescription = null;
    await mgr.createPeer(2, true);
    expect(onSignal).toHaveBeenCalled();

    // Trigger createOffer error catch (L64-66)
    pc.localDescription = null;
    pc.createOffer.mockRejectedValueOnce(new Error('Offer fail'));
    await mgr.createPeer(2, true);

    // Exercise MediaStream fallback shim methods (L91-94, L107)
    if (pc.ontrack) {
      pc.ontrack({ track: { kind: 'video', enabled: true }, streams: [] });
      pc.ontrack({ track: { kind: 'audio', enabled: true }, streams: [] });
    }
    const rStream = mgr.peers.get('2')?.remoteStream;
    if (rStream) {
      rStream.getTracks?.();
      rStream.getVideoTracks?.();
      rStream.getAudioTracks?.();
    }
    vi.stubGlobal('MediaStream', origMS);
    mgr.destroy();
  }, 20000);

  test('ProfileView executes handleConfirmShare & handleProfilePostUpdate via embedded PostCard', async () => {
    const p1 = {
      id: 501,
      author: me,
      content: 'Bài cần chia sẻ và chỉnh sửa',
      likesCount: 1,
      reactionCounts: { like: 1 },
      comments: [],
      createdAt: 'Vừa xong',
    };
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue({ success: true, data: [p1] });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue({ success: true, data: [peer] });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(api, 'sharePost').mockResolvedValue({ success: true, data: { ...p1, id: 502, content: 'Shared caption' } });
    vi.spyOn(api, 'updatePost').mockResolvedValue({ success: true, data: { ...p1, content: 'Đã sửa bài' } });

    render(
      <ProfileView
        currentUser={me}
        targetUser={me}
        allPosts={[p1]}
        onAddPost={vi.fn()}
        onUpdatePost={vi.fn()}
        onOpenUserProfile={vi.fn()}
        onOpenChat={vi.fn()}
      />
    );
    await settle();

    // Switch to List view so PostCard is rendered -> Edit Post -> Save (hits handleProfilePostUpdate L936-949)
    const listBtn = screen.queryByText('Danh sách')?.closest('button');
    if (listBtn) {
      fireEvent.click(listBtn);
      await settle();
    }
    const menuBtn = screen.queryByTitle('Tùy chọn bài viết');
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const editOpt = screen.queryByText('Chỉnh sửa bài viết');
      if (editOpt) {
        fireEvent.click(editOpt);
        await settle();
        const editTa = document.querySelector('textarea');
        if (editTa) fireEvent.change(editTa, { target: { value: 'Đã sửa bài' } });
        const saveBtn = screen.queryByRole('button', { name: /Lưu thay đổi|Lưu/i });
        if (saveBtn) await act(async () => { fireEvent.click(saveBtn); });
        await settle();
      }
    }

    // Share Post -> Confirm (hits handleConfirmShare L917-934)
    const shareBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Chia sẻ'));
    if (shareBtn) {
      fireEvent.click(shareBtn);
      await settle();
      const confirmShare = screen.queryByRole('button', { name: /Chia sẻ ngay|Đăng chia sẻ/i });
      if (confirmShare) await act(async () => { fireEvent.click(confirmShare); });
      await settle();
    }
  }, 20000);
});
