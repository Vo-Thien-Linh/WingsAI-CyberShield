export const VALID_COMMENT_PERMISSIONS = ['everyone', 'friends', 'off'];
const MAX_ALT_TEXT_LEN = 300;
const MAX_ALT_ITEMS = 5;

function fail(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function normalizeCommentPermission(value, { strict = false } = {}) {
  if (value === null || value === undefined || String(value).trim() === '') {
    return 'everyone';
  }
  const normalized = String(value).trim().toLowerCase();
  if (VALID_COMMENT_PERMISSIONS.includes(normalized)) {
    return normalized;
  }
  if (strict) {
    throw fail('Quyền bình luận không hợp lệ (chỉ chấp nhận: everyone, friends, off)', 400);
  }
  return 'everyone';
}

export function normalizeImageAltTexts(value) {
  if (!Array.isArray(value) || value.length === 0) return null;
  const cleaned = value
    .slice(0, MAX_ALT_ITEMS)
    .map((item) => String(item ?? '').trim().slice(0, MAX_ALT_TEXT_LEN));
  if (cleaned.every((item) => !item)) return null;
  return cleaned;
}

/**
 * Restricted Edit History access policy:
 * - Regular members only see the "Đã chỉnh sửa" badge; they CANNOT read previous content
 *   so removed insults/harassment cannot continue spreading.
 * - Only the author OR users with report-handling permissions (admin / moderator) can view history.
 */
export function canViewEditHistory({ viewer, authorId }) {
  if (!viewer?.id) {
    return {
      allowed: false,
      statusCode: 401,
      reason: 'unauthenticated',
      message: 'Bạn cần đăng nhập để xem lịch sử chỉnh sửa.',
    };
  }
  if (authorId && String(viewer.id) === String(authorId)) {
    return { allowed: true, reason: 'author' };
  }
  const role = String(viewer.role || '').toLowerCase();
  if (role === 'admin' || role === 'moderator' || Boolean(viewer.isAdmin)) {
    return { allowed: true, reason: 'moderator' };
  }
  return {
    allowed: false,
    statusCode: 403,
    reason: 'forbidden',
    message: 'Chỉ tác giả và người có quyền xử lý báo cáo mới được xem lịch sử chỉnh sửa để tránh lan truyền nội dung cũ đã chỉnh sửa.',
  };
}

export function canCommentOnPost({ commentPermission, viewerId, authorId, isFriend = false }) {
  const perm = normalizeCommentPermission(commentPermission);
  if (perm === 'off') {
    return {
      allowed: false,
      statusCode: 403,
      message: 'Tác giả đã tắt bình luận cho bài viết này.',
    };
  }
  if (perm === 'friends') {
    if (viewerId && authorId && String(viewerId) === String(authorId)) {
      return { allowed: true };
    }
    if (!isFriend) {
      return {
        allowed: false,
        statusCode: 403,
        message: 'Chỉ bạn bè của tác giả mới có thể bình luận bài viết này.',
      };
    }
  }
  return { allowed: true };
}
