/**
 * Pure domain helpers for direct & group messaging: links, image attachments,
 * emoji insertion, message recall, and conversation block/unblock state.
 */
import { REACTIONS } from './reactionLogic';

export const RECALLED_MESSAGE_TEXT = 'Tin nhắn đã được thu hồi';

export function extractUrlsAndDomain(text) {
  if (!text) return { urls: [], primaryDomain: null };
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const urls = text.match(urlRegex) || [];
  let primaryDomain = null;
  if (urls.length > 0) {
    try {
      primaryDomain = new URL(urls[0]).hostname;
    } catch {
      primaryDomain = urls[0];
    }
  }
  return { urls, primaryDomain };
}

export function validateImageAttachment(file) {
  if (!file) return { valid: false, error: 'Không tìm thấy tệp' };
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    return { valid: false, error: 'Vui lòng chọn tệp hình ảnh hợp lệ (PNG, JPG, WebP, GIF)' };
  }
  const maxBytes = 5 * 1024 * 1024; // 5MB
  if (file.size > maxBytes) {
    return { valid: false, error: 'Dung lượng ảnh tối đa là 5MB' };
  }
  return { valid: true };
}

export function insertEmojiAtCursor(currentText, emoji, cursorIndex = null) {
  if (cursorIndex === null || cursorIndex === undefined) {
    return currentText + emoji;
  }
  return currentText.slice(0, cursorIndex) + emoji + currentText.slice(cursorIndex);
}

export function applyRecallToMessages(messages, recalledMessageId) {
  return (messages || []).map((m) => {
    if (String(m.id) === String(recalledMessageId)) {
      return {
        ...m,
        text: RECALLED_MESSAGE_TEXT,
        isRecalled: true,
        mediaUrl: null,
        status: 'recalled',
        reactions: [],
      };
    }
    // Các tin đã trả lời tin này không được tiếp tục hiển thị nội dung gốc
    if (m.replyTo && String(m.replyTo.id) === String(recalledMessageId)) {
      return { ...m, replyTo: { ...m.replyTo, text: RECALLED_MESSAGE_TEXT, isRecalled: true } };
    }
    return m;
  });
}

/** Chuyển danh sách cảm xúc từ API sang dạng dùng trong giao diện. */
export function mapServerReactions(reactions) {
  return (Array.isArray(reactions) ? reactions : []).map((r) => ({
    userId: String(r.user_id),
    userName: r.user_name || 'Người dùng',
    type: r.reaction_type,
  }));
}

/** Chuyển phần trích dẫn tin gốc từ API sang dạng dùng trong giao diện. */
export function mapServerReply(replyTo, currentUserId) {
  if (!replyTo) return null;
  return {
    id: replyTo.id,
    isMine: String(replyTo.sender_id) === String(currentUserId),
    senderName: replyTo.sender_name || 'Người dùng',
    text: replyTo.content || '',
    mediaType: replyTo.media_type || 'text',
    isRecalled: Boolean(replyTo.is_recalled),
  };
}

export function getMyMessageReaction(reactions, currentUserId) {
  return (reactions || []).find((r) => r.userId === String(currentUserId))?.type || null;
}

/** Đặt (hoặc bỏ, khi type = null) cảm xúc của một người, giữ nguyên cảm xúc của người khác. */
export function withUserReaction(reactions, user, type) {
  const list = reactions || [];
  const userId = String(user.id);
  if (!type) return list.filter((r) => r.userId !== userId);
  if (list.some((r) => r.userId === userId)) {
    return list.map((r) => (r.userId === userId ? { ...r, type } : r));
  }
  return [...list, { userId, userName: user.name || 'Bạn', type }];
}

/** Gom cảm xúc theo loại (loại được thả trước đứng trước): số lượng và tên người thả. */
export function groupMessageReactions(reactions, currentUserId) {
  const groups = new Map();
  for (const item of reactions || []) {
    const reaction = REACTIONS.find((r) => r.id === item.type);
    if (!reaction) continue;
    if (!groups.has(item.type)) groups.set(item.type, { ...reaction, count: 0, names: [] });
    const group = groups.get(item.type);
    group.count += 1;
    group.names.push(item.userId === String(currentUserId) ? 'Bạn' : item.userName);
  }
  return [...groups.values()];
}

export function updateMessageReactions(messages, messageId, updater) {
  return (messages || []).map((m) =>
    String(m.id) === String(messageId) && !m.isRecalled
      ? { ...m, reactions: updater(m.reactions || []) }
      : m
  );
}

/** Tin đã lưu trên server, chưa thu hồi và không phải thông báo hệ thống. */
export function canInteractWithMessage(message) {
  if (!message || message.isRecalled || message.mediaType === 'system') return false;
  return message.status !== 'sending' && message.status !== 'failed';
}

export function applyRecallToConversations(conversations, conversationId) {
  return (conversations || []).map((c) =>
    String(c.id) === String(conversationId)
      ? {
          ...c,
          lastMessage: RECALLED_MESSAGE_TEXT,
        }
      : c
  );
}

export function applyBlockToConversation(conversation, blockerId) {
  return {
    ...conversation,
    status: 'blocked',
    blockedBy: blockerId,
  };
}

export function applyUnblockToConversation(conversation) {
  return {
    ...conversation,
    status: 'accepted',
    blockedBy: null,
  };
}

export function canSendMessage(conversation) {
  if (!conversation) return false;
  if (conversation.status === 'blocked') return false;
  return true;
}
