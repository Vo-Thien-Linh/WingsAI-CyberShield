/**
 * Pure domain helpers for direct & group messaging: links, image attachments,
 * emoji insertion, message recall, and conversation block/unblock state.
 */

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
  return (messages || []).map((m) =>
    String(m.id) === String(recalledMessageId)
      ? {
          ...m,
          text: RECALLED_MESSAGE_TEXT,
          isRecalled: true,
          mediaUrl: null,
          status: 'recalled',
        }
      : m
  );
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
