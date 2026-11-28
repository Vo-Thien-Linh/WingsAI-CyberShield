/**
 * Pure domain helpers for Group Chat creation, inbox filtering, and state updates.
 */

export function validateGroupCreation(name, selectedMembers) {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Vui lòng nhập tên nhóm' };
  }
  if (!Array.isArray(selectedMembers) || selectedMembers.length < 2) {
    return { valid: false, error: 'Vui lòng chọn ít nhất 2 bạn bè để tạo nhóm' };
  }
  return { valid: true, name: trimmed };
}

export function filterConversations(list, search) {
  const term = (search || '').toLowerCase();
  return (list || []).filter((c) => {
    const name = c.type === 'group' ? (c.name || '') : (c.user?.name || '');
    const username = c.type === 'group' ? '' : (c.user?.username || '');
    return name.toLowerCase().includes(term) || username.toLowerCase().includes(term);
  });
}

export function filterInboxConversations(list, tab, currentUserId) {
  return (list || []).filter((c) => {
    const isPendingForMe =
      c.status === 'pending' && c.initiatedBy !== currentUserId && c.type !== 'group';
    return tab === 'requests' ? isPendingForMe : !isPendingForMe;
  });
}

export function formatGroupMessage(rawMessage) {
  return {
    id: rawMessage.id,
    isSystem: rawMessage.media_type === 'system',
    senderName: rawMessage.sender_name,
    senderAvatar: rawMessage.sender_avatar,
    content: rawMessage.content,
  };
}

export function validateGroupNameUpdate(name) {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Tên nhóm không được để trống' };
  }
  if (trimmed.length > 100) {
    return { valid: false, error: 'Tên nhóm không được vượt quá 100 ký tự' };
  }
  return { valid: true, name: trimmed };
}

export function validateGroupAvatarFile(file) {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    return { valid: false, error: 'Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP, GIF)' };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { valid: false, error: 'Dung lượng ảnh tối đa là 5MB' };
  }
  return { valid: true };
}

export function applyGroupUpdatedEvent(prevConversations, updateEvent) {
  const updatedGroup = updateEvent?.conversation;
  if (!updatedGroup) return prevConversations;
  const convIdStr = String(updateEvent.conversation_id);
  return (prevConversations || []).map((c) => {
    if (String(c.id) !== convIdStr) return c;
    const newName = updatedGroup.name || c.name;
    const newAvatar = updatedGroup.avatar !== undefined ? updatedGroup.avatar : c.avatar;
    return {
      ...c,
      name: newName,
      avatar: newAvatar,
      memberCount: updatedGroup.member_count !== undefined ? updatedGroup.member_count : c.memberCount,
      user: {
        ...c.user,
        name: newName || c.user?.name,
        avatar: newAvatar || c.user?.avatar,
      },
    };
  });
}
