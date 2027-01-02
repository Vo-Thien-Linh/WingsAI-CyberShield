// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../../src/services/messageService', () => ({
  messageService: Object.fromEntries([
    'getConversations', 'getMessages', 'getUsersOnlineStatus', 'getOrCreateConversation', 'sendMessage',
    'recallMessage', 'setMessageReaction', 'markRead', 'getGroupCallStatus',
  ].map((name) => [name, vi.fn()])),
}));
vi.mock('../../src/api/client', async (original) => ({
  ...(await original()), fetchStories: vi.fn().mockResolvedValue({ data: [] }),
  fetchUserStoriesApi: vi.fn().mockResolvedValue({ data: [] }), fetchStoryByIdApi: vi.fn().mockResolvedValue({}),
  fetchStoryArchiveApi: vi.fn().mockResolvedValue({ data: [] }),
}));
vi.mock('../../src/utils/faceFilterLogic', async (original) => ({
  ...(await original()), preloadFaceFilterAi: vi.fn().mockResolvedValue(),
}));

import { messageService as service } from '../../src/services/messageService';
import MessagesView from '../../src/components/MessagesView';
import { author, installBrowserFixtures, TestSocket, viewer } from '../helpers/browser-fixtures';

const conversation = {
  id: 'c1', status: 'accepted', type: 'direct', initiated_by: viewer.id,
  user: { ...author, is_online: true, is_friend: true }, last_message: 'preview', last_message_at: '2026-12-07T10:00:00Z',
};
const message = (id, content, extra = {}) => ({
  id, conversation_id: 'c1', sender_id: author.id, receiver_id: viewer.id, sender_name: author.name, content,
  media_type: 'text', created_at: '2026-12-07T10:00:00Z', status: 'read', reply_to: null, reactions: [], ...extra,
});
const mine = { sender_id: viewer.id, receiver_id: author.id, sender_name: viewer.name };
const reaction = (user, type) => ({ user_id: user.id, user_name: user.name, reaction_type: type });
const row = (id) => document.querySelector(`[data-message-row="${id}"]`);
const summary = (id) => within(chips(id)).getByRole('button').getAttribute('aria-label');
const chips = (id) => within(row(id)).queryByTestId('message-reactions');
const input = () => screen.getByPlaceholderText(/Nhắn tin cho/);
const emit = (data) => act(async () => TestSocket.instances[0].emit('message', data));
const submit = (text) => act(async () => {
  fireEvent.change(input(), { target: { value: text } });
  fireEvent.submit(input().closest('form'));
});
const pick = async (id, label) => {
  fireEvent.click(within(row(id)).getByTitle('Thả cảm xúc'));
  const picker = screen.getByRole('group', { name: 'Chọn cảm xúc cho tin nhắn' });
  await act(async () => fireEvent.click(within(picker).getByRole('button', { name: label })));
};

async function open(messages) {
  service.getMessages.mockResolvedValue(messages);
  render(<MessagesView currentUser={viewer} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(60); });
}

