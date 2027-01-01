import ZoomableImage from './ZoomableImage';
import PostImageGallery from './PostImageGallery';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageCircle, Share2, Bookmark, MoreHorizontal, ShieldCheck, Reply,
  CheckCircle2, Send, ThumbsUp, Flag, Scale, ShieldAlert, AlertCircle, Pencil, Trash2, ExternalLink,
  Image as ImageIcon, X, Eye, EyeOff, Loader2, Sparkles, Timer, Lock, Globe, Users, UserX, Pin,
  MapPin, CalendarClock, BarChart3, Link2, History, MessageSquareOff
} from 'lucide-react';
import { appealCommentModeration, appealPostModeration, sharePost, updateComment, updateCommentReaction, updatePostReaction, uploadPostImage, toggleSavePostApi, togglePinPostApi, votePostPoll, updatePostCommentPermission } from '../api/client';
import { formatScheduledDateTime } from '../utils/postComposerExtras';
import { canViewerOpenEditHistory } from '../utils/postGroup2Helpers';
import EditHistoryModal from './EditHistoryModal';
import {
  applyReactionCounts,
  applyReactionState,
  getSummaryReactions,
  getTotalReactionCount,
  normalizeReactionCounts,
  rollbackReactionState,
  REACTIONS,
} from '../utils/reactionLogic';
import { DEFAULT_AVATAR } from '../constants/defaults';
import { computeMeasuredPopoverPlacement } from '../utils/popoverLogic';
import { canDeletePost, canEditPost, canPinPost, canReportPost, isHardHiddenViolationPost } from '../utils/postActionLogic';
import { getModerationNoticeText, moderationViolationNotice } from '../utils/moderationNoticeLogic';
import { canSubmitImageAppeal, hasNonNormalModerationLabel, shouldHideContentForViewer, shouldShowPostAiLabel } from '../utils/imageModerationReviewLogic';
import { shouldClosePostMenuForPointer } from '../utils/menuLogic';
import EditPostModal from './EditPostModal';
import { getPostPrivacyLabel, normalizePostPrivacy } from '../utils/postPrivacy';
import DeletePostModal from './DeletePostModal';
import InlineNotice from './InlineNotice';
import VerifiedBadge from './VerifiedBadge';
import SharePostModal from './SharePostModal';
import OriginalPostModal from './OriginalPostModal';
import PostReactionsModal from './PostReactionsModal';
import FriendlyNudgeModal from './FriendlyNudgeModal';
import HashtagText from './HashtagText';
import CommentInputBar from './CommentInputBar';
import CommentReactionButton from './CommentReactionButton';
import { buildCommentTree } from '../utils/commentThreadLogic';
import { formatRelativeTime } from '../utils/timeAgo';

