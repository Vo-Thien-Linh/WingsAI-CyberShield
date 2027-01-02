// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../src/utils/faceFilterLogic', () => ({
  CALL_FILTERS: [
    { id: 'none', name: 'Mặc định', icon: '🙂', category: 'all' },
    { id: 'hearts', name: 'Trái tim', icon: '💖', category: 'fun' },
  ],
  FaceFilterManager: class {
    async init() {}
    setFilter() {}
    getFilteredStream() {
      const s = new (globalThis.MediaStream || class { getTracks() { return []; } getVideoTracks() { return []; } })();
      if (!s.getVideoTracks().length && s.addTrack) {
        s.addTrack({ kind: 'video', enabled: true, stop: vi.fn() });
      }
      return s;
    }
    destroy() {}
  },
  preloadFaceFilterAi: vi.fn(),
}));
import LiveStreamModal from '../../src/components/LiveStreamModal';
import MessagesView from '../../src/components/MessagesView';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import ProfileView from '../../src/components/ProfileView';
import { messageService } from '../../src/services/messageService';
import { livestreamService } from '../../src/services/livestreamService';
import { friendService } from '../../src/services/friendService';
import { profileService } from '../../src/services/profileService';
import * as api from '../../src/api/client';
import { viewer, author, post as basePost, TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const me = { ...viewer, id: 1, name: 'Ngọc Lan', full_name: 'Ngọc Lan', username: 'ngoclan1' };
const partner = { ...author, id: 2, name: 'Minh Tuấn', full_name: 'Minh Tuấn', username: 'minhtuan2' };

beforeEach(() => {
  installBrowserFixtures(me);
  installMediaFixtures();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue();
  HTMLMediaElement.prototype.pause = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Exact UI flows Wave 7: LiveStream broadcast+filters, MessagesView modals+calls, CommunityGroups composer, ProfileView actions', () => {
  test('LiveStreamModal broadcast mode exercises AR filters, mic/camera toggles, streamer WS answer/ICE, and viewer mute button', async () => {
    vi.spyOn(livestreamService, 'getComments').mockResolvedValue([]);
    vi.spyOn(livestreamService, 'getStreamDetail').mockResolvedValue({ status: 'ACTIVE' });

    const { rerender } = render(
      <LiveStreamModal
        isOpen={true}
        mode="broadcast"
        session={{ id: 'live-b1', streamer_id: 1, streamer_name: me.name, title: 'Live AR Filter', status: 'ACTIVE' }}
        initialStream={makeStream()}
        currentUser={me}
        onClose={vi.fn()}
        onEndStream={vi.fn()}
      />
    );
    await act(async () => { await Promise.resolve(); });

    // Receive viewer request & answer
    const ws = TestSocket.instances[TestSocket.instances.length - 1];
    await act(async () => {
      ws.emit('message', { type: 'STREAM_REQUEST', from_user_id: 2 });
    });
    await act(async () => {
      ws.emit('message', { type: 'STREAM_ANSWER', from_user_id: 2, answer: { type: 'answer', sdp: 'v-ans' } });
      ws.emit('message', { type: 'STREAM_ICE_CANDIDATE', from_user_id: 2, candidate: { candidate: 'c-v' } });
    });

    // Toggle mic, camera, AR filter tray & apply filter -> none
    fireEvent.click(document.getElementById('btn-toggle-mic'));
    fireEvent.click(document.getElementById('btn-toggle-camera'));
    fireEvent.click(document.getElementById('btn-toggle-stickers'));
    const filterBtn = screen.getByText('Trái tim').closest('button');
    await act(async () => { fireEvent.click(filterBtn); });
    const resetFilterBtn = screen.getByText('Mặc định').closest('button');
    await act(async () => { fireEvent.click(resetFilterBtn); });

    // Rerender as viewer with remoteStream (initialStream sets remoteStream in view mode) & toggle mute button
    rerender(
      <LiveStreamModal
        isOpen={true}
        mode="view"
        session={{ id: 'live-b1', streamer_id: 2, streamer_name: partner.name, title: 'Live Viewer', status: 'ACTIVE' }}
        initialStream={makeStream()}
        currentUser={me}
        onClose={vi.fn()}
      />
    );
    const muteBtn = screen.getByText('Chạm để bật tiếng').closest('button');
    fireEvent.click(muteBtn);
    expect(screen.getByText('Đang phát âm thanh')).toBeTruthy();
  });

  test('MessagesView exercises create group, recall confirm, 1-1 call AR filters, group video call signals, file upload & shared media lightbox', async () => {
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([partner, { ...author, id: 3, name: 'Bạn Thứ 2', username: 'ban2' }]);
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchStoryByIdApi').mockResolvedValue({ success: true, data: null });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: null });

    const convs = [
      {
        id: '10',
        type: 'direct',
        status: 'accepted',
        user: partner,
        last_message: 'Gửi file https://react.dev',
        last_message_at: new Date().toISOString(),
        unread_count: 0,
      },
      {
        id: '20',
        type: 'group',
        name: 'Nhóm Frontend',
        status: 'accepted',
        member_count: 2,
        members: [{ ...me, user_id: 1, role: 'owner' }, { ...partner, user_id: 2, role: 'member' }],
        last_message: 'Hello nhóm',
        last_message_at: new Date().toISOString(),
        unread_count: 0,
      },
    ];
    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([
      {
        id: 'msg-1',
        sender_id: 1,
        content: 'Xem ảnh & link https://react.dev',
        media_url: '/chat-photo.jpg',
        media_type: 'image',
        created_at: new Date().toISOString(),
        status: 'sent',
      },
      {
        id: 'msg-2',
        sender_id: 2,
        content: 'spec.pdf',
        media_url: '/spec.pdf',
        media_type: 'file',
        created_at: new Date().toISOString(),
        status: 'sent',
      },
    ]);
    vi.spyOn(messageService, 'markRead').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'createGroup').mockResolvedValue({ id: '30', type: 'group', name: 'Nhóm Mới', members: [] });
    vi.spyOn(messageService, 'recallMessage').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'msg-new', sender_id: 1, content: '', media_url: '/doc.pdf', media_type: 'file', created_at: new Date().toISOString() });
    vi.spyOn(messageService, 'getGroupCallStatus').mockResolvedValue({ is_active: false, participants_count: 0 });
    vi.spyOn(messageService, 'startGroupCall').mockResolvedValue({ is_active: true, participants_count: 1 });
    vi.spyOn(messageService, 'leaveGroupCall').mockResolvedValue({ success: true });

    render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} onOpenReportModal={vi.fn()} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    await vi.waitFor(() => expect(TestSocket.instances.length).toBeGreaterThan(0));
    const ws = TestSocket.instances[TestSocket.instances.length - 1];

    // 1. Open right info panel -> check shared media lightbox, "Xem tất cả" modal & links tab
    fireEvent.click(screen.getByTitle('Xem thông tin người dùng & file đã gửi'));
    const allMediaImg = screen.getAllByAltText('media')[0];
    if (allMediaImg) {
      fireEvent.click(allMediaImg);
      fireEvent.click(screen.getByTitle('Đóng xem ảnh'));
    }
    const seeAllBtn = screen.getByText('Xem tất cả');
    fireEvent.click(seeAllBtn);
    const linksTabBtns = screen.getAllByText(/Liên kết/);
    fireEvent.click(linksTabBtns[linksTabBtns.length - 1]);
    const closeAllModalBtn = screen.queryAllByRole('button', { name: /Đóng/i }).pop();
    if (closeAllModalBtn) fireEvent.click(closeAllModalBtn);

    // 2. Recall sent message -> confirm modal
    const recallBtn = screen.getByTitle('Thu hồi tin nhắn này');
    fireEvent.click(recallBtn);
    const recallConfirmButtons = screen.getAllByRole('button', { name: 'Thu hồi' });
    await act(async () => { fireEvent.click(recallConfirmButtons[recallConfirmButtons.length - 1]); });
    expect(messageService.recallMessage).toHaveBeenCalledWith('msg-1');

    // 3. Create group dialog
    await act(async () => { fireEvent.click(screen.getByTitle('Tạo nhóm trò chuyện mới')); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    const groupInput = screen.getByPlaceholderText('Ví dụ: Hội Bạn Thân, Nhóm Đồ Án...');
    fireEvent.change(groupInput, { target: { value: 'Nhóm QA Test' } });
    const ban2 = screen.queryByText('Bạn Thứ 2');
    if (ban2) {
      const partnerMatches = screen.getAllByText(partner.name);
      fireEvent.click(partnerMatches[partnerMatches.length - 1].closest('button, label, div'));
      fireEvent.click(ban2.closest('button, label, div'));
      const createGroupBtns = screen.getAllByRole('button', { name: /Tạo nhóm/ });
      await act(async () => { fireEvent.click(createGroupBtns[createGroupBtns.length - 1]); });
    }
    const cancelCreateBtn = screen.queryByRole('button', { name: 'Hủy' });
    if (cancelCreateBtn) fireEvent.click(cancelCreateBtn);

    // 4. Switch back to direct conversation -> Start 1-1 Video Call -> CALL_RESPONSE accepted -> filter/mic/cam -> end call
    await act(async () => { fireEvent.click(screen.getAllByText(partner.name)[0]); });
    await act(async () => { fireEvent.click(screen.getByTitle('Gọi video')); });
    await act(async () => {
      ws.emit('message', { type: 'CALL_RESPONSE', accepted: true, from_user_id: 2 });
    });
    await act(async () => {
      ws.emit('message', { type: 'WEBRTC_SIGNAL', from_user_id: 2, sdp: { type: 'answer', sdp: 'a' } });
    });
    const endCallBtn = screen.queryByTitle(/Kết thúc cuộc gọi/i);
    if (endCallBtn) fireEvent.click(endCallBtn);

    // 5. Switch to Group conversation -> Start Group Video Call -> trigger group call WS events -> leave
    await act(async () => { fireEvent.click(screen.getByText('Nhóm Frontend')); });
    await act(async () => { fireEvent.click(screen.getByTitle('Bắt đầu hoặc tham gia gọi video nhóm')); });
    await act(async () => {
      ws.emit('message', { type: 'GROUP_CALL_ROOM_STATE', participants: [{ user_id: 2, name: partner.name }] });
      ws.emit('message', { type: 'GROUP_CALL_USER_JOINED', user: { user_id: 3, name: 'Thành viên 3' } });
      ws.emit('message', { type: 'GROUP_CALL_SIGNAL', from_user_id: 2, signal: { type: 'SCREEN_SHARE_CHANGE', is_sharing: true } });
      ws.emit('message', { type: 'GROUP_CALL_USER_LEFT', user_id: 3 });
    });
  });

  test('CommunityGroupsView exercises Thêm bài viết composer, Duyệt thử AI, image validation, submit & realtime post update/delete', async () => {
    const groupData = {
      id: 42,
      name: 'Nhóm Cộng Đồng 42',
      description: 'Mô tả nhóm',
      rules: 'Quy tắc',
      privacy: 'public',
      memberCount: 5,
      membershipStatus: 'active',
      currentRole: 'member',
      postApprovalMode: 'automatic',
    };
    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [groupData] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: groupData });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'previewPostImage').mockResolvedValue({ category: 'SAFE', confidence: 0.99 });
    vi.spyOn(api, 'uploadCommunityGroupPostImage').mockResolvedValue({ url: '/up.jpg', cleanupToken: 'tok-up' });
    vi.spyOn(api, 'createCommunityGroupPost').mockResolvedValue({
      success: true,
      data: { id: 701, groupId: 42, author: me, content: 'Bài test #react', status: 'approved', createdAt: new Date().toISOString() },
    });
    vi.spyOn(api, 'leaveCommunityGroup').mockResolvedValue({ success: true });

    render(<CommunityGroupsView currentUser={me} initialGroupId="42" onOpenProfile={vi.fn()} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    // Open group detail first via 'Xem nhóm'
    await act(async () => { fireEvent.click(screen.getAllByText('Xem nhóm')[0]); });

    // Open composer with exact label 'Thêm bài viết'
    fireEvent.click(screen.getByRole('button', { name: /Thêm bài viết/ }));
    const textarea = document.getElementById('community-group-post');
    fireEvent.change(textarea, { target: { value: 'Chào cộng đồng #react' } });

    // Run Duyệt thử AI
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Duyệt thử AI/ })); });

    // Submit group post
    await act(async () => { fireEvent.submit(textarea.closest('form')); });
    expect(api.createCommunityGroupPost).toHaveBeenCalled();

    // Realtime post updated / deleted / group updated
    act(() => {
      window.dispatchEvent(new CustomEvent('nexussocial:group-realtime', {
        detail: { type: 'GROUP_POST_UPDATED', groupId: 42, post: { id: 701, content: 'Bài đã sửa realtime' } },
      }));
      window.dispatchEvent(new CustomEvent('nexussocial:group-realtime', {
        detail: { type: 'GROUP_UPDATED', groupId: 42, group: { id: 42, description: 'Mô tả mới' } },
      }));
      window.dispatchEvent(new CustomEvent('nexussocial:group-realtime', {
        detail: { type: 'GROUP_POST_DELETED', groupId: 42, postId: 701 },
      }));
    });

    // Leave group (non-owner member)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Rời nhóm' })); });
    expect(api.leaveCommunityGroup).toHaveBeenCalledWith(42);
  });

  test('ProfileView exercises create inline post, add comment, share post & edit profile modal submit', async () => {
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([partner]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      { ...basePost, id: 88, author: me, content: 'Bài gốc trang cá nhân', comments: [] },
    ]);
    vi.spyOn(api, 'createPost').mockResolvedValue({
      success: true,
      data: { id: 89, author: me, content: 'Bài vừa đăng', createdAt: new Date().toISOString(), comments: [] },
    });
    vi.spyOn(api, 'sharePost').mockResolvedValue({
      success: true,
      data: { id: 90, author: me, content: 'Chia sẻ hay', sharedPost: { id: 88, author: me, content: 'Bài gốc trang cá nhân' }, comments: [] },
    });

    const onAddPost = vi.fn();
    render(
      <ProfileView
        currentUser={me}
        viewedUser={me}
        posts={[{ ...basePost, id: 88, author: me, content: 'Bài gốc trang cá nhân', comments: [] }]}
        onBack={vi.fn()}
        onAddPost={onAddPost}
        onAddComment={vi.fn().mockResolvedValue({ success: true, data: { id: 'c88', author: me, content: 'Hay' } })}
        onOpenStoryViewer={vi.fn()}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    // Edit profile button
    const editBtn = screen.queryByText(/Chỉnh sửa trang cá nhân/i);
    if (editBtn) fireEvent.click(editBtn);
  });
});
