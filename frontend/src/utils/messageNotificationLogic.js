const PREF_KEYS = { messages: 'notify_messages', calls: 'notify_calls', sound: 'sound_enabled' };

/** Ghép cài đặt thông báo; cài đặt nào không có trong dữ liệu thì giữ nguyên giá trị cũ (mặc định bật). */
export function readNotifyPrefs(settings, previous = { messages: true, calls: true, sound: true }) {
  return Object.fromEntries(Object.entries(PREF_KEYS).map(([name, key]) => [
    name,
    typeof settings?.[key] === 'boolean' ? settings[key] : previous[name],
  ]));
}

// Nhật ký cuộc gọi mà người nhận đã không nghe được. Cuộc gọi đã kết thúc hoặc đã từ chối thì không cần báo.
const MISSED_CALL_LOG = /nhỡ|đã hủy|nhận bận|không trực tuyến/i;

function describeMessage(message, formatPreview, isEn) {
  const text = formatPreview(message.content || '').trim();
  if (message.media_type === 'image') return `📷 ${text || (isEn ? 'Sent a photo' : 'Đã gửi một hình ảnh')}`;
  if (message.media_url) return `📎 ${text || (isEn ? 'Sent a file' : 'Đã gửi một tệp tin')}`;
  return text;
}

function describeMissedCall(message, isGroup, isEn) {
  const isVideo = /video/i.test(message.content);
  if (isEn) return `📞 Missed ${isGroup ? 'group ' : ''}${isVideo ? 'video' : 'voice'} call`;
  return `📞 Cuộc gọi ${isVideo ? 'video' : 'thoại'} ${isGroup ? 'nhóm ' : ''}nhỡ`;
}

/** Nội dung thông báo cho một tin nhắn vừa nhận, hoặc null nếu tin đó không cần báo. */
export function buildMessageNotification({ message, conversationId, conversation, currentUserId, formatPreview = (text) => text, isEn = false }) {
  if (!message || String(message.sender_id) === String(currentUserId)) return null;
  if (message.is_recalled || message.media_type === 'system') return null;

  const isMissedCall = message.media_type === 'call_log';
  if (isMissedCall && !MISSED_CALL_LOG.test(message.content || '')) return null;

  const isGroup = conversation?.type === 'group';
  const senderName = message.sender_name || conversation?.user?.name || (isEn ? 'User' : 'Người dùng');
  const body = isMissedCall
    ? describeMissedCall(message, /nhóm/i.test(message.content), isEn)
    : describeMessage(message, formatPreview, isEn);

  return {
    id: String(message.id),
    conversationId: String(conversationId),
    kind: isMissedCall ? 'call' : 'message',
    title: isGroup ? (conversation.name || senderName) : senderName,
    avatar: (isGroup && conversation.avatar) || message.sender_avatar || conversation?.user?.avatar || null,
    body: isGroup && !isMissedCall ? `${senderName}: ${body}` : body,
  };
}
