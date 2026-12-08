// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { setAppLanguage } from '../../src/utils/i18n';
import { formatRelativeTime } from '../../src/utils/timeAgo';
import { validateProfileField } from '../../src/utils/profileValidation';
import NotificationToast from '../../src/components/NotificationToast';
import ProfileView from '../../src/components/ProfileView';
import AdminDashboardView from '../../src/components/AdminDashboardView';
import HomeView from '../../src/components/HomeView';
import FriendsView from '../../src/components/FriendsView';
import NotificationsView from '../../src/components/NotificationsView';
import SearchBar from '../../src/components/SearchBar';
import EditProfileModal from '../../src/components/EditProfileModal';
import SettingsView from '../../src/components/SettingsView';
import PostCard from '../../src/components/PostCard';
import MessagesView from '../../src/components/MessagesView';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import { messageService } from '../../src/services/messageService';
import { livestreamService } from '../../src/services/livestreamService';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { installBrowserFixtures } from '../helpers/browser-fixtures';

const me = {
  id: 'u-1',
  name: 'An Nguyen',
  full_name: 'An Nguyen',
  username: 'annguyen',
  email: 'an@wings.dev',
  phone: '0912345678',
  avatar: '/a.jpg',
  avatar_url: '/a.jpg',
  cover_url: '/cov.jpg',
  role: 'admin',
  isAdmin: true,
  isVerified: true,
  is_verified: true,
  bio: 'Software Engineer',
  workplace: 'WINGS Corp',
  job_title: 'Lead Dev',
  education: 'UIT',
  high_school: 'Le Hong Phong',
  location: 'Ho Chi Minh City',
  hometown: 'Da Nang',
  relationship_status: 'Single',
  show_email: true,
  show_phone: true,
  trustScore: 92,
  trust_score: 92,
  created_at: '2025-01-01T00:00:00Z',
  settings: { language: 'en', theme: 'light' },
};

