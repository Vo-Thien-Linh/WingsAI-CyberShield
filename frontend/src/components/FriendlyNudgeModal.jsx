import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle } from 'lucide-react';

export default function FriendlyNudgeModal({
  isOpen,
  targetType = 'bài viết',
  warningType = 'toxic',
  onEdit,
  onConfirmForce,
  isSubmitting = false
}) {
  const titleId = useId();
  const descriptionId = useId();
  const editButtonRef = useRef(null);

  useLayoutEffect(() => {
    if (isOpen) editButtonRef.current?.focus({ preventScroll: true });
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const warnings = {
    toxic: 'Ngôn ngữ tiêu cực',
    violence: 'Ngôn ngữ bạo lực',
    hate_speech: 'Ngôn ngữ thù ghét',
    keyword_blacklist: 'Từ khóa bị cấm'
  };
  const title = warnings[warningType] || warnings.toxic;
  const action = targetType === 'bình luận' ? 'gửi' : 'đăng';
  const description = warningType === 'keyword_blacklist'
    ? 'Bình luận chứa từ khóa bị cấm của chủ bài viết. Nếu tiếp tục gửi, bình luận sẽ bị ẩn.'
    : warningType === 'violence'
    ? `Nội dung có thể chứa ngôn ngữ bạo lực. Nếu tiếp tục ${action}, nội dung có thể bị ẩn và tài khoản có thể bị hạn chế.`
    : warningType === 'hate_speech'
    ? `Nội dung có thể chứa ngôn ngữ thù ghét và có thể bị ẩn nếu tiếp tục ${action}.`
    : `Nội dung có thể chứa ngôn ngữ tiêu cực. Vui lòng chỉnh sửa trước khi ${action}.`;

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center bg-slate-950/60 p-4"
      onMouseDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !isSubmitting) onEdit?.();
      }}
      onClick={(event) => event.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
        </div>
        <p id={descriptionId} className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {description}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onConfirmForce}
            disabled={isSubmitting}
            className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {isSubmitting ? 'Đang xử lý...' : `Tiếp tục ${action}`}
          </button>
          <button
            ref={editButtonRef}
            type="button"
            onClick={onEdit}
            disabled={isSubmitting}
            className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Chỉnh sửa
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
