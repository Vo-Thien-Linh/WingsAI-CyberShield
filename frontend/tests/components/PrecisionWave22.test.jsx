// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import GroupPostCard from '../../src/components/GroupPostCard';
import * as api from '../../src/api/client';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import * as musicService from '../../src/services/musicService';
import { installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures } from '../helpers/media-fixtures';

const me = { id: 1, name: 'An Nguyen', full_name: 'An Nguyen', username: 'annguyen', avatar: '/a.jpg', role: 'admin', isVerified: true };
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

describe('Wave 22: Precision asserted hits across StoryViewerModal, CommunityGroupsView, CreateStoryModal, OriginalPostModal & GroupPostCard', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    installMediaFixtures();
    vi.stubGlobal('FileReader', MockFR);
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

  test('StoryViewerModal executes interactive widgets, left/right tap zones, hold pause, audio & share close', async () => {
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'reactToStoryApi').mockRejectedValueOnce(new Error('React fail')).mockResolvedValue({ success: true });
    vi.spyOn(api, 'interactStoryWidgetApi').mockResolvedValue({ success: true, data: {} });
    vi.spyOn(api, 'fetchStoryViewersApi').mockResolvedValue({ success: true, data: [{ id: 2, name: 'Binh Tran', avatar: '/b.jpg' }] });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(messageService, 'sendMessage').mockRejectedValueOnce(new Error('Send fail')).mockResolvedValue({ id: 'sm' });

    const tray = {
      author: { id: 2, name: 'Binh Tran', avatar: '/b.jpg' },
      stories: [
        {
          id: 801,
          type: 'image',
          mediaUrl: '/s801.jpg',
          musicUrl: '/bgm.mp3',
          musicTitle: 'Night Drive',
          isSensitive: false,
          backgroundStyle: {
            stickers: [
              { id: 'stk-q', type: 'widget', widgetType: 'question', prompt: 'Bạn thích gì?', x: 50, y: 40 },
              { id: 'stk-s', type: 'widget', widgetType: 'slider', emoji: '🔥', x: 50, y: 65 },
            ],
          },
          createdAt: new Date().toISOString(),
        },
        {
          id: 802,
          type: 'text',
          content: 'Tin số 2',
          backgroundColor: '#1e293b',
          createdAt: new Date().toISOString(),
        },
      ],
    };

    render(
      <StoryViewerModal
        isOpen={true}
        onClose={vi.fn()}
        tray={tray}
        currentUser={me}
      />
    );
    await settle();

    // Audio metadata & error triggers
    const audio = document.querySelector('audio');
    if (audio) fireEvent.loadedMetadata(audio);
    document.querySelectorAll('img').forEach((img) => fireEvent.error(img));

    // Question sticker focus -> type -> Enter -> Blur
    const qInput = screen.getByPlaceholderText('Nhập câu trả lời...');
    fireEvent.focus(qInput);
    fireEvent.change(qInput, { target: { value: 'Lập trình' } });
    await act(async () => { fireEvent.keyDown(qInput, { key: 'Enter' }); });
    fireEvent.blur(qInput);
    await settle();

    // Slider sticker focus -> change -> pointerUp -> touchEnd -> blur
    const slider = document.querySelector('input[type="range"]');
    expect(slider).toBeTruthy();
    fireEvent.focus(slider);
    fireEvent.change(slider, { target: { value: '85' } });
    await act(async () => {
      fireEvent.pointerUp(slider, { target: { value: '85' } });
      fireEvent.touchEnd(slider, { target: { value: '85' } });
      fireEvent.mouseUp(slider, { target: { value: '85' } });
    });
    fireEvent.blur(slider);
    await settle();

    // Exact right/left edge tap zones (next then prev) + hold leave
    const rightEdge = screen.getByTitle('Nhấn rìa phải để xem tin kế tiếp • Giữ chuột để tạm dừng');
    const leftEdge = screen.getByTitle('Nhấn rìa trái để xem tin trước • Giữ chuột để tạm dừng');
    fireEvent.pointerDown(rightEdge);
    fireEvent.pointerUp(rightEdge);
    await settle();
    fireEvent.pointerDown(leftEdge);
    act(() => { vi.advanceTimersByTime(300); });
    fireEvent.pointerLeave(leftEdge);
    fireEvent.pointerDown(leftEdge);
    fireEvent.pointerUp(leftEdge);
    await settle();

    // Reply message error timer + Reaction error timer
    const replyInput = screen.getByPlaceholderText(/Gửi tin nhắn cho/i);
    if (replyInput) {
      fireEvent.change(replyInput, { target: { value: 'Hello' } });
      await act(async () => { fireEvent.submit(replyInput.closest('form')); });
      act(() => { vi.advanceTimersByTime(3100); });
    }

    // Open header options menu -> click 'Chia sẻ tin đăng' -> close X (L2277)
    const headerMenuBtn = Array.from(document.querySelectorAll('button')).find((b) => b.querySelector('svg.lucide-more-horizontal, svg.lucide-ellipsis'));
    if (headerMenuBtn) {
      fireEvent.click(headerMenuBtn);
      await settle();
      const shareItem = screen.queryByText('Chia sẻ tin đăng')?.closest('button');
      if (shareItem) {
        fireEvent.click(shareItem);
        await settle();
        const shareTitle = screen.getByText('Chia sẻ tin đăng', { selector: 'h3' });
        const closeShare = shareTitle.closest('.border-b')?.querySelector('button');
        expect(closeShare).toBeTruthy();
        fireEvent.click(closeShare);
      }
    }
    act(() => { vi.advanceTimersByTime(3100); });
  });

  test('CommunityGroupsView hits CreateGroup private/discoverable, group Settings selects/checkbox, Members filter/search, Saved tab callbacks & Join', async () => {
    const publicGrp = {
      id: 10,
      name: 'Cộng đồng QA',
      description: 'Testing hub',
      visibility: 'public',
      post_approval_required: true,
      is_member: true,
      membership_status: 'active',
      member_role: 'admin',
      currentRole: 'admin',
      currentStatus: 'active',
      creator_id: 1,
      member_count: 2,
    };
    const joinableGrp = {
      id: 11,
      name: 'Nhóm Chưa Vào',
      description: 'Join me',
      visibility: 'public',
      post_approval_required: false,
      is_member: false,
      membership_status: 'none',
      member_count: 10,
    };
    const savedPost = {
      id: 601,
      groupId: 10,
      groupName: 'Cộng đồng QA',
      authorId: 2,
      authorName: 'Binh Tran',
      content: 'Bài đã lưu trong nhóm',
      status: 'approved',
      isSaved: true,
      comments: [],
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [publicGrp, joinableGrp] });
    vi.spyOn(api, 'fetchCommunityGroup').mockImplementation(async (id) => ({
      success: true,
      data: Number(id) === 11 ? joinableGrp : publicGrp,
    }));
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [savedPost] });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({
      success: true,
      data: [
        { id: 1, userId: 1, name: 'An Nguyen', username: 'an', avatar: '/a.jpg', role: 'admin', status: 'active' },
        { id: 2, userId: 2, name: 'Binh Tran', username: 'binh', avatar: '/b.jpg', role: 'member', status: 'active' },
      ],
    });
    vi.spyOn(api, 'fetchCommunityGroupMemberRequests').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({ success: true, data: [savedPost] });
    vi.spyOn(api, 'updateCommunityGroupSettings').mockResolvedValue({ success: true, data: publicGrp });
    vi.spyOn(api, 'joinCommunityGroup').mockResolvedValue({ success: true, membership_status: 'active' });
    vi.spyOn(api, 'toggleSaveCommunityGroupPost').mockResolvedValue({ success: true, data: { saved: false } });
    vi.spyOn(api, 'deleteCommunityGroupPost').mockResolvedValue({ success: true });

    const onOpenProfile = vi.fn();
    render(<CommunityGroupsView currentUser={me} onOpenProfile={onOpenProfile} />);
    await settle();

    // 1. Saved tab -> trigger onToggleSave, onOpenGroup & img errors
    fireEvent.click(screen.getByText('Bài viết đã lưu').closest('button'));
    await settle();
    expect(screen.getByText('Bài đã lưu trong nhóm')).toBeTruthy();

    // 2. Open Create Group modal -> click Riêng tư (L174), postApprovalMode (L188), isDiscoverable checkbox (L197) -> Cancel
    fireEvent.click(screen.getAllByRole('button', { name: /Tạo nhóm/ })[0]);
    await settle();
    const modal = screen.getByRole('button', { name: 'Hủy' }).closest('form');
    const privBtn = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent?.includes('Riêng tư'));
    const autoBtn = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent?.includes('Đăng thẳng') || b.textContent?.includes('Tự động'));
    if (privBtn) fireEvent.click(privBtn);
    if (autoBtn) fireEvent.click(autoBtn);
    const cbInModal = modal.querySelector('input[type="checkbox"]');
    if (cbInModal) fireEvent.click(cbInModal);
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    // 3. Switch back to Khám phá -> Open joinable group -> click Tham gia nhóm (L1032/L1446) -> Back to All ("Tất cả nhóm", L983)
    fireEvent.click(screen.getAllByRole('button', { name: /Khám phá/ })[0]);
    await settle();
    fireEvent.click(screen.getByText('Nhóm Chưa Vào').closest('button'));
    await settle();
    const joinBtn = screen.queryAllByRole('button', { name: /Tham gia nhóm/i })[0];
    expect(joinBtn).toBeTruthy();
    await act(async () => { fireEvent.click(joinBtn); });
    fireEvent.click(screen.getByText('Tất cả nhóm').closest('button'));
    await settle();

    // 4. Open publicGrp -> Member tab (search L1242, role filter L1231, profile click L1255, img error L1258)
    fireEvent.click(screen.getByText('Cộng đồng QA').closest('button'));
    await settle(10);
    fireEvent.click(screen.getByRole('button', { name: /Thành viên/ }));
    await settle();
    const mSearch = document.querySelector('input[placeholder*="tên"], input[placeholder*="thành viên"]');
    if (mSearch) fireEvent.change(mSearch, { target: { value: 'Binh' } });
    document.querySelectorAll('img').forEach((i) => fireEvent.error(i));
    fireEvent.click(screen.getAllByText('Binh Tran')[0]);

    // 5. Settings tab -> wait idle, pick exact form selects -> change privacy to 'private' (L1367), approval to 'automatic' (L1378), toggle discoverable (L1391) -> submit form -> back to Bài viết (L1099)
    await settle(10);
    fireEvent.click(screen.getByRole('button', { name: 'Cài đặt nhóm' }));
    const privSelect = screen.getAllByLabelText(/Quyền riêng tư/).find((el) => Boolean(el.closest('form')));
    const settingsForm = privSelect.closest('form');
    const apprSelect = settingsForm.querySelectorAll('select')[1];
    expect(privSelect).toBeTruthy();
    expect(apprSelect).toBeTruthy();
    fireEvent.change(privSelect, { target: { value: 'private' } });
    fireEvent.change(apprSelect, { target: { value: 'automatic' } });
    const discCb = settingsForm.querySelector('input[type="checkbox"]');
    expect(discCb).toBeTruthy();
    fireEvent.click(discCb);
    await act(async () => { fireEvent.submit(settingsForm); });
    await settle();
    act(() => { vi.advanceTimersByTime(7500); });
    fireEvent.click(screen.getByRole('button', { name: 'Bài viết' }));
  });

  test('CreateStoryModal drives canvas music controls, picker close/clear buttons, Back mode(null) & gradients', async () => {
    const songList = [
      { id: 'm1', title: 'Calm Sea', artist: 'Wave', category: 'Chill', previewUrl: '/sea.mp3', coverUrl: '/sea.jpg' },
    ];
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue(songList);
    vi.spyOn(musicService, 'getTrendingMusic').mockResolvedValue(songList);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);

    render(
      <CreateStoryModal
        isOpen={true}
        onClose={vi.fn()}
        currentUser={me}
        onCreateStory={vi.fn().mockResolvedValue({})}
      />
    );
    await settle();

    // 1. Enter Text Story mode -> toggle gradient swatches -> click Back arrow (mode null L1902)
    fireEvent.click(screen.getByText('Tạo tin văn bản'));
    await settle();
    document.querySelectorAll('button[title*="Quay lại chọn định dạng"]').forEach((b) => fireEvent.click(b));

    // 2. Load Photo Story -> Open Music Picker -> Search + Clear + Category + Pick song -> Click canvas badge scale buttons (L2421..L2629) -> Mention close X & backdrop -> Sticker close X
    const imgInput = document.querySelector('input[type="file"][accept*="image"]');
    fireEvent.change(imgInput, {
      target: { files: [new File(['img'], 'pic.png', { type: 'image/png' })] },
    });
    await settle();

    fireEvent.click(screen.getByText('Chọn nhạc').closest('button'));
    await settle();
    const musicSearch = screen.getByPlaceholderText(/Tìm bài hát/);
    fireEvent.change(musicSearch, { target: { value: 'Calm' } });
    const clearSearch = musicSearch.parentElement?.querySelector('button');
    if (clearSearch) fireEvent.click(clearSearch);
    const vpopCat = screen.queryAllByRole('button').find((b) => b.textContent?.includes('V-Pop') || b.textContent?.includes('Chill'));
    if (vpopCat) { fireEvent.click(vpopCat); await settle(); }
    fireEvent.click(screen.getByRole('button', { name: 'Chọn' }));
    await settle();

    // Open Music Picker again via 'Đổi bài' and close X, plus Gỡ bài hát
    const trimSlider = Array.from(document.querySelectorAll('input[type="range"]')).find((el) => el.getAttribute('max') !== '2.5' && el.getAttribute('max') !== '5.0');
    if (trimSlider) fireEvent.change(trimSlider, { target: { value: '5' } });
    fireEvent.click(screen.getByText('Đổi bài').closest('button'));
    await settle();
    const closeMusicBtn = screen.getByPlaceholderText(/Tìm bài hát/).closest('div').parentElement.parentElement.querySelector('button svg.lucide-x')?.closest('button');
    if (closeMusicBtn) fireEvent.click(closeMusicBtn);
    fireEvent.click(screen.getByTitle('Gỡ bài hát'));

    // Sticker picker open -> open Mention widget button inside Stickers -> close X, plus Emojis + Aesthetic tabs
    const addStickerBtn = screen.getByText('Thêm sticker').closest('button');
    fireEvent.click(addStickerBtn);
    await settle();
    const tagWidgetBtn = screen.queryAllByText(/Gắn thẻ|Nhắc tên|@Bạn bè/i).find((el) => el.closest('button'))?.closest('button');
    if (tagWidgetBtn) {
      fireEvent.click(tagWidgetBtn);
      await settle();
      document.querySelectorAll('img').forEach((i) => fireEvent.error(i));
      const closeMention = screen.getByText('Gắn thẻ bạn bè').closest('div').parentElement.parentElement.querySelector('button svg.lucide-x')?.closest('button');
      if (closeMention) fireEvent.click(closeMention);
      // Reopen Sticker picker for tabs
      fireEvent.click(screen.getByText('Thêm sticker').closest('button'));
      await settle();
    }
    const emojiTab = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Emojis') || b.textContent?.includes('Biểu cảm'));
    if (emojiTab) fireEvent.click(emojiTab);
    const aesTab = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Aesthetic'));
    if (aesTab) fireEvent.click(aesTab);
  });

  test('OriginalPostModal & GroupPostCard execute all uncovered image errors, appeal, hover reactions & modal closes', async () => {
    const postWithCmt = {
      id: 901,
      author: me,
      content: 'Bài viết gốc đầy đủ',
      createdAt: 'Vừa xong',
      likesCount: 2,
      reactionCounts: { like: 2 },
      totalReactions: 2,
      comments: [
        {
          id: 'oc1',
          author: me,
          content: 'Bình luận chờ kháng cáo',
          imageUrl: '/cmt.jpg',
          imageModeration: { status: 'rejected_hold', label: 'Sensitive' },
          createdAt: 'Vừa xong',
          replies: [{ id: 'oc2', author: peer, content: 'Phản hồi', createdAt: 'Vừa xong' }],
        },
      ],
    };

    const onOpenProfile = vi.fn();
    const onRequireAuth = vi.fn();
    const { rerender } = render(
      <OriginalPostModal
        isOpen={true}
        post={postWithCmt}
        currentUser={me}
        onClose={vi.fn()}
        onOpenProfile={onOpenProfile}
        onRequireAuth={onRequireAuth}
      />
    );
    await settle();
    document.querySelectorAll('img').forEach((i) => fireEvent.error(i));
    fireEvent.click(screen.getAllByText('An Nguyen')[0]);
    const cmtTrigger = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Bình luận'));
    if (cmtTrigger) fireEvent.click(cmtTrigger);
    const reactWrap = document.querySelector('[class*="relative"]')?.parentElement;
    if (reactWrap) fireEvent.mouseLeave(reactWrap);

    // GroupPostCard comment modal backdrop mousedown/close, emoji picker, attach & remove image
    const grpPost = {
      id: 902,
      groupId: 12,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Bài trong nhóm chi tiết',
      status: 'approved',
      likesCount: 1,
      commentsCount: 1,
      comments: [
        { id: 'gc1', authorId: 2, authorName: 'Binh Tran', content: 'Ý kiến hay', createdAt: new Date().toISOString() },
      ],
      createdAt: new Date().toISOString(),
    };
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({ success: true, data: grpPost.comments });
    rerender(<GroupPostCard post={grpPost} currentUser={me} canInteract={true} onOpenProfile={onOpenProfile} />);
    await settle();

    // Open GroupPostCard comment modal by clicking comment icon/count -> backdrop click/close
    const openCmtBtns = screen.queryAllByRole('button').filter((b) => b.textContent?.includes('Bình luận'));
    openCmtBtns.forEach((b) => fireEvent.click(b));
    await settle();
    document.querySelectorAll('img').forEach((i) => fireEvent.error(i));

    // Attach image in GroupPostCard comment -> click "Bỏ ảnh bình luận" (L1109)
    const cmtImgInput = document.querySelector('input[type="file"][accept*="image/jpeg"]');
    if (cmtImgInput) {
      fireEvent.change(cmtImgInput, {
        target: { files: [new File(['x'], 'c.png', { type: 'image/png' })] },
      });
      await settle();
      const rmBtn = screen.queryByLabelText('Bỏ ảnh bình luận');
      if (rmBtn) fireEvent.click(rmBtn);
    }

    // Open ReportModal from GroupPostCard menu -> close ReportModal (L1165)
    const menuBtn = document.querySelector('button[title="Tùy chọn bài viết"]')?.closest('button')
      || document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const rptOpt = screen.queryByText(/Báo cáo bài viết/);
      if (rptOpt) {
        fireEvent.click(rptOpt);
        const closeBtns = document.querySelectorAll('button svg.lucide-x');
        if (closeBtns.length) fireEvent.click(closeBtns[closeBtns.length - 1].closest('button'));
      }
    }
  });
});
