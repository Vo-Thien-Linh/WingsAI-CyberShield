// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { installBrowserFixtures, author, viewer, post } from '../helpers/browser-fixtures';
import { t } from '../../src/utils/i18n';
import FriendsView from '../../src/components/FriendsView';
import AddGroupMemberModal from '../../src/components/AddGroupMemberModal';
import HashtagView from '../../src/components/HashtagView';
import { fetchHashtagPosts } from '../../src/api/client';
import { friendService as friends } from '../../src/services/friendService';
import { messageService as messages } from '../../src/services/messageService';

vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendsList: vi.fn(), getFriendRequests: vi.fn(), getFriendSuggestions: vi.fn(),
    acceptFriendRequest: vi.fn(), rejectFriendRequest: vi.fn(), unfriend: vi.fn(),
    sendFriendRequest: vi.fn(), cancelSentRequest: vi.fn(),
  },
}));
vi.mock('../../src/services/messageService', () => ({
  messageService: { getOrCreateConversation: vi.fn(), addMembersToGroup: vi.fn() },
}));
vi.mock('../../src/api/client', async (load) => ({
  ...await load(), fetchHashtagPosts: vi.fn(),
}));

const friend = { ...viewer, id: 'friend-3', name: 'Bạn đã kết nối', username: 'connected' };
const group = { id: 'group-1', name: 'Nhóm QA', members: [{ id: friend.id }] };
const mutual = [{ ...viewer, name: 'Bạn chung' }];
const settle = () => act(async () => {});
const button = (key) => screen.getByRole('button', { name: t(key) });

