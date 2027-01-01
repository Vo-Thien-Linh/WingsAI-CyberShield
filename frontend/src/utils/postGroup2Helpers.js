export const COMMENT_PERMISSION_OPTIONS = [
  { value: 'everyone', label: 'Mọi người bình luận' },
  { value: 'friends', label: 'Chỉ bạn bè bình luận' },
  { value: 'off', label: 'Tắt bình luận' },
];

export function getCommentPermissionLabel(permission) {
  const found = COMMENT_PERMISSION_OPTIONS.find((item) => item.value === permission);
  return found ? found.label : COMMENT_PERMISSION_OPTIONS[0].label;
}

/**
 * Restricted edit history visibility:
 * - Regular members only see the static "Đã chỉnh sửa" badge.
 * - Only the author OR report handlers (admin / moderator) may open edit history.
 */
export function canViewerOpenEditHistory(currentUser, authorId) {
  if (!currentUser?.id) return false;
  if (authorId && String(currentUser.id) === String(authorId)) return true;
  const role = String(currentUser.role || '').toLowerCase();
  return role === 'admin' || role === 'moderator' || Boolean(currentUser.isAdmin);
}

export function moveArrayItem(list, fromIndex, toIndex) {
  if (!Array.isArray(list)) return [];
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length || fromIndex === toIndex) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export async function rotateImageFile90(file) {
  if (!file || typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL?.createObjectURL !== 'function') {
    return file;
  }
  const canvas = document.createElement('canvas');
  let ctx = null;
  try {
    ctx = canvas.getContext?.('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return file;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc ảnh để xoay'));
      el.src = objectUrl;
    });
    canvas.width = img.naturalHeight || img.height;
    canvas.height = img.naturalWidth || img.width;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, file.type || 'image/jpeg', 0.92));
    if (!blob) return file;
    return new File([blob], file.name || 'rotated.jpg', { type: blob.type || file.type || 'image/jpeg' });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
