// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../../src/services/messageService', () => ({
  messageService: Object.fromEntries([
    'getConversations', 'getMessages', 'getUsersOnlineStatus', 'getOrCreateConversation', 'sendMessage',
    'markRead', 'getGroupCallStatus', 'joinGroupCall',
  ].map((name) => [name, vi.fn()])),
}));
vi.mock('../../src/services/settingsService', () => ({ settingsService: { getSettings: vi.fn() } }));
vi.mock('../../src/api/client', async (original) => ({
  ...(await original()), fetchStories: vi.fn().mockResolvedValue({ data: [] }),
}));
vi.mock('../../src/utils/faceFilterLogic', async (original) => ({
  ...(await original()), preloadFaceFilterAi: vi.fn().mockResolvedValue(),
}));
vi.mock('../../src/utils/soundUtil', () => ({ playNotificationSound: vi.fn(), startRingtone: vi.fn() }));

import { messageService as service } from '../../src/services/messageService';
import { settingsService } from '../../src/services/settingsService';
import { playNotificationSound, startRingtone } from '../../src/utils/soundUtil';
import MessagesView from '../../src/components/MessagesView';
import DesktopNotificationSetting from '../../src/components/DesktopNotificationSetting';
import { author, installBrowserFixtures, TestSocket, viewer } from '../helpers/browser-fixtures';

const other = { id: 'u3', name: 'Trần Chi', username: 'chi', avatar: '/chi.png' };
const conversations = [
  { id: '1', status: 'accepted', type: 'direct', initiated_by: viewer.id, user: { ...author, is_friend: true }, unread_count: 0 },
  { id: '2', status: 'accepted', type: 'direct', initiated_by: viewer.id, user: { ...other, is_friend: true }, unread_count: 0 },
  { id: '3', status: 'accepted', type: 'group', name: 'Nhóm học', members: [], unread_count: 0 },
];
const newMessage = (conversationId, sender, content, extra = {}) => ({
  type: 'NEW_MESSAGE', conversation_id: conversationId,
  message: {
    id: `m-${content}`, sender_id: sender.id, sender_name: sender.name, sender_avatar: sender.avatar, receiver_id: viewer.id,
    content, media_type: 'text', created_at: '2026-12-07T10:00:00Z', ...extra,
  },
});
const callRequest = { type: 'CALL_REQUEST', caller_id: author.id, caller_name: author.name, call_type: 'audio' };
const groupInvite = { type: 'GROUP_CALL_INVITE', conversation_id: 3, initiator_id: other.id, caller_name: other.name, call_type: 'video' };

const toast = () => screen.queryByTestId('message-toast');
const emit = (data) => act(async () => TestSocket.instances[0].emit('message', data));
const sent = (type) => TestSocket.instances[0].send.mock.calls
  .filter(([raw]) => raw !== 'ping').map(([raw]) => JSON.parse(raw)).filter((event) => event.type === type);
const wait = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const openMessages = vi.fn();
const unread = vi.fn();
const view = (props) => (
  <MessagesView currentUser={viewer} onOpenMessages={openMessages} onUnreadCountChange={unread} {...props} />
);
async function open(props = {}) {
  const result = render(view(props));
  await wait(60);
  return result;
}

let stopRingtone;
let visibility;
let shownNotifications;

function stubNotification(permission) {
  shownNotifications = [];
  vi.stubGlobal('Notification', class {
    static permission = permission;
    static requestPermission = vi.fn(async () => 'granted');
    close = vi.fn();
    constructor(title, options) { Object.assign(this, { title, options }); shownNotifications.push(this); }
  });
}