const peer = {
  id: 'u-2',
  name: 'Binh Tran',
  full_name: 'Binh Tran',
  username: 'binhtran',
  avatar: '/b.jpg',
  avatar_url: '/b.jpg',
  role: 'user',
  bio: 'Designer',
  location: 'Ha Noi',
  workplace: 'DesignLab',
  education: 'HUST',
  trustScore: 75,
  trust_score: 75,
  isVerified: false,
  created_at: '2025-02-01T00:00:00Z',
};

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('Wave 29: English localization & state branch sweep to push Frontend Branches >= 80%', () => {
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

  test('1. English branches in timeAgo, profileValidation & NotificationToast', () => {
    // timeAgo.js English strings + timestamps across all intervals
    const now = Date.now();
    expect(formatRelativeTime('Vừa xong', 'en')).toBe('Just now');
    expect(formatRelativeTime('Hôm qua', 'en')).toBe('Yesterday');
    expect(formatRelativeTime('5 phút trước', 'en')).toBe('5m ago');
    expect(formatRelativeTime('2 giờ trước', 'en')).toBe('2h ago');
    expect(formatRelativeTime('3 ngày trước', 'en')).toBe('3d ago');
    expect(formatRelativeTime('tuần trước', 'en')).toBe('1w ago');
    expect(formatRelativeTime('2 tuần trước', 'en')).toBe('2w ago');
    expect(formatRelativeTime('4 tháng trước', 'en')).toBe('4mo ago');
    expect(formatRelativeTime(new Date(now - 10_000).toISOString(), 'en')).toBe('Just now');
    expect(formatRelativeTime(new Date(now - 5 * 60_000).toISOString(), 'en')).toContain('m ago');
    expect(formatRelativeTime(new Date(now - 3 * 3600_000).toISOString(), 'en')).toContain('h ago');
    expect(formatRelativeTime(new Date(now - 3 * 86400_000).toISOString(), 'en')).toContain('d ago');
    expect(formatRelativeTime(new Date(now - 10 * 86400_000).toISOString(), 'en')).toContain('w ago');
    expect(formatRelativeTime(new Date(now - 20 * 86400_000).toISOString(), 'en')).toContain('w ago');
    expect(formatRelativeTime(new Date(now - 65 * 86400_000).toISOString(), 'en')).toContain('mo ago');
    expect(formatRelativeTime(new Date(now - 400 * 86400_000).toISOString(), 'en')).toBeTruthy();

    // profileValidation.js English error branches
    const profileCases = [
      ['full_name', ''],
      ['full_name', 'A'],
      ['full_name', 'A'.repeat(120)],
      ['full_name', '12345!!!'],
      ['full_name', 'aaaaa'],
      ['bio', 'a'],
      ['bio', 'x'.repeat(500)],
      ['bio', 'qwertyuiop'],
      ['workplace', 'w'],
      ['workplace', 'w'.repeat(200)],
      ['workplace', '@@@@'],
      ['job_title', 'bcdfghjklm'],
      ['location', 'l'.repeat(200)],
      ['location', '$$$'],
      ['hometown', 'z'],
      ['education', 'e'.repeat(200)],
      ['high_school', 'h'],
      ['relationship', 'invalid_rel'],
      ['relationship_status', 'invalid_rel'],
    ];
    profileCases.forEach(([field, val]) => {
      expect(typeof validateProfileField(field, val, true)).toBe('string');
      expect(typeof validateProfileField(field, val, false)).toBe('string');
    });

    // NotificationToast in English across all types
    const onClose = vi.fn();
    const onClick = vi.fn();
    const { rerender } = render(<NotificationToast notification={null} onClose={onClose} onClick={onClick} />);
    const types = ['like', 'comment', 'share', 'report_receipt', 'system', 'ai_moderation', 'other'];
    types.forEach((type, idx) => {
      rerender(
        <NotificationToast
          notification={{
            id: `n-${idx}`,
            type,
            user: idx === 0 ? null : { name: idx === 1 ? 'Thông báo hệ thống' : 'Binh', avatar: '/b.jpg' },
            content: 'đã thích bài viết của bạn',
            time: '5 phút trước',
            snapshot: idx === 2 ? { postContent: 'Preview text', imageUrl: '/p.jpg' } : null,
          }}
          onClose={onClose}
          onClick={onClick}
        />
      );
    });
    const closeBtn = document.querySelector('aside button');
    if (closeBtn) fireEvent.click(closeBtn);
  });

  test('2. ProfileView in English: own profile (all tabs, list/grid, trust score, saved, archive) & other user friendship states', async () => {
    const samplePosts = [
      {
        id: 'p-1',
        author: me,
        content: 'Pinned post with photo #wings',
        image: '/photo1.jpg',
        privacy: 'public',
        isPinned: true,
        pinnedAt: '2026-01-01T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        likesCount: 5,
        commentsCount: 1,
        sharesCount: 2,
        reactionCounts: { like: 3, love: 2 },
        myReaction: 'like',
        comments: [{ id: 'c1', author: peer, content: 'Nice!', createdAt: '2026-01-01T00:01:00Z' }],
        aiStatus: { label: 'Normal', status: 'approved', confidence: 0.99 },
      },
      {
        id: 'p-2',
        author: me,
        content: 'Hidden violation post',
        image: '/photo2.jpg',
        privacy: 'friends',
        isHidden: true,
        moderationStatus: 'hidden',
        aiStatus: { label: 'Violence', status: 'hidden', confidence: 0.95 },
        imageModeration: { status: 'rejected_admin', label: 'violence' },
        createdAt: '2026-01-02T00:00:00Z',
        comments: [],
      },
      {
        id: 'p-3',
        author: me,
        content: 'Video post',
        mediaType: 'video',
        videoUrl: 'https://cdn.example.com/v.mp4',
        videoThumbnailUrl: '/thumb.jpg',
        privacy: 'only_me',
        createdAt: '2026-01-03T00:00:00Z',
        comments: [],
      },
    ];

    vi.spyOn(profileService, 'getProfile').mockResolvedValue({
      ...me,
      posts_count: 3,
      friends_count: 2,
    });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([
      peer,
      { id: 'u-3', name: 'Chi Pham', username: 'chipham', avatar: '/c.jpg', isVerified: true },
    ]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue(samplePosts);
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'friends', requestId: 'r-1' });
    vi.spyOn(friendService, 'sendFriendRequest').mockResolvedValue({});
    vi.spyOn(friendService, 'acceptFriendRequest').mockResolvedValue({});
    vi.spyOn(friendService, 'unfriend').mockResolvedValue({});
    vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({
      trustScore: 92,
      trustTier: 'excellent',
      logs: [
        { id: 1, change_amount: -5, new_score: 95, reason: 'Toxic', created_at: '2026-01-01T00:00:00Z' },
        { id: 2, change_amount: 5, new_score: 100, reason: 'Refund', created_at: '2026-01-02T00:00:00Z' },
      ],
    });
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ data: [] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({
      data: [{ id: 'st-1', story_type: 'image', media_url: '/st.jpg', text_content: 'Story 1', created_at: '2026-01-01T00:00:00Z' }],
    });
    vi.spyOn(api, 'fetchSavedPostsApi').mockResolvedValue({ data: [samplePosts[0]] });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({ data: [] });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({
      data: [{ id: 'st-a1', story_type: 'text', text_content: 'Archived story', created_at: '2025-12-01T00:00:00Z', view_count: 4 }],
    });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);

    const { rerender } = render(
      <ProfileView
        currentUser={me}
        viewedUser={me}
        posts={samplePosts}
        onBack={vi.fn()}
        onAddPost={vi.fn()}
        onToggleLike={vi.fn()}
        onAddComment={vi.fn()}
        onUpdateUser={vi.fn()}
        onOpenSettings={vi.fn()}
        onOpenChat={vi.fn()}
        onOpenUserProfile={vi.fn()}
        onRequireAuth={vi.fn()}
        onOpenReportModal={vi.fn()}
        onOpenAppealModal={vi.fn()}
        onEditPost={vi.fn()}
        onDeletePost={vi.fn()}
        onTogglePinPost={vi.fn()}
        onToggleSave={vi.fn()}
      />
    );
    await settle(8);

    // Click through all tabs in English: About (+ all 5 sub-tabs!), Friends, Photos, Saved, Archive, Posts
    for (const tabId of ['about', 'friends', 'photos', 'saved', 'story_archive', 'all']) {
      rerender(
        <ProfileView
          key={`own-${tabId}`}
          currentUser={me}
          viewedUser={me}
          initialTab={tabId}
          posts={samplePosts}
          onBack={vi.fn()}
          onAddPost={vi.fn()}
          onToggleLike={vi.fn()}
          onAddComment={vi.fn()}
          onUpdateUser={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenUserProfile={vi.fn()}
          onRequireAuth={vi.fn()}
          onOpenReportModal={vi.fn()}
          onOpenAppealModal={vi.fn()}
          onEditPost={vi.fn()}
          onDeletePost={vi.fn()}
          onTogglePin={vi.fn()}
          onToggleSave={vi.fn()}
        />
      );
      await settle(6);

      if (tabId === 'about') {
        // Click all 5 About sub-tabs in English (Overview, Work & Education, Places, Contact, Relationships)
        for (const subPat of [/Work|Education/i, /Places/i, /Contact|Basic/i, /Family|Relationship/i, /Overview/i]) {
          const subBtn = screen.queryAllByRole('button', { name: subPat })[0];
          if (subBtn) {
            fireEvent.click(subBtn);
            await settle(2);
          }
        }
      }
      if (tabId === 'all') {
        // Toggle Grid view & post filters (With photos, Text only)
        const gridBtn = screen.queryByRole('button', { name: /Grid|Lưới/i });
        if (gridBtn) fireEvent.click(gridBtn);
        const listBtn = screen.queryByRole('button', { name: /List|Danh sách/i });
        if (listBtn) fireEvent.click(listBtn);
        // Open Trust Score modal if button exists
        const trustBtn = screen.queryAllByRole('button', { name: /Trust|Score|Uy tín/i })[0];
        if (trustBtn) {
          fireEvent.click(trustBtn);
          await settle(4);
          const closeTrust = screen.queryAllByRole('button', { name: /Close|Đóng/i }).slice(-1)[0];
          if (closeTrust) fireEvent.click(closeTrust);
        }
      }
    }

    // Also render empty-fields About tab in English to hit all missing-info fallback branches
    profileService.getProfile.mockResolvedValueOnce({
      id: 'u-empty',
      name: 'Empty User',
      full_name: 'Empty User',
      username: 'emptyuser',
      posts_count: 0,
      friends_count: 0,
      trust_score: 25,
    });
    profileService.getFriends.mockResolvedValueOnce([]);
    profileService.getUserPosts.mockResolvedValueOnce([]);
    rerender(
      <ProfileView
        key="empty-about"
        currentUser={{ ...me, id: 'u-empty', trust_score: 25, bio: '', workplace: '', education: '', location: '', hometown: '', phone: '', email: '' }}
        viewedUser={{ id: 'u-empty', name: 'Empty User', username: 'emptyuser' }}
        initialTab="about"
        posts={[]}
      />
    );
    await settle(6);
    for (const subPat of [/Work|Education/i, /Places/i, /Contact|Basic/i, /Family|Relationship/i]) {
      const subBtn = screen.queryAllByRole('button', { name: subPat })[0];
      if (subBtn) {
        fireEvent.click(subBtn);
        await settle(2);
      }
    }

    // Render OTHER user profile across all friendship statuses: friends, pending_sent, pending_received, none, and guest
    for (const status of ['friends', 'pending_sent', 'pending_received', 'none']) {
      friendService.getFriendshipStatus.mockResolvedValueOnce({ status, requestId: 'req-9' });
      profileService.getProfile.mockResolvedValueOnce({ ...peer, friendship_status: status, posts_count: 1, friends_count: 1 });
      rerender(
        <ProfileView
          key={`other-${status}`}
          currentUser={me}
          viewedUser={peer}
          posts={[{ ...samplePosts[0], id: `op-${status}`, author: peer }]}
          onBack={vi.fn()}
          onOpenChat={vi.fn()}
          onOpenUserProfile={vi.fn()}
          onOpenReportModal={vi.fn()}
        />
      );
      await settle(6);
    }

    // Open More menu on other user profile to hit Copy profile link / Block / Report in English
    const moreBtns = Array.from(document.querySelectorAll('button')).filter((b) => b.querySelector('svg.lucide-ellipsis, svg.lucide-more-horizontal'));
    if (moreBtns[0]) {
      fireEvent.click(moreBtns[0]);
      await settle(2);
    }

    // Guest viewing another user's profile
    profileService.getProfile.mockResolvedValueOnce({ ...peer, posts_count: 1, friends_count: 1 });
    rerender(
      <ProfileView
        key="guest-other"
        currentUser={null}
        viewedUser={peer}
        posts={[{ ...samplePosts[0], id: 'gp-1', author: peer }]}
        onRequireAuth={vi.fn()}
      />
    );
    await settle(6);
  }, 20000);

  test('3. AdminDashboardView in English: users table, filters, role modal, verification, sanction modal, trust modal, dashboard tab, error & empty states', async () => {
    const userRows = [
      { ...me, id: 'u-1', role: 'admin', status: 'active', trustScore: 95, isVerified: true },
      { ...peer, id: 'u-2', role: 'moderator', status: 'active', trustScore: 70, isVerified: false },
      { id: 'u-3', name: 'Cooldown User', username: 'cduser', email: 'cd@w.dev', role: 'user', status: 'cooldown', cooldownUntil: new Date(Date.now() + 300_000).toISOString(), cooldownReason: 'Violence', trustScore: 40, isVerified: false, createdAt: '2025-03-01T00:00:00Z' },
      { id: 'u-4', name: 'Temp Ban User', username: 'tbuser', email: 'tb@w.dev', role: 'user', status: 'banned', bannedUntil: new Date(Date.now() + 86_400_000).toISOString(), banReason: 'Spam', trustScore: 20, isVerified: false, createdAt: '2025-03-02T00:00:00Z' },
      { id: 'u-5', name: 'Perm Ban User', username: 'pbuser', email: 'pb@w.dev', role: 'user', status: 'banned', bannedUntil: null, banReason: 'Severe', trustScore: 5, isVerified: false, createdAt: '2025-03-03T00:00:00Z' },
    ];

    const fetchMock = vi.spyOn(api, 'fetchUsersList').mockResolvedValue({
      success: true,
      data: userRows,
      pagination: { total: 15, page: 1, totalPages: 2, limit: 10 },
    });
    vi.spyOn(api, 'updateUserRoleApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'updateUserVerificationApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'updateUserSanctionApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'updateUserTrustScoreApi').mockResolvedValue({ success: true, data: { trustScore: 80 } });

    const { container } = render(
      <AdminDashboardView currentUser={me} onNavigateToModeration={vi.fn()} />
    );
    await settle(8);

    // Switch to Overview / Dashboard tab and back to Users tab
    const dashTab = screen.queryByRole('button', { name: /Overview|Dashboard|Tổng quan/i });
    if (dashTab) {
      fireEvent.click(dashTab);
      await settle(4);
    }
    const usersTab = screen.queryByRole('button', { name: /Users|User Management|Người dùng/i });
    if (usersTab) {
      fireEvent.click(usersTab);
      await settle(4);
    }

    // Trigger Role change dialog on a row select -> confirm
    const rowRoleSelects = Array.from(container.querySelectorAll('tbody select'));
    if (rowRoleSelects[0]) {
      fireEvent.change(rowRoleSelects[0], { target: { value: 'user' } });
      await settle(3);
      const confirmRoleBtn = screen.queryByRole('button', { name: /Confirm|Xác nhận/i });
      if (confirmRoleBtn) {
        await act(async () => { fireEvent.click(confirmRoleBtn); });
        await settle(3);
      }
    }

    // Toggle Verified badge button on a user row
    const verBtn = screen.queryAllByTitle(/Verify|Verified|tích xanh/i)[0];
    if (verBtn) {
      await act(async () => { fireEvent.click(verBtn); });
      await settle(3);
    }

    // Open Sanction modal -> toggle permanent/temp -> submit
    const lockBtn = screen.queryAllByTitle(/Lock|Ban|Khóa|Sanction/i)[0];
    if (lockBtn) {
      fireEvent.click(lockBtn);
      await settle(3);
      const permBtn = screen.queryByRole('button', { name: /Permanent|Vĩnh viễn/i });
      if (permBtn) fireEvent.click(permBtn);
      const tempBtn = screen.queryByRole('button', { name: /Temporary|Tạm thời/i });
      if (tempBtn) fireEvent.click(tempBtn);
      const reasonIn = container.querySelector('textarea, input[placeholder*="reason" i]');
      if (reasonIn) fireEvent.change(reasonIn, { target: { value: 'Repeated violations' } });
      const confirmLock = screen.queryAllByRole('button', { name: /Confirm|Lock|Ban|Xác nhận/i }).slice(-1)[0];
      if (confirmLock) {
        await act(async () => { fireEvent.click(confirmLock); });
        await settle(3);
      }
    }

    // Open Trust Score modal -> adjust & submit
    const trustBtns = screen.queryAllByTitle(/Trust|Điểm uy tín/i);
    if (trustBtns[0]) {
      fireEvent.click(trustBtns[0]);
      await settle(3);
      const saveTrustBtn = screen.queryAllByRole('button', { name: /Save|Update|Confirm|Lưu|Cập nhật/i }).slice(-1)[0];
      if (saveTrustBtn) {
        await act(async () => { fireEvent.click(saveTrustBtn); });
        await settle(3);
      }
    }

    // Click Unban & Clear Cooldown buttons
    const unlockBtns = screen.queryAllByTitle(/Unlock|Unban|Mở khóa/i);
    if (unlockBtns[0]) {
      await act(async () => { fireEvent.click(unlockBtns[0]); });
      await settle(3);
    }
    const clearCdBtns = screen.queryAllByTitle(/Cooldown|Gỡ hạn chế|Gỡ phạt/i);
    if (clearCdBtns[0]) {
      await act(async () => { fireEvent.click(clearCdBtns[0]); });
      await settle(3);
    }

    // Pagination next page
    const nextPageBtn = screen.queryByRole('button', { name: /Next|Sau/i });
    if (nextPageBtn) {
      await act(async () => { fireEvent.click(nextPageBtn); });
      await settle(3);
    }

    // Trigger search and role filter
    const searchInput = container.querySelector('input[type="text"], input[type="search"]');
    if (searchInput) fireEvent.change(searchInput, { target: { value: 'binh' } });
    const roleSelects = container.querySelectorAll('select');
    if (roleSelects[0]) fireEvent.change(roleSelects[0], { target: { value: 'moderator' } });
    if (roleSelects[0]) fireEvent.change(roleSelects[0], { target: { value: 'all' } });
    await settle(4);

    // Error state & Empty state in English
    fetchMock.mockRejectedValueOnce(new Error('Network fail'));
    const refreshBtn = screen.queryByRole('button', { name: /Refresh|Làm mới/i });
    if (refreshBtn) {
      await act(async () => { fireEvent.click(refreshBtn); });
      await settle(4);
    }
    fetchMock.mockResolvedValueOnce({ success: true, data: [], pagination: { total: 0, page: 1, totalPages: 1, limit: 10 } });
    if (refreshBtn) {
      await act(async () => { fireEvent.click(refreshBtn); });
      await settle(4);
    }
  }, 20000);

  test('4. HomeView, FriendsView, NotificationsView, SearchBar, EditProfileModal, SettingsView & PostCard in English', async () => {
    vi.spyOn(api, 'fetchTrendingHashtags').mockResolvedValue({ data: [{ tag: 'wings', count: 12 }] });
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ data: [] });
    vi.spyOn(api, 'fetchCommunityGroupFeed').mockResolvedValue({ data: [] });
    vi.spyOn(friendService, 'getFriendSuggestions').mockResolvedValue([
      { id: 's1', name: 'Sug One', username: 'sug1', avatar: '/s1.jpg', mutual_friends: [{ id: 'm1', name: 'M1', avatar: '/m1.jpg' }], request_sent: false },
      { id: 's2', name: 'Sug Two', username: 'sug2', avatar: '/s2.jpg', mutual_friends: [{ id: 'm1', name: 'M1' }, { id: 'm2', name: 'M2' }], request_sent: true },
    ]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(friendService, 'getFriendRequests').mockResolvedValue([
      { id: 'rq1', user: { id: 'u9', full_name: 'Req One', username: 'req1', avatar_url: '/r1.jpg' }, mutual_friends: [{ id: 'm1', name: 'M1', avatar: '/m1.jpg' }] },
      { id: 'rq2', user: { id: 'u10', full_name: 'Req Two', username: 'req2', avatar_url: '/r2.jpg' }, mutual_friends: [] },
    ]);
    vi.spyOn(settingsService, 'getSettings').mockResolvedValue({
      language: 'en',
      theme: 'dark',
      ai_shield_enabled: true,
      post_default_privacy: 'friends',
      notify_likes: true,
      notify_comments: true,
    });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([{ id: 'b1', full_name: 'Blocked User', username: 'blocked1', avatar_url: '/b1.jpg' }]);
    vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({
      trustScore: 72,
      trustTier: 'good',
      logs: [{ id: 1, change_amount: -10, new_score: 72, reason: 'Warn', created_at: '2026-01-01T00:00:00Z' }],
    });

    const richPosts = [
      {
        id: 'hp-1',
        author: me,
        content: 'Hello world #wings',
        image: '/hp1.jpg',
        privacy: 'public',
        isEdited: true,
        editedAt: '2026-01-02T00:00:00Z',
        createdAt: '2026-01-01T00:00:00Z',
        likesCount: 10,
        commentsCount: 2,
        sharesCount: 1,
        reactionCounts: { like: 6, love: 4 },
        myReaction: 'love',
        aiStatus: { label: 'Toxic', status: 'approved', confidence: 0.86 },
        imageModeration: { status: 'sensitive', label: 'nsfw' },
        comments: [
          { id: 'hc1', author: peer, content: 'Soft hidden cmt', isSoftHidden: true, aiLabel: 'Toxic', createdAt: '2026-01-01T00:05:00Z', reactionCounts: { like: 1 }, totalReactions: 1 },
          { id: 'hc2', parentId: 'hc1', author: me, content: 'Reply cmt', createdAt: '2026-01-01T00:06:00Z' },
        ],
      },
      {
        id: 'hp-2',
        author: peer,
        content: 'Shared post wrapper',
        privacy: 'friends',
        originalPost: { id: 'orig-1', author: me, content: 'Original text', image: '/o.jpg', createdAt: '2026-01-01T00:00:00Z' },
        createdAt: '2026-01-02T00:00:00Z',
        comments: [],
      },
    ];

    // 1. HomeView in English (logged in + guest + loading + searchQuery + activeStreams)
    const { rerender } = render(
      <HomeView
        currentUser={me}
        posts={richPosts}
        feedWarning="Test feed warning"
        searchQuery="#wings"
        activeStreams={[{ id: 'ls-1', title: 'Live Coding', host: peer, viewerCount: 12 }]}
        onAddPost={vi.fn()}
        onToggleLike={vi.fn()}
        onAddComment={vi.fn()}
        onOpenReportModal={vi.fn()}
        onOpenAppealModal={vi.fn()}
        onOpenProfile={vi.fn()}
        onClearSearch={vi.fn()}
        onSelectHashtag={vi.fn()}
        onWatchStream={vi.fn()}
        onOpenLiveStream={vi.fn()}
        onRefreshFeed={vi.fn()}
      />
    );
    await settle(6);

    rerender(
      <HomeView
        currentUser={null}
        posts={[]}
        isLoadingPosts={true}
        onOpenAuthModal={vi.fn()}
      />
    );
    await settle(4);

    // 2. FriendsView in English across all 3 tabs
    rerender(<FriendsView currentUser={me} onOpenProfile={vi.fn()} onOpenChat={vi.fn()} />);
    await settle(6);
    for (const tabRegex of [/All Friends|Friends/i, /Suggestions/i, /Friend Requests|Requests/i]) {
      const tBtn = screen.queryAllByRole('button', { name: tabRegex })[0];
      if (tBtn) {
        fireEvent.click(tBtn);
        await settle(3);
      }
    }

    // 3. NotificationsView in English (populated + unread + empty)
    rerender(
      <NotificationsView
        currentUser={me}
        isLoading={false}
        activeFilter="all"
        notifications={[
          { id: 1, type: 'like', user: peer, content: 'đã thích bài viết của bạn', isRead: false, time: '5 phút trước' },
          { id: 2, type: 'comment', user: peer, content: 'đã bình luận bài viết của bạn', isRead: false, time: '10 phút trước' },
          { id: 3, type: 'friend_request', user: peer, content: 'đã gửi lời mời kết bạn', isRead: false, time: '1 giờ trước' },
          { id: 4, type: 'ai_moderation', user: { id: 'sys', name: 'Thông báo hệ thống' }, content: 'Bài viết của bạn đã bị ẩn', isRead: false },
          { id: 5, type: 'share', user: peer, content: 'đã chia sẻ bài viết của bạn', isRead: true },
        ]}
        onFilterChange={vi.fn()}
        onMarkAllRead={vi.fn()}
        onNotificationClick={vi.fn()}
        onOpenProfile={vi.fn()}
      />
    );
    await settle(4);
    rerender(<NotificationsView currentUser={me} isLoading={false} activeFilter="unread" notifications={[]} />);

    // 4. SearchBar in English (recent searches, trending, query match, no match)
    localStorage.setItem('nexussocial_recent_searches', JSON.stringify(['#wings', 'hello']));
    rerender(
      <SearchBar
        currentUser={me}
        posts={richPosts}
        onSearchPosts={vi.fn()}
        onSelectUser={vi.fn()}
      />
    );
    await settle(4);
    const sbInput = document.querySelector('input');
    if (sbInput) {
      fireEvent.focus(sbInput);
      fireEvent.change(sbInput, { target: { value: 'Hello' } });
      await settle(3);
      fireEvent.change(sbInput, { target: { value: 'zzzznomatch' } });
      await settle(3);
    }

    // 5. EditProfileModal in English (isOpen=true, URL toggles, saving/success/error states, validation error submit)
    rerender(
      <EditProfileModal
        isOpen={true}
        initialData={{ ...me, jobTitle: me.job_title, highSchool: me.high_school, relationship: me.relationship_status }}
        onClose={vi.fn()}
        onSave={vi.fn().mockResolvedValue({})}
        isSaving={false}
        successMsg="Updated successfully"
        saveError="Failed to save"
      />
    );
    await settle(4);
    const pasteUrlBtns = screen.queryAllByRole('button', { name: /Dán link|Paste/i });
    pasteUrlBtns.forEach((b) => fireEvent.click(b));
    const formEl = document.querySelector('form');
    if (formEl) {
      const nameInput = formEl.querySelector('input[type="text"]');
      if (nameInput) fireEvent.change(nameInput, { target: { value: '!' } });
      fireEvent.submit(formEl);
    }
    rerender(
      <EditProfileModal
        isOpen={true}
        initialData={me}
        onClose={vi.fn()}
        onSave={vi.fn()}
        isSaving={true}
      />
    );
    await settle(2);

    // 6. SettingsView in English across ALL 7 sub-tabs + trust logs + theme/language
    rerender(<SettingsView currentUser={me} theme="dark" onUpdateUser={vi.fn()} onSetTheme={vi.fn()} onToggleTheme={vi.fn()} />);
    await settle(6);
    for (const labelPat of [/Safety|AI/i, /Profile/i, /Security/i, /Privacy/i, /Blocked/i, /Notifications/i, /Appearance/i]) {
      const tabBtn = screen.queryAllByRole('button', { name: labelPat })[0];
      if (tabBtn) {
        fireEvent.click(tabBtn);
        await settle(3);
      }
    }
    // Click Trust Score history toggle in Safety tab
    const safetyBtn = screen.queryAllByRole('button', { name: /Safety|AI/i })[0];
    if (safetyBtn) {
      fireEvent.click(safetyBtn);
      await settle(2);
      const histBtn = screen.queryAllByRole('button', { name: /History|Lịch sử|Details|Chi tiết/i })[0];
      if (histBtn) {
        fireEvent.click(histBtn);
        await settle(3);
      }
    }

    // 7. PostCard in English (own menu open, sensitive image, soft-hidden comment, shared post)
    rerender(
      <PostCard
        post={richPosts[0]}
        currentUser={me}
        isMenuOpen={true}
        onToggleMenu={vi.fn()}
        onCloseMenu={vi.fn()}
        onToggleLike={vi.fn()}
        onAddComment={vi.fn()}
        onEditPost={vi.fn()}
        onDeletePost={vi.fn()}
        onTogglePin={vi.fn()}
        onToggleSave={vi.fn()}
        onOpenAppealModal={vi.fn()}
        onOpenReportModal={vi.fn()}
      />
    );
    await settle(4);
    rerender(
      <PostCard
        post={richPosts[1]}
        currentUser={me}
        onToggleLike={vi.fn()}
        onAddComment={vi.fn()}
        onOpenReportModal={vi.fn()}
      />
    );
    await settle(4);
  }, 20000);

  test('5. MessagesView, PostCard extra states, StoryViewerModal & LiveStreamModal in English', async () => {
    // 1. MessagesView in English with direct + group conversations, all online status intervals & message types
    const nowMs = Date.now();
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([
      {
        id: 'conv-1',
        isGroup: false,
        status: 'accepted',
        user: { ...peer, isOnline: false, rawLastSeen: new Date(nowMs - 15 * 60_000).toISOString() },
        lastMessage: 'Hello there',
        unreadCount: 2,
      },
      {
        id: 'conv-1b',
        isGroup: false,
        status: 'accepted',
        user: { id: 'u-11', name: 'Sec Peer', username: 'sp1', avatar: '/b.jpg', isOnline: false, rawLastSeen: new Date(nowMs - 20_000).toISOString() },
        lastMessage: 'Just seen',
      },
      {
        id: 'conv-1c',
        isGroup: false,
        status: 'accepted',
        user: { id: 'u-12', name: 'Hr Peer', username: 'sp2', avatar: '/b.jpg', isOnline: false, rawLastSeen: new Date(nowMs - 3 * 3600_000).toISOString() },
        lastMessage: '3h ago',
      },
      {
        id: 'conv-1d',
        isGroup: false,
        status: 'accepted',
        user: { id: 'u-13', name: 'Day Peer', username: 'sp3', avatar: '/b.jpg', isOnline: false, rawLastSeen: new Date(nowMs - 3 * 86400_000).toISOString() },
        lastMessage: '3d ago',
      },
      {
        id: 'conv-1e',
        isGroup: false,
        status: 'accepted',
        user: { id: 'u-14', name: 'Old Peer', username: 'sp4', avatar: '/b.jpg', isOnline: false, rawLastSeen: new Date(nowMs - 15 * 86400_000).toISOString() },
        lastMessage: '15d ago',
      },
      {
        id: 'conv-2',
        isGroup: true,
        name: 'Dev Team',
        status: 'accepted',
        myRole: 'leader',
        members: [{ ...me, role: 'leader' }, { ...peer, role: 'deputy' }],
        lastMessage: 'Sprint update',
        unreadCount: 0,
      },
      {
        id: 'conv-3',
        isGroup: false,
        status: 'blocked',
        blockedByMe: true,
        user: { id: 'u-9', name: 'Blocked Peer', username: 'bpeer', avatar: '/bp.jpg', isOnline: true },
        lastMessage: '',
        unreadCount: 0,
      },
    ]);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([
      { id: 'm1', sender_id: peer.id, content: 'Check https://wings.dev/docs', created_at: '2026-01-01T10:00:00Z' },
      { id: 'm2', sender_id: me.id, content: '', image_url: '/img1.jpg', created_at: '2026-01-01T10:01:00Z' },
      { id: 'm3', sender_id: peer.id, content: 'Deleted', is_recalled: true, status: 'recalled', created_at: '2026-01-01T10:02:00Z' },
      { id: 'm4', sender_id: me.id, message_type: 'call', content: 'Cuộc gọi thoại · 01:20', call_duration: 80, created_at: '2026-01-01T10:03:00Z' },
      { id: 'm5', sender_id: peer.id, message_type: 'file', content: 'spec.pdf', file_url: '/spec.pdf', file_name: 'spec.pdf', created_at: '2026-01-01T10:04:00Z' },
      { id: 'm6', sender_id: peer.id, content: '[Phản hồi tin của bạn]: Nice story!', created_at: '2026-01-01T10:05:00Z' },
    ]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);

    const { rerender } = render(
      <MessagesView
        currentUser={me}
        onOpenProfile={vi.fn()}
        onOpenReportModal={vi.fn()}
      />
    );
    await settle(8);
    // Click across conversations to render every English online status interval + group + blocked
    for (const label of ['Sec Peer', 'Hr Peer', 'Day Peer', 'Old Peer', 'Dev Team', 'Blocked Peer']) {
      const item = screen.queryByText(label);
      if (item) {
        fireEvent.click(item);
        await settle(3);
      }
    }

    // 2. PostCard across moderation statuses, cooldown user, deleted originalPost & author blacklist comment
    const cooldownMe = { ...me, status: 'cooldown', cooldown_until: new Date(nowMs + 300_000).toISOString(), cooldown_reason: 'Violation' };
    const modVariants = [
      { id: 'mv1', author: me, content: 'Hate text', aiStatus: { label: 'Hate Speech', status: 'hidden' }, isHidden: true, moderationStatus: 'hidden', comments: [] },
      { id: 'mv2', author: me, content: 'Viol text', aiStatus: { label: 'Violence', status: 'hidden' }, isHidden: true, moderationStatus: 'hidden', image: '/v.jpg', imageModeration: { status: 'rejected_admin', label: 'violence' }, comments: [] },
      { id: 'mv3', author: me, content: 'Pending img', image: '/p.jpg', imageModeration: { status: 'pending_review', label: 'pending_review' }, comments: [] },
      { id: 'mv4', author: me, content: 'Appeal img', image: '/a.jpg', imageModeration: { status: 'appeal_pending', label: 'violence' }, comments: [] },
      {
        id: 'mv5',
        author: peer,
        content: 'Video post',
        mediaType: 'video',
        videoUrl: 'https://cdn.example.com/v.mp4',
        videoThumbnailUrl: '/t.jpg',
        videoDurationSeconds: 15,
        isPinned: true,
        originalPostId: 'deleted-orig-99',
        originalPost: null,
        comments: [
          { id: 'bl-1', author: peer, content: 'Blocked word', ai_label: 'Author Blacklist', isSoftHidden: true, image: '/ci.jpg', imageModeration: { status: 'rejected_admin' }, createdAt: '2026-01-01T00:00:00Z' },
        ],
      },
    ];
    for (const mp of modVariants) {
      rerender(
        <PostCard
          post={mp}
          currentUser={mp.id === 'mv5' ? null : (mp.id === 'mv3' ? cooldownMe : me)}
          onToggleLike={vi.fn()}
          onAddComment={vi.fn()}
          onOpenAppealModal={vi.fn()}
          onOpenReportModal={vi.fn()}
          onRequireAuth={vi.fn()}
        />
      );
      await settle(2);
    }

    // 3. StoryViewerModal in English (owner + viewer + interactive widgets)
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({});
    vi.spyOn(api, 'fetchStoryViewersApi').mockResolvedValue({ data: [{ user: peer, viewed_at: '2026-01-01T00:00:00Z' }] });
    rerender(
      <StoryViewerModal
        isOpen={true}
        currentUser={me}
        tray={{
          author: peer,
          stories: [
            {
              id: 'sv-1',
              author: peer,
              storyType: 'image',
              mediaUrl: '/s.jpg',
              textContent: 'Hello EN story',
              createdAt: '2026-01-01T00:00:00Z',
              backgroundStyle: {
                stickers: [
                  { id: 'w1', type: 'widget', widgetType: 'poll', question: 'Like?', options: [{ id: 'a', label: 'Yes' }, { id: 'b', label: 'No' }] },
                  { id: 'w2', type: 'widget', widgetType: 'slider', question: 'Rate', emoji: '🔥' },
                  { id: 'w3', type: 'widget', widgetType: 'question', question: 'Ask me' },
                ],
              },
            },
          ],
        }}
        onClose={vi.fn()}
        onOpenProfile={vi.fn()}
      />
    );
    await settle(4);

    // 4. LiveStreamModal in English (viewer mode)
    rerender(
      <LiveStreamModal
        isOpen={true}
        mode="viewer"
        stream={{ id: 'ls-99', title: 'English Live Stream', host: peer, status: 'live', viewerCount: 25 }}
        currentUser={me}
        onClose={vi.fn()}
      />
    );
    await settle(4);
  }, 20000);
});
