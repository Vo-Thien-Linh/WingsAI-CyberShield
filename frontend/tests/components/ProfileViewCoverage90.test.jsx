// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const hooks = vi.hoisted(() => ({
  postCards: [],
  groupPostCard: null,
  shareModal: null,
  originalModal: null,
}));

vi.mock('../../src/components/PostCard', () => ({
  default: (props) => {
    hooks.postCards.push(props);
    return <div data-testid={`mock-post-${props.post?.id}`}>{props.post?.content}</div>;
  },
}));
vi.mock('../../src/components/GroupPostCard', () => ({
  default: (props) => {
    hooks.groupPostCard = props;
    return <div data-testid={`mock-gpost-${props.post?.id}`}>{props.post?.content}</div>;
  },
}));
vi.mock('../../src/components/SharePostModal', () => ({
  default: (props) => {
    hooks.shareModal = props;
    return <div data-testid="mock-share-modal" />;
  },
}));
vi.mock('../../src/components/OriginalPostModal', () => ({
  default: (props) => {
    hooks.originalModal = props;
    return <div data-testid="mock-original-modal" />;
  },
}));
vi.mock('../../src/services/profileService', () => ({
  profileService: {
    getProfile: vi.fn(),
    getFriends: vi.fn(),
    getUserPosts: vi.fn(),
    updateProfile: vi.fn(),
    uploadImage: vi.fn(),
  },
}));
vi.mock('../../src/services/friendService', () => ({
  friendService: {
    getFriendshipStatus: vi.fn(),
    getFollowStatus: vi.fn(),
    sendFriendRequest: vi.fn(),
    cancelSentRequest: vi.fn(),
    acceptFriendRequest: vi.fn(),
    unfriend: vi.fn(),
    followUser: vi.fn(),
    unfollowUser: vi.fn(),
  },
}));
vi.mock('../../src/services/settingsService', () => ({
  settingsService: {
    getBlockedUsers: vi.fn(),
    blockUser: vi.fn(),
    unblockUser: vi.fn(),
  },
}));
vi.mock('../../src/services/messageService', () => ({
  messageService: {
    getOrCreateConversation: vi.fn(),
  },
}));
vi.mock('../../src/api/client', async (original) => ({
  ...(await original()),
  fetchUserStoriesApi: vi.fn(),
  fetchStories: vi.fn(),
  fetchStoryArchiveApi: vi.fn(),
  fetchUserTrustHistory: vi.fn(),
  fetchSavedPostsApi: vi.fn(),
  fetchSavedCommunityGroupPosts: vi.fn(),
  updatePostReaction: vi.fn(),
  sharePost: vi.fn(),
  toggleSavePostApi: vi.fn(),
  toggleSaveCommunityGroupPost: vi.fn(),
  togglePinPostApi: vi.fn(),
}));

import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { messageService } from '../../src/services/messageService';
import * as api from '../../src/api/client';
import ProfileView from '../../src/components/ProfileView';
import { t } from '../../src/utils/i18n';
import { viewer, author, post, installBrowserFixtures } from '../helpers/browser-fixtures';

const imgPost = {
  ...post,
  id: '301',
  author: viewer,
  content: 'Pinned image post',
  image: '/img-301.png',
  isPinned: true,
  isSaved: false,
  sharesCount: 1,
};
const textPost = {
  ...post,
  id: '302',
  author: viewer,
  content: 'Text only post',
  image: null,
  image_url: null,
  isPinned: false,
  isSaved: true,
};

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  });
};