beforeEach(() => {
  installBrowserFixtures();
  vi.useFakeTimers();
  for (const fn of Object.values(service)) fn.mockReset().mockResolvedValue({});
  service.getConversations.mockResolvedValue(conversations);
  service.getMessages.mockResolvedValue([]);
  settingsService.getSettings.mockReset().mockResolvedValue({});
  stopRingtone = vi.fn();
  startRingtone.mockReset().mockReturnValue(stopRingtone);
  playNotificationSound.mockReset();
  openMessages.mockReset();
  unread.mockReset();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  vi.spyOn(document, 'hasFocus').mockImplementation(() => visibility === 'visible');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  stubNotification('default');
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('on another page, messages stay unread and a toast opens the right conversation', async () => {
  const { rerender } = await open({ isActive: false });
  await wait(4000);
  expect(service.getMessages).not.toHaveBeenCalled();

  await emit(newMessage(1, author, 'Chào An'));
  expect(service.markRead).not.toHaveBeenCalled();
  expect(unread).toHaveBeenLastCalledWith(1);
  expect(within(toast()).getByText(author.name)).toBeTruthy();
  expect(playNotificationSound).toHaveBeenCalledTimes(1);

  await emit(newMessage(2, other, 'Mai gặp nhé'));
  expect(within(toast()).getByText('Mai gặp nhé')).toBeTruthy();
  await act(async () => fireEvent.click(within(toast()).getByText('Mai gặp nhé')));
  expect(openMessages).toHaveBeenCalledTimes(1);
  expect(toast()).toBeNull();
  rerender(view({ isActive: true }));
  await wait(0);
  expect(screen.getByPlaceholderText(new RegExp(`Nhắn tin cho ${other.name}`))).toBeTruthy();
  expect(service.getMessages.mock.calls.map(([id]) => id)).toEqual(['2']);
});

test('the conversation being read is silent, other conversations are not', async () => {
  await open();
  await emit(newMessage(1, author, 'Đang xem'));
  expect(toast()).toBeNull();
  expect(playNotificationSound).not.toHaveBeenCalled();
  expect(service.markRead).toHaveBeenCalledWith('1');

  await emit(newMessage(3, other, 'Họp nhóm'));
  expect(within(toast()).getByText('Nhóm học')).toBeTruthy();
  expect(within(toast()).getByText(`${other.name}: Họp nhóm`)).toBeTruthy();
  await wait(5000);
  expect(toast()).toBeNull();
});

test('a notification opened later is not overridden by the chat opened from a profile', async () => {
  await open({ initialChatUser: { ...author, _ts: 1 } });
  await emit(newMessage(2, other, 'Qua đây'));
  await act(async () => fireEvent.click(within(toast()).getByText('Qua đây')));
  await wait(8000);
  expect(screen.getByPlaceholderText(new RegExp(`Nhắn tin cho ${other.name}`))).toBeTruthy();
});

test('recalled messages disappear, and only missed calls are reported from the call log', async () => {
  await open({ isActive: false });
  await emit(newMessage(1, author, 'Nhầm'));
  await emit({ type: 'MESSAGE_RECALLED', conversation_id: 1, message_id: 'm-Nhầm' });
  expect(toast()).toBeNull();

  const log = (text) => emit(newMessage(1, author, text, { media_type: 'call_log' }));
  await log('Cuộc gọi video • 01:20');
  await log('Cuộc gọi video bị từ chối');
  await emit(newMessage(3, author, 'Chi đã vào nhóm', { media_type: 'system' }));
  expect(toast()).toBeNull();
  await log('Cuộc gọi thoại đã hủy');
  expect(within(toast()).getByText('📞 Cuộc gọi thoại nhỡ')).toBeTruthy();
});

test('message and call settings are independent', async () => {
  settingsService.getSettings.mockResolvedValue({ notify_messages: false, notify_calls: false });
  const { rerender } = await open({ isActive: false });
  await emit(newMessage(1, author, 'Im lặng'));
  expect(toast()).toBeNull();
  expect(unread).toHaveBeenLastCalledWith(1);
  await emit(callRequest);
  expect(screen.getByText('Từ chối')).toBeTruthy();
  expect(startRingtone).not.toHaveBeenCalled();
  await emit({ type: 'CALL_ENDED' });

  rerender(view({ isActive: false, currentUser: { ...viewer, settings: { notify_calls: true } } }));
  await emit(newMessage(1, author, 'Vẫn im lặng'));
  expect(toast()).toBeNull();
  await emit(callRequest);
  expect(startRingtone).toHaveBeenCalledTimes(1);
});

test('an incoming call rings on any page until it is declined', async () => {
  const { container } = await open({ isActive: false });
  await emit(callRequest);
  expect(container.contains(screen.getByText('Từ chối'))).toBe(false);
  expect(startRingtone).toHaveBeenCalledTimes(1);
  expect(stopRingtone).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByText('Từ chối')));
  expect(stopRingtone).toHaveBeenCalledTimes(1);
  expect(sent('CALL_RESPONSE')).toMatchObject([{ receiver_id: author.id, accepted: false, reason: 'declined' }]);
});

