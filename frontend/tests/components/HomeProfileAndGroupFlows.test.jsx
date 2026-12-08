// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import HomeView from '../../src/components/HomeView';
import ProfileView from '../../src/components/ProfileView';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import PostCard from '../../src/components/PostCard';
import GroupPostCard from '../../src/components/GroupPostCard';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { messageService } from '../../src/services/messageService';
import { viewer, author, post as basePost, installBrowserFixtures } from '../helpers/browser-fixtures';

const moderatorUser = { ...viewer, id: 1, name: 'Kiểm Duyệt', username: 'mod1', role: 'admin', isVerified: true };
const otherUser = { ...author, id: 2, name: 'Nguyễn Văn B', username: 'vanb', bio: 'Yêu lập trình', location: 'Hà Nội', hometown: 'Nam Định', workplace: 'FPT', education: 'Bách Khoa' };

beforeEach(() => {
  installBrowserFixtures(moderatorUser);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  document.elementFromPoint = vi.fn(() => null);

  vi.spyOn(api, 'fetchTrendingHashtags').mockResolvedValue({ success: true, data: [{ tag: 'ai', count: 12 }, { tag: 'react', count: 8 }] });
  vi.spyOn(api, 'fetchStories').mockResolvedValue({
    success: true,
    data: [{ author: otherUser, hasUnviewedStories: true, stories: [{ id: 'st-1', isViewed: false, imageUrl: '/s1.jpg' }] }],
  });
  vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: [] });
  vi.spyOn(api, 'fetchSavedPostsApi').mockResolvedValue({ success: true, data: [] });
  vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({ success: true, data: [] });
  vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
  vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({ success: true, data: [] });
  vi.spyOn(friendService, 'getFriendSuggestions').mockResolvedValue([
    { id: 3, name: 'Gợi ý 1', username: 'g1', mutual_friends: [{ id: 9, name: 'C' }] },
    { id: 4, name: 'Gợi ý 2', username: 'g2', mutual_friends: [{ id: 9, name: 'C' }, { id: 10, name: 'D' }] },
  ]);
  vi.spyOn(friendService, 'getFollowingIds').mockResolvedValue([2]);
  vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([otherUser]);
  vi.spyOn(friendService, 'getFriendRequests').mockResolvedValue({ incoming: [], outgoing: [] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('HomeView, ProfileView, CommunityGroupsView, PostCard, GroupPostCard & OriginalPostModal flows', () => {
  test('HomeView handles guest state, logged-in shortcuts, trending error, feed filters, refresh spinner and group post callbacks', async () => {
    const onNavigate = vi.fn();
    const onOpenAiLab = vi.fn();
    const onRequireAuth = vi.fn();

    // 1. Guest state renders login/register prompt and triggers navigation/auth
    vi.spyOn(api, 'fetchTrendingHashtags').mockRejectedValueOnce(new Error('Network error'));
    const { rerender } = render(
      <HomeView
        currentUser={null}
        posts={[]}
        isLoadingPosts={true}
        onNavigate={onNavigate}
        onRequireAuth={onRequireAuth}
        onOpenAiLab={onOpenAiLab}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.queryAllByText(/Đăng nhập|Login/i).length).toBeGreaterThan(0);

    // 2. Logged-in state with mixed posts + group posts + focusedPostTarget + refresh spinner
    const onRefreshFeed = vi.fn();
    const posts = [
      { ...basePost, id: '101', author: moderatorUser, content: 'Bài viết công khai #react', createdAt: new Date().toISOString() },
      { ...basePost, id: '102', isGroupPost: true, groupId: 7, groupName: 'Nhóm Dev', canInteract: true, author: otherUser, content: 'Bài trong nhóm' },
    ];
    rerender(
      <HomeView
        currentUser={moderatorUser}
        posts={posts}
        isLoadingPosts={true}
        onRefreshFeed={onRefreshFeed}
        onNavigate={onNavigate}
        onRequireAuth={onRequireAuth}
        onOpenAiLab={onOpenAiLab}
        focusedPostTarget={{ postId: '101', timestamp: Date.now() }}
        refreshKey={1}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Trigger sidebar shortcuts + wheel events
    const profileButtons = screen.queryAllByText(moderatorUser.name);
    if (profileButtons[0]) fireEvent.click(profileButtons[0]);
    const aiLabBtns = screen.queryAllByText(/AI Lab|Thử nghiệm AI/i);
    if (aiLabBtns[0]) fireEvent.click(aiLabBtns[0]);

    // Feed filters + refresh
    const followingBtn = screen.queryByText(/Đang theo dõi|Following/i);
    if (followingBtn) fireEvent.click(followingBtn);
    const forYouBtn = screen.queryByText(/Dành cho bạn|For you/i);
    if (forYouBtn) fireEvent.click(forYouBtn);
    const refreshBtn = screen.queryByTitle(/Làm mới/i);
    if (refreshBtn) {
      expect(refreshBtn.disabled).toBe(true);
    }
  });

  test('ProfileView covers own tabs, viewMode, postFilter, about subtabs, quick uploads, and other-user friend/block actions', async () => {
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: moderatorUser });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([otherUser]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      { ...basePost, id: '201', author: moderatorUser, content: 'Bài ghim có ảnh', image: '/pic.jpg', isPinned: true, comments: [] },
      { ...basePost, id: '202', author: moderatorUser, content: 'Bài chỉ chữ', image: null, comments: [] },
    ]);
    vi.spyOn(profileService, 'uploadImage').mockResolvedValue({ url: '/uploaded.jpg' });
    vi.spyOn(profileService, 'updateProfile').mockResolvedValue({ success: true, data: moderatorUser });

    const onUpdateUser = vi.fn();
    const onOpenChat = vi.fn();
    const onToggleLike = vi.fn();
    const onAddPost = vi.fn();

    const { rerender } = render(
      <ProfileView
        currentUser={moderatorUser}
        viewedUser={moderatorUser}
        posts={[
          { ...basePost, id: '201', author: moderatorUser, content: 'Bài ghim có ảnh', image: '/pic.jpg', isPinned: true, comments: [] },
          { ...basePost, id: '202', author: moderatorUser, content: 'Bài chỉ chữ', image: null, comments: [] },
        ]}
        onBack={vi.fn()}
        onAddPost={onAddPost}
        onToggleLike={onToggleLike}
        onAddComment={vi.fn()}
        onUpdateUser={onUpdateUser}
        onOpenSettings={vi.fn()}
        onOpenChat={onOpenChat}
        onOpenUserProfile={vi.fn()}
        onRequireAuth={vi.fn()}
        initialTab="about"
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // About sub-tabs
    for (const label of ['Công việc & Học vấn', 'Nơi từng sống', 'Thông tin liên hệ', 'Gia đình & Mối quan hệ', 'Tổng quan']) {
      const btn = screen.queryByText(label);
      if (btn) fireEvent.click(btn);
    }

    // Switch through profile tabs: photos, reels, saved, story_archive, friends, all
    for (const tabLabel of ['Ảnh', 'Reels', 'Đã lưu', 'Kho lưu trữ tin', 'Bạn bè', 'Bài viết']) {
      const btns = screen.queryAllByText(new RegExp(`^${tabLabel}`));
      if (btns[0]) fireEvent.click(btns[0]);
    }

    // Toggle postFilter & viewMode (grid / list)
    for (const filterLabel of ['Đã ghim', 'Có ảnh', 'Chỉ văn bản', 'Tất cả']) {
      const fBtn = screen.queryByText(new RegExp(filterLabel));
      if (fBtn) fireEvent.click(fBtn);
    }
    const gridBtn = screen.queryByTitle(/Chế độ lưới|Dạng lưới/i);
    if (gridBtn) fireEvent.click(gridBtn);
    const listBtn = screen.queryByTitle(/Chế độ danh sách|Dạng danh sách/i);
    if (listBtn) fireEvent.click(listBtn);

    // Quick avatar upload
    const fileInputs = document.querySelectorAll('input[type="file"]');
    if (fileInputs[0]) {
      const imgFile = new File(['abc'], 'avatar.png', { type: 'image/png' });
      await act(async () => { fireEvent.change(fileInputs[0], { target: { files: [imgFile] } }); });
    }

    // View other user's profile: test friend, follow, message, block actions
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: otherUser });
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([]);
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'none', isFollowing: false });
    vi.spyOn(friendService, 'sendFriendRequest').mockResolvedValue({ success: true });
    vi.spyOn(friendService, 'cancelSentRequest').mockResolvedValue({ success: true });
    vi.spyOn(friendService, 'followUser').mockResolvedValue({ success: true });
    vi.spyOn(friendService, 'unfollowUser').mockResolvedValue({ success: true });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);
    vi.spyOn(settingsService, 'blockUser').mockResolvedValue({ success: true });
    vi.spyOn(settingsService, 'unblockUser').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'getOrCreateConversation').mockResolvedValue({ id: 'conv-2', participant: otherUser });

    rerender(
      <ProfileView
        currentUser={moderatorUser}
        viewedUser={otherUser}
        posts={[]}
        onBack={vi.fn()}
        onOpenChat={onOpenChat}
        onOpenUserProfile={vi.fn()}
        onRequireAuth={vi.fn()}
        initialTab="all"
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    const addFriendBtn = screen.queryByText('Thêm bạn bè');
    if (addFriendBtn) await act(async () => { fireEvent.click(addFriendBtn); });
    const msgBtn = screen.queryByText('Nhắn tin');
    if (msgBtn) await act(async () => { fireEvent.click(msgBtn); });
    const followBtn = screen.queryByText('Theo dõi');
    if (followBtn) await act(async () => { fireEvent.click(followBtn); });
    const blockBtn = screen.queryByText('Chặn');
    if (blockBtn) await act(async () => { fireEvent.click(blockBtn); });
  });

  test('CommunityGroupsView handles invalid group id, list errors, create dialog, group detail tabs and realtime events', async () => {
    const groupItem = {
      id: 12,
      name: 'Nhóm React VN',
      description: 'Chia sẻ kiến thức frontend',
      rules: 'Tôn trọng lẫn nhau',
      privacy: 'public',
      memberCount: 15,
      membershipStatus: 'active',
      currentRole: 'owner',
      postApprovalMode: 'manual',
    };
    const privateGroup = {
      id: 13,
      name: 'Nhóm Riêng Tư',
      description: 'Cần duyệt',
      privacy: 'private',
      memberCount: 5,
      membershipStatus: 'none',
    };

    const listSpy = vi.spyOn(api, 'fetchCommunityGroups')
      .mockRejectedValueOnce(new Error('Không thể tải nhóm'))
      .mockResolvedValue({ success: true, data: [groupItem, privateGroup] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: groupItem });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({
      success: true,
      data: [{ id: 501, groupId: 12, author: moderatorUser, content: 'Bài đầu tiên #react', aiLabel: 'Toxic', aiConfidence: 0.88, createdAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({
      success: true,
      data: [
        { id: 1, userId: 1, name: moderatorUser.name, username: moderatorUser.username, role: 'owner' },
        { id: 2, userId: 2, name: otherUser.name, username: otherUser.username, role: 'member' },
      ],
    });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({
      success: true,
      data: [{ id: 502, author: otherUser, content: 'Bài chờ duyệt', aiLabel: 'Normal', aiConfidence: 0.95, createdAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'joinCommunityGroup').mockResolvedValue({ success: true, data: { membershipStatus: 'pending' } });
    const createSpy = vi.spyOn(api, 'createCommunityGroup')
      .mockRejectedValueOnce(new Error('Trùng tên nhóm'))
      .mockResolvedValueOnce({ success: true, data: { ...groupItem, id: 99, name: 'Nhóm Mới Tạo' } });

    render(<CommunityGroupsView currentUser={moderatorUser} initialGroupId="invalid-id" onOpenProfile={vi.fn()} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getAllByText('Không thể tải nhóm').length).toBeGreaterThan(0);

    // Reload list successfully
    const retryBtn = screen.queryByText(/Tải lại|Thử lại/i);
    if (retryBtn) await act(async () => { fireEvent.click(retryBtn); });
    else fireEvent.change(screen.getByPlaceholderText('Tìm theo tên hoặc mô tả'), { target: { value: 'React' } });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Test saved tab then back to discover
    const savedTab = screen.queryByText('Bài đã lưu');
    if (savedTab) await act(async () => { fireEvent.click(savedTab); });
    for (const tabRx of [/^Nhóm của tôi/, /^Nhóm tôi quản lý/, /^Đã tham gia/, /^Khám phá \(/]) {
      const tb = screen.queryAllByText(tabRx)[0];
      if (tb) fireEvent.click(tb);
    }

    // Join private group
    const joinPrivate = screen.queryByText('Xin tham gia');
    if (joinPrivate) await act(async () => { fireEvent.click(joinPrivate); });

    // Open CreateGroupDialog, test error then create success
    const createOpenBtn = screen.queryByText('Tạo nhóm');
    if (createOpenBtn) {
      fireEvent.click(createOpenBtn);
      fireEvent.change(screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách'), { target: { value: 'Nhóm Test' } });
      fireEvent.click(screen.getByText('Riêng tư'));
      fireEvent.click(screen.getByText('AI tự động duyệt bài an toàn'));
      await act(async () => { fireEvent.submit(screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách').closest('form')); });
      expect(screen.getByText('Trùng tên nhóm')).toBeTruthy();
      await act(async () => { fireEvent.submit(screen.getByPlaceholderText('Ví dụ: Cộng đồng yêu sách').closest('form')); });
      expect(createSpy).toHaveBeenCalledTimes(2);
    }

    // Open group detail & test panels + realtime event
    const openBtns = screen.queryAllByText('Xem nhóm');
    if (openBtns[0]) {
      await act(async () => { fireEvent.click(openBtns[0]); });
      expect(screen.getByText('Bài đầu tiên #react')).toBeTruthy();

      act(() => {
        window.dispatchEvent(new CustomEvent('nexussocial:group-realtime', {
          detail: { type: 'GROUP_POST_CREATED', groupId: 12, post: { id: 503, groupId: 12, author: otherUser, content: 'Bài realtime' } },
        }));
      });
      expect(screen.getByText('Bài realtime')).toBeTruthy();

      for (const panelLabel of ['Thành viên', 'Duyệt bài', 'Cài đặt']) {
        const pBtn = screen.queryByText(new RegExp(`^${panelLabel}`));
        if (pBtn) fireEvent.click(pBtn);
      }
    }
    expect(listSpy).toHaveBeenCalled();
  });

  test('PostCard, GroupPostCard & OriginalPostModal exercise cooldown, pin, appeals, long-press reactions and sensitive unblur', async () => {
    vi.useFakeTimers();
    vi.spyOn(api, 'togglePinPostApi').mockResolvedValue({ success: true, isPinned: true, pinnedAt: new Date().toISOString() });
    vi.spyOn(api, 'appealPostModeration').mockResolvedValue({ success: true, data: { appealedAt: new Date().toISOString() } });
    vi.spyOn(api, 'appealCommentModeration').mockResolvedValue({ success: true, data: { appealedAt: new Date().toISOString() } });
    vi.spyOn(api, 'previewPostImage').mockResolvedValue({ category: 'VIOLATION', failed: false });

    const futureCooldown = new Date(Date.now() + 2 * 3600000 + 65000).toISOString();
    const postWithComments = {
      ...basePost,
      id: '301',
      author: moderatorUser,
      content: 'Bài cần ghim #wings',
      image: '/p301.jpg',
      imageModeration: { status: 'sensitive', noticeText: 'Ảnh nhạy cảm' },
      isPinned: false,
      comments: [
        {
          id: 'c-301',
          author: moderatorUser,
          content: 'Bình luận test',
          image: '/c301.jpg',
          imageModeration: { status: 'sensitive' },
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const { rerender } = render(
      <PostCard
        post={postWithComments}
        currentUser={{ ...moderatorUser, moderation_cooldown_until: futureCooldown }}
        isTargeted={true}
        targetType="comment"
        targetCommentId="c-301"
        onTogglePin={vi.fn()}
        onUpdatePost={vi.fn()}
        onAddComment={vi.fn()}
        onOpenLightbox={vi.fn()}
      />
    );
    act(() => { vi.advanceTimersByTime(1500); });

    // Open menu -> pin post
    const menuBtn = document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const pinBtn = screen.queryByText(/Ghim bài viết/);
      if (pinBtn) await act(async () => { fireEvent.click(pinBtn); });
    }

    // Comment image selection: invalid image -> alert, valid image -> remove
    const cmtFileInputs = document.querySelectorAll('input[type="file"]');
    if (cmtFileInputs[0]) {
      const badFile = new File(['x'], 'bad.txt', { type: 'text/plain' });
      fireEvent.change(cmtFileInputs[0], { target: { files: [badFile] } });
      expect(window.alert).toHaveBeenCalled();

      const goodFile = new File(['x'], 'good.jpg', { type: 'image/jpeg' });
      fireEvent.change(cmtFileInputs[0], { target: { files: [goodFile] } });
    }

    // OriginalPostModal render with sensitive post & sensitive comment + appeal post/comment
    const onClose = vi.fn();
    const onOpenProfile = vi.fn();
    rerender(
      <OriginalPostModal
        isOpen={true}
        post={{
          ...postWithComments,
          imageModeration: { status: 'rejected_hold', noticeText: 'Ảnh giữ lại chờ duyệt' },
          comments: [{
            id: 'c-302',
            author: moderatorUser,
            content: 'Bình luận bị giữ',
            image: '/c302.jpg',
            imageModeration: { status: 'rejected_hold', noticeText: 'Ảnh bình luận bị giữ' },
          }],
        }}
        currentUser={moderatorUser}
        onClose={onClose}
        onOpenProfile={onOpenProfile}
        onOpenLightbox={vi.fn()}
        onAddComment={vi.fn()}
      />
    );
    const appealBtns = screen.queryAllByText('Khiếu nại');
    for (const btn of appealBtns) {
      await act(async () => { fireEvent.click(btn); });
    }
    const profileBtn = screen.queryByText('Hồ sơ');
    if (profileBtn) fireEvent.click(profileBtn);
    expect(onOpenProfile).toHaveBeenCalled();

    // GroupPostCard long press & Escape modal test
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({ success: true, data: [] });
    rerender(
      <GroupPostCard
        post={{
          id: 801,
          groupId: 12,
          groupName: 'Nhóm React',
          author: moderatorUser,
          content: 'Bài group test',
          canInteract: true,
          commentsCount: 0,
        }}
        currentUser={moderatorUser}
        canInteract={true}
      />
    );
    const likeBtn = screen.queryAllByRole('button', { name: /Thích/i })[0];
    if (likeBtn) {
      fireEvent.pointerDown(likeBtn, { pointerType: 'touch', clientX: 10, clientY: 10 });
      act(() => { vi.advanceTimersByTime(300); });
      fireEvent.pointerMove(document, { clientX: 20, clientY: 10 });
      fireEvent.pointerCancel(document);
    }
    const cmtBtn = screen.queryAllByRole('button', { name: /Bình luận/i })[0];
    if (cmtBtn) {
      await act(async () => { fireEvent.click(cmtBtn); });
      fireEvent.keyDown(window, { key: 'Escape' });
    }
  });
});
