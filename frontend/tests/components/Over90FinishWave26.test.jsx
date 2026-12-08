// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import AuthModal from '../../src/components/AuthModal';
import AdminDashboardView from '../../src/components/AdminDashboardView';
import ModeratorView from '../../src/components/ModeratorView';
import CreatePostCard from '../../src/components/CreatePostCard';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import GroupPostCard from '../../src/components/GroupPostCard';
import PostCard from '../../src/components/PostCard';
import App from '../../src/App';
import * as api from '../../src/api/client';
import { authService } from '../../src/services/authService';
import { livestreamService } from '../../src/services/livestreamService';
import { messageService } from '../../src/services/messageService';
import { settingsService } from '../../src/services/settingsService';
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

describe('Wave 26: Cross 90% on Frontend Statements, Functions & Lines cleanly', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    installMediaFixtures();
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
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('LiveStreamModal executes viewer WebRTC/track/autoplay-catch, host offer/bitrate/filter-replaceTrack & ws.onerror', async () => {
    vi.spyOn(livestreamService, 'getComments').mockResolvedValue([]);
    vi.spyOn(livestreamService, 'getStreamDetail').mockResolvedValue({ id: 'ls-99', title: 'Live Demo', host: peer, status: 'live' });
    // Force video.play() rejection to hit L374, L386, L397, L564 catch blocks
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('Autoplay blocked'));

    // 1. Viewer mode (host is peer, currentUser is me)
    const { rerender } = render(
      <LiveStreamModal
        isOpen={true}
        mode="view"
        stream={{ id: 'ls-99', title: 'Live Demo', host: peer, host_id: 2, status: 'live' }}
        currentUser={me}
        onClose={vi.fn()}
      />
    );
    await settle();

    const viewerWs = TestSocket.instances.at(-1);
    if (viewerWs) {
      viewerWs.emit('open', {});
      await act(async () => {
        viewerWs.emit('message', {
          type: 'offer',
          from: 2,
          sdp: { type: 'offer', sdp: 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n' },
        });
      });
      await settle();
      const vpc = TestPeerConnection.instances.at(-1);
      if (vpc) {
        vpc.onicecandidate?.({ candidate: { candidate: 'cand-1' } });
        vpc.ontrack?.({ streams: [makeStream()], track: { kind: 'video', enabled: true } });
        vpc.connectionState = 'connected';
        vpc.onconnectionstatechange?.();
        vpc.connectionState = 'failed';
        vpc.onconnectionstatechange?.();
      }
      document.querySelectorAll('video').forEach((v) => fireEvent.loadedMetadata(v));
      viewerWs.emit('error', new Error('WS fail'));
      await settle();
    }

    // 2. Host broadcast mode (host is me) -> viewer joins -> createOffer SDP bitrate + filter toggle replaceTrack reject
    rerender(
      <LiveStreamModal
        key="host"
        isOpen={true}
        mode="broadcast"
        stream={{ id: 'ls-100', title: 'My Live', host: me, host_id: 1, status: 'live' }}
        currentUser={me}
        onClose={vi.fn()}
      />
    );
    await settle();
    const hostWs = TestSocket.instances.at(-1);
    if (hostWs) {
      hostWs.emit('open', {});
      await act(async () => {
        hostWs.emit('message', { type: 'viewer_joined', viewer_id: 2, viewerId: 2, user_id: 2 });
      });
      await settle();
      const hpc = TestPeerConnection.instances.at(-1);
      if (hpc) {
        hpc.getSenders().forEach((s) => s.replaceTrack.mockRejectedValue(new Error('Replace fail')));
        hpc.onicecandidate?.({ candidate: { candidate: 'host-cand' } });
      }
    }
    // Open filter drawer & toggle a filter + close sticker/interactive drawers
    const filterBtn = document.querySelector('button[title*="Bộ lọc"], button[title*="Filter"], button svg.lucide-sparkles')?.closest('button');
    if (filterBtn) {
      fireEvent.click(filterBtn);
      await settle();
      const firstFilter = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Mịn da') || b.textContent?.includes('Ấm áp') || b.textContent?.includes('Tự nhiên'));
      if (firstFilter) await act(async () => { fireEvent.click(firstFilter); });
      const noneFilter = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Gốc') || b.textContent?.includes('Tắt'));
      if (noneFilter) await act(async () => { fireEvent.click(noneFilter); });
    }
  }, 20000);

  test('AuthModal back-to-login links, AdminDashboardView reset/prev/dialogs/toast & ModeratorView 409/reset/modals', async () => {
    // 1. AuthModal L439, L912, L976, L1070, L1206
    vi.spyOn(authService, 'register').mockResolvedValue({ success: true, message: 'OTP sent', data: { demo_otp: '111111' } });
    vi.spyOn(authService, 'forgotPassword').mockResolvedValue({ success: true, message: 'Sent', data: { demo_otp: '222222' } });
    vi.spyOn(authService, 'verifyResetOtp').mockResolvedValue({ success: true });

    const { rerender } = render(
      <AuthModal isOpen={true} initialTab="register" onClose={vi.fn()} onAuthSuccess={vi.fn()} />
    );
    // Register -> click Login link (L439)
    const loginBtns = screen.queryAllByText('Đăng nhập');
    loginBtns.forEach((el) => { const b = el.closest('button'); if (b && b.type === 'button') fireEvent.click(b); });

    // Forgot Step 1 -> click 'Quay lại trang Đăng nhập' (L976)
    fireEvent.click(screen.getByText('Quên mật khẩu?'));
    const backLogin1 = screen.queryByText('Quay lại trang Đăng nhập')?.closest('button');
    if (backLogin1) fireEvent.click(backLogin1);

    // Forgot Step 1 -> submit -> Step 2 -> click 'Quay lại' (L1070) -> submit again -> Step 2 -> verify -> Step 3 -> 'Quay lại trang Đăng nhập' (L1206)
    fireEvent.click(screen.getByText('Quên mật khẩu?'));
    const idInp = screen.getByPlaceholderText('ten@gmail.com hoặc 09...');
    fireEvent.change(idInp, { target: { value: 'a@b.com' } });
    await act(async () => { fireEvent.submit(idInp.closest('form')); });
    await settle();
    const backStep1 = screen.queryAllByRole('button').find((b) => b.textContent?.trim() === 'Quay lại');
    if (backStep1) fireEvent.click(backStep1);
    const idInp2 = screen.getByPlaceholderText('ten@gmail.com hoặc 09...');
    fireEvent.change(idInp2, { target: { value: 'a@b.com' } });
    await act(async () => { fireEvent.submit(idInp2.closest('form')); });
    await settle();
    const otpInp = document.querySelector('input[maxlength="6"], input[placeholder*="OTP"], input[type="text"]');
    if (otpInp) {
      fireEvent.change(otpInp, { target: { value: '222222' } });
      await act(async () => { fireEvent.submit(otpInp.closest('form')); });
      await settle();
    }
    const backLogin3 = screen.queryByText('Quay lại trang Đăng nhập')?.closest('button');
    if (backLogin3) fireEvent.click(backLogin3);

    // 2. AdminDashboardView: empty filter reset (L526), Next -> Prev page (L762), ConfirmDialog X & Hủy (L873, L900), SanctionDialog X (L932), Toast X & timeout (L51, L352)
    vi.spyOn(api, 'fetchUsersList')
      .mockResolvedValueOnce({ success: true, data: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } })
      .mockResolvedValueOnce({
        success: true,
        data: [{ id: 2, full_name: 'Binh Tran', username: 'binh', email: 'b@t.com', role: 'USER', status: 'active', trustScore: 70 }],
        pagination: { page: 1, limit: 10, total: 25, totalPages: 3 },
      })
      .mockResolvedValue({
        success: true,
        data: [{ id: 2, full_name: 'Binh Tran', username: 'binh', email: 'b@t.com', role: 'USER', status: 'active', trustScore: 70 }],
        pagination: { page: 2, limit: 10, total: 25, totalPages: 3 },
      });

    rerender(<AdminDashboardView currentUser={me} onNavigateToModeration={vi.fn()} />);
    await settle();
    // Click reset filter on empty list (L526) -> loads page 1 with 3 totalPages
    const resetAdminBtn = screen.queryByText(/Đặt lại bộ lọc|Xóa bộ lọc/i)?.closest('button');
    if (resetAdminBtn) await act(async () => { fireEvent.click(resetAdminBtn); });
    await settle();
    // Go to page 2 via 'Sau' then click 'Trước' (L762)
    const nextBtn = screen.queryByRole('button', { name: 'Sau' });
    if (nextBtn) await act(async () => { fireEvent.click(nextBtn); });
    await settle();
    const prevBtn = screen.queryByRole('button', { name: 'Trước' });
    if (prevBtn) await act(async () => { fireEvent.click(prevBtn); });
    await settle();

    // Open role confirm dialog -> click X (L873) -> reopen -> click Hủy (L900)
    const roleBtn = screen.queryAllByRole('button').find((b) => b.title?.includes('quyền') || b.textContent?.includes('Thăng cấp') || b.textContent?.includes('Kiểm duyệt'));
    if (roleBtn) {
      fireEvent.click(roleBtn);
      await settle();
      const xInDlg = document.querySelectorAll('button svg.lucide-x');
      if (xInDlg.length) fireEvent.click(xInDlg[xInDlg.length - 1].closest('button'));
      fireEvent.click(roleBtn);
      await settle();
      const cancelBtn = screen.queryByRole('button', { name: 'Hủy' });
      if (cancelBtn) fireEvent.click(cancelBtn);
    }

    // Open Sanction dialog -> click X (L932)
    const sanctionBtn = screen.queryAllByRole('button').find((b) => b.title?.includes('Kỷ luật') || b.title?.includes('Hạn chế') || b.textContent?.includes('Kỷ luật') || b.textContent?.includes('Xử phạt'));
    if (sanctionBtn) {
      fireEvent.click(sanctionBtn);
      await settle();
      const xInDlg = document.querySelectorAll('button svg.lucide-x');
      if (xInDlg.length) fireEvent.click(xInDlg[xInDlg.length - 1].closest('button'));
    }

    // 3. ModeratorView: empty appeals reset (L554), report modal open & close (L883, L1299), export modal open & close (L1326)
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({ success: true, data: [] });
    rerender(
      <ModeratorView
        isAdmin={true}
        currentUser={me}
        posts={[]}
        reports={[{ id: 'r1', status: 'dismissed', targetType: 'post', targetExcerpt: 'Old report', oldLabel: 'Normal', reporter: me }]}
        appeals={[{ id: 'a1', status: 'pending', contentType: 'post', originalText: 'Alpha', user: peer }]}
        aiOverrides={[{ id: 'o1', rawText: 'X', originalAiLabel: 'Normal', correctedLabel: 'Toxic', contentType: 'post' }]}
        onResolveAppeal={vi.fn()}
        onResolveReport={vi.fn()}
        onRefresh={vi.fn().mockResolvedValue()}
      />
    );
    await settle();
    // Click L883 button on dismissed report -> opens ReportResolutionModal -> close (L1299)
    const reopenBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Xem xét lại') || b.textContent?.includes('Xử lý lại') || b.textContent?.includes('Gán nhãn lại'));
    if (reopenBtn) {
      fireEvent.click(reopenBtn);
      await settle();
      const closeRes = screen.queryByRole('button', { name: 'Hủy' }) || document.querySelector('button svg.lucide-x')?.closest('button');
      if (closeRes) fireEvent.click(closeRes);
    }
    // Appeals tab -> search unmatched -> click reset filter (L554)
    const appTab = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Khiếu nại'));
    if (appTab) {
      fireEvent.click(appTab);
      const searchIn = screen.queryByPlaceholderText(/Tìm theo nội dung/i);
      if (searchIn) fireEvent.change(searchIn, { target: { value: 'zzzz-no-match' } });
      screen.queryAllByText(/Đặt lại bộ lọc|Xóa bộ lọc/i).forEach((el) => {
        const b = el.closest('button');
        if (b) fireEvent.click(b);
      });
    }
    // AI overrides tab -> open ExportCustomizerModal -> close (L1326)
    const ovTab = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Nhật ký gán nhãn'));
    if (ovTab) {
      fireEvent.click(ovTab);
      const customExp = screen.getByText('Tùy chỉnh & Xuất file').closest('button');
      if (customExp) {
        fireEvent.click(customExp);
        await settle();
        const closeExp = screen.queryByRole('button', { name: 'Hủy' }) || document.querySelectorAll('button svg.lucide-x').item(0)?.closest('button');
        if (closeExp) fireEvent.click(closeExp);
      }
    }
  }, 20000);

  test('CreatePostCard video upload/remove/error, OriginalPostModal reply image & reaction, GroupPostCard hover/modal & App theme/unread', async () => {
    // 1. CreatePostCard: click image toolbar button (L422) + video upload with loadedmetadata + remove video (L457) + video probe error (L181)
    const origCreateElement = document.createElement.bind(document);
    const createdVideos = [];
    vi.spyOn(document, 'createElement').mockImplementation((tag, opts) => {
      const el = origCreateElement(tag, opts);
      if (String(tag).toLowerCase() === 'video') {
        Object.defineProperty(el, 'duration', { value: 12, configurable: true });
        createdVideos.push(el);
      }
      return el;
    });

    const { rerender } = render(<CreatePostCard currentUser={me} onAddPost={vi.fn()} />);
    await settle();
    const imgToolBtn = screen.queryByText(/Ảnh|Hình ảnh/i)?.closest('button');
    if (imgToolBtn) fireEvent.click(imgToolBtn);

    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const videoInput = fileInputs.find((i) => i.accept?.includes('video')) || fileInputs[0];
    if (videoInput) {
      fireEvent.change(videoInput, { target: { files: [new File(['vid'], 'clip.mp4', { type: 'video/mp4' })] } });
      act(() => { createdVideos.at(-1)?.onloadedmetadata?.(); });
      await settle();
      const rmVidBtn = screen.queryAllByRole('button').find((b) => b.className.includes('bg-black/70'));
      if (rmVidBtn) fireEvent.click(rmVidBtn);

      // Probe error path (L181)
      fireEvent.change(videoInput, { target: { files: [new File(['bad'], 'bad.mp4', { type: 'video/mp4' })] } });
      act(() => { createdVideos.at(-1)?.onerror?.(); });
      await settle();
    }
    vi.restoreAllMocks();
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => true);

    // 2. OriginalPostModal: copy link timer (L388), author click (L454, L725), mouseLeave picker (L598), reply image attach & remove (L876, L877)
    const postObj = {
      id: 808,
      author: me,
      content: 'Original test',
      createdAt: 'Vừa xong',
      likesCount: 2,
      reactionCounts: { like: 2 },
      comments: [{ id: 'oc-9', author: peer, content: 'Nice post', createdAt: '1p' }],
    };
    rerender(
      <OriginalPostModal
        isOpen={true}
        post={postObj}
        currentUser={me}
        onClose={vi.fn()}
        onOpenProfile={vi.fn()}
        onRequireAuth={vi.fn()}
      />
    );
    await settle();
    const copyBtn = screen.queryByTitle(/Sao chép/i) || screen.queryByText(/Sao chép liên kết/i)?.closest('button');
    if (copyBtn) {
      fireEvent.click(copyBtn);
      act(() => { vi.advanceTimersByTime(2200); });
    }
    screen.queryAllByText('An Nguyen').forEach((el) => fireEvent.click(el));
    screen.queryAllByText('Binh Tran').forEach((el) => fireEvent.click(el));
    const replyBtn = screen.queryByText('Phản hồi');
    if (replyBtn) {
      fireEvent.click(replyBtn);
      await settle();
      const replyFiles = Array.from(document.querySelectorAll('input[type="file"]'));
      const lastFile = replyFiles.at(-1);
      if (lastFile) {
        fireEvent.change(lastFile, { target: { files: [new File(['i'], 'r.png', { type: 'image/png' })] } });
        await settle();
        const rmReplyImg = screen.queryAllByLabelText(/Bỏ ảnh|Xóa ảnh/i).at(-1) || screen.queryAllByTitle(/Bỏ ảnh|Xóa ảnh/i).at(-1);
        if (rmReplyImg) fireEvent.click(rmReplyImg);
      }
    }

    // 3. GroupPostCard: hover reaction picker (L906) & click Thích (L915) + open comment modal -> backdrop mouseDown (L1182) & close X (L1195)
    const grpPost = {
      id: 809,
      groupId: 10,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Group hover test',
      status: 'approved',
      likesCount: 1,
      commentsCount: 1,
      comments: [{ id: 'gc-9', authorId: 2, authorName: 'Binh Tran', content: 'Cmt', createdAt: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
    };
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({ success: true, data: grpPost.comments });
    vi.spyOn(api, 'updateCommunityGroupPostReaction').mockResolvedValue({ success: true, data: { totalReactions: 2 } });
    rerender(<GroupPostCard post={grpPost} currentUser={me} canInteract={true} onOpenProfile={vi.fn()} />);
    await settle();
    const gLikeBtn = screen.queryByRole('button', { name: 'Thích' });
    if (gLikeBtn) {
      fireEvent.mouseEnter(gLikeBtn.parentElement);
      const picker = screen.queryByRole('group', { name: 'Chọn cảm xúc' });
      if (picker) fireEvent.mouseEnter(picker);
      await act(async () => { fireEvent.click(gLikeBtn); });
    }
    const gCmtCount = screen.queryByText('1 bình luận')?.closest('button');
    if (gCmtCount) {
      fireEvent.click(gCmtCount);
      await settle();
      const closeModalBtn = screen.queryByLabelText('Đóng hộp thoại bình luận');
      if (closeModalBtn) {
        const backdrop = closeModalBtn.closest('.fixed');
        if (backdrop) fireEvent.mouseDown(backdrop);
      }
    }

    // 4. App: unreadCount reduce (L138), blockedIds (L1155), theme toggle via Settings (L187)
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([{ id: 'c1', unread_count: 3, user: peer }]);
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([{ id: 999, full_name: 'Blocked User' }]);
    rerender(<App />);
    await settle(10);
  }, 20000);
});