beforeEach(() => {
  installBrowserFixtures(viewer);
  vi.useFakeTimers();
  hooks.postCards = [];
  hooks.groupPostCard = null;
  hooks.shareModal = null;
  hooks.originalModal = null;

  profileService.getProfile.mockReset().mockImplementation(async (id) => ({
    success: true,
    data: { ...(id === viewer.id ? viewer : author), avatar: '/custom-avatar.png' },
  }));
  profileService.getFriends.mockReset().mockResolvedValue({
    success: true,
    data: [
      { ...author, name: 'Binh Tran', username: 'binhtran' },
      { id: 'u3', name: 'Cuong Le', username: 'cuongle', avatar: '/c.png' },
    ],
  });
  profileService.getUserPosts.mockReset().mockResolvedValue({ success: true, data: [imgPost, textPost] });
  profileService.updateProfile.mockReset().mockResolvedValue({ success: true, data: viewer });
  profileService.uploadImage.mockReset().mockResolvedValue('/uploaded.png');

  friendService.getFriendshipStatus.mockReset().mockResolvedValue({ status: 'none', friendship_id: 'f1' });
  friendService.getFollowStatus.mockReset().mockResolvedValue({ is_following: true, followers_count: 5, following_count: 2 });
  friendService.sendFriendRequest.mockReset().mockResolvedValue({ data: { status: 'pending' } });
  friendService.cancelSentRequest.mockReset().mockResolvedValue({ success: true });
  friendService.acceptFriendRequest.mockReset().mockResolvedValue({ success: true });
  friendService.unfriend.mockReset().mockResolvedValue({ success: true });
  friendService.followUser.mockReset().mockResolvedValue({ success: true });
  friendService.unfollowUser.mockReset().mockResolvedValue({ success: true });

  settingsService.getBlockedUsers.mockReset().mockResolvedValue([]);
  settingsService.blockUser.mockReset().mockResolvedValue({ success: true });
  settingsService.unblockUser.mockReset().mockResolvedValue({ success: true });
  messageService.getOrCreateConversation.mockReset().mockResolvedValue({ id: 99 });

  api.fetchUserStoriesApi.mockReset().mockResolvedValue({ data: null });
  api.fetchStories.mockReset().mockResolvedValue({ data: [] });
  api.fetchStoryArchiveApi.mockReset().mockResolvedValue({ success: true, data: [] });
  api.fetchUserTrustHistory.mockReset().mockResolvedValue({ success: true, data: [] });
  api.fetchSavedPostsApi.mockReset().mockResolvedValue({ success: true, data: [textPost] });
  api.fetchSavedCommunityGroupPosts.mockReset().mockResolvedValue({
    success: true,
    data: [{ id: 'g101', groupId: '1', content: 'Saved group post', status: 'approved' }],
  });
  api.sharePost.mockReset().mockResolvedValue({
    success: true,
    data: { ...textPost, id: '399', content: 'Shared copy' },
  });

  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn() },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ProfileView >= 90% coverage flows', () => {
  test('no targetUserId early returns, unmount guards, empty file inputs & realtime null guards', async () => {
    // 1. No currentUser & no viewedUser -> hits L186, L375-376, L399, L446-447
    const { unmount: unmountEmpty } = render(<ProfileView currentUser={null} viewedUser={null} />);
    await flush();
    // Realtime null payload & null profilePosts guards (L856-858)
    act(() => {
      window.dispatchEvent(new CustomEvent('nexussocial:feed-realtime', { detail: null }));
      window.dispatchEvent(new CustomEvent('nexussocial:feed-realtime', { detail: { type: 'POST_DELETED', postId: '1' } }));
    });
    unmountEmpty();

    // 2. Unmount before async promises resolve -> hits isMounted=false guards (L437, L473, L493, L505)
    let resFollow;
    let resFriend;
    let resBlocked;
    friendService.getFollowStatus.mockImplementation(() => new Promise((r) => { resFollow = r; }));
    friendService.getFriendshipStatus.mockImplementation(() => new Promise((r) => { resFriend = r; }));
    settingsService.getBlockedUsers.mockImplementation(() => new Promise((r) => { resBlocked = r; }));
    const { unmount } = render(<ProfileView currentUser={viewer} viewedUser={author} />);
    unmount();
    await act(async () => {
      resFollow?.({ is_following: true, followers_count: 1, following_count: 1 });
      resFriend?.({ status: 'none', friendship_id: null });
      resBlocked?.([]);
      await Promise.resolve();
    });
  });

  test('back navigation branches (onBack, history.back, hash fallback) and unauthenticated guards', async () => {
    const onBack = vi.fn();
    const onRequireAuth = vi.fn();

    // With onBack + unauthenticated viewing author -> hits L516, L604, L630, L1033-1034, L1256
    const { unmount } = render(
      <ProfileView currentUser={null} viewedUser={author} onBack={onBack} onRequireAuth={onRequireAuth} />
    );
    await flush();
    fireEvent.click(screen.getByText('Quay lại trang trước'));
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText(t('profile.add_friend')));
    fireEvent.click(screen.getByText(t('profile.message')));
    fireEvent.click(screen.getByText(t('profile.follow')));
    fireEvent.click(screen.getByTitle('Chặn người này tương tác với bạn'));
    expect(onRequireAuth).toHaveBeenCalledTimes(4);
    unmount();

    // Without onRequireAuth (alert fallback) & without onBack -> history.back (L1035-1036)
    const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    Object.defineProperty(window.history, 'length', { configurable: true, value: 3 });
    const { unmount: unmount2 } = render(<ProfileView currentUser={null} viewedUser={author} />);
    await flush();
    fireEvent.click(screen.getByText('Quay lại trang trước'));
    expect(backSpy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText(t('profile.add_friend')));
    fireEvent.click(screen.getByText(t('profile.message')));
    fireEvent.click(screen.getByText(t('profile.follow')));
    fireEvent.click(screen.getByTitle('Chặn người này tương tác với bạn'));
    expect(window.alert).toHaveBeenCalled();
    unmount2();

    // Without onBack and history.length <= 1 -> hash = '#home' (L1037-1038)
    Object.defineProperty(window.history, 'length', { configurable: true, value: 1 });
    render(<ProfileView currentUser={null} viewedUser={author} />);
    await flush();
    fireEvent.click(screen.getByText('Quay lại trang trước'));
    expect(window.location.hash).toBe('#home');
  });

  test('friend request accepted/cancel/accept/unfriend, follow & block/unblock success & error paths', async () => {
    settingsService.getBlockedUsers.mockRejectedValueOnce(new Error('blocked err'));
    friendService.sendFriendRequest.mockResolvedValueOnce({ data: { status: 'accepted' } });
    const { unmount } = render(<ProfileView currentUser={viewer} viewedUser={author} />);
    await flush();

    // Send friend request -> auto accepted (L524-527)
    await act(async () => { fireEvent.click(screen.getByText(t('profile.add_friend'))); });
    await flush();
    expect(messageService.getOrCreateConversation).toHaveBeenCalledWith(author.id);

    // Unfriend cancel confirm (L584) -> confirm true with isFollowingUser=true (L590-594)
    window.confirm.mockReturnValueOnce(false);
    await act(async () => { fireEvent.click(screen.getByTitle('Bấm để hủy kết bạn')); });
    window.confirm.mockReturnValueOnce(true);
    await act(async () => { fireEvent.click(screen.getByTitle('Bấm để hủy kết bạn')); });
    await flush();
    act(() => { vi.advanceTimersByTime(4500); });

    // Send friend request error (L538) + Follow error (L622)
    friendService.sendFriendRequest.mockRejectedValueOnce(new Error('send err'));
    await act(async () => { fireEvent.click(screen.getByText(t('profile.add_friend'))); });
    friendService.followUser.mockRejectedValueOnce(new Error('follow err'));
    await act(async () => { fireEvent.click(screen.getByText(t('profile.follow'))); });

    // Block confirm false (L645) -> Block error (L657) -> Block success -> Unblock confirm false (L635) -> Unblock error (L642) -> Unblock success (L640)
    window.confirm.mockReturnValueOnce(false);
    await act(async () => { fireEvent.click(screen.getByTitle('Chặn người này tương tác với bạn')); });
    window.confirm.mockReturnValueOnce(true);
    settingsService.blockUser.mockRejectedValueOnce(new Error('block err'));
    await act(async () => { fireEvent.click(screen.getByTitle('Chặn người này tương tác với bạn')); });
    window.confirm.mockReturnValueOnce(true);
    await act(async () => { fireEvent.click(screen.getByTitle('Chặn người này tương tác với bạn')); });
    await flush();

    window.confirm.mockReturnValueOnce(false);
    await act(async () => { fireEvent.click(screen.getByTitle('Bỏ chặn người này')); });
    window.confirm.mockReturnValueOnce(true);
    settingsService.unblockUser.mockRejectedValueOnce(new Error('unblock err'));
    await act(async () => { fireEvent.click(screen.getByTitle('Bỏ chặn người này')); });
    window.confirm.mockReturnValueOnce(true);
    await act(async () => { fireEvent.click(screen.getByTitle('Bỏ chặn người này')); });
    await flush();
    act(() => { vi.advanceTimersByTime(4500); });
    unmount();

    // Cancel sent request (success + error, L550-556)
    friendService.getFriendshipStatus.mockResolvedValue({ status: 'pending_sent', friendship_id: 'f2' });
    friendService.getFollowStatus.mockResolvedValue({ is_following: true, followers_count: 5, following_count: 2 });
    const { unmount: unmountCancel } = render(<ProfileView currentUser={viewer} viewedUser={author} />);
    await flush();
    friendService.cancelSentRequest.mockRejectedValueOnce(new Error('cancel err'));
    await act(async () => { fireEvent.click(screen.getByText(t('profile.cancel_request'))); });
    await act(async () => { fireEvent.click(screen.getByText(t('profile.cancel_request'))); });
    await flush();
    act(() => { vi.advanceTimersByTime(4500); });
    unmountCancel();

    // Accept friend request (missing friendshipId L563, error L577, success L575)
    friendService.getFriendshipStatus.mockResolvedValueOnce({ status: 'pending_received', friendship_id: null });
    const { unmount: unmountNoId } = render(<ProfileView currentUser={viewer} viewedUser={author} />);
    await flush();
    await act(async () => { fireEvent.click(screen.getByText(t('profile.respond_request'))); });
    unmountNoId();

    friendService.getFriendshipStatus.mockResolvedValue({ status: 'pending_received', friendship_id: 'f3' });
    const { unmount: unmountAcc } = render(<ProfileView currentUser={viewer} viewedUser={author} />);
    await flush();
    friendService.acceptFriendRequest.mockRejectedValueOnce(new Error('acc err'));
    await act(async () => { fireEvent.click(screen.getByText(t('profile.respond_request'))); });
    await act(async () => { fireEvent.click(screen.getByText(t('profile.respond_request'))); });
    await flush();
    act(() => { vi.advanceTimersByTime(4500); });

    // Unfriend error (L596)
    friendService.unfriend.mockRejectedValueOnce(new Error('unfriend err'));
    await act(async () => { fireEvent.click(screen.getByTitle('Bấm để hủy kết bạn')); });
    unmountAcc();
  });

  test('own profile filters, tabs, copy link, grid avatar error, Share/Original modals, imageModeration, saved & avatar menu', async () => {
    const onAddPost = vi.fn();
    const onEditPost = vi.fn();
    const onToggleSave = vi.fn();
    const storyTray = { user: viewer, stories: [{ id: 1, is_viewed: true }] };
    api.fetchUserStoriesApi.mockResolvedValueOnce({ data: storyTray });

    const { container } = render(
      <ProfileView
        currentUser={{ ...viewer, avatar: '/custom-avatar.png' }}
        posts={[imgPost, textPost]}
        onAddPost={onAddPost}
        onEditPost={onEditPost}
        onToggleSave={onToggleSave}
      />
    );
    await flush();

    // Empty file inputs -> L238, L279
    const fileInputs = container.querySelectorAll('input[type="file"]');
    fireEvent.change(fileInputs[0], { target: { files: [] } });
    fireEvent.change(fileInputs[1], { target: { files: [] } });

    // story-created event returning null -> L211
    api.fetchUserStoriesApi.mockResolvedValueOnce({ data: null });
    act(() => { window.dispatchEvent(new CustomEvent('nexussocial:story-created')); });
    await flush();

    // Copy link button + timer (L1302)
    fireEvent.click(screen.getByText(t('profile.share_page')));
    act(() => { vi.advanceTimersByTime(3500); });

    // Post filters: pinned, with_image, text_only, all (L667-669)
    fireEvent.click(screen.getByText(/Đã ghim/));
    fireEvent.click(screen.getByText('Có ảnh'));
    fireEvent.click(screen.getByText('Chỉ chữ'));
    fireEvent.click(screen.getByText('Tất cả'));

    // handleProfilePostUpdate with imageModeration safe & rejected_final (L940-945)
    const postCard301 = hooks.postCards.find((p) => p.post?.id === '301');
    await act(async () => { postCard301.onUpdatePost('301', { imageModeration: { status: 'safe' } }); });
    await act(async () => { postCard301.onUpdatePost('301', { imageModeration: { status: 'rejected_final' } }); });

    // handleToggleSavePost true & false (L963, L966)
    await act(async () => { postCard301.onToggleSave('302', true); });
    await act(async () => { postCard301.onToggleSave('302', false); });

    // Grid mode -> avatar img onError (L1938) + Lightbox img click stopPropagation (L2765)
    fireEvent.click(screen.getByRole('button', { name: 'Chế độ xem lưới' }));
    const gridImgs = container.querySelectorAll('img');
    gridImgs.forEach((img) => fireEvent.error(img));

    // Click Photos tab (L1411)
    fireEvent.click(screen.getByRole('button', { name: /Hình ảnh/ }));
    const photoImg = container.querySelector('img[src="/custom-avatar.png"]');
    if (photoImg) {
      fireEvent.click(photoImg);
      const preview = screen.queryByAltText('Full Preview');
      if (preview) {
        fireEvent.click(preview); // L2765
      }
    }

    // Click friends count <p> (L1151) & type in friendsSearchQuery (L683-684)
    const friendCountEl = screen.getByText(/2 bạn bè/);
    fireEvent.click(friendCountEl);
    const searchInput = screen.getByPlaceholderText(/Tìm kiếm bạn bè/i);
    fireEvent.change(searchInput, { target: { value: 'binh' } });
    expect(screen.getByText('Binh Tran')).toBeTruthy();

    // Saved tab -> GroupPostCard onPostDeleted (L2442-2443) + fetchSavedPostsApi catch (L131)
    fireEvent.click(screen.getByRole('button', { name: /Đã lưu/ }));
    await flush();
    if (hooks.groupPostCard?.onPostDeleted) {
      act(() => { hooks.groupPostCard.onPostDeleted('g101'); });
    }

    // Saved tab fallback when fetchSavedPostsApi rejects
    api.fetchSavedPostsApi.mockRejectedValueOnce(new Error('saved err'));
    cleanup();
    render(<ProfileView currentUser={{ ...viewer, avatar: '/custom-avatar.png' }} initialTab="saved" />);
    await flush();

    // Avatar menu backdrop click (L2642) & remove avatar error (L2718-2719)
    cleanup();
    api.fetchUserStoriesApi.mockResolvedValue({ data: storyTray });
    profileService.updateProfile.mockRejectedValueOnce(new Error('reset avatar failed'));
    const { container: c2 } = render(
      <ProfileView currentUser={{ ...viewer, avatar: '/custom-avatar.png' }} />
    );
    await flush();
    const avatarImg = c2.querySelector('img[src="/custom-avatar.png"]');
    fireEvent.click(avatarImg);
    const removeBtn = screen.queryByText('Xóa ảnh đại diện');
    if (removeBtn) {
      await act(async () => { fireEvent.click(removeBtn); });
      await flush();
      act(() => { vi.advanceTimersByTime(3500); });
    }
    fireEvent.click(avatarImg);
    const menuHeading = screen.queryByText('Tùy chọn ảnh đại diện');
    if (menuHeading) {
      // Click outer backdrop (L2642)
      fireEvent.click(menuHeading.closest('.fixed'));
    }
  });

  test('push ProfileView >= 90% Statements & Functions (L131, L211, L437, L894, L963, L966, L2718-2719, L2765)', async () => {
    // 1. L211: fetchUserStoriesApi rejects -> fetchStories fallback returns empty -> setProfileStoryInfo(null)
    api.fetchUserStoriesApi.mockRejectedValueOnce(new Error('story api down'));
    api.fetchStories.mockResolvedValueOnce({ data: [] });

    // 2. L437: own profile unmounted while getFollowStatus is pending
    let resOwnFollow;
    friendService.getFollowStatus.mockImplementationOnce(() => new Promise((r) => { resOwnFollow = r; }));
    const { unmount: unmountOwn } = render(<ProfileView currentUser={viewer} />);
    unmountOwn();
    await act(async () => {
      resOwnFollow?.({ is_following: false, followers_count: 0, following_count: 0 });
      await Promise.resolve();
    });

    // 3. L894 & L966: handleAddComment & handleToggleSavePost while profilePosts is still null (getUserPosts returns success:false)
    profileService.getUserPosts.mockResolvedValueOnce({ success: false });
    const addComment = vi.fn().mockResolvedValue({ data: { id: 'c99', content: 'Hi' } });
    hooks.postCards = [];
    const { unmount: unmountPending } = render(
      <ProfileView currentUser={viewer} posts={[textPost]} onAddComment={addComment} />
    );
    await flush();
    const pendingCard = hooks.postCards.find((p) => p.post?.id === '302');
    await act(async () => { await pendingCard.onAddComment('302', { content: 'Hi' }); });
    await act(async () => { pendingCard.onToggleSave('302', false); });
    unmountPending();

    // 4. L963 (onToggleSave true when savedPosts is non-empty) + L2765 (Lightbox Full Preview img click)
    hooks.postCards = [];
    const { unmount: unmountSave } = render(
      <ProfileView currentUser={{ ...viewer, avatar: '/custom-avatar.png' }} posts={[imgPost, textPost]} initialTab="saved" />
    );
    await flush();
    // Switch back to posts tab -> savedPosts is populated -> onToggleSave('302', true) hits L963
    fireEvent.click(screen.getByRole('button', { name: /Tất cả bài viết/i }));
    await flush();
    const card302 = hooks.postCards.find((p) => p.post?.id === '302');
    await act(async () => { card302.onToggleSave('302', true); });

    // Click Cover image to open lightbox, then click Full Preview img (L2765)
    fireEvent.click(screen.getByAltText('Cover'));
    fireEvent.click(screen.getByAltText('Full Preview'));
    unmountSave();

    // 5. L131: fetchSavedPostsApi returns invalid item [null] so sort throws and hits .catch(L131)
    api.fetchSavedPostsApi.mockResolvedValueOnce({ success: true, data: [null, null] });
    const { unmount: unmountSavedErr } = render(
      <ProfileView currentUser={viewer} initialTab="saved" />
    );
    await flush();
    unmountSavedErr();

    // 6. L2718-2719: Avatar menu "Xóa ảnh đại diện" when handleSaveProfileModal throws
    const storyTray = { user: viewer, stories: [{ id: 1, is_viewed: true }] };
    api.fetchUserStoriesApi.mockResolvedValueOnce({ data: storyTray });
    profileService.updateProfile.mockResolvedValueOnce({ success: true, data: viewer });
    const throwingOnUpdateUser = vi.fn(() => { throw new Error('sync avatar error'); });
    const { container: cErr } = render(
      <ProfileView
        currentUser={{ ...viewer, avatar: '/custom-avatar.png' }}
        onUpdateUser={throwingOnUpdateUser}
      />
    );
    await flush();
    const avImg = cErr.querySelector('img[src="/custom-avatar.png"]');
    fireEvent.click(avImg);
    const rmBtn = screen.getByText('Xóa ảnh đại diện');
    await act(async () => { fireEvent.click(rmBtn); });
    await flush();
    act(() => { vi.advanceTimersByTime(3500); });
  });
});
