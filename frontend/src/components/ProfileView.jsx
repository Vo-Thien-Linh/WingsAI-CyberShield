import { useState, useEffect, useRef } from 'react';
import { 
  Camera, Edit2, MoreHorizontal, MapPin, Home as HomeIcon, 
  Heart, GraduationCap, Briefcase, Calendar, Image as ImageIcon, 
  Video, Flag, SlidersHorizontal, Settings2, List, Grid3X3, 
  Share2, CheckCircle2, Globe, Lock, Settings,
  MessageCircle, Send, ThumbsUp, Loader2, X, Search, Sparkles, 
  Eye, Users, Plus, Check, UploadCloud,
  UserPlus, UserCheck, Clock, UserX, ArrowLeft, ShieldAlert,
  ShieldCheck, ExternalLink, Mail, Phone, Trash2, Bookmark, Archive, Play, Pin
} from 'lucide-react';
import { profileService } from '../services/profileService';
import { friendService } from '../services/friendService';
import { messageService } from '../services/messageService';
import { settingsService } from '../services/settingsService';
import { updatePostReaction, sharePost, fetchUserTrustHistory, fetchStories, fetchUserStoriesApi, fetchSavedPostsApi, fetchSavedCommunityGroupPosts, fetchStoryArchiveApi } from '../api/client';
import EditProfileModal from './EditProfileModal';
import SharePostModal from './SharePostModal';
import CreatePostCard from './CreatePostCard';
import PostCard from './PostCard';
import GroupPostCard from './GroupPostCard';
import OriginalPostModal from './OriginalPostModal';
import VerifiedBadge from './VerifiedBadge';
import { formatRelativeTime } from '../utils/timeAgo';
import { shouldHideContentForViewer } from '../utils/imageModerationReviewLogic';
import { getModerationNoticeText } from '../utils/moderationNoticeLogic';
import { formatGridPostDate, getProfilePosts, groupProfilePostsByMonth, isEffectivelyPinnedProfilePost } from '../utils/profilePostLogic';
import { useTranslation } from '../utils/i18n';
import { appendCreatedComment } from '../utils/creationFlowLogic';
import { handleRealtimeFeedEvent } from '../utils/realtimeFeedLogic';

import { DEFAULT_AVATAR, DEFAULT_COVER } from '../constants/defaults';
export { DEFAULT_AVATAR, DEFAULT_COVER };

const REACTIONS = [
  { id: 'like', label: 'Thích', emoji: '👍', color: 'text-blue-600' },
  { id: 'love', label: 'Yêu thích', emoji: '❤️', color: 'text-rose-600' },
  { id: 'haha', label: 'Haha', emoji: '😄', color: 'text-amber-500' },
  { id: 'wow', label: 'Ngạc nhiên', emoji: '😮', color: 'text-amber-500' },
  { id: 'sad', label: 'Buồn', emoji: '😢', color: 'text-amber-600' },
  { id: 'angry', label: 'Phẫn nộ', emoji: '😡', color: 'text-orange-600' },
];