beforeEach(() => {
  installBrowserFixtures();
  vi.useFakeTimers();
  for (const fn of Object.values(service)) fn.mockReset().mockResolvedValue({});
  service.getConversations.mockResolvedValue([conversation]);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('picking, and then re-picking, a reaction adds and removes it', async () => {
  service.setMessageReaction
    .mockResolvedValueOnce({ reactions: [reaction(viewer, 'love')] })
    .mockResolvedValueOnce({ reactions: [] });
  await open([message('m1', 'Chào bạn')]);
  await pick('m1', 'Yêu thích');
  expect(service.setMessageReaction).toHaveBeenLastCalledWith('m1', 'love');
  expect(summary('m1')).toBe('Cảm xúc: Yêu thích 1');
  expect(screen.queryByRole('group', { name: 'Chọn cảm xúc cho tin nhắn' })).toBeNull();

  await pick('m1', 'Yêu thích');
  expect(service.setMessageReaction).toHaveBeenLastCalledWith('m1', null);
  expect(chips('m1')).toBeNull();
});

test('a failed reaction restores the previous one', async () => {
  service.setMessageReaction.mockRejectedValue(new Error('mất mạng'));
  await open([message('m1', 'Chào', { reactions: [reaction(viewer, 'like'), reaction(author, 'like')] })]);
  await pick('m1', 'Buồn');
  expect(window.alert).toHaveBeenCalledWith('mất mạng');
  expect(summary('m1')).toBe('Cảm xúc: Thích 2');
});

test('realtime reactions replace the list, and picker closes on Escape or outside press', async () => {
  await open([message('m1', 'Chào')]);
  await emit({ type: 'MESSAGE_REACTION', conversation_id: 'c1', message_id: 'm1', reactions: [reaction(author, 'wow')] });
  expect(summary('m1')).toBe('Cảm xúc: Wow 1');

  const group = () => screen.queryByRole('group', { name: 'Chọn cảm xúc cho tin nhắn' });
  for (const close of [() => fireEvent.keyDown(document, { key: 'Escape' }), () => fireEvent.mouseDown(document.body)]) {
    fireEvent.click(within(row('m1')).getByTitle('Thả cảm xúc'));
    expect(group()).toBeTruthy();
    close();
    expect(group()).toBeNull();
  }
});

test('replying sends the original id, shows the quote, and jumps to the original', async () => {
  service.sendMessage.mockResolvedValue(message('m2', 'Đi chứ', mine));
  await open([message('m1', 'Mai đi không?')]);
  fireEvent.click(within(row('m1')).getByTitle('Trả lời tin nhắn này'));
  expect(screen.getByTestId('reply-composer-bar').textContent).toContain('Mai đi không?');
  await submit('Đi chứ');
  expect(service.sendMessage).toHaveBeenCalledWith(author.id, 'Đi chứ', null, 'text', null, 'm1');
  expect(screen.queryByTestId('reply-composer-bar')).toBeNull();

  const quote = screen.getByTestId('message-reply-quote');
  expect(quote.textContent).toContain('Mai đi không?');
  row('m1').scrollIntoView = vi.fn();
  vi.stubGlobal('CSS', { escape: (value) => value });
  fireEvent.click(quote);
  expect(row('m1').scrollIntoView).toHaveBeenCalled();
  expect(row('m1').className).toContain('bg-blue-100/80');
  await act(async () => { await vi.advanceTimersByTimeAsync(1500); });
  expect(row('m1').className).not.toContain('bg-blue-100/80');
});

test('cancelled replies are not sent, and retry keeps the quoted message', async () => {
  await open([message('m1', 'Gốc')]);
  fireEvent.click(within(row('m1')).getByTitle('Trả lời tin nhắn này'));
  fireEvent.click(screen.getByTitle('Hủy trả lời'));
  service.sendMessage.mockResolvedValueOnce(message('m2', 'Thường', mine));
  await submit('Thường');
  expect(service.sendMessage).toHaveBeenLastCalledWith(author.id, 'Thường', null, 'text');

  fireEvent.click(within(row('m1')).getByTitle('Trả lời tin nhắn này'));
  service.sendMessage.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(message('m3', 'Lại', mine));
  await submit('Lại');
  await act(async () => fireEvent.click(screen.getByTitle('Nhấn để gửi lại tin nhắn này')));
  expect(service.sendMessage).toHaveBeenLastCalledWith(author.id, 'Lại', null, 'text', null, 'm1');
});

test('group replies use the conversation id', async () => {
  service.getConversations.mockResolvedValue([{ ...conversation, type: 'group', name: 'Nhóm', user: null, members: [viewer, author] }]);
  service.sendMessage.mockResolvedValue(message('m2', 'Ok', mine));
  await open([message('m1', 'Họp')]);
  fireEvent.click(within(row('m1')).getByTitle('Trả lời tin nhắn này'));
  await submit('Ok');
  expect(service.sendMessage).toHaveBeenCalledWith(null, 'Ok', null, 'text', 'c1', 'm1');
});

test('recalling the original hides its text everywhere and cancels a pending reply', async () => {
  const replyTo = { id: 'm1', sender_id: author.id, sender_name: author.name, content: 'Bí mật', media_type: 'text', is_recalled: false };
  await open([message('m1', 'Bí mật', { reactions: [reaction(viewer, 'like')] }), message('m2', 'Trả lời', { ...mine, reply_to: replyTo })]);
  fireEvent.click(within(row('m1')).getByTitle('Trả lời tin nhắn này'));
  await emit({ type: 'MESSAGE_RECALLED', conversation_id: 'c1', message_id: 'm1' });
  expect(screen.queryByText(/Bí mật/)).toBeNull();
  expect(screen.getByTestId('message-reply-quote').textContent).toContain('thu hồi');
  expect(screen.queryByTestId('reply-composer-bar')).toBeNull();
  expect(chips('m1')).toBeNull();
  expect(within(row('m1')).queryByTitle('Thả cảm xúc')).toBeNull();
});

test('incoming replies render their quote, with labels for media originals', async () => {
  const quoted = (media_type, content) => ({ id: 'm1', sender_id: viewer.id, sender_name: viewer.name, content, media_type });
  await open([message('m1', 'Ảnh', mine), ...['image', 'file', 'call_log'].map((type, i) => message(`r${i}`, `t${i}`, { reply_to: quoted(type, 'nội dung') }))]);
  await emit({ type: 'NEW_MESSAGE', conversation_id: 'c1', message: message('m9', 'Mới', { reply_to: quoted('text', 'Gốc đây') }) });
  const texts = screen.getAllByTestId('message-reply-quote').map((q) => q.textContent);
  expect(texts).toEqual(['Bạn[Hình ảnh] nội dung', 'Bạn[Tệp tin] nội dung', 'Bạn[Cuộc gọi] nội dung', 'BạnGốc đây']);
});

test('blocked conversations offer neither reactions nor replies', async () => {
  service.getConversations.mockResolvedValue([{ ...conversation, status: 'blocked', blocked_by: author.id }]);
  await open([message('m1', 'Chào', { reactions: [reaction(author, 'like')] })]);
  expect(screen.queryByTitle('Thả cảm xúc')).toBeNull();
  expect(screen.queryByTitle('Trả lời tin nhắn này')).toBeNull();
  expect(summary('m1')).toBe('Cảm xúc: Thích 1');
});

test('reaction icons show no count until hover or focus reveals who reacted', async () => {
  const third = { id: 'u3', name: 'Người Ba' };
  await open([message('m1', 'Chào', { reactions: [reaction(author, 'love'), reaction(viewer, 'love'), reaction(third, 'wow')] })]);
  const details = () => screen.queryByTestId('message-reaction-details');
  expect(chips('m1').textContent).toBe('❤️😮');
  expect(details()).toBeNull();

  fireEvent.mouseEnter(chips('m1'));
  expect(within(details()).getAllByRole('listitem').map((li) => li.textContent)).toEqual([`❤️2${author.name}, Bạn`, '😮1Người Ba']);
  fireEvent.mouseLeave(chips('m1'));
  expect(details()).toBeNull();

  const button = within(chips('m1')).getByRole('button');
  fireEvent.focus(button);
  expect(details()).toBeTruthy();
  fireEvent.blur(button);
  expect(details()).toBeNull();
});

test('new reaction kinds are added at the outer corner: left on own messages, right on others', async () => {
  const reactions = [reaction(author, 'wow'), reaction(viewer, 'like')];
  await open([message('m1', 'Của bạn ấy', { reactions }), message('m2', 'Của tôi', { ...mine, reactions })]);
  const icons = (id) => within(chips(id)).getByRole('button').textContent;
  expect(icons('m1')).toBe('😮👍');
  expect(chips('m1').className).toContain('justify-end');
  expect(icons('m2')).toBe('👍😮');
  expect(chips('m2').className).toContain('justify-start');

  const next = [...reactions, reaction({ id: 'u3', name: 'Ba' }, 'love')];
  for (const id of ['m1', 'm2']) await emit({ type: 'MESSAGE_REACTION', conversation_id: 'c1', message_id: id, reactions: next });
  expect(icons('m1')).toBe('😮👍❤️');
  expect(icons('m2')).toBe('❤️👍😮');
});
