import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, Loader2, Shield, ShieldAlert, X } from 'lucide-react';
import { fetchCommentEditHistory, fetchPostEditHistory } from '../api/client';
import { formatScheduledDateTime } from '../utils/postComposerExtras';

export default function EditHistoryModal({
  isOpen,
  onClose,
  targetType = 'post',
  postId,
  commentId = null,
  currentUserId = null,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!isOpen || !postId) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    setData(null);

    const req = targetType === 'comment' && commentId
      ? fetchCommentEditHistory({ userId: currentUserId, postId, commentId })
      : fetchPostEditHistory({ userId: currentUserId, postId });

    req
      .then((res) => {
        if (!cancelled) setData(res?.data || null);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Không thể tải lịch sử chỉnh sửa.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, targetType, postId, commentId, currentUserId]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Lịch sử chỉnh sửa"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {targetType === 'comment' ? 'Lịch sử chỉnh sửa bình luận' : 'Lịch sử chỉnh sửa bài viết'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lịch sử chỉnh sửa"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[72vh] overflow-y-auto space-y-3">
          <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/70 dark:bg-blue-950/30 dark:border-blue-900/50 px-3 py-2 text-[11px] text-blue-800 dark:text-blue-200">
            <Shield className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <span>
              <strong>Quyền truy cập giới hạn:</strong> Thành viên thường chỉ thấy dấu <em>Đã chỉnh sửa</em>. Chỉ tác giả và người có quyền xử lý báo cáo được xem phiên bản cũ để tránh lan truyền lại nội dung xúc phạm đã gỡ.
            </span>
          </div>

          {data?.accessReason === 'moderator' && (
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                Đang xem với quyền xử lý báo cáo
                {data.hasRelatedReport ? ` • Có ${data.relatedReportCount} báo cáo liên quan` : ''}
              </span>
            </div>
          )}

          {loading && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              <span>Đang tải lịch sử chỉnh sửa...</span>
            </div>
          )}

          {error && !loading && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {data && !loading && (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 dark:border-emerald-900/40 p-3 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-emerald-800 dark:text-emerald-300">Phiên bản hiện tại</span>
                  {data.current?.editedAt && (
                    <span className="text-slate-500">{formatScheduledDateTime(data.current.editedAt)}</span>
                  )}
                </div>
                <p className="text-xs text-slate-800 dark:text-slate-100 whitespace-pre-line break-words">
                  {data.current?.content}
                </p>
              </div>

              {Array.isArray(data.history) && data.history.length > 0 ? (
                <div className="space-y-2.5">
                  {data.history.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/60 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Phiên bản trước #{item.versionNumber}
                        </span>
                        <span>{formatScheduledDateTime(item.editedAt)}</span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line break-words">
                        {item.previousContent}
                      </p>
                      {item.previousImageUrl && (
                        <img
                          src={item.previousImageUrl}
                          alt={`Ảnh phiên bản ${item.versionNumber}`}
                          className="max-h-36 rounded-lg border border-slate-200 object-contain bg-white"
                        />
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center text-xs text-slate-400 py-4">
                  Chưa có bản lưu trước đó trong lịch sử chỉnh sửa.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
