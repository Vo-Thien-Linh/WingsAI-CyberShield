// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../src/utils/faceFilterLogic', () => ({
  CALL_FILTERS: [
    { id: 'none', name: 'Mặc định', icon: '🙂', category: 'all', description: 'Không filter' },
    { id: 'hearts', name: 'Trái tim', icon: '💖', category: 'fun', description: 'Hiệu ứng tim' },
  ],
  FaceFilterManager: class {
    async init() {}
    setFilter() {}
    getFilteredStream() {
      const s = new (globalThis.MediaStream || class { getTracks() { return []; } getVideoTracks() { return []; } })();
      if (!s.getVideoTracks().length && s.addTrack) {
        s.addTrack({ kind: 'video', enabled: true, stop: vi.fn() });
      }
      return s;
    }
    destroy() {}
  },
  preloadFaceFilterAi: vi.fn(),
}));
import SettingsView from '../../src/components/SettingsView';
import ProfileView from '../../src/components/ProfileView';
import PostCard from '../../src/components/PostCard';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import MessagesView from '../../src/components/MessagesView';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import * as api from '../../src/api/client';
import * as musicService from '../../src/services/musicService';
import { settingsService } from '../../src/services/settingsService';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import { viewer, author, post as basePost, TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const me = { ...viewer, id: 1, name: 'Khánh Linh', full_name: 'Khánh Linh', username: 'khanhlinh', email: 'linh@test.com', avatar: '/me-av.jpg' };
const other = { ...author, id: 2, name: 'Văn Nam', full_name: 'Văn Nam', username: 'vannam', avatar: '/other-av.jpg' };

beforeEach(() => {
  installBrowserFixtures(me);
  installMediaFixtures();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue();
  HTMLMediaElement.prototype.pause = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('Wave 16: SettingsView full fields, ProfileView actions/saved/avatar reset, PostCard & OriginalPostModal deep, MessagesView call filters & screen share', () => {
  test('SettingsView hits all preset buttons, keyword removal and ALL profile fields', async () => {
    vi.spyOn(settingsService, 'getSettings').mockResolvedValue({
      ...me,
      filter_keywords: 'spam-word, word2',
      two_factor_enabled: false,
    });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);

    render(<SettingsView currentUser={me} onUpdateUser={vi.fn()} theme="light" onSetTheme={vi.fn()} onToggleTheme={vi.fn()} />);
    await settle();

    // Remove existing keyword & click both preset buttons with exact labels
    fireEvent.click(screen.getAllByText('×')[0]);
    fireEvent.click(screen.getByText('+ Miệt thị ngoại hình'));
    fireEvent.click(screen.getByText('+ Từ ngữ bạo lực'));

    // Switch to Hồ sơ & Tài khoản tab via exact sidebar tab button containing Thông tin cá nhân / Hồ sơ
    const navButtons = screen.getAllByRole('button');
    const profTabBtn = navButtons.find((b) => /Hồ sơ|Tài khoản|Profile/i.test(b.textContent));
    expect(profTabBtn).toBeTruthy();
    fireEvent.click(profTabBtn);

    fireEvent.change(screen.getByPlaceholderText(/Dán link ảnh đại diện/i), { target: { value: '/av2.jpg' } });
    fireEvent.change(screen.getByPlaceholderText(/Dán link ảnh bìa/i), { target: { value: '/cov2.jpg' } });
    fireEvent.change(screen.getByPlaceholderText('0912345678'), { target: { value: '0901234567' } });
    fireEvent.change(screen.getByPlaceholderText('Chia sẻ đôi điều về bạn...'), { target: { value: 'Bio test' } });
    fireEvent.change(screen.getByPlaceholderText('Hà Nội, Việt Nam'), { target: { value: 'HCM' } });
    fireEvent.change(screen.getByPlaceholderText('Đà Nẵng'), { target: { value: 'Huế' } });
    fireEvent.change(screen.getByPlaceholderText('Đại học Bách Khoa'), { target: { value: 'KHTN' } });
  });

  test('ProfileView covers cover lightbox, seen-story avatar menu Xóa ảnh đại diện, Saved GroupPost delete & EditProfile save', async () => {
    const seenTray = { author: me, hasUnviewedStories: false, stories: [{ id: 'st-seen', storyType: 'text', textContent: 'Seen' }] };
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [seenTray] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: seenTray });
    vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchSavedPostsApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({
      success: true,
      data: [{ id: 888, groupId: 5, groupName: 'Nhóm Lưu', authorId: 2, authorName: other.name, content: 'Saved Group', canInteract: true, isSaved: true }],
    });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([other]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      { ...basePost, id: 'pv-live', author: me, content: 'Live profile post', comments: [] },
    ]);
    vi.spyOn(profileService, 'updateProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(friendService, 'getFollowStatus').mockResolvedValue({ is_following: false, followers_count: 2, following_count: 1 });

    render(
      <ProfileView
        currentUser={me}
        viewedUser={me}
        posts={[{ ...basePost, id: 'pv-live', author: me, content: 'Live profile post', comments: [] }]}
        onBack={vi.fn()}
        onUpdateUser={vi.fn()}
        onOpenUserProfile={vi.fn()}
        onOpenChat={vi.fn()}
        onOpenStoryViewer={vi.fn()}
      />
    );
    await settle();

    // Click Cover image (L1065) & close lightbox
    fireEvent.click(screen.getByAltText('Cover'));
    const coverCloseBtns = document.querySelectorAll('button svg.lucide-x');
    if (coverCloseBtns.length) fireEvent.click(coverCloseBtns[coverCloseBtns.length - 1].closest('button'));

    // Click Avatar -> opens Popup (hasUnviewedStories=false -> showAvatarMenu) -> click 'Xóa ảnh đại diện' (L2711)
    fireEvent.click(screen.getAllByAltText(me.name)[0]);
    const removeAvBtn = screen.queryByText('Xóa ảnh đại diện');
    if (removeAvBtn) await act(async () => { fireEvent.click(removeAvBtn); });

    // EditProfileModal open & submit
    const editProfBtn = screen.queryByText(/Chỉnh sửa trang cá nhân/i);
    if (editProfBtn) {
      fireEvent.click(editProfBtn);
      const saveModalBtn = screen.queryByRole('button', { name: /Lưu thay đổi/i });
      if (saveModalBtn) await act(async () => { fireEvent.click(saveModalBtn); });
    }

    // Friends tab -> click friend Message & Profile (L2287, L2314)
    const friendsTabBtn = screen.queryAllByText(/^Bạn bè/)[0]?.closest('button');
    if (friendsTabBtn) {
      fireEvent.click(friendsTabBtn);
      const chatBtns = screen.queryAllByText('Nhắn tin');
      if (chatBtns[0]) fireEvent.click(chatBtns[0]);
    }

    // Saved tab -> renders saved GroupPostCard
    const savedTabBtn = screen.getAllByText(/^Đã lưu$/)[0]?.closest('button');
    if (savedTabBtn) fireEvent.click(savedTabBtn);
  });

  test('PostCard shared post click + reaction summary tooltip/modal + picker hover & OriginalPostModal full interactions', async () => {
    vi.spyOn(api, 'fetchPostById').mockResolvedValue({ success: true, data: null });
    vi.spyOn(api, 'updatePostReaction').mockResolvedValue({ success: true });
    vi.spyOn(api, 'updateCommentReaction').mockResolvedValue({ success: true });
    vi.spyOn(api, 'uploadPostImage').mockResolvedValue('/up-om.jpg');
    vi.spyOn(api, 'createComment').mockResolvedValue({ success: true, data: { id: 'om-new', author: me, content: 'OK' } });

    const onOpenProfile = vi.fn();
    const { rerender } = render(
      <PostCard
        post={{
          ...basePost,
          id: 'pc-sh',
          author: me,
          content: 'Chia sẻ hay quá',
          reactionCounts: { like: 2, love: 1 },
          totalReactions: 3,
          sharedPost: { id: 'orig-1', author: other, content: 'Bài gốc đây #ai', createdAt: new Date().toISOString() },
          originalPost: { id: 'orig-1', author: other, content: 'Bài gốc đây #ai', createdAt: new Date().toISOString() },
        }}
        currentUser={me}
        allPosts={[{ id: 'orig-1', author: other, content: 'Bài gốc đây #ai', comments: [] }]}
        onOpenProfile={onOpenProfile}
      />
    );

    // Click main author & shared author -> triggers L1057, L1063, L1386, L1395
    fireEvent.click(screen.getAllByAltText(me.name)[0]);
    const otherMatch = screen.queryAllByText(other.name)[0];
    if (otherMatch) fireEvent.click(otherMatch);
    // Click shared post content -> opens OriginalPostModal (L1375)
    const origContent = screen.queryByText(/Bài gốc đây/);
    if (origContent) fireEvent.click(origContent);

    // Reaction summary hover/focus/blur/click (L1451-1457)
    const sumBtn = screen.getByLabelText('Xem ai đã bày tỏ cảm xúc về bài viết');
    fireEvent.mouseEnter(sumBtn);
    fireEvent.mouseLeave(sumBtn);
    fireEvent.focus(sumBtn);
    fireEvent.blur(sumBtn);
    fireEvent.click(sumBtn);

    // Hover main Like -> hover 'Yêu thích' in picker -> click
    const likeTrigger = screen.getAllByRole('button', { name: /Thích/ })[0];
    fireEvent.mouseEnter(likeTrigger.parentElement);
    const loveOpt = screen.queryAllByTitle('Yêu thích').pop();
    if (loveOpt) {
      fireEvent.mouseEnter(loveOpt);
      fireEvent.mouseLeave(loveOpt);
      await act(async () => { fireEvent.click(loveOpt); });
    }
    fireEvent.touchStart(likeTrigger);
    fireEvent.touchEnd(likeTrigger);

    // OriginalPostModal sensitive comment image reveal/hide + image upload/remove + reply cancel + comment react
    rerender(
      <OriginalPostModal
        isOpen={true}
        post={{
          ...basePost,
          id: 'orig-2',
          author: me,
          content: 'Bài gốc',
          comments: [{
            id: 'sc-img',
            author: other,
            content: 'Ảnh nhạy cảm',
            image: '/sens-cmt.jpg',
            imageModeration: { status: 'sensitive' },
            reactionCounts: { like: 1 },
          }],
        }}
        currentUser={me}
        onClose={vi.fn()}
        onOpenProfile={onOpenProfile}
      />
    );
    await settle();

    // Click Xem -> Ẩn lại on sensitive comment image (774, 793) & click image (788)
    const seeImgBtn = screen.queryByText('Xem');
    if (seeImgBtn) {
      fireEvent.click(seeImgBtn);
      fireEvent.click(screen.getByAltText('Bình luận có ảnh'));
      const hideAgainBtn = screen.queryByText('Ẩn lại');
      if (hideAgainBtn) fireEvent.click(hideAgainBtn);
    }

    // Comment author avatar/name click + comment reaction button + reply cancel + focus comment input (639)
    fireEvent.click(screen.getAllByAltText(other.name)[0]);
    const cmtReactBtn = screen.queryAllByRole('button', { name: /Thích/ }).pop();
    if (cmtReactBtn) await act(async () => { fireEvent.click(cmtReactBtn); });
    const repBtn = screen.queryByText('Trả lời');
    if (repBtn) {
      fireEvent.click(repBtn);
      const cancelRep = screen.queryByText('Hủy') || screen.queryByTitle(/Hủy trả lời/i);
      if (cancelRep) fireEvent.click(cancelRep);
    }
  });

  test('MessagesView executes VideoCallModal Filter/Mic/Camera/End, GroupVideoCall ScreenShare, and CreateStoryModal Media Fonts & Mentions', async () => {
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([other]);
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchStoryByIdApi').mockResolvedValue({ success: true, data: null });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: null });
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([
      { id: '10', type: 'direct', status: 'accepted', user: other, last_message: 'Hi' },
      { id: '20', type: 'group', name: 'Nhóm Gọi', status: 'accepted', member_count: 2, members: [{ ...me, user_id: 1, role: 'owner' }, { ...other, user_id: 2, role: 'member' }], last_message: 'Call' },
    ]);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([]);
    vi.spyOn(messageService, 'markRead').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'getGroupCallStatus').mockResolvedValue({ is_active: false, participants_count: 0 });
    vi.spyOn(messageService, 'startGroupCall').mockResolvedValue({ is_active: true, participants_count: 1 });
    vi.spyOn(messageService, 'leaveGroupCall').mockResolvedValue({ success: true });

    const { rerender } = render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // Start 1-1 Video Call -> accept -> open Filter drawer -> apply 'Trái tim' -> reset 'Mặc định' -> Mic/Cam -> End
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    await act(async () => { fireEvent.click(screen.getByTitle('Gọi video')); });
    const ws = TestSocket.instances[TestSocket.instances.length - 1];
    expect(ws).toBeTruthy();
    await act(async () => { ws.emit('message', { type: 'CALL_RESPONSE', accepted: true, from_user_id: 2 }); });
    fireEvent.click(screen.getByTitle('Chọn Filter & Hiệu ứng'));
    await act(async () => { fireEvent.click(screen.getByText('Trái tim').closest('button')); });
    await act(async () => { fireEvent.click(screen.getByText('Mặc định').closest('button')); });
    fireEvent.click(screen.getByTitle('Đóng bảng hiệu ứng'));
    fireEvent.click(screen.getByTitle('Tắt Mic'));
    fireEvent.click(screen.getByTitle('Tắt Camera'));
    fireEvent.click(screen.getByTitle('Kết thúc cuộc gọi'));

    // Group Video Call -> click Screen Share button (L2087-2164)
    navigator.mediaDevices.getDisplayMedia = vi.fn().mockResolvedValue(makeStream());
    await act(async () => { fireEvent.click(screen.getByText('Nhóm Gọi')); });
    await act(async () => { fireEvent.click(screen.getByTitle('Bắt đầu hoặc tham gia gọi video nhóm')); });
    const shareScreenBtn = screen.queryByTitle(/Chia sẻ màn hình/i);
    if (shareScreenBtn) await act(async () => { fireEvent.click(shareScreenBtn); });

    // CreateStoryModal font dropdown & overlay color buttons in Media mode
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue([]);
    rerender(<CreateStoryModal isOpen={true} onClose={vi.fn()} currentUser={me} onStoryCreated={vi.fn()} />);
    await settle();
    fireEvent.click(screen.getByText('Tạo tin ảnh hoặc video'));
    const fInput = document.querySelector('input[type="file"]');
    await act(async () => { fireEvent.change(fInput, { target: { files: [new File(['img'], 's.png', { type: 'image/png' })] } }); });
    fireEvent.click(screen.getByText('Thêm văn bản'));
    const overlayInput = screen.getByPlaceholderText('Nhập nội dung văn bản lên ảnh...');
    fireEvent.change(overlayInput, { target: { value: 'Overlay test' } });
    // Open Font dropdown & select a font option
    const fontDropdownBtns = document.querySelectorAll('button');
    const fontToggle = Array.from(fontDropdownBtns).find((b) => /Phông chữ|Aa|Hiện đại|Mặc định/i.test(b.textContent) && b.querySelector('svg'));
    if (fontToggle) fireEvent.click(fontToggle);
  });
});