test.each([
  ['the caller hangs up', () => emit({ type: 'CALL_ENDED' })],
  ['it is answered in another tab', () => emit({ type: 'CALL_HANDLED_ELSEWHERE', caller_id: author.id })],
  ['nobody answers', () => wait(35000)],
])('the call screen closes and the ringtone stops when %s', async (_, end) => {
  await open({ isActive: false });
  await emit(callRequest);
  await end();
  expect(screen.queryByText('Từ chối')).toBeNull();
  expect(stopRingtone).toHaveBeenCalledTimes(1);
  await emit({ type: 'WEBRTC_SIGNAL', from_user_id: author.id, signal_type: 'answer', sdp: {} });
  expect(sent('CALL_RESPONSE')).toEqual([]);
});

test('accepting stops the ringtone while waiting for the microphone, and a call cancelled meanwhile stays closed', async () => {
  let allow;
  const track = { stop: vi.fn(), kind: 'audio' };
  vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), {
    mediaDevices: { getUserMedia: () => new Promise((resolve) => { allow = resolve; }) },
  }));
  await open({ isActive: false });
  await emit(callRequest);
  await act(async () => fireEvent.click(screen.getByText(/Chấp nhận|Trả lời|Nghe/)));
  expect(stopRingtone).toHaveBeenCalledTimes(1);
  await emit({ type: 'CALL_ENDED' });
  await act(async () => allow({ getTracks: () => [track], getAudioTracks: () => [track], getVideoTracks: () => [] }));
  expect(track.stop).toHaveBeenCalled();
  expect(sent('CALL_RESPONSE')).toEqual([]);
});

test('a group call rings until it ends, and messages wait behind it', async () => {
  await open({ isActive: false });
  await emit(groupInvite);
  expect(screen.getByText('Tham gia')).toBeTruthy();
  expect(startRingtone).toHaveBeenCalledTimes(1);
  await emit(newMessage(1, author, 'Chào'));
  expect(toast()).toBeNull();
  await emit({ type: 'GROUP_CALL_STATUS', conversation_id: 3, is_active: false });
  expect(screen.queryByText('Tham gia')).toBeNull();
  expect(stopRingtone).toHaveBeenCalledTimes(1);
});

test('a caller tab that is not in the call ignores the answer', async () => {
  await open({ isActive: false });
  await emit({ type: 'CALL_RESPONSE', accepted: false, reason: 'declined', from_user_id: author.id });
  await emit({ type: 'CALL_RESPONSE', accepted: true, from_user_id: author.id });
  expect(service.sendMessage).not.toHaveBeenCalled();
  expect(sent('WEBRTC_SIGNAL')).toEqual([]);
});

test('browser notifications appear only in the background and with permission', async () => {
  stubNotification('granted');
  await open();
  await emit(newMessage(2, other, 'Một'));
  expect(shownNotifications).toHaveLength(0);

  visibility = 'hidden';
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  service.markRead.mockClear();
  await emit(newMessage(1, author, 'Hai'));
  expect(service.markRead).not.toHaveBeenCalled();
  expect(shownNotifications[0]).toMatchObject({ title: author.name, options: { body: 'Hai', silent: true } });

  await emit(newMessage(2, other, 'Ba'));
  vi.spyOn(window, 'focus').mockImplementation(() => {});
  await act(async () => shownNotifications[1].onclick());
  expect(window.focus).toHaveBeenCalled();
  expect(screen.getByPlaceholderText(new RegExp(`Nhắn tin cho ${other.name}`))).toBeTruthy();

  await emit(callRequest);
  expect(shownNotifications[2]).toMatchObject({ title: author.name, options: { body: '📞 Cuộc gọi thoại đến', requireInteraction: true } });
  await emit({ type: 'CALL_ENDED' });
  expect(shownNotifications[2].close).toHaveBeenCalled();

  window.Notification.permission = 'denied';
  await emit(newMessage(2, other, 'Bốn'));
  expect(shownNotifications).toHaveLength(3);
});

test('permission is requested only from the settings button', async () => {
  await open();
  expect(window.Notification.requestPermission).not.toHaveBeenCalled();
  render(<DesktopNotificationSetting />);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật' })));
  expect(screen.getByText(/Đã bật trên trình duyệt này/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Bật' })).toBeNull();
});
