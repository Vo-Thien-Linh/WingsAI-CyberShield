import { useRef, useEffect, useState } from 'react';
import { Image as ImageIcon, Link2, Loader2, Reply, Send, X } from 'lucide-react';
import { DEFAULT_AVATAR } from '../constants/defaults';
import CommentEmojiPicker from './CommentEmojiPicker';
import { fetchPostLinkPreview } from '../api/client';
import { friendService } from '../services/friendService';
import {
  extractFirstUrl,
  findActiveMentionQuery,
  insertMentionAtCursor,
  insertTextAtCursor,
} from '../utils/postComposerExtras';

export default function CommentInputBar({
  avatar,
  userName = 'Bạn',
  userId = null,
  value = '',
  onChange,
  onSubmit,
  disabled = false,
  isSubmitting = false,
  hasContent = false,
  placeholder = 'Viết bình luận công khai...',
  imagePreview = '',
  onSelectImageFile,
  onRemoveImage,
  imageAccept = 'image/*',
  replyingToName = '',
  onCancelReply,
  onInputClick,
  onImageButtonClick,
  inputRef: externalInputRef,
  autoFocus = false,
  compact = false,
  maxLength,
  enableMentions = true,
  enableLinkPreview = true,
  onSelectMention,
  onLinkPreviewChange,
}) {
  const internalInputRef = useRef(null);
  const inputRef = externalInputRef || internalInputRef;
  const fileInputRef = useRef(null);
  const friendsLoadedRef = useRef(false);

  const [mentionQuery, setMentionQuery] = useState(null);
  const [mentionFriends, setMentionFriends] = useState([]);
  const [linkPreview, setLinkPreview] = useState(null);
  const [isFetchingPreview, setIsFetchingPreview] = useState(false);
  const [dismissedUrl, setDismissedUrl] = useState('');

  useEffect(() => {
    if (autoFocus) {
      const timer = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [autoFocus, inputRef]);

  // Reset preview & dismissed state when comment input is cleared
  useEffect(() => {
    if (!String(value || '').trim()) {
      setLinkPreview(null);
      setDismissedUrl('');
      setMentionQuery(null);
      onLinkPreviewChange?.(null);
    }
  }, [value]);

  // Debounced OpenGraph link preview for URLs in comment text
  useEffect(() => {
    if (!enableLinkPreview || !userId || disabled) return undefined;
    const detectedUrl = extractFirstUrl(value);
    if (!detectedUrl) {
      if (linkPreview) {
        setLinkPreview(null);
        onLinkPreviewChange?.(null);
      }
      setIsFetchingPreview(false);
      return undefined;
    }
    if (detectedUrl === dismissedUrl || linkPreview?.url === detectedUrl) {
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsFetchingPreview(true);
      try {
        const res = await fetchPostLinkPreview({ userId, url: detectedUrl });
        if (!cancelled && res?.data?.url) {
          setLinkPreview(res.data);
          onLinkPreviewChange?.(res.data);
        }
      } catch {
        if (!cancelled) {
          setLinkPreview(null);
          onLinkPreviewChange?.(null);
        }
      } finally {
        if (!cancelled) setIsFetchingPreview(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, userId, enableLinkPreview, disabled, dismissedUrl, linkPreview?.url]);

  const ensureMentionFriendsLoaded = async () => {
    if (friendsLoadedRef.current || !enableMentions || !userId) return;
    friendsLoadedRef.current = true;
    try {
      const list = await friendService.getFriendsList();
      if (Array.isArray(list)) setMentionFriends(list);
    } catch {
      // Ignore friend lookup failure
    }
  };

  const updateMentionLookup = (nextText, cursorPos) => {
    if (!enableMentions || !userId || disabled) {
      setMentionQuery(null);
      return;
    }
    const active = findActiveMentionQuery(nextText, cursorPos);
    setMentionQuery(active);
    if (active) ensureMentionFriendsLoaded();
  };

  const filteredFriends = mentionQuery
    ? mentionFriends
        .filter((f) => {
          const q = mentionQuery.query.toLowerCase();
          if (!q) return true;
          const uname = String(f.username || '').toLowerCase();
          const fname = String(f.full_name || f.name || '').toLowerCase();
          return uname.includes(q) || fname.includes(q);
        })
        .slice(0, 50)
    : [];

  const handleSelectMention = (friend) => {
    const uname = friend?.username;
    if (!uname) return;
    const input = inputRef.current;
    const cursorPos = input?.selectionStart ?? String(value || '').length;
    const { nextText, nextCursor } = insertMentionAtCursor(String(value || ''), cursorPos, uname);
    onChange?.(nextText);
    setMentionQuery(null);
    onSelectMention?.({
      userId: friend.id,
      username: uname,
      fullName: friend.full_name || friend.name || uname,
    });
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange?.(nextCursor, nextCursor);
      }
    }, 10);
  };

  const handleInsertEmoji = (emoji) => {
    const input = inputRef.current;
    const base = String(value || '');
    const start = input?.selectionStart ?? base.length;
    const end = input?.selectionEnd ?? start;
    const { nextText, nextCursor } = insertTextAtCursor(base, start, end, emoji);
    onChange?.(nextText);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.setSelectionRange?.(nextCursor, nextCursor);
      }
    }, 15);
  };

  const canSend = !disabled && !isSubmitting && (Boolean(String(value || '').trim()) || hasContent || Boolean(imagePreview));

  return (
    <form onSubmit={onSubmit} className="space-y-2">
      {imagePreview && (
        <div className="flex items-center gap-2 p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs">
          <div className="relative group">
            <img
              src={imagePreview}
              alt="Ảnh bình luận"
              className="w-14 h-14 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
            />
            <button
              type="button"
              onClick={onRemoveImage}
              className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white rounded-full p-0.5 shadow hover:bg-rose-600 transition cursor-pointer"
              title="Xóa ảnh"
              aria-label="Xóa ảnh"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          <div className="flex-1 text-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
              Ảnh đính kèm sẽ được đăng cùng bình luận
            </span>
          </div>
        </div>
      )}

      {isFetchingPreview && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-500">
          <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
          <span>Đang tải xem trước liên kết...</span>
        </div>
      )}

      {linkPreview && !isFetchingPreview && (
        <div className="relative flex items-center gap-2 p-2 pr-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs">
          {linkPreview.image && (
            <img
              src={linkPreview.image}
              alt={linkPreview.title || 'Xem trước liên kết'}
              className="w-11 h-11 rounded-lg object-cover shrink-0 bg-slate-100"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[10px] text-slate-500 truncate">
              <Link2 className="w-2.5 h-2.5 shrink-0 text-blue-500" />
              <span>{linkPreview.siteName || linkPreview.domain || linkPreview.url}</span>
            </div>
            <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
              {linkPreview.title || linkPreview.url}
            </div>
          </div>
          <button
            type="button"
            aria-label="Xóa xem trước liên kết bình luận"
            onClick={() => {
              setDismissedUrl(linkPreview.url);
              setLinkPreview(null);
              onLinkPreviewChange?.(null);
            }}
            className="absolute top-1.5 right-1.5 p-0.5 rounded-full text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {replyingToName && (
        <div className="flex items-center justify-between px-3 py-1 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-lg text-[11px] text-blue-700 dark:text-blue-300 animate-fade-in">
          <div className="flex items-center gap-1.5 font-medium truncate">
            <Reply className="w-3 h-3 text-blue-600 dark:text-blue-400 rotate-180 shrink-0" />
            <span className="truncate">Đang trả lời <strong>@{replyingToName}</strong></span>
          </div>
          {onCancelReply && (
            <button
              type="button"
              onClick={onCancelReply}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-0.5 rounded cursor-pointer shrink-0"
              title="Hủy trả lời"
              aria-label="Hủy trả lời"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {mentionQuery && filteredFriends.length > 0 && (
        <div
          role="listbox"
          aria-label="Gợi ý gắn thẻ bạn bè trong bình luận"
          className="max-h-44 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800"
        >
          {filteredFriends.length > 5 && (
            <div className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-800/95 backdrop-blur-xs px-2.5 py-1 text-[10px] font-semibold text-slate-500">
              Gợi ý bạn bè ({filteredFriends.length}) · Cuộn hoặc gõ tiếp để lọc
            </div>
          )}
          {filteredFriends.map((friend) => (
            <button
              key={friend.id || friend.username}
              type="button"
              role="option"
              onClick={() => handleSelectMention(friend)}
              className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left hover:bg-indigo-50/70 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <img
                src={friend.avatar_url || friend.avatar || DEFAULT_AVATAR}
                alt={friend.full_name || friend.name || friend.username}
                className="w-6 h-6 rounded-full object-cover shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {friend.full_name || friend.name || friend.username}
                </div>
                <div className="text-[10px] text-indigo-600 dark:text-indigo-400 truncate">@{friend.username}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-2 items-center">
        <img
          src={avatar || DEFAULT_AVATAR}
          alt={userName}
          onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
          className={`${compact ? 'w-7 h-7' : 'w-8 h-8'} rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700`}
        />
        <div className="flex-1 relative flex items-center">
          <input
            ref={inputRef}
            type="text"
            value={value}
            maxLength={maxLength}
            disabled={disabled}
            onClick={(e) => {
              onInputClick?.(e);
              updateMentionLookup(e.currentTarget.value, e.currentTarget.selectionStart);
            }}
            onKeyUp={(e) => {
              if (e.key === 'Escape') {
                setMentionQuery(null);
                return;
              }
              updateMentionLookup(e.currentTarget.value, e.currentTarget.selectionStart);
            }}
            onChange={(e) => {
              onChange?.(e.target.value);
              updateMentionLookup(e.target.value, e.target.selectionStart);
            }}
            placeholder={placeholder}
            className={`w-full pl-3.5 pr-24 ${compact ? 'py-1.5' : 'py-2'} text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-full focus:outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-950 ${
              disabled ? 'opacity-60 cursor-not-allowed bg-slate-100 dark:bg-slate-800/60' : ''
            }`}
          />

          <input
            ref={fileInputRef}
            type="file"
            accept={imageAccept}
            onChange={onSelectImageFile}
            className="hidden"
          />

          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            <CommentEmojiPicker
              disabled={disabled}
              onSelectEmoji={handleInsertEmoji}
            />

            {onSelectImageFile && (
              <button
                type="button"
                onClick={() => {
                  if (onImageButtonClick && onImageButtonClick() === false) return;
                  fileInputRef.current?.click();
                }}
                disabled={disabled || isSubmitting}
                title="Đính kèm ảnh vào bình luận"
                aria-label="Đính kèm ảnh vào bình luận"
                className={`p-1 rounded-full transition ${
                  disabled
                    ? 'text-slate-300 opacity-40 cursor-not-allowed pointer-events-none'
                    : 'text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-700 cursor-pointer'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
              </button>
            )}

            <button
              type="submit"
              disabled={!canSend}
              title="Gửi bình luận"
              aria-label="Gửi bình luận"
              className="p-1 text-blue-600 dark:text-blue-400 hover:text-blue-700 disabled:opacity-30 disabled:hover:text-blue-600 disabled:cursor-not-allowed cursor-pointer"
            >
              {isSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
