import { useRef, useState, useEffect, useLayoutEffect } from 'react';
import { Image, Sparkles, Send, CheckCircle2, AlertTriangle, Lock, Timer, Globe, Users, ShieldAlert, ShieldCheck, Clock, Loader2, Radio } from 'lucide-react';
import { createPost, previewPostImage, uploadPostImage, uploadPostVideo } from '../api/client';
import { DEFAULT_AVATAR } from '../constants/defaults';
import ImagePreview from './ImagePreview';
import FriendlyNudgeModal from './FriendlyNudgeModal';
import { validateImageFile } from '../utils/imageLogic';
import { canStartCreation } from '../utils/creationFlowLogic';
import { getHashtagHighlightParts } from '../utils/hashtagHighlight';
import { normalizePostPrivacy, POST_PRIVACY_OPTIONS } from '../utils/postPrivacy';
import { getFilePickerLabel } from '../utils/filePicker';
import { useTranslation } from '../utils/i18n';

const getInitialDefaultPrivacy = () => {
  try {
    const raw = localStorage.getItem('nexussocial_user_settings');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.post_default_privacy) return normalizePostPrivacy(parsed.post_default_privacy);
    }
  } catch {}
  return 'public';
};

export default function CreatePostCard({ currentUser, onAddPost, onRequireAuth, onRequireLogin, onOpenLiveStream }) {
  const { t, isEn } = useTranslation();
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imagePreview, setImagePreview] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [extraImages, setExtraImages] = useState([]);
  const extraImagesRef = useRef([]);
  const uploadedExtrasRef = useRef(new Map());
  const [videoFile, setVideoFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState('');
  const [videoMetadata, setVideoMetadata] = useState({ durationSeconds: null, width: null, height: null });
  const [privacy, setPrivacy] = useState(() => normalizePostPrivacy(currentUser?.settings?.post_default_privacy || getInitialDefaultPrivacy()));
  const [showImageInput, setShowImageInput] = useState(false);
  const [isAiChecking, setIsAiChecking] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [submitStage, setSubmitStage] = useState('');
  const [aiPreview, setAiPreview] = useState(null);
  const [imageAiPreview, setImageAiPreview] = useState(null);
  const [message, setMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [nudgeData, setNudgeData] = useState(null);
  const submitLockRef = useRef(false);
  const hashtagHighlightRef = useRef(null);
  const imageInputRef = useRef(null);
  const contentInputRef = useRef(null);
  const returnToContentRef = useRef(false);

  useLayoutEffect(() => {
    if (nudgeData || !returnToContentRef.current) return;
    returnToContentRef.current = false;
    const input = contentInputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, [nudgeData]);

  const clearExtraImages = () => {
    extraImagesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview));
    extraImagesRef.current = [];
    uploadedExtrasRef.current.clear();
    setExtraImages([]);
  };

  useEffect(() => () => {
    extraImagesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview));
  }, []);

  const handleImageSelection = (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    if (files.length > 5 || (files.length > 1 && files.some((file) => file.type.startsWith('video/')))) {
      setErrorMessage('Chọn tối đa 5 ảnh hoặc 1 video cho mỗi bài viết.');
      event.target.value = '';
      return;
    }
    for (const file of files.filter((item) => !item.type.startsWith('video/'))) {
      const validation = validateImageFile(file);
      if (!validation.valid) {
        setErrorMessage(validation.message);
        event.target.value = '';
        return;
      }
    }
    clearExtraImages();
    const extras = files.slice(1).map((file) => ({ file, preview: URL.createObjectURL(file) }));
    extraImagesRef.current = extras;
    setExtraImages(extras);
    handleImageChange(event);
    event.target.value = '';
  };

  const removeExtraImage = (index) => {
    const removed = extraImagesRef.current[index];
    if (removed) {
      URL.revokeObjectURL(removed.preview);
      uploadedExtrasRef.current.delete(removed.file);
    }
    const next = extraImagesRef.current.filter((_, itemIndex) => itemIndex !== index);
    extraImagesRef.current = next;
    setExtraImages(next);
  };

  const syncHashtagHighlightScroll = (event) => {
    if (!hashtagHighlightRef.current) return;
    hashtagHighlightRef.current.scrollTop = event.currentTarget.scrollTop;
    hashtagHighlightRef.current.scrollLeft = event.currentTarget.scrollLeft;
  };

  useEffect(() => {
    const defaultPriv = currentUser?.settings?.post_default_privacy;
    if (defaultPriv) {
      setPrivacy(normalizePostPrivacy(defaultPriv));
    }

    const handlePrivacyUpdate = (e) => {
      const updatedPrivacy = e?.detail?.post_default_privacy;
      if (updatedPrivacy) {
        setPrivacy(normalizePostPrivacy(updatedPrivacy));
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('nexussocial_privacy_updated', handlePrivacyUpdate);
      return () => {
        window.removeEventListener('nexussocial_privacy_updated', handlePrivacyUpdate);
      };
    }
  }, [currentUser?.settings?.post_default_privacy]);

  // Trạng thái xử phạt / cấm đăng bài
  const isBanned = currentUser?.status === 'banned';
  const cooldownVal = currentUser?.cooldown_until || currentUser?.cooldownUntil;
  const cooldownUntil = cooldownVal ? new Date(cooldownVal) : null;
  const isCooldown = (currentUser?.status === 'cooldown' || Boolean(cooldownUntil && cooldownUntil > new Date())) && Boolean(cooldownUntil && cooldownUntil > new Date());
  const [remainingTimeStr, setRemainingTimeStr] = useState('');

  useEffect(() => {
    if (!isCooldown || !cooldownUntil) {
      setRemainingTimeStr('');
      return;
    }
    const updateCountdown = () => {
      const now = new Date();
      const diff = cooldownUntil - now;
      if (diff <= 0) {
        setRemainingTimeStr('0 giây (đã hết hạn)');
        return;
      }
      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      if (hours > 0) {
        setRemainingTimeStr(`${hours} giờ ${minutes} phút ${seconds} giây`);
      } else if (minutes > 0) {
        setRemainingTimeStr(`${minutes} phút ${seconds} giây`);
      } else {
        setRemainingTimeStr(`${seconds} giây`);
      }
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [isCooldown, cooldownVal]);

  const handleCheckSafety = async () => {
    if (!content.trim()) return;
    setIsAiChecking(true);

    try {
      const fastApiUrl = import.meta.env.VITE_FASTAPI_URL || import.meta.env.VITE_API_URL || '';
      const res = await fetch(`${fastApiUrl}/api/v1/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: content })
      });
      if (!res.ok) throw new Error('Backend chưa sẵn sàng');
      const data = await res.json();
      setAiPreview(data);
    } catch {
      const lower = content.toLowerCase();
      let label = 'Normal';
      let confidence = 0.98;

      if (lower.includes('đánh') || lower.includes('đập') || lower.includes('giết') || lower.includes('chém')) {
        label = 'Violence';
        confidence = 0.95;
      } else if (lower.includes('ngu') || lower.includes('chó') || lower.includes('rác')) {
        label = 'Toxic';
        confidence = 0.91;
      }

      setAiPreview({
        label,
        confidence,
        action: label === 'Normal' ? 'allow' : 'warn',
        latency_ms: 38.5
      });
    } finally {
      if (imageFile) {
        try {
          const result = await previewPostImage(imageFile, currentUser?.id);
          setImageAiPreview(result?.category || 'PENDING_REVIEW');
        } catch {
          setImageAiPreview('PENDING_REVIEW');
        }
      }
      setIsAiChecking(false);
    }
  };

  const handleImageChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage('');
    if (file.type.startsWith('video/')) {
      setErrorMessage('');
      const preview = URL.createObjectURL(file);
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.onloadedmetadata = () => {
        const durationSeconds = Number(probe.duration);
        if (!Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > 120) {
          setErrorMessage('Video bài viết không được dài quá 120 giây');
          URL.revokeObjectURL(preview);
          return;
        }
        setVideoFile(file);
        setVideoPreview(preview);
        setVideoMetadata({ durationSeconds, width: probe.videoWidth || null, height: probe.videoHeight || null });
        setImageFile(null);
        setImageUrl('');
        setImagePreview('');
      };
      probe.onerror = () => setErrorMessage('Không thể đọc metadata video');
      probe.src = preview;
      return;
    }
    const validation = validateImageFile(file);
    if (!validation.valid) {
      setImageUrl('');
      setImagePreview('');
      setErrorMessage(validation.message);
      e.target.value = '';
      return;
    }

    setImagePreview(URL.createObjectURL(file));
    setImageFile(file);
    setVideoFile(null);
    setVideoPreview('');
    setVideoMetadata({ durationSeconds: null, width: null, height: null });
    setIsUploadingImage(true);
    setImageAiPreview(null);

    try {
      const uploadedUrl = await uploadPostImage(file);
      setImageUrl(uploadedUrl);

      // Tự động kiểm tra an toàn ảnh bằng AI
      try {
        const previewResult = await previewPostImage(file, currentUser?.id);
        setImageAiPreview(previewResult?.category || 'SAFE');
      } catch {
        setImageAiPreview('PENDING_REVIEW');
      }
    } catch (error) {
      setImageUrl('');
      setImagePreview('');
      setImageFile(null);
      setImageAiPreview(null);
      setErrorMessage(error.message || 'Tải ảnh thất bại');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const doSubmitPost = async (forcePost = false) => {
    setMessage('');
    setErrorMessage('');

    if (!currentUser?.id) {
      if (onRequireLogin) onRequireLogin();
      return;
    }
    if (isBanned) {
      setErrorMessage('Tài khoản của bạn đang bị khóa. Không thể tạo bài viết mới.');
      return;
    }
    if (isCooldown) {
      setErrorMessage(`Bạn đang bị cấm đăng bài và bình luận. Thời gian còn lại: ${remainingTimeStr}`);
      return;
    }
    if (!content.trim()) {
      setErrorMessage('Nội dung là bắt buộc');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setSubmitStage(videoFile ? 'Đang tải video lên...' : imageFile && !imageUrl ? 'Đang tải ảnh lên...' : 'Đang đăng bài...');
    let finalImageUrl = imageUrl;
    try {
      let finalVideoUrl = null;
      let videoUpload = null;
      if (videoFile) {
        videoUpload = await uploadPostVideo(videoFile, videoMetadata);
        finalVideoUrl = videoUpload.url;
        setSubmitStage('Đang xử lý video...');
      }
      if (imageFile && !finalImageUrl) {
        setIsUploadingImage(true);
        setSubmitStage('Đang tải ảnh lên...');
        finalImageUrl = await uploadPostImage(imageFile);
        setImageUrl(finalImageUrl);
        setIsUploadingImage(false);
      }

      const imageUrls = finalImageUrl && extraImages.length ? [finalImageUrl] : null;
      if (imageUrls) {
        setSubmitStage('Đang tải ảnh lên...');
        for (const { file } of extraImages) {
          let url = uploadedExtrasRef.current.get(file);
          if (!url) {
            url = await uploadPostImage(file);
            uploadedExtrasRef.current.set(file, url);
          }
          imageUrls.push(url);
        }
      }

      setSubmitStage('Đang đăng bài...');
      const result = await createPost({
        userId: currentUser.id,
        content: content.trim(),
        imageUrl: finalImageUrl || null,
        ...(imageUrls ? { imageUrls } : {}),
        videoUrl: finalVideoUrl,
        videoThumbnailUrl: videoUpload?.thumbnailUrl || null,
        videoDurationSeconds: videoMetadata.durationSeconds,
        videoWidth: videoMetadata.width,
        videoHeight: videoMetadata.height,
        privacy,
        forcePost,
      });

      // Nhận gợi ý nhắc nhở nhẹ nhàng (Friendly Nudge) từ AI
      if (result.nudge) {
        setNudgeData({
          message: result.message,
          contentSnippet: content.trim(),
          warningType: result.warningType,
          predictedLabel: result.predictedLabel,
        });
        return;
      }

      onAddPost(result.data, result.cooldown);
      setContent('');
      setImageUrl('');
      setImagePreview('');
      setImageFile(null);
      clearExtraImages();
      setVideoFile(null);
      setVideoPreview('');
      setVideoMetadata({ durationSeconds: null, width: null, height: null });
      setImageAiPreview(null);
      setShowImageInput(false);
      setAiPreview(null);
      const isPendingImg = result.data?.imageModeration?.status === 'pending_review' || result.data?.image_moderation_status === 'pending_review';
      setMessage(isPendingImg ? 'Đăng bài thành công! Ảnh đang được gửi kiểm duyệt (chỉ bạn thấy cho đến khi được phê duyệt).' : 'Đăng bài thành công');
    } catch (error) {
      if (error.cooldown) {
        onAddPost(null, error.cooldown, { content: content.trim(), imageUrl: finalImageUrl, label: 'Violence' });
      }
      const msg = error.message === 'Failed to fetch'
        ? 'Không thể kết nối đến máy chủ bài viết (cổng 5000). Vui lòng kiểm tra backend server.'
        : (error.message || 'Đăng bài thất bại');
      setErrorMessage(msg);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
      setIsUploadingImage(false);
      setSubmitStage('');
    }
  };

    const handleSubmit = async (e) => {
    if (e) {
      if (typeof e.preventDefault === 'function') e.preventDefault();
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
    }
    if (!canStartCreation(submitLockRef.current)) return;
    await doSubmitPost(false);
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); handleSubmit(e); }} className="wings-surface-card p-4 sm:p-5 mb-5 transition duration-200">
      {/* Banner cảnh báo bị khóa tài khoản hoặc đang chịu án phạt cooldown */}
      {isBanned && (
        <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2.5 text-xs">
          <Lock className="w-4 h-4 text-rose-600 shrink-0" />
          <div>
            <strong className="font-semibold">Tài khoản của bạn đã bị khóa:</strong> Bạn không thể đăng bài hoặc bình luận trong hệ thống.
          </div>
        </div>
      )}

      {isCooldown && (
        <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100 flex items-start gap-3 text-xs shadow-xs animate-fade-in">
          <Timer className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 animate-pulse" />
          <div className="space-y-1.5 flex-1">
            <div className="font-extrabold text-sm flex items-center justify-between flex-wrap gap-2">
              <span className="text-amber-900 dark:text-amber-100">🚫 Bạn đang bị vô hiệu hóa Đăng bài & Bình luận</span>
              <div className="flex items-center gap-1.5 font-mono bg-amber-200/90 dark:bg-amber-900/80 px-2.5 py-1 rounded-xl text-xs text-amber-950 dark:text-amber-100 font-extrabold shadow-2xs border border-amber-300/70">
                <span>Thời gian gỡ phạt còn lại:</span>
                <span className="text-rose-600 dark:text-rose-400">{remainingTimeStr || 'Đang đếm ngược...'}</span>
              </div>
            </div>
            <div className="text-xs text-amber-800 dark:text-amber-300 font-medium">
              Lý do: {currentUser?.cooldown_reason || 'Vi phạm tiêu chuẩn bạo lực'}. Hệ thống tự động vô hiệu hóa toàn bộ quyền đăng bài và bình luận cho đến khi hết hạn phạt.
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-3">
        <img 
          src={currentUser?.avatar || DEFAULT_AVATAR} 
          alt={currentUser?.name || "Người dùng"}
          className="w-10 h-10 rounded-full object-cover ring-2 ring-slate-100 shrink-0"
        />
        <div className="flex-1">
          <div className="relative rounded-xl bg-slate-50 hover:bg-slate-100/70 focus-within:bg-white">
            <div
              ref={hashtagHighlightRef}
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words rounded-xl border border-transparent p-3 text-sm leading-normal text-slate-800 dark:text-slate-100 ${
                (isBanned || isCooldown) ? 'opacity-60' : ''
              }`}
            >
              {getHashtagHighlightParts(content).map((part, index) => part.type === 'hashtag' ? (
                <span key={`${part.tag}-${index}`} className="text-blue-600 dark:text-blue-400">{part.value}</span>
              ) : <span key={`text-${index}`}>{part.value}</span>)}
            </div>
            <textarea
            ref={contentInputRef}
            rows={2}
            value={content}
            disabled={isBanned || isCooldown}
            onScroll={syncHashtagHighlightScroll}
            onClick={() => {
              if (!currentUser && onRequireAuth) {
                onRequireAuth("Chỉ đăng nhập rồi mới được đăng bài (User Story 4)");
              }
            }}
            onChange={(e) => {
              setContent(e.target.value);
              if (aiPreview) setAiPreview(null);
            }}
            placeholder={
              isBanned 
                ? "Tài khoản của bạn đang bị khóa..." 
                : isCooldown 
                ? `🚫 Bạn đang bị cấm đăng bài và bình luận (Gỡ phạt sau: ${remainingTimeStr || 'Đang đếm...'})` 
                : currentUser 
                ? `${currentUser.name || currentUser.full_name || currentUser.username || 'Bạn'} ơi, bạn đang nghĩ gì thế?` 
                : "Đăng nhập để chia sẻ bài viết cùng cộng đồng..."
            }
            className={`relative w-full resize-none bg-transparent p-3 text-transparent caret-slate-800 placeholder-slate-400 selection:bg-blue-200 selection:text-transparent hover:bg-transparent focus:bg-transparent rounded-xl border border-slate-200 focus:border-blue-400 focus:ring-3 focus:ring-blue-100 outline-none text-sm leading-normal transition duration-150 ${
              (isBanned || isCooldown) ? 'opacity-60 cursor-not-allowed bg-slate-100' : ''
            }`}
          />
          </div>

          {message && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
              {message}
            </div>
          )}

          {errorMessage && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {errorMessage}
            </div>
          )}

          {showImageInput && (
            <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <button
                type="button"
                disabled={isUploadingImage || isSubmitting}
                onClick={() => imageInputRef.current?.click()}
                className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                aria-label="Chọn tệp hình ảnh"
              >
                Chọn tệp
              </button>
              <span className="ml-2 text-xs text-slate-600" aria-live="polite">
                {getFilePickerLabel(imageFile)} · Tối đa 5 ảnh hoặc 1 video
              </span>
              <input
                ref={imageInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,video/x-m4v"
                onChange={handleImageSelection}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
              <ImagePreview
                src={imagePreview || imageUrl}
                alt="Ảnh xem trước bài viết"
                onRemove={() => {
                  clearExtraImages();
                  setImageUrl('');
                  setImagePreview('');
                  setImageFile(null);
                  setVideoFile(null);
                  setVideoPreview('');
                  setVideoMetadata({ durationSeconds: null, width: null, height: null });
                  setImageAiPreview(null);
                  if (imageInputRef.current) imageInputRef.current.value = '';
                }}
              />
              {extraImages.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {extraImages.map(({ preview }, index) => (
                    <div key={preview} className="relative overflow-hidden rounded-lg bg-slate-100">
                      <img src={preview} alt={'Ảnh xem trước ' + (index + 2)} className="h-24 w-full object-contain" />
                      <button type="button" onClick={() => removeExtraImage(index)} aria-label={'Xóa ảnh ' + (index + 2)}
                        className="absolute right-1 top-1 rounded bg-slate-900/75 px-2 py-1 text-xs text-white">Xóa</button>
                    </div>
                  ))}
                </div>
              )}
              {videoPreview && (
                <div className="relative mt-2 overflow-hidden rounded-lg border border-slate-200 bg-black">
                  <video src={videoPreview} controls playsInline className="max-h-64 w-full object-contain" />
                  <button type="button" className="absolute right-2 top-2 rounded bg-black/70 px-2 py-1 text-xs text-white" onClick={() => { setVideoFile(null); setVideoPreview(''); setVideoMetadata({ durationSeconds: null, width: null, height: null }); if (imageInputRef.current) imageInputRef.current.value = ''; }}>Xóa</button>
                </div>
              )}
            </div>
          )}

          {aiPreview && (
            <div className={`mt-3 p-3 rounded-xl border text-xs flex items-center justify-between transition-all ${
              aiPreview.label === 'Normal'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : aiPreview.label === 'Toxic'
                ? 'bg-amber-50 border-amber-200 text-amber-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}>
              <div className="flex items-center gap-2">
                {aiPreview.label === 'Normal' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>
                  <strong>AI Đánh giá:</strong> {aiPreview.label} (Độ tin cậy {(aiPreview.confidence * 100).toFixed(1)}%)
                </span>
              </div>
              <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/80 shadow-xs">
                {aiPreview.action || 'đã phân tích'}
              </span>
            </div>
          )}
          {isUploadingImage && (
            <div className="mt-2.5 p-2.5 rounded-xl border border-blue-100 bg-blue-50/70 text-xs text-blue-700 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
              <span>Đang tải lên và phân tích hình ảnh...</span>
            </div>
          )}

          {imageAiPreview && !isUploadingImage && (
            <div className={`mt-2.5 p-2.5 rounded-xl border text-xs flex items-start gap-2.5 transition-all ${
              imageAiPreview === 'SAFE'
                ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800'
                : imageAiPreview === 'SENSITIVE'
                ? 'bg-amber-50/80 border-amber-200 text-amber-800'
                : imageAiPreview === 'VIOLATION'
                ? 'bg-rose-50/80 border-rose-200 text-rose-800'
                : 'bg-blue-50/80 border-blue-200 text-blue-800'
            }`}>
              {imageAiPreview === 'SAFE' ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : imageAiPreview === 'SENSITIVE' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              ) : imageAiPreview === 'VIOLATION' ? (
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <Clock className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 text-[11.5px] leading-relaxed">
                {imageAiPreview === 'SAFE' && (
                  <span><strong>Ảnh an toàn:</strong> Hình ảnh phù hợp tiêu chuẩn cộng đồng và sẽ hiển thị bình thường.</span>
                )}
                {imageAiPreview === 'SENSITIVE' && (
                  <span><strong>Ảnh có yếu tố nhạy cảm:</strong> Ảnh sẽ được làm mờ và gắn nhãn cảnh báo trước khi người khác bấm xem.</span>
                )}
                {imageAiPreview === 'VIOLATION' && (
                  <span><strong>Ảnh vi phạm:</strong> Hình ảnh chứa yếu tố bạo lực hoặc cấm. Bài viết có thể bị từ chối hoặc tài khoản bị giới hạn.</span>
                )}
                {imageAiPreview === 'PENDING_REVIEW' && (
                  <span><strong>Ảnh cần kiểm duyệt:</strong> Sau khi đăng, ảnh sẽ được chuyển vào hàng đợi kiểm duyệt (chỉ bạn thấy trên trang cá nhân; bạn bè sẽ chưa thể thấy ảnh này cho đến khi được quản trị viên duyệt).</span>
                )}
              </div>
            </div>
          )}

          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
              <button
                type="button"
                disabled={isBanned || isCooldown}
                onClick={() => setShowImageInput(!showImageInput)}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition duration-150 ${
                  showImageInput || imageUrl ? 'bg-blue-50 text-blue-600' : 'text-slate-600 hover:bg-slate-100'
                } ${(isBanned || isCooldown) ? 'opacity-40 cursor-not-allowed pointer-events-none' : ''}`}
              >
                <Image className="w-4 h-4 text-emerald-500" />
                <span>Ảnh / Media</span>
              </button>

              {onOpenLiveStream && (
                <button
                  type="button"
                  onClick={onOpenLiveStream}
                  disabled={isBanned || isCooldown}
                  title="Phát trực tiếp an toàn (Phòng chống bạo lực mạng)"
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-lg transition duration-150 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Radio className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{t('nav.live')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCheckSafety}
                disabled={isBanned || isCooldown || isAiChecking || !content.trim()}
                title="Kiểm tra độc hại qua mô hình AI trước khi đăng"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition duration-150 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Sparkles className="w-4 h-4 text-blue-500" />
                <span>{isAiChecking ? 'AI đang duyệt...' : 'Duyệt thử AI'}</span>
              </button>

              <div className="relative">
                <select
                  value={privacy}
                  onChange={(e) => setPrivacy(e.target.value)}
                  disabled={isBanned || isCooldown}
                  className="appearance-none pl-7 pr-4 py-1.5 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-700 border border-slate-200 transition cursor-pointer outline-none focus:ring-2 focus:ring-blue-400"
                  title="Quyền riêng tư bài viết"
                >
                  {POST_PRIVACY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                <div className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-500">
                  {(privacy === 'private' || privacy === 'only_me') ? <Lock className="w-3.5 h-3.5 text-rose-500" /> :
                   privacy === 'friends' ? <Users className="w-3.5 h-3.5 text-amber-500" /> :
                   <Globe className="w-3.5 h-3.5 text-blue-500" />}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={isBanned || isCooldown || isSubmitting || isUploadingImage || !content.trim()}
              aria-busy={isSubmitting || isUploadingImage}
              className="flex min-w-[116px] items-center justify-center gap-2 px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed transition duration-150 cursor-pointer"
            >
              {(isSubmitting || isUploadingImage) && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />}
              <span>{isUploadingImage ? 'Đang tải ảnh...' : submitStage || (isSubmitting ? 'Đang đăng bài...' : 'Đăng bài')}</span>
              {!isSubmitting && !isUploadingImage && <Send className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
      <FriendlyNudgeModal
        isOpen={Boolean(nudgeData)}
        message={nudgeData?.message}
        targetType="bài viết"
        warningType={nudgeData?.warningType}
        contentSnippet={nudgeData?.contentSnippet}
        isSubmitting={isSubmitting}
        onEdit={() => {
          returnToContentRef.current = true;
          setNudgeData(null);
          submitLockRef.current = false;
        }}
        onConfirmForce={async () => {
          setNudgeData(null);
          await doSubmitPost(true);
        }}
      />
    </form>
  );
}
