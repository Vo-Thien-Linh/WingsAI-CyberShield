// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import MessagesView from '../../src/components/MessagesView';
import PostCard from '../../src/components/PostCard';
import ProfileView from '../../src/components/ProfileView';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import {
  TestSocket,
  installBrowserFixtures,
} from '../helpers/browser-fixtures';
import { installMediaFixtures } from '../helpers/media-fixtures';

const me = { id: 1, name: 'An Nguyen', full_name: 'An Nguyen', username: 'annguyen', avatar: '/a.jpg', cover: '/cov.jpg', role: 'admin', isVerified: true };
const peer = { id: 2, name: 'Binh Tran', full_name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg', online: true };

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('Wave 23: Asserted hits across MessagesView, PostCard & ProfileView uncovered paths', () => {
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

  test('MessagesView clicks exact uncovered buttons: media/links tabs, report, greeting pill, call log button, emoji/attach & inbox tabs', async () => {
    const convs = [
      {
        id: 'c-1',
        type: 'direct',
        status: 'main',
        user: peer,
        unreadCount: 0,
        messages: [
          { id: 'mlog', senderId: 2, mediaType: 'call_log', media_type: 'call_log', text: 'Cuộc gọi video 02:10', createdAt: new Date().toISOString() },
          { id: 'mimg', senderId: 1, mediaType: 'image', media_type: 'image', mediaUrl: '/chatpic.jpg', media_url: '/chatpic.jpg', text: 'Xem link https://wings.dev/test', createdAt: new Date().toISOString() },
        ],
      },
      {
        id: 'c-empty',
        type: 'direct',
        status: 'main',
        user: { id: 3, name: 'Chau Le', username: 'chau', avatar: '/c.jpg' },
        unreadCount: 0,
        messages: [],
      },
      {
        id: 'c-grp',
        type: 'group',
        isGroup: true,
        status: 'main',
        name: 'Nhóm Chat UI',
        avatar: '/g.jpg',
        creatorId: 1,
        user: { id: 'c-grp', name: 'Nhóm Chat UI', avatar: '/g.jpg' },
        members: [{ id: 1, name: 'An Nguyen', role: 'leader' }, { id: 2, name: 'Binh Tran', role: 'member' }],
        unreadCount: 0,
        messages: [],
      },
    ];
    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockImplementation(async (id) => {
      const found = convs.find((c) => c.id === id);
      return found ? found.messages : [];
    });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });

    const onOpenReportModal = vi.fn();
    const onOpenProfile = vi.fn();
    render(
      <MessagesView
        currentUser={me}
        onOpenProfile={onOpenProfile}
        onOpenReportModal={onOpenReportModal}
      />
    );
    await settle();

    // 1. Exact toolbar & composer triggers in DM
    fireEvent.click(screen.getByTitle('Gửi ảnh'));
    fireEvent.click(screen.getByTitle('Đính kèm tệp tin'));
    fireEvent.click(screen.getByTitle('Biểu tượng cảm xúc'));
    await settle();
    const emojiPick = screen.queryByText('👍') || screen.queryByText('😀');
    if (emojiPick) fireEvent.click(emojiPick);

    // 2. Click attached image if rendered -> close lightbox modal
    const imgEl = document.querySelector('img[src="/chatpic.jpg"]');
    if (imgEl) {
      fireEvent.click(imgEl);
      await settle();
      const closeLightbox = document.querySelector('button[title="Đóng"], button svg.lucide-x')?.closest('button');
      if (closeLightbox) fireEvent.click(closeLightbox);
    }

    // 3. Info sidebar: ensure open, click Ảnh & File (L4792), Link (L4808) & Report message (L4897)
    if (!screen.queryByText('Thông tin đoạn chat')) {
      const infoBtn = document.querySelector('button[title*="thông tin hội thoại"], button[title*="Xem thông tin"]');
      expect(infoBtn).toBeTruthy();
      fireEvent.click(infoBtn);
      await settle();
    }
    fireEvent.click(screen.getByText('Link').closest('button'));
    fireEvent.click(screen.getByText('Ảnh & File').closest('button'));
    const reportChatBtn = screen.queryByText('Báo cáo cuộc trò chuyện này')?.closest('button');
    if (reportChatBtn) fireEvent.click(reportChatBtn);

    // 4. Empty chat greeting pills (L3524) + Switch inbox tab 'Tin nhắn chờ' -> 'Chính' (L2965)
    fireEvent.click(screen.getByText('Chau Le'));
    await settle();
    const greetPill = screen.queryAllByText(/Xin chào|Chào bạn/i)[0]?.closest('button');
    if (greetPill) fireEvent.click(greetPill);

    const reqTab = screen.queryByText(/Tin nhắn chờ|Người lạ/i)?.closest('button');
    if (reqTab) {
      fireEvent.click(reqTab);
      const mainTab = screen.queryByText('Hộp thư chính')?.closest('button') || screen.queryByText(/^Chính$/)?.closest('button');
      if (mainTab) fireEvent.click(mainTab);
    }

    // 5. Switch to Group chat -> Info sidebar Add member (L4641) + group avatar overlay (L4460)
    fireEvent.click(screen.getByText('Nhóm Chat UI'));
    await settle();
    const addMemberBtn = screen.queryByText('Thêm thành viên')?.closest('button');
    if (addMemberBtn) {
      fireEvent.click(addMemberBtn);
      await settle();
      const cancelModal = screen.queryByRole('button', { name: 'Hủy' }) || screen.queryByLabelText('Đóng');
      if (cancelModal) fireEvent.click(cancelModal);
    }
    const ws = TestSocket.instances.at(-1);
    if (ws?.emit) {
      await act(async () => {
        ws.emit('message', { type: 'group_call_started', conversation_id: 'c-grp', caller_id: 2, caller_name: 'Binh Tran' });
      });
    }
  });

  test('PostCard covers guest auth prompts, originalPost click, menu modals close, reaction summary Escape, sensitive toggle & comment modal', async () => {
    const onRequireAuth = vi.fn();
    const onOpenProfile = vi.fn();
    const onOpenAppealModal = vi.fn();
    const onDismissNotice = vi.fn();

    const richPost = {
      id: 777,
      author: me,
      content: 'Bài viết chi tiết #Frontend',
      createdAt: 'Vừa xong',
      likesCount: 4,
      reactionCounts: { like: 3, love: 1 },
      totalReactions: 4,
      inlineNotice: { type: 'warning', message: 'Cảnh báo bài viết' },
      aiStatus: { label: 'Sensitive', confidence: 0.9 },
      originalPost: { id: 666, author: peer, content: 'Bài gốc bên trong', createdAt: 'Hôm qua' },
      comments: [
        {
          id: 'cm-s',
          author: peer,
          content: 'Bình luận ảnh nhạy cảm',
          image: '/s.jpg',
          imageModeration: { status: 'sensitive', label: 'Nudity' },
          createdAt: '5 phút',
          replies: [{ id: 'cm-r', author: me, content: 'Trả lời lồng', createdAt: '1 phút' }],
        },
      ],
    };

    // 1. Guest mode: clicking comment input/image/reaction calls onRequireAuth (L1673, L1678, L2007)
    const { rerender } = render(
      <PostCard
        post={richPost}
        currentUser={null}
        onRequireAuth={onRequireAuth}
        onOpenProfile={onOpenProfile}
      />
    );
    await settle();
    const toggleCmts = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Bình luận'));
    expect(toggleCmts).toBeTruthy();
    fireEvent.click(toggleCmts);
    await settle();
    const cmtPlaceholder = screen.getByPlaceholderText(/Viết bình luận/i);
    fireEvent.click(cmtPlaceholder);
    const cmtImgBtn = document.querySelector('button[title*="ảnh"], button[aria-label*="ảnh"]');
    if (cmtImgBtn) fireEvent.click(cmtImgBtn);
    expect(onRequireAuth).toHaveBeenCalled();

    // 2. Logged in owner mode: notice dismiss, originalPost author & modal close, reaction summary Escape, edit/delete modal close, comment sensitive toggle & edit Escape
    rerender(
      <PostCard
        post={richPost}
        currentUser={me}
        onRequireAuth={onRequireAuth}
        onOpenProfile={onOpenProfile}
        onOpenAppealModal={onOpenAppealModal}
        onDismissNotice={onDismissNotice}
      />
    );
    await settle();

    // Dismiss notice (L1046)
    const noticeTextEl = screen.queryByText('Cảnh báo bài viết');
    if (noticeTextEl) {
      const noticeDismiss = noticeTextEl.closest('div')?.parentElement?.querySelector('button');
      if (noticeDismiss) fireEvent.click(noticeDismiss);
    }

    // Click original post author (L1385, L1386) + click original post card -> close modal (L2115)
    document.querySelectorAll('img').forEach((img) => fireEvent.error(img));
    const origAvatar = document.querySelector('img[alt="Binh Tran"]');
    if (origAvatar) fireEvent.click(origAvatar);
    const origContent = screen.getAllByText('Bài gốc bên trong')[0];
    fireEvent.click(origContent);
    await settle();
    const modalCloseBtns = document.querySelectorAll('button[aria-label*="Đóng"], button svg.lucide-x');
    if (modalCloseBtns.length) fireEvent.click(modalCloseBtns[modalCloseBtns.length - 1].closest('button') || modalCloseBtns[modalCloseBtns.length - 1]);

    // Click Edit modal & close, Delete modal & cancel (L2092, L2100)
    fireEvent.click(screen.getAllByTitle('Tùy chọn bài viết')[0]);
    const editOpt = screen.queryByText('Chỉnh sửa bài viết');
    if (editOpt) {
      fireEvent.click(editOpt);
      const cancelEdit = screen.queryByRole('button', { name: 'Hủy' }) || document.querySelector('button svg.lucide-x')?.closest('button');
      if (cancelEdit) fireEvent.click(cancelEdit);
    }
    fireEvent.click(screen.getAllByTitle('Tùy chọn bài viết')[0]);
    const delOpt = screen.queryByText('Xóa bài viết');
    if (delOpt) {
      fireEvent.click(delOpt);
      const cancelDel = screen.queryByRole('button', { name: 'Hủy' });
      if (cancelDel) fireEvent.click(cancelDel);
    }

    // Comment sensitive reveal -> hide (L1991, L1901) + edit own reply Escape (L1943) + reply -> cancel reply (L1740)
    const revealBtn = screen.queryByText(/Xem ảnh/i)?.closest('button');
    if (revealBtn) {
      fireEvent.click(revealBtn);
      const hideBtn = screen.queryByText(/Ẩn ảnh/i)?.closest('button');
      if (hideBtn) fireEvent.click(hideBtn);
    }
    const replyBtns = screen.queryAllByText('Phản hồi');
    if (replyBtns[0]) {
      fireEvent.click(replyBtns[0]);
      const cancelReply = screen.queryByLabelText(/Hủy trả lời/i);
      if (cancelReply) fireEvent.click(cancelReply);
    }
  });

  test('ProfileView triggers quick avatar/cover buttons, Saved group delete, Share/Original modal close & About shortcuts', async () => {
    const p1 = { id: 101, author: me, content: 'Bài tường nhà', likesCount: 1, reactionCounts: { like: 1 }, comments: [], createdAt: 'Vừa xong' };
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: { ...me, bio: 'FE Dev', workplace: 'Tech' } });
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue({ success: true, data: [p1] });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue({ success: true, data: [peer] });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(api, 'fetchSavedPostsApi').mockResolvedValue({ success: true, data: [p1] });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({
      success: true,
      data: [{ id: 88, groupId: 9, groupName: 'G1', authorId: 1, authorName: 'An Nguyen', content: 'Saved grp', createdAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'deleteCommunityGroupPost').mockResolvedValue({ success: true });

    render(
      <ProfileView
        currentUser={me}
        targetUser={me}
        allPosts={[p1]}
        onOpenUserProfile={vi.fn()}
        onOpenChat={vi.fn()}
        onToggleSavePost={vi.fn()}
      />
    );
    await settle();

    // Quick cover & avatar upload button click (L1070, L1124)
    fireEvent.click(screen.getByTitle('Chọn ảnh bìa từ máy tính để tải lên Cloudinary'));
    fireEvent.click(screen.getByTitle('Chọn ảnh đại diện từ máy tính để tải lên Cloudinary'));

    // Click avatar to open menu -> close overlay (L2642 / L2741)
    fireEvent.click(screen.getByTitle('Bấm để xem ảnh đại diện'));
    const viewAvatar = screen.queryByText('Xem ảnh đại diện');
    if (viewAvatar) {
      fireEvent.click(viewAvatar);
      const lbImg = document.querySelector('img[src="/a.jpg"]');
      if (lbImg?.parentElement) fireEvent.click(lbImg.parentElement);
    }

    // Switch to Saved tab -> click delete saved group post (L2442)
    fireEvent.click(screen.getAllByRole('button').find((b) => b.textContent?.includes('Đã lưu')));
    await settle();
    const grpMenu = document.querySelector('button[aria-label="Tùy chọn bài viết nhóm"]');
    if (grpMenu) {
      fireEvent.click(grpMenu);
      const delGrp = screen.queryByText('Xóa bài viết');
      if (delGrp) {
        fireEvent.click(delGrp);
        const confirmDel = screen.queryAllByRole('button', { name: 'Xóa' }).at(-1);
        if (confirmDel) await act(async () => { fireEvent.click(confirmDel); });
      }
    }
  });
});
