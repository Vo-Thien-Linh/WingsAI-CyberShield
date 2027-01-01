import { getHashtagHighlightParts } from './hashtagHighlight.js';

export const POST_DRAFT_PREFIX = 'wings_post_draft_';

export const FEELING_OPTIONS = [
  '😊 Đang cảm thấy vui vẻ',
  '🥳 Hào hứng',
  '🥰 Biết ơn',
  '😌 Thư giãn',
  '🤔 Đang suy ngẫm',
  '☕ Đang uống cà phê',
  '💻 Đang làm việc',
  '📚 Đang học tập',
  '🎧 Đang nghe nhạc',
  '✈️ Đang đi du lịch',
];

export const EMOJI_LIST = [
  '😀', '😂', '🥰', '😍', '🤩', '🥳', '😎', '🤔',
  '😢', '🙏', '❤️', '🔥', '✨', '👍', '👏', '🎉',
  '🚀', '💡', '☕', '🍕', '🎵', '📸', '🌟', '💯',
];

export const POLL_DURATION_OPTIONS = [
  { value: 1, label: '1 giờ' },
  { value: 6, label: '6 giờ' },
  { value: 24, label: '1 ngày' },
  { value: 72, label: '3 ngày' },
  { value: 168, label: '7 ngày' },
];

export function getPostDraftKey(userId) {
  if (!userId) return null;
  return `${POST_DRAFT_PREFIX}${userId}`;
}

export function hasDraftContent(draft) {
  if (!draft || typeof draft !== 'object') return false;
  const hasText = Boolean(String(draft.content || '').trim());
  const hasFeeling = Boolean(String(draft.feeling || '').trim());
  const hasLocation = Boolean(String(draft.location || '').trim());
  const hasSchedule = Boolean(String(draft.scheduledAt || '').trim());
  const hasPoll = Boolean(
    draft.showPoll
    && (
      String(draft.pollQuestion || '').trim()
      || (Array.isArray(draft.pollOptions) && draft.pollOptions.some((o) => String(o || '').trim()))
    )
  );
  return hasText || hasFeeling || hasLocation || hasSchedule || hasPoll;
}

export function loadPostDraft(userId) {
  const key = getPostDraftKey(userId);
  if (!key || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!hasDraftContent(parsed)) return null;
    return {
      content: typeof parsed.content === 'string' ? parsed.content : '',
      privacy: typeof parsed.privacy === 'string' ? parsed.privacy : null,
      feeling: typeof parsed.feeling === 'string' ? parsed.feeling : '',
      location: typeof parsed.location === 'string' ? parsed.location : '',
      showPoll: Boolean(parsed.showPoll),
      pollQuestion: typeof parsed.pollQuestion === 'string' ? parsed.pollQuestion : '',
      pollOptions: Array.isArray(parsed.pollOptions) && parsed.pollOptions.length >= 2
        ? parsed.pollOptions.slice(0, 4).map((o) => String(o || ''))
        : ['', ''],
      pollDurationHours: Number(parsed.pollDurationHours) || 24,
      pollAllowMultiple: Boolean(parsed.pollAllowMultiple),
      scheduledAt: typeof parsed.scheduledAt === 'string' ? parsed.scheduledAt : '',
      savedAt: parsed.savedAt || null,
    };
  } catch {
    return null;
  }
}

