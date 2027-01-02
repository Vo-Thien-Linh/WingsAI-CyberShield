// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { messageService as service } from '../../src/services/messageService';

const operations = [
  ['getConversations', [], '/conversations?tab=accepted', 'GET', undefined, null],
  ['getConversations', [null], '/conversations', 'GET', undefined, null],
  ['getUsersOnlineStatus', [['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002']], '/users/online-status?user_ids=00000000-0000-4000-8000-000000000001%2C00000000-0000-4000-8000-000000000002', 'GET', undefined, {}],
  ['getMessages', ['c1'], '/conversations/c1', 'GET', undefined, null],
  ['getOrCreateConversation', ['u2'], '/conversations/with/u2', 'POST', undefined, null],
  ['createGroup', [' Friends ', ['u2', 'u3'], '/image.png'], '/groups', 'POST', { name: 'Friends', member_ids: ['u2', 'u3'], avatar_url: '/image.png' }, 'throw'],
  ['updateGroup', ['c1', { name: ' New name ', avatarUrl: '/new.png' }], '/groups/c1', 'PUT', { name: 'New name', avatar_url: '/new.png' }, 'throw'],
  ['addMembersToGroup', ['c1', ['u4']], '/groups/c1/members', 'POST', { member_ids: ['u4'] }, 'throw'],
  ['updateMemberRole', ['c1', 'u2', 'admin'], '/groups/c1/members/u2/role', 'PUT', { role: 'admin' }, 'throw'],
  ['removeMember', ['c1', 'u2'], '/groups/c1/members/u2', 'DELETE', undefined, 'throw'],
  ['sendMessage', ['u2', ' Hello ', '/photo.png', 'image', 'c1'], '/send', 'POST', { receiver_id: 'u2', conversation_id: 'c1', content: 'Hello', media_url: '/photo.png', media_type: 'image' }, 'throw'],
  ['sendMessage', ['u2', 'Ok', null, 'text', null, 7], '/send', 'POST', { receiver_id: 'u2', conversation_id: null, content: 'Ok', media_url: null, media_type: 'text', reply_to_id: 7 }, 'throw'],
  ['setMessageReaction', ['m1', 'love'], '/messages/m1/reaction', 'PUT', { reaction_type: 'love' }, 'throw'],
  ['setMessageReaction', ['m1', null], '/messages/m1/reaction', 'DELETE', undefined, 'throw'],
  ['recallMessage', ['m1'], '/messages/m1/recall', 'POST', undefined, 'throw'],
  ['blockConversation', ['c1'], '/conversations/c1/block', 'POST', undefined, false],
  ['unblockConversation', ['c1'], '/conversations/c1/unblock', 'POST', undefined, false],
  ['markRead', ['c1'], '/conversations/c1/read', 'PUT', undefined, undefined],
  ['acceptConversation', ['c1'], '/conversations/c1/accept', 'PUT', undefined, false],
  ['declineConversation', ['c1'], '/conversations/c1', 'DELETE', undefined, false],
  ['getGroupCallStatus', ['c1'], '/groups/c1/call-status', 'GET', undefined, null],
  ['startGroupCall', ['c1', 'audio'], '/groups/c1/start-call', 'POST', { call_type: 'audio' }, null],
  ['joinGroupCall', ['c1'], '/groups/c1/join-call', 'POST', undefined, null],
  ['leaveGroupCall', ['c1'], '/groups/c1/leave-call', 'POST', undefined, false],
];
const result = { id: 'result-1', messages: [] };
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('nexussocial_token', 'header.payload.signature');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => result }));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test.each(operations)('%s sends the expected authenticated request to %s', async (name, args, path, method, body) => {
  const value = await service[name](...args);
  expect(value).toEqual(['blockConversation', 'unblockConversation', 'acceptConversation', 'declineConversation', 'leaveGroupCall'].includes(name) ? true : name === 'markRead' ? undefined : result);
  const [url, options] = fetch.mock.calls[0];
  expect(url).toBe(`/api/v1/messages${path}`);
  expect(options.method || 'GET').toBe(method);
  expect(options.headers.Authorization).toBe('Bearer header.payload.signature');
  if (body) expect(JSON.parse(options.body)).toEqual(body);
});
test.each(operations)('%s handles an unauthorized response (%s)', async (name, args, path, method, body, failure) => {
  fetch.mockResolvedValue({ ok: false, json: async () => ({ detail: 'Không được phép' }) });
  if (failure === 'throw') await expect(service[name](...args)).rejects.toThrow('Không được phép');
  else expect(await service[name](...args)).toEqual(failure);
});
test.each(operations)('%s handles network failure (%s)', async (name, args, path, method, body, failure) => {
  fetch.mockRejectedValue(new TypeError('offline'));
  if (failure === 'throw') await expect(service[name](...args)).rejects.toThrow('offline');
  else expect(await service[name](...args)).toEqual(failure);
});
test.each(operations)('%s does not contact the server without a valid session (%s)', async (name, args, path, method, body, failure) => {
  localStorage.removeItem('nexussocial_token');
  if (failure === 'throw') await expect(service[name](...args)).rejects.toThrow('đăng nhập');
  else expect(await service[name](...args)).toEqual(failure);
  expect(fetch).not.toHaveBeenCalled();
});
test.each(['createGroup', 'updateGroup', 'addMembersToGroup', 'updateMemberRole', 'removeMember', 'sendMessage', 'recallMessage'])('%s handles invalid JSON error bodies', async (name) => {
  const [,args] = operations.find(([op]) => op === name);
  fetch.mockResolvedValue({ ok: false, json: async () => { throw new SyntaxError('not JSON'); } });
  await expect(service[name](...args)).rejects.toThrow('Không thể');
});
test('omitted and empty group/message fields preserve API defaults', async () => {
  await service.createGroup(null, []);
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({ name: '', member_ids: [], avatar_url: null });
  await service.updateGroup('c1');
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({});
  await service.updateGroup('c1', { name: null });
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({ name: '' });
  await service.sendMessage(null);
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({ receiver_id: null, conversation_id: null, content: '', media_url: null, media_type: 'text' });
  await service.startGroupCall('c1');
  expect(JSON.parse(fetch.mock.lastCall[1].body)).toEqual({ call_type: 'video' });
});
test('empty IDs, bad tokens and empty status queries do not generate malformed requests', async () => {
  for (const name of ['getMessages','getOrCreateConversation','blockConversation','unblockConversation','markRead','acceptConversation','declineConversation','getGroupCallStatus','startGroupCall','joinGroupCall','leaveGroupCall']) await service[name](null);
  await expect(service.recallMessage(null)).rejects.toThrow();
  expect(await service.getUsersOnlineStatus([])).toEqual({});
  expect(await service.getUsersOnlineStatus(null)).toEqual({});
  localStorage.setItem('nexussocial_token', 'invalid');
  expect(await service.getConversations()).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