export default function ProfileView({ 
  currentUser, 
  viewedUser,
  posts = [], 
  onBack,
  onAddPost, 
  onToggleLike, 
  onAddComment,
  onUpdateUser,
  onOpenSettings,
  onOpenChat,
  onOpenUserProfile,
  onRequireAuth,
  onOpenReportModal,
  onOpenAppealModal,
  onEditPost,
  onDeletePost,
  onSharePost,
  onOpenStoryViewer,
  onToggleSave,
  onTogglePin,
  onOpenLiveStream,
  initialTab = 'all'
}) {
  const { t, isEn } = useTranslation();
  const resolvedViewedUserId =
    viewedUser?.id ??
    viewedUser?.userId ??
    viewedUser?.user_id ??
    viewedUser?.authorId ??
    viewedUser?.author_id ??
    null;
  const targetUserId = resolvedViewedUserId || currentUser?.id;
  const isViewingOtherUserByProp = Boolean(
    viewedUser &&
    (!resolvedViewedUserId || !currentUser?.id || String(resolvedViewedUserId) !== String(currentUser.id))
  );

  const [activeTab, setActiveTab] = useState(initialTab || 'all'); // 'all' | 'about' | 'friends' | 'photos' | 'reels' | 'saved'
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'grid'
  const [postFilter, setPostFilter] = useState('all'); // 'all' | 'with_image' | 'text_only'
  const [aboutSubTab, setAboutSubTab] = useState('overview'); // 'overview' | 'work_edu' | 'places' | 'contact' | 'family'
  const [friendsSearchQuery, setFriendsSearchQuery] = useState('');

  // ── State dữ liệu từ Database API ───────────────────────────
  const [profileData, setProfileData] = useState(null);
  const [profileFriends, setProfileFriends] = useState([]);
  const [profilePosts, setProfilePosts] = useState(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [isLoadingPosts, setIsLoadingPosts] = useState(true);

  const isOwnProfile = Boolean(
    currentUser?.id &&
    !isViewingOtherUserByProp &&
    (!profileData?.id || String(profileData.id) === String(currentUser.id))
  );

  // ── State bài viết đã lưu (Bookmarks) ───────────────────────
  const [savedPosts, setSavedPosts] = useState([]);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);

  // ── State Kho lưu trữ tin (Story Archive) ────────────────────
  const [storyArchive, setStoryArchive] = useState([]);
  const [isLoadingStoryArchive, setIsLoadingStoryArchive] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (activeTab === 'saved' && isOwnProfile && currentUser?.id) {
      setIsLoadingSaved(true);
      Promise.allSettled([fetchSavedPostsApi(), fetchSavedCommunityGroupPosts()])
        .then(([postsRes, groupPostsRes]) => {
          const regular = postsRes.status === 'fulfilled' && postsRes.value?.success && Array.isArray(postsRes.value.data)
            ? postsRes.value.data
            : [];
          const groupSaved = groupPostsRes.status === 'fulfilled' && groupPostsRes.value?.success && Array.isArray(groupPostsRes.value.data)
            ? groupPostsRes.value.data.map((post) => ({ ...post, isGroupPost: true, isSaved: true }))
            : [];
          const merged = [...regular, ...groupSaved].sort(
            (a, b) => Date.parse(b.savedAt || b.createdAt || 0) - Date.parse(a.savedAt || a.createdAt || 0)
          );
          setSavedPosts(merged);
        })
        .catch((err) => console.warn('Lỗi lấy bài viết đã lưu:', err.message))
        .finally(() => setIsLoadingSaved(false));
    }
  }, [activeTab, isOwnProfile, currentUser?.id]);

  useEffect(() => {
    if (activeTab === 'story_archive' && isOwnProfile && currentUser?.id) {
      setIsLoadingStoryArchive(true);
      fetchStoryArchiveApi(50, 0)
        .then((res) => {
          const list = res?.data || (Array.isArray(res) ? res : []);
          setStoryArchive(Array.isArray(list) ? list : []);
        })
        .catch((err) => console.warn('Lỗi lấy kho lưu trữ tin:', err.message))
        .finally(() => setIsLoadingStoryArchive(false));
    }
  }, [activeTab, isOwnProfile, currentUser?.id]);

  // ── Modal chỉnh sửa trang cá nhân ──────────────────────────
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [saveProfileError, setSaveProfileError] = useState('');

  // ── Modal xem ảnh phóng to (Lightbox) ──────────────────────
  const [lightboxImage, setLightboxImage] = useState(null);
  const [viewingOriginalPost, setViewingOriginalPost] = useState(null);

  // ── Quan hệ bạn bè khi xem profile người khác ──────────────
  const [friendshipStatus, setFriendshipStatus] = useState('none'); // 'none' | 'friends' | 'pending_sent' | 'pending_received' | 'self'
  const [friendshipId, setFriendshipId] = useState(null);
  const [isFriendActionLoading, setIsFriendActionLoading] = useState(false);
  const [friendActionToast, setFriendActionToast] = useState('');
  const [isBlockedByMe, setIsBlockedByMe] = useState(false);
  const [isFollowingUser, setIsFollowingUser] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [isFollowLoading, setIsFollowLoading] = useState(false);

  // ── Quick Upload từ máy tính lên Cloudinary cho Header ────
  // -- Trust Score data (only for own profile) --
  const [trustData, setTrustData] = useState(null);     // { trustScore, trustTier }
  const [trustHistory, setTrustHistory] = useState([]);
  const [showTrustHistory, setShowTrustHistory] = useState(false);
  const quickAvatarFileRef = useRef(null);
  const quickCoverFileRef = useRef(null);
  const [isQuickUploading, setIsQuickUploading] = useState(false);
  const [quickUploadToast, setQuickUploadToast] = useState('');

  // ── Story ring quanh avatar trang cá nhân ──────────────────
  const [profileStoryInfo, setProfileStoryInfo] = useState(null); // { hasUnviewed, tray }
  const [showAvatarMenu, setShowAvatarMenu] = useState(false); // Popup tùy chọn khi click avatar có story đã xem
  const [showMoreMenu, setShowMoreMenu] = useState(false); // Menu 3 chấm trang cá nhân chuẩn Facebook

  useEffect(() => {
    if (!targetUserId) return;
    fetchUserStoriesApi(targetUserId)
      .then(res => {
        const tray = res?.data;
        if (tray && tray.stories?.length > 0) {
          setProfileStoryInfo({ 
            hasUnviewed: Boolean(tray.hasUnviewedStories),
            tray 
          });
        } else {
          setProfileStoryInfo(null);
        }
      })
      .catch(() => {
        // Fallback kiểm tra trong feed stories nếu có
        fetchStories()
          .then(res => {
            const trays = res?.data || [];
            const tray = trays.find(t => String(t.author?.id) === String(targetUserId));
            if (tray) {
              setProfileStoryInfo({ 
                hasUnviewed: Boolean(tray.hasUnviewedStories),
                tray 
              });
            } else {
              setProfileStoryInfo(null);
            }
          })
          .catch(() => setProfileStoryInfo(null));
      });
  }, [targetUserId]);

  // Xử lý khi nhấn vào Avatar lớn trang cá nhân
  const handleAvatarClick = () => {
    if (profileStoryInfo) {
      if (profileStoryInfo.hasUnviewed) {
        // Có vòng xanh: hiển thị story chưa xem đó ngay lập tức
        if (onOpenStoryViewer && profileStoryInfo.tray) {
          onOpenStoryViewer({ tray: profileStoryInfo.tray, userId: targetUserId });
        }
      } else {
        // Màu xám: hiện popup lựa chọn xem ảnh nền hay xem story
        setShowAvatarMenu(true);
      }
    } else {
      // Không có story: xem ảnh đại diện như bình thường
      setLightboxImage(activeUser.avatar || activeUser.avatar_url || DEFAULT_AVATAR);
    }
  };

  const handleQuickAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser || !isOwnProfile) return;

    if (!file.type.startsWith('image/')) {
      alert('Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WEBP)');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('Dung lượng ảnh tối đa là 10MB');
      return;
    }

    setIsQuickUploading(true);
    setQuickUploadToast('Đang tải ảnh đại diện lên Cloudinary...');

    try {
      const cloudinaryUrl = await profileService.uploadImage(file);
      setQuickUploadToast('Đang cập nhật cơ sở dữ liệu...');

      const res = await profileService.updateProfile(currentUser.id, {
        avatar_url: cloudinaryUrl
      });

      if (res.success) {
        setProfileData(prev => ({ ...prev, avatar_url: cloudinaryUrl, avatar: cloudinaryUrl }));
        if (onUpdateUser) {
          onUpdateUser({ avatar: cloudinaryUrl, avatar_url: cloudinaryUrl });
        }
        setQuickUploadToast('✓ Đã cập nhật ảnh đại diện lên Cloudinary thành công!');
        setTimeout(() => setQuickUploadToast(''), 3000);
      }
    } catch (err) {
      alert(err.message || 'Lỗi khi tải ảnh lên Cloudinary');
      setQuickUploadToast('');
    } finally {
      setIsQuickUploading(false);
      if (quickAvatarFileRef.current) quickAvatarFileRef.current.value = '';
    }
  };

  const handleQuickCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !currentUser || !isOwnProfile) return;

    if (!file.type.startsWith('image/')) {
      alert('Vui lòng chọn file hình ảnh hợp lệ (PNG, JPG, WEBP)');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('Dung lượng ảnh tối đa là 10MB');
      return;
    }

    setIsQuickUploading(true);
    setQuickUploadToast('Đang tải ảnh bìa lên Cloudinary...');

    try {
      const cloudinaryUrl = await profileService.uploadImage(file);
      setQuickUploadToast('Đang cập nhật cơ sở dữ liệu...');

      const res = await profileService.updateProfile(currentUser.id, {
        cover_url: cloudinaryUrl
      });

      if (res.success) {
        setProfileData(prev => ({ ...prev, cover_url: cloudinaryUrl, cover: cloudinaryUrl }));
        if (onUpdateUser) {
          onUpdateUser({ cover: cloudinaryUrl, cover_url: cloudinaryUrl });
        }
        setQuickUploadToast('✓ Đã cập nhật ảnh bìa lên Cloudinary thành công!');
        setTimeout(() => setQuickUploadToast(''), 3000);
      }
    } catch (err) {
      alert(err.message || 'Lỗi khi tải ảnh bìa lên Cloudinary');
      setQuickUploadToast('');
    } finally {
      setIsQuickUploading(false);
      if (quickCoverFileRef.current) quickCoverFileRef.current.value = '';
    }
  };

  // Fallback thông tin người dùng
  const activeUser = profileData || viewedUser || currentUser || {};
  const [bioInput, setBioInput] = useState('');

  const [newPostText, setNewPostText] = useState('');
  const [newPostImage, setNewPostImage] = useState('');
  const [showImageInput, setShowImageInput] = useState(false);
  const [commentInputs, setCommentInputs] = useState({});
  const [activeCommentPostId, setActiveCommentPostId] = useState(null);
  const [profileReactions, setProfileReactions] = useState({});
  const [hoverReactionPostId, setHoverReactionPostId] = useState(null);
  const hoverReactionTimeoutRef = useRef(null);

  const handleOpenProfileReaction = (postId) => {
    if (hoverReactionTimeoutRef.current) {
      clearTimeout(hoverReactionTimeoutRef.current);
      hoverReactionTimeoutRef.current = null;
    }
    setHoverReactionPostId(postId);
  };

  const handleCloseProfileReaction = (delay = 350) => {
    if (hoverReactionTimeoutRef.current) {
      clearTimeout(hoverReactionTimeoutRef.current);
    }
    hoverReactionTimeoutRef.current = setTimeout(() => {
      setHoverReactionPostId(null);
      hoverReactionTimeoutRef.current = null;
    }, delay);
  };

  useEffect(() => {
    return () => {
      if (hoverReactionTimeoutRef.current) {
        clearTimeout(hoverReactionTimeoutRef.current);
      }
    };
  }, []);

  const [activePostMenuId, setActivePostMenuId] = useState(null);
  const [sharingPost, setSharingPost] = useState(null);


  // ── 1. Fetch Profile từ DB ──────────────────────────────────
  useEffect(() => {
    setProfileData(null);
    setProfileFriends([]);
    setProfilePosts(null);
    setActiveTab(initialTab || 'all');
    setAboutSubTab('overview');
    setPostFilter('all');
    setFriendsSearchQuery('');
    setIsEditProfileOpen(false);
    setSaveProfileError('');
    setSaveSuccessMsg('');

    if (!targetUserId) {
      setIsLoadingProfile(false);
      return;
    }
    let isMounted = true;
    setIsLoadingProfile(true);

    profileService.getProfile(targetUserId)
      .then(res => {
        if (isMounted && res.success) {
          setProfileData(res.data);
          setBioInput(res.data.bio || '');
        }
      })
      .catch(err => {
        if (import.meta.env.DEV) console.warn('Không tải được profile từ API:', err);
        setBioInput(viewedUser?.bio || currentUser?.bio || '');
      })
      .finally(() => { if (isMounted) setIsLoadingProfile(false); });

    return () => { isMounted = false; };
  }, [targetUserId]);

  // ── 2. Fetch Friends từ DB ──────────────────────────────────
  useEffect(() => {
    if (!targetUserId) return;
    let isMounted = true;

    profileService.getFriends(targetUserId, 50)
      .then(res => {
        if (isMounted && res.success) setProfileFriends(res.data);
      })
      .catch(err => {
        if (import.meta.env.DEV) console.warn('Không tải được bạn bè từ API:', err);
      });

    return () => { isMounted = false; };
  }, [targetUserId]);

  // ── 3. Fetch Posts của User từ DB ───────────────────────────
  // -- 5. Fetch Trust Score (own profile only) --
  useEffect(() => {
    if (!targetUserId || !isOwnProfile || !currentUser) return;
    let isMounted = true;
    fetchUserTrustHistory(targetUserId)
      .then(res => {
        if (!isMounted) return;
        if (res.success) setTrustHistory(res.data || []);
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, [targetUserId, isOwnProfile, currentUser?.id]);

  // ── 4b. Fetch Trạng thái Theo dõi & Thống kê Follower/Following ─
  useEffect(() => {
    if (!targetUserId || !currentUser?.id) {
      setIsFollowingUser(false);
      setFollowersCount(0);
      setFollowingCount(0);
      return;
    }
    let isMounted = true;
    friendService.getFollowStatus(targetUserId).then(res => {
      if (!isMounted || !res) return;
      setIsFollowingUser(Boolean(res.is_following));
      setFollowersCount(Number(res.followers_count || 0));
      setFollowingCount(Number(res.following_count || 0));
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [targetUserId, currentUser?.id]);
  useEffect(() => {
    if (!targetUserId) {
      setIsLoadingPosts(false);
      return;
    }
    let isMounted = true;
    setIsLoadingPosts(true);

    profileService.getUserPosts(targetUserId, currentUser?.id)
      .then(res => {
        if (isMounted && res.success) setProfilePosts(res.data);
      })
      .catch(err => {
        if (import.meta.env.DEV) console.warn('Không tải được bài viết từ API:', err);
        if (isMounted) setProfilePosts(null);
      })
      .finally(() => { if (isMounted) setIsLoadingPosts(false); });

    return () => { isMounted = false; };
  }, [targetUserId, currentUser?.id]);

  // ── 4. Fetch Trạng thái Quan hệ Bạn bè ─────────────────────────
  useEffect(() => {
    if (!targetUserId || isOwnProfile || !currentUser) {
      setFriendshipStatus(isOwnProfile ? 'self' : 'none');
      return;
    }
    let isMounted = true;
    friendService.getFriendshipStatus(targetUserId).then(res => {
      if (!isMounted) return;
      if (res && res.status) {
        setFriendshipStatus(res.status);
        if (res.friendship_id) setFriendshipId(res.friendship_id);
      }
    }).catch(console.warn);

    return () => { isMounted = false; };
  }, [targetUserId, isOwnProfile, currentUser?.id]);

  // ── 4b. Fetch Trạng thái Theo dõi & Thống kê Follower/Following ─
  useEffect(() => {
    if (!targetUserId || !currentUser?.id) {
      setIsFollowingUser(false);
      setFollowersCount(0);
      setFollowingCount(0);
      return;
    }
    let isMounted = true;
    friendService.getFollowStatus(targetUserId).then(res => {
      if (!isMounted || !res) return;
      setIsFollowingUser(Boolean(res.is_following));
      setFollowersCount(Number(res.followers_count || 0));
      setFollowingCount(Number(res.following_count || 0));
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [targetUserId, currentUser?.id]);

  useEffect(() => {
    if (!targetUserId || isOwnProfile) return;
    let isMounted = true;
    settingsService.getBlockedUsers().then((blocked) => {
      if (!isMounted) return;
      if (Array.isArray(blocked)) {
        setIsBlockedByMe(blocked.some((b) => String(b.id) === String(targetUserId)));
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [targetUserId, isOwnProfile]);

  // Hành động Kết bạn / Hủy lời mời / Chấp nhận / Hủy kết bạn
  const handleSendFriendRequest = async () => {
    if (!currentUser) {
      onRequireAuth ? onRequireAuth("Vui lòng đăng nhập để kết bạn") : alert("Vui lòng đăng nhập");
      return;
    }
    setIsFriendActionLoading(true);
    try {
      const res = await friendService.sendFriendRequest(targetUserId);
      if (res?.data?.status === 'accepted') {
        // Đối phương đã gửi lời mời trước đó => TỰ ĐỘNG THÊM BẠN BÈ VÀO Ô CHÁT
        setFriendshipStatus('friends');
        setIsFollowingUser(true);
        await messageService.getOrCreateConversation(targetUserId);
        setFriendActionToast('✓ Hai bạn đã trở thành bạn bè! Đã tự động thêm vào ô chát.');
      } else {
        setFriendshipStatus('pending_sent');
        if (!isFollowingUser) {
          setIsFollowingUser(true);
          setFollowersCount(prev => prev + 1);
        }
        setFriendActionToast('✓ Đã gửi lời mời kết bạn thành công!');
      }
      setTimeout(() => setFriendActionToast(''), 4000);
    } catch (err) {
      alert(err.message || 'Lỗi khi gửi lời mời kết bạn');
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleCancelFriendRequest = async () => {
    setIsFriendActionLoading(true);
    try {
      await friendService.cancelSentRequest(targetUserId);
      setFriendshipStatus('none');
      if (isFollowingUser) {
        setIsFollowingUser(false);
        setFollowersCount(prev => Math.max(0, prev - 1));
      }
      setFriendActionToast('Đã thu hồi lời mời kết bạn');
      setTimeout(() => setFriendActionToast(''), 3000);
    } catch (err) {
      alert(err.message || 'Lỗi khi thu hồi lời mời');
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleAcceptFriendRequest = async () => {
    if (!friendshipId) return;
    setIsFriendActionLoading(true);
    try {
      await friendService.acceptFriendRequest(friendshipId);
      setFriendshipStatus('friends');
      if (!isFollowingUser) {
        setIsFollowingUser(true);
        setFollowersCount(prev => prev + 1);
      }
      // TỰ ĐỘNG THÊM BẠN BÈ VÀO Ô CHÁT (Kích hoạt hội thoại 'accepted')
      await messageService.getOrCreateConversation(targetUserId);
      setFriendActionToast('✓ Đã đồng ý kết bạn! Cuộc trò chuyện đã được tự động thêm vào ô chát.');
      setTimeout(() => setFriendActionToast(''), 4000);
    } catch (err) {
      alert(err.message || 'Lỗi khi đồng ý kết bạn');
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleUnfriend = async () => {
    if (!window.confirm(`Bạn có chắc chắn muốn hủy kết bạn với ${activeUser.name || 'người này'}?`)) return;
    setIsFriendActionLoading(true);
    try {
      await friendService.unfriend(targetUserId);
      setFriendshipStatus('none');
      if (isFollowingUser) {
        setIsFollowingUser(false);
        setFollowersCount(prev => Math.max(0, prev - 1));
      }
      setFriendActionToast('Đã hủy kết bạn');
      setTimeout(() => setFriendActionToast(''), 3000);
    } catch (err) {
      alert(err.message || 'Lỗi khi hủy kết bạn');
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!currentUser) {
      onRequireAuth ? onRequireAuth("Vui lòng đăng nhập để theo dõi") : alert("Vui lòng đăng nhập");
      return;
    }
    setIsFollowLoading(true);
    try {
      if (isFollowingUser) {
        await friendService.unfollowUser(targetUserId);
        setIsFollowingUser(false);
        setFollowersCount(prev => Math.max(0, prev - 1));
        setFriendActionToast(isEn ? 'Unfollowed user' : 'Đã bỏ theo dõi');
      } else {
        await friendService.followUser(targetUserId);
        setIsFollowingUser(true);
        setFollowersCount(prev => prev + 1);
        setFriendActionToast(isEn ? '✓ Following user' : '✓ Đã theo dõi người dùng');
      }
      setTimeout(() => setFriendActionToast(''), 3000);
    } catch (err) {
      alert(err.message || 'Lỗi cập nhật trạng thái theo dõi');
    } finally {
      setIsFollowLoading(false);
    }
  };

  const handleToggleBlockUser = async () => {
    if (!currentUser) {
      onRequireAuth ? onRequireAuth("Vui lòng đăng nhập để thực hiện tính năng này") : alert("Vui lòng đăng nhập");
      return;
    }
    const targetName = activeUser.name || activeUser.full_name || 'người này';
    if (isBlockedByMe) {
      if (!window.confirm(`Bạn có chắc chắn muốn bỏ chặn ${targetName}?`)) return;
      try {
        await settingsService.unblockUser(targetUserId);
        setIsBlockedByMe(false);
        setFriendActionToast(`✓ Đã bỏ chặn ${targetName}`);
        setTimeout(() => setFriendActionToast(''), 3000);
      } catch (err) {
        alert(err.message || 'Lỗi khi bỏ chặn');
      }
    } else {
      if (!window.confirm(`Bạn có chắc chắn muốn chặn ${targetName}? Người dùng bị chặn sẽ không thể xem bài viết, bình luận hoặc gửi tin nhắn cho bạn.`)) return;
      try {
        await settingsService.blockUser(targetUserId, {
          name: targetName,
          username: activeUser.username,
          avatar: activeUser.avatar || activeUser.avatar_url
        });
        setIsBlockedByMe(true);
        setFriendshipStatus('none');
        setFriendActionToast(`✓ Đã chặn ${targetName}`);
        setTimeout(() => setFriendActionToast(''), 3000);
      } catch (err) {
        alert(err.message || 'Lỗi khi chặn người dùng');
      }
    }
  };

  // Danh sách bài viết hiển thị
  const userPosts = getProfilePosts({ isOwnProfile, posts, profilePosts, targetUserId });
  const pinnedPostsCount = (userPosts || []).filter((post) => isEffectivelyPinnedProfilePost(post)).length;
  const filteredUserPosts = (userPosts || []).filter((post) => {
    const hasImage = Boolean(post.image || post.image_url);
    if (postFilter === 'pinned') return isEffectivelyPinnedProfilePost(post);
    if (postFilter === 'with_image') return hasImage;
    if (postFilter === 'text_only') return !hasImage;
    return true;
  });

  // Trích xuất toàn bộ ảnh thực tế từ các bài viết trong Database
  const displayPhotos = [...new Set([
    ...(userPosts || []).filter(p => p.image || p.image_url).map(p => p.image || p.image_url),
    activeUser.avatar || activeUser.avatar_url,
    activeUser.cover || activeUser.cover_url
  ].filter(Boolean))];

  // Lọc bạn bè theo ô tìm kiếm
  const filteredFriends = profileFriends.filter(f => {
    if (!friendsSearchQuery.trim()) return true;
    const q = friendsSearchQuery.toLowerCase();
    return (f.name && f.name.toLowerCase().includes(q)) ||
           (f.username && f.username.toLowerCase().includes(q));
  });

  const getPostCurrentReaction = (post) => {
    if (!post) return null;
    if (Object.prototype.hasOwnProperty.call(profileReactions, post.id)) {
      return profileReactions[post.id];
    }
    return post.myReaction || (post.isLiked ? 'like' : null);
  };

  const handleSelectProfileReaction = async (postId, reactionId = 'like') => {
    if (!currentUser?.id) {
      if (onRequireAuth) onRequireAuth("Vui lòng đăng nhập để tương tác bài viết");
      return;
    }

    const targetPost = userPosts.find(p => String(p.id) === String(postId));
    const current = getPostCurrentReaction(targetPost || { id: postId });
    
    // Nếu bấm lại đúng cảm xúc đang có -> thu hồi (null), ngược lại -> chuyển sang cảm xúc mới
    const nextReaction = current === reactionId ? null : reactionId;

    setProfileReactions(prev => ({
      ...prev,
      [postId]: nextReaction
    }));
    if (hoverReactionTimeoutRef.current) {
      clearTimeout(hoverReactionTimeoutRef.current);
      hoverReactionTimeoutRef.current = null;
    }
    setHoverReactionPostId(null);


    // Cập nhật API database nếu post có id số
    if (!Number.isNaN(Number(postId))) {
      try {
        await updatePostReaction({
          userId: currentUser.id,
          postId,
          type: nextReaction,
          action: nextReaction ? 'set' : 'remove',
        });
      } catch (err) {
        if (import.meta.env.DEV) console.warn('Lỗi cập nhật cảm xúc bài viết:', err);
      }
    }

    // Chỉ đồng bộ toggle like nếu chuyển đổi giữa (chưa thả <-> đã thả)
    if ((!current && nextReaction) || (current && !nextReaction)) {
      onToggleLike && onToggleLike(postId);
    }
  };

  // Đăng bài viết mới trên trang cá nhân
  const handleCreateProfilePost = (e) => {
    e.preventDefault();
    if (!newPostText.trim()) return;

    const newPost = {
      id: `post-${Date.now()}`,
      author: {
        id: currentUser.id,
        name: currentUser.name,
        username: currentUser.username,
        avatar: currentUser.avatar,
        isVerified: currentUser.isVerified
      },
      createdAt: "Vừa xong",
      content: newPostText.trim(),
      image: newPostImage.trim() || null,
      tags: ["profile"],
      likesCount: 0,
      isLiked: false,
      sharesCount: 0,
      isSaved: false,
      aiStatus: { label: "Normal", confidence: 0.99 },
      comments: []
    };

    onAddPost && onAddPost(newPost);

    // Refresh bài viết từ Database
    if (currentUser?.id) {
      profileService.getUserPosts(currentUser.id, currentUser.id)
        .then(res => { if (res.success) setProfilePosts(res.data); })
        .catch(() => {});
    }
    setNewPostText('');
    setNewPostImage('');
    setShowImageInput(false);
  };

  const openEditProfileModal = () => {
    setSaveProfileError('');
    setSaveSuccessMsg('');
    setIsEditProfileOpen(true);
  };

  // Lưu thông tin từ Modal chỉnh sửa Profile trực tiếp vào PostgreSQL
  const handleSaveProfileModal = async (updatedFields) => {
    if (!currentUser || !isOwnProfile) return;
    setIsSavingProfile(true);
    setSaveSuccessMsg('');
    setSaveProfileError('');

    try {
      const res = await profileService.updateProfile(currentUser.id, {
        name: updatedFields.name,
        full_name: updatedFields.name,
        bio: updatedFields.bio,
        workplace: updatedFields.workplace,
        jobTitle: updatedFields.jobTitle,
        location: updatedFields.location,
        hometown: updatedFields.hometown,
        education: updatedFields.education,
        highSchool: updatedFields.highSchool,
        relationship: updatedFields.relationship,
        avatar_url: updatedFields.avatar_url,
        cover_url: updatedFields.cover_url
      });

      if (res.success) {
        const nextName = updatedFields.name || res.data?.name || res.data?.full_name || activeUser.name;
        // Cập nhật profile state
        setProfileData(prev => ({
          ...prev,
          ...res.data,
          name: nextName,
          full_name: nextName
        }));
        setBioInput(updatedFields.bio || '');

        // Đồng bộ lên Navbar và App state
        if (onUpdateUser) {
          onUpdateUser({
            name: nextName,
            full_name: nextName,
            avatar: updatedFields.avatar_url || activeUser.avatar,
            avatar_url: updatedFields.avatar_url || activeUser.avatar,
            cover: updatedFields.cover_url || activeUser.cover,
            cover_url: updatedFields.cover_url || activeUser.cover,
            bio: updatedFields.bio,
            workplace: updatedFields.workplace,
            jobTitle: updatedFields.jobTitle,
            job_title: updatedFields.jobTitle,
            location: updatedFields.location,
            hometown: updatedFields.hometown,
            education: updatedFields.education,
            highSchool: updatedFields.highSchool,
            relationship: updatedFields.relationship
          });
        }

        setSaveSuccessMsg('Đã lưu thông tin cá nhân vào cơ sở dữ liệu thành công!');
        setTimeout(() => {
          setSaveSuccessMsg('');
          setIsEditProfileOpen(false);
        }, 1200);
      }
    } catch (err) {
      setSaveProfileError(err.message || 'Lỗi khi lưu thông tin vào cơ sở dữ liệu');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Lắng nghe sự kiện realtime trên trang cá nhân để tự động cập nhật bài viết & comment mới
  useEffect(() => {
    const handleFeedRealtime = (event) => {
      const payload = event?.detail;
      if (!payload || !payload.type) return;
      setProfilePosts((prev) => {
        if (!prev) return prev;
        if (payload.type === 'POST_CREATED') {
          const newPost = payload.post;
          if (!newPost || String(newPost.author?.id ?? newPost.author_id) !== String(targetUserId)) {
            return prev;
          }
        }
        return handleRealtimeFeedEvent(prev, payload);
      });
    };
    window.addEventListener('nexussocial:feed-realtime', handleFeedRealtime);
    return () => window.removeEventListener('nexussocial:feed-realtime', handleFeedRealtime);
  }, [targetUserId]);

  // Xử lý gửi bình luận bài viết trên trang cá nhân
  const handleProfileAddComment = async (postId, newComment, options = {}) => {
    const res = onAddComment ? await onAddComment(postId, newComment, options) : null;
    if (res?.nudge) return res;

    const savedComment = res?.data
      ? {
          ...res.data,
          parentId: res.data.parentId ?? res.data.parent_id ?? newComment.parentId ?? null,
          parent_id: res.data.parent_id ?? res.data.parentId ?? newComment.parentId ?? null,
        }
      : newComment;

    const isCommentHidden = Boolean(
      res?.isAuthorBlacklisted ||
      savedComment.is_hidden || savedComment.isHidden ||
      savedComment.ai_status === 'hidden' || savedComment.aiStatus === 'hidden' ||
      savedComment.ai_label === 'Author Blacklist' || savedComment.aiLabel === 'Author Blacklist'
    );

    if (!isCommentHidden) {
      setProfilePosts((prev) => {
        if (!prev) return prev;
        return prev.map((post) =>
          String(post.id) === String(postId)
            ? appendCreatedComment(post, savedComment)
            : post
        );
      });
    }

    return res;
  };

  // Chia sẻ bài viết trong trang cá nhân
  const handleConfirmShare = async (content) => {
    if (!sharingPost) return;
    const result = await sharePost({
      userId: currentUser?.id,
      user: currentUser,
      postId: sharingPost.id,
      content,
    });

    // Tăng số lượt chia sẻ trên UI của bài được share
    setProfilePosts(prev => {
      if (!prev) return prev;
      return prev.map(p => {
        if (p.id === sharingPost.id) {
          return { ...p, sharesCount: (p.sharesCount || 0) + 1 };
        }
        return p;
      });
    });

    // Nếu đang ở trang cá nhân của chính mình, thêm bài chia sẻ mới vào đầu danh sách
    if (isOwnProfile && result?.data) {
      setProfilePosts(prev => prev ? [result.data, ...prev] : [result.data]);
    }

    // Cập nhật lên Feed trang chủ ngoài App
    onAddPost && onAddPost(result?.data);
  };

  const handleProfilePostUpdate = (postId, changes) => {
    setProfilePosts((previous) => {
      const source = previous || userPosts;
      return source.flatMap((post) => {
        if (String(post.id) !== String(postId)) return [post];
        if (changes?.imageModeration) {
          return changes.imageModeration.status === 'rejected_final'
            ? []
            : [{ ...post, imageModeration: changes.imageModeration }];
        }
        const { id: commentId, ...commentChanges } = changes.commentModeration;
        return [{
          ...post,
          comments: (post.comments || []).map((comment) => String(comment.id) === String(commentId)
            ? { ...comment, ...commentChanges }
            : comment),
        }];
      });
    });
    onEditPost?.(postId, changes);
  };

  const handleToggleSavePost = (postId, nextSaved) => {
    setSavedPosts((prev) => {
      if (!nextSaved) {
        return prev.filter((p) => String(p.id) !== String(postId));
      }
      return prev.map((p) => (String(p.id) === String(postId) ? { ...p, isSaved: true } : p));
    });
    setProfilePosts((prev) => {
      if (!prev) return prev;
      return prev.map((p) => (String(p.id) === String(postId) ? { ...p, isSaved: nextSaved } : p));
    });
    onToggleSave?.(postId, nextSaved);
  };

  const handleTogglePinPost = (postId, nextPinned, nextPinnedAt = null) => {
    setProfilePosts((prev) => {
      const source = prev || userPosts;
      return source.map((p) =>
        String(p.id) === String(postId)
          ? { ...p, isPinned: nextPinned, is_pinned: nextPinned, pinnedAt: nextPinned ? (nextPinnedAt || new Date().toISOString()) : null }
          : p
      );
    });
    onTogglePin?.(postId, nextPinned, nextPinnedAt);
  };

  return (
    <div className="bg-slate-100 dark:bg-slate-950 min-h-screen pb-16 transition-colors duration-200">

      {/* Toast thông báo tải ảnh Cloudinary nhanh */}
      {quickUploadToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white px-5 py-2.5 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-3 text-xs sm:text-sm font-bold animate-fade-in border border-slate-700">
          {isQuickUploading ? <Loader2 className="w-4 h-4 animate-spin text-blue-400" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          <span>{quickUploadToast}</span>
        </div>
      )}

      {/* Input ẩn để chọn ảnh đại diện & ảnh bìa trực tiếp từ máy tính */}
      <input 
        type="file" 
        ref={quickAvatarFileRef} 
        accept="image/*" 
        onChange={handleQuickAvatarUpload} 
        className="hidden" 
      />
      <input 
        type="file" 
        ref={quickCoverFileRef} 
        accept="image/*" 
        onChange={handleQuickCoverUpload} 
        className="hidden" 
      />
      
      {/* Loading skeleton toàn trang khi đang tải profile */}
      {isLoadingProfile && (
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
            <div className="h-64 sm:h-80 md:h-[420px] w-full rounded-b-2xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="flex items-end gap-5 pb-6 pt-0 px-4 mt-[-4rem]">
              <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-full bg-slate-300 dark:bg-slate-700 animate-pulse ring-4 ring-white dark:ring-slate-900" />
              <div className="space-y-3 mb-4">
                <div className="h-8 w-48 bg-slate-300 dark:bg-slate-700 rounded-xl animate-pulse" />
                <div className="h-4 w-24 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Thanh điều hướng Quay lại Bảng tin / Trang trước */}
      <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs border-b border-slate-200/70 dark:border-slate-800 py-2.5 px-4 sm:px-6 lg:px-8 transition-colors">
        <div className="w-full max-w-[1440px] 2xl:max-w-[1600px] mx-auto flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (onBack) {
                onBack();
              } else if (window.history.length > 1) {
                window.history.back();
              } else {
                window.location.hash = '#home';
              }
            }}
            className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 border border-slate-200/90 dark:border-slate-700 px-3.5 py-1.5 rounded-xl transition active:scale-95 cursor-pointer shadow-2xs shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>{isEn ? 'Back to previous page' : 'Quay lại trang trước'}</span>
          </button>
          {!isOwnProfile && (
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 truncate">
              <Eye className="w-4 h-4 text-blue-500 dark:text-blue-400 shrink-0" />
              <span className="truncate">{isEn ? 'Viewing profile of ' : 'Đang xem hồ sơ của '}<strong className="text-slate-900 dark:text-slate-100 font-extrabold">{activeUser.name || activeUser.full_name}</strong> {isEn ? '(Public view mode)' : '(Chế độ xem công khai)'}</span>
            </div>
          )}
        </div>
      </div>

      {/* ================= PHẦN TRÊN: HEADER TRANG CÁ NHÂN (CHUẨN FACEBOOK) ================= */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 shadow-2xs">
        <div className="w-full max-w-[1440px] 2xl:max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8">
          
          {/* Ảnh bìa (Cover photo) */}
          <div className="relative h-64 sm:h-80 md:h-[420px] w-full rounded-b-2xl sm:rounded-b-3xl overflow-hidden bg-slate-200 dark:bg-slate-800 shadow-inner group">
            <img 
              src={activeUser.cover || activeUser.coverImage || activeUser.cover_url || DEFAULT_COVER} 
              alt="Cover" 
              className="w-full h-full object-cover cursor-pointer"
              onClick={() => setLightboxImage(activeUser.cover || activeUser.coverImage || activeUser.cover_url || DEFAULT_COVER)}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
            {isOwnProfile && (
              <button 
                onClick={() => quickCoverFileRef.current?.click()}
                disabled={isQuickUploading}
                className="absolute bottom-4 right-4 flex items-center gap-2 px-4 py-2 bg-white/95 dark:bg-slate-800/95 hover:bg-white dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold rounded-xl shadow-md transition duration-150 backdrop-blur-xs cursor-pointer z-10 disabled:opacity-50"
                title="Chọn ảnh bìa từ máy tính để tải lên Cloudinary"
              >
                {isQuickUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                    <span>Đang tải lên Cloudinary...</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Chỉnh sửa ảnh bìa</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Hàng thông tin Avatar + Tên + Nút hành động */}
          <div className="flex flex-col md:flex-row md:items-end justify-between pb-6 pt-0 gap-4 px-2 sm:px-4">
            
            {/* Cụm Avatar và Họ tên */}
            <div className="flex flex-col sm:flex-row items-center sm:items-end gap-5 text-center sm:text-left z-10">
              
              {/* Avatar nổi lên trên ảnh bìa */}
              <div className="relative group shrink-0 -mt-20 sm:-mt-28">
                {/* Viền story quanh avatar: xanh nếu đang có tin chưa xem, xám nếu đã xem */}
                {profileStoryInfo ? (
                  <div 
                    onClick={handleAvatarClick}
                    title={profileStoryInfo.hasUnviewed ? 'Nhấn để xem tin mới' : 'Nhấn để xem tùy chọn tin & ảnh'}
                    className={`inline-flex rounded-full p-[3px] ${profileStoryInfo.hasUnviewed ? 'bg-gradient-to-tr from-blue-500 to-sky-400' : 'bg-slate-300 dark:bg-slate-700'} ring-4 ring-white dark:ring-slate-900 shadow-xl cursor-pointer hover:scale-102 transition-transform duration-150`}
                  >
                    <div className="rounded-full p-[3px] bg-white dark:bg-slate-900">
                      <img 
                        src={activeUser.avatar || activeUser.avatar_url || DEFAULT_AVATAR} 
                        alt={activeUser.name || activeUser.full_name} 
                        className="w-[128px] h-[128px] sm:w-[160px] sm:h-[160px] rounded-full object-cover bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                ) : (
                  <img 
                    src={activeUser.avatar || activeUser.avatar_url || DEFAULT_AVATAR} 
                    alt={activeUser.name || activeUser.full_name} 
                    className="w-36 h-36 sm:w-44 sm:h-44 rounded-full object-cover ring-4 ring-white dark:ring-slate-900 shadow-xl bg-white dark:bg-slate-900 cursor-pointer"
                    onClick={handleAvatarClick}
                    title="Bấm để xem ảnh đại diện"
                  />
                )}
                {isOwnProfile && (
                  <button 
                    onClick={() => quickAvatarFileRef.current?.click()}
                    disabled={isQuickUploading}
                    className="absolute bottom-2 right-2 p-2.5 bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded-full shadow-md border-2 border-white dark:border-slate-900 transition cursor-pointer disabled:opacity-50"
                    title="Chọn ảnh đại diện từ máy tính để tải lên Cloudinary"
                  >
                    {isQuickUploading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                    ) : (
                      <Camera className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                    )}
                  </button>
                )}
              </div>

              {/* Tên & Bạn bè & Nơi ở */}
              <div className="space-y-1.5 mb-2 mt-2 sm:mt-6">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                    {activeUser.name || activeUser.full_name}
                  </h1>
                  {(activeUser.isVerified || activeUser.is_verified) && (
                    <VerifiedBadge size="md" />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-sm font-semibold text-slate-500 dark:text-slate-400">
                  <p 
                    onClick={() => setActiveTab('friends')}
                    className="hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer transition inline-block"
                  >
                    {activeUser.friendsCount ?? profileFriends.length} {t('profile.friends_count')}
                  </p>
                  <span>•</span>
                  <span>{followersCount} {t('profile.followers')}</span>
                  <span>•</span>
                  <span>{followingCount} {t('profile.following')}</span>
                </div>
              </div>
            </div>

            {/* Các nút hành động bên phải */}
            <div className="flex flex-row flex-wrap items-center justify-center sm:justify-end gap-2 pb-2">
              {friendActionToast && (
                <div className="text-xs font-semibold px-3 py-1.5 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-xl animate-fadeIn">
                  {friendActionToast}
                </div>
              )}

              {isOwnProfile ? (
                <button 
                  onClick={openEditProfileModal}
                  className="flex items-center gap-1.5 px-4.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-blue-500/20 transition duration-150 cursor-pointer"
                >
                  <Edit2 className="w-4 h-4" />
                  <span>{t('profile.edit_profile')}</span>
                </button>
              ) : (
                <>
                  {/* Nút Trạng thái Kết bạn */}
                  {friendshipStatus === 'friends' && (
                    <button 
                      onClick={handleUnfriend}
                      disabled={isFriendActionLoading}
                      title="Bấm để hủy kết bạn"
                      className="flex items-center gap-1.5 px-4 py-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 border border-emerald-200 dark:border-emerald-800 hover:border-rose-200 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>{t("profile.is_friend")}</span>
                    </button>
                  )}

                  {friendshipStatus === 'pending_sent' && (
                    <button 
                      onClick={handleCancelFriendRequest}
                      disabled={isFriendActionLoading}
                      title="Bấm để thu hồi lời mời kết bạn"
                      className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer border border-slate-200 dark:border-slate-700"
                    >
                      <Clock className="w-4 h-4 text-amber-500" />
                      <span>{t("profile.cancel_request")}</span>
                    </button>
                  )}

                  {friendshipStatus === 'pending_received' && (
                    <button 
                      onClick={handleAcceptFriendRequest}
                      disabled={isFriendActionLoading}
                      className="flex items-center gap-1.5 px-4.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-blue-500/20 transition cursor-pointer"
                    >
                      {isFriendActionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                      <span>{t("profile.respond_request")}</span>
                    </button>
                  )}

                  {(friendshipStatus === 'none' || !friendshipStatus) && (
                    <button 
                      onClick={handleSendFriendRequest}
                      disabled={isFriendActionLoading}
                      className="flex items-center gap-1.5 px-4.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-blue-500/20 transition cursor-pointer"
                    >
                      {isFriendActionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                      <span>{t("profile.add_friend")}</span>
                    </button>
                  )}

                  {/* Nút Theo dõi / Bỏ theo dõi độc lập */}
                  {friendshipStatus !== 'blocked' && !isBlockedByMe && (
                    <button
                      onClick={handleToggleFollow}
                      disabled={isFollowLoading}
                      title={isFollowingUser ? t('profile.unfollow') : t('profile.follow')}
                      className={`flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer border ${
                        isFollowingUser
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600 dark:hover:text-rose-400 border-indigo-200 dark:border-indigo-800 hover:border-rose-200'
                          : 'bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {isFollowLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isFollowingUser ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <Plus className="w-4 h-4" />
                      )}
                      <span>{isFollowingUser ? t('profile.following_btn') : t('profile.follow')}</span>
                    </button>
                  )}

                  {/* Nút Nhắn tin */}
                  <button 
                    onClick={() => {
                      if (!currentUser) {
                        onRequireAuth ? onRequireAuth("Vui lòng đăng nhập để sử dụng tính năng nhắn tin") : alert("Vui lòng đăng nhập để nhắn tin");
                      } else {
                        onOpenChat && onOpenChat({
                          id: activeUser.id || targetUserId,
                          name: activeUser.name || activeUser.full_name,
                          username: activeUser.username,
                          avatar: activeUser.avatar || activeUser.avatar_url
                        });
                      }
                    }}
                    className="flex items-center gap-1.5 px-4 py-2 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 text-xs sm:text-sm font-bold rounded-xl transition duration-150 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>{t('profile.message')}</span>
                  </button>

                  {/* Nút Chặn / Bỏ chặn */}
                  <button 
                    onClick={handleToggleBlockUser}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition duration-150 cursor-pointer border ${
                      isBlockedByMe 
                        ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-900 hover:bg-rose-100'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 border-slate-200 dark:border-slate-700'
                    }`}
                    title={isBlockedByMe ? "Bỏ chặn người này" : "Chặn người này tương tác với bạn"}
                  >
                    <UserX className="w-4 h-4" />
                    <span>{isBlockedByMe ? t('profile.unblock') : t('profile.block')}</span>
                  </button>
                </>
              )}

              {isOwnProfile && onOpenSettings && (
                <button 
                  onClick={onOpenSettings}
                  className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold rounded-xl transition duration-150 cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  <Settings className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>{t('nav.settings')}</span>
                </button>
              )}

              <button 
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  setFriendActionToast(isEn ? '✓ Profile link copied!' : '✓ Đã sao chép liên kết trang cá nhân!');
                  setTimeout(() => setFriendActionToast(''), 3000);
                }}
                className="flex items-center gap-1.5 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold rounded-xl transition duration-150 cursor-pointer border border-slate-200 dark:border-slate-700"
              >
                <Share2 className="w-4 h-4" />
                <span>{t('profile.share_page')}</span>
              </button>

              <div className="relative">
                <button 
                  onClick={() => setShowMoreMenu(prev => !prev)}
                  title={isEn ? "More options" : "Tùy chọn khác"}
                  className="p-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 rounded-xl transition cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  <MoreHorizontal className="w-5 h-5" />
                </button>

                {showMoreMenu && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-40 animate-fadeIn">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setLightboxImage(activeUser.avatar || activeUser.avatar_url || DEFAULT_AVATAR);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition text-left cursor-pointer"
                    >
                      <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>{isEn ? 'View profile picture' : 'Xem ảnh đại diện'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        navigator.clipboard?.writeText(window.location.href);
                        setFriendActionToast(isEn ? '✓ Profile link copied!' : '✓ Đã sao chép liên kết!');
                        setTimeout(() => setFriendActionToast(''), 3000);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition text-left cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      <span>{isEn ? 'Copy profile link' : 'Sao chép liên kết'}</span>
                    </button>

                    {!isOwnProfile && onOpenReportModal && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMoreMenu(false);
                          onOpenReportModal({
                            targetType: 'user',
                            targetId: targetUserId,
                            targetUser: activeUser
                          });
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition text-left cursor-pointer border-t border-slate-100 dark:border-slate-800"
                      >
                        <Flag className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                        <span>{isEn ? 'Report this profile' : 'Báo cáo trang cá nhân'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

          </div>

          {/* Đường gạch ngang phân cách */}
          <div className="h-px bg-slate-200 dark:bg-slate-800 w-full" />

          {/* Thanh Tab điều hướng cá nhân */}
          <div className="flex items-center justify-between overflow-x-auto scrollbar-none touch-pan-x text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                onClick={() => setActiveTab('all')}
                className={`py-3 sm:py-3.5 px-3 sm:px-4 border-b-4 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeTab === 'all' 
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                    : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('profile.tab_all')}
              </button>

              <button
                onClick={() => setActiveTab('about')}
                className={`py-3 sm:py-3.5 px-3 sm:px-4 border-b-4 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeTab === 'about' 
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                    : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('profile.tab_about')}
              </button>

              <button
                onClick={() => setActiveTab('friends')}
                className={`py-3 sm:py-3.5 px-3 sm:px-4 border-b-4 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeTab === 'friends' 
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                    : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('profile.tab_friends')} ({profileFriends.length})
              </button>

              <button
                onClick={() => setActiveTab('photos')}
                className={`py-3 sm:py-3.5 px-3 sm:px-4 border-b-4 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeTab === 'photos' 
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                    : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {t('profile.tab_photos')} ({displayPhotos.length})
              </button>

              <button
                onClick={() => setActiveTab('reels')}
                className={`py-3 sm:py-3.5 px-3 sm:px-4 border-b-4 whitespace-nowrap shrink-0 transition cursor-pointer ${
                  activeTab === 'reels' 
                    ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                    : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                Reels
              </button>

              {isOwnProfile && (
                <button
                  onClick={() => setActiveTab('saved')}
                  className={`py-3 sm:py-3.5 px-3 sm:px-4 border-b-4 whitespace-nowrap shrink-0 transition cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'saved' 
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Bookmark className="w-4 h-4" />
                  <span>{isEn ? 'Saved' : 'Đã lưu'}</span>
                  {savedPosts.length > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {savedPosts.length}
                    </span>
                  )}
                </button>
              )}

              {isOwnProfile && (
                <button
                  onClick={() => setActiveTab('story_archive')}
                  className={`py-3 sm:py-3.5 px-3 sm:px-4 border-b-4 whitespace-nowrap shrink-0 transition cursor-pointer flex items-center gap-1.5 ${
                    activeTab === 'story_archive' 
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Archive className="w-4 h-4" />
                  <span>{isEn ? 'Story Archive' : 'Kho lưu trữ tin'}</span>
                  {storyArchive.length > 0 && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {storyArchive.length}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>

        </div>
      </div>


      {/* ================= PHẦN NỘI DUNG CHÍNH (THEO TAB ĐƯỢC CHỌN) ================= */}
      <div className="w-full max-w-[1440px] 2xl:max-w-[1600px] mx-auto px-2 sm:px-6 lg:px-8 py-3 sm:py-5">
        
        {/* ── TAB 1: TẤT CẢ (CHUẨN 2 CỘT FACEBOOK) ────────────────── */}
        {activeTab === 'all' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            
            {/* CỘT TRÁI (THÔNG TIN CÁ NHÂN & ẢNH & BẠN BÈ TỪ DB) */}
            <div className="lg:col-span-5 xl:col-span-4 space-y-4">
              
              {/* Box 1: Thông tin cá nhân */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">Thông tin cá nhân</h2>
                  {isOwnProfile && (
                    <button 
                      onClick={openEditProfileModal}
                      className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                      title="Chỉnh sửa chi tiết"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Bio từ DB */}
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {activeUser.bio || <span className="text-slate-400 dark:text-slate-500 italic">{isEn ? 'No bio yet' : 'Chưa có giới thiệu bản thân'}</span>}
                </p>

                {/* Danh sách thông tin chi tiết */}
                <div className="space-y-3 pt-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                  <div className="flex items-center gap-3">
                    <MapPin className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isEn ? 'Lives in ' : 'Sống ở '}<strong>{activeUser.location || (isEn ? 'Not specified' : 'Chưa cập nhật')}</strong></span>
                  </div>

                  <div className="flex items-center gap-3">
                    <HomeIcon className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isEn ? 'From ' : 'Từ '}<strong>{activeUser.hometown || (isEn ? 'Not specified' : 'Chưa cập nhật')}</strong></span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Heart className="w-5 h-5 text-rose-500 shrink-0" />
                    <span>
                      {isEn ? 'Relationship: ' : 'Tình trạng: '}<strong>{activeUser.relationship || activeUser.relationship_status || (isEn ? 'Not specified' : 'Chưa cập nhật')}</strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Briefcase className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>
                      {activeUser.workplace ? (
                        <>
                          {activeUser.jobTitle || activeUser.job_title ? (
                            <><strong>{activeUser.jobTitle || activeUser.job_title}</strong> {isEn ? 'at ' : 'tại '}<strong>{activeUser.workplace}</strong></>
                          ) : (
                            <>{isEn ? 'Works at ' : 'Làm việc tại '}<strong>{activeUser.workplace}</strong></>
                          )}
                        </>
                      ) : activeUser.jobTitle || activeUser.job_title ? (
                        <><strong>{activeUser.jobTitle || activeUser.job_title}</strong></>
                      ) : (
                        <>{isEn ? 'Workplace: ' : 'Nơi làm việc: '}<strong className="text-slate-500 dark:text-slate-400 font-semibold">{isEn ? 'Not specified' : 'Chưa cập nhật'}</strong></>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Calendar className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>{isEn ? 'Joined ' : 'Tham gia từ '}{activeUser.joinedDate || (isEn ? 'October, 2026' : 'Tháng 10, 2026')}</span>
                  </div>

                  {/* Hiển thị Email theo quyền riêng tư */}
                  {((isOwnProfile && (activeUser.email || currentUser?.email)) || (!isOwnProfile && (activeUser.show_email || activeUser.settings?.show_email) && activeUser.email)) && (
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                      <div className="flex items-center gap-3 min-w-0">
                        <Mail className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span className="truncate">Email: <strong>{activeUser.email || currentUser?.email}</strong></span>
                      </div>
                      {isOwnProfile && (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border shrink-0 ${
                          (currentUser?.settings?.show_email ?? activeUser.settings?.show_email) 
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800' 
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}>
                          {(currentUser?.settings?.show_email ?? activeUser.settings?.show_email) ? t('privacy.public') : t('privacy.private')}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Hiển thị SĐT theo quyền riêng tư */}
                  {((isOwnProfile && (activeUser.phone || currentUser?.phone)) || (!isOwnProfile && (activeUser.show_phone || activeUser.settings?.show_phone) && activeUser.phone)) && (
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                      <div className="flex items-center gap-3 min-w-0">
                        <Phone className="w-5 h-5 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span className="truncate">{isEn ? 'Phone: ' : 'SĐT: '}<strong>{activeUser.phone || currentUser?.phone}</strong></span>
                      </div>
                      {isOwnProfile && (
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border shrink-0 ${
                          (currentUser?.settings?.show_phone ?? activeUser.settings?.show_phone) 
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800' 
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                        }`}>
                          {(currentUser?.settings?.show_phone ?? activeUser.settings?.show_phone) ? t('privacy.public') : t('privacy.private')}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Nút hành động */}
                {isOwnProfile && (
                  <div className="pt-2 space-y-2">
                    <button 
                      onClick={openEditProfileModal}
                      className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Edit details' : 'Chỉnh sửa chi tiết'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Box 2: Giáo dục */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{isEn ? 'Education' : 'Giáo dục'}</h2>
                  {isOwnProfile && (
                    <button 
                      onClick={openEditProfileModal}
                      className="p-1.5 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="flex items-start gap-3 pt-1">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700">
                    <GraduationCap className="w-6 h-6 text-slate-700 dark:text-slate-300" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">{activeUser.highSchool || activeUser.high_school || (isEn ? 'Not specified' : 'Chưa cập nhật')}</h4>
                    <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'High School' : 'Trường cấp 3'}</p>
                  </div>
                </div>

                <div className="flex items-start gap-3 pt-1">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center shrink-0 border border-blue-200 dark:border-blue-900/60">
                    <GraduationCap className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">{activeUser.education || (isEn ? 'Not specified' : 'Chưa cập nhật')}</h4>
                    <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'College / University' : 'Đại học / Chuyên ngành'}</p>
                  </div>
                </div>
                {isOwnProfile && (
                  <button
                    onClick={openEditProfileModal}
                    className="w-full mt-1 py-2 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-750 text-blue-600 dark:text-blue-400 text-xs font-bold rounded-xl border border-slate-200/60 dark:border-slate-700 hover:border-blue-200 dark:hover:border-blue-500 transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Update education info' : 'Cập nhật thông tin giáo dục'}</span>
                  </button>
                )}
              </div>

              {/* Box 3: Ảnh (Lấy từ bài viết thực tế trong DB) */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{isEn ? 'Photos' : 'Ảnh'}</h2>
                    <p className="text-xs text-slate-400 dark:text-slate-500">{displayPhotos.length} {isEn ? 'photos' : 'ảnh'}</p>
                  </div>
                  <button 
                    onClick={() => setActiveTab('photos')}
                    className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {isEn ? 'See all photos' : 'Xem tất cả ảnh'}
                  </button>
                </div>

                {displayPhotos.length > 0 ? (
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl overflow-hidden">
                    {displayPhotos.slice(0, 9).map((img, idx) => (
                      <div 
                        key={idx} 
                        onClick={() => setLightboxImage(img)}
                        className="aspect-square bg-slate-100 dark:bg-slate-800 overflow-hidden cursor-pointer group relative"
                      >
                        <img 
                          src={img} 
                          alt={`Photo ${idx}`} 
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                        />
                        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                          <Eye className="w-4 h-4" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-800/50 rounded-xl">
                    {isEn ? 'No photos yet' : 'Chưa có ảnh nào'}
                  </div>
                )}
              </div>

              {/* Box 4: Bạn bè (Lấy từ bảng friendships trong DB) */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{t('profile.friends')}</h2>
                    <p className="text-xs text-slate-400 dark:text-slate-500 font-medium">{activeUser.friendsCount ?? profileFriends.length} {t('profile.friends_count')}</p>
                  </div>
                  <button 
                    onClick={() => setActiveTab('friends')}
                    className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {isEn ? 'See all friends' : 'Xem tất cả bạn bè'}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  {profileFriends.length > 0 ? profileFriends.slice(0, 6).map((friend) => (
                    <div 
                      key={friend.id} 
                      onClick={() => onOpenUserProfile && onOpenUserProfile(friend)}
                      className="cursor-pointer group text-left"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shadow-2xs mb-1">
                        <img 
                          src={friend.avatar || friend.avatar_url} 
                          alt={friend.name} 
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-200"
                        />
                      </div>
                      <p className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {friend.name}
                      </p>
                    </div>
                  )) : (
                    <div className="col-span-3 py-4 text-center text-xs text-slate-400 dark:text-slate-500">{isEn ? 'No friends yet' : 'Chưa có bạn bè nào'}</div>
                  )}
                </div>
              </div>

            </div>


            {/* CỘT PHẢI (BẠN ĐANG NGHĨ GÌ? & BÀI VIẾT TỪ DB) */}
            <div className="lg:col-span-7 xl:col-span-8 space-y-4">
              


              {/* Ô đăng bài viết trực tiếp trên trang cá nhân của chính mình */}
              {isOwnProfile && (
                <div className="mb-4">
                  <CreatePostCard
                    currentUser={currentUser}
                    onAddPost={(newPost, cooldown) => {
                      if (newPost) {
                        setProfilePosts(prev => prev ? [newPost, ...prev] : [newPost]);
                        onAddPost && onAddPost(newPost, cooldown);
                      }
                    }}
                    onRequireAuth={onRequireAuth}
                    onRequireLogin={onRequireAuth}
                    onOpenLiveStream={onOpenLiveStream}
                  />
                </div>
              )}

              {/* Box 2: Header "Bài viết" & Chuyển đổi Danh sách / Lưới */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                    {isEn ? 'Posts' : 'Bài viết'} ({filteredUserPosts.length})
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 mr-0.5" />
                    {[
                      { id: 'all', label: isEn ? 'All' : 'Tất cả' },
                      { id: 'pinned', label: isEn ? `Pinned (${pinnedPostsCount})` : `Đã ghim (${pinnedPostsCount})` },
                      { id: 'with_image', label: isEn ? 'With photo' : 'Có ảnh' },
                      { id: 'text_only', label: isEn ? 'Text only' : 'Chỉ chữ' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPostFilter(opt.id)}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-lg transition cursor-pointer ${
                          postFilter === opt.id
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center border-t border-slate-100 dark:border-slate-800 pt-2 text-xs font-bold text-slate-600 dark:text-slate-400">
                  <button
                    onClick={() => setViewMode('list')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 border-b-2 transition cursor-pointer ${
                      viewMode === 'list' 
                        ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                        : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <List className="w-4 h-4" />
                    <span>{isEn ? 'List view' : 'Chế độ xem danh sách'}</span>
                  </button>

                  <button
                    onClick={() => setViewMode('grid')}
                    className={`flex-1 flex items-center justify-center gap-2 py-2 border-b-2 transition cursor-pointer ${
                      viewMode === 'grid' 
                        ? 'border-blue-600 text-blue-600 dark:text-blue-400 font-extrabold' 
                        : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Grid3X3 className="w-4 h-4" />
                    <span>{isEn ? 'Grid view' : 'Chế độ xem lưới'}</span>
                  </button>
                </div>
              </div>

              {/* Box 3: DANH SÁCH BÀI VIẾT THỰC TẾ TỪ DATABASE */}
              {isLoadingPosts ? (
                <div className="space-y-4">
                  {[1, 2].map(i => (
                    <div key={i} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 animate-pulse" />
                        <div className="space-y-2">
                          <div className="h-3 w-32 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                          <div className="h-2 w-20 bg-slate-100 dark:bg-slate-850 rounded animate-pulse" />
                        </div>
                      </div>
                      <div className="h-3 w-full bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                      <div className="h-48 w-full bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : viewMode === 'list' ? (
                <div className="space-y-4">
                  {filteredUserPosts.length > 0 ? (
                    filteredUserPosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        currentUser={currentUser}
                        onToggleLike={onToggleLike}
                        onAddComment={handleProfileAddComment}
                        onOpenReportModal={onOpenReportModal}
                        onOpenAppealModal={onOpenAppealModal}
                        onRequireAuth={onRequireAuth}
                        onRequireLogin={onRequireAuth}
                        onOpenProfile={onOpenUserProfile}
                        onEditPost={onEditPost}
                        onUpdatePost={handleProfilePostUpdate}
                        onDeletePost={onDeletePost}
                        onSharePost={onSharePost}
                        onToggleSave={handleToggleSavePost}
                        onTogglePin={handleTogglePinPost}
                        showPinnedBadge={true}
                        allPosts={posts}
                      />
                    ))
                  ) : (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500">
                      <p className="text-sm font-semibold">
                        {postFilter === 'all'
                          ? (isEn ? 'No posts yet.' : 'Chưa có bài viết nào.')
                          : (isEn ? 'No posts match the selected filter.' : 'Không có bài viết nào khớp với bộ lọc.')}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                /* Chế độ xem lưới chia theo từng tháng */
                filteredUserPosts.length > 0 ? (
                  <div className="space-y-4">
                    {groupProfilePostsByMonth(filteredUserPosts, isEn).map((monthGroup) => (
                      <section
                        key={monthGroup.key}
                        className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3.5"
                      >
                        <div className="flex items-center justify-between">
                          <h4 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-100">
                            {monthGroup.label}
                          </h4>
                          <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                            {monthGroup.posts.length} {isEn ? 'posts' : 'bài viết'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                          {monthGroup.posts.map((post) => {
                            const isPostAuthor = Boolean(currentUser?.id && String(currentUser.id) === String(post.author_id || post.author?.id));
                            const imgStatus = post.imageModeration?.status || post.image_moderation_status;
                            const isSensitiveHidden = shouldHideContentForViewer({
                              isAuthor: isPostAuthor,
                              status: imgStatus,
                              isSensitive: ['sensitive', 'rejected_hold', 'rejected_admin', 'pending_review', 'appeal_pending'].includes(imgStatus),
                            });
                            const isPinnedItem = isEffectivelyPinnedProfilePost(post);

                            return (
                              <article
                                key={post.id}
                                onClick={() => (post.image || post.image_url) && setLightboxImage(post.image || post.image_url)}
                                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200/90 dark:border-slate-800 overflow-hidden shadow-2xs hover:shadow-md transition cursor-pointer group flex flex-col"
                              >
                                {post.image || post.image_url ? (
                                  <div className="aspect-[4/3] overflow-hidden bg-slate-100 dark:bg-slate-800 relative">
                                    {isSensitiveHidden && (
                                      <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-slate-900/60 text-center text-white">
                                        <span className="text-xs font-semibold">{isEn ? 'Sensitive content' : 'Nội dung nhạy cảm'}</span>
                                        <span className="rounded bg-white/20 px-3 py-1 text-[10px] font-semibold">{isEn ? 'View' : 'Xem'}</span>
                                      </div>
                                    )}
                                    {isPinnedItem && (
                                      <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-amber-500/95 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                                        <Pin className="w-2.5 h-2.5" />
                                        {isEn ? 'Pinned' : 'Đã ghim'}
                                      </span>
                                    )}
                                    <img
                                      src={post.image || post.image_url}
                                      alt="Thumb"
                                      className={`w-full h-full object-cover group-hover:scale-105 transition duration-200 ${isSensitiveHidden ? 'blur-xl scale-105' : ''}`}
                                    />
                                  </div>
                                ) : (
                                  <div className="p-4 aspect-[4/3] flex flex-col items-center justify-center text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-850 italic text-center relative">
                                    {isPinnedItem && (
                                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-amber-500/95 px-2 py-0.5 text-[10px] font-bold text-white not-italic shadow-sm">
                                        <Pin className="w-2.5 h-2.5" />
                                        {isEn ? 'Pinned' : 'Đã ghim'}
                                      </span>
                                    )}
                                    <span className="line-clamp-4">"{(post.content || '').slice(0, 120)}"</span>
                                  </div>
                                )}

                                {isPostAuthor && imgStatus === 'sensitive' && (
                                  <div className="px-2.5 py-1.5 border-t border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/40 text-[10px] leading-snug text-amber-900 dark:text-amber-200">
                                    {post.imageModeration?.noticeText || getModerationNoticeText('post', 'sensitive')}
                                  </div>
                                )}

                                <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2.5 mt-auto bg-white dark:bg-slate-900">
                                  <img
                                    src={post.author?.avatar || activeUser.avatar || activeUser.avatar_url || DEFAULT_AVATAR}
                                    alt={post.author?.name || activeUser.name || 'Avatar'}
                                    onError={(e) => { e.currentTarget.src = DEFAULT_AVATAR; }}
                                    className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 line-clamp-2 leading-snug">
                                      {post.content || (post.image || post.image_url ? (isEn ? 'Shared a photo' : 'Đã chia sẻ một ảnh') : '')}
                                    </p>
                                    <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                                      <span className="truncate">{formatGridPostDate(post, isEn)}</span>
                                      <span>·</span>
                                      {post.privacy === 'only_me' || post.privacy === 'private' ? (
                                        <Lock className="w-3 h-3 shrink-0" />
                                      ) : post.privacy === 'friends' ? (
                                        <Users className="w-3 h-3 shrink-0" />
                                      ) : (
                                        <Globe className="w-3 h-3 shrink-0" />
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500">
                    <p className="text-sm font-semibold">
                      {postFilter === 'all'
                        ? (isEn ? 'No posts yet.' : 'Chưa có bài viết nào.')
                        : (isEn ? 'No posts match the selected filter.' : 'Không có bài viết nào khớp với bộ lọc.')}
                    </p>
                  </div>
                )
              )}

            </div>

          </div>
        )}

        {/* ── TAB 2: GIỚI THIỆU (ABOUT VIEW CHUẨN FACEBOOK) ────────── */}
        {activeTab === 'about' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12 min-h-[500px]">
              
              {/* Menu danh mục Giới thiệu bên trái */}
              <div className="md:col-span-4 border-r border-slate-100 dark:border-slate-800 p-4 space-y-1 bg-slate-50/50 dark:bg-slate-950/40">
                <h3 className="text-lg font-black text-slate-900 dark:text-slate-100 px-3 py-2">{t('profile.tab_about')}</h3>
                
                {[
                  { id: 'overview', label: isEn ? 'Overview' : 'Tổng quan' },
                  { id: 'work_edu', label: isEn ? 'Work and education' : 'Công việc và học vấn' },
                  { id: 'places', label: isEn ? 'Places lived' : 'Nơi từng sống' },
                  { id: 'contact', label: isEn ? 'Contact and basic info' : 'Thông tin liên hệ và cơ bản' },
                  { id: 'family', label: isEn ? 'Family and relationships' : 'Gia đình và các mối quan hệ' },
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setAboutSubTab(item.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer flex items-center justify-between ${
                      aboutSubTab === item.id
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 font-extrabold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>

              {/* Chi tiết nội dung Giới thiệu bên phải */}
              <div className="md:col-span-8 p-6 space-y-6">
                
                {/* 1. Tổng quan */}
                {aboutSubTab === 'overview' && (
                  <div className="space-y-5 animate-fade-in">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                      <h4 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'Information Overview' : 'Tổng quan thông tin'}</h4>
                      {isOwnProfile && (
                        <button 
                          onClick={openEditProfileModal}
                          className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Edit' : 'Chỉnh sửa'}</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div className="flex items-start gap-3">
                        <Briefcase className="w-5 h-5 text-slate-500 dark:text-slate-400 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {activeUser.workplace ? (
                              <>{isEn ? 'Works at ' : 'Làm việc tại '}<strong>{activeUser.workplace}</strong></>
                            ) : (
                              isEn ? 'Workplace not specified' : 'Chưa cập nhật nơi làm việc'
                            )}
                          </p>
                          {(activeUser.jobTitle || activeUser.job_title) ? (
                            <p className="text-xs text-slate-500 dark:text-slate-400">{activeUser.jobTitle || activeUser.job_title}</p>
                          ) : (
                            <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'Workplace & Role' : 'Nơi làm việc / Nghề nghiệp'}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <GraduationCap className="w-5 h-5 text-slate-500 dark:text-slate-400 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {activeUser.education ? <>{isEn ? 'Studied at ' : 'Từng học tại '}<strong>{activeUser.education}</strong></> : (isEn ? 'University not specified' : 'Chưa cập nhật trường đại học')}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'College / University' : 'Đại học / Chuyên ngành'}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <GraduationCap className="w-5 h-5 text-slate-500 dark:text-slate-400 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {activeUser.highSchool || activeUser.high_school ? <>{isEn ? 'Studied at ' : 'Từng học tại '}<strong>{activeUser.highSchool || activeUser.high_school}</strong></> : (isEn ? 'High school not specified' : 'Chưa cập nhật trường cấp 3')}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'High School' : 'Trường THPT'}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <MapPin className="w-5 h-5 text-slate-500 dark:text-slate-400 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {activeUser.location ? <>{isEn ? 'Lives in ' : 'Sống tại '}<strong>{activeUser.location}</strong></> : (isEn ? 'Location not specified' : 'Chưa cập nhật nơi ở')}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'Current City' : 'Nơi ở hiện tại'}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <HomeIcon className="w-5 h-5 text-slate-500 dark:text-slate-400 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {activeUser.hometown ? <>{isEn ? 'From ' : 'Đến từ '}<strong>{activeUser.hometown}</strong></> : (isEn ? 'Hometown not specified' : 'Chưa cập nhật quê quán')}
                          </p>
                          <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'Hometown' : 'Quê quán'}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3">
                        <Heart className="w-5 h-5 text-rose-500 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                            {isEn ? 'Relationship status: ' : 'Tình trạng mối quan hệ: '}<strong>{activeUser.relationship || activeUser.relationship_status || (isEn ? 'Not specified' : 'Chưa cập nhật')}</strong>
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 2. Công việc và học vấn */}
                {aboutSubTab === 'work_edu' && (
                  <div className="space-y-5 animate-fade-in">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                      <h4 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'Work and Education' : 'Công việc và học vấn'}</h4>
                      {isOwnProfile && (
                        <button 
                          onClick={openEditProfileModal}
                          className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Edit' : 'Chỉnh sửa'}</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl space-y-1 border border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{isEn ? 'Workplace' : 'Nơi làm việc'}</span>
                        <h5 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                          {activeUser.workplace || (isEn ? 'Not specified' : 'Chưa cập nhật')}
                        </h5>
                        {(activeUser.jobTitle || activeUser.job_title) ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">{activeUser.jobTitle || activeUser.job_title}</p>
                        ) : (
                          <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'Job title / role not specified' : 'Chưa cập nhật chức vụ / nghề nghiệp'}</p>
                        )}
                      </div>

                      <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl space-y-1 border border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{isEn ? 'College / University' : 'Đại học'}</span>
                        <h5 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{activeUser.education || (isEn ? 'Not specified' : 'Chưa cập nhật')}</h5>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{isEn ? 'College / University & Major' : 'Trường đại học / Chuyên ngành'}</p>
                      </div>

                      <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl space-y-1 border border-slate-100 dark:border-slate-800">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{isEn ? 'High School' : 'Trường THPT'}</span>
                        <h5 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{activeUser.highSchool || activeUser.high_school || (isEn ? 'Not specified' : 'Chưa cập nhật')}</h5>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. Nơi từng sống */}
                {aboutSubTab === 'places' && (
                  <div className="space-y-5 animate-fade-in">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                      <h4 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'Places Lived' : 'Nơi từng sống'}</h4>
                      {isOwnProfile && (
                        <button 
                          onClick={openEditProfileModal}
                          className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Edit' : 'Chỉnh sửa'}</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-4">
                      <div className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                        <MapPin className="w-6 h-6 text-blue-600 dark:text-blue-400 mt-1" />
                        <div>
                          <h5 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{activeUser.location || (isEn ? 'Not specified' : 'Chưa cập nhật')}</h5>
                          <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'Current City' : 'Thành phố hiện tại'}</p>
                        </div>
                      </div>

                      <div className="flex items-start gap-3 p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                        <HomeIcon className="w-6 h-6 text-blue-600 dark:text-blue-400 mt-1" />
                        <div>
                          <h5 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{activeUser.hometown || (isEn ? 'Not specified' : 'Chưa cập nhật')}</h5>
                          <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'Hometown' : 'Quê quán'}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. Thông tin liên hệ và cơ bản */}
                {aboutSubTab === 'contact' && (
                  <div className="space-y-5 animate-fade-in">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                      <h4 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'Contact & Basic Info' : 'Thông tin liên hệ & Cơ bản'}</h4>
                    </div>

                    <div className="space-y-3.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                      <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">{isEn ? 'Username' : 'Tên người dùng'}</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">@{activeUser.username}</span>
                      </div>

                      <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">Email</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {isOwnProfile
                            ? (activeUser.email || currentUser?.email || (isEn ? 'Not specified' : 'Chưa cập nhật'))
                            : ((activeUser.show_email || activeUser.settings?.show_email) && activeUser.email
                                ? activeUser.email
                                : (isEn ? 'Hidden for privacy' : 'Đã ẩn theo cài đặt riêng tư'))}
                        </span>
                      </div>

                      {(isOwnProfile ? (activeUser.phone || currentUser?.phone) : ((activeUser.show_phone || activeUser.settings?.show_phone) && activeUser.phone)) && (
                        <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">{isEn ? 'Phone number' : 'Số điện thoại'}</span>
                          <span className="font-bold text-slate-900 dark:text-slate-100 font-mono">
                            {isOwnProfile ? (activeUser.phone || currentUser?.phone) : activeUser.phone}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                        <span className="font-semibold text-slate-500 dark:text-slate-400">{isEn ? 'Joined WINGS' : 'Ngày tham gia hệ thống'}</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">{activeUser.joinedDate || (isEn ? 'October, 2026' : 'Tháng 10, 2026')}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 5. Gia đình và các mối quan hệ */}
                {aboutSubTab === 'family' && (
                  <div className="space-y-5 animate-fade-in">
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                      <h4 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'Relationships' : 'Mối quan hệ'}</h4>
                      {isOwnProfile && (
                        <button 
                          onClick={openEditProfileModal}
                          className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{isEn ? 'Edit' : 'Chỉnh sửa'}</span>
                        </button>
                      )}
                    </div>

                    <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center gap-4">
                      <div className="w-12 h-12 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-500 flex items-center justify-center">
                        <Heart className="w-6 h-6" />
                      </div>
                      <div>
                        <h5 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">{activeUser.relationship || activeUser.relationship_status || (isEn ? 'Not specified' : 'Chưa cập nhật')}</h5>
                        <p className="text-xs text-slate-400 dark:text-slate-500">{isEn ? 'Relationship status' : 'Tình trạng mối quan hệ'}</p>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            </div>
          </div>
        )}

        {/* ── TAB 3: BẠN BÈ (FRIENDS VIEW TỪ DATABASE) ─────────────── */}
        {activeTab === 'friends' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 sm:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">{t('profile.friends')}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {profileFriends.length} {isEn ? 'friends in database' : 'người bạn trong cơ sở dữ liệu'}
                </p>
              </div>

              {/* Ô tìm kiếm bạn bè */}
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={friendsSearchQuery}
                  onChange={(e) => setFriendsSearchQuery(e.target.value)}
                  placeholder={isEn ? "Search friends..." : "Tìm kiếm bạn bè..."}
                  className="w-full pl-9 pr-3.5 py-2 text-xs bg-slate-100 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-850 border border-transparent focus:border-blue-400 dark:focus:border-blue-500 rounded-xl outline-none transition text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500"
                />
              </div>
            </div>

            {/* Lưới danh sách bạn bè */}
            {filteredFriends.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredFriends.map((friend) => (
                  <div 
                    key={friend.id} 
                    className="p-3.5 bg-slate-50 dark:bg-slate-850 hover:bg-slate-100/70 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-755 rounded-2xl flex items-center justify-between gap-3 transition group"
                  >
                    <div 
                      onClick={() => onOpenUserProfile && onOpenUserProfile(friend)}
                      className="flex items-center gap-3 cursor-pointer min-w-0"
                    >
                      <img 
                        src={friend.avatar || friend.avatar_url || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150"} 
                        alt={friend.name} 
                        className="w-14 h-14 rounded-2xl object-cover ring-2 ring-white dark:ring-slate-800 shrink-0 shadow-2xs"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                            {friend.name}
                          </h4>
                          {(friend.isVerified || friend.is_verified) && (
                            <VerifiedBadge size="xs" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">@{friend.username}</p>
                        {friend.bio && (
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">{friend.bio}</p>
                        )}
                      </div>
                    </div>

                    {/* Nút hành động với bạn bè */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onOpenChat && onOpenChat(friend)}
                        title={isEn ? "Message" : "Nhắn tin"}
                        className="p-2 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-600 dark:hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white dark:hover:text-white rounded-xl transition cursor-pointer"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onOpenUserProfile && onOpenUserProfile(friend)}
                        title={isEn ? "View profile" : "Xem trang cá nhân"}
                        className="p-2 bg-slate-200 dark:bg-slate-750 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl transition cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400 dark:text-slate-500 space-y-2">
                <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-semibold">
                  {friendsSearchQuery 
                    ? (isEn ? "No matching friends found" : "Không tìm thấy người bạn nào phù hợp") 
                    : (isEn ? "No friends in the list yet" : "Chưa có bạn bè nào trong danh sách")}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ── TAB 4: ẢNH (PHOTOS VIEW TỪ BÀI VIẾT DATABASE) ────────── */}
        {activeTab === 'photos' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-slate-100">
                  {isOwnProfile
                    ? (isEn ? 'Your Photos' : 'Ảnh của bạn')
                    : (isEn ? `${activeUser.name || activeUser.full_name || 'User'}'s Photos` : `Ảnh của ${activeUser.name || activeUser.full_name || 'người dùng'}`)}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{isEn ? 'All photos uploaded from posts stored in the database' : 'Toàn bộ ảnh được tải lên từ các bài viết trong cơ sở dữ liệu'}</p>
              </div>
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-xl">
                {displayPhotos.length} {isEn ? 'photos' : 'ảnh'}
              </span>
            </div>

            {/* Lưới ảnh */}
            {displayPhotos.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {displayPhotos.map((img, idx) => (
                  <div 
                    key={idx}
                    onClick={() => setLightboxImage(img)}
                    className="aspect-square rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800 cursor-pointer group relative shadow-2xs"
                  >
                    <img 
                      src={img} 
                      alt={`Photo gallery ${idx}`} 
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                    <div className="absolute inset-0 bg-slate-900/30 opacity-0 group-hover:opacity-100 transition duration-200 flex items-center justify-center text-white">
                      <Eye className="w-6 h-6 drop-shadow-md" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400 dark:text-slate-500 space-y-2">
                <ImageIcon className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-semibold">{isEn ? 'No photos yet' : 'Chưa có ảnh nào'}</p>
              </div>
            )}
          </div>
        )}

        {/* ── TAB 5: REELS (THƯỚC PHIM NGẮN) ───────────────────────── */}
        {activeTab === 'reels' && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-10 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
              <Video className="w-7 h-7" />
            </div>
            <h3 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'No Reels available yet' : 'Chưa có thước phim Reels nào'}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {isEn ? 'Videos and short reels you share will appear here for your friends to watch.' : 'Các video và thước phim ngắn bạn chia sẻ sẽ xuất hiện ở đây để bạn bè cùng theo dõi.'}
            </p>
          </div>
        )}

        {/* ── TAB 6: ĐÃ LƯU (BÀI VIẾT ĐÃ LƯU) ───────────────────────── */}
        {activeTab === 'saved' && isOwnProfile && (
          <div className="max-w-2xl mx-auto space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 sm:p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Bookmark className="w-5 h-5 fill-current" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{isEn ? 'Saved Posts' : 'Bài viết đã lưu'}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{isEn ? 'Only you can see your saved posts' : 'Chỉ bạn mới có thể nhìn thấy danh sách bài viết đã lưu'}</p>
                </div>
              </div>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full">
                {savedPosts.length} {isEn ? 'posts' : 'bài viết'}
              </span>
            </div>

            {isLoadingSaved ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800">
                <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-2" />
                <p className="text-xs text-slate-500 dark:text-slate-400">{isEn ? 'Loading saved posts...' : 'Đang tải các bài viết đã lưu...'}</p>
              </div>
            ) : savedPosts.length > 0 ? (
              <div className="space-y-4">
                {savedPosts.map((post) => (
                  post.isGroupPost ? (
                    <GroupPostCard
                      key={`group-${post.groupId}-${post.id}`}
                      post={post}
                      currentUser={currentUser}
                      canInteract={Boolean(post.canInteract)}
                      onRequireAuth={onRequireAuth}
                      onOpenProfile={onOpenUserProfile}
                      onToggleSave={(postId, nextSaved) => {
                        if (!nextSaved) {
                          setSavedPosts((prev) => prev.filter((item) => !(item.isGroupPost && String(item.id) === String(postId))));
                        }
                      }}
                      onPostDeleted={(postId) => {
                        setSavedPosts((prev) => prev.filter((item) => !(item.isGroupPost && String(item.id) === String(postId))));
                      }}
                      showGroup
                    />
                  ) : (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUser={currentUser}
                      onToggleLike={onToggleLike}
                      onAddComment={handleProfileAddComment}
                      onOpenReportModal={onOpenReportModal}
                      onOpenAppealModal={onOpenAppealModal}
                      onRequireAuth={onRequireAuth}
                      onRequireLogin={onRequireAuth}
                      onOpenProfile={onOpenUserProfile}
                      onEditPost={onEditPost}
                      onUpdatePost={handleProfilePostUpdate}
                      onDeletePost={onDeletePost}
                      onSharePost={onSharePost}
                      onToggleSave={handleToggleSavePost}
                      allPosts={posts}
                    />
                  )
                ))}
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-12 text-center space-y-3">
                <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                  <Bookmark className="w-7 h-7" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'No saved posts yet' : 'Chưa có bài viết nào được lưu'}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {isEn ? 'Click the bookmark icon at the bottom right of any post to save it and review it here.' : 'Nhấn vào biểu tượng lưu ở góc dưới bên phải bất kỳ bài viết nào để lưu lại và xem lại tại đây.'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ── TAB 7: KHO LƯU TRỮ TIN (STORY ARCHIVE) ───────────────── */}
        {activeTab === 'story_archive' && isOwnProfile && (
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Archive className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">{isEn ? 'Story Archive' : 'Kho lưu trữ tin'}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{isEn ? 'Only you can see your archived stories. Expired stories (after 24 hours) are preserved safely here.' : 'Chỉ bạn mới có thể xem kho lưu trữ tin của mình. Các tin sau 24 giờ sẽ tự động được lưu trữ an toàn tại đây.'}</p>
                </div>
              </div>
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-3 py-1 rounded-full self-start sm:self-auto shrink-0">
                {storyArchive.length} {isEn ? 'stories' : 'tin'}
              </span>
            </div>

            {isLoadingStoryArchive ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800">
                <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-2" />
                <p className="text-xs text-slate-500 dark:text-slate-400">{isEn ? 'Loading archived stories...' : 'Đang tải kho lưu trữ tin...'}</p>
              </div>
            ) : storyArchive.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
                {storyArchive.map((story) => {
                  const isExpired = story.expires_at ? new Date(story.expires_at) <= new Date() : false;
                  const bgStyle = typeof story.background_style === 'string'
                    ? (() => { try { return JSON.parse(story.background_style); } catch { return {}; } })()
                    : (story.background_style || {});
                  const isMedia = Boolean(story.media_url);
                  const isVideo = story.story_type === 'video' || (story.media_url && story.media_url.match(/\.(mp4|webm|mov)(\?.*)?$/i));

                  return (
                    <div
                      key={story.id}
                      onClick={() => {
                        if (onOpenStoryViewer) {
                          onOpenStoryViewer({
                            tray: {
                              author: {
                                id: activeUser.id,
                                name: activeUser.name || activeUser.full_name,
                                username: activeUser.username,
                                avatar: activeUser.avatar || activeUser.avatar_url || DEFAULT_AVATAR
                              },
                              stories: [story]
                            },
                            storyId: String(story.id),
                            userId: activeUser.id
                          });
                        }
                      }}
                      className="group relative aspect-[9/16] rounded-2xl overflow-hidden cursor-pointer bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm hover:shadow-md transition-all duration-300 hover:scale-[1.02] flex flex-col justify-between p-3"
                    >
                      {/* Background Media / Color */}
                      <div className="absolute inset-0 z-0">
                        {isMedia ? (
                          isVideo ? (
                            <video
                              src={story.media_url}
                              className="w-full h-full object-cover"
                              muted
                              playsInline
                              preload="metadata"
                            />
                          ) : (
                            <img
                              src={story.media_url}
                              alt="Story"
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                            />
                          )
                        ) : (
                          <div 
                            className="w-full h-full flex items-center justify-center p-3 text-center"
                            style={{
                              background: bgStyle.background || bgStyle.gradient || 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
                              color: bgStyle.color || '#fff'
                            }}
                          >
                            <p className="text-xs sm:text-sm font-bold line-clamp-4 leading-relaxed select-none">
                              {story.text_content || 'Tin văn bản'}
                            </p>
                          </div>
                        )}
                        {/* Gradient bóng mờ cho text dễ đọc */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/40 group-hover:from-black/70 transition" />
                      </div>

                      {/* Header Card: Tag trạng thái (Đang hiển thị / Đã lưu trữ) */}
                      <div className="relative z-10 flex items-center justify-between">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full backdrop-blur-md shadow-xs ${
                          isExpired 
                            ? 'bg-black/50 text-slate-300 border border-white/10' 
                            : 'bg-emerald-500/80 text-white'
                        }`}>
                          {isExpired ? (isEn ? 'Expired' : 'Đã lưu trữ') : (isEn ? 'Active' : 'Đang phát')}
                        </span>

                        <div className="w-6 h-6 rounded-full bg-black/40 backdrop-blur-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                          <Play className="w-3 h-3 text-white fill-white ml-0.5" />
                        </div>
                      </div>

                      {/* Footer Card: Thời gian và thống kê */}
                      <div className="relative z-10 text-white space-y-1">
                        <div className="flex items-center gap-1 text-[11px] font-medium text-white/90">
                          <Clock className="w-3 h-3 text-white/70 shrink-0" />
                          <span className="truncate">{formatRelativeTime(story.created_at || story.createdAt, isEn)}</span>
                        </div>
                        <div className="flex items-center gap-3 text-[10px] text-white/80 pt-0.5">
                          <span className="flex items-center gap-1">
                            <Eye className="w-3 h-3" />
                            {story.views_count || 0}
                          </span>
                          <span className="flex items-center gap-1">
                            <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                            {story.reactions_count || 0}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-12 text-center space-y-3">
                <div className="w-14 h-14 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                  <Archive className="w-7 h-7" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-slate-100">{isEn ? 'No archived stories yet' : 'Chưa có tin nào trong kho lưu trữ'}</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  {isEn ? 'Stories you post will automatically be preserved here after they expire in 24 hours.' : 'Các tin (story) bạn đăng tải sẽ tự động được lưu trữ tại đây sau khi hết hạn 24 giờ.'}
                </p>
              </div>
            )}
          </div>
        )}

      </div>

      {/* ================= MODAL CHỈNH SỬA TRANG CÁ NHÂN ================= */}
      <EditProfileModal
        isOpen={isEditProfileOpen && isOwnProfile}
        onClose={() => {
          setSaveProfileError('');
          setIsEditProfileOpen(false);
        }}
        initialData={activeUser}
        onSave={handleSaveProfileModal}
        isSaving={isSavingProfile}
        successMsg={saveSuccessMsg}
        saveError={saveProfileError}
      />

      {/* ================= POPUP LỰA CHỌN KHI NHẤN AVATAR CÓ STORY ĐÃ XEM ================= */}
      {showAvatarMenu && (
        <div 
          onClick={() => setShowAvatarMenu(false)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 animate-scale-up"
          >
            <div className="text-center pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-white text-base">
                Tùy chọn ảnh đại diện
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeUser.name || activeUser.full_name}
              </p>
            </div>

            <div className="space-y-2">
              {/* Lựa chọn 1: Xem story */}
              <button
                type="button"
                onClick={() => {
                  setShowAvatarMenu(false);
                  if (onOpenStoryViewer && profileStoryInfo?.tray) {
                    onOpenStoryViewer({ tray: profileStoryInfo.tray, userId: targetUserId });
                  }
                }}
                className="w-full flex items-center gap-3.5 p-3 rounded-2xl hover:bg-blue-50 dark:hover:bg-slate-800 transition cursor-pointer text-left group"
              >
                <div className="w-11 h-11 rounded-full p-[2px] bg-slate-300 group-hover:bg-blue-500 transition shrink-0 flex items-center justify-center">
                  <div className="w-full h-full rounded-full bg-white dark:bg-slate-900 flex items-center justify-center">
                    <Clock className="w-5 h-5 text-slate-600 dark:text-slate-300 group-hover:text-blue-600 transition" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800 dark:text-white group-hover:text-blue-600 transition">
                    {isEn ? 'View story' : 'Xem tin'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {isEn ? 'Review stories posted by this user' : 'Xem lại tin đã đăng của người dùng này'}
                  </p>
                </div>
              </button>

              {/* Lựa chọn 2: Xem ảnh đại diện */}
              <button
                type="button"
                onClick={() => {
                  setShowAvatarMenu(false);
                  setLightboxImage(activeUser.avatar || activeUser.avatar_url || DEFAULT_AVATAR);
                }}
                className="w-full flex items-center gap-3.5 p-3 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer text-left group"
              >
                <div className="w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 group-hover:bg-slate-200 transition shrink-0 flex items-center justify-center text-slate-600 dark:text-slate-300">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-800 dark:text-white group-hover:text-slate-900 transition">
                    {isEn ? 'View profile picture' : 'Xem ảnh đại diện'}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {isEn ? 'View full size profile picture' : 'Xem ảnh đại diện kích thước đầy đủ'}
                  </p>
                </div>
              </button>

              {/* Lựa chọn 3: Xóa ảnh đại diện quay về mặc định (chỉ dành cho chủ tài khoản) */}
              {isOwnProfile && activeUser?.avatar && activeUser.avatar !== DEFAULT_AVATAR && (
                <button
                  type="button"
                  onClick={async () => {
                    setShowAvatarMenu(false);
                    try {
                      await handleSaveProfileModal({ avatar_url: DEFAULT_AVATAR });
                      setFriendActionToast(isEn ? '✓ Reset profile picture to default!' : '✓ Đã đặt lại ảnh đại diện mặc định thành công!');
                      setTimeout(() => setFriendActionToast(''), 3000);
                    } catch (e) {
                      setFriendActionToast(e.message);
                      setTimeout(() => setFriendActionToast(''), 3000);
                    }
                  }}
                  className="w-full flex items-center gap-3.5 p-3 rounded-2xl hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer text-left group"
                >
                  <div className="w-11 h-11 rounded-full bg-rose-50 dark:bg-rose-950/50 group-hover:bg-rose-100 transition shrink-0 flex items-center justify-center text-rose-600">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-rose-600 transition">
                      {isEn ? 'Remove profile picture' : 'Xóa ảnh đại diện'}
                    </p>
                    <p className="text-xs text-slate-500 truncate">
                      {isEn ? 'Revert to default system avatar' : 'Quay về ảnh đại diện mặc định của hệ thống'}
                    </p>
                  </div>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAvatarMenu(false)}
              className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              {isEn ? 'Close' : 'Đóng'}
            </button>
          </div>
        </div>
      )}

      {/* ================= MODAL XEM ẢNH PHÓNG TO (LIGHTBOX) ================= */}
      {lightboxImage && (
        <div 
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
        >
          <button 
            onClick={() => setLightboxImage(null)}
            className="absolute top-5 right-5 p-2 rounded-full bg-white/20 hover:bg-white/40 text-white transition cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img 
            src={lightboxImage} 
            alt="Full Preview"
            onClick={(e) => e.stopPropagation()} 
            className="max-h-[88vh] max-w-[92vw] object-contain rounded-2xl shadow-2xl"
          />
        </div>
      )}

      {/* ================= MODAL CHIA SẺ BÀI VIẾT ================= */}
      {sharingPost && (
        <SharePostModal
          post={sharingPost}
          currentUser={currentUser}
          onConfirm={handleConfirmShare}
          onClose={() => setSharingPost(null)}
        />
      )}

      {/* ================= MODAL XEM BÀI VIẾT GỐC ================= */}
      {viewingOriginalPost && (
        <OriginalPostModal
          post={viewingOriginalPost}
          isOpen={Boolean(viewingOriginalPost)}
          onClose={() => setViewingOriginalPost(null)}
          currentUser={currentUser}
          onOpenProfile={onOpenUserProfile}
          onOpenLightbox={setLightboxImage}
          onRequireAuth={onRequireAuth}
          allPosts={[...(profilePosts || []), ...(posts || [])]}
        />
      )}

    </div>
  );
}