beforeEach(() => {
  installBrowserFixtures();
  for (const mock of [...Object.values(friends), ...Object.values(messages), fetchHashtagPosts]) {
    mock.mockReset().mockResolvedValue({});
  }
  friends.getFriendsList.mockResolvedValue([friend]);
  friends.getFriendRequests.mockResolvedValue([{ id: 'request-1', user: author, mutual_friends: mutual }]);
  friends.getFriendSuggestions.mockResolvedValue([{ ...author, mutual_friends: mutual }]);
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('accepting a request opens a server conversation and adds the friend to the list', async () => {
  render(<FriendsView />);
  await settle();
  await act(async () => fireEvent.click(button('friends.accept')));
  expect(friends.acceptFriendRequest).toHaveBeenCalledWith('request-1');
  expect(messages.getOrCreateConversation).toHaveBeenCalledWith(author.id);
  fireEvent.click(screen.getByRole('button', { name: new RegExp(t('friends.all_friends')) }));
  expect(screen.getByText(author.full_name)).toBeTruthy();
});

test('declining a request removes only the request and makes no chat', async () => {
  render(<FriendsView />);
  await settle();
  await act(async () => fireEvent.click(button('friends.delete_request')));
  expect(friends.rejectFriendRequest).toHaveBeenCalledWith('request-1');
  expect(messages.getOrCreateConversation).not.toHaveBeenCalled();
  expect(screen.getByText(t('friends.no_requests'))).toBeTruthy();
});

test('friends can be found by handle, opened, messaged, and removed with confirmation', async () => {
  const openChat = vi.fn();
  const openProfile = vi.fn();
  render(<FriendsView initialTab="all" onOpenChat={openChat} onOpenProfile={openProfile} />);
  await settle();
  const input = screen.getByPlaceholderText(t('friends.search_placeholder'));
  fireEvent.change(input, { target: { value: 'absent' } });
  expect(screen.queryByText(friend.name)).toBeNull();
  fireEvent.change(input, { target: { value: 'connected' } });
  fireEvent.click(screen.getByText(friend.name));
  fireEvent.click(button('friends.message'));
  expect(openProfile).toHaveBeenCalledWith(expect.objectContaining({ id: friend.id }));
  expect(openChat).toHaveBeenCalledWith(expect.objectContaining({ id: friend.id }));
  window.confirm.mockReturnValueOnce(false);
  fireEvent.click(screen.getByTitle('Hủy kết bạn'));
  expect(friends.unfriend).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(screen.getByTitle('Hủy kết bạn')));
  expect(friends.unfriend).toHaveBeenCalledWith(friend.id);
});

test('sending and cancelling a suggestion updates the selected request', async () => {
  friends.sendFriendRequest.mockResolvedValue({ data: { status: 'accepted' } });
  render(<FriendsView initialTab="suggestions" />);
  await settle();
  await act(async () => fireEvent.click(button('friends.add_friend')));
  expect(friends.sendFriendRequest).toHaveBeenCalledWith(author.id);
  expect(messages.getOrCreateConversation).toHaveBeenCalledWith(author.id);
  const suggestion = screen.getByText(author.name).closest('.group');
  const cancel = [...(suggestion || document).querySelectorAll('button')]
    .find((element) => /Đã gửi|Thu hồi|Hủy/i.test(element.textContent));
  expect(cancel).toBeTruthy();
  await act(async () => fireEvent.click(cancel));
  expect(friends.cancelSentRequest).toHaveBeenCalledWith(author.id);
  fireEvent.click(screen.getByTitle('Xóa gợi ý này'));
  expect(screen.queryByText(author.name)).toBeNull();
});

test('group invite searches eligible friends and passes selected IDs to the service', async () => {
  const close = vi.fn();
  const added = vi.fn();
  friends.getFriendsList.mockResolvedValue([friend, author]);
  messages.addMembersToGroup.mockResolvedValue({ ...group, memberCount: 2 });
  render(<AddGroupMemberModal isOpen conversation={group} onClose={close} onMembersAdded={added} />);
  await settle();
  expect(screen.queryByText(friend.name)).toBeNull();
  const input = screen.getByPlaceholderText('Tìm kiếm bạn bè theo tên...');
  fireEvent.change(input, { target: { value: 'absent' } });
  expect(screen.getByText(/Không tìm thấy bạn bè phù hợp/)).toBeTruthy();
  fireEvent.change(input, { target: { value: author.username } });
  fireEvent.click(screen.getByText(author.name));
  expect(screen.getByText('Đã chọn: 1')).toBeTruthy();
  await act(async () => fireEvent.click(screen.getAllByRole('button').at(-1)));
  expect(messages.addMembersToGroup).toHaveBeenCalledWith(group.id, [author.id]);
  expect(added).toHaveBeenCalledWith(expect.objectContaining({ memberCount: 2 }));
  expect(close).toHaveBeenCalledOnce();
});

test('invite service failures show feedback and retain the selection for retry', async () => {
  friends.getFriendsList.mockResolvedValue([author]);
  messages.addMembersToGroup.mockRejectedValue(Error('Không thể thêm lúc này'));
  const close = vi.fn();
  render(<AddGroupMemberModal isOpen conversation={group} onClose={close} />);
  await settle();
  fireEvent.click(screen.getByText(author.name));
  await act(async () => fireEvent.click(screen.getAllByRole('button').at(-1)));
  expect(screen.getByText('Không thể thêm lúc này')).toBeTruthy();
  expect(screen.getByText('Đã chọn: 1')).toBeTruthy();
  expect(close).not.toHaveBeenCalled();
});

test('hashtag navigation keeps the locally refreshed version of a server post', async () => {
  const back = vi.fn();
  fetchHashtagPosts.mockResolvedValue({ data: [post] });
  render(<HashtagView tag="qa" currentUser={viewer} allPosts={[{ ...post, content: 'Phiên bản vừa cập nhật' }]} onBack={back} />);
  await settle();
  expect(fetchHashtagPosts).toHaveBeenCalledWith({ tag: 'qa', userId: viewer.id });
  expect(screen.getByText('Phiên bản vừa cập nhật')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Quay lại' }));
  expect(back).toHaveBeenCalledOnce();
});

test.each([null, new Error('Hashtag tạm lỗi')])('hashtag handles unavailable or empty results (%s)', async error => {
  if (error) fetchHashtagPosts.mockRejectedValue(error);
  else fetchHashtagPosts.mockResolvedValue({ data: null });
  render(<HashtagView tag="empty" />);
  await settle();
  expect(screen.getByText(error?.message || /Chưa có bài viết nào/)).toBeTruthy();
});
