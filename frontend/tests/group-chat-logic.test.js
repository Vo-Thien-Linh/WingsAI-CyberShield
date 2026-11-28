import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateGroupCreation,
  filterConversations,
  filterInboxConversations,
  formatGroupMessage,
  validateGroupNameUpdate,
  validateGroupAvatarFile,
  applyGroupUpdatedEvent,
} from '../src/utils/groupChatLogic.js';

describe('Group Chat domain utils (real src/utils/groupChatLogic.js)', () => {
  test('client validation rejects empty group name', () => {
    assert.deepEqual(validateGroupCreation('', ['user-1', 'user-2']), {
      valid: false,
      error: 'Vui lòng nhập tên nhóm',
    });
    assert.deepEqual(validateGroupCreation('   ', ['user-1', 'user-2']), {
      valid: false,
      error: 'Vui lòng nhập tên nhóm',
    });
  });

  test('client validation requires at least 2 members selected', () => {
    assert.deepEqual(validateGroupCreation('Nhóm 1 bạn', ['user-1']), {
      valid: false,
      error: 'Vui lòng chọn ít nhất 2 bạn bè để tạo nhóm',
    });
    assert.deepEqual(validateGroupCreation('Nhóm Đồ Án', ['user-1', 'user-2']), {
      valid: true,
      name: 'Nhóm Đồ Án',
    });
    assert.deepEqual(validateGroupCreation('Nhóm Bạn Bè', ['user-1', 'user-2', 'user-3']), {
      valid: true,
      name: 'Nhóm Bạn Bè',
    });
  });

  test('conversations list search matches group name and direct user', () => {
    const conversations = [
      { id: '1', type: 'direct', user: { name: 'Alice Nguyen', username: 'alice' } },
      { id: '2', type: 'group', name: 'Nhóm Bạn Thân Đại Học', user: null },
      { id: '3', type: 'direct', user: { name: 'Bob Tran', username: 'bob' } },
      { id: '4', type: 'group', name: 'Dự Án Tốt Nghiệp', user: null },
    ];

    assert.equal(filterConversations(conversations, 'Đại Học')[0].id, '2');
    assert.equal(filterConversations(conversations, 'alice')[0].id, '1');
    assert.equal(filterConversations(conversations, 'tốt nghiệp')[0].id, '4');
  });

  test('groups are always present in main inbox and excluded from requests tab', () => {
    const currentUserId = 'user-current';
    const conversations = [
      { id: '1', type: 'direct', status: 'pending', initiatedBy: 'user-other' },
      { id: '2', type: 'direct', status: 'accepted', initiatedBy: 'user-current' },
      { id: '3', type: 'group', status: 'accepted', initiatedBy: 'user-other' },
      { id: '4', type: 'group', status: 'accepted', initiatedBy: 'user-current' },
    ];

    const mainList = filterInboxConversations(conversations, 'main', currentUserId);
    assert.equal(mainList.length, 3);
    assert.ok(mainList.some((c) => c.id === '3'));
    assert.ok(mainList.some((c) => c.id === '4'));

    const requestsList = filterInboxConversations(conversations, 'requests', currentUserId);
    assert.equal(requestsList.length, 1);
    assert.equal(requestsList[0].id, '1');
  });

  test('formatGroupMessage identifies system messages vs regular messages', () => {
    const formatted = [
      formatGroupMessage({
        id: 101,
        sender_id: 'user-1',
        sender_name: 'Alice Nguyen',
        sender_avatar: 'https://example.com/alice.png',
        content: 'Alice Nguyen đã tạo nhóm "Nhóm Học Tập"',
        media_type: 'system',
      }),
      formatGroupMessage({
        id: 102,
        sender_id: 'user-2',
        sender_name: 'Bob Tran',
        sender_avatar: 'https://example.com/bob.png',
        content: 'Chào cả nhóm!',
        media_type: 'text',
      }),
    ];

    assert.equal(formatted[0].isSystem, true);
    assert.equal(formatted[0].content, 'Alice Nguyen đã tạo nhóm "Nhóm Học Tập"');
    assert.equal(formatted[1].isSystem, false);
    assert.equal(formatted[1].senderName, 'Bob Tran');
  });

  test('group name update validation rejects empty and overlong names', () => {
    assert.deepEqual(validateGroupNameUpdate(''), {
      valid: false,
      error: 'Tên nhóm không được để trống',
    });
    assert.deepEqual(validateGroupNameUpdate('   '), {
      valid: false,
      error: 'Tên nhóm không được để trống',
    });
    assert.deepEqual(validateGroupNameUpdate(null), {
      valid: false,
      error: 'Tên nhóm không được để trống',
    });
    assert.equal(validateGroupNameUpdate('a'.repeat(101)).valid, false);
    assert.deepEqual(validateGroupNameUpdate('Nhóm Dự Án Mới'), {
      valid: true,
      name: 'Nhóm Dự Án Mới',
    });
  });

  test('group avatar validation enforces image type and 5MB size limit', () => {
    assert.deepEqual(validateGroupAvatarFile({ type: 'application/pdf', size: 1024 }), {
      valid: false,
      error: 'Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP, GIF)',
    });
    assert.deepEqual(validateGroupAvatarFile({ type: 'image/jpeg', size: 6 * 1024 * 1024 }), {
      valid: false,
      error: 'Dung lượng ảnh tối đa là 5MB',
    });
    assert.deepEqual(validateGroupAvatarFile({ type: 'image/png', size: 2 * 1024 * 1024 }), {
      valid: true,
    });
  });

  test('GROUP_UPDATED event updates target group without mutating other conversations', () => {
    const prevConversations = [
      {
        id: '32',
        type: 'group',
        name: 'Nhóm Cũ',
        avatar: null,
        memberCount: 3,
        user: { id: 'group_32', name: 'Nhóm Cũ', avatar: 'default.png' },
      },
      {
        id: '33',
        type: 'direct',
        name: null,
        avatar: null,
        user: { id: 'user_2', name: 'Bob', avatar: 'bob.png' },
      },
    ];

    const nextConversations = applyGroupUpdatedEvent(prevConversations, {
      type: 'GROUP_UPDATED',
      conversation_id: 32,
      conversation: {
        id: 32,
        name: 'Nhóm Siêu Cấp Vip',
        avatar: 'https://example.com/new-avatar.png',
        member_count: 4,
      },
    });

    const updatedTarget = nextConversations.find((c) => c.id === '32');
    assert.equal(updatedTarget.name, 'Nhóm Siêu Cấp Vip');
    assert.equal(updatedTarget.avatar, 'https://example.com/new-avatar.png');
    assert.equal(updatedTarget.memberCount, 4);
    assert.equal(updatedTarget.user.name, 'Nhóm Siêu Cấp Vip');
    assert.equal(updatedTarget.user.avatar, 'https://example.com/new-avatar.png');
    assert.equal(nextConversations.find((c) => c.id === '33').user.name, 'Bob');
  });
});
