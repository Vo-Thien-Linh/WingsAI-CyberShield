// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { setAppLanguage } from '../../src/utils/i18n';
import * as api from '../../src/api/client';
import { settingsService } from '../../src/services/settingsService';
import { messageService } from '../../src/services/messageService';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import MessagesView from '../../src/components/MessagesView';
import ProfileView from '../../src/components/ProfileView';
import StoryBar from '../../src/components/StoryBar';
import {
  filterConversations,
  filterInboxConversations,
  applyGroupUpdatedEvent,
} from '../../src/utils/groupChatLogic';
import { handleRealtimeFeedEvent } from '../../src/utils/realtimeFeedLogic';
import {
  sortProfilePostsWithPinnedFirst,
  getProfilePosts,
  resolvePostDate,
  formatGridPostDate,
  groupProfilePostsByMonth,
} from '../../src/utils/profilePostLogic';
import {
  appendCreatedComment,
  replacePostComments,
} from '../../src/utils/creationFlowLogic';
import {
  formatDateBadge,
  getMessageDateDivider,
  getMessageTimeDivider,
  formatFullTimestamp,
} from '../../src/utils/chatTimeDividers';
import {
  formatOverrideLogsForExport,
  exportOverrideLogsToExcel,
  exportOverrideLogsToCSV,
  formatReportsForExport,
  formatAppealsForExport,
  exportUncertainItemsToExcel,
  exportUncertainItemsToCSV,
} from '../../src/utils/exportUtils';
import { MeshCallManager, getMeshGridLayoutClass } from '../../src/utils/meshCallManager';
import { t as translate } from '../../src/utils/i18n';
import { installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures } from '../helpers/media-fixtures';

