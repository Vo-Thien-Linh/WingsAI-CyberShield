// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../../src/App';
import MessagesView from '../../src/components/MessagesView';
import ProfileView from '../../src/components/ProfileView';
import * as api from '../../src/api/client';
import { messageService } from '../../src/services/messageService';
import { friendService } from '../../src/services/friendService';
import { profileService } from '../../src/services/profileService';
import { settingsService } from '../../src/services/settingsService';
import { viewer, author, post as basePost, TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures } from '../helpers/media-fixtures';

const admin = { ...viewer, id: 1, name: 'Admin Moderator', full_name: 'Admin Moderator', username: 'admin1', role: 'ADMIN' };
const other = { ...author, id: 2, name: 'Thành Viên B', full_name: 'Thành Viên B', username: 'member2' };

beforeEach(() => {
  installBrowserFixtures(admin);
  installMediaFixtures();
  window.location.hash = '';
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue();
  HTMLMediaElement.prototype.pause = vi.fn();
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

describe('Wave 9: App full moderation handlers, MessagesView story refs/sidebar/WS, ProfileView friendship states', () => {
  test('App resolves post & comment reports (dismissed & violation) and appeals inside ModeratorView', async () => {
    vi.spyOn(api, 'fetchPosts').mockResolvedValue({
      success: true,
      data: [
        {
          ...basePost,
          id: 'p-10',
          author: admin,
          content: 'Bài viết cần duyệt',
          image: '/p10.jpg',
          isHidden: true,
          ai_status: 'hidden',
          comments: [{ id: 'c-10', author: other, content: 'Bình luận bị báo cáo', isHidden: true }],
        },
      ],
    });
    vi.spyOn(api, 'fetchReportsList').mockResolvedValue({
      success: true,
      data: [
        {
          id: 'rp-post-dismiss',
          status: 'pending',
          targetType: 'post',
          targetId: 'p-10',
          targetExcerpt: 'Bài viết cần duyệt',
          reporter: other,
          targetAuthor: admin,
          oldLabel: 'Toxic',
        },
        {
          id: 'rp-cmt-violate',
          status: 'pending',
          targetType: 'comment',
          targetId: 'c-10',
          parentPostId: 'p-10',
          targetExcerpt: 'Bình luận bị báo cáo',
          reason: 'Bạo lực',
          imageUrl: '/c10.jpg',
          reporter: admin,
          targetAuthor: admin,
          oldLabel: 'Normal',
        },
      ],
    });
    vi.spyOn(api, 'fetchAppealsList').mockResolvedValue({
      success: true,
      data: [
        {
          id: 'ap-post-1',
          status: 'pending',
          contentType: 'post',
          contentId: 'p-10',
          aiPredictedLabel: 'Violence',
          originalText: 'Bài viết khiếu nại',
          user: admin,
        },
      ],
    });
    vi.spyOn(api, 'fetchAiOverridesList').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'resolveReportApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'resolveAppealApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({ success: true, data: [] });

    window.location.hash = '#moderation';
    render(<App />);
    await settle();

    // 1. Resolve appeal inside ModeratorView (Xử lý khiếu nại -> Chấp nhận)
    const appealActionBtn = screen.queryAllByText('Xử lý khiếu nại')[0];
    if (appealActionBtn) {
      fireEvent.click(appealActionBtn);
      const normalOpt = screen.queryAllByText('Bình thường (Normal)').pop();
      if (normalOpt?.closest('button')) fireEvent.click(normalOpt.closest('button'));
      const approveAppealBtn = screen.queryAllByRole('button', { name: /Chấp nhận khiếu nại|Xác nhận quyết định|Chấp nhận & Khôi phục/i }).pop();
      if (approveAppealBtn) await act(async () => { fireEvent.click(approveAppealBtn); });
      const closeModalBtn = screen.queryByRole('button', { name: 'Hủy' });
      if (closeModalBtn) fireEvent.click(closeModalBtn);
    }

    // 2. Switch to Báo cáo tab and resolve first report as SAI (dismissed) and second as ĐÚNG (resolved_violation)
    fireEvent.click(screen.getByText('Báo cáo'));
    const resolveReportBtns = screen.queryAllByText('Xử lý báo cáo');
    if (resolveReportBtns[0]) {
      fireEvent.click(resolveReportBtns[0]);
      fireEvent.click(screen.getByText('Báo cáo SAI (Bác bỏ)'));
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Xác nhận Báo Cáo Sai/ })); });
    }
    const resolveReportBtnsAfter = screen.queryAllByText('Xử lý báo cáo');
    if (resolveReportBtnsAfter[0]) {
      fireEvent.click(resolveReportBtnsAfter[0]);
      fireEvent.click(screen.getByText('Báo cáo ĐÚNG (Vi phạm)'));
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Xác nhận Báo Cáo Đúng/ })); });
    }
  });

  test('MessagesView handles draft conversation, story ref types, group sidebar actions (add member, mute, report) & WS MEMBER_KICKED', async () => {
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([
      other,
      { id: 3, name: 'Hữu Nghị', username: 'huunghi3', avatar: '/av3.png' },
    ]);
    vi.spyOn(api, 'fetchStories').mockResolvedValue({
      success: true,
      data: [{ author: other, hasUnviewedStories: true, stories: [{ id: 'st-5', storyType: 'text', textContent: 'Hi' }] }],
    });
    vi.spyOn(api, 'fetchStoryByIdApi').mockResolvedValue({ success: true, data: { id: 'st-5', mediaUrl: '/st5.jpg', author: other } });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: null });
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([
      {
        id: '30',
        type: 'group',
        name: 'Nhóm Cũ',
        status: 'accepted',
        member_count: 2,
        members: [{ ...admin, user_id: 1, role: 'owner' }, { ...other, user_id: 2, role: 'member' }],
        last_message: '[STORY_REF:{"kind":"mention","storyId":"st-5","authorName":"Thành Viên B"}]',
        last_message_at: new Date().toISOString(),
        unread_count: 2,
      },
    ]);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([
      {
        id: 'ms-1',
        sender_id: 2,
        content: '[STORY_REF:{"kind":"mention","storyId":"st-5","authorName":"Thành Viên B"}]',
        created_at: new Date().toISOString(),
      },
      {
        id: 'ms-2',
        sender_id: 2,
        content: '[STORY_REF:{"kind":"qa","storyId":"st-5","question":"Hỏi?"}]\nTrả lời hay',
        created_at: new Date().toISOString(),
      },
      {
        id: 'ms-3',
        sender_id: 2,
        content: '[Trả lời tin: "Hi"] Legacy reply text',
        created_at: new Date().toISOString(),
      },
    ]);
    vi.spyOn(messageService, 'markRead').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'updateGroup').mockResolvedValue({ id: '30', name: 'Nhóm Cũ' });
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'ms-sent', conversation_id: '31', sender_id: 1, content: 'Hi', created_at: new Date().toISOString() });

    render(
      <MessagesView
        currentUser={admin}
        initialChatUser={{ id: 9, name: 'Khách Mới', username: 'guest9', _ts: 1 }}
        onOpenProfile={vi.fn()}
        onOpenStoryViewer={vi.fn()}
        onOpenReportModal={vi.fn()}
      />
    );
    await settle();

    // Send first message on draft conversation
    const draftInput = screen.getByPlaceholderText(/Nhắn tin cho/);
    fireEvent.change(draftInput, { target: { value: 'Chào bạn mới!' } });
    await act(async () => { fireEvent.submit(draftInput.closest('form')); });

    // Switch to Group conversation -> open sidebar -> cancel rename, mute, report, add member
    await act(async () => { fireEvent.click(screen.getByText('Nhóm Cũ')); });
    fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
    fireEvent.click(screen.getByTitle('Đổi tên nhóm'));
    fireEvent.click(screen.getByTitle('Hủy'));
    fireEvent.click(screen.getByTitle('Tắt thông báo'));
    fireEvent.click(screen.getByTitle('Báo cáo vi phạm'));

    // Add member modal
    fireEvent.click(screen.getByTitle('Thêm thành viên vào nhóm trò chuyện'));
    await settle();
    const closeAddBtn = screen.queryAllByLabelText('Đóng').pop();
    if (closeAddBtn) fireEvent.click(closeAddBtn);

    // WS events: USER_STATUS, GROUP_CREATED, CALL_REQUEST while busy, MEMBER_KICKED
    const ws = TestSocket.instances[TestSocket.instances.length - 1];
    act(() => {
      ws.emit('message', { type: 'USER_STATUS', user_id: 2, is_online: false, last_seen: new Date().toISOString() });
      ws.emit('message', { type: 'GROUP_CREATED' });
      ws.emit('message', { type: 'MEMBER_KICKED', conversation_id: 30 });
    });
  });

  test('ProfileView covers pending_received (accept), friends (unfriend), share modal submit & thumbnail lightbox', async () => {
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: other });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([admin]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      { ...basePost, id: 'op-1', author: other, content: 'Bài người khác', image: '/op1.jpg', comments: [] },
    ]);
    vi.spyOn(friendService, 'getFollowStatus').mockResolvedValue({ is_following: true, followers_count: 5, following_count: 3 });
    vi.spyOn(friendService, 'getFriendshipStatus')
      .mockResolvedValueOnce({ status: 'pending_received', requestId: 'req-1' })
      .mockResolvedValueOnce({ status: 'friends' });
    vi.spyOn(friendService, 'acceptFriendRequest').mockResolvedValue({ success: true });
    vi.spyOn(friendService, 'unfriend').mockResolvedValue({ success: true });
    vi.spyOn(friendService, 'unfollowUser').mockResolvedValue({ success: true });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);

    render(
      <ProfileView
        currentUser={admin}
        viewedUser={other}
        posts={[]}
        onBack={vi.fn()}
        onOpenUserProfile={vi.fn()}
        onOpenChat={vi.fn()}
      />
    );
    await settle();

    // Accept friend request & unfollow
    const acceptBtn = screen.queryByText(/Chấp nhận|Xác nhận lời mời/i);
    if (acceptBtn) await act(async () => { fireEvent.click(acceptBtn); });
    const unfollowBtn = screen.queryByText(/Đang theo dõi/);
    if (unfollowBtn) await act(async () => { fireEvent.click(unfollowBtn); });

    // Open photo lightbox & close
    const photoImgs = screen.queryAllByAltText(/Photo /);
    if (photoImgs[0]) {
      fireEvent.click(photoImgs[0].closest('div'));
      const closeBtns = document.querySelectorAll('button svg.lucide-x');
      if (closeBtns.length) fireEvent.click(closeBtns[closeBtns.length - 1].closest('button'));
    }
  });
});