export function savePostDraft(userId, draft) {
  const key = getPostDraftKey(userId);
  if (!key || typeof localStorage === 'undefined') return false;
  try {
    if (!hasDraftContent(draft)) {
      localStorage.removeItem(key);
      return false;
    }
    localStorage.setItem(key, JSON.stringify({
      content: String(draft.content || ''),
      privacy: draft.privacy || null,
      feeling: String(draft.feeling || ''),
      location: String(draft.location || ''),
      showPoll: Boolean(draft.showPoll),
      pollQuestion: String(draft.pollQuestion || ''),
      pollOptions: Array.isArray(draft.pollOptions) ? draft.pollOptions.slice(0, 4) : ['', ''],
      pollDurationHours: Number(draft.pollDurationHours) || 24,
      pollAllowMultiple: Boolean(draft.pollAllowMultiple),
      scheduledAt: String(draft.scheduledAt || ''),
      savedAt: new Date().toISOString(),
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearPostDraft(userId) {
  const key = getPostDraftKey(userId);
  if (!key || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage quota/security errors
  }
}

export function findActiveMentionQuery(text, cursorPos) {
  if (typeof text !== 'string') return null;
  const pos = Number.isInteger(cursorPos) ? Math.max(0, Math.min(cursorPos, text.length)) : text.length;
  const beforeCursor = text.slice(0, pos);
  const match = /(^|[\s(])@([a-zA-Z0-9._-]{0,30})$/.exec(beforeCursor);
  if (!match) return null;
  const prefixLen = match[1].length;
  const startIndex = match.index + prefixLen;
  return {
    query: match[2],
    startIndex,
    endIndex: pos,
  };
}

export function insertMentionAtCursor(text, cursorPos, username) {
  const cleanUsername = String(username || '').replace(/^@/, '').trim();
  const baseText = typeof text === 'string' ? text : '';
  const active = findActiveMentionQuery(baseText, cursorPos);
  if (!active || !cleanUsername) {
    return { nextText: baseText, nextCursor: cursorPos ?? baseText.length };
  }
  const replacement = `@${cleanUsername} `;
  const nextText = `${baseText.slice(0, active.startIndex)}${replacement}${baseText.slice(active.endIndex)}`;
  return {
    nextText,
    nextCursor: active.startIndex + replacement.length,
  };
}

export function insertTextAtCursor(text, start, end, snippet) {
  const baseText = typeof text === 'string' ? text : '';
  const s = Number.isInteger(start) ? Math.max(0, Math.min(start, baseText.length)) : baseText.length;
  const e = Number.isInteger(end) ? Math.max(s, Math.min(end, baseText.length)) : s;
  const value = String(snippet || '');
  const nextText = `${baseText.slice(0, s)}${value}${baseText.slice(e)}`;
  return {
    nextText,
    nextCursor: s + value.length,
  };
}

export function extractFirstUrl(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  const match = text.match(/https?:\/\/[^\s<>"'`]+/i);
  if (!match) return null;
  const cleaned = match[0].replace(/[),.;!?]+$/, '');
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function splitTextWithMentionsAndHashtags(text) {
  const hashtagParts = getHashtagHighlightParts(text);
  const result = [];
  const mentionRegex = /(^|[\s(])(@[a-zA-Z0-9._-]{2,30})\b/g;

  for (const part of hashtagParts) {
    if (part.type !== 'text') {
      result.push(part);
      continue;
    }

    const raw = part.value;
    let lastIndex = 0;
    mentionRegex.lastIndex = 0;
    let match;
    while ((match = mentionRegex.exec(raw)) !== null) {
      const lead = match[1];
      const mentionToken = match[2];
      const tokenStart = match.index + lead.length;
      if (tokenStart > lastIndex) {
        result.push({ type: 'text', value: raw.slice(lastIndex, tokenStart) });
      }
      result.push({
        type: 'mention',
        value: mentionToken,
        username: mentionToken.slice(1).toLowerCase(),
      });
      lastIndex = tokenStart + mentionToken.length;
    }
    if (lastIndex < raw.length) {
      result.push({ type: 'text', value: raw.slice(lastIndex) });
    }
  }
  return result;
}

export function buildPollPayload({ question, options, durationHours = 24, allowMultiple = false }) {
  const cleanOptions = (Array.isArray(options) ? options : [])
    .map((o) => String(o || '').trim())
    .filter(Boolean);
  if (cleanOptions.length < 2) {
    return { error: 'Khảo sát cần ít nhất 2 lựa chọn hợp lệ' };
  }
  if (cleanOptions.length > 4) {
    return { error: 'Khảo sát tối đa 4 lựa chọn' };
  }
  const uniqueLower = new Set(cleanOptions.map((o) => o.toLowerCase()));
  if (uniqueLower.size !== cleanOptions.length) {
    return { error: 'Các lựa chọn khảo sát không được trùng nhau' };
  }
  const hours = Math.min(168, Math.max(1, Number(durationHours) || 24));
  return {
    poll: {
      question: String(question || '').trim().slice(0, 200),
      options: cleanOptions,
      durationHours: hours,
      allowMultiple: Boolean(allowMultiple),
    },
  };
}

export function formatScheduledDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toDatetimeLocalValue(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
