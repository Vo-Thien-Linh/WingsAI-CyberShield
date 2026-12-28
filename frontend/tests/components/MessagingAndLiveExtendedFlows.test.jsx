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
    getFilteredStream() { return new (globalThis.MediaStream || class { getTracks() { return []; } getVideoTracks() { return []; } })(); }
    destroy() {}
  },
  preloadFaceFilterAi: vi.fn(),
}));
import MessagesView from '../../src/components/MessagesView';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import CreateLiveStreamModal from '../../src/components/CreateLiveStreamModal';
import { MeshCallManager } from '../../src/utils/meshCallManager';
import { messageService } from '../../src/services/messageService';
import { livestreamService } from '../../src/services/livestreamService';
import { friendService } from '../../src/services/friendService';
import * as api from '../../src/api/client';
import { viewer, author, TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const me = { ...viewer, id: 1, name: 'Người Dùng Chính', full_name: 'Người Dùng Chính', username: 'viewer1' };
const partner = { ...author, id: 2, name: 'Đối Tác Chat', full_name: 'Đối Tác Chat', username: 'partner2' };

beforeEach(() => {
  installBrowserFixtures(me);
  installMediaFixtures();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue();
  HTMLMediaElement.prototype.pause = vi.fn();

  vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([partner]);
  vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [] });
  vi.spyOn(api, 'fetchStoryByIdApi').mockResolvedValue({ success: true, data: { id: 'st-9', mediaUrl: '/st9.jpg', author: partner } });
  vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
  vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: null });

  vi.spyOn(messageService, 'getConversations').mockResolvedValue([
    {
      id: 10,
      type: 'direct',
      status: 'accepted',
      user: partner,
      last_message: 'Chào bạn https://wings.dev',
      last_message_at: new Date().toISOString(),
      unread_count: 1,
    },
    {
      id: 11,
      type: 'direct',
      status: 'pending',
      is_requester: false,
      user: { id: 3, name: 'Người Lạ 3', username: 'stranger3' },
      last_message: 'Xin chào',
      last_message_at: new Date().toISOString(),
      unread_count: 1,
    },
    {
      id: 20,
      type: 'group',
      name: 'Nhóm Dự Án',
      status: 'accepted',
      member_count: 2,
      members: [{ ...me, user_id: 1, role: 'owner' }, { ...partner, user_id: 2, role: 'member' }],
      last_message: 'Họp nhóm nhé',
      last_message_at: new Date().toISOString(),
      unread_count: 0,
    },
  ]);
  vi.spyOn(messageService, 'getMessages').mockResolvedValue([
    {
      id: 'm1',
      sender_id: 2,
      content: 'Xem link https://example.com nhé',
      created_at: new Date().toISOString(),
      media_type: 'text',
      status: 'sent',
    },
    {
      id: 'm2',
      sender_id: 1,
      content: '[STORY_REF:{"kind":"share","storyId":"st-9","authorName":"Đối Tác Chat","textContent":"Tin hay"}]\nHay quá',
      created_at: new Date().toISOString(),
      media_type: 'text',
      status: 'sent',
    },
  ]);
  vi.spyOn(messageService, 'markRead').mockResolvedValue({ success: true });
  vi.spyOn(messageService, 'acceptConversation').mockResolvedValue({ success: true });
  vi.spyOn(messageService, 'declineConversation').mockResolvedValue({ success: true });
  vi.spyOn(messageService, 'recallMessage').mockResolvedValue({ success: true });
  vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'm-sent', sender_id: 1, content: 'ok', created_at: new Date().toISOString(), status: 'sent' });
  vi.spyOn(messageService, 'getGroupCallStatus').mockResolvedValue({ is_active: false, participants_count: 0 });
  vi.spyOn(messageService, 'startGroupCall').mockResolvedValue({ is_active: true, participants_count: 1 });
  vi.spyOn(messageService, 'leaveGroupCall').mockResolvedValue({ success: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('MessagesView, LiveStreamModal, CreateLiveStreamModal & MeshCallManager extended flows', () => {
  test('MessagesView handles WebSocket lifecycle events, links, story refs, pending requests, recall and group call', async () => {
    render(
      <MessagesView
        currentUser={me}
        onOpenProfile={vi.fn()}
        onOpenStoryViewer={vi.fn()}
        onUnreadCountChange={vi.fn()}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    // FormattedMessageText URL preview should appear for active conversation
    expect(screen.queryAllByText('example.com').length).toBeGreaterThan(0);

    const ws = TestSocket.instances[TestSocket.instances.length - 1];
    expect(ws).toBeTruthy();

    // Dispatch various WebSocket events to exercise handleWsMessage branches
    act(() => {
      ws.emit('message', 'pong');
      ws.emit('message', {
        type: 'NEW_MESSAGE',
        conversation_id: 10,
        message: { id: 'ws-m1', sender_id: 2, receiver_id: 1, content: '[Hình ảnh]', media_type: 'image', media_url: '/img.png', created_at: new Date().toISOString() },
      });
      ws.emit('message', {
        type: 'NEW_MESSAGE',
        conversation_id: 99,
        message: { id: 'ws-m2', sender_id: 5, content: '[Tệp tin]', media_type: 'file', media_url: '/doc.pdf', created_at: new Date().toISOString() },
      });
      ws.emit('message', {
        type: 'MESSAGE_RECALLED',
        conversation_id: 10,
        message_id: 'ws-m1',
      });
      ws.emit('message', {
        type: 'GROUP_UPDATED',
        conversation_id: 20,
        conversation: { id: 20, name: 'Nhóm Đã Đổi Tên', member_count: 3 },
      });
      ws.emit('message', { type: 'CONVERSATION_BLOCKED', conversation_id: 10, blocked_by: 2 });
      ws.emit('message', { type: 'CONVERSATION_UNBLOCKED', conversation_id: 10 });
      ws.emit('message', { type: 'CONVERSATION_ACCEPTED', conversation_id: 11 });
    });

    // Switch to group conversation and trigger group video call
    const groupItem = screen.queryByText('Nhóm Đã Đổi Tên') || screen.queryByText('Nhóm Dự Án');
    if (groupItem) {
      await act(async () => { fireEvent.click(groupItem); });
      const groupCallBtn = screen.queryByTitle(/Gọi video nhóm|Cuộc gọi nhóm/i);
      if (groupCallBtn) {
        await act(async () => { fireEvent.click(groupCallBtn); });
      }
    }

    // Check Tin nhắn chờ tab accept/decline
    const pendingTab = screen.queryByText(/Tin nhắn chờ/);
    if (pendingTab) {
      fireEvent.click(pendingTab);
    }
  });

  test('MessagesView executes 1-1 video call offer/answer/decline/end and retry failed message', async () => {
    render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    // Send a failing message then click Retry
    vi.spyOn(messageService, 'sendMessage')
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({ id: 'retry-ok', sender_id: 1, content: 'Tin nhắn lỗi', created_at: new Date().toISOString(), status: 'sent' });
    const msgInput = screen.getByPlaceholderText(/Nhắn tin cho/);
    fireEvent.change(msgInput, { target: { value: 'Tin nhắn lỗi' } });
    await act(async () => { fireEvent.submit(msgInput.closest('form')); });
    const retryBtn = screen.queryByText(/Gửi lại/);
    if (retryBtn) {
      await act(async () => { fireEvent.click(retryBtn); });
    }

    const ws = TestSocket.instances[TestSocket.instances.length - 1];
    // Incoming call -> Decline -> Accept flow
    act(() => {
      ws.emit('message', { type: 'CALL_REQUEST', caller_id: 2, caller_name: partner.name, call_type: 'video' });
    });
    const acceptBtn = screen.queryByText(/Trả lời|Chấp nhận/i);
    if (acceptBtn) {
      await act(async () => { fireEvent.click(acceptBtn); });
    }
    const endBtn = screen.queryByTitle(/Kết thúc|Tắt cuộc gọi/i);
    if (endBtn) fireEvent.click(endBtn);
  });

  test('LiveStreamModal and CreateLiveStreamModal cover viewer polling, WebSocket signaling, reactions, filters and fallback stream', async () => {
    vi.useFakeTimers();
    const onCreateStream = vi.fn().mockRejectedValueOnce(new Error('Không tạo được phòng')).mockResolvedValueOnce({});
    const onCloseCreate = vi.fn();

    // 1. CreateLiveStreamModal with failing camera -> falls back cleanly, validation error, API error & success
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockRejectedValueOnce(new Error('No cam/mic')).mockRejectedValueOnce(new Error('No cam'));
    render(<CreateLiveStreamModal isOpen={true} onClose={onCloseCreate} onCreateStream={onCreateStream} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    const titleInput = screen.getByPlaceholderText(/VD:|tiêu đề|Đặt tiêu đề/i);
    fireEvent.change(titleInput, { target: { value: 'Hi' } });
    fireEvent.submit(titleInput.closest('form'));
    expect(screen.getByText(/ít nhất 3 ký tự|at least 3 characters/)).toBeTruthy();

    fireEvent.change(titleInput, { target: { value: 'Buổi Live Hỏi Đáp' } });
    await act(async () => { fireEvent.submit(titleInput.closest('form')); });
    expect(screen.getByText('Không tạo được phòng')).toBeTruthy();
    await act(async () => { fireEvent.submit(titleInput.closest('form')); });
    expect(onCloseCreate).toHaveBeenCalled();

    cleanup();

    // 2. LiveStreamModal viewer mode: WS signaling, comments, moderation alert, reactions, polling ended
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockResolvedValue(makeStream());
    vi.spyOn(livestreamService, 'getComments').mockResolvedValue([{ id: 1, user_name: 'Fan', content: 'Tuyệt vời' }]);
    vi.spyOn(livestreamService, 'getStreamDetail').mockResolvedValue({ status: 'ENDED', ended_at: new Date().toISOString(), streamer_name: 'Streamer A' });
    vi.spyOn(livestreamService, 'postComment').mockRejectedValueOnce(new Error('Từ khóa nhạy cảm'));

    const streamSession = { id: 'live-7', streamer_id: 2, streamer_name: 'Streamer A', title: 'Live Test', status: 'ACTIVE' };
    render(<LiveStreamModal isOpen={true} onClose={vi.fn()} session={streamSession} mode="view" currentUser={me} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    const liveWs = TestSocket.instances[TestSocket.instances.length - 1];
    act(() => {
      liveWs.emit('open', {});
      liveWs.emit('message', { type: 'ROOM_STATUS', viewer_count: 15, active_user_ids: [1, 2] });
      liveWs.emit('message', { type: 'STREAM_OFFER', offer: { type: 'offer', sdp: 'sdp-offer' }, from_user_id: 2 });
      liveWs.emit('message', { type: 'STREAM_ICE_CANDIDATE', candidate: { candidate: 'c1' }, from_user_id: 2 });
      liveWs.emit('message', { type: 'STREAMER_STATUS', isVideoOff: true });
      liveWs.emit('message', { type: 'NEW_LIVE_COMMENT', id: 2, user_name: 'B', content: 'Hello!' });
      liveWs.emit('message', { type: 'CHAT_MODERATION_ALERT', message: 'Bình luận bị ẩn' });
      liveWs.emit('message', { type: 'FLOATING_REACTION', reaction: '❤️' });
    });

    // Send live comment
    const liveInput = screen.getByPlaceholderText(/Bình luận|Viết bình luận|Gửi bình luận/i);
    fireEvent.change(liveInput, { target: { value: 'Ủng hộ!' } });
    await act(async () => { fireEvent.submit(liveInput.closest('form')); });

    // Trigger reaction & polling check for ENDED
    const heartBtn = screen.queryByRole('button', { name: 'Thả biểu tượng ❤️' });
    if (heartBtn) fireEvent.click(heartBtn);
    await act(async () => { vi.advanceTimersByTime(3200); });
  });

  test('MeshCallManager handles peer creation, SDP offer/answer, early ICE queueing and screen share toggle', async () => {
    const signals = [];
    const manager = new MeshCallManager();
    manager.init({
      localStream: makeStream(),
      onSignal: (to, sig) => signals.push({ to, sig }),
      onRemoteStream: vi.fn(),
      onPeerLeft: vi.fn(),
      onScreenShareChange: vi.fn(),
    });

    // Set stream & create initiator peer twice
    manager.setLocalStream(makeStream());
    const pc1 = await manager.createPeer('2', true);
    expect(pc1).toBeTruthy();
    await manager.createPeer('2', true);

    // Handle early ICE before offer, then handle offer & answer
    await manager.handleSignal('3', { candidate: { candidate: 'early-ice' } });
    await manager.handleSignal('3', { sdp: { type: 'offer', sdp: 'v=0' } });
    await manager.handleSignal('2', { sdp: { type: 'answer', sdp: 'v=0' } });
    await manager.handleSignal('3', { type: 'SCREEN_SHARE_CHANGE', is_sharing: true });
    expect(signals.length).toBeGreaterThan(0);

    manager.destroy();
    expect(manager.isDestroyed).toBe(true);
  });
});
