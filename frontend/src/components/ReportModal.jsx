import { useState } from 'react';
import { createPortal } from 'react-dom';
import { 
  X, ShieldAlert, AlertTriangle, Send, CheckCircle2, 
  MessageSquare, FileText, Image as ImageIcon, ShieldCheck, Lock 
} from 'lucide-react';
import { REPORT_REASONS } from '../data/mockData';
import { maskSensitiveData, hasSensitiveData, detectSensitiveDataTypes } from '../utils/privacyMask';

export default function ReportModal({ isOpen, onClose, target, currentUser, onSubmitReport }) {
  const [selectedReason, setSelectedReason] = useState('toxic');
  const [details, setDetails] = useState('');
  const [targetModality, setTargetModality] = useState('both'); // 'both' | 'text' | 'image'
  const [reportTarget, setReportTarget] = useState('group_admin'); // 'group_admin' | 'system_admin'
  const [isSubmitted, setIsSubmitted] = useState(false);

  if (!isOpen || !target) return null;

  const isMessage = target.targetType === 'message';
  const isGroupContent = Boolean(target.isGroupContent || target.groupId);
  const hasImage = Boolean(target.imageUrl || target.image);
  const detectedPiiTypes = isMessage ? detectSensitiveDataTypes(target.contentExcerpt || '') : [];
  // Tin nhắn luôn luôn được tự động làm mờ thông tin cá nhân nhạy cảm
  const displayExcerpt = isMessage 
    ? maskSensitiveData(target.contentExcerpt || '') 
    : (target.contentExcerpt || '');

  // Lọc lý do phù hợp theo phạm vi báo cáo người dùng chọn
  const availableReasons = REPORT_REASONS.filter(reason => {
    if (!hasImage) return reason.modality === 'text' || reason.modality === 'both';
    if (targetModality === 'text') return reason.modality === 'text' || reason.modality === 'both';
    if (targetModality === 'image') return reason.modality === 'image' || reason.modality === 'both';
    return true; // 'both'
  });

  const handleSelectModality = (mod) => {
    setTargetModality(mod);
    if (mod === 'image') {
      if (selectedReason === 'toxic' || selectedReason === 'hate_speech') {
        setSelectedReason('nsfw');
      }
    } else if (mod === 'text') {
      if (selectedReason === 'nsfw') {
        setSelectedReason('toxic');
      }
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const reasonObj = availableReasons.find(r => r.id === selectedReason) || availableReasons[0] || REPORT_REASONS[0];
    const finalExcerpt = isMessage 
      ? maskSensitiveData(target.contentExcerpt || '') 
      : (target.contentExcerpt || '');

    const reportData = {
      id: `rep-${Date.now()}`,
      reporter: {
        id: currentUser?.id,
        name: currentUser?.full_name || currentUser?.name || 'Người dùng',
        avatar: currentUser?.avatar_url || currentUser?.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200'
      },
      targetType: target.targetType, // 'post' | 'comment' | 'message'
      targetId: target.targetId,
      parentPostId: target.parentPostId || null,
      targetAuthor: target.targetAuthor || { name: 'Người dùng', username: 'user' },
      contentExcerpt: finalExcerpt,
      targetExcerpt: finalExcerpt,
      imageUrl: target.imageUrl || target.image || null,
      targetModality: hasImage ? targetModality : 'text',
      target_modality: hasImage ? targetModality : 'text',
      reason: reasonObj.id,
      reasonLabel: reasonObj.label,
      details: details.trim(),
      status: 'pending',
      adminNotes: '',
      createdAt: 'Vừa xong',
      aiStatus: target.aiStatus || { label: 'Pending Review', confidence: 0.90 },
      isPrivacyProtected: isMessage,
      piiMasked: isMessage && hasSensitiveData(target.contentExcerpt || ''),
      ...(isGroupContent ? { reportTarget } : {}),
    };

    onSubmitReport(reportData);
    setIsSubmitted(true);
    setTimeout(() => {
      setIsSubmitted(false);
      setDetails('');
      setSelectedReason('toxic');
      setTargetModality('both');
      setReportTarget('group_admin');
      onClose();
    }, 1500);
  };

  const getTargetTypeBadge = (type) => {
    switch (type) {
      case 'post':
        return { label: 'Bài viết', color: 'bg-blue-100 text-blue-700 border-blue-200' };
      case 'comment':
        return { label: 'Bình luận', color: 'bg-teal-100 text-teal-700 border-teal-200' };
      case 'message':
        return { label: 'Tin nhắn', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' };
      default:
        return { label: 'Nội dung', color: 'bg-slate-100 text-slate-700 border-slate-200' };
    }
  };

  const badge = getTargetTypeBadge(target.targetType);

  const modalContent = (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-white p-5 text-slate-900">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h2 className="flex flex-wrap items-center gap-2 text-base font-bold">
                <span>Báo cáo vi phạm tiêu chuẩn</span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                  {badge.label}
                </span>
              </h2>
              <p className="text-xs text-slate-500">Hệ thống gửi trực tiếp tới Ban Quản Trị để xử lý</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="cursor-pointer rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nội dung Form */}
        <div className="p-6 overflow-y-auto space-y-4 text-slate-800">
          
          {isSubmitted ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Báo cáo đã được tiếp nhận!</h3>
              <p className="text-sm text-slate-500 max-w-sm mx-auto">
                Cảm ơn bạn đã chung tay bảo vệ môi trường văn minh trên WINGS. Đội ngũ kiểm duyệt sẽ xử lý trong thời gian sớm nhất.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              
              {/* Thông báo quyền riêng tư tin nhắn (Privacy Shield) */}
              {isMessage && (
                <div className="p-3.5 bg-gradient-to-br from-emerald-50 via-teal-50 to-slate-50 border border-emerald-200/90 rounded-2xl space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 border border-emerald-500/20">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="flex-1">
                      <h4 className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                        <span>Bảo vệ quyền riêng tư tin nhắn</span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 font-semibold">Cô lập an toàn</span>
                      </h4>
                      <p className="text-[11px] text-emerald-800/90 leading-relaxed mt-0.5">
                        Chỉ tin nhắn bạn chọn dưới đây được gửi tới Ban Quản Trị để thẩm định vi phạm. 
                        Toàn bộ nội dung khác trong cuộc trò chuyện của bạn <strong>hoàn toàn được giữ bí mật 100%</strong>.
                      </p>
                    </div>
                  </div>

                  {/* Tự động làm mờ PII nhạy cảm (Luôn luôn kích hoạt) */}
                  <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-emerald-900 font-semibold text-xs">
                      <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Thông tin cá nhân quan trọng (Số điện thoại, Email, Thẻ/CCCD) luôn được tự động làm mờ</span>
                    </div>

                    {detectedPiiTypes.length > 0 && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-200/80 text-emerald-950 font-medium border border-emerald-300">
                        Đã che: {detectedPiiTypes.join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Preview nội dung bị báo cáo */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                    {target.targetType === 'message' ? <MessageSquare className="w-3.5 h-3.5 text-blue-500" /> : <FileText className="w-3.5 h-3.5 text-blue-500" />}
                    Tác giả: {target.targetAuthor?.name || 'Ẩn danh'}
                  </span>
                  <div className="flex items-center gap-2">
                    {isMessage && (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded border border-emerald-200 flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        Đã che PII
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400">@{target.targetAuthor?.username || 'user'}</span>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 italic bg-white p-2.5 rounded-xl border border-slate-200 line-clamp-3">
                  "{displayExcerpt || '[Không có nội dung văn bản]'}"
                </p>
                {hasImage && (
                  <div className="flex items-center gap-2.5 p-2 bg-white rounded-xl border border-slate-200 not-italic">
                    <img 
                      src={target.imageUrl || target.image} 
                      alt="Ảnh đính kèm" 
                      className="w-10 h-10 object-cover rounded-lg border border-slate-300 shadow-2xs" 
                    />
                    <span className="text-[11px] text-slate-500">Hình ảnh đính kèm trong báo cáo này</span>
                  </div>
                )}
              </div>

              {/* Chọn nơi tiếp nhận báo cáo đối với nội dung trong Nhóm */}
              {isGroupContent && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Gửi báo cáo tới:
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setReportTarget('group_admin')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        reportTarget === 'group_admin'
                          ? 'bg-blue-50 border-blue-500 text-blue-900 ring-2 ring-blue-200 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-bold">Ban quản trị nhóm</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">Xử lý vi phạm nội quy trong nhóm</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportTarget('system_admin')}
                      className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                        reportTarget === 'system_admin'
                          ? 'bg-rose-50 border-rose-500 text-rose-900 ring-2 ring-rose-200 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-bold">Ban quản trị nền tảng</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">Vi phạm tiêu chuẩn cộng đồng hoặc báo cáo Ban quản trị nhóm</div>
                    </button>
                  </div>
                </div>
              )}

              {/* Lựa chọn phạm vi báo cáo (khi có ảnh) */}
              {hasImage && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Báo cáo phần nào:
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectModality('both')}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold text-center transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        targetModality === 'both'
                          ? 'bg-rose-50 border-rose-500 text-rose-800 ring-2 ring-rose-200 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>Cả hai phần</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectModality('text')}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold text-center transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        targetModality === 'text'
                          ? 'bg-rose-50 border-rose-500 text-rose-800 ring-2 ring-rose-200 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>Chỉ văn bản</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectModality('image')}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold text-center transition cursor-pointer flex items-center justify-center gap-1.5 ${
                        targetModality === 'image'
                          ? 'bg-rose-50 border-rose-500 text-rose-800 ring-2 ring-rose-200 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>Chỉ hình ảnh</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Lựa chọn lý do (khớp 1:1 với nhãn kỹ thuật) */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Chọn lý do vi phạm:
                </label>
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {availableReasons.map((reason) => (
                    <label 
                      key={reason.id}
                      className={`flex items-start gap-3 p-2.5 rounded-xl border cursor-pointer transition text-xs ${
                        selectedReason === reason.id 
                          ? 'bg-rose-50/80 border-rose-300 ring-1 ring-rose-200' 
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input 
                        type="radio" 
                        name="reportReason" 
                        value={reason.id}
                        checked={selectedReason === reason.id}
                        onChange={(e) => setSelectedReason(e.target.value)}
                        className="mt-0.5 text-rose-600 focus:ring-rose-500 accent-rose-600 cursor-pointer"
                      />
                      <div className="flex-1">
                        <div className="font-bold text-slate-800">{reason.label}</div>
                        <div className="text-[11px] text-slate-500">{reason.description}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Chi tiết bổ sung */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Mô tả thêm bằng chứng hoặc ngữ cảnh (không bắt buộc):
                </label>
                <textarea 
                  rows={2}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Ví dụ: Người này liên tục gửi tin nhắn gây phiền toái, xúc phạm cá nhân..."
                  className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
                />
              </div>

              {/* Footer hành động */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gửi Báo Cáo</span>
                </button>
              </div>

            </form>
          )}

        </div>

      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
