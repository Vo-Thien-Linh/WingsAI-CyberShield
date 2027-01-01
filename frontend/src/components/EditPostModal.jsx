import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Image as ImageIcon, Save, Globe, Users, Lock } from 'lucide-react';
import { uploadPostImage } from '../api/client';
import ImagePreview from './ImagePreview';
import FriendlyNudgeModal from './FriendlyNudgeModal';
import { validateImageFile } from '../utils/imageLogic';
import { normalizePostPrivacy, POST_PRIVACY_OPTIONS } from '../utils/postPrivacy';

export default function EditPostModal({ post, isOpen, onClose, onSave, hidePrivacy = false, uploadImageFn = null }) {
  const [content, setContent] = useState(post?.content || '');
  const [imageUrl, setImageUrl] = useState(post?.image || post?.image_url || post?.imageUrl || '');
  const [extraImageUrls, setExtraImageUrls] = useState(() => Array.isArray(post?.imageUrls) ? post.imageUrls.slice(1) : []);
  const [imageCleanupToken, setImageCleanupToken] = useState(null);
  const [privacy, setPrivacy] = useState(post?.privacy || 'public');
  const [imagePreview, setImagePreview] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [nudgeData, setNudgeData] = useState(null);
  const imageUploadIdRef = useRef(0);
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

  if (!isOpen || !post) return null;

  const handleImageChange = async (event) => {
    const files = Array.from(event.target.files || []);
    const file = files[0];
    if (!file) return;
    event.target.value = '';

    const invalid = files.map((item) => validateImageFile(item)).find((result) => !result.valid);
    if (files.length > 5 || invalid) {
      setErrorMessage(invalid?.message || 'Mỗi bài viết được đính kèm tối đa 5 ảnh.');
      event.target.value = '';
      return;
    }

    setErrorMessage('');
    const uploadId = ++imageUploadIdRef.current;
    setIsUploadingImage(true);
    setImagePreview(URL.createObjectURL(file));
    try {
      let nextUrl = '';
      let nextToken = null;
      if (uploadImageFn) {
        const uploaded = await uploadImageFn(file);
        nextUrl = typeof uploaded === 'string' ? uploaded : (uploaded?.url || '');
        nextToken = typeof uploaded === 'object' ? (uploaded?.cleanupToken || null) : null;
      } else {
        const uploadedUrl = await uploadPostImage(file);
        nextUrl = uploadedUrl;
      }
      if (uploadId === imageUploadIdRef.current) {
        const extraUrls = [];
        if (!uploadImageFn) {
          for (const extra of files.slice(1)) extraUrls.push(await uploadPostImage(extra));
        }
        if (uploadId !== imageUploadIdRef.current) return;
        setImageUrl(nextUrl);
        setExtraImageUrls(extraUrls);
        setImageCleanupToken(nextToken);
      }
    } catch (error) {
      if (uploadId !== imageUploadIdRef.current) return;
      setImagePreview('');
      setErrorMessage(error.message || 'Tải ảnh thất bại');
    } finally {
      if (uploadId === imageUploadIdRef.current) setIsUploadingImage(false);
    }
  };

  const handleSubmit = async (event, forcePost = false) => {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (!content.trim() && !(hidePrivacy && imageUrl)) {
      setErrorMessage('Nội dung không được để trống');
      return;
    }
    if (isUploadingImage) {
      setErrorMessage('Vui lòng chờ ảnh tải lên xong trước khi lưu');
      return;
    }

    setIsSaving(true);
    setErrorMessage('');
    try {
      const result = await onSave({
        content: content.trim(),
        imageUrl: imageUrl || null,
        ...(!uploadImageFn && (Array.isArray(post.imageUrls) || extraImageUrls.length)
          ? { imageUrls: [imageUrl, ...extraImageUrls].filter(Boolean) } : {}),
        imageCleanupToken,
        privacy: normalizePostPrivacy(privacy),
        forcePost,
      });

      if (result?.nudge) {
        setNudgeData({
          message: result.message,
          contentSnippet: content.trim(),
          warningType: result.warningType,
          predictedLabel: result.predictedLabel,
        });
        return;
      }
    } catch (error) {
      setErrorMessage(error.message || 'Cập nhật bài viết thất bại');
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 px-3 py-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form
        onSubmit={handleSubmit}
        onMouseDown={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">Chỉnh sửa bài viết</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Đóng">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          <textarea
            ref={contentInputRef}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={5}
            className="min-h-32 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 outline-none transition focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
            placeholder="Nội dung bài viết"
          />

          {!hidePrivacy && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            {privacy === 'friends' ? <Users className="h-4 w-4 text-amber-500" /> : privacy === 'only_me' || privacy === 'private' ? <Lock className="h-4 w-4 text-rose-500" /> : <Globe className="h-4 w-4 text-blue-500" />}
            <span>Quyền riêng tư</span>
            <select value={privacy === 'private' ? 'only_me' : privacy} onChange={(event) => setPrivacy(event.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs">
              {POST_PRIVACY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          )}

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">
            <ImageIcon className="h-4 w-4 text-emerald-500" />
            <span>Chọn ảnh khác</span>
            <input
              type="file"
              multiple={!uploadImageFn}
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleImageChange}
              className="sr-only"
            />
          </label>

          <ImagePreview
            src={imagePreview || imageUrl}
            alt="Ảnh đính kèm bài viết"
            onRemove={() => {
              imageUploadIdRef.current += 1;
              setIsUploadingImage(false);
              setImageUrl(extraImageUrls[0] || '');
              setExtraImageUrls((urls) => urls.slice(1));
              setImageCleanupToken(null);
              setImagePreview('');
            }}
          />
          {extraImageUrls.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {extraImageUrls.map((url, index) => (
                <div key={url} className="relative overflow-hidden rounded-lg bg-slate-100">
                  <img src={url} alt={'Ảnh đính kèm ' + (index + 2)} className="h-24 w-full object-contain" />
                  <button type="button" aria-label={'Xóa ảnh ' + (index + 2)}
                    onClick={() => setExtraImageUrls((urls) => urls.filter((_, i) => i !== index))}
                    className="absolute right-1 top-1 rounded bg-slate-900/75 px-2 py-1 text-xs text-white">Xóa</button>
                </div>
              ))}
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
              {errorMessage}
            </div>
          )}
        </div>

        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-100 bg-white px-4 py-3">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            Hủy
          </button>
          <button
            type="submit"
            disabled={isSaving || isUploadingImage}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'Đang lưu...' : 'Lưu'}</span>
          </button>
        </div>
      </form>

      <FriendlyNudgeModal
        isOpen={Boolean(nudgeData)}
        message={nudgeData?.message}
        targetType="bài viết"
        warningType={nudgeData?.warningType}
        contentSnippet={nudgeData?.contentSnippet}
        isSubmitting={isSaving}
        onEdit={() => {
          returnToContentRef.current = true;
          setNudgeData(null);
        }}
        onConfirmForce={async () => {
          setNudgeData(null);
          await handleSubmit(null, true);
        }}
      />
    </div>,
    document.body
  );
}
