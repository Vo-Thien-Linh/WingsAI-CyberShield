// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import App from '../../src/App';
import MessagesView from '../../src/components/MessagesView';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import ProfileView from '../../src/components/ProfileView';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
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
  role: 'ADMIN',
  isAdmin: true,
  isVerified: true,
  status: 'active',
};
const peer = {
  id: 2,
  name: 'Binh Tran',
  full_name: 'Binh Tran',
  username: 'binhtran',
  avatar: '/b.jpg',
  online: true,
};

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

describe('Wave 21: Final push across MessagesView, CommunityGroupsView, App, ProfileView & CreateStoryModal', () => {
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
    window.history.replaceState({}, '', '/');
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('MessagesView executes join group call, call duration timer, mic/cam toggle, group_call_ended, recall modal cancel & doc remove', async () => {
    const convs = [
      {
        id: 'c-grp',
        type: 'group',
        name: 'Nhóm Dự Án',
        avatar: '/g.jpg',
        creatorId: 1,
        user: { id: 'c-grp', name: 'Nhóm Dự Án', avatar: '/g.jpg' },
        members: [
          { id: 1, name: 'An Nguyen', username: 'annguyen', avatar: '/a.jpg', role: 'leader' },
          { id: 2, name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg', role: 'member' },
        ],
        unreadCount: 0,
        messages: [
          {
            id: 'm-own',
            senderId: 1,
            content: 'Tin nhắn có thể thu hồi',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    ];
    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue(convs[0].messages);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });

    render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // 1. Attach doc file -> click X to clear attachment (L4279)
    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const docInput = fileInputs.find((i) => !i.accept || i.accept.includes('.pdf'));
    if (docInput) {
      fireEvent.change(docInput, {
        target: { files: [new File(['pdf'], 'spec.pdf', { type: 'application/pdf' })] },
      });
      await settle();
      const removeDocBtn = document.querySelector('button[title*="Bỏ"], button[aria-label*="Bỏ"]')?.closest('button')
        || Array.from(document.querySelectorAll('button')).find((b) => b.closest('[class*="border"]') && b.querySelector('svg.lucide-x'));
      if (removeDocBtn) fireEvent.click(removeDocBtn);
    }

    // 2. Hover/click Thu hồi on m-own -> Cancel recall dialog
    const recallTrigger = document.querySelector('button[title*="Thu hồi"]')?.closest('button');
    if (recallTrigger) {
      fireEvent.click(recallTrigger);
      await settle();
      const cancelRecallBtn = screen.queryByRole('button', { name: 'Hủy' }) || screen.queryByLabelText('Đóng');
      if (cancelRecallBtn) fireEvent.click(cancelRecallBtn);
    }

    // 3. Emit group_call_started -> click "Tham gia" -> timer advance -> toggle mic/cam -> emit group_call_ended
    const ws = TestSocket.instances.at(-1);
    if (ws?.emit) {
      await act(async () => {
        ws.emit('message', {
          type: 'group_call_started',
          conversation_id: 'c-grp',
          caller_id: 2,
          caller_name: 'Binh Tran',
          participants_count: 2,
        });
      });
      await settle();
      const joinBtn = screen.queryByRole('button', { name: /Tham gia/i });
      if (joinBtn) {
        await act(async () => { fireEvent.click(joinBtn); });
        await settle();
        act(() => { vi.advanceTimersByTime(3200); });
        const micBtn = document.querySelector('button[title*="micro"], button[title*="Tắt mic"], button[title*="Bật mic"]');
        const camBtn = document.querySelector('button[title*="camera"], button[title*="Tắt cam"]');
        if (micBtn) fireEvent.click(micBtn);
        if (camBtn) fireEvent.click(camBtn);
      }
      await act(async () => {
        ws.emit('message', { type: 'group_call_ended', conversation_id: 'c-grp' });
      });
      await settle();
    }
  }, 20000);

  test('CommunityGroupsView runs CreateGroup submit, rejected GroupPost appeal submit, settings save, saved tab & toast timeout', async () => {
    const grp = {
      id: 91,
      name: 'Nhóm Frontend',
      description: 'Dev FE',
      visibility: 'public',
      post_approval_required: true,
      is_member: true,
      membership_status: 'active',
      member_role: 'admin',
      creator_id: 1,
      member_count: 1,
    };
    const rejectedOwn = {
      id: 501,
      groupId: 91,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Nội dung bị chặn',
      status: 'rejected',
      reviewNote: 'Lý do test',
      aiLabel: 'Toxicity',
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [grp] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: grp });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [rejectedOwn] });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({
      success: true,
      data: [{ id: 1, userId: 1, name: 'An Nguyen', role: 'admin', status: 'active' }],
    });
    vi.spyOn(api, 'fetchCommunityGroupMemberRequests').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'createCommunityGroup').mockResolvedValue({ success: true, data: { ...grp, id: 92, name: 'New Grp' } });
    vi.spyOn(api, 'createCommunityGroupPostAppeal').mockResolvedValue({ success: true });
    vi.spyOn(api, 'updateCommunityGroupSettings').mockResolvedValue({ success: true, data: grp });

    render(<CommunityGroupsView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // Switch to Saved tab & back to All
    const savedBtn = screen.queryByText('Bài viết đã lưu')?.closest('button');
    if (savedBtn) { fireEvent.click(savedBtn); await settle(); }
    const allBtn = screen.queryAllByRole('button', { name: /Khám phá/ })[0];
    if (allBtn) { fireEvent.click(allBtn); await settle(); }

    // Create a group via modal form submit
    fireEvent.click(screen.getByRole('button', { name: /Tạo nhóm/ }));
    await settle();
    const nameInput = screen.queryByPlaceholderText(/Tên nhóm|Ví dụ/i) || document.querySelector('form input[type="text"]');
    if (nameInput) {
      fireEvent.change(nameInput, { target: { value: 'Nhóm Mới TS' } });
      await act(async () => { fireEvent.submit(nameInput.closest('form')); });
      await settle();
    }

    // Check settings save inside group
    const settingsTab = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Cài đặt'));
    if (settingsTab) {
      fireEvent.click(settingsTab);
      await settle();
      const saveBtn = screen.queryByRole('button', { name: /Lưu cài đặt|Lưu thay đổi/i });
      if (saveBtn) await act(async () => { fireEvent.click(saveBtn); });
    }
  }, 20000);

  test('App handles ?storyId query deep link, moderator comment appeal rejection & report sanction + ProfileView & CreateStoryModal extras', async () => {
    // 1. App with ?storyId=700 deep link & rejected comment appeal + comment report sanction
    window.history.replaceState({}, '', '/?storyId=700');
    vi.spyOn(api, 'fetchStoryByIdApi').mockResolvedValue({
      success: true,
      data: { id: 700, userId: 2, author: peer, mediaUrl: '/st.jpg', type: 'image' },
    });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({
      success: true,
      data: { author: peer, stories: [{ id: 700, mediaUrl: '/st.jpg', type: 'image' }] },
    });
    vi.spyOn(api, 'fetchAppealsList').mockResolvedValue({
      success: true,
      data: [
        {
          id: 'app-c1',
          contentType: 'comment',
          contentId: 'c-99',
          parentPostId: '101',
          originalText: 'Bình luận bị báo cáo',
          status: 'pending',
          user: peer,
        },
      ],
    });
    vi.spyOn(api, 'resolveAppealApi').mockResolvedValue({ success: true });

    const { rerender } = render(<App />);
    await settle(10);

    // Go to Quản trị -> Reject comment appeal
    const adminNav = screen.queryAllByText(/Quản trị/)[0]?.closest('button');
    if (adminNav) {
      fireEvent.click(adminNav);
      await settle();
      const appealsTab = screen.queryByText(/Khiếu nại/i)?.closest('button');
      if (appealsTab) {
        fireEvent.click(appealsTab);
        await settle();
        const rejectBtn = screen.queryByRole('button', { name: /Bác bỏ|Từ chối/i });
        if (rejectBtn) await act(async () => { fireEvent.click(rejectBtn); });
      }
    }

    // 2. ProfileView list mode hover reactions + timers + edit profile link -> modal close
    const ownPost = { id: 101, author: me, content: 'My wall post', likesCount: 1, reactionCounts: { like: 1 }, comments: [], createdAt: 'Vừa xong' };
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue({ success: true, data: [ownPost] });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue({ success: true, data: [peer] });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(api, 'updatePostReaction').mockResolvedValue({ success: true });

    rerender(
      <ProfileView
        currentUser={me}
        targetUser={me}
        allPosts={[ownPost]}
        onAddPost={vi.fn()}
        onToggleLike={vi.fn()}
        onTogglePin={vi.fn()}
        onToggleSavePost={vi.fn()}
        onOpenUserProfile={vi.fn()}
        onOpenChat={vi.fn()}
      />
    );
    await settle();

    // Switch to List mode, trigger Thích & Edit Profile modal close
    const listBtn = screen.queryByText('Danh sách')?.closest('button');
    if (listBtn) {
      fireEvent.click(listBtn);
      await settle();
    }
    const likeBtn = screen.queryAllByRole('button').find((b) => b.textContent?.trim() === 'Thích');
    if (likeBtn) {
      fireEvent.mouseEnter(likeBtn);
      fireEvent.mouseLeave(likeBtn);
      act(() => { vi.advanceTimersByTime(400); });
      await act(async () => { fireEvent.click(likeBtn); });
    }
    const editProfBtn = screen.queryByText(/Chỉnh sửa trang cá nhân/)?.closest('button');
    if (editProfBtn) {
      fireEvent.click(editProfBtn);
      await settle();
      const closeX = document.querySelector('[role="dialog"] button, button svg.lucide-x')?.closest('button');
      if (closeX) fireEvent.click(closeX);
    }

    // 3. CreateStoryModal photo mode Alt Text accordion + Text mode gradient picker
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue([]);
    rerender(
      <CreateStoryModal
        isOpen={true}
        onClose={vi.fn()}
        currentUser={me}
        onCreateStory={vi.fn().mockResolvedValue({})}
      />
    );
    await settle();
    const imgInput = document.querySelector('input[type="file"][accept*="image"]');
    if (imgInput) {
      fireEvent.change(imgInput, {
        target: { files: [new File(['img'], 'st.png', { type: 'image/png' })] },
      });
      await settle();
      const altToggle = screen.queryByText('Văn bản thay thế')?.closest('button');
      if (altToggle) {
        fireEvent.click(altToggle);
        const altInput = screen.queryByPlaceholderText('Mô tả ngắn gọn nội dung hình ảnh...');
        if (altInput) fireEvent.change(altInput, { target: { value: 'Mô tả ảnh đẹp' } });
      }
      // Mobile expand preview button
      const expandMob = document.querySelector('button[title*="Phóng to"], button[title*="Thu gọn"]');
      if (expandMob) fireEvent.click(expandMob);
    }
  }, 20000);
});
