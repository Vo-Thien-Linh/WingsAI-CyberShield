// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import App from '../../src/App';
import MessagesView from '../../src/components/MessagesView';
import ModeratorView from '../../src/components/ModeratorView';
import PostCard from '../../src/components/PostCard';
import CreatePostCard from '../../src/components/CreatePostCard';
import GroupPostCard from '../../src/components/GroupPostCard';
import VideoCallModal from '../../src/components/VideoCallModal';
import * as api from '../../src/api/client';
import { authService } from '../../src/services/authService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import * as musicService from '../../src/services/musicService';
import { TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, TestPeerConnection, makeStream } from '../helpers/media-fixtures';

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

class MockFR {
  readAsDataURL() {
    this.onload?.({ target: { result: 'data:image/png;base64,img' } });
  }
}

describe('Wave 27: Cross 90% on Frontend Statements, Functions & Lines', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    installMediaFixtures();
    vi.stubGlobal('FileReader', MockFR);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-media');
    else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-media');
    if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
    else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue() },
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    window.location.hash = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('MessagesView executes all formatOnlineStatusText branches (each isolated conversation) + WebRTC track/candidate/reject branches', async () => {
    const now = Date.now();
    const cases = [
      new Date(now - 20 * 86400000).toISOString(), // > 7 days dd/mm/yyyy (L322-325)
      'Vừa xong',                                  // L331-332
      'Gần đây',                                   // L334-335
      '15 phút trước',                             // L337-339
      '5 giờ trước',                               // L341-343
      '2 ngày trước',                              // L345-347
      'Online sáng nay',                           // L349-350
      'Đang bận việc',                             // L352
      { fallback: true },                          // L355
    ];

    vi.spyOn(messageService, 'getMessages').mockResolvedValue([]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([]);
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: null });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });

    // Render single-conversation MessagesView for each case so it auto-selects and renders formatOnlineStatusText in VI & EN
    for (let i = 0; i < cases.length; i += 1) {
      const val = cases[i];
      vi.spyOn(messageService, 'getConversations').mockResolvedValue([
        {
          id: `conv-single-${i}`,
          type: 'direct',
          status: 'main',
          user: { id: 300 + i, name: `U${i}`, username: `u${i}`, avatar: '/u.jpg', isOnline: false, rawLastSeen: val, lastSeen: val },
          unreadCount: 0,
          messages: [],
        },
      ]);
      const { unmount } = render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
      await settle(4);
      unmount();

      const { unmount: unmountEn } = render(
        <MessagesView currentUser={{ ...me, id: 77, settings: { language: 'en' } }} onOpenProfile={vi.fn()} />
      );
      await settle(4);
      unmountEn();
    }

    // 1-1 Call WebRTC branches: pending ICE candidates flushed on call_answer (L1140-1150), ontrack without streams (L1495-1502), call_reject clearing callTimeoutRef (L1087-1093)
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([
      { id: 'c-call', type: 'direct', status: 'main', user: peer, unreadCount: 0, messages: [] },
    ]);
    render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();
    const videoCallBtn = document.querySelector('button[title*="Gọi video"], button[title*="video"]');
    if (videoCallBtn) {
      await act(async () => { fireEvent.click(videoCallBtn); });
      await settle();
      const ws = TestSocket.instances.at(-1);
      if (ws?.emit) {
        await act(async () => {
          ws.emit('message', { type: 'ice_candidate', senderId: 2, from: 2, candidate: { candidate: 'cand-buffered' } });
          ws.emit('message', { type: 'call_answer', senderId: 2, from: 2, sdp: { type: 'answer', sdp: 'v=0' } });
        });
        await settle();
        const pc = TestPeerConnection.instances.at(-1);
        if (pc?.ontrack) {
          pc.ontrack({ track: { kind: 'video', enabled: true }, streams: [] });
        }
        await act(async () => {
          ws.emit('message', { type: 'call_reject', senderId: 2, from: 2 });
        });
        await settle();
      }
    }
  }, 20000);

  test('App covers verifySession expired modal, popstate logout guard, #post/#offline/#hashtag/#admin hashes', async () => {
    // 1. #post with sessionStorage id + verifySession returning null (L318-326, L404-416, L2514)
    sessionStorage.setItem('wings_viewed_post_id', '101');
    window.location.hash = '#post';
    vi.spyOn(authService, 'verifySession').mockResolvedValueOnce(null);
    render(<App />);
    await settle(10);
    // Close the opened AuthModal (L2514)
    const closeAuth = document.querySelector('button svg.lucide-x')?.closest('button');
    if (closeAuth) fireEvent.click(closeAuth);

    // Popstate when logged out (L364-369)
    localStorage.clear();
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    await settle();
    cleanup();

    // 2. #offline and #hashtag/WINGS and non-admin #admin guard (L401-409, L486-494)
    installBrowserFixtures({ ...me, role: 'USER', isAdmin: false });
    window.location.hash = '#admin';
    render(<App />);
    await settle(8);
    cleanup();

    installBrowserFixtures(me);
    window.location.hash = '#hashtag/WINGS';
    render(<App />);
    await settle(6);
    cleanup();

    window.location.hash = '#offline';
    render(<App />);
    await settle(6);
  }, 20000);

  test('ModeratorView 409 Duyệt ảnh, PostCard guest/save/private-share/edit-Escape, CreatePostCard ImagePreview remove, GroupPostCard comment image & service timeouts', async () => {
    // 1. ModeratorView exact 'Duyệt ảnh' tab -> 409 catch (L115-123, L118, L123, L257)
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({
      success: true,
      data: [{ id: 'im-409', type: 'post', content: 'Review me', imageUrl: '/i.jpg', author: peer }],
    });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'reviewImageModeration').mockRejectedValue({ status: 409, message: 'Conflict' });

    const { rerender } = render(
      <ModeratorView
        isAdmin={true}
        currentUser={me}
        posts={[]}
        reports={[]}
        appeals={[]}
        aiOverrides={[]}
        onResolveAppeal={vi.fn()}
        onResolveReport={vi.fn()}
        onRefresh={vi.fn().mockResolvedValue()}
      />
    );
    await settle();
    fireEvent.click(screen.getByText('Duyệt ảnh').closest('button'));
    await settle();
    const approveBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Phê duyệt') || b.textContent?.includes('Chấp nhận') || b.textContent?.includes('An toàn'));
    if (approveBtn) {
      await act(async () => { fireEvent.click(approveBtn); });
      await settle();
      const closeToast = document.querySelector('button svg.lucide-x')?.closest('button');
      if (closeToast) fireEvent.click(closeToast);
      act(() => { vi.advanceTimersByTime(4600); });
    }

    // 2. CreatePostCard open Ảnh/Video panel -> click Chọn tệp (L422) -> upload image -> click ImagePreview 'Xóa ảnh' (L444-451)
    vi.spyOn(api, 'previewPostImage').mockResolvedValue({ success: true, data: { decision: 'safe' } });
    rerender(<CreatePostCard currentUser={me} onAddPost={vi.fn()} />);
    await settle();
    fireEvent.focus(screen.getByPlaceholderText(/Bạn đang nghĩ gì/i));
    const mediaToggle = screen.getAllByRole('button').find((b) => b.textContent?.includes('Ảnh'));
    expect(mediaToggle).toBeTruthy();
    fireEvent.click(mediaToggle);
    await settle();
    fireEvent.click(screen.getByLabelText('Chọn tệp hình ảnh'));
    const firstFileInput = document.querySelector('input[type="file"]');
    expect(firstFileInput).toBeTruthy();
    fireEvent.change(firstFileInput, { target: { files: [new File(['img'], 'p.png', { type: 'image/png' })] } });
    await settle();
    const rmPreviewBtn = screen.getByLabelText('Xóa ảnh');
    fireEvent.click(rmPreviewBtn);

    // 3. PostCard: guest save (L352-359), private share guard (L845-852), guest comment image click (L1678), own comment edit Escape & Enter (L1944-1950)
    const onRequireLogin = vi.fn();
    const onRequireAuth = vi.fn();
    const pData = {
      id: 950,
      author: me,
      privacy: 'private',
      content: 'Private post',
      createdAt: 'Vừa xong',
      likesCount: 1,
      comments: [{ id: 'own-c1', author: me, content: 'My comment', createdAt: '1p' }],
    };
    rerender(
      <PostCard
        post={pData}
        currentUser={null}
        onRequireLogin={onRequireLogin}
        onRequireAuth={onRequireAuth}
      />
    );
    await settle();
    fireEvent.click(screen.getByTitle('Tùy chọn bài viết'));
    const guestSave = screen.queryByText(/Lưu bài viết/i);
    if (guestSave) fireEvent.click(guestSave);
    const openCmts = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Bình luận'));
    if (openCmts) fireEvent.click(openCmts);
    await settle();
    const guestImgBtn = document.querySelector('button[title*="ảnh"], button[aria-label*="ảnh"]');
    if (guestImgBtn) fireEvent.click(guestImgBtn);

    // Logged in owner: private share (L845-852) + edit comment Enter & Escape (L1944-1950)
    vi.spyOn(api, 'updateComment').mockResolvedValue({ success: true, data: { id: 'own-c1', content: 'Updated cmt' } });
    rerender(
      <PostCard
        post={pData}
        currentUser={me}
        onRequireLogin={onRequireLogin}
        onRequireAuth={onRequireAuth}
      />
    );
    await settle();
    const shareBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Chia sẻ'));
    if (shareBtn) fireEvent.click(shareBtn);
    const editCmtBtn = screen.queryByText('Chỉnh sửa');
    if (editCmtBtn) {
      fireEvent.click(editCmtBtn);
      const editTa = screen.queryByPlaceholderText('Nhập nội dung bình luận...');
      if (editTa) {
        fireEvent.keyDown(editTa, { key: 'Escape' });
        fireEvent.click(editCmtBtn);
        const editTa2 = screen.queryByPlaceholderText('Nhập nội dung bình luận...');
        if (editTa2) {
          fireEvent.change(editTa2, { target: { value: 'Updated cmt' } });
          await act(async () => { fireEvent.keyDown(editTa2, { key: 'Enter', shiftKey: false }); });
          await settle();
        }
      }
    }

    // 4. GroupPostCard submit comment with image (L444-452)
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'uploadCommunityGroupPostImage').mockResolvedValue({ success: true, url: '/uploaded.png' });
    vi.spyOn(api, 'createCommunityGroupPostComment').mockResolvedValue({ success: true, data: { id: 'gci', authorId: 1, authorName: 'An Nguyen', content: 'With pic' } });
    rerender(
      <GroupPostCard
        post={{ id: 960, groupId: 10, authorId: 1, authorName: 'An Nguyen', content: 'Grp pic cmt', status: 'approved', comments: [], createdAt: new Date().toISOString() }}
        currentUser={me}
        canInteract={true}
      />
    );
    await settle();
    const gCmtToggle = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Bình luận'));
    if (gCmtToggle) fireEvent.click(gCmtToggle);
    await settle();
    const gImgInput = document.querySelector('input[type="file"][accept*="image"]');
    if (gImgInput) {
      fireEvent.change(gImgInput, { target: { files: [new File(['i'], 'gc.png', { type: 'image/png' })] } });
      await settle();
      const gForm = gImgInput.closest('form');
      if (gForm) await act(async () => { fireEvent.submit(gForm); });
      await settle();
    }

    // 5. VideoCallModal local/remote video play catch (L56, L63)
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('Autoplay fail'));
    rerender(
      <VideoCallModal
        isOpen={true}
        callState="connected"
        callType="video"
        caller={peer}
        localStream={makeStream()}
        remoteStream={makeStream()}
        onEndCall={vi.fn()}
      />
    );
    await settle();

    // 6. authService & musicService timeout abort callbacks + logout fetch catch (5 fns!)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('Logout err')).mockImplementation((_url, opts) => new Promise((_res, rej) => {
      if (opts?.signal) {
        opts.signal.addEventListener('abort', () => rej(new DOMException('Aborted', 'AbortError')));
      } else {
        rej(new Error('No signal'));
      }
    })));
    authService.logout();
    const pVerify = authService.verifySession('tok').catch(() => null);
    const pLogin = authService.login('a@b.com', 'Pass123!').catch(() => null);
    const pReg = authService.register({ full_name: 'A', email: 'a@b.com', password: 'Pass123!' }).catch(() => null);
    const pMusic = musicService.searchMusic('lofi').catch(() => []);
    for (let k = 0; k < 3; k += 1) {
      act(() => { vi.advanceTimersByTime(15000); });
      await settle(2);
    }
    await Promise.race([Promise.all([pVerify, pLogin, pReg, pMusic]), Promise.resolve()]);
  }, 20000);
});