function PortalPopover({ anchorRef, open, children, className = '', gap = 8, onRequestClose, onMouseEnter, onMouseLeave }) {
  const popoverRef = useRef(null);
  const [style, setStyle] = useState({ position: 'fixed', left: 0, top: 0, visibility: 'hidden', pointerEvents: 'none' });
  const [placement, setPlacement] = useState('top');

  useLayoutEffect(() => {
    if (!open) return undefined;

    const updatePosition = () => {
      const anchor = anchorRef.current;
      const popover = popoverRef.current;
      if (!anchor || !popover) return;

      const next = computeMeasuredPopoverPlacement({
        anchorRect: anchor.getBoundingClientRect(),
        popoverSize: popover.getBoundingClientRect(),
        viewport: { width: window.innerWidth, height: window.innerHeight },
        gap,
      });

      if (!next.ready) {
        setStyle({ position: 'fixed', left: 0, top: 0, visibility: 'hidden', pointerEvents: 'none' });
        return;
      }

      setPlacement(next.placement);
      setStyle({
        position: 'fixed',
        top: `${next.top}px`,
        left: `${next.left}px`,
        visibility: 'visible',
        pointerEvents: 'auto',
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', updatePosition, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [anchorRef, children, gap, open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onRequestClose?.();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onRequestClose, open]);

  if (!open) return null;

  return createPortal(
    <div
      ref={popoverRef}
      style={style}
      className={`z-50 ${className}`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {/* Cầu nối vô hình giúp con trỏ chuột di chuyển qua khoảng cách gap giữa nút và thanh cảm xúc mà không bị mất hover */}
      <div
        className={`absolute inset-x-0 pointer-events-auto ${placement === 'bottom' ? '-top-3.5 h-4' : '-bottom-3.5 h-4'}`}
        aria-hidden="true"
      />
      {children}
    </div>,
    document.body
  );
}


export default function PostCard({
  post,
  currentUser,
  onToggleLike,
  onAddComment,
  onOpenReportModal,
  onOpenAppealModal,
  onRequireAuth,
  onRequireLogin,
  onOpenProfile,
  onEditPost,
  onDeletePost,
  openPostMenuId,
  onTogglePostMenu,
  onClosePostMenu,
  onDismissNotice,
  onSharePost,
  allPosts = [],
  onUpdatePost,
  isTargeted = false,
  targetType = null,
  targetActor = null,
  targetCommentId = null,
  onToggleSave,
  onTogglePin,
  showPinnedBadge = false,
  inCommentModal = false
}) {
  const [showComments, setShowComments] = useState(Boolean(inCommentModal));
  const [showCommentModal, setShowCommentModal] = useState(false);
  const [highlightedCommentId, setHighlightedCommentId] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [commentImageFile, setCommentImageFile] = useState(null);
  const [commentImagePreview, setCommentImagePreview] = useState('');
  const [isUploadingCommentImage, setIsUploadingCommentImage] = useState(false);
  const [replyingTo, setReplyingTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [replyImageFile, setReplyImageFile] = useState(null);
  const [replyImagePreview, setReplyImagePreview] = useState('');
  const [isUploadingReplyImage, setIsUploadingReplyImage] = useState(false);
  const [editingComment, setEditingComment] = useState(null); // { id, text }
  const [isSavingCommentEdit, setIsSavingCommentEdit] = useState(false);
  const [commentEditError, setCommentEditError] = useState('');
  const commentInputRef = useRef(null);
  const modalCommentInputRef = useRef(null);
  const replyInputRef = useRef(null);
  const editCommentInputRef = useRef(null);
  const focusCommentAfterNudgeRef = useRef(null);


  const handleReplyToComment = (targetComment) => {
    if (['pending_review', 'rejected_hold', 'rejected_admin', 'appeal_pending', 'rejected_final'].includes(targetComment.imageModeration?.status || targetComment.image_moderation_status)) return;
    if (isBanned || isCooldown) return;
    if (!currentUser && onRequireAuth) {
      onRequireAuth("Vui lòng đăng nhập để trả lời bình luận");
      return;
    }
    const authorName = targetComment.author?.name || 'Người dùng';
    setShowComments(true);
    setReplyingTo({ id: targetComment.id, authorName });
    setReplyText('');
  };
  const [unblurredComments, setUnblurredComments] = useState({});
  const [unblurredPosts, setUnblurredPosts] = useState({});
  const [revealedComments, setRevealedComments] = useState({});
  const [revealedSensitivePost, setRevealedSensitivePost] = useState(false);
  const [appealSubmitting, setAppealSubmitting] = useState(false);
  const [appealError, setAppealError] = useState('');
  const appealLockRef = useRef(false);
  const commentAppealLocksRef = useRef(new Set());
  const [pendingCommentAppealId, setPendingCommentAppealId] = useState(null);
  const [commentAppealError, setCommentAppealError] = useState('');
  const isBanned = currentUser?.status === 'banned';
  const cooldownVal = currentUser?.cooldown_until || currentUser?.cooldownUntil;
  const cooldownUntil = cooldownVal ? new Date(cooldownVal) : null;
  const isCooldown = (currentUser?.status === 'cooldown' || Boolean(cooldownUntil && cooldownUntil > new Date())) && Boolean(cooldownUntil && cooldownUntil > new Date());
  const [cooldownRemainingStr, setCooldownRemainingStr] = useState('');

  useEffect(() => {
    if (!isCooldown || !cooldownUntil) {
      setCooldownRemainingStr('');
      return;
    }
    const updateCountdown = () => {
      const now = new Date();
      const diff = cooldownUntil - now;
      if (diff <= 0) {
        setCooldownRemainingStr('0 giây (đã hết hạn)');
        return;
      }
      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      if (hours > 0) setCooldownRemainingStr(`${hours} giờ ${minutes} phút ${seconds} giây`);
      else if (minutes > 0) setCooldownRemainingStr(`${minutes} phút ${seconds} giây`);
      else setCooldownRemainingStr(`${seconds} giây`);
    };
    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [isCooldown, cooldownVal]);
  const commentFileInputRef = useRef(null);
  const commentSubmitLockRef = useRef(false);
  const [commentNudgeData, setCommentNudgeData] = useState(null);
  useLayoutEffect(() => {
    if (commentNudgeData || !focusCommentAfterNudgeRef.current) return;
    const mode = focusCommentAfterNudgeRef.current;
    focusCommentAfterNudgeRef.current = null;
    const input = mode === 'edit' ? editCommentInputRef.current
      : mode === 'reply' ? replyInputRef.current
        : showCommentModal ? modalCommentInputRef.current : commentInputRef.current;
    if (!input || input.disabled) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, [commentNudgeData, showCommentModal]);
  const handleModerationAppeal = async () => {
    if (appealLockRef.current || !canSubmitImageAppeal(post.imageModeration?.status, appealSubmitting)) return;
    appealLockRef.current = true;
    setAppealSubmitting(true);
    setAppealError('');
    try {
      const result = await appealPostModeration({ userId: currentUser?.id, postId: post.id });
      onUpdatePost?.(post.id, { imageModeration: { ...post.imageModeration, status: 'appeal_pending', noticeType: 'appeal_pending', noticeText: getModerationNoticeText('post', 'appeal_pending'), appealedAt: result.data?.appealedAt || new Date().toISOString() } });
    } catch (error) {
      setAppealError(error.message || 'Không thể gửi khiếu nại.');
    } finally {
      appealLockRef.current = false;
      setAppealSubmitting(false);
    }
  };
  const handleCommentModerationAppeal = async (comment) => {
    const id = String(comment.id);
    if (commentAppealLocksRef.current.has(id) || !canSubmitImageAppeal(comment.imageModeration?.status, pendingCommentAppealId === id)) return;
    commentAppealLocksRef.current.add(id);
    setPendingCommentAppealId(id);
    setCommentAppealError('');
    try {
      const result = await appealCommentModeration({ userId: currentUser?.id, postId: post.id, commentId: comment.id });
      onUpdatePost?.(post.id, {
        commentModeration: {
          id,
          imageModeration: {
            ...comment.imageModeration,
            status: 'appeal_pending',
            noticeType: 'appeal_pending',
            noticeText: getModerationNoticeText('comment', 'appeal_pending'),
            appealedAt: result.data?.appealedAt || new Date().toISOString(),
          },
        }
      });
    } catch (error) {
      setCommentAppealError(error.message || 'Không thể gửi khiếu nại.');
    } finally {
      commentAppealLocksRef.current.delete(id);
      setPendingCommentAppealId(null);
    }
  };

  // Tự động mở khung bình luận và highlight đúng bình luận được nhắc đến từ thông báo
  useEffect(() => {
    if (isTargeted && targetType === 'comment') {
      setShowComments(true);

      const timer = setTimeout(() => {
        let target = null;
        // 1. Thử tìm theo mã bình luận targetCommentId
        if (targetCommentId) {
          target = post.comments?.find(c => String(c.id) === String(targetCommentId));
        }
        // 2. Thử tìm theo người gửi bình luận (actor)
        if (!target && targetActor) {
          target = [...(post.comments || [])].reverse().find(c =>
            (c.author?.id && (String(c.author.id) === String(targetActor.id) || String(c.author.id) === String(targetActor.userId))) ||
            (c.author?.name && targetActor?.name && c.author.name.trim().toLowerCase() === targetActor.name.trim().toLowerCase())
          );
        }
        // 3. Fallback: Lấy bình luận mới nhất trong bài
        if (!target && post.comments && post.comments.length > 0) {
          target = post.comments[post.comments.length - 1];
        }

        if (target) {
          setHighlightedCommentId(target.id);
          const el = document.getElementById(`comment-${target.id}`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          const clearTimer = setTimeout(() => {
            setHighlightedCommentId(null);
          }, 4500);
          return () => clearTimeout(clearTimer);
        }
      }, 250);

      return () => clearTimeout(timer);
    }
  }, [isTargeted, targetType, targetCommentId, targetActor, post.comments]);

  const selectImageForComposer = (e, setFile, setPreview) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      alert('Vui lòng chọn tệp hình ảnh hợp lệ.');
      return;
    }
    setFile(file);
    setPreview((prevUrl) => {
      if (prevUrl) URL.revokeObjectURL(prevUrl);
      return URL.createObjectURL(file);
    });
  };

  const handleCommentImageSelect = (e) => {
    selectImageForComposer(e, setCommentImageFile, setCommentImagePreview);
  };

  const handleRemoveCommentImage = () => {
    setCommentImageFile(null);
    if (commentImagePreview) {
      URL.revokeObjectURL(commentImagePreview);
    }
    setCommentImagePreview('');
    if (commentFileInputRef.current) {
      commentFileInputRef.current.value = '';
    }
  };

  const handleReplyImageSelect = (e) => {
    selectImageForComposer(e, setReplyImageFile, setReplyImagePreview);
  };

  const handleRemoveReplyImage = () => {
    setReplyImageFile(null);
    if (replyImagePreview) {
      URL.revokeObjectURL(replyImagePreview);
    }
    setReplyImagePreview('');
  };
  const [isSaved, setIsSaved] = useState(Boolean(post.isSaved));
  const [isSaving, setIsSaving] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const [isPinned, setIsPinned] = useState(Boolean(post.isPinned || post.is_pinned) && !isHardHiddenViolationPost(post));
  const [isPinning, setIsPinning] = useState(false);
  const [localPoll, setLocalPoll] = useState(post.poll || null);
  const [isVotingPoll, setIsVotingPoll] = useState(false);
  const [pollError, setPollError] = useState('');
  const [commentMentions, setCommentMentions] = useState([]);
  const [replyMentions, setReplyMentions] = useState([]);
  const [commentLinkPreview, setCommentLinkPreview] = useState(null);
  const [replyLinkPreview, setReplyLinkPreview] = useState(null);
  const [localCommentPermission, setLocalCommentPermission] = useState(post.commentPermission || 'everyone');
  const [isUpdatingCommentPerm, setIsUpdatingCommentPerm] = useState(false);
  const [editHistoryModalState, setEditHistoryModalState] = useState(null);

  useEffect(() => {
    setLocalCommentPermission(post.commentPermission || 'everyone');
  }, [post.commentPermission]);

  const handleChangeCommentPermission = async (nextPermission) => {
    closePostMenu();
    if (!currentUser?.id || isUpdatingCommentPerm) return;
    const prevPerm = localCommentPermission;
    setLocalCommentPermission(nextPermission);
    setIsUpdatingCommentPerm(true);
    try {
      const res = await updatePostCommentPermission({
        userId: currentUser.id,
        postId: post.id,
        commentPermission: nextPermission,
      });
      const updatedPerm = res?.data?.commentPermission || nextPermission;
      setLocalCommentPermission(updatedPerm);
      onUpdatePost?.({ ...post, commentPermission: updatedPerm });
    } catch (err) {
      setLocalCommentPermission(prevPerm);
      setPostError(err?.message || 'Không thể cập nhật quyền bình luận');
    } finally {
      setIsUpdatingCommentPerm(false);
    }
  };

  useEffect(() => {
    setLocalPoll(post.poll || null);
  }, [post.poll]);

  const handleVotePoll = async (optionId) => {
    if (!currentUser?.id) {
      if (onRequireLogin) onRequireLogin();
      else if (onRequireAuth) onRequireAuth('Vui lòng đăng nhập để bình chọn khảo sát');
      return;
    }
    if (isVotingPoll || !localPoll || localPoll.isExpired) return;
    setPollError('');
    setIsVotingPoll(true);
    try {
      const res = await votePostPoll({ userId: currentUser.id, postId: post.id, optionId });
      const updatedPoll = res?.data?.poll || null;
      if (updatedPoll) {
        setLocalPoll(updatedPoll);
        onUpdatePost?.({ ...post, poll: updatedPoll });
      }
    } catch (err) {
      setPollError(err?.message || 'Không thể bình chọn khảo sát');
    } finally {
      setIsVotingPoll(false);
    }
  };

  useEffect(() => {
    setIsSaved(Boolean(post.isSaved));
  }, [post.isSaved]);

  useEffect(() => {
    setIsPinned(Boolean(post.isPinned || post.is_pinned) && !isHardHiddenViolationPost(post));
  }, [post.isPinned, post.is_pinned, post.ai_status, post.moderationStatus, post.aiStatus?.status, post.imageModeration?.status, post.image_moderation_status, post.isHidden, post.isHardHidden]);

  const handleTogglePin = async (e) => {
    if (e) e.stopPropagation();
    closePostMenu();
    if (!currentUser?.id) {
      if (onRequireLogin) onRequireLogin();
      else if (onRequireAuth) onRequireAuth('Vui lòng đăng nhập để ghim bài viết');
      return;
    }
    if (isHardHiddenViolationPost(post)) {
      setSaveToast('Không thể ghim bài viết đang bị ẩn hoặc đang chờ xử lý do vi phạm tiêu chuẩn cộng đồng');
      setTimeout(() => setSaveToast(false), 3000);
      return;
    }

    const previousPinned = isPinned;
    const nextPinned = !previousPinned;
    setIsPinned(nextPinned);
    setIsPinning(true);

    try {
      const res = await togglePinPostApi(post.id, nextPinned);
      const serverPinned = res?.isPinned ?? Boolean(res?.data?.isPinned ?? nextPinned);
      const serverPinnedAt = res?.pinnedAt ?? res?.data?.pinnedAt ?? (serverPinned ? new Date().toISOString() : null);
      setIsPinned(serverPinned);
      post.isPinned = serverPinned;
      post.pinnedAt = serverPinnedAt;
      setSaveToast(res?.message || (serverPinned ? 'Đã ghim bài viết lên đầu trang cá nhân' : 'Đã bỏ ghim bài viết khỏi trang cá nhân'));
      setTimeout(() => setSaveToast(false), 2400);
      onTogglePin?.(post.id, serverPinned, serverPinnedAt, res?.data);
    } catch (err) {
      setIsPinned(previousPinned);
      post.isPinned = previousPinned;
      setSaveToast(err.message || 'Không thể cập nhật trạng thái ghim bài viết');
      setTimeout(() => setSaveToast(false), 2600);
    } finally {
      setIsPinning(false);
    }
  };

  const handleToggleSave = async (e) => {
    if (e) e.stopPropagation();
    if (!currentUser?.id) {
      if (onRequireLogin) onRequireLogin();
      else if (onRequireAuth) onRequireAuth("Vui lòng đăng nhập để lưu bài viết");
      return;
    }

    const previousState = isSaved;
    const nextState = !previousState;
    setIsSaved(nextState);
    setIsSaving(true);
    setSaveToast(nextState ? 'Đã lưu bài viết vào mục Yêu thích' : 'Đã bỏ lưu bài viết');
    setTimeout(() => setSaveToast(false), 2200);

    try {
      const res = await toggleSavePostApi(post.id);
      const serverSaved = res?.isSaved ?? nextState;
      setIsSaved(serverSaved);
      post.isSaved = serverSaved;
      if (onToggleSave) {
        onToggleSave(post.id, serverSaved);
      }
    } catch (err) {
      setIsSaved(previousState);
      post.isSaved = previousState;
      setSaveToast('Lỗi khi lưu bài viết: ' + (err.message || 'Thất bại'));
      setTimeout(() => setSaveToast(false), 2200);
      console.warn('Lỗi lưu bài viết:', err.message);
    } finally {
      setIsSaving(false);
    }
  };
  const [copiedToast, setCopiedToast] = useState(false);
  const [currentReaction, setCurrentReaction] = useState(post.myReaction || (post.isLiked ? 'like' : null));
  const [reactionCounts, setReactionCounts] = useState(() => normalizeReactionCounts(post.reactionCounts || post.counts));
  const [reactionCount, setReactionCount] = useState(() => {
    const totalFromCounts = getTotalReactionCount(post.reactionCounts || post.counts);
    return totalFromCounts || post.totalReactions || post.likesCount || 0;
  });
  const [reactionError, setReactionError] = useState('');
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [showReactionSummary, setShowReactionSummary] = useState(false);
  const [hoveredReactionId, setHoveredReactionId] = useState(null);
  const [isReactionsModalOpen, setIsReactionsModalOpen] = useState(false);
  const longPressTimerRef = useRef(null);
  const isLongPressingRef = useRef(false);
  const suppressNextReactionClickRef = useRef(false);
  const suppressClickTimerRef = useRef(null);

  const markNextReactionClickSuppressed = () => {
    suppressNextReactionClickRef.current = true;
    if (suppressClickTimerRef.current) clearTimeout(suppressClickTimerRef.current);
    suppressClickTimerRef.current = setTimeout(() => {
      suppressNextReactionClickRef.current = false;
      suppressClickTimerRef.current = null;
    }, 400);
  };

  const [localShowPostMenu, setLocalShowPostMenu] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showOriginalModal, setShowOriginalModal] = useState(false);
  const [localSharesCount, setLocalSharesCount] = useState(post.sharesCount || 0);
  const [postError, setPostError] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const reactionSummaryRef = useRef(null);

  const reactionPickerRef = useRef(null);
  const reactionPickerTimeoutRef = useRef(null);

  const handleOpenReactionPicker = useCallback(() => {
    if (reactionPickerTimeoutRef.current) {
      clearTimeout(reactionPickerTimeoutRef.current);
      reactionPickerTimeoutRef.current = null;
    }
    setShowReactionPicker(true);
  }, []);

  const handleCloseReactionPicker = useCallback((delay = 350) => {
    if (reactionPickerTimeoutRef.current) {
      clearTimeout(reactionPickerTimeoutRef.current);
    }
    reactionPickerTimeoutRef.current = setTimeout(() => {
      setShowReactionPicker(false);
      setHoveredReactionId(null);
      reactionPickerTimeoutRef.current = null;
    }, delay);
  }, []);

  // Xử lý nhấn giữ (Long press) mở bảng chọn cảm xúc & kéo chọn; chống double-fire giữa mouseUp/touchEnd và onClick
  const handleReactionButtonMouseDown = (e) => {
    if (e.button !== 0) return;
    isLongPressingRef.current = false;
    suppressNextReactionClickRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      isLongPressingRef.current = true;
      setShowReactionPicker(true);
    }, 260);
  };

  const handleReactionButtonMouseUp = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    markNextReactionClickSuppressed();
    if (!isLongPressingRef.current) {
      if (hoveredReactionId) {
        handleSelectReaction(hoveredReactionId);
        setHoveredReactionId(null);
      } else {
        handleSelectReaction(currentReaction || 'like');
      }
    } else if (hoveredReactionId) {
      handleSelectReaction(hoveredReactionId);
      setHoveredReactionId(null);
      setShowReactionPicker(false);
    }
    isLongPressingRef.current = false;
  };

  const handleReactionTouchStart = () => {
    isLongPressingRef.current = false;
    suppressNextReactionClickRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      isLongPressingRef.current = true;
      setShowReactionPicker(true);
    }, 260);
  };

  const handleReactionTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    markNextReactionClickSuppressed();
    if (isLongPressingRef.current && hoveredReactionId) {
      handleSelectReaction(hoveredReactionId);
      setHoveredReactionId(null);
      setShowReactionPicker(false);
    } else if (!isLongPressingRef.current) {
      handleSelectReaction(currentReaction || 'like');
    }
    isLongPressingRef.current = false;
  };

  useEffect(() => {
    return () => {
      if (reactionPickerTimeoutRef.current) {
        clearTimeout(reactionPickerTimeoutRef.current);
      }
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
      }
      if (suppressClickTimerRef.current) {
        clearTimeout(suppressClickTimerRef.current);
      }
    };
  }, []);

  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);
  const usesSharedMenuState = openPostMenuId !== undefined && onTogglePostMenu && onClosePostMenu;
  const showPostMenu = usesSharedMenuState
    ? String(openPostMenuId || '') === String(post.id)
    : localShowPostMenu;
  const allowEdit = canEditPost(post, currentUser);
  const allowDelete = canDeletePost(post, currentUser);
  const allowReport = canReportPost(post, currentUser);
  const allowPin = canPinPost(post, currentUser);

  const closePostMenu = useCallback(() => {
    if (usesSharedMenuState) onClosePostMenu();
    else setLocalShowPostMenu(false);
  }, [onClosePostMenu, usesSharedMenuState]);

  const togglePostMenu = useCallback(() => {
    if (usesSharedMenuState) onTogglePostMenu(post.id);
    else setLocalShowPostMenu((value) => !value);
  }, [onTogglePostMenu, post.id, usesSharedMenuState]);

  useEffect(() => {
    if (!showPostMenu) return undefined;

    const handlePointerDown = (event) => {
      if (shouldClosePostMenuForPointer({
        target: event.target,
        menuElement: menuRef.current,
        triggerElement: menuButtonRef.current,
      })) {
        closePostMenu();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        closePostMenu();
        menuButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [closePostMenu, showPostMenu]);

  useEffect(() => {
    setCurrentReaction(post.myReaction || (post.isLiked ? 'like' : null));
  }, [post.myReaction, post.isLiked]);

  useEffect(() => {
    if (post.reactionCounts || post.counts) {
      const counts = normalizeReactionCounts(post.reactionCounts || post.counts);
      setReactionCounts(counts);
      setReactionCount(getTotalReactionCount(counts) || post.totalReactions || post.likesCount || 0);
    }
  }, [post.reactionCounts, post.counts, post.totalReactions, post.likesCount]);

  const handleSelectReaction = async (reactionId = 'like') => {
    if (reactionPickerTimeoutRef.current) {
      clearTimeout(reactionPickerTimeoutRef.current);
      reactionPickerTimeoutRef.current = null;
    }
    setShowReactionPicker(false);
    setReactionError('');


    if (!currentUser?.id) {
      if (onRequireAuth) {
        onRequireAuth("Vui lòng đăng nhập để tương tác bài viết");
      } else if (onRequireLogin) {
        onRequireLogin();
      }
      return;
    }

    const nextState = applyReactionState({
      currentReaction,
      totalCount: reactionCount,
      selectedReaction: reactionId,
    });

    if (Number.isNaN(Number(post.id))) {
      setCurrentReaction(nextState.myReaction);
      setReactionCount(nextState.totalCount);
      setReactionCounts(applyReactionCounts({
        counts: reactionCounts,
        previousReaction: currentReaction,
        nextReaction: nextState.myReaction,
      }));
      // Chỉ toggle like khi thay đổi giữa trạng thái (chưa thả <-> đã thả)
      if ((!currentReaction && nextState.myReaction) || (currentReaction && !nextState.myReaction)) {
        onToggleLike && onToggleLike(post.id);
      }
      return;
    }

    const previousReaction = currentReaction;
    const previousCount = reactionCount;
    const previousCounts = reactionCounts;
    const nextCounts = applyReactionCounts({
      counts: reactionCounts,
      previousReaction,
      nextReaction: nextState.myReaction,
    });

    setCurrentReaction(nextState.myReaction);
    setReactionCount(nextState.totalCount);
    setReactionCounts(nextCounts);

    try {
      const isRevoking = nextState.myReaction === null;
      const result = await updatePostReaction({
        userId: currentUser.id,
        postId: post.id,
        type: isRevoking ? null : reactionId,
        action: isRevoking ? 'remove' : 'set',
      });
      setCurrentReaction(result.data.myReaction);
      const syncedCounts = normalizeReactionCounts(result.data.reactionCounts || result.data.counts);
      setReactionCounts(syncedCounts);
      setReactionCount(getTotalReactionCount(syncedCounts));
    } catch (error) {
      const rollbackState = rollbackReactionState({ previousReaction, previousCount, error });
      setCurrentReaction(rollbackState.myReaction);
      setReactionCount(rollbackState.totalCount);
      setReactionCounts(previousCounts);
      setReactionError(rollbackState.errorMessage);
    }
  };

  const submitCommentOrReply = async ({
    mode = 'root',
    parentId = null,
    rawText = '',
    imageFile = null,
    setUploading,
    onSuccess,
    forceComment = false,
  }) => {
    if (commentSubmitLockRef.current) return;
    if (!currentUser) {
      if (onRequireAuth) onRequireAuth("Chỉ đăng nhập mới được bình luận, khi bấm vào nút bình luận mà chưa đăng nhập sẽ bị chuyển tới màn hình đăng nhập (User Story 5)");
      return;
    }
    if (isBanned) {
      alert('Tài khoản của bạn đang bị khóa. Không thể bình luận.');
      return;
    }
    if (isCooldown) {
      alert('Bạn đang trong thời gian bị hạn chế đăng bài và bình luận.');
      return;
    }
    const trimmedText = String(rawText || '').trim();
    if (!trimmedText && !imageFile) return;
    commentSubmitLockRef.current = true;

    let uploadedUrl = null;
    if (imageFile) {
      try {
        setUploading(true);
        uploadedUrl = await uploadPostImage(imageFile);
      } catch (err) {
        console.error('Lỗi tải ảnh bình luận:', err);
        alert('Không thể tải ảnh bình luận lên. Vui lòng thử lại!');
        setUploading(false);
        commentSubmitLockRef.current = false;
        return;
      } finally {
        setUploading(false);
      }
    }

    const activeMentions = (mode === 'reply' ? replyMentions : commentMentions)
      .filter((m) => m?.username && trimmedText.toLowerCase().includes(`@${m.username.toLowerCase()}`));
    const activeLinkPreview = mode === 'reply' ? replyLinkPreview : commentLinkPreview;

    const commentPayload = {
      id: `cmt-${Date.now()}`,
      parentId: parentId || null,
      parent_id: parentId || null,
      author: {
        id: currentUser.id,
        name: currentUser.name,
        avatar: currentUser.avatar
      },
      content: trimmedText,
      image: uploadedUrl,
      ...(activeMentions.length > 0 ? { mentions: activeMentions } : {}),
      ...(activeLinkPreview ? { linkPreview: activeLinkPreview } : {}),
      time: "Vừa xong",
      createdAt: new Date().toISOString(),
      likes: 0
    };

    const res = await onAddComment(post.id, commentPayload, { forceComment, parentId });
    if (res?.nudge) {
      setCommentNudgeData({
        mode,
        parentId,
        rawText,
        imageFile,
        message: res.message,
        warningType: res.warningType,
        matchedKeyword: res.matchedKeyword,
        contentSnippet: trimmedText,
        payload: commentPayload
      });
      commentSubmitLockRef.current = false;
      return;
    }

    onSuccess?.();
    const createdId = res?.data?.id || res?.comment?.id || res?.id || commentPayload.id;
    if (createdId) {
      const targetId = String(createdId);
      setHighlightedCommentId(targetId);
      setTimeout(() => {
        const nodes = document.querySelectorAll(`[id="comment-${targetId}"]`);
        const targetEl = nodes.length > 0 ? nodes[nodes.length - 1] : null;
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 120);
      setTimeout(() => {
        setHighlightedCommentId((curr) => (String(curr) === targetId ? null : curr));
      }, 3200);
    }
    commentSubmitLockRef.current = false;
  };

  const doSubmitComment = async (forceComment = false) => {
    await submitCommentOrReply({
      mode: 'root',
      parentId: null,
      rawText: commentText,
      imageFile: commentImageFile,
      setUploading: setIsUploadingCommentImage,
      forceComment,
      onSuccess: () => {
        setCommentText('');
        setCommentMentions([]);
        setCommentLinkPreview(null);
        handleRemoveCommentImage();
      },
    });
  };

  const doSubmitReply = async (forceComment = false, overrideParentId = null) => {
    const targetParentId = overrideParentId || replyingTo?.id || null;
    if (!targetParentId) return;
    await submitCommentOrReply({
      mode: 'reply',
      parentId: targetParentId,
      rawText: replyText,
      imageFile: replyImageFile,
      setUploading: setIsUploadingReplyImage,
      forceComment,
      onSuccess: () => {
        setReplyText('');
        setReplyMentions([]);
        setReplyLinkPreview(null);
        setReplyingTo(null);
        handleRemoveReplyImage();
      },
    });
  };

  const handleCommentSubmit = async (e) => {
    e.preventDefault();
    await doSubmitComment(false);
  };

  const handleReplySubmit = async (e) => {
    e.preventDefault();
    await doSubmitReply(false);
  };

  const handleSaveCommentEdit = async (targetId, targetText, forceComment = false) => {
    if (!currentUser?.id || isSavingCommentEdit) return;
    const trimmed = String(targetText ?? '').trim();
    if (!trimmed) {
      setCommentEditError('Nội dung bình luận không được để trống.');
      return;
    }
    setIsSavingCommentEdit(true);
    setCommentEditError('');
    try {
      const res = await updateComment({
        userId: currentUser.id,
        postId: post.id,
        commentId: targetId,
        content: trimmed,
        forceComment,
      });
      if (res?.nudge) {
        setCommentNudgeData({
          mode: 'edit',
          commentId: targetId,
          rawText: trimmed,
          message: res.message,
          warningType: res.warningType,
          contentSnippet: trimmed,
        });
        return;
      }
      const updated = res?.data;
      if (updated) {
        const nextComments = (post.comments || []).map((c) =>
          String(c.id) === String(targetId) ? { ...c, ...updated } : c
        );
        onUpdatePost?.(post.id, { comments: nextComments, commentsCount: post.commentsCount });
      }
      setEditingComment(null);
    } catch (err) {
      setCommentEditError(err.message || 'Không thể cập nhật bình luận.');
    } finally {
      setIsSavingCommentEdit(false);
    }
  };

  const handleShare = () => {
    if (post.privacy && !['public'].includes(post.privacy)) return;
    if (!currentUser?.id) {
      if (onRequireAuth) {
        onRequireAuth('Vui lòng đăng nhập để chia sẻ bài viết');
      } else if (onRequireLogin) {
        onRequireLogin();
      }
      return;
    }
    setShowShareModal(true);
  };

  const handleConfirmShare = async (content) => {
    const result = await sharePost({
      userId: currentUser.id,
      user: currentUser,
      postId: post.id,
      content,
    });
    // Optimistic: tăng đếm ngay sau khi API thành công
    setLocalSharesCount((prev) => prev + 1);
    // Thông báo ra ngoài nếu cần cập nhật Feed
    onSharePost?.(result?.data);
  };

  const handleSaveEdit = async ({ content, imageUrl, imageUrls, privacy, forcePost }) => {
    setPostError('');
    const updatedPost = await onEditPost(post.id, { content, imageUrl, ...(imageUrls ? { imageUrls } : {}), privacy, forcePost });
    if (!updatedPost?.nudge) {
      setShowEditModal(false);
    }
    return updatedPost;
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    setPostError('');
    try {
      await onDeletePost(post.id);
      setShowDeleteModal(false);
    } catch (error) {
      setPostError(error.message || 'Xóa bài viết thất bại');
    } finally {
      setIsDeleting(false);
    }
  };

  const getAiBadgeColor = (label) => {
    switch (label) {
      case 'Normal':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800';
      case 'Toxic':
        return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800';
      case 'Violence':
      case 'Hate Speech':
        return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800';
      default:
        return 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
    }
  };

  const activeReactionObj = REACTIONS.find(r => r.id === currentReaction);
  const summaryReactions = getSummaryReactions({ counts: reactionCounts, myReaction: currentReaction });
  const reactionDetails = getSummaryReactions({ counts: reactionCounts, max: Number.POSITIVE_INFINITY });

  const visibleComments = (post.comments || []).filter((comment) => {
    const isHidden = Boolean(
      comment.is_hidden || comment.isHidden ||
      comment.ai_status === 'hidden' || comment.aiStatus === 'hidden' ||
      comment.ai_label === 'Author Blacklist' || comment.aiLabel === 'Author Blacklist' ||
      comment.imageModeration?.status === 'rejected_hold' || comment.image_moderation_status === 'rejected_hold'
    );
    const isRejectedFinal = (comment.imageModeration?.status || comment.image_moderation_status) === 'rejected_final';
    return !isHidden && !isRejectedFinal;
  });

  useEffect(() => {
    if (!showCommentModal) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setShowCommentModal(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showCommentModal]);

  if (post.imageModeration?.status === 'rejected_final') return null;

  // Nếu bài viết bị ẩn cứng (Hate Speech hoặc Bạo lực)
  const isAuthor = Boolean(currentUser && (currentUser.id === post.author_id || currentUser.id === post.author?.id));
  const isPostAuthor = isAuthor;
  const canViewHiddenPost = isAuthor || currentUser?.role === 'admin' || currentUser?.role === 'moderator';
  if (post.ai_status === 'hidden' && !canViewHiddenPost) {
    return (
      <div
        id={`post-${post.id}`}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/40 p-6 mb-5 text-center shadow-xs"
      >
        <div className="w-12 h-12 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-500 flex items-center justify-center mx-auto mb-3">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
          Nội dung này hiện không khả dụng
        </h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-sm mx-auto leading-relaxed">
          Bài viết đã bị Quản trị viên hoặc hệ thống kiểm duyệt AI xử lý ẩn do vi phạm Tiêu chuẩn cộng đồng ({post.ai_label || 'Ngôn từ không phù hợp / Bạo lực'}).
        </p>
      </div>
    );
  }
  const isToxicText = (post.ai_label === 'Toxic' || post.aiLabel === 'Toxic' || post.aiStatus?.label === 'Toxic') && post.ai_status !== 'hidden';
  const postImageStatus = post.imageModeration?.status || post.image_moderation_status;
  const postVideoStatus = post.video?.moderationStatus || post.video_moderation_status || post.video?.processingStatus || post.video_processing_status;
  const adminImageReviewStatus = ['rejected_admin', 'appeal_pending', 'pending_review', 'rejected_hold'].includes(postImageStatus);
  const adminVideoReviewStatus = ['rejected_admin', 'pending_review', 'rejected_hold'].includes(postVideoStatus);
  const isNsfwImage = adminImageReviewStatus || adminVideoReviewStatus || ((postImageStatus === 'sensitive' || postVideoStatus === 'sensitive' || post.image_label === 'NSFW' || post.imageLabel === 'NSFW' || post.image_moderation_status === 'sensitive') && post.ai_status !== 'hidden');
  const isSensitivePost = isToxicText || isNsfwImage;
  const hidePostContent = shouldHideContentForViewer({ isAuthor, status: postImageStatus, isSensitive: isSensitivePost });



  const handleOpenCommentsView = () => {
    if (!inCommentModal && !isTargeted) {
      setShowCommentModal(true);
      return;
    }
    setShowComments((prev) => !prev);
  };

  return (
    <div
      id={inCommentModal ? undefined : `post-${post.id}`}
      className={inCommentModal
        ? 'bg-white dark:bg-slate-900 overflow-hidden'
        : `wings-card-frame bg-white dark:bg-slate-900 rounded-2xl border mb-5 overflow-hidden shadow-xs hover:border-slate-300/80 dark:hover:border-slate-700 transition-all duration-300 ${post.ai_status === 'hidden' ? 'border-rose-300 bg-rose-50/20' : 'border-slate-200/80 dark:border-slate-800'
        }`}
    >
      {/* Banner cảnh báo bài viết bị ẩn cứng */}
      {showPinnedBadge && isPinned && !isHardHiddenViolationPost(post) && (
        <div className="px-4 py-2 bg-amber-50/90 dark:bg-amber-950/30 border-b border-amber-200/80 dark:border-amber-900/50 flex items-center justify-between text-xs font-bold text-amber-800 dark:text-amber-300">
          <div className="flex items-center gap-1.5">
            <Pin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-amber-500/20" />
            <span>Bài viết đã ghim trên trang cá nhân</span>
          </div>
          {allowPin && (
            <button
              type="button"
              disabled={isPinning}
              onClick={handleTogglePin}
              className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer disabled:opacity-50"
            >
              Bỏ ghim
            </button>
          )}
        </div>
      )}
      {post.ai_status === 'hidden' && (
        <div className="p-3.5 bg-rose-50 border-b border-rose-200 text-xs flex items-center justify-between gap-3 text-rose-900">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
            <div>
              <span className="font-bold text-rose-800">Bài viết đã bị ẩn:</span> vi phạm tiêu chuẩn ({post.ai_label || 'Ngôn từ thù địch / Bạo lực'})
              <div className="text-[11px] text-rose-700/80">Bài viết chỉ hiển thị với riêng bạn. {isAuthor ? 'Bạn có thể gửi kháng cáo để được xem xét lại.' : ''}</div>
            </div>
          </div>
          {isAuthor && hasNonNormalModerationLabel(post) && (
            <button
              type="button"
              onClick={() => onOpenAppealModal && onOpenAppealModal({
                targetType: 'post',
                targetId: post.id,
                targetAuthor: post.author || { id: post.author_id, name: post.full_name },
                contentExcerpt: post.content || (post.image ? '[Hình ảnh]' : ''),
                imageUrl: post.image || null,
                aiStatus: post.aiStatus || { label: post.ai_label || 'Violence', confidence: 0.95, action: 'hide' }
              })}
              className="px-2.5 py-1 rounded bg-white border border-rose-300 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] shrink-0 flex items-center gap-1 transition cursor-pointer shadow-xs"
            >
              <Scale className="w-3.5 h-3.5" />
              <span>Kháng cáo</span>
            </button>
          )}
        </div>
      )}

      {/* Toast thông báo đã sao chép link */}
      {copiedToast && (
        <div className="bg-slate-900 text-white text-xs py-1.5 px-3 text-center transition-all animate-fade-in font-medium">
          Đã sao chép liên kết bài viết vào bộ nhớ tạm!
        </div>
      )}

      {/* Header bài viết */}
      {post.inlineNotice?.type === 'edit' && (
        <InlineNotice
          notice={post.inlineNotice}
          onDismiss={() => onDismissNotice?.(post.id)}
          className="mx-4 mt-4 sm:mx-5"
        />
      )}

      <div className="p-4 sm:p-5 flex items-center justify-between pb-3">
        <div className="flex items-center gap-3">
          <img
            src={post.author?.avatar || DEFAULT_AVATAR}
            alt={post.author?.name || 'Tác giả'}
            onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
            onClick={() => onOpenProfile && onOpenProfile(post.author)}
            className="w-11 h-11 rounded-full object-cover ring-2 ring-slate-100 dark:ring-slate-750 cursor-pointer hover:ring-2 hover:ring-blue-400 dark:hover:ring-blue-500 transition shrink-0"
          />
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3
                onClick={() => onOpenProfile && onOpenProfile(post.author)}
                className="text-sm font-bold text-slate-900 hover:text-blue-600 cursor-pointer transition"
              >
                {post.author?.name || 'Người dùng'}
              </h3>
              {(post.author?.isVerified || post.author?.is_verified) && (
                <VerifiedBadge size="sm" />
              )}
              {post.feeling && (
                <span className="text-xs font-normal text-slate-600">
                  — {post.feeling}
                </span>
              )}
              {post.location && (
                <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-700">
                  <span>tại</span>
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>{post.location}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-slate-400 flex-wrap">
              {post.publishStatus === 'scheduled' && post.scheduledAt && (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                    <CalendarClock className="w-3 h-3" />
                    <span>Hẹn đăng: {formatScheduledDateTime(post.scheduledAt)}</span>
                  </span>
                  <span>•</span>
                </>
              )}
              {post.author?.username && <span>@{post.author.username}</span>}
              {post.author?.username && <span>•</span>}
              <span>{formatRelativeTime(post.createdAt || post.created_at)}</span>
              {post.isEdited && (
                <>
                  <span>•</span>
                  {canViewerOpenEditHistory(currentUser, post.author?.id) ? (
                    <button
                      type="button"
                      onClick={() => setEditHistoryModalState({ targetType: 'post', postId: post.id })}
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium cursor-pointer"
                      title="Xem lịch sử chỉnh sửa (chỉ tác giả và người xử lý báo cáo)"
                    >
                      <History className="w-3 h-3" />
                      <span>Đã chỉnh sửa</span>
                    </button>
                  ) : (
                    <span>Đã chỉnh sửa</span>
                  )}
                </>
              )}
              <span>•</span>
              <span aria-label={getPostPrivacyLabel(post.privacy)} className="inline-flex items-center gap-1 text-[11px] text-slate-500 font-medium" title={
                normalizePostPrivacy(post.privacy) === 'only_me' ? 'Chỉ mình tôi' :
                  post.privacy === 'friends' ? 'Bạn bè' : 'Công khai'
              }>
                {normalizePostPrivacy(post.privacy) === 'only_me' ? (
                  <Lock className="w-3 h-3 text-rose-500" />
                ) : post.privacy === 'friends' ? (
                  <Users className="w-3.5 h-3.5 text-amber-500" />
                ) : (
                  <Globe className="w-3 h-3 text-blue-500" />
                )}
                <span>
                  {normalizePostPrivacy(post.privacy) === 'only_me' ? 'Chỉ mình tôi' :
                    post.privacy === 'friends' ? 'Bạn bè' : 'Công khai'}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Nhãn AI Moderation */}
          {shouldShowPostAiLabel(post) && (
            <span
              title={`Hệ thống AI phân loại: ${post.aiStatus.label} (${(post.aiStatus.confidence * 100).toFixed(0)}%)`}
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border flex items-center gap-1 ${getAiBadgeColor(post.aiStatus.label)}`}
            >
              <ShieldCheck className="w-3 h-3" />
              <span>{post.aiStatus.label}</span>
            </span>
          )}

          <div className="relative">
            <button
              ref={menuButtonRef}
              onClick={togglePostMenu}
              className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              aria-haspopup="menu"
              aria-expanded={showPostMenu}
              title="Tùy chọn bài viết"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {showPostMenu && (
              <div ref={menuRef} role="menu" className="absolute right-0 top-8 z-30 w-52 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 py-1.5 animate-fade-in text-xs">
                {allowPin && (
                  <button
                    role="menuitem"
                    disabled={isPinning}
                    onClick={handleTogglePin}
                    className="w-full px-3 py-2 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    <Pin className={`w-4 h-4 ${isPinned ? 'text-amber-600 fill-amber-500' : 'text-slate-500'}`} />
                    <span>{isPinned ? 'Bỏ ghim khỏi trang cá nhân' : 'Ghim lên trang cá nhân'}</span>
                  </button>
                )}
                {allowEdit && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      if (!currentUser?.id) {
                        onRequireAuth?.('Vui lòng đăng nhập để tiếp tục');
                        return;
                      }
                      closePostMenu();
                      setShowEditModal(true);
                    }}
                    className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-semibold transition cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                    <span>Chỉnh sửa bài viết</span>
                  </button>
                )}
                {allowEdit && (
                  <button
                    role="menuitem"
                    disabled={isUpdatingCommentPerm}
                    onClick={() => handleChangeCommentPermission(localCommentPermission === 'off' ? 'everyone' : 'off')}
                    className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    <MessageSquareOff className={`w-4 h-4 ${localCommentPermission === 'off' ? 'text-emerald-600' : 'text-amber-600'}`} />
                    <span>{localCommentPermission === 'off' ? 'Mở lại bình luận' : 'Tắt bình luận'}</span>
                  </button>
                )}
                {allowEdit && localCommentPermission !== 'friends' && (
                  <button
                    role="menuitem"
                    disabled={isUpdatingCommentPerm}
                    onClick={() => handleChangeCommentPermission('friends')}
                    className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-50 flex items-center gap-2 font-semibold transition cursor-pointer disabled:opacity-50"
                  >
                    <Users className="w-4 h-4 text-blue-600" />
                    <span>Chỉ bạn bè bình luận</span>
                  </button>
                )}
                {allowDelete && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      if (!currentUser?.id) {
                        onRequireAuth?.('Vui lòng đăng nhập để tiếp tục');
                        return;
                      }
                      closePostMenu();
                      setShowDeleteModal(true);
                    }}
                    className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2 font-semibold transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Xóa bài viết</span>
                  </button>
                )}

                {/* Khiếu nại kiểm duyệt AI - CHỈ DÀNH CHO CHÍNH CHỦ TÁC GIẢ KHI BÀI VIẾT BỊ GẮN NHÃN SAI */}
                {isAuthor && hasNonNormalModerationLabel(post) && (
                  <button
                    role="menuitem"
                    onClick={() => {
                      closePostMenu();
                      if (onOpenAppealModal) {
                        onOpenAppealModal({
                          ...post,
                          targetType: 'post',
                          targetId: post.id,
                          targetAuthor: post.author || { id: post.author_id, name: post.full_name },
                          contentExcerpt: post.content || (post.image ? '[Hình ảnh]' : ''),
                          imageUrl: post.image || null,
                          aiStatus: post.aiStatus
                        });
                      }
                    }}
                    className="w-full px-3 py-2 text-left text-slate-700 hover:bg-slate-100 flex items-center gap-2 font-semibold transition cursor-pointer"
                  >
                    <Scale className="w-4 h-4 text-slate-500" />
                    <span>Khiếu nại kiểm duyệt AI</span>
                  </button>
                )}
                <button
                  role="menuitem"
                  onClick={() => {
                    closePostMenu();
                    if (onOpenReportModal) {
                      onOpenReportModal({
                        targetType: 'post',
                        targetId: post.id,
                        targetAuthor: post.author,
                        contentExcerpt: post.content || (post.image ? '[Hình ảnh]' : ''),
                        imageUrl: post.image || null,
                        aiStatus: post.aiStatus
                      });
                    }
                  }}
                  className={`w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 ${allowReport ? 'flex' : 'hidden'} items-center gap-2 font-semibold transition cursor-pointer`}
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>Báo cáo bài viết này</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>



      {/* KHUNG CẢNH BÁO NỘI DUNG NHẠY CẢM HỢP NHẤT (Twitter / Reddit style) */}
      {isAuthor && ['rejected_admin', 'appeal_pending'].includes(post.imageModeration?.status) && (
        <div className="mx-4 sm:mx-5 mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{post.imageModeration.noticeText || getModerationNoticeText('post', post.imageModeration.status)}</span>
            {post.imageModeration.status === 'rejected_admin' && (
              <button type="button" disabled={appealSubmitting} onClick={handleModerationAppeal} className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700 disabled:cursor-wait disabled:opacity-50">
                {appealSubmitting ? 'Đang gửi...' : 'Khiếu nại'}
              </button>
            )}
          </div>
          {appealError && <p className="mt-1 text-rose-700">{appealError}</p>}
        </div>
      )}

      {hidePostContent && !revealedSensitivePost ? (
        <div className="mx-4 sm:mx-5 my-3.5 flex min-h-44 flex-col items-center justify-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-5 text-center dark:border-amber-800 dark:bg-amber-950/40">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="max-w-md">
            <h4 className="text-sm sm:text-base font-semibold text-amber-950 dark:text-amber-100">
              {adminImageReviewStatus ? 'Hình ảnh đang được kiểm duyệt' : 'Cảnh báo: Nội dung nhạy cảm'}
            </h4>
            <p className="text-xs text-amber-800 dark:text-amber-200 mt-1 leading-relaxed">
              {adminImageReviewStatus
                ? (isAuthor
                  ? 'Hình ảnh của bài viết đang được kiểm duyệt AI hoặc Quản trị viên xét duyệt. Chỉ bạn có thể nhìn thấy.'
                  : 'Hình ảnh bài viết này đang trong quá trình kiểm duyệt hoặc đã bị ẩn do vi phạm tiêu chuẩn cộng đồng.')
                : (isToxicText && isNsfwImage
                  ? 'Bài viết này chứa ngôn từ công kích/độc hại (Toxic) và hình ảnh nhạy cảm (NSFW).'
                  : isNsfwImage
                    ? 'Bài viết này có đính kèm hình ảnh nhạy cảm (18+ / NSFW).'
                    : 'Bài viết này có thể chứa ngôn từ độc hại hoặc thô tục (Toxic).')}
            </p>
          </div>
          {(!adminImageReviewStatus || isAuthor) && (
            <button
              type="button"
              onClick={() => setRevealedSensitivePost(true)}
              className="rounded-lg border border-amber-300 px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-900/50 cursor-pointer flex items-center gap-1.5"
            >
              <Eye className="w-4 h-4" />
              <span>{adminImageReviewStatus ? 'Xem ảnh của tôi' : 'Xem toàn bộ bài viết'}</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Nội dung bài viết */}
          <div className="px-4 sm:px-5 pb-3">
            {(post.imageModeration?.status === 'pending_review' || postVideoStatus === 'pending_review') && post.author?.id === currentUser?.id && (
              <div className="mb-2 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">{getModerationNoticeText('post', 'pending_review')}</div>
            )}
            {post.imageModeration?.status === 'rejected_hold' && post.author?.id === currentUser?.id && (
              <div className="mb-2 rounded-xl border border-rose-200 bg-rose-50 p-2 text-xs text-rose-900">
                <span>{post.imageModeration.noticeText || moderationViolationNotice('post')}</span>
                <button type="button" disabled={appealSubmitting} onClick={handleModerationAppeal} className="ml-3 rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50">Khiếu nại</button>
              </div>
            )}
            {post.moderationStatus && post.moderationStatus !== 'approved' && !postImageStatus && post.author?.id === currentUser?.id && (
              <span className="mb-2 inline-flex rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                Trạng thái: {post.moderationStatus}
              </span>
            )}

            {isAuthor && postImageStatus === 'sensitive' && (
              <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {post.imageModeration?.noticeText || getModerationNoticeText('post', 'sensitive')}
              </div>
            )}
            {isAuthor && postVideoStatus === 'sensitive' && (
              <div className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                {getModerationNoticeText('post', 'sensitive')}
              </div>
            )}

            {/* Thanh cảnh báo nhỏ khi đang xem bài viết nhạy cảm */}
            {isSensitivePost && revealedSensitivePost && (
              <div className="flex items-center justify-between text-[11px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800 mb-3">
                <span className="flex items-center gap-1.5 font-semibold">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
                  Đang hiển thị nội dung nhạy cảm ({isToxicText && isNsfwImage ? 'Toxic & NSFW' : isNsfwImage ? 'NSFW' : 'Toxic'})
                </span>
                <button
                  type="button"
                  onClick={() => setRevealedSensitivePost(false)}
                  className="hover:underline flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-200 cursor-pointer text-[10px]"
                >
                  <EyeOff className="w-3 h-3" />
                  <span>Ẩn lại</span>
                </button>
              </div>
            )}

            <p className="text-slate-800 dark:text-slate-100 text-sm sm:text-base leading-relaxed whitespace-pre-line break-words">
              <HashtagText text={post.content} mentions={post.mentions} onOpenProfile={onOpenProfile} />
            </p>

            {/* Khảo sát tương tác (Poll) */}
            {localPoll && Array.isArray(localPoll.options) && localPoll.options.length >= 2 && (() => {
              const myVotes = Array.isArray(localPoll.myVotes) ? localPoll.myVotes : [];
              const totalVotes = Number(localPoll.totalVotes) || 0;
              const showResults = myVotes.length > 0 || Boolean(localPoll.isExpired) || isAuthor;
              return (
                <div className="mt-3 rounded-2xl border border-indigo-100 bg-slate-50/90 dark:bg-slate-800/60 dark:border-slate-700 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                      <BarChart3 className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span>{localPoll.question || 'Khảo sát ý kiến'}</span>
                    </div>
                    {localPoll.allowMultiple && (
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                        Chọn nhiều
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {localPoll.options.map((opt) => {
                      const voted = myVotes.includes(opt.id) || Boolean(opt.votedByMe);
                      const optVotes = Number(opt.voteCount ?? opt.votesCount) || 0;
                      const pct = typeof opt.percentage === 'number'
                        ? opt.percentage
                        : (totalVotes > 0 ? Math.round((optVotes / totalVotes) * 100) : 0);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isVotingPoll || Boolean(localPoll.isExpired)}
                          onClick={() => handleVotePoll(opt.id)}
                          className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer disabled:cursor-default ${voted
                            ? 'border-indigo-400 bg-white font-semibold text-indigo-900'
                            : 'border-slate-200 bg-white hover:border-indigo-300 text-slate-700'
                            }`}
                        >
                          {showResults && (
                            <span
                              aria-hidden="true"
                              className={`absolute inset-y-0 left-0 transition-all duration-300 ${voted ? 'bg-indigo-100/90' : 'bg-slate-100/90'
                                }`}
                              style={{ width: `${pct}%` }}
                            />
                          )}
                          <span className="relative flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5">
                              {voted && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                              <span>{opt.text}</span>
                            </span>
                            {showResults && (
                              <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                                {pct}% ({optVotes})
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {pollError && <p className="text-[11px] font-medium text-rose-600">{pollError}</p>}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                    <span>{totalVotes} lượt bình chọn</span>
                    <span>
                      {localPoll.isExpired
                        ? 'Khảo sát đã kết thúc'
                        : localPoll.expiresAt
                          ? `Kết thúc: ${formatScheduledDateTime(localPoll.expiresAt)}`
                          : ''}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Xem trước liên kết (Link Preview) */}
            {post.linkPreview?.url && (
              <a
                href={post.linkPreview.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 block rounded-2xl border border-slate-200 bg-slate-50/80 hover:border-blue-300 hover:bg-white overflow-hidden transition group/link"
              >
                {post.linkPreview.image && (
                  <img
                    src={post.linkPreview.image}
                    alt={post.linkPreview.title || 'Xem trước liên kết'}
                    className="w-full max-h-56 object-cover border-b border-slate-200/80 bg-slate-100"
                  />
                )}
                <div className="p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                    <Link2 className="w-3 h-3 shrink-0 text-blue-500" />
                    <span className="uppercase tracking-wide font-semibold">
                      {post.linkPreview.siteName || post.linkPreview.domain || post.linkPreview.url}
                    </span>
                    <ExternalLink className="w-3 h-3 ml-auto shrink-0 opacity-60 group-hover/link:opacity-100" />
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900 group-hover/link:text-blue-600 line-clamp-2 transition">
                    {post.linkPreview.title || post.linkPreview.url}
                  </div>
                  {post.linkPreview.description && (
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">{post.linkPreview.description}</p>
                  )}
                </div>
              </a>
            )}

            {/* Tags */}
            {post.tags && post.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {post.tags.map((tag, idx) => (
                  <span key={idx} className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Ảnh bài viết (nếu có) */}
          <PostImageGallery imageUrls={post.imageUrls} fallback={post.image || post.image_url} altTexts={post.imageAltTexts} />
          {post.video?.url && (!adminVideoReviewStatus || (isAuthor && postVideoStatus === 'pending_review')) && (
            <div className="min-w-0 w-full bg-black border-y border-slate-100 dark:border-slate-800 flex items-center justify-center relative">
              <video
                src={post.video.url}
                poster={post.video.thumbnailUrl || undefined}
                controls
                playsInline
                preload="metadata"
                className="block h-auto max-h-[75vh] w-full object-contain"
              />
            </div>
          )}
        </>
      )}

      {/* ===== EMBEDDED BÀI GỐC (nếu đây là bài chia sẻ) ===== */}
      {post.originalPostId && !post.originalPost && (
        <div className="mx-4 sm:mx-5 mb-3 mt-1 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-medium text-slate-500">
          {'N\u1ed9i dung g\u1ed1c kh\u00f4ng kh\u1ea3 d\u1ee5ng'}
        </div>
      )}
      {Boolean(post.originalPost) && (
        <div className="mx-4 sm:mx-5 mb-3 mt-1">
          {(post.originalPost?.author || post.originalPost?.id || post.originalPost?.content) && !post.originalPost?.isDeleted ? (
            <div
              onClick={() => setShowOriginalModal(true)}
              className="border border-slate-200/90 hover:border-blue-300 hover:shadow-xs rounded-2xl overflow-hidden bg-slate-50/80 text-xs transition-all duration-200 cursor-pointer group/orig"
              title="Nhấn để xem chi tiết bài viết gốc"
            >
              {/* Header tác giả bài gốc */}
              <div className="flex items-center justify-between px-3.5 pt-3 pb-1.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src={post.originalPost.author?.avatar || DEFAULT_AVATAR}
                    alt={post.originalPost.author?.name}
                    onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenProfile && post.originalPost.author && onOpenProfile(post.originalPost.author);
                    }}
                    className="w-7 h-7 rounded-full object-cover border border-slate-200 shrink-0 hover:ring-2 hover:ring-blue-300 transition"
                  />
                  <div>
                    <div className="flex items-center gap-1 font-semibold text-slate-800 leading-tight">
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenProfile && post.originalPost.author && onOpenProfile(post.originalPost.author);
                        }}
                        className="hover:text-blue-600 transition"
                      >
                        {post.originalPost.author?.name || 'Người dùng'}
                      </span>
                      {(post.originalPost.author?.isVerified || post.originalPost.author?.is_verified) && (
                        <VerifiedBadge size="sm" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {formatRelativeTime(post.originalPost.createdAt || post.originalPost.created_at)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-[11px] text-slate-400 group-hover/orig:text-blue-600 transition font-medium">
                  <span>Xem bài viết gốc</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </div>
              </div>
              {/* Nội dung bài gốc */}
              {post.originalPost.content && (
                <p className="px-3.5 pb-2 text-slate-700 leading-relaxed line-clamp-3">
                  <HashtagText text={post.originalPost.content} />
                </p>
              )}
              {/* Ảnh bài gốc */}
              {post.originalPost.imageUrls?.length > 1 ? (
                <PostImageGallery imageUrls={post.originalPost.imageUrls} />
              ) : (post.originalPost.image || post.originalPost.imageUrl || post.originalPost.image_url) && (
                <div className="border-t border-slate-200/80 bg-slate-100">
                  <ZoomableImage
                    src={post.originalPost.image || post.originalPost.imageUrl || post.originalPost.image_url}
                    alt="Ảnh bài gốc"
                    wrapperClassName="w-full"
                    className="block h-auto w-full max-h-[32rem] object-contain"
                  />
                </div>
              )}
            </div>
          ) : (
            /* Bài gốc đã bị xóa */
            <div className="border border-slate-200 rounded-xl px-3.5 py-3 bg-slate-50 text-xs text-slate-400 flex items-center gap-2">
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Bài viết gốc đã bị xóa hoặc không còn tồn tại</span>
            </div>
          )}
        </div>
      )}

      {/* Thống kê tương tác cảm xúc */}
      <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between text-xs text-slate-400 border-b border-slate-100">
        <button
          type="button"
          ref={reactionSummaryRef}
          className="flex min-w-0 items-center gap-1.5 rounded-lg text-left focus:outline-none focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900 group/reactors cursor-pointer transition"
          onMouseEnter={() => setShowReactionSummary(true)}
          onMouseLeave={() => setShowReactionSummary(false)}
          onFocus={() => setShowReactionSummary(true)}
          onBlur={() => setShowReactionSummary(false)}
          onClick={() => {
            setShowReactionSummary(false);
            setIsReactionsModalOpen(true);
          }}
          title="Nhấn để xem ai đã bày tỏ cảm xúc"
          aria-label="Xem ai đã bày tỏ cảm xúc về bài viết"
        >
          {summaryReactions.length > 0 && (
            <div className="flex items-center -space-x-1 group-hover/reactors:scale-105 transition-transform">
              {summaryReactions.map((reaction) => (
                <span
                  key={reaction.id}
                  className="w-4 h-4 rounded-full bg-white dark:bg-slate-800 flex items-center justify-center text-[10px] shadow-2xs ring-1 ring-white dark:ring-slate-700"
                  title={reaction.label}
                >
                  {reaction.emoji}
                </span>
              ))}
            </div>
          )}
          <span className="font-semibold text-slate-600 dark:text-slate-300 group-hover/reactors:text-blue-600 dark:group-hover/reactors:text-blue-400 pl-1 transition">
            {reactionCount} cảm xúc
          </span>
          <PortalPopover
            anchorRef={reactionSummaryRef}
            open={showReactionSummary && reactionDetails.length > 0}
            onRequestClose={() => setShowReactionSummary(false)}
            className="min-w-44 rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
          >
            {reactionDetails.map((reaction) => (
              <div key={reaction.id} className="flex items-center justify-between gap-4 px-2 py-1 text-xs text-slate-700">
                <span className="flex items-center gap-2">
                  <span>{reaction.emoji}</span>
                  <span className="font-semibold">{reaction.label}</span>
                </span>
                <span className="font-bold text-slate-900">{reaction.count}</span>
              </div>
            ))}
          </PortalPopover>
        </button>
        <div className="flex items-center gap-3">
          <span onClick={handleOpenCommentsView} className="cursor-pointer hover:underline">{visibleComments.length} bình luận</span>
          <span>{localSharesCount} chia sẻ</span>
        </div>
      </div>

      {reactionError && (
        <div className="px-4 sm:px-5 py-2 text-xs font-semibold text-rose-700 bg-rose-50 border-b border-rose-100">
          {reactionError}
        </div>
      )}

      {/* Các nút hành động tương tác */}
      <div className="px-2 py-1 flex items-center justify-between text-slate-600 relative">

        {/* Nút Cảm xúc với Popover 6 loại cảm xúc chuẩn Facebook */}
        <div
          ref={reactionPickerRef}
          className="flex-1 relative"
          onMouseEnter={handleOpenReactionPicker}
          onMouseLeave={() => handleCloseReactionPicker(350)}
        >
          {/* Thanh Popover chọn 6 cảm xúc với hiệu ứng nổi bật */}
          <PortalPopover
            anchorRef={reactionPickerRef}
            open={showReactionPicker}
            gap={10}
            onRequestClose={() => {
              if (reactionPickerTimeoutRef.current) clearTimeout(reactionPickerTimeoutRef.current);
              setShowReactionPicker(false);
              setHoveredReactionId(null);
            }}
            onMouseEnter={handleOpenReactionPicker}
            onMouseLeave={() => handleCloseReactionPicker(350)}
            className="rounded-full border border-slate-200/90 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-2.5 py-1.5 shadow-2xl animate-fade-in z-50 select-none"
          >
            <div className="flex items-center gap-1 sm:gap-2">
              {REACTIONS.map((r) => {
                const isHovered = hoveredReactionId === r.id;
                return (
                  <div key={r.id} className="relative flex flex-col items-center">
                    {/* Tooltip hiển thị tên cảm xúc khi rê qua */}
                    {isHovered && (
                      <div className="absolute -top-8 px-2 py-0.5 bg-slate-900/95 dark:bg-slate-800 text-white text-[10px] font-bold rounded-full shadow-lg whitespace-nowrap animate-fade-in pointer-events-none z-20">
                        {r.label}
                        <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-slate-900/95 dark:bg-slate-800 rotate-45" />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSelectReaction(r.id);
                        setShowReactionPicker(false);
                        setHoveredReactionId(null);
                      }}
                      onMouseEnter={() => setHoveredReactionId(r.id)}
                      onMouseLeave={() => setHoveredReactionId(null)}
                      title={r.label}
                      className={`text-2xl sm:text-3xl p-1 cursor-pointer transition-all duration-200 ease-out select-none ${isHovered
                        ? 'scale-150 -translate-y-2.5 z-10 drop-shadow-md'
                        : 'hover:scale-125 hover:-translate-y-1'
                        }`}
                    >
                      <span className="inline-block transform active:scale-90 transition-transform">{r.emoji}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </PortalPopover>

          <button
            type="button"
            onClick={() => {
              if (suppressNextReactionClickRef.current) {
                suppressNextReactionClickRef.current = false;
                return;
              }
              handleSelectReaction(currentReaction || 'like');
            }}
            onMouseDown={handleReactionButtonMouseDown}
            onMouseUp={handleReactionButtonMouseUp}
            onTouchStart={handleReactionTouchStart}
            onTouchEnd={handleReactionTouchEnd}
            className={`w-full py-2 flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl text-xs sm:text-sm font-semibold transition duration-150 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer select-none ${activeReactionObj ? `${activeReactionObj.color} font-bold` : 'text-slate-600 dark:text-slate-300'
              }`}
          >
            {activeReactionObj ? (
              <>
                <span className="text-base leading-none">{activeReactionObj.emoji}</span>
                <span className="truncate">{activeReactionObj.label}</span>
              </>
            ) : (
              <>
                <ThumbsUp className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Thích</span>
              </>
            )}
          </button>
        </div>

        <button
          onClick={handleOpenCommentsView}
          className={`flex-1 py-2 flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl text-xs sm:text-sm font-semibold transition duration-150 cursor-pointer ${isCooldown
            ? 'text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30'
            : 'hover:bg-slate-50'
            }`}
          title={isCooldown ? `Đang bị khóa bình luận (${cooldownRemainingStr || 'Đang đếm...'})` : undefined}
        >
          <MessageCircle className={`w-4 h-4 shrink-0 ${isCooldown ? 'text-amber-600' : 'text-slate-500'}`} />
          <span>{isCooldown ? 'Bình luận (khóa)' : 'Bình luận'}</span>
        </button>

        <button
          onClick={handleShare}
          disabled={Boolean(post.privacy && post.privacy !== 'public')}
          title={post.privacy && post.privacy !== 'public' ? "Ch\u1ec9 b\u00e0i vi\u1ebft c\u00f4ng khai m\u1edbi c\u00f3 th\u1ec3 chia s\u1ebb" : undefined}
          className="flex-1 py-2 flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl text-xs sm:text-sm font-semibold hover:bg-slate-50 transition duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Share2 className="w-4 h-4 text-slate-500 shrink-0" />
          <span>Chia sẻ</span>
        </button>

        <button
          type="button"
          onClick={handleToggleSave}
          disabled={isSaving}
          className={`relative px-3 py-2 rounded-xl hover:bg-slate-50 transition duration-150 cursor-pointer ${isSaved ? 'text-amber-500' : 'text-slate-400 hover:text-slate-600'
            }`}
          title={isSaved ? "Bỏ lưu bài viết" : "Lưu bài viết"}
        >
          <Bookmark className={`w-4 h-4 transition-all duration-200 ${isSaved ? 'fill-amber-500 text-amber-500 scale-110' : 'hover:scale-110'}`} />
          {saveToast && (
            <span className="absolute -top-8 right-0 whitespace-nowrap bg-slate-900 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-xl pointer-events-none animate-fade-in z-30">
              {saveToast}
            </span>
          )}
        </button>
      </div>

      {/* Khu vực bình luận (Hiển thị khi click nút Bình luận hoặc mặc định nếu có bình luận) */}
      {showComments && (
        <div className="px-4 sm:px-5 py-4 bg-slate-50/70 border-t border-slate-100 space-y-3">

          {/* Banner hiển thị thời gian gỡ phạt còn lại khi đang bị cấm bình luận */}
          {isCooldown && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100 text-xs flex items-center justify-between gap-2.5 animate-fade-in shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                <Timer className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 animate-pulse" />
                <span className="font-bold truncate">Đang bị vô hiệu hóa bình luận</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">Thời gian gỡ phạt còn lại:</span>
                <span className="font-mono bg-amber-200/90 dark:bg-amber-900/80 text-amber-950 dark:text-amber-100 font-black px-2.5 py-0.5 rounded-lg text-[11px] shadow-2xs border border-amber-300/60 text-rose-600 dark:text-rose-400">
                  {cooldownRemainingStr || 'Đang đếm ngược...'}
                </span>
              </div>
            </div>
          )}

          {/* Form nhập bình luận mới (ẩn trong phần cuộn của modal vì đã ghim cố định ở đáy modal) */}
          {!inCommentModal && localCommentPermission === 'off' && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white dark:bg-slate-900 dark:border-slate-700 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="flex items-center gap-2 font-medium">
                <MessageSquareOff className="w-4 h-4 text-rose-500 shrink-0" />
                <span>Tác giả đã tắt bình luận cho bài viết này.</span>
              </span>
              {isAuthor && (
                <button
                  type="button"
                  disabled={isUpdatingCommentPerm}
                  onClick={() => handleChangeCommentPermission('everyone')}
                  className="text-blue-600 hover:underline font-semibold shrink-0 cursor-pointer"
                >
                  Bật lại bình luận
                </button>
              )}
            </div>
          )}
          {!inCommentModal && localCommentPermission === 'friends' && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
              <Users className="w-3 h-3" />
              <span>Chỉ bạn bè của tác giả có thể bình luận</span>
            </div>
          )}
          {!inCommentModal && localCommentPermission !== 'off' && (
            <CommentInputBar
              avatar={currentUser?.avatar}
              userName={currentUser?.name || 'Khách'}
              userId={currentUser?.id || null}
              value={commentText}
              onChange={setCommentText}
              onSubmit={handleCommentSubmit}
              onSelectMention={(friend) => setCommentMentions((prev) => (
                prev.some((m) => m.username.toLowerCase() === friend.username.toLowerCase()) ? prev : [...prev, friend]
              ))}
              onLinkPreviewChange={setCommentLinkPreview}
              disabled={isBanned || isCooldown}
              isSubmitting={isUploadingCommentImage}
              hasContent={Boolean(commentImageFile)}
              imagePreview={commentImagePreview}
              onSelectImageFile={handleCommentImageSelect}
              onRemoveImage={handleRemoveCommentImage}
              inputRef={commentInputRef}
              onInputClick={() => {
                if (!currentUser && onRequireAuth) {
                  onRequireAuth("Chỉ đăng nhập mới được bình luận, khi bấm vào nút bình luận mà chưa đăng nhập sẽ bị chuyển tới màn hình đăng nhập (User Story 5)");
                }
              }}
              onImageButtonClick={() => {
                if (!currentUser && onRequireAuth) {
                  onRequireAuth("Chỉ đăng nhập mới được bình luận, khi bấm vào nút bình luận mà chưa đăng nhập sẽ bị chuyển tới màn hình đăng nhập (User Story 5)");
                  return false;
                }
                return true;
              }}
              placeholder={
                isBanned
                  ? "Tài khoản của bạn đã bị khóa. Không thể bình luận..."
                  : isCooldown
                    ? `🚫 Bạn đang bị cấm bình luận • Gỡ phạt sau: ${cooldownRemainingStr || 'Đang đếm...'}`
                    : currentUser
                      ? "Viết bình luận công khai..."
                      : "Đăng nhập để viết bình luận..."
              }
            />
          )}

          {/* Danh sách bình luận (mới nhất trên cùng, hỗ trợ phân cấp trả lời) */}
          <div className="space-y-3 pt-1">
            {(() => {
              const commentTree = buildCommentTree(visibleComments);
              if (commentTree.length === 0) {
                return <p className="text-xs text-slate-400 text-center py-2">Chưa có bình luận nào. Hãy là người đầu tiên!</p>;
              }

              const renderCommentNode = (comment, depth = 0, parentAuthorName = null) => {
                if ((comment.imageModeration?.status || comment.image_moderation_status) === 'rejected_final') return null;
                const isCommentAuthor = currentUser && (currentUser.id === comment.author?.id);
                const canViewHiddenComment = isCommentAuthor || currentUser?.role?.toLowerCase() === 'admin' || currentUser?.role?.toLowerCase() === 'moderator' || Boolean(currentUser?.isAdmin);
                const commentImageStatus = comment.imageModeration?.status || comment.image_moderation_status;
                const isAdminImageReview = ['rejected_admin', 'appeal_pending', 'pending_review', 'rejected_hold'].includes(commentImageStatus);
                const isHardHidden = Boolean(comment.is_hidden || comment.isHidden || comment.ai_status === 'hidden' || comment.aiStatus === 'hidden' || commentImageStatus === 'rejected_hold');
                const isSoftHidden = !isAdminImageReview && Boolean(comment.is_soft_hidden || comment.isSoftHidden || comment.ai_label === 'Toxic' || comment.aiLabel === 'Toxic' || comment.image_label === 'NSFW' || comment.imageLabel === 'NSFW' || commentImageStatus === 'sensitive');
                const isRevealed = Boolean(revealedComments[comment.id]);
                const isThisCommentHighlighted = highlightedCommentId && String(comment.id) === String(highlightedCommentId);
                const isReplyingHere = Boolean(replyingTo && String(replyingTo.id) === String(comment.id));

                const isToxicText = comment.ai_label === 'Toxic' || comment.aiLabel === 'Toxic';
                const isNsfwImg = comment.image_label === 'NSFW' || comment.imageLabel === 'NSFW' || ['sensitive', 'rejected_admin', 'appeal_pending', 'pending_review', 'rejected_hold'].includes(commentImageStatus);
                const hideCommentContent = shouldHideContentForViewer({ isAuthor: Boolean(isCommentAuthor), status: commentImageStatus, isSensitive: isHardHidden || isSoftHidden || isToxicText || isNsfwImg });

                const renderChildren = () => (
                  <>
                    {isReplyingHere && (
                      <div className="mt-2 ml-8 sm:ml-10 pl-3 border-l-2 border-blue-200 dark:border-blue-800">
                        <CommentInputBar
                          compact
                          autoFocus
                          inputRef={replyInputRef}
                          avatar={currentUser?.avatar}
                          userName={currentUser?.name || 'Bạn'}
                          userId={currentUser?.id || null}
                          value={replyText}
                          onChange={setReplyText}
                          onSubmit={handleReplySubmit}
                          onSelectMention={(friend) => setReplyMentions((prev) => (
                            prev.some((m) => m.username.toLowerCase() === friend.username.toLowerCase()) ? prev : [...prev, friend]
                          ))}
                          onLinkPreviewChange={setReplyLinkPreview}
                          disabled={isBanned || isCooldown}
                          isSubmitting={isUploadingReplyImage}
                          hasContent={Boolean(replyImageFile)}
                          imagePreview={replyImagePreview}
                          onSelectImageFile={handleReplyImageSelect}
                          onRemoveImage={handleRemoveReplyImage}
                          replyingToName={replyingTo.authorName}
                          onCancelReply={() => {
                            setReplyingTo(null);
                            setReplyText('');
                            handleRemoveReplyImage();
                          }}
                          placeholder={`Viết phản hồi cho @${replyingTo.authorName}...`}
                        />
                      </div>
                    )}
                    {Array.isArray(comment.replies) && comment.replies.length > 0 && (
                      <div className={`${depth < 2 ? 'ml-6 sm:ml-9 pl-3 border-l-2 border-slate-200 dark:border-slate-700' : 'mt-2'} mt-2 space-y-2.5`}>
                        {comment.replies.map((reply) => renderCommentNode(reply, depth + 1, comment.author?.name || null))}
                      </div>
                    )}
                  </>
                );

                // 1. Trường hợp bình luận bị ẩn cứng (Bạo lực hoặc Thù ghét - Text hoặc Ảnh)
                if (isHardHidden && !isCommentAuthor) {
                  const isViolence = comment.ai_label === 'Violence' || comment.aiLabel === 'Violence' || comment.image_moderation_violence >= 0.8 || comment.image_moderation_status === 'rejected_hold';
                  const isAuthorBlacklist = comment.ai_label === 'Author Blacklist' || comment.aiLabel === 'Author Blacklist';
                  const labelText = isAuthorBlacklist ? 'Chứa từ khóa cấm của chủ bài viết' : isViolence ? 'Bạo lực' : (comment.ai_label || comment.aiLabel || 'Hate Speech / Bạo lực');

                  if (!canViewHiddenComment) {
                    return (
                      <div key={comment.id} id={`comment-${comment.id}`}>
                        <div className="p-2.5 bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-900/40 rounded-xl text-xs flex items-center gap-2 text-rose-800 dark:text-rose-300">
                          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>Bình luận này đã bị ẩn do vi phạm tiêu chuẩn cộng đồng ({labelText}).</span>
                        </div>
                        {renderChildren()}
                      </div>
                    );
                  }

                  return (
                    <div key={comment.id} id={`comment-${comment.id}`}>
                      <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-xl text-xs flex items-center justify-between gap-3 text-rose-900 dark:text-rose-200">
                        <div className="flex items-center gap-2">
                          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                          <div>
                            <div>
                              <span className="font-semibold text-rose-800 dark:text-rose-300">Bình luận bị ẩn:</span> vi phạm tiêu chuẩn ({labelText})
                            </div>
                            {comment.content && <div className="text-[11px] text-rose-700/80 dark:text-rose-300/80 italic mt-0.5 line-clamp-1">"{comment.content}"</div>}
                            {comment.image && (
                              <div className="flex items-center gap-1.5 mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-medium">
                                <span>🖼️ Kèm hình ảnh vi phạm</span>
                              </div>
                            )}
                          </div>
                        </div>
                        {isCommentAuthor && isAdminImageReview && (
                          <div className="mb-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-900">
                            <div className="flex items-center justify-between gap-2">
                              <span>{comment.imageModeration?.noticeText || getModerationNoticeText('comment', commentImageStatus)}</span>
                              {['rejected_admin', 'rejected_hold'].includes(commentImageStatus) && <button type="button" disabled={pendingCommentAppealId === String(comment.id)} onClick={() => handleCommentModerationAppeal(comment)} className="rounded bg-rose-600 px-2.5 py-1 font-semibold text-white disabled:opacity-50">{pendingCommentAppealId === String(comment.id) ? 'Đang gửi...' : 'Khiếu nại'}</button>}
                            </div>
                            {commentAppealError && <p className="mt-1">{commentAppealError}</p>}
                          </div>
                        )}
                        {isCommentAuthor && (
                          <button
                            type="button"
                            onClick={() => onOpenAppealModal && onOpenAppealModal({
                              targetType: 'comment',
                              targetId: comment.id,
                              parentPostId: post.id,
                              targetAuthor: comment.author,
                              contentExcerpt: comment.content || (comment.image ? '[Hình ảnh]' : ''),
                              imageUrl: comment.image || null,
                              aiStatus: { label: labelText, confidence: 0.95, action: 'hide' }
                            })}
                            className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-700 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 font-semibold text-[11px] shrink-0 flex items-center gap-1 transition cursor-pointer shadow-xs"
                          >
                            <Scale className="w-3 h-3" />
                            <span>Kháng cáo</span>
                          </button>
                        )}
                      </div>
                      {renderChildren()}
                    </div>
                  );
                }

                // 2. Trường hợp bình luận Toxic / NSFW: ẩn mềm chung ở cuối danh sách
                if (hideCommentContent && isSoftHidden && !isRevealed) {
                  let softHiddenMessage = 'Bình luận này có thể chứa nội dung không phù hợp (Toxic / NSFW) theo chính sách cộng đồng.';
                  if (isToxicText && isNsfwImg) {
                    softHiddenMessage = 'Bình luận chứa cả ngôn từ độc hại (Toxic) và hình ảnh nhạy cảm (NSFW).';
                  } else if (isNsfwImg) {
                    softHiddenMessage = 'Bình luận này có đính kèm hình ảnh nhạy cảm (NSFW).';
                  } else if (isToxicText) {
                    softHiddenMessage = 'Bình luận này có thể chứa ngôn từ độc hại hoặc thô tục (Toxic).';
                  }

                  return (
                    <div key={comment.id} id={`comment-${comment.id}`}>
                      <div className="p-2.5 bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/90 dark:border-amber-800/40 rounded-xl text-xs flex items-center justify-between gap-2 text-amber-900 dark:text-amber-200">
                        <div className="flex items-center gap-2">
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span className="text-[11px] font-medium">{softHiddenMessage}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setRevealedComments(prev => ({ ...prev, [comment.id]: true }))}
                          className="px-2.5 py-1 rounded bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-800 dark:text-amber-200 font-semibold text-[11px] shrink-0 flex items-center gap-1 transition cursor-pointer shadow-2xs"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Xem bình luận</span>
                        </button>
                      </div>
                      {renderChildren()}
                    </div>
                  );
                }

                let revealedBadge = 'Toxic & NSFW';
                if (isToxicText && !isNsfwImg) revealedBadge = 'Toxic';
                else if (!isToxicText && isNsfwImg) revealedBadge = 'NSFW';

                return (
                  <div key={comment.id} id={`comment-${comment.id}`}>
                    <div
                      className={`flex gap-2.5 items-start text-xs rounded-2xl p-1.5 transition-all duration-300 ${isThisCommentHighlighted
                        ? 'bg-blue-50/90 dark:bg-blue-950/60 ring-2 ring-blue-500 dark:ring-blue-400 shadow-sm'
                        : ''
                        }`}
                    >
                      <img
                        src={comment.author?.avatar || DEFAULT_AVATAR}
                        alt={comment.author?.name || 'Người dùng'}
                        onClick={() => onOpenProfile && onOpenProfile(comment.author)}
                        className={`${depth > 0 ? 'w-6 h-6' : 'w-7 h-7'} rounded-full object-cover shrink-0 mt-0.5 cursor-pointer hover:ring-2 hover:ring-blue-400 transition`}
                      />
                      <div className={`flex-1 bg-white dark:bg-slate-800/90 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs ${isSoftHidden ? 'border-amber-200 dark:border-amber-800/40 bg-amber-50/20 dark:bg-amber-950/10' : ''
                        }`}>
                        {isCommentAuthor && isAdminImageReview && (
                          <div className="mb-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-900">
                            <div className="flex items-center justify-between gap-2">
                              <span>{comment.imageModeration?.noticeText || getModerationNoticeText('comment', commentImageStatus)}</span>
                              {['rejected_admin', 'rejected_hold'].includes(commentImageStatus) && <button type="button" disabled={pendingCommentAppealId === String(comment.id)} onClick={() => handleCommentModerationAppeal(comment)} className="rounded bg-rose-600 px-2.5 py-1 font-semibold text-white disabled:opacity-50">{pendingCommentAppealId === String(comment.id) ? 'Đang gửi...' : 'Khiếu nại'}</button>}
                            </div>
                            {commentAppealError && <p className="mt-1">{commentAppealError}</p>}
                          </div>
                        )}
                        {isCommentAuthor && commentImageStatus === 'sensitive' && (
                          <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                            {comment.imageModeration?.noticeText || getModerationNoticeText('comment', 'sensitive')}
                          </div>
                        )}
                        {isSoftHidden && isRevealed && (
                          <div className="text-[10px] text-amber-800 dark:text-amber-300 flex items-center justify-between pb-1 border-b border-amber-200 dark:border-amber-800/50 mb-1.5">
                            <span className="flex items-center gap-1 font-semibold">
                              <ShieldAlert className="w-3 h-3 text-amber-600" />
                              Bình luận nhạy cảm ({revealedBadge} - đang hiển thị)
                            </span>
                            <button
                              type="button"
                              onClick={() => setRevealedComments(prev => ({ ...prev, [comment.id]: false }))}
                              className="text-amber-800 dark:text-amber-300 hover:underline flex items-center gap-0.5 cursor-pointer font-medium"
                            >
                              <EyeOff className="w-3 h-3" /> Ẩn lại
                            </button>
                          </div>
                        )}

                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <span
                              onClick={() => onOpenProfile && onOpenProfile(comment.author)}
                              className="font-bold text-slate-800 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer transition"
                            >
                              {comment.author?.name}
                            </span>
                            {(comment.author?.isVerified || comment.author?.is_verified) && (
                              <VerifiedBadge size="xs" />
                            )}
                            {depth > 0 && parentAuthorName && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                <span>▸</span>
                                <span className="font-semibold text-blue-600 dark:text-blue-400">@{parentAuthorName}</span>
                              </span>
                            )}
                            {isThisCommentHighlighted && (
                              <span className="text-[10px] font-bold px-2 py-0.5 bg-blue-600 text-white rounded-full flex items-center gap-1 animate-pulse">
                                <span>Bình luận được nhắc đến</span>
                              </span>
                            )}
                          </div>
                        </div>
                        {editingComment && String(editingComment.id) === String(comment.id) ? (
                          <div className="mt-1 space-y-1.5">
                            <textarea
                              ref={editCommentInputRef}
                              rows={2}
                              autoFocus
                              value={editingComment.text}
                              onChange={(e) => {
                                setCommentEditError('');
                                setEditingComment((prev) => (prev ? { ...prev, text: e.target.value } : prev));
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingComment(null);
                                  setCommentEditError('');
                                } else if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  handleSaveCommentEdit(comment.id, editingComment.text, false);
                                }
                              }}
                              className="w-full rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-none"
                              placeholder="Nhập nội dung bình luận..."
                            />
                            {commentEditError && (
                              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">{commentEditError}</p>
                            )}
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={isSavingCommentEdit}
                                onClick={() => {
                                  setEditingComment(null);
                                  setCommentEditError('');
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                Hủy
                              </button>
                              <button
                                type="button"
                                disabled={isSavingCommentEdit || !editingComment.text.trim()}
                                onClick={() => handleSaveCommentEdit(comment.id, editingComment.text, false)}
                                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                              >
                                {isSavingCommentEdit ? 'Đang lưu...' : 'Lưu'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          comment.content && (
                            <p className="text-slate-700 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                              <HashtagText text={comment.content} mentions={comment.mentions} onOpenProfile={onOpenProfile} />
                            </p>
                          )
                        )}

                        {comment.linkPreview?.url && (
                          <a
                            href={comment.linkPreview.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-2 flex items-stretch rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/60 hover:border-blue-300 overflow-hidden transition group/cmtlink max-w-sm"
                          >
                            {comment.linkPreview.image && (
                              <img
                                src={comment.linkPreview.image}
                                alt={comment.linkPreview.title || 'Xem trước liên kết'}
                                className="w-16 h-16 object-cover shrink-0 bg-slate-200"
                              />
                            )}
                            <div className="p-2 min-w-0 flex-1">
                              <div className="flex items-center gap-1 text-[10px] text-slate-500 truncate">
                                <Link2 className="w-2.5 h-2.5 shrink-0 text-blue-500" />
                                <span className="uppercase tracking-wide font-semibold">
                                  {comment.linkPreview.siteName || comment.linkPreview.domain || comment.linkPreview.url}
                                </span>
                                <ExternalLink className="w-2.5 h-2.5 ml-auto shrink-0 opacity-60 group-hover/cmtlink:opacity-100" />
                              </div>
                              <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100 group-hover/cmtlink:text-blue-600 line-clamp-1 mt-0.5">
                                {comment.linkPreview.title || comment.linkPreview.url}
                              </div>
                              {comment.linkPreview.description && (
                                <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">{comment.linkPreview.description}</p>
                              )}
                            </div>
                          </a>
                        )}

                        {comment.image && (
                          <div className="mt-2 relative rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 max-w-xs group">
                            {shouldHideContentForViewer({ isAuthor: Boolean(isCommentAuthor), status: commentImageStatus, isSensitive: ['sensitive', 'rejected_admin', 'appeal_pending', 'pending_review', 'rejected_hold'].includes(commentImageStatus) }) && !isRevealed ? (
                              <div className="relative">
                                <img src={comment.image} alt="Bình luận có ảnh" className="block h-auto w-full max-h-52 object-contain blur-xl select-none" />
                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/60 text-center text-white">
                                  <span className="text-[11px] font-semibold">Nội dung nhạy cảm</span>
                                  <button type="button" onClick={() => setRevealedComments((previous) => ({ ...previous, [comment.id]: true }))} className="rounded bg-white/20 px-3 py-1 text-[10px] font-semibold">Xem</button>
                                </div>
                              </div>
                            ) : (
                              <ZoomableImage src={comment.image} alt="Bình luận có ảnh" wrapperClassName="w-full" className="block h-auto w-full max-h-52 rounded-lg object-contain" />
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-3 mt-2 pt-1 border-t border-slate-100 dark:border-slate-700/60 text-[11px] text-slate-400 font-medium">
                          <span>{formatRelativeTime(comment.createdAt || comment.time) || comment.time || 'Vừa xong'}</span>
                          {(comment.isEdited || comment.editedAt) && (
                            canViewerOpenEditHistory(currentUser, comment.author?.id) ? (
                              <button
                                type="button"
                                onClick={() => setEditHistoryModalState({ targetType: 'comment', postId: post.id, commentId: comment.id })}
                                className="inline-flex items-center gap-0.5 text-blue-600 hover:underline font-medium cursor-pointer"
                                title="Xem lịch sử chỉnh sửa bình luận (chỉ tác giả và người xử lý báo cáo)"
                              >
                                <History className="w-3 h-3" />
                                <span>Đã chỉnh sửa</span>
                              </button>
                            ) : (
                              <span>Đã chỉnh sửa</span>
                            )
                          )}
                          <CommentReactionButton
                            initialCounts={comment.reactionCounts || {}}
                            initialMyReaction={comment.myReaction || null}
                            disabled={isBanned || isCooldown}
                            canReact={Boolean(currentUser?.id)}
                            onRequireAuth={() => onRequireAuth && onRequireAuth('Vui lòng đăng nhập để thả cảm xúc bình luận')}
                            onReact={async ({ type, action }) => {
                              if (Number.isNaN(Number(post.id)) || Number.isNaN(Number(comment.id))) return null;
                              const result = await updateCommentReaction({
                                userId: currentUser.id,
                                postId: post.id,
                                commentId: comment.id,
                                type,
                                action,
                              });
                              return result?.data || null;
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleReplyToComment(comment)}
                            disabled={isBanned || isCooldown}
                            className={`transition flex items-center gap-1 font-semibold ${(isBanned || isCooldown)
                              ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed opacity-50'
                              : isReplyingHere
                                ? 'text-blue-600 dark:text-blue-400 cursor-pointer'
                                : 'text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer'
                              }`}
                          >
                            <Reply className="w-3 h-3 text-blue-600" />
                            <span>{isReplyingHere ? 'Đang trả lời...' : 'Trả lời'}</span>
                          </button>
                          {comment.replies?.length > 0 && (
                            <span className="text-[10px] text-slate-400">
                              {comment.replies.length} phản hồi
                            </span>
                          )}
                          {isCommentAuthor && !isHardHidden && !isAdminImageReview && !isBanned && !isCooldown && (
                            <button
                              type="button"
                              onClick={() => {
                                setCommentEditError('');
                                setEditingComment({ id: comment.id, text: comment.content || '' });
                              }}
                              title="Chỉnh sửa bình luận"
                              className="text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 px-1.5 py-0.5 rounded transition cursor-pointer flex items-center gap-1 ml-auto font-semibold"
                            >
                              <Pencil className="w-3 h-3 shrink-0" />
                              <span className="text-[11px]">Chỉnh sửa</span>
                            </button>
                          )}
                          {!isCommentAuthor && (
                            <button
                              type="button"
                              onClick={() => onOpenReportModal && onOpenReportModal({
                                targetType: 'comment',
                                targetId: comment.id,
                                parentPostId: post.id,
                                targetAuthor: comment.author,
                                contentExcerpt: comment.content || (comment.image ? '[Hình ảnh]' : ''),
                                imageUrl: comment.image || null,
                                aiStatus: { label: comment.ai_label || 'Normal', confidence: 0.90 }
                              })}
                              title="Báo cáo bình luận này"
                              className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-1.5 py-0.5 rounded transition cursor-pointer flex items-center gap-1 ml-auto font-medium"
                            >
                              <Flag className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                              <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">Báo cáo</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {renderChildren()}
                  </div>
                );
              };

              return commentTree.map((rootComment) => renderCommentNode(rootComment, 0));
            })()}
          </div>

        </div>
      )}

      <EditPostModal
        key={`${post.id}-${post.privacy || 'public'}`}
        post={post}
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        onSave={handleSaveEdit}
      />
      <DeletePostModal
        post={post}
        isOpen={showDeleteModal}
        isDeleting={isDeleting}
        errorMessage={postError}
        onCancel={() => setShowDeleteModal(false)}
        onConfirm={handleConfirmDelete}
      />
      {showShareModal && (
        <SharePostModal
          post={post}
          currentUser={currentUser}
          onConfirm={handleConfirmShare}
          onClose={() => setShowShareModal(false)}
        />
      )}
      {showOriginalModal && (
        <OriginalPostModal
          post={post.originalPost}
          isOpen={showOriginalModal}
          onClose={() => setShowOriginalModal(false)}
          currentUser={currentUser}
          onOpenProfile={onOpenProfile}
          onRequireAuth={onRequireAuth}
          allPosts={allPosts}
          onUpdatePost={onUpdatePost}
        />
      )}
      {isReactionsModalOpen && (
        <PostReactionsModal
          isOpen={isReactionsModalOpen}
          onClose={() => setIsReactionsModalOpen(false)}
          postId={post.id}
          post={post}
          currentUser={currentUser}
          onOpenProfile={onOpenProfile}
          onRequireAuth={onRequireAuth}
        />
      )}
      {commentNudgeData && (
        <FriendlyNudgeModal
          isOpen={Boolean(commentNudgeData)}
          message={commentNudgeData.message}
          targetType="bình luận"
          warningType={commentNudgeData.warningType}
          contentSnippet={commentNudgeData.contentSnippet}
          onEdit={() => {
            focusCommentAfterNudgeRef.current = commentNudgeData.mode;
            setCommentNudgeData(null);
          }}
          onConfirmForce={async () => {
            const nudgeTarget = commentNudgeData;
            setCommentNudgeData(null);
            if (nudgeTarget?.mode === 'edit') {
              await handleSaveCommentEdit(nudgeTarget.commentId, nudgeTarget.rawText, true);
            } else if (nudgeTarget?.mode === 'reply') {
              await doSubmitReply(true, nudgeTarget.parentId);
            } else {
              await doSubmitComment(true);
            }
          }}
        />
      )}
      {!inCommentModal && showCommentModal && createPortal(
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowCommentModal(false);
            }
          }}
        >
          <div className="w-full max-w-2xl max-h-[90dvh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
            {/* Header cố định kiểu Facebook */}
            <div className="relative px-4 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-center shrink-0 bg-white dark:bg-slate-900">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate px-10">
                Bài viết của {post.author?.name || 'Người dùng'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCommentModal(false)}
                aria-label="Đóng hộp thoại bình luận"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Nội dung bài viết & danh sách bình luận có thể cuộn */}
            <div className="flex-1 overflow-y-auto overscroll-contain">
              <PostCard
                post={post}
                currentUser={currentUser}
                onToggleLike={onToggleLike}
                onAddComment={onAddComment}
                onOpenReportModal={onOpenReportModal}
                onOpenAppealModal={onOpenAppealModal}
                onRequireAuth={onRequireAuth}
                onRequireLogin={onRequireLogin}
                onOpenProfile={onOpenProfile}
                onEditPost={onEditPost}
                onDeletePost={onDeletePost}
                onDismissNotice={onDismissNotice}
                onSharePost={onSharePost}
                allPosts={allPosts}
                onUpdatePost={onUpdatePost}
                onToggleSave={onToggleSave}
                onTogglePin={onTogglePin}
                showPinnedBadge={showPinnedBadge}
                inCommentModal={true}
              />
            </div>

            {/* Thanh nhập bình luận ghim cố định ở đáy modal */}
            <div className="px-4 py-3 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 space-y-2">
              {isCooldown && (
                <div className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-100 text-xs flex items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5 text-amber-600" />
                    Đang bị vô hiệu hóa bình luận
                  </span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    {cooldownRemainingStr || 'Đang đếm...'}
                  </span>
                </div>
              )}
              {localCommentPermission === 'off' ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span className="flex items-center gap-1.5 font-medium">
                    <MessageSquareOff className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>Tác giả đã tắt bình luận cho bài viết này.</span>
                  </span>
                  {isAuthor && (
                    <button
                      type="button"
                      disabled={isUpdatingCommentPerm}
                      onClick={() => handleChangeCommentPermission('everyone')}
                      className="text-blue-600 hover:underline font-semibold shrink-0 cursor-pointer"
                    >
                      Bật lại bình luận
                    </button>
                  )}
                </div>
              ) : (
                <CommentInputBar
                  autoFocus
                  avatar={currentUser?.avatar}
                  userName={currentUser?.name || 'Khách'}
                  userId={currentUser?.id || null}
                  value={commentText}
                  onChange={setCommentText}
                  onSubmit={handleCommentSubmit}
                  onSelectMention={(friend) => setCommentMentions((prev) => (
                    prev.some((m) => m.username.toLowerCase() === friend.username.toLowerCase()) ? prev : [...prev, friend]
                  ))}
                  onLinkPreviewChange={setCommentLinkPreview}
                  disabled={isBanned || isCooldown}
                  isSubmitting={isUploadingCommentImage}
                  hasContent={Boolean(commentImageFile)}
                  imagePreview={commentImagePreview}
                  onSelectImageFile={handleCommentImageSelect}
                  onRemoveImage={handleRemoveCommentImage}
                  inputRef={modalCommentInputRef}
                  onInputClick={() => {
                    if (!currentUser && onRequireAuth) {
                      onRequireAuth("Chỉ đăng nhập mới được bình luận, khi bấm vào nút bình luận mà chưa đăng nhập sẽ bị chuyển tới màn hình đăng nhập (User Story 5)");
                    }
                  }}
                  onImageButtonClick={() => {
                    if (!currentUser && onRequireAuth) {
                      onRequireAuth("Chỉ đăng nhập mới được bình luận, khi bấm vào nút bình luận mà chưa đăng nhập sẽ bị chuyển tới màn hình đăng nhập (User Story 5)");
                      return false;
                    }
                    return true;
                  }}
                  placeholder={
                    isBanned
                      ? "Tài khoản của bạn đã bị khóa. Không thể bình luận..."
                      : isCooldown
                        ? `🚫 Bạn đang bị cấm bình luận • Gỡ phạt sau: ${cooldownRemainingStr || 'Đang đếm...'}`
                        : currentUser
                          ? `Bình luận dưới tên ${currentUser.name || 'bạn'}...`
                          : "Đăng nhập để viết bình luận..."
                  }
                />
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
      <EditHistoryModal
        isOpen={Boolean(editHistoryModalState)}
        onClose={() => setEditHistoryModalState(null)}
        targetType={editHistoryModalState?.targetType || 'post'}
        postId={editHistoryModalState?.postId || post.id}
        commentId={editHistoryModalState?.commentId || null}
        currentUserId={currentUser?.id || null}
      />
    </div>
  );
}
