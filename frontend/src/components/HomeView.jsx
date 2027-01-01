import { useState, useEffect, useRef } from 'react';
import {
  TrendingUp, UserPlus, Users, MessageCircle,
  ShieldCheck, Sparkles, LayoutDashboard, User, Search, X, RefreshCw,
  Radio, Eye, Bookmark
} from 'lucide-react';
import CreatePostCard from './CreatePostCard';
import PostCard from './PostCard';
import InlineNotice from './InlineNotice';
import StoryBar from './StoryBar';
import CreateStoryModal from './CreateStoryModal';
import StoryViewerModal from './StoryViewerModal';
import GroupPostCard from './GroupPostCard';
import { fetchCommunityGroupFeed, fetchStories, fetchTrendingHashtags } from '../api/client';
import { friendService } from '../services/friendService';
import { DEFAULT_AVATAR } from '../constants/defaults';
import { countVisiblePosts, isDeletedNoticePost, isHardHiddenPost } from '../utils/noticeLogic';
import { selectHotPostIdsSnapshot, rankAndInterleaveFeed } from '../utils/homeFeedOrder';
import { useTranslation } from '../utils/i18n';

export default function HomeView({
  currentUser,
  posts,
  onAddPost,
  onToggleLike,
  onAddComment,
  onOpenReportModal,
  onOpenAppealModal,
  onRequireLogin,
  feedWarning,
  setActiveTab,
  onOpenAiLab,
  onRequireAuth,
  onOpenAuthModal,
  onOpenProfile,
  onEditPost,
  onDeletePost,
  openPostMenuId,
  onTogglePostMenu,
  onClosePostMenu,
  onDismissNotice,
  searchQuery = '',
  onClearSearch,
  onSelectHashtag,
  onSharePost,
  focusedPostTarget = null,
  isLoadingPosts = false,
  onRefreshFeed,
  refreshKey = 0,
  activeStreams = [],
  onWatchStream,
  onOpenLiveStream,
  onViewPost,
  onToggleSave,
  onOpenGroup,
  feedSort = 'latest',
  onChangeFeedSort,
  hasMorePosts = false,
  isLoadingMorePosts = false,
  onLoadMorePosts,
}) {
  const { t, isEn } = useTranslation();
  const [feedFilter, setFeedFilter] = useState('forYou'); // 'forYou' | 'following'
  const [groupPosts, setGroupPosts] = useState([]);
  const [groupFeedError, setGroupFeedError] = useState('');
  const [activeTargetPostId, setActiveTargetPostId] = useState(null);
  const [storyTrays, setStoryTrays] = useState([]);
  const [isCreateStoryOpen, setIsCreateStoryOpen] = useState(false);
  const [activeStoryTray, setActiveStoryTray] = useState(null);
  const [trendingTopics, setTrendingTopics] = useState([]);
  const [trendingLoading, setTrendingLoading] = useState(false);
  const [hotSnapshot, setHotSnapshot] = useState({ seed: -1, ids: null });
  const leftSidebarRef = useRef(null);
  const rightSidebarRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    const search = searchQuery.trim();
    if (!currentUser?.id && !search) {
      setGroupPosts([]);
      return () => { mounted = false; };
    }

    setGroupPosts([]);
    setGroupFeedError('');
    fetchCommunityGroupFeed({ search })
      .then((result) => {
        if (!mounted) return;
        const nextPosts = Array.isArray(result?.data) ? result.data.map((post) => ({
          ...post,
          id: post.id,
          isGroupPost: true,
          image: post.imageUrl || null,
          author: {
            id: post.authorId,
            name: post.authorName || 'Thành viên',
            username: post.username,
            avatar: post.authorAvatar,
            isVerified: Boolean(post.authorIsVerified),
          },
          createdAtIso: post.createdAt,
        })) : [];
        setGroupPosts(nextPosts);
      })
      .catch((error) => {
        if (!mounted) return;
        setGroupPosts([]);
        setGroupFeedError(error.message || 'Không tải được bài viết trong nhóm.');
      });

    return () => { mounted = false; };
  }, [currentUser?.id, refreshKey, searchQuery]);

  useEffect(() => {
    const handleGroupRealtime = (event) => {
      const payload = event.detail;
      if (!payload) return;
      if (payload.type === 'GROUP_POST_CREATED' && payload.post) {
        setGroupPosts((prev) => {
          if (prev.some((item) => String(item.id) === String(payload.post.id))) return prev;
          return [{
            ...payload.post,
            isGroupPost: true,
            canInteract: true,
            image: payload.post.imageUrl || null,
            author: {
              id: payload.post.authorId,
              name: payload.post.authorName || 'Thành viên',
              username: payload.post.username,
              avatar: payload.post.authorAvatar,
              isVerified: Boolean(payload.post.authorIsVerified),
            },
            createdAtIso: payload.post.createdAt,
          }, ...prev];
        });
      } else if (payload.type === 'GROUP_POST_UPDATED' && payload.post) {
        setGroupPosts((prev) => prev.map((item) => (
          String(item.id) === String(payload.post.id) ? { ...item, ...payload.post } : item
        )));
      } else if (payload.type === 'GROUP_POST_DELETED' && payload.postId) {
        setGroupPosts((prev) => prev.filter((item) => String(item.id) !== String(payload.postId)));
      }
    };
    window.addEventListener('nexussocial:group-realtime', handleGroupRealtime);
    return () => window.removeEventListener('nexussocial:group-realtime', handleGroupRealtime);
  }, []);

  const postsTrendingSignature = (posts || [])
    .slice(0, 30)
    .map((p) => `${p?.id ?? ''}:${p?.editedAt ?? ''}:${p?.privacy ?? ''}`)
    .join('|');

  useEffect(() => {
    let mounted = true;
    const isInitialLoad = trendingTopics.length === 0;
    if (isInitialLoad) setTrendingLoading(true);
    fetchTrendingHashtags({ userId: currentUser?.id, limit: 5 })
      .then((result) => {
        if (mounted) setTrendingTopics(Array.isArray(result?.data) ? result.data : []);
      })
      .catch(() => {
        if (mounted) setTrendingTopics([]);
      })
      .finally(() => {
        if (mounted) setTrendingLoading(false);
      });
    return () => { mounted = false; };
  }, [currentUser?.id, refreshKey, postsTrendingSignature]);

  const loadStories = async () => {
    try {
      const res = await fetchStories();
      if (res?.success) {
        setStoryTrays(res.data || []);
      }
    } catch (err) {
      console.warn('Lỗi tải danh sách tin:', err.message);
    }
  };

  const handleStoryViewed = (storyId, authorId) => {
    setStoryTrays(prevTrays => {
      return prevTrays.map(tray => {
        if (String(tray.author?.id) === String(authorId)) {
          const updatedStories = tray.stories.map(s =>
            String(s.id) === String(storyId) ? { ...s, isViewed: true } : s
          );
          const hasUnviewed = updatedStories.some(s => !s.isViewed);
          return {
            ...tray,
            hasUnviewedStories: hasUnviewed,
            stories: updatedStories,
          };
        }
        return tray;
      });
    });
  };

  useEffect(() => {
    loadStories();
  }, [currentUser?.id, refreshKey]);

  // Ngăn cuộn lan (scroll leakage) sang bài viết ở giữa khi lăn chuột trên cột trái hoặc cột phải
  useEffect(() => {
    const handleSidebarWheel = (el) => {
      if (!el) return () => { };
      const onWheel = (e) => {
        const { scrollTop, scrollHeight, clientHeight } = el;
        // Nếu nội dung sidebar dài hơn chiều cao màn hình
        if (scrollHeight > clientHeight) {
          const atTop = scrollTop <= 0 && e.deltaY < 0;
          const atBottom = scrollTop + clientHeight >= scrollHeight - 1 && e.deltaY > 0;
          // Khi đã chạm mép trên hoặc mép dưới của sidebar, chặn không cho cuộn lan làm trượt bài viết ở giữa
          if (atTop || atBottom) {
            e.preventDefault();
          }
        } else {
          // Nếu nội dung sidebar vừa khít màn hình, chặn không làm trượt bài viết ở giữa khi đang rê chuột trên sidebar
          e.preventDefault();
        }
      };

      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    };

    const cleanupLeft = handleSidebarWheel(leftSidebarRef.current);
    const cleanupRight = handleSidebarWheel(rightSidebarRef.current);

    return () => {
      cleanupLeft();
      cleanupRight();
    };
  }, []);

  // Tự động chuyển về tab 'forYou' khi làm mới bảng tin
  useEffect(() => {
    if (refreshKey > 0 && feedFilter !== 'forYou') {
      setFeedFilter('forYou');
    }
  }, [refreshKey]);

  // Xử lý scroll và highlight bài viết khi được điều hướng từ thông báo
  useEffect(() => {
    if (!focusedPostTarget?.postId) return;

    const targetId = String(focusedPostTarget.postId);
    setActiveTargetPostId(targetId);

    // Tự động chuyển bộ lọc Feed về 'forYou' nếu đang ở bộ lọc khác để hiển thị bài viết
    if (feedFilter !== 'forYou') {
      setFeedFilter('forYou');
    }

    // Hàm cuộn mượt mà đến bài viết mục tiêu
    const scrollToTarget = () => {
      const el =
        document.getElementById(`post-${targetId}`) ||
        document.getElementById(`post-${targetId.replace(/^post-/, '')}`) ||
        document.getElementById(`post-post-${targetId}`);

      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return true;
      }
      return false;
    };

    if (!scrollToTarget()) {
      const t1 = setTimeout(scrollToTarget, 120);
      const t2 = setTimeout(scrollToTarget, 350);
      const t3 = setTimeout(scrollToTarget, 700);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }

    // Duy trì hiệu ứng nổi bật trong 4.5 giây để người dùng nhận diện rõ
    const timer = setTimeout(() => {
      setActiveTargetPostId(null);
    }, 4500);

    return () => clearTimeout(timer);
  }, [focusedPostTarget?.timestamp, focusedPostTarget?.postId]);

  const isPostTargeted = (postId) => {
    if (!activeTargetPostId) return false;
    const strP = String(postId);
    const strT = String(activeTargetPostId);
    return strP === strT || strP === strT.replace(/^post-/, '') || `post-${strP}` === strT;
  };
  const [friendsList, setFriendsList] = useState([]);
  const [followingIds, setFollowingIds] = useState([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendsCount, setFriendsCount] = useState(currentUser?.friendsCount ?? 0);

  useEffect(() => {
    let mounted = true;
    if (!currentUser?.id) {
      setFriendsList([]);
      setFollowingIds([]);
      setFriendsCount(0);
      return;
    }

    setFriendsLoading(true);
    friendService.getFriendSuggestions(5)
      .then(sugs => {
        if (!mounted) return;
        if (Array.isArray(sugs) && sugs.length > 0) {
          const mapped = sugs.map(s => ({
            id: s.id,
            name: s.name,
            username: s.username,
            avatar: s.avatar || DEFAULT_AVATAR,
            role: s.role,
            mutualFriends: (s.mutual_friends || []).map(m => ({
              id: m.id,
              name: m.name,
              avatar: m.avatar || DEFAULT_AVATAR
            })),
            requestSent: s.request_sent || false
          }));
          // Sắp xếp ưu tiên người có nhiều bạn chung nhất
          mapped.sort((a, b) => {
            const aCount = Array.isArray(a.mutualFriends) ? a.mutualFriends.length : (a.mutualFriends || 0);
            const bCount = Array.isArray(b.mutualFriends) ? b.mutualFriends.length : (b.mutualFriends || 0);
            return bCount - aCount;
          });
          setFriendsList(mapped);
        } else {
          setFriendsList([]);
        }
      })
      .catch(err => {
        console.warn('Lỗi tải gợi ý kết bạn trang chủ:', err);
        if (mounted) setFriendsList([]);
      })
      .finally(() => {
        if (mounted) setFriendsLoading(false);
      });

    friendService.getFollowingIds()
      .then(ids => { if (mounted && Array.isArray(ids)) setFollowingIds(ids); })
      .catch(err => console.warn('Lỗi tải danh sách đang theo dõi:', err.message));

    friendService.getFriendsList('', true)
      .then(list => {
        if (!mounted) return;
        if (Array.isArray(list)) {
          setFriendsCount(list.length);
        } else if (currentUser?.friendsCount !== undefined && currentUser?.friendsCount !== null) {
          setFriendsCount(currentUser.friendsCount);
        }
      })
      .catch(err => {
        console.warn('Lỗi tải danh sách bạn bè trang chủ:', err);
      });

    return () => { mounted = false; };
  }, [currentUser?.id, refreshKey]);

  useEffect(() => {
    if (feedFilter !== 'following' || !currentUser?.id) return;
    let mounted = true;
    friendService.getFollowingIds()
      .then(ids => { if (mounted && Array.isArray(ids)) setFollowingIds(ids); })
      .catch(() => {});
    return () => { mounted = false; };
  }, [feedFilter, currentUser?.id]);

  useEffect(() => {
    if (currentUser?.friendsCount !== undefined && currentUser?.friendsCount !== null) {
      setFriendsCount(currentUser.friendsCount);
    }
  }, [currentUser?.friendsCount]);

  const toggleFriendRequest = async (id) => {
    const targetFriend = friendsList.find(f => f.id === id);
    if (!targetFriend) return;

    const willBeSent = !targetFriend.requestSent;
    setFriendsList(prev => prev.map(friend => 
      friend.id === id ? { ...friend, requestSent: willBeSent } : friend
    ));

    try {
      if (willBeSent) {
        await friendService.sendFriendRequest(id);
        setFollowingIds(prev => prev.includes(String(id)) ? prev : [...prev, String(id)]);
      } else {
        await friendService.cancelSentRequest(id);
        setFollowingIds(prev => prev.filter(followedId => followedId !== String(id)));
      }
    } catch (err) {
      console.warn('Lỗi cập nhật lời mời kết bạn:', err);
      // Hoàn tác lại trạng thái khi gặp lỗi
      setFriendsList(prev => prev.map(friend => 
        friend.id === id ? { ...friend, requestSent: !willBeSent } : friend
      ));
    }
  };

  const mainFeedPosts = [...(posts || []), ...groupPosts]
    .sort((left, right) => {
      const leftTime = Date.parse(left.createdAtIso || left.created_at || left.createdAt) || 0;
      const rightTime = Date.parse(right.createdAtIso || right.created_at || right.createdAt) || 0;
      return rightTime - leftTime;
    })
    .filter(p => !isHardHiddenPost(p));

  useEffect(() => {
    if (mainFeedPosts.length === 0) return;
    if (hotSnapshot.seed === refreshKey && hotSnapshot.ids) return;
    setHotSnapshot({
      seed: refreshKey,
      ids: selectHotPostIdsSnapshot(mainFeedPosts),
    });
  }, [refreshKey, mainFeedPosts.length, hotSnapshot.seed, hotSnapshot.ids]);

  const trimmedSearch = (searchQuery || '').trim().toLowerCase();
  const activeHotIds = hotSnapshot.seed === refreshKey ? hotSnapshot.ids : null;

  let filteredPosts = feedFilter === 'following'
      ? mainFeedPosts.filter(p => !p.isGroupPost && followingIds.includes(String(p.author?.id)))
      : rankAndInterleaveFeed(mainFeedPosts, refreshKey, activeHotIds);

  if (trimmedSearch) {
    filteredPosts = filteredPosts.filter(p => {
      const contentMatch = p.content && p.content.toLowerCase().includes(trimmedSearch);
      const tagMatch = p.tag && p.tag.toLowerCase().includes(trimmedSearch);
      const authorMatch = p.author && (
        (p.author.name && p.author.name.toLowerCase().includes(trimmedSearch)) ||
        (p.author.username && p.author.username.toLowerCase().includes(trimmedSearch))
      );
      const groupMatch = p.groupName && p.groupName.toLowerCase().includes(trimmedSearch);
      return contentMatch || tagMatch || authorMatch || groupMatch;
    });
  }

  const visiblePostCount = countVisiblePosts(filteredPosts);
  const isAdmin = Boolean(currentUser && (currentUser.role?.toLowerCase() === 'admin' || currentUser.isAdmin || currentUser.is_admin));

  return (
    <div className="w-full max-w-[1440px] 2xl:max-w-[1600px] mx-auto px-2 sm:px-6 lg:px-8 py-3 sm:py-5">
      <div className="flex justify-center items-start gap-4 sm:gap-6 lg:gap-8 w-full">

        {/* ================= CỘT TRÁI: LỐI TẮT NHANH & PROFILE (HIỆN TRÊN MÀN HÌNH RỘNG XL) ================= */}
        <aside
          ref={leftSidebarRef}
          className="hidden xl:block w-64 2xl:w-72 space-y-4 sticky top-[4.75rem] shrink-0 max-h-[calc(100vh-5.5rem)] overflow-y-auto overscroll-contain sidebar-scrollbar pr-1 pb-4"
        >

          {/* Card Thông tin tài khoản người dùng hoặc Khách */}
          {currentUser ? (
            <div className="wings-surface-card p-4 space-y-3.5">
              <div
                onClick={() => setActiveTab && setActiveTab('profile')}
                className="flex items-center gap-3 p-1 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <img
                  src={currentUser.avatar || currentUser.avatar_url || DEFAULT_AVATAR}
                  alt={currentUser.name}
                  className="w-11 h-11 rounded-full object-cover ring-2 ring-blue-500/20 shadow-2xs"
                />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate hover:text-blue-600 transition">
                    {currentUser.name || currentUser.full_name || currentUser.username || (isEn ? 'User' : 'Người dùng')}
                  </h3>
                  <span className="inline-block px-1.5 py-0.2 text-[10px] font-extrabold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded uppercase">
                    {currentUser.role || 'USER'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                <div className="p-2 bg-slate-50 dark:bg-slate-800 rounded-xl">
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100">{countVisiblePosts(mainFeedPosts.filter(p => p.author?.id === currentUser?.id))}</p>
                  <p className="text-[10px] text-slate-400 font-medium">{isEn ? 'Posts' : 'Bài viết'}</p>
                </div>
                <div className="p-2 bg-slate-50 dark:bg-slate-800 rounded-xl">
                  <p className="text-sm font-black text-slate-800 dark:text-slate-100 tabular-nums">{friendsCount ?? 0}</p>
                  <p className="text-[10px] text-slate-400 font-medium">{isEn ? 'Friends' : 'Bạn bè'}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-slate-900 text-white rounded-2xl p-5 border border-slate-800 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-blue-300 font-bold text-xs uppercase tracking-wider">
                <Sparkles className="w-4 h-4 text-blue-400" />
                <span>{isEn ? 'Welcome!' : 'Chào mừng bạn!'}</span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isEn ? 'Log in to post, interact with friends, and experience smart AI moderation.' : 'Đăng nhập để đăng bài, tương tác với bạn bè và trải nghiệm tính năng kiểm duyệt AI thông minh.'}
              </p>
              <div className="pt-1 flex flex-col gap-2">
                <button
                  onClick={() => onOpenAuthModal && onOpenAuthModal('login')}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  {isEn ? 'Log in now' : 'Đăng nhập ngay'}
                </button>
                <button
                  onClick={() => onOpenAuthModal && onOpenAuthModal('register')}
                  className="w-full py-2.5 bg-white/10 hover:bg-white/15 text-white border border-white/15 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  {isEn ? 'Create new account' : 'Tạo tài khoản mới'}
                </button>
              </div>
            </div>
          )}

          {/* Menu Lối tắt tính năng */}
          <div className="wings-surface-card p-3 space-y-1">
            <button
              onClick={() => setActiveTab && setActiveTab('profile')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <User className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{t('nav.profile')}</span>
            </button>

            <button
              onClick={() => setActiveTab && setActiveTab('friends')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{isEn ? 'Friends & Connections' : 'Bạn bè & Kết nối'}</span>
            </button>

            <button
              onClick={() => setActiveTab && setActiveTab('messages')}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{t('nav.messages')}</span>
            </button>

            {currentUser && (
              <button
                onClick={() => setActiveTab && setActiveTab('profile', null, false, 'saved')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <Bookmark className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>{isEn ? 'Saved Posts' : 'Bài viết đã lưu'}</span>
              </button>
            )}

            {isAdmin && (
              <button
                onClick={() => setActiveTab && setActiveTab('admin')}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Admin Dashboard</span>
              </button>
            )}

            <button
              onClick={onOpenAiLab}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>{isEn ? 'AI Lab Test' : 'Thử nghiệm AI Lab'}</span>
            </button>
          </div>

          {/* Card trạng thái AI Shield PhoBERT */}
          <div className="wings-surface-card p-4 space-y-2">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"><Sparkles className="w-4 h-4" /></span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">AI Shield Active</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isEn
                ? 'PhoBERT model is protecting the platform, automatically labeling and filtering harmful content in real time.'
                : 'Mô hình PhoBERT đang bảo vệ nền tảng, tự động gắn nhãn và chặn lọc nội dung độc hại thời gian thực.'}
            </p>
          </div>

        </aside>

        {/* ================= BẢNG TIN TRUNG TÂM (MỞ RỘNG RỘNG RÃI, THOÁNG ĐÃNG) ================= */}
        <main className="flex-1 min-w-0 max-w-[680px] xl:max-w-[720px] 2xl:max-w-[760px] space-y-3 sm:space-y-4">

          {/* Thanh Tin 24h (Story Bar) */}
          <StoryBar
            currentUser={currentUser}
            storyTrays={storyTrays}
            onOpenCreateStory={() => setIsCreateStoryOpen(true)}
            onOpenStoryViewer={(tray) => setActiveStoryTray(tray)}
            onRequireAuth={onRequireAuth}
          />

          {/* Thanh danh sách các phòng Livestream đang phát sóng THỰC TẾ từ CSDL */}
          {activeStreams && activeStreams.length > 0 && (
            <div className="wings-surface-card p-3.5">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600"></span>
                  </span>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
                    Đang phát trực tiếp ({activeStreams.length})
                  </span>
                </div>
                <button
                  onClick={onOpenLiveStream}
                  className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1 cursor-pointer transition"
                >
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  Phát trực tiếp
                </button>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
                {activeStreams.map((s) => (
                  <div
                    key={s.id}
                    onClick={() => onWatchStream && onWatchStream(s)}
                    className="flex-shrink-0 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 shadow-2xs hover:shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2 mb-1.5">
                      <div className="w-8 h-8 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center font-bold text-xs ring-2 ring-rose-500/50 shrink-0">
                        {s.streamer_name?.charAt(0) || 'L'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">{s.streamer_name}</p>
                        <span className="text-[10px] text-slate-400 flex items-center gap-1">
                          <Eye className="w-3 h-3 text-rose-500" /> {s.viewer_count || 1} người xem
                        </span>
                      </div>
                    </div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate mb-1">{s.title}</p>
                    <span className="inline-block px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] rounded-md font-medium">
                      {s.category || 'Giao lưu'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Ô tạo bài viết mới */}
          <CreatePostCard
            currentUser={currentUser}
            onAddPost={onAddPost}
            onRequireAuth={onRequireAuth}
            onRequireLogin={onRequireLogin}
            onOpenLiveStream={onOpenLiveStream}
          />

          {/* Banner thông báo kết quả tìm kiếm */}
          {trimmedSearch && (
            <div className="flex items-center justify-between bg-blue-50/90 border border-blue-200/90 px-4 py-3 rounded-2xl shadow-2xs text-blue-900 transition-all">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Search className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">
                    {t('home.search_filter_title')} <span className="text-blue-700 underline decoration-blue-300 underline-offset-2">"{searchQuery}"</span>
                  </p>
                  <p className="text-[11px] text-blue-700/80">
                    {t('home.posts_found', { count: visiblePostCount })}
                  </p>
                </div>
              </div>
              <button
                onClick={onClearSearch}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-blue-100/50 text-blue-700 text-xs font-bold rounded-xl border border-blue-200/70 shadow-2xs transition cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('home.clear_filter')}</span>
              </button>
            </div>
          )}

          {groupFeedError && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
              Không tải được bài viết trong nhóm: {groupFeedError}
            </div>
          )}

          {/* Tabs bộ lọc Feed */}
          <div className="flex items-center justify-between bg-white px-4 py-2.5 rounded-xl border border-slate-200/80 shadow-2xs text-xs font-semibold">
            <div className="flex gap-2">
              <button
                onClick={() => setFeedFilter('forYou')}
                className={`px-3 py-1.5 rounded-lg transition ${feedFilter === 'forYou' ? 'bg-blue-50 text-blue-600 font-bold' : 'text-slate-500 hover:text-slate-800'
                  }`}
              >
                {t('home.for_you')}
              </button>
              <button
                onClick={() => setFeedFilter('following')}
                className={`px-3 py-1.5 rounded-lg transition ${feedFilter === 'following' ? 'bg-blue-50 text-blue-600 font-bold' : 'text-slate-500 hover:text-slate-800'
                  }`}
              >
                {t('home.following')}
              </button>
            </div>
            <div className="flex items-center gap-2.5 flex-wrap">
              {onChangeFeedSort && (
                <div className="inline-flex items-center rounded-lg bg-slate-100 p-0.5 text-[11px]" role="group" aria-label="Sắp xếp bảng tin">
                  <button
                    type="button"
                    onClick={() => onChangeFeedSort('latest')}
                    className={`px-2 py-1 rounded-md transition cursor-pointer ${
                      feedSort === 'latest' ? 'bg-white text-blue-600 font-bold shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {isEn ? 'Latest' : 'Mới nhất'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFeedSort('ranked')}
                    className={`px-2 py-1 rounded-md transition cursor-pointer ${
                      feedSort === 'ranked' ? 'bg-white text-blue-600 font-bold shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {isEn ? 'Ranked' : 'Đề xuất'}
                  </button>
                </div>
              )}
              {onRefreshFeed && (
                <button
                  onClick={onRefreshFeed}
                  disabled={isLoadingPosts}
                  title={t('home.refresh_title')}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition cursor-pointer text-[11px] font-semibold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingPosts ? 'animate-spin text-blue-600' : ''}`} />
                  <span className="hidden sm:inline">{t('home.refresh')}</span>
                </button>
              )}
              <span className="text-[11px] text-slate-400 font-normal">
                {visiblePostCount} {isEn ? 'posts' : 'bài viết'}
              </span>
            </div>
          </div>

          {/* Biểu tượng vòng xoay làm mới kiểu Facebook */}
          {isLoadingPosts && posts && posts.length > 0 && (
            <div className="flex justify-center py-2 animate-fade-in">
              <div className="w-9 h-9 rounded-full bg-white dark:bg-slate-800 shadow-md border border-slate-200/90 dark:border-slate-700 flex items-center justify-center">
                <div className="w-5 h-5 border-2 border-blue-600 dark:border-blue-400 border-t-transparent rounded-full animate-spin" />
              </div>
            </div>
          )}

          {/* Danh sách bài viết Feed */}
          <div className="space-y-4">
            {isLoadingPosts && (!posts || posts.length === 0) ? (
              /* Hiệu ứng Skeleton Loading cho Bảng tin khi load lại trang */
              <div className="space-y-4">
                {[1, 2, 3].map((skeletonId) => (
                  <div
                    key={skeletonId}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-xs animate-pulse space-y-4"
                  >
                    {/* Skeleton Author Header */}
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded-md w-36" />
                        <div className="h-2.5 bg-slate-100 dark:bg-slate-800/60 rounded-md w-24" />
                      </div>
                      <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800/40" />
                    </div>

                    {/* Skeleton Post Content lines */}
                    <div className="space-y-2.5 pt-1">
                      <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-full" />
                      <div className="h-3 bg-slate-200 dark:bg-slate-800 rounded w-11/12" />
                      <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-2/3" />
                    </div>

                    {/* Skeleton Image Placeholder */}
                    {skeletonId !== 2 && (
                      <div className="h-48 sm:h-56 bg-slate-100 dark:bg-slate-800/60 rounded-xl w-full" />
                    )}

                    {/* Skeleton Interaction Bar */}
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="h-8 bg-slate-100 dark:bg-slate-800/60 rounded-xl w-24" />
                      <div className="h-8 bg-slate-100 dark:bg-slate-800/60 rounded-xl w-24" />
                      <div className="h-8 bg-slate-100 dark:bg-slate-800/60 rounded-xl w-24" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredPosts.length > 0 ? (
              filteredPosts.map(post => (
                  post.isGroupPost ? (
                    <GroupPostCard
                      key={`${post.groupId}-${post.id}`}
                      post={post}
                      currentUser={currentUser}
                      canInteract={Boolean(post.canInteract)}
                      onRequireAuth={onRequireAuth}
                      onOpenGroup={onOpenGroup}
                      onOpenProfile={onOpenProfile}
                      onPostUpdated={(updated) => setGroupPosts((prev) => prev.map((item) => (String(item.id) === String(updated.id) ? { ...item, ...updated } : item)))}
                      onPostDeleted={(deletedId) => setGroupPosts((prev) => prev.filter((item) => String(item.id) !== String(deletedId)))}
                      showGroup
                    />
                  ) : isDeletedNoticePost(post) ? (
                    <InlineNotice
                      key={post.id}
                      notice={post.inlineNotice}
                      onDismiss={() => onDismissNotice?.(post.id)}
                      className="shadow-xs"
                    />
                  ) : (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUser={currentUser}
                      allPosts={posts}
                      onUpdatePost={onEditPost}
                      onToggleLike={onToggleLike}
                      onAddComment={onAddComment}
                      onOpenReportModal={onOpenReportModal}
                      onOpenAppealModal={onOpenAppealModal}
                      onRequireAuth={onRequireAuth}
                      onRequireLogin={onRequireLogin}
                      onOpenProfile={onOpenProfile}
                      onEditPost={onEditPost}
                      onDeletePost={onDeletePost}
                      openPostMenuId={openPostMenuId}
                      onTogglePostMenu={onTogglePostMenu}
                      onClosePostMenu={onClosePostMenu}
                      onDismissNotice={onDismissNotice}
                      onSharePost={onSharePost}
                      onToggleSave={onToggleSave}
                      isTargeted={isPostTargeted(post.id) && focusedPostTarget?.type === 'comment'}
                      targetType={focusedPostTarget?.type}
                      targetActor={focusedPostTarget?.actor}
                      targetCommentId={focusedPostTarget?.targetCommentId}
                    />
                  )
                ))
              ) : trimmedSearch ? (
                <div className="bg-white rounded-2xl p-8 sm:p-10 text-center border border-slate-200 shadow-2xs space-y-3">
                  <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center mx-auto shadow-2xs">
                    <Search className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">{isEn ? 'No posts found' : 'Không tìm thấy bài viết nào'}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                      {isEn ? (
                        <>No posts matched the keyword <span className="font-semibold text-blue-600">"{searchQuery}"</span>. You can try searching for different keywords or clear the filter.</>
                      ) : (
                        <>Không có bài viết nào khớp với từ khóa <span className="font-semibold text-blue-600">"{searchQuery}"</span>. Bạn có thể thử tìm kiếm từ khóa khác hoặc xóa bộ lọc.</>
                      )}
                    </p>
                  </div>
                  <button
                    onClick={onClearSearch}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Clear filter & View all posts' : 'Xóa bộ lọc & Xem tất cả bài viết'}</span>
                  </button>
                </div>
              ) : (
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 text-center border border-slate-200 dark:border-slate-800 text-slate-400 text-sm">
                {isEn ? 'No posts in this section yet.' : 'Chưa có bài viết nào trong mục này.'}
              </div>
            )}

            {hasMorePosts && onLoadMorePosts && !trimmedSearch && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={isLoadingMorePosts}
                  onClick={onLoadMorePosts}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition cursor-pointer disabled:opacity-50"
                >
                  {isLoadingMorePosts ? (isEn ? 'Loading...' : 'Đang tải thêm...') : (isEn ? 'Load more posts' : 'Xem thêm bài viết')}
                </button>
              </div>
            )}
          </div>

        </main>

        {/* ================= CỘT PHẢI (GỢI Ý KẾT BẠN, XU HƯỚNG, ONLINE) ================= */}
        <aside
          ref={rightSidebarRef}
          className="hidden lg:block w-80 xl:w-88 space-y-5 sticky top-[4.75rem] shrink-0 max-h-[calc(100vh-5.5rem)] overflow-y-auto overscroll-contain sidebar-scrollbar pr-1 pb-6"
        >

          {/* Gợi ý kết bạn */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
            <div className="flex items-center justify-between mb-3.5">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-blue-500 dark:text-blue-400" />
                  <span>{t('home.suggested_friends')}</span>
                </h3>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">{isEn ? 'Prioritized by mutual friends' : 'Ưu tiên người có nhiều bạn chung'}</p>
              </div>
              <button
                onClick={() => setActiveTab && setActiveTab('friends', null, false, 'suggestions')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 hover:underline cursor-pointer"
              >
                {t('home.see_all_suggestions')}
              </button>
            </div>

            <div className="space-y-3.5">
              {friendsLoading ? (
                <p className="text-xs text-slate-400 py-3 text-center">{isEn ? 'Loading suggestions...' : 'Đang tải gợi ý...'}</p>
              ) : friendsList.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center">{isEn ? 'No friend suggestions right now' : 'Chưa có gợi ý kết bạn nào'}</p>
              ) : (
                friendsList.map(friend => {
                const mutualCount = Array.isArray(friend.mutualFriends) ? friend.mutualFriends.length : (friend.mutualFriends || 0);
                const mutualList = Array.isArray(friend.mutualFriends) ? friend.mutualFriends : [];

                return (
                  <div key={friend.id} className="flex items-center justify-between gap-2.5 group">
                    <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
                      <img 
                        src={friend.avatar} 
                        alt={friend.name} 
                        onClick={() => onOpenProfile ? onOpenProfile(friend) : (setActiveTab && setActiveTab('friends', null, false, 'suggestions'))}
                        className="w-10 h-10 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700 shadow-2xs cursor-pointer hover:ring-2 hover:ring-blue-400 transition"
                      />
                      <div className="min-w-0 flex-1">
                        <p 
                          onClick={() => onOpenProfile ? onOpenProfile(friend) : (setActiveTab && setActiveTab('friends', null, false, 'suggestions'))}
                          className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                        >
                          {friend.name}
                        </p>

                        {/* Hiển thị bạn chung (Bạn bè trong danh sách) có nhiều bạn chung hiện lần lượt */}
                        {mutualCount > 0 ? (
                          <div
                            className="flex items-center gap-1.5 mt-0.5"
                            title={isEn ? `Mutual friends in list: ${mutualList.map(f => f.name).join(', ')}` : `Bạn bè chung trong danh sách: ${mutualList.map(f => f.name).join(', ')}`}
                          >
                            {/* Avatar thu nhỏ xếp chồng của bạn chung */}
                            <div className="flex -space-x-1.5 overflow-hidden shrink-0">
                              {mutualList.slice(0, 3).map((mf) => (
                                <img
                                  key={mf.id}
                                  src={mf.avatar}
                                  alt={mf.name}
                                  title={mf.name}
                                  className="w-3.5 h-3.5 rounded-full object-cover ring-1 ring-white dark:ring-slate-900"
                                />
                              ))}
                            </div>

                            {/* Tên hiển thị bạn chung lần lượt */}
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                              {mutualCount === 1 ? (
                                <>{isEn ? 'Mutual: ' : 'Bạn chung: '}<span className="font-semibold text-slate-700 dark:text-slate-300">{mutualList[0].name}</span></>
                              ) : mutualCount === 2 ? (
                                <>{isEn ? 'Mutual: ' : 'Bạn chung: '}<span className="font-semibold text-slate-700 dark:text-slate-300">{mutualList[0].name}</span>, <span className="font-semibold text-slate-700 dark:text-slate-300">{mutualList[1].name}</span></>
                              ) : (
                                <><span className="font-bold text-blue-600 dark:text-blue-400">{mutualCount} {isEn ? 'mutual' : 'bạn chung'}</span> ({mutualList[0].name}, {mutualList[1].name}...)</>
                              )}
                            </p>
                          </div>
                        ) : (
                          <p className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                            {isEn ? 'Suggested for you' : 'Gợi ý dành cho bạn'}
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      onClick={() => toggleFriendRequest(friend.id)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-lg shrink-0 transition cursor-pointer ${friend.requestSent
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          : 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs hover:shadow-xs'
                        }`}
                    >
                      {friend.requestSent ? (isEn ? 'Sent' : 'Đã gửi') : (isEn ? 'Add' : 'Kết bạn')}
                    </button>
                  </div>
                );
              }))}
            </div>
          </div>

          {/* Chủ đề thịnh hành */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-rose-500" />
              <span>{t('home.trending_topics')}</span>
            </h3>

            <div className="space-y-3">
              {trendingLoading ? <p className="text-xs text-slate-400">{isEn ? 'Loading...' : 'Đang tải...'}</p> : trendingTopics.length === 0 ? (
                <p className="text-xs text-slate-400">{t('home.no_trending')}</p>
              ) : trendingTopics.map((topic) => (
                <div
                  key={topic.tag}
                  onClick={() => onSelectHashtag?.(topic.tag)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') onSelectHashtag?.(topic.tag);
                  }}
                  className="group cursor-pointer p-1.5 -mx-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition duration-150"
                  title={isEn ? `Filter posts by ${topic.tag}` : `Lọc bài viết với ${topic.tag}`}
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                    <span>#{topic.displayTag || topic.tag}</span>
                    <span className="text-[10px] text-blue-500 dark:text-blue-400 font-semibold group-hover:underline">{isEn ? 'Explore' : 'Khám phá'}</span>
                  </div>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500">{topic.postCount} {isEn ? 'posts' : 'bài viết'}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Footer thông tin bài tập lớn / dự án */}
          <div className="px-2 text-[11px] text-slate-400 space-y-1">
            <p className="font-semibold text-slate-500">Mạng xã hội BTL Project 1</p>
            <p>© 2026 WINGS • social network</p>
          </div>

        </aside>

      </div>

      {/* Modal Tạo Tin Mới */}
      <CreateStoryModal
        currentUser={currentUser}
        isOpen={isCreateStoryOpen}
        onClose={() => setIsCreateStoryOpen(false)}
        onStoryCreated={() => {
          loadStories();
        }}
      />

      {/* Modal Xem Tin Toàn Màn Hình */}
      {activeStoryTray && (
        <StoryViewerModal
          currentUser={currentUser}
          tray={activeStoryTray}
          isOpen={Boolean(activeStoryTray)}
          onClose={() => {
            setActiveStoryTray(null);
            loadStories();
          }}
          onStoryViewed={handleStoryViewed}
          onOpenReportModal={onOpenReportModal}
          onOpenProfile={onOpenProfile}
          onViewPost={onViewPost}
          onOpenStoryViewer={(target) => {
            if (target?.tray) setActiveStoryTray(target.tray);
            else if (target?.stories) setActiveStoryTray(target);
          }}
          onStoryDeleted={() => {
            loadStories();
          }}
          onNextTray={() => {
            const idx = storyTrays.findIndex(t => String(t.author?.id) === String(activeStoryTray?.author?.id));
            if (idx >= 0 && idx < storyTrays.length - 1) {
              const nextTray = storyTrays[idx + 1];
              setActiveStoryTray({
                ...nextTray,
                navId: Date.now(),
                startAtEnd: false,
                initialStoryIndex: 0,
              });
            } else {
              setActiveStoryTray(null);
            }
          }}
          onPrevTray={() => {
            const idx = storyTrays.findIndex(t => String(t.author?.id) === String(activeStoryTray?.author?.id));
            if (idx > 0) {
              const prevTray = storyTrays[idx - 1];
              const lastStoryIndex = Math.max(0, (prevTray.stories?.length || 1) - 1);
              setActiveStoryTray({
                ...prevTray,
                navId: Date.now(),
                startAtEnd: true,
                initialStoryIndex: lastStoryIndex,
              });
            }
          }}
        />
      )}
    </div>
  );
}