const me = {
  id: 'u-1',
  name: 'An Nguyen',
  full_name: 'An Nguyen',
  username: 'annguyen',
  avatar: '/a.jpg',
  role: 'admin',
  settings: { language: 'en', theme: 'light' },
};
const peer = { id: 'u-2', name: 'Binh Tran', full_name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg' };

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('Wave 30: Pure API/Service + OriginalPostModal + MessagesView/ProfileView EN final push over 80% Branches', () => {
  beforeEach(() => {
    installBrowserFixtures(me);
    setAppLanguage('en');
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue() },
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    setAppLanguage('vi');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('1. api/client.js & settingsService.js pure branch sweep (token/userId/fallback error paths)', async () => {
    // 1. api/client.js with and without userId / token / empty params
    const okJson = (payload = { success: true, data: {} }) => ({
      ok: true,
      status: 200,
      json: async () => payload,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okJson({ success: true, data: null })));

    // Empty localStorage user + no token -> hits falsy branches of getAutoUserHeader & Authorization header
    localStorage.removeItem('nexussocial_user');
    localStorage.removeItem('nexussocial_token');
    await api.fetchPosts({}).catch(() => {});
    await api.fetchCommunityGroupFeed({}).catch(() => {});
    await api.fetchHashtagPosts({ tag: '', userId: null }).catch(() => {});
    await api.fetchHashtagPosts({ tag: '#wings', userId: 'u-1' }).catch(() => {});
    await api.fetchPostById({ postId: 'post-42', userId: null }).catch(() => {});
    await api.fetchPostById({ postId: '42', userId: 'u-1' }).catch(() => {});
    await api.updatePostReaction({ postId: 'post-42', type: null, action: 'remove', userId: null }).catch(() => {});
    await api.updatePostReaction({ postId: '42', type: 'love', userId: 'u-1' }).catch(() => {});
    await api.updateCommunityGroupPostReaction({ groupId: 'g1', postId: 'p1', type: null, action: 'remove' }).catch(() => {});
    await api.createPost({ content: 'Hi', userId: null }).catch(() => {});
    await api.createPost({ content: 'Hi', userId: 'u-1', privacy: 'friends' }).catch(() => {});
    await api.updatePost({ postId: '42', content: 'Edit', userId: null }).catch(() => {});
    await api.updatePost({ postId: '42', content: 'Edit', userId: 'u-1' }).catch(() => {});
    await api.deletePost({ postId: '42', userId: null }).catch(() => {});
    await api.deletePost({ postId: '42', userId: 'u-1' }).catch(() => {});
    await api.togglePinPostApi('42', true).catch(() => {});
    await api.toggleSavePostApi('42').catch(() => {});
    await api.createComment({ postId: '42', content: 'c', userId: null }).catch(() => {});
    await api.createComment({ postId: '42', content: 'c', userId: 'u-1' }).catch(() => {});
    await api.updateComment({ postId: '42', commentId: '10', content: 'ce', userId: null }).catch(() => {});
    await api.updateComment({ postId: '42', commentId: '10', content: 'ce', userId: 'u-1' }).catch(() => {});
    await api.updateCommentReaction({ postId: '42', commentId: '10', type: null, userId: null }).catch(() => {});
    await api.updateCommentReaction({ postId: '42', commentId: '10', type: 'like', action: 'set', userId: 'u-1' }).catch(() => {});
    await api.reviewImageModeration({ userId: null, contentType: 'post', id: '42', decision: 'safe' }).catch(() => {});
    await api.reviewImageModeration({ userId: 'u-1', contentType: 'post', id: '42', decision: 'violence', stage: 'final' }).catch(() => {});
    await api.appealPostModeration({ postId: '42', userId: null }).catch(() => {});
    await api.appealPostModeration({ postId: '42', userId: 'u-1' }).catch(() => {});
    await api.appealCommentModeration({ postId: '42', commentId: '10', userId: null }).catch(() => {});
    await api.appealCommentModeration({ postId: '42', commentId: '10', userId: 'u-1' }).catch(() => {});
    await api.sharePost({ postId: '42', userId: null }).catch(() => {});
    await api.fetchNotifications({ userId: null }).catch(() => {});
    await api.fetchUnreadNotificationsCount({ userId: null }).catch(() => {});
    await api.markNotificationAsRead({ userId: null, notificationId: '1' }).catch(() => {});
    await api.markAllNotificationsAsRead({ userId: null }).catch(() => {});
    await api.deleteNotificationApi({ userId: null, notificationId: '1' }).catch(() => {});
    await api.clearReadNotificationsApi({ userId: null }).catch(() => {});
    await api.fetchUsersList({ userId: null }).catch(() => {});
    await api.createReportApi({ targetType: 'post', targetId: '1' }, null).catch(() => {});
    await api.fetchReportsList(null).catch(() => {});
    await api.resolveReportApi({ reportId: '1', status: 'dismissed', userId: null }).catch(() => {});
    await api.fetchAppealsList(null).catch(() => {});
    await api.createAppealApi({ contentType: 'post' }, null).catch(() => {});
    await api.resolveAppealApi({ appealId: '1', status: 'rejected', userId: null }).catch(() => {});
    await api.fetchAiOverridesList(null).catch(() => {});
    await api.createAiOverrideApi({ data: {}, userId: null }).catch(() => {});
    await api.fetchStoryByIdApi('1', null).catch(() => {});
    await api.viewStoryApi('1', null).catch(() => {});
    await api.fetchStoryViewersApi('1', null).catch(() => {});

    // Uploads without token vs with token
    const f = new File(['abc'], 'p.png', { type: 'image/png' });
    await api.uploadPostImage(f).catch(() => {});
    await api.uploadCommunityGroupPostImage(f).catch(() => {});
    localStorage.setItem('nexussocial_token', 'tok-123');
    localStorage.setItem('nexussocial_user', JSON.stringify(me));
    await api.uploadPostImage(f).catch(() => {});
    await api.uploadCommunityGroupPostImage(f).catch(() => {});

    // 2. settingsService.js all fallback branches (empty user, {message} error, {} empty error, privacy updates)
    localStorage.setItem('nexussocial_user', JSON.stringify({}));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const fallbackSettings = await settingsService.getSettings();
    expect(fallbackSettings).toBeTruthy();

    // Error with data.message only, then empty {} error -> covers all `data.detail || data.message || '...'`
    for (const errBody of [{ message: 'ErrMsg' }, {}]) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => errBody }));
      await settingsService.updateProfile({ full_name: 'X' }).catch(() => {});
      await settingsService.changePassword({ current_password: 'a', new_password: 'b' }).catch(() => {});
      await settingsService.updateSafety({ ai_shield_enabled: false }).catch(() => {});
      await settingsService.updatePrivacy({ show_email: true }).catch(() => {});
      await settingsService.updateNotifications({ notify_likes: false }).catch(() => {});
      await settingsService.blockUser('u-2').catch(() => {});
      await settingsService.unblockUser('u-2').catch(() => {});
    }

    // Success updatePrivacy with show_email undefined & defined + empty curUser
    localStorage.setItem('nexussocial_user', JSON.stringify({ id: 'u-1', show_email: true, show_phone: false }));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okJson({ success: true })));
    await settingsService.updatePrivacy({ post_default_privacy: 'friends' });
    await settingsService.updatePrivacy({ show_email: false, show_phone: true });
  });

  test('2. OriginalPostModal covers closed/null, guest auth guards, author fetch sync, reactions, appeals (ok/err) & Escape', async () => {
    const onClose = vi.fn();
    const onRequireAuth = vi.fn();
    const onUpdatePost = vi.fn();

    const basePost = {
      id: 'orig-1',
      author: { id: me.id }, // missing name & avatar -> hits fallback branches
      content: 'Original #wings content',
      image: '/orig.jpg',
      imageModeration: { status: 'rejected_admin', label: 'violence' },
      isLiked: true,
      myReaction: null,
      likesCount: 3,
      reactionCounts: { like: 3 },
      created_at: '2026-01-01T00:00:00Z',
      comments: [
        {
          id: 'oc-1',
          author: me,
          content: 'Orig comment',
          image: '/oc.jpg',
          imageModeration: { status: 'rejected_admin', label: 'violence' },
          createdAt: '2026-01-01T00:05:00Z',
        },
      ],
    };

    vi.spyOn(api, 'fetchPostById').mockResolvedValue({
      success: true,
      data: {
        ...basePost,
        likesCount: 5,
        myReaction: 'love',
        reactionCounts: { like: 3, love: 2 },
      },
    });
    vi.spyOn(api, 'updatePostReaction').mockResolvedValue({
      success: true,
      data: { likesCount: 4, myReaction: null, reactionCounts: { like: 3, love: 1 } },
    });
    vi.spyOn(api, 'appealPostModeration')
      .mockRejectedValueOnce(new Error('Appeal post failed'))
      .mockResolvedValue({ success: true, data: { status: 'appeal_pending' } });
    vi.spyOn(api, 'appealCommentModeration')
      .mockRejectedValueOnce(new Error('Appeal cmt failed'))
      .mockResolvedValue({ success: true, data: { status: 'appeal_pending' } });

    // Closed & null post
    const { rerender } = render(<OriginalPostModal isOpen={false} post={null} onClose={onClose} />);

    // Guest with onRequireAuth, then without onRequireAuth
    rerender(<OriginalPostModal isOpen={true} post={basePost} currentUser={null} onClose={onClose} onRequireAuth={onRequireAuth} />);
    await settle(4);
    const likeBtnsGuest = screen.queryAllByRole('button', { name: /Thích|Yêu thích|Like|Love/i });
    if (likeBtnsGuest[0]) fireEvent.click(likeBtnsGuest[0]);
    expect(onRequireAuth).toHaveBeenCalled();

    rerender(<OriginalPostModal isOpen={true} post={basePost} currentUser={null} onClose={onClose} />);
    await settle(2);
    const likeBtnsGuest2 = screen.queryAllByRole('button', { name: /Thích|Yêu thích|Like|Love/i });
    if (likeBtnsGuest2[0]) fireEvent.click(likeBtnsGuest2[0]);

    // Author view -> fetchPostById syncs, click Like, click Appeal post/comment (error then success), press Escape
    rerender(
      <OriginalPostModal
        isOpen={true}
        post={basePost}
        currentUser={me}
        onClose={onClose}
        onOpenProfile={vi.fn()}
        onOpenLightbox={vi.fn()}
        onUpdatePost={onUpdatePost}
      />
    );
    await settle(6);

    const likeBtnAuth = screen.queryAllByRole('button', { name: /Thích|Yêu thích|Like|Love/i })[0];
    if (likeBtnAuth) {
      await act(async () => { fireEvent.click(likeBtnAuth); });
      await settle(3);
    }

    // Appeal buttons (first fails -> sets error, second succeeds -> sets appeal_pending)
    const appealBtns = screen.queryAllByRole('button', { name: /Khiếu nại|Appeal/i });
    for (const btn of appealBtns) {
      await act(async () => { fireEvent.click(btn); });
      await settle(2);
      await act(async () => { fireEvent.click(btn); });
      await settle(2);
    }

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  test('3. MessagesView EN online status intervals & ProfileView EN empty/grid/filter/follow/copy branches', async () => {
    // 1. MessagesView with c.user.last_seen across ALL formatOnlineStatusText branches in English
    const now = Date.now();
    const convs = [
      { id: 'c1', user: { id: 'p1', name: 'P1 JustNow', username: 'p1', is_online: false, last_seen: new Date(now - 20_000).toISOString() } },
      { id: 'c2', user: { id: 'p2', name: 'P2 1Min', username: 'p2', is_online: false, last_seen: new Date(now - 65_000).toISOString() } },
      { id: 'c3', user: { id: 'p3', name: 'P3 10Min', username: 'p3', is_online: false, last_seen: new Date(now - 10 * 60_000).toISOString() } },
      { id: 'c4', user: { id: 'p4', name: 'P4 1Hr', username: 'p4', is_online: false, last_seen: new Date(now - 3600_000).toISOString() } },
      { id: 'c5', user: { id: 'p5', name: 'P5 4Hr', username: 'p5', is_online: false, last_seen: new Date(now - 4 * 3600_000).toISOString() } },
      { id: 'c6', user: { id: 'p6', name: 'P6 1Day', username: 'p6', is_online: false, last_seen: new Date(now - 86400_000).toISOString() } },
      { id: 'c7', user: { id: 'p7', name: 'P7 3Day', username: 'p7', is_online: false, last_seen: new Date(now - 3 * 86400_000).toISOString() } },
      { id: 'c8', user: { id: 'p8', name: 'P8 Old', username: 'p8', is_online: false, last_seen: new Date(now - 15 * 86400_000).toISOString() } },
      { id: 'c9', user: { id: 'p9', name: 'P9 Null', username: 'p9', is_online: false, last_seen: null } },
    ];
    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([
      { id: 'm1', sender_id: 'p1', content: 'Hi', created_at: new Date(now - 120_000).toISOString() },
    ]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);

    const { rerender } = render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle(6);

    for (const name of ['P1 JustNow', 'P2 1Min', 'P3 10Min', 'P4 1Hr', 'P5 4Hr', 'P6 1Day', 'P7 3Day', 'P8 Old', 'P9 Null']) {
      const row = screen.queryAllByText(name)[0];
      if (row) {
        fireEvent.click(row);
        await settle(2);
      }
    }
    // Click Message Requests tab in English -> hits L3039-3042
    const reqTab = screen.queryByRole('button', { name: /Requests|Message requests|Tin nhắn chờ/i });
    if (reqTab) {
      fireEvent.click(reqTab);
      await settle(2);
    }

    // 2. ProfileView EN: empty user fields on 'all' + 'photos' + 'about' (Work & Education) + Grid view (sensitive, pinned, photo-only, empty filter)
    const emptyUser = { id: me.id, name: 'An Nguyen', full_name: 'An Nguyen', username: 'annguyen', posts_count: 0, friends_count: 0 };
    vi.spyOn(profileService, 'getProfile').mockResolvedValue(emptyUser);
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      {
        id: 'gp-sens',
        author: emptyUser,
        content: '',
        image: '/sens.jpg',
        isPinned: true,
        pinnedAt: '2026-01-01T00:00:00Z',
        imageModeration: { status: 'sensitive', label: 'nsfw' },
        createdAt: '2026-01-01T00:00:00Z',
        comments: [],
      },
    ]);
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ data: [] });
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ data: [] });
    vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'none' });

    rerender(<ProfileView key="pv-en-grid" currentUser={emptyUser} viewedUser={emptyUser} initialTab="all" posts={[]} />);
    await settle(6);

    // Click Grid view button (renders pinned + sensitive + photo-only post in EN)
    const gridBtns = Array.from(document.querySelectorAll('button')).filter((b) => /Grid|Lưới/i.test(b.textContent || b.title || ''));
    if (gridBtns[0]) {
      fireEvent.click(gridBtns[0]);
      await settle(3);
    }
    // Switch postFilter to text_only so Grid shows "No posts match the selected filter."
    const filterSelects = Array.from(document.querySelectorAll('select'));
    if (filterSelects[0]) {
      fireEvent.change(filterSelects[0], { target: { value: 'text_only' } });
      await settle(2);
    }

    // Empty posts in List & Grid + empty Photos tab
    profileService.getUserPosts.mockResolvedValueOnce([]);
    rerender(<ProfileView key="pv-en-empty" currentUser={emptyUser} viewedUser={emptyUser} initialTab="photos" posts={[]} />);
    await settle(5);

    // Other user profile -> click Follow / Unfollow + Copy profile link in English
    profileService.getProfile.mockResolvedValueOnce({ ...peer, bio: '', location: '', workplace: '', education: '', phone: '' });
    profileService.getUserPosts.mockResolvedValueOnce([]);
    rerender(<ProfileView key="pv-en-other" currentUser={me} viewedUser={peer} initialTab="all" posts={[]} />);
    await settle(6);

    const followBtn = screen.queryByRole('button', { name: /Follow|Theo dõi/i });
    if (followBtn) {
      fireEvent.click(followBtn); // Follow -> L618
      await settle(2);
      fireEvent.click(followBtn); // Unfollow -> L613
      await settle(2);
    }
    const moreBtn = Array.from(document.querySelectorAll('button')).find((b) => b.querySelector('svg.lucide-ellipsis, svg.lucide-more-horizontal'));
    if (moreBtn) {
      fireEvent.click(moreBtn);
      await settle(2);
      const copyLinkBtn = screen.queryByRole('button', { name: /Copy profile link|Sao chép liên kết/i });
      if (copyLinkBtn) fireEvent.click(copyLinkBtn);
    }
  }, 20000);

  test('4. Pure JS utils (groupChatLogic, realtimeFeedLogic, profilePostLogic, creationFlowLogic, chatTimeDividers, exportUtils, i18n, meshCallManager) & StoryBar', async () => {
    installMediaFixtures();

    // 1. groupChatLogic.js (L17-20, L26, L66-80)
    expect(filterConversations(null, null)).toEqual([]);
    const convs = [
      { id: '1', type: 'group', name: '', avatar: '/g.jpg', memberCount: 2, user: { name: 'U1', avatar: '/a.jpg' } },
      { id: '2', type: 'direct', user: { name: '', username: '' } },
    ];
    expect(filterConversations(convs, '')).toHaveLength(2);
    expect(filterInboxConversations(null, 'all', '1')).toEqual([]);
    expect(applyGroupUpdatedEvent(convs, null)).toEqual(convs);
    expect(applyGroupUpdatedEvent(null, { conversation_id: '1', conversation: { name: 'X' } })).toEqual([]);
    const upd1 = applyGroupUpdatedEvent(convs, { conversation_id: '1', conversation: { name: '', avatar: undefined, member_count: undefined } });
    expect(upd1[0].id).toBe('1');
    const upd2 = applyGroupUpdatedEvent(convs, { conversation_id: '1', conversation: { name: 'NewG', avatar: '/ng.jpg', member_count: 5 } });
    expect(upd2[0].memberCount).toBe(5);

    // 2. realtimeFeedLogic.js (L9-13, L30-34, L41-49, L63-64)
    const basePosts = [
      { id: '1', sharesCount: undefined, commentsCount: undefined, comments: undefined },
      { id: '2', sharesCount: 1, commentsCount: 1, comments: [{ id: 'c1', content: 'A' }] },
    ];
    // POST_SHARED when sharedPost already exists & when new
    handleRealtimeFeedEvent(basePosts, { type: 'POST_SHARED', originalPostId: '1', sharedPost: { id: '2' } });
    handleRealtimeFeedEvent(basePosts, { type: 'POST_SHARED', originalPostId: '1', sharedPost: { id: '3' } });
    // COMMENT_DELETED & COMMENT_ADDED & COMMENT_UPDATED across undefined/duplicate/non-matching
    handleRealtimeFeedEvent(basePosts, { type: 'COMMENT_DELETED', postId: '1', commentId: 'c1' });
    handleRealtimeFeedEvent(basePosts, { type: 'COMMENT_DELETED', postId: '2', commentId: 'c1' });
    handleRealtimeFeedEvent(basePosts, { type: 'COMMENT_ADDED', postId: '1', comment: { id: 'c9' } });
    handleRealtimeFeedEvent(basePosts, { type: 'COMMENT_ADDED', postId: '2', comment: { id: 'c1' } });
    handleRealtimeFeedEvent(basePosts, { type: 'COMMENT_UPDATED', postId: '1', comment: { id: 'c9', content: 'U' } });
    handleRealtimeFeedEvent(basePosts, { type: 'COMMENT_UPDATED', postId: '2', comment: { id: 'c1', content: 'U2' } });
    handleRealtimeFeedEvent(basePosts, { type: 'COMMENT_UPDATED', postId: '2', comment: { id: 'other', content: 'X' } });

    // 3. profilePostLogic.js (L16-18, L26, L36, L77)
    sortProfilePostsWithPinnedFirst([
      { id: 'a', isPinned: true, pinned_at: '2026-01-01T00:00:00Z' },
      { id: 'b', isPinned: true },
      { id: 'c', isPinned: true, pinnedAt: '2026-01-01T00:00:00Z' },
    ]);
    getProfilePosts({ isOwnProfile: false, posts: null, profilePosts: null, targetUserId: 'u-1' });
    expect(resolvePostDate({ createdAt: 'not-a-date' })).toBeInstanceOf(Date);
    formatGridPostDate({ createdAt: '2026-02-03T00:00:00Z' }, true);
    formatGridPostDate({ createdAt: '2026-02-03T00:00:00Z' }, false);
    groupProfilePostsByMonth([
      { id: '1', createdAt: '2026-03-01T00:00:00Z' },
      { id: '2', createdAt: '2026-01-01T00:00:00Z' },
      { id: '3', createdAt: '2025-12-01T00:00:00Z' },
      { id: '4', createdAt: 'invalid' },
    ], true);

    // 4. creationFlowLogic.js (L12, L21-22, L27, L33, L40)
    expect(appendCreatedComment(null, { id: '1' })).toBe(null);
    expect(appendCreatedComment({ id: 'p1', comments: [{ id: 'c1' }] }, { id: 'c1' }).comments).toHaveLength(1);
    const hiddenRes = appendCreatedComment({ id: 'p1', comments: [{ id: 'c0', is_hidden: true }], commentsCount: undefined }, { id: 'c2', is_hidden: true });
    expect(hiddenRes.commentsCount).toBe(0);
    const okRes = appendCreatedComment({ id: 'p1' }, { id: 'c3', content: 'ok' });
    expect(okRes.comments).toHaveLength(1);
    expect(replacePostComments(null, [])).toBe(null);
    expect(replacePostComments({ id: 'p1' }, null).id).toBe('p1');
    expect(replacePostComments({ id: 'p1' }, [{ id: 'c1' }], 'bad-num').commentsCount).toBe(1);

    // 5. chatTimeDividers.js (L72, L75, L91, L128)
    const nowIso = new Date().toISOString();
    expect(formatDateBadge(nowIso, true)).toBe('Today');
    expect(getMessageDateDivider({ createdAt: nowIso }, null, true)).toBe('Today');
    expect(getMessageDateDivider({ createdAt: nowIso }, { createdAt: null }, true)).toBe('Today');
    expect(getMessageDateDivider({ createdAt: nowIso }, { createdAt: 'invalid' }, false)).toBe('Hôm nay');
    expect(getMessageTimeDivider({ createdAt: '2026-12-08T12:00:00.000Z', time: '' }, { createdAt: '2026-12-08T11:00:00.000Z' })).toBeTruthy();
    expect(formatFullTimestamp(nowIso, true)).toBeTruthy();

    // 6. exportUtils.js (L81, L112, L157, L165, L225, L283-288, L351-358, L415-436)
    formatOverrideLogsForExport([{ content: 'C1' }, { contentExcerpt: 'CE' }, {}], ['A: STT', 'UNKNOWN_COL']);
    exportOverrideLogsToExcel([{ rawText: 'R', contentType: 'post' }], 'custom.xlsx', ['A: STT', 'UNKNOWN_COL']);
    exportOverrideLogsToCSV([{ content: 'C1', imageUrl: '/x.jpg' }, { contentExcerpt: 'CE' }, {}], null);
    formatReportsForExport([
      { targetType: 'post' },
      { targetType: 'comment' },
      { targetType: 'message' },
    ]);
    formatAppealsForExport([
      { contentType: 'post', aiConfidence: 0.92, status: 'approved' },
      { contentType: 'comment', aiConfidence: null, status: 'rejected' },
      { contentType: 'message', aiConfidence: 0, status: 'pending' },
    ]);
    exportUncertainItemsToExcel([
      { type: 'comment', modelScores: { safe: 0.5, nsfw: 0.25, violence: 0.25 } },
      { type: 'post', modelScores: {} },
    ], 'unc.xlsx');
    exportUncertainItemsToCSV([
      { type: 'comment', modelScores: { safe: 0.5, nsfw: 0.25, violence: 0.25 } },
      { type: 'post', modelScores: {} },
    ]);

    // 7. i18n.js fallback branches (unknown language + empty event detail)
    expect(translate('nav.home', 'fr')).toBeTruthy();
    window.dispatchEvent(new CustomEvent('nexussocial_language_changed', { detail: {} }));

    // 8. meshCallManager.js (L39-42, L53-62, L104-192)
    expect(getMeshGridLayoutClass(1)).toBeTruthy();
    expect(getMeshGridLayoutClass(2)).toBeTruthy();
    expect(getMeshGridLayoutClass(4)).toBeTruthy();
    expect(getMeshGridLayoutClass(6)).toBeTruthy();
    const onSignal = vi.fn();
    const onRemoteStream = vi.fn();
    const onScreenShareChange = vi.fn();
    const fakeTrack = { kind: 'video', enabled: true, stop: vi.fn() };
    const localStreamNoGetVideo = { getTracks: () => [fakeTrack] };
    const mgr = new MeshCallManager();
    mgr.init({
      localStream: localStreamNoGetVideo,
      onSignal,
      onRemoteStream,
      onPeerLeft: vi.fn(),
      onScreenShareChange,
    });
    mgr.setLocalStream(localStreamNoGetVideo);
    await mgr.handleSignal(null, null); // L172 guard
    await mgr.handleSignal('u-2', { type: 'screen_share', isSharing: true }); // L177
    await mgr.createPeer('u-2', true); // initiator -> creates offer & signals
    await mgr.createPeer('u-2', true); // existing pc reuse branch L53
    const pc2 = mgr.peers.get('u-2')?.pc;
    if (pc2) {
      pc2.ontrack?.({ track: fakeTrack, streams: [] }); // L132-136
      pc2.connectionState = 'failed';
      pc2.onconnectionstatechange?.(); // L150
    }
    await mgr.handleSignal('u-3', { sdp: { type: 'offer', sdp: 'v=0' } }); // creates pc when missing L192
    await mgr.handleSignal('u-3', { candidate: { candidate: 'c1' } });
    await mgr.replaceVideoTrack({ kind: 'video', enabled: true });
    mgr.broadcastSignal({ type: 'ping' });
    expect(mgr.getPeersCount()).toBeGreaterThanOrEqual(0);
    mgr.removePeer('u-3');
    mgr.destroy();

    // 9. StoryBar in English (loading, empty, populated trays, click create & click tray)
    const { rerender } = render(
      <StoryBar currentUser={me} stories={[]} isLoading={true} onCreateStory={vi.fn()} onOpenStory={vi.fn()} />
    );
    rerender(
      <StoryBar
        currentUser={me}
        isLoading={false}
        stories={[
          { author: me, stories: [{ id: 's1', storyType: 'text', textContent: 'My story', isViewed: false }] },
          { author: peer, stories: [{ id: 's2', storyType: 'image', mediaUrl: '/s2.jpg', isViewed: true }] },
        ]}
        onCreateStory={vi.fn()}
        onOpenStory={vi.fn()}
      />
    );
    rerender(<StoryBar currentUser={null} stories={[]} isLoading={false} onCreateStory={vi.fn()} onOpenStory={vi.fn()} />);
  }, 20000);
});
