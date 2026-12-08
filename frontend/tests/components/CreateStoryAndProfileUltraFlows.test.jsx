// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import ProfileView from '../../src/components/ProfileView';
import * as api from '../../src/api/client';
import * as musicService from '../../src/services/musicService';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { viewer, author, post as basePost, installBrowserFixtures } from '../helpers/browser-fixtures';

const me = { ...viewer, id: 1, name: 'Quỳnh Anh', full_name: 'Quỳnh Anh', username: 'quynhanh1', avatar: '/my-avatar.jpg' };
const other = { ...author, id: 2, name: 'Gia Bảo', full_name: 'Gia Bảo', username: 'giabao2', avatar: '/other-av.jpg' };

beforeEach(() => {
  installBrowserFixtures(me);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  window.Audio = class {
    constructor() { this.loop = false; this.muted = false; this.currentTime = 0; }
    play() { return Promise.resolve(); }
    pause() {}
  };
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

describe('Wave 10: CreateStoryModal full controls + ProfileView avatar menu, friends actions & modals', () => {
  test('CreateStoryModal covers Music picker/modes/scale/duration/startTime, Sticker picker/Poll editing, AI label switch, and Media overlays', async () => {
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue([
      { id: 'trk-1', title: 'Bản Nhạc Vàng', artist: 'Nghệ Sĩ A', audioUrl: '/trk1.mp3', coverUrl: '/c1.jpg' },
    ]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([other]);
    vi.spyOn(api, 'createStoryApi').mockResolvedValue({ success: true, data: { id: 'st-ultra-1' } });

    render(<CreateStoryModal isOpen={true} onClose={vi.fn()} currentUser={me} onStoryCreated={vi.fn()} />);
    await settle();

    // 1. Choose Text Story
    fireEvent.click(screen.getByText('Tạo tin văn bản'));

    // 2. Open Music Picker -> search / pick track -> exercise all music options!
    fireEvent.click(screen.getByText('Chọn nhạc'));
    await settle();
    const songRow = screen.queryByText('Bản Nhạc Vàng');
    if (songRow) {
      fireEvent.click(songRow.closest('button, div'));
      await settle();
    }

    // Check if music options are rendered (Switch, Vinyl badge, Card, Scale -/+, 15s/30s, start time slider)
    const switches = screen.queryAllByRole('switch');
    for (const sw of switches) {
      fireEvent.click(sw);
      fireEvent.click(sw); // toggle back on
    }
    const vinylBtn = screen.queryByText('🎵 Đĩa quay Vinyl');
    if (vinylBtn) fireEvent.click(vinylBtn);
    const cardBtn = screen.queryByText('💽 Thẻ Album');
    if (cardBtn) fireEvent.click(cardBtn);
    const decMusic = screen.queryByTitle('Thu nhỏ');
    if (decMusic) fireEvent.click(decMusic);
    const incMusic = screen.queryByTitle('Phóng to');
    if (incMusic) fireEvent.click(incMusic);
    const dur15 = screen.queryByText('15s');
    if (dur15) fireEvent.click(dur15);
    const dur30 = screen.queryByText('30s');
    if (dur30) fireEvent.click(dur30);

    // Change range inputs
    document.querySelectorAll('input[type="range"]').forEach((rng) => {
      fireEvent.change(rng, { target: { value: String(rng.max || 10) } });
    });

    // 3. Open Sticker picker -> add Poll
    const privacyBtn = screen.queryByTitle('Nhấn để thay đổi đối tượng xem tin');
    if (privacyBtn) fireEvent.click(privacyBtn);
    const addStkBtn = screen.queryByText('Thêm sticker');
    if (addStkBtn) {
      fireEvent.click(addStkBtn);
      await settle();
      const pollOpt = screen.queryAllByText(/Thăm dò ý kiến/i)[0];
      if (pollOpt) fireEvent.click(pollOpt.closest('button, div'));
    }

    // 4. Switch to Media mode via upload & test Zoom + Text overlay + Time scale + Alt Text
    const backBtn = screen.queryByTitle('Quay lại chọn định dạng');
    if (backBtn) {
      fireEvent.click(backBtn);
      const fileInput = document.querySelector('input[type="file"]');
      const imgFile = new File(['png'], 'pic.png', { type: 'image/png' });
      await act(async () => { fireEvent.change(fileInput, { target: { files: [imgFile] } }); });
      await settle();

      const addTxtBtn = screen.queryByText('Thêm văn bản');
      if (addTxtBtn) {
        fireEvent.click(addTxtBtn);
        // Click color swatch buttons or font dropdown
        const swatches = document.querySelectorAll('button[style*="background-color"]');
        swatches.forEach((s) => fireEvent.click(s));
      }

      const timeBtn = screen.queryByText(/Hiển thị giờ|Nhãn giờ/i);
      if (timeBtn) {
        fireEvent.click(timeBtn);
        const timeInc = screen.queryByTitle('Phóng to nhãn giờ');
        if (timeInc) fireEvent.click(timeInc);
        const timeDec = screen.queryByTitle('Thu nhỏ nhãn giờ');
        if (timeDec) fireEvent.click(timeDec);
        const timeReset = screen.queryByTitle('Đặt lại 100%');
        if (timeReset) fireEvent.click(timeReset);
      }

      document.querySelectorAll('input[type="range"]').forEach((rng) => {
        fireEvent.change(rng, { target: { value: String(rng.min || 1) } });
      });
    }
  }, 20000);

  test('ProfileView covers avatar menu (Xem tin, Xem ảnh đại diện, Xóa ảnh đại diện), edit education, friend card & blocked unblock', async () => {
    const myTray = { author: me, hasUnviewedStories: true, stories: [{ id: 'st-p1', storyType: 'text', textContent: 'My Story' }] };
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [myTray] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: myTray });
    vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchSavedPostsApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([other]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      { ...basePost, id: 'pv-10', author: me, content: 'Bài viết trang cá nhân', image: '/pv10.jpg', comments: [] },
    ]);
    vi.spyOn(profileService, 'updateProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(friendService, 'getFollowStatus').mockResolvedValue({ is_following: false, followers_count: 1, following_count: 2 });

    const onOpenStoryViewer = vi.fn();
    const onOpenUserProfile = vi.fn();
    const onOpenChat = vi.fn();

    const { rerender } = render(
      <ProfileView
        currentUser={me}
        viewedUser={me}
        posts={[{ ...basePost, id: 'pv-10', author: me, content: 'Bài viết trang cá nhân', image: '/pv10.jpg', comments: [] }]}
        onBack={vi.fn()}
        onAddPost={vi.fn()}
        onUpdateUser={vi.fn()}
        onOpenStoryViewer={onOpenStoryViewer}
        onOpenUserProfile={onOpenUserProfile}
        onOpenChat={onOpenChat}
        initialTab="all"
      />
    );
    await settle();

    // Click own avatar (has story) -> opens Avatar Menu -> click 'Xem ảnh đại diện'
    const avatarImgs = screen.queryAllByAltText(me.name);
    if (avatarImgs[0]) {
      fireEvent.click(avatarImgs[0]);
      const viewPicBtn = screen.queryByText('Xem ảnh đại diện');
      if (viewPicBtn) fireEvent.click(viewPicBtn);
    }

    // Reopen avatar menu -> 'Xem tin'
    if (avatarImgs[0]) {
      fireEvent.click(avatarImgs[0]);
      const viewStoryBtn = screen.queryByText('Xem tin');
      if (viewStoryBtn) fireEvent.click(viewStoryBtn);
    }

    // Click 'Cập nhật thông tin giáo dục', 'Xem tất cả ảnh', 'Xem tất cả bạn bè'
    const eduBtn = screen.queryByText('Cập nhật thông tin giáo dục');
    if (eduBtn) fireEvent.click(eduBtn);
    const seePhotos = screen.queryByText('Xem tất cả ảnh');
    if (seePhotos) fireEvent.click(seePhotos);
    const seeFriends = screen.queryByText('Xem tất cả bạn bè');
    if (seeFriends) fireEvent.click(seeFriends);

    // Other user blocked + pending_sent states
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: other });
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'pending_sent' });
    vi.spyOn(friendService, 'cancelSentRequest').mockResolvedValue({ success: true });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([other]);
    vi.spyOn(settingsService, 'unblockUser').mockResolvedValue({ success: true });

    rerender(
      <ProfileView
        currentUser={me}
        viewedUser={other}
        posts={[]}
        onBack={vi.fn()}
        onOpenUserProfile={onOpenUserProfile}
        onOpenChat={onOpenChat}
        initialTab="all"
      />
    );
    await settle();

    const cancelReq = screen.queryByText('Hủy lời mời');
    if (cancelReq) await act(async () => { fireEvent.click(cancelReq); });
    const unblockBtn = screen.queryByText(/Bỏ chặn/);
    if (unblockBtn) await act(async () => { fireEvent.click(unblockBtn); });
  });
});
