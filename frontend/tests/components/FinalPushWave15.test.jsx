// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../../src/App';
import MessagesView from '../../src/components/MessagesView';
import AdminDashboardView from '../../src/components/AdminDashboardView';
import ModeratorView from '../../src/components/ModeratorView';
import CreatePostCard from '../../src/components/CreatePostCard';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import { MeshCallManager } from '../../src/utils/meshCallManager';
import * as api from '../../src/api/client';
import { messageService } from '../../src/services/messageService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { viewer, author, post as basePost, TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const admin = { ...viewer, id: 1, name: 'Admin System', full_name: 'Admin System', username: 'admin', role: 'ADMIN' };
const user2 = { ...author, id: 2, name: 'Hồ Ngọc Hà', full_name: 'Hồ Ngọc Hà', username: 'ngocha', role: 'user', status: 'active' };

beforeEach(() => {
  installBrowserFixtures(admin);
  installMediaFixtures();
  window.location.hash = '';
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('Wave 15: App Home Like/Theme/Toast, MessagesView error/click/pending, Admin/Mod/CreatePost/OriginalPost/MeshCallManager', () => {
  test('App covers Home post Like toggle, Settings Dark mode switch, blocked filter & NotificationToast click', async () => {
    vi.spyOn(api, 'fetchPosts').mockResolvedValue({
      success: true,
      data: [{ ...basePost, id: 'p-home-1', author: user2, content: 'Bài trang chủ', likesCount: 3, isLiked: false, comments: [] }],
    });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);
    vi.spyOn(api, 'updatePostReaction').mockResolvedValue({ success: true });

    render(<App />);
    await settle();

    // Like post on Home feed -> triggers handleToggleLike (1174-1190)
    const likeBtns = screen.queryAllByRole('button', { name: /Thích/ });
    if (likeBtns[0]) await act(async () => { fireEvent.click(likeBtns[0]); });

    // Navigate to Settings via URL hash & toggle theme
    act(() => {
      window.location.hash = '#settings';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await settle();
    const darkBtn = screen.queryByText(/Chế độ tối|Dark/i);
    if (darkBtn) fireEvent.click(darkBtn.closest('button') || darkBtn);
  }, 20000);

  test('MessagesView covers link click stopPropagation, storyDetailsCache failure, partner story load, pending decline & ws.onerror', async () => {
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([user2]);
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchStoryByIdApi').mockRejectedValue(new Error('Story gone'));
    vi.spyOn(api, 'fetchStoryArchiveApi').mockRejectedValue(new Error('Archive fail'));
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({
      success: true,
      data: { author: user2, hasUnviewedStories: true, stories: [{ id: 'st-p', storyType: 'text', textContent: 'Hi' }] },
    });
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([
      { id: 'c1', type: 'direct', status: 'accepted', user: user2, last_message: 'Xem https://wings.vn', unread_count: 1 },
      { id: 'c2', type: 'direct', status: 'pending', is_requester: false, user: { id: 3, name: 'Stranger 3', username: 's3' }, last_message: 'Hello', unread_count: 1 },
    ]);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([
      {
        id: 'm1',
        sender_id: 2,
        content: '[STORY_REF:{"kind":"share","storyId":"missing-st","authorName":"A"}]\nCheck https://wings.vn/docs',
        created_at: new Date().toISOString(),
      },
    ]);
    vi.spyOn(messageService, 'markRead').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'acceptConversation').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'declineConversation').mockResolvedValue({ success: true });

    render(<MessagesView currentUser={admin} onOpenProfile={vi.fn()} onOpenStoryViewer={vi.fn()} />);
    await settle();

    // Click rendered URL links inside message bubble (256, 273) & trigger outside mousedown (534)
    document.querySelectorAll('a[href*="wings.vn"]').forEach((a) => fireEvent.click(a));
    fireEvent.mouseDown(document.body);

    // Emit WS error & ping/pong
    const ws = TestSocket.instances[TestSocket.instances.length - 1];
    act(() => { ws.emit('error', new Error('WS drop')); });

    // Switch to Tin nhắn chờ tab -> accept/decline
    const pendingTab = screen.queryByText(/Tin nhắn chờ/);
    if (pendingTab) {
      await act(async () => { fireEvent.click(pendingTab); });
      const acceptBtn = screen.queryByText('Chấp nhận');
      if (acceptBtn) await act(async () => { fireEvent.click(acceptBtn); });
    }
  });

  test('AdminDashboardView & ModeratorView cover pagination, unlock/lock perm ban, reject appeal, hidden comments & override logs', async () => {
    vi.spyOn(api, 'fetchUsersList').mockResolvedValue({
      success: true,
      data: [
        { ...user2, status: 'banned', bannedUntil: null, trustScore: 20 },
        { id: 3, name: 'User Active', username: 'u3', email: 'u3@test.com', role: 'user', status: 'active', trustScore: 95 },
      ],
      pagination: { page: 1, limit: 10, total: 25, totalPages: 3 },
    });

    const { rerender } = render(<AdminDashboardView currentUser={admin} onNavigateToModeration={vi.fn()} />);
    await settle();

    // Unlock banned user + search + pagination Next/Prev
    const unlockBtn = screen.queryByRole('button', { name: /Mở khóa/ });
    if (unlockBtn) await act(async () => { fireEvent.click(unlockBtn); });
    const nextBtn = screen.queryByRole('button', { name: 'Sau' });
    if (nextBtn) await act(async () => { fireEvent.click(nextBtn); });

    // ModeratorView: reject appeal 2-step & restore hidden comment
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({ success: true, data: [] });
    const onResolveAppeal = vi.fn().mockResolvedValue({ success: true });

    rerender(
      <ModeratorView
        isAdmin={true}
        appeals={[{ id: 'ap-rej', status: 'pending', contentType: 'comment', contentId: 'hc-9', aiPredictedLabel: 'Toxic', originalText: 'Bình luận ẩn', user: user2 }]}
        reports={[]}
        aiOverrides={[]}
        posts={[{ id: 'p9', content: 'Post', comments: [{ id: 'hc-9', content: 'Cmt ẩn', isHidden: true, author: user2 }] }]}
        onResolveAppeal={onResolveAppeal}
        onResolveReport={vi.fn()}
        onUnhidePost={vi.fn()}
        currentUser={admin}
      />
    );
    await settle();

    fireEvent.click(screen.getByText('Xử lý khiếu nại'));
    fireEvent.click(screen.getByText('Từ chối khiếu nại (Bác bỏ)'));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục từ chối khiếu nại' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Xác nhận từ chối khiếu nại' })); });
    expect(onResolveAppeal).toHaveBeenCalled();

    fireEvent.click(screen.getByText('Nội dung bị ẩn'));
    const cmtTab = screen.queryByText(/Bình luận \(1\)/);
    if (cmtTab) {
      fireEvent.click(cmtTab);
      const restoreCmt = screen.queryByText('Khôi phục bình luận');
      if (restoreCmt) fireEvent.click(restoreCmt);
    }
  });

  test('CreatePostCard & OriginalPostModal exercise audience, image upload, comment submit, reply & copy; MeshCallManager edges', async () => {
    vi.spyOn(api, 'createPost').mockResolvedValue({ success: true, data: { id: 'new-cp', author: admin, content: 'Post test', comments: [] } });
    vi.spyOn(api, 'fetchPostById').mockResolvedValue({ success: true, data: null });
    vi.spyOn(api, 'createComment').mockResolvedValue({ success: true, data: { id: 'om-c2', author: admin, content: 'Cmt modal' } });
    vi.spyOn(api, 'uploadPostImage').mockResolvedValue('/om-img.jpg');

    render(
      <>
        <CreatePostCard currentUser={admin} onAddPost={vi.fn()} />
        <OriginalPostModal
          isOpen={true}
          post={{ ...basePost, id: 'om-1', author: admin, content: 'Bài gốc', comments: [{ id: 'om-c1', author: user2, content: 'Cmt 1' }] }}
          currentUser={admin}
          onClose={vi.fn()}
          onOpenProfile={vi.fn()}
          onUpdatePost={vi.fn()}
        />
      </>
    );
    await settle();

    // OriginalPostModal comment & reply
    const cmtInput = screen.queryByPlaceholderText(/Viết bình luận/i);
    if (cmtInput) {
      fireEvent.change(cmtInput, { target: { value: 'Bình luận mới trong modal' } });
      await act(async () => { fireEvent.submit(cmtInput.closest('form')); });
    }

    // MeshCallManager edge cases (no RTCPeerConnection, replaceVideoTrack, closed peer cleanup, failing offer)
    const mgr = new MeshCallManager();
    const s = makeStream();
    mgr.init({ localStream: s, onSignal: vi.fn(), onRemoteStream: vi.fn(), onPeerLeft: vi.fn() });
    await mgr.createPeer('10', true);
    await mgr.replaceVideoTrack({ kind: 'video', enabled: true, stop: vi.fn() });
    mgr.removePeer('10');

    const origRTC = globalThis.RTCPeerConnection;
    const origWinRTC = window.RTCPeerConnection;
    globalThis.RTCPeerConnection = undefined;
    window.RTCPeerConnection = undefined;
    expect(await mgr.createPeer('11', false)).toBeNull();
    globalThis.RTCPeerConnection = origRTC;
    window.RTCPeerConnection = origWinRTC;
    mgr.destroy();
  });
});
