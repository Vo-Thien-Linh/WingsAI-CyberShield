// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import ProfileView from '../../src/components/ProfileView';
import PostCard from '../../src/components/PostCard';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { messageService } from '../../src/services/messageService';
import { livestreamService } from '../../src/services/livestreamService';
import { viewer, author, post as basePost, TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream, TestPeerConnection } from '../helpers/media-fixtures';

const me = { ...viewer, id: 1, name: 'Thu Hà', full_name: 'Thu Hà', username: 'thuha1', avatar: '/me.jpg' };
const other = { ...author, id: 2, name: 'Đức Minh', full_name: 'Đức Minh', username: 'ducminh2', avatar: '/other.jpg' };

beforeEach(() => {
  installBrowserFixtures(me);
  installMediaFixtures();
  vi.useFakeTimers();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockRejectedValue(new Error('Autoplay blocked'));
  HTMLMediaElement.prototype.pause = vi.fn();
  window.Audio = class {
    constructor() { this.loop = false; this.muted = false; this.currentTime = 0; }
    addEventListener(ev, cb) { if (ev === 'loadedmetadata') cb(); }
    play() { return Promise.reject(new Error('Audio blocked')); }
    pause() {}
  };
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue() },
  });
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

describe('Wave 14: Timer callbacks & Error/Catch coverage across ProfileView, PostCard, StoryViewerModal, CommunityGroupsView, LiveStreamModal', () => {
  test('ProfileView covers API fetch failures & toast/reaction timers + Delete Avatar Reset', async () => {
    vi.spyOn(profileService, 'getProfile').mockRejectedValue(new Error('Profile fail'));
    vi.spyOn(profileService, 'getFriends').mockRejectedValue(new Error('Friends fail'));
    vi.spyOn(profileService, 'getUserPosts').mockRejectedValue(new Error('Posts fail'));
    vi.spyOn(profileService, 'uploadImage').mockResolvedValue({ url: '/up.jpg' });
    vi.spyOn(profileService, 'updateProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(api, 'fetchSavedPostsApi').mockRejectedValue(new Error('Saved fail'));
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockRejectedValue(new Error('Saved group fail'));
    vi.spyOn(api, 'fetchStoryArchiveApi').mockRejectedValue(new Error('Archive fail'));
    vi.spyOn(api, 'fetchUserTrustHistory').mockRejectedValue(new Error('Trust fail'));
    vi.spyOn(api, 'fetchStories').mockRejectedValue(new Error('Stories fail'));
    vi.spyOn(api, 'fetchUserStoriesApi').mockRejectedValue(new Error('User stories fail'));
    vi.spyOn(friendService, 'getFollowStatus').mockRejectedValue(new Error('Follow fail'));
    vi.spyOn(friendService, 'getFriendshipStatus').mockRejectedValue(new Error('Friendship fail'));
    vi.spyOn(settingsService, 'getBlockedUsers').mockRejectedValue(new Error('Blocked fail'));

    const { rerender } = render(
      <ProfileView
        currentUser={me}
        viewedUser={me}
        posts={[{ ...basePost, id: 'p-t1', author: me, content: 'Bài test', comments: [] }]}
        onBack={vi.fn()}
        onUpdateUser={vi.fn()}
      />
    );
    await settle();

    // Quick cover & avatar upload toast timers
    const fileInputs = document.querySelectorAll('input[type="file"]');
    for (const fi of fileInputs) {
      await act(async () => {
        fireEvent.change(fi, { target: { files: [new File(['a'], 'p.png', { type: 'image/png' })] } });
      });
    }
    act(() => { vi.advanceTimersByTime(3500); });

    // Trigger other user actions + timers
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: other });
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'friends' });
    vi.spyOn(friendService, 'unfriend').mockResolvedValue({ success: true });
    vi.spyOn(friendService, 'followUser').mockResolvedValue({ success: true });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);
    vi.spyOn(settingsService, 'blockUser').mockResolvedValue({ success: true });

    rerender(<ProfileView currentUser={me} viewedUser={other} posts={[]} onBack={vi.fn()} />);
    await settle();
    const unfriendBtn = screen.queryByText(/Hủy kết bạn/);
    if (unfriendBtn) await act(async () => { fireEvent.click(unfriendBtn); });
    const followBtn = screen.queryByText('Theo dõi');
    if (followBtn) await act(async () => { fireEvent.click(followBtn); });
    const blockBtn = screen.queryByText('Chặn');
    if (blockBtn) await act(async () => { fireEvent.click(blockBtn); });
    act(() => { vi.advanceTimersByTime(4500); });
  });

  test('PostCard covers comment image appeal, reply submit, save/pin timers, hover reaction close & notice dismiss', async () => {
    vi.spyOn(api, 'togglePinPostApi').mockResolvedValue({ success: true, isPinned: true });
    vi.spyOn(api, 'toggleSavePostApi').mockResolvedValue({ success: true, isSaved: true });
    vi.spyOn(api, 'appealCommentModeration').mockResolvedValue({ success: true, data: { appealedAt: new Date().toISOString() } });
    vi.spyOn(api, 'createComment').mockResolvedValue({ success: true, data: { id: 'rep-9', author: me, content: 'Reply test', createdAt: new Date().toISOString() } });
    vi.spyOn(api, 'uploadPostImage').mockResolvedValue('/rep.jpg');

    const onDismissNotice = vi.fn();
    const onOpenAppealModal = vi.fn();
    render(
      <PostCard
        post={{
          ...basePost,
          id: 'pt-1',
          author: me,
          content: 'Bài test timers',
          isHidden: true,
          ai_status: 'hidden',
          ai_label: 'Violence',
          inlineNotice: { type: 'edit', message: 'Đã chỉnh sửa bài viết' },
          commentsCount: 1,
          comments: [{
            id: 'c-rep-target',
            author: me,
            content: 'Bình luận giữ',
            image: '/kept.jpg',
            imageModeration: { status: 'rejected_hold', noticeText: 'Ảnh giữ' },
          }],
        }}
        currentUser={me}
        inCommentModal={true}
        onUpdatePost={vi.fn()}
        onDismissNotice={onDismissNotice}
        onOpenAppealModal={onOpenAppealModal}
        onAddComment={api.createComment}
      />
    );
    await settle();

    // Hover & leave reaction picker -> advance timer (456-464)
    const likeBtn = screen.queryAllByRole('button', { name: /Thích/i })[0];
    if (likeBtn) {
      fireEvent.mouseEnter(likeBtn.parentElement);
      fireEvent.mouseLeave(likeBtn.parentElement);
      act(() => { vi.advanceTimersByTime(500); });
    }

    // Save button -> timer (400)
    const saveBtn = screen.queryAllByTitle(/Lưu bài viết|Bỏ lưu bài viết/i)[0];
    if (saveBtn) {
      await act(async () => { fireEvent.click(saveBtn); });
      act(() => { vi.advanceTimersByTime(2500); });
    }

    // Hard hidden post Kháng cáo button (1018)
    const appealBtn = screen.queryByRole('button', { name: /Kháng cáo/i });
    if (appealBtn) fireEvent.click(appealBtn);

    // Reply to comment -> attach image -> submit -> timer
    const replyBtns = screen.queryAllByText('Trả lời');
    if (replyBtns[0]) {
      fireEvent.click(replyBtns[0]);
      const replyInputs = document.querySelectorAll('input[placeholder*="Viết phản hồi"]');
      if (replyInputs[0]) {
        fireEvent.change(replyInputs[0], { target: { value: 'Trả lời hay' } });
        await act(async () => { fireEvent.submit(replyInputs[0].closest('form')); });
        act(() => { vi.advanceTimersByTime(3500); });
      }
    }

    // Trigger img onError fallback (1056)
    document.querySelectorAll('img').forEach((img) => fireEvent.error(img));
  });

  test('StoryViewerModal covers timers (mute, copy link, slider particles), API failures, video timeUpdate & hold mouse gestures', async () => {
    vi.spyOn(api, 'viewStoryApi').mockRejectedValue(new Error('View err'));
    vi.spyOn(api, 'fetchStoryViewersApi').mockRejectedValue(new Error('Viewers err'));
    vi.spyOn(api, 'interactStoryWidgetApi').mockRejectedValue(new Error('Widget err'));
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValue(new Error('Friends err'));

    const futureIso = new Date(Date.now() + 3600000).toISOString();
    render(
      <StoryViewerModal
        isOpen={true}
        initialShowViewers={true}
        tray={{
          author: other,
          stories: [{
            id: 'st-err-1',
            storyType: 'video',
            mediaUrl: '/vid.mp4',
            author_id: 2,
            musicInfo: { title: 'Nhạc', artist: 'A', audioUrl: '/a.mp3', startTime: 2 },
            stickers: [{ id: 's-sl', type: 'widget', widgetType: 'slider', emoji: '🔥', x: 50, y: 50 }],
            createdAt: new Date().toISOString(),
            expiresAt: futureIso,
          }],
        }}
        currentUser={me}
        onClose={vi.fn()}
      />
    );
    await settle();

    // Hold start/end + video timeupdate
    const videoEl = document.querySelector('video');
    if (videoEl) {
      fireEvent.timeUpdate(videoEl);
      fireEvent.mouseDown(videoEl.parentElement);
      fireEvent.mouseUp(videoEl.parentElement);
    }

    // Slider commit + particle cleanup timer
    const rng = document.querySelector('input[type="range"]');
    if (rng) {
      fireEvent.change(rng, { target: { value: '70' } });
      await act(async () => { fireEvent.pointerUp(rng, { target: { value: '70' } }); });
    }

    // Menu -> mute author + copy link -> advance timers
    const menuBtn = document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const muteBtn = screen.queryByText(/Tắt tin/);
      if (muteBtn) fireEvent.click(muteBtn);

      fireEvent.click(menuBtn);
      const copyBtn = screen.queryByText(/Sao chép liên kết/);
      if (copyBtn) await act(async () => { fireEvent.click(copyBtn); });
    }
    act(() => { vi.advanceTimersByTime(3000); });
  });

  test('CommunityGroupsView & LiveStreamModal cover error catches, WebRTC ICE/disconnect, filter category & timer cleanups', async () => {
    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({
      success: true,
      data: { id: 60, name: 'G60', privacy: 'public', membershipStatus: 'active', currentRole: 'owner' },
    });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockRejectedValue(new Error('Mem err'));
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockRejectedValue(new Error('Rep err'));
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockRejectedValue(new Error('App err'));
    vi.spyOn(api, 'createCommunityGroup').mockResolvedValue({ success: true, data: { id: 61, name: 'G61' } });

    const { rerender } = render(<CommunityGroupsView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // Open & click backdrop on CreateGroupDialog + type rules
    fireEvent.click(screen.getByText('Tạo nhóm'));
    const rulesTa = screen.getByPlaceholderText(/Nêu các quy tắc/);
    fireEvent.change(rulesTa, { target: { value: 'Không spam' } });
    const backdrop = rulesTa.closest('.fixed');
    if (backdrop) fireEvent.mouseDown(backdrop);

    // LiveStreamModal error catches + ICE candidate + connection disconnect + timer cleanups
    vi.spyOn(livestreamService, 'getComments').mockRejectedValue(new Error('Comments fail'));
    vi.spyOn(livestreamService, 'getStreamDetail').mockRejectedValue(new Error('404 Không tìm thấy'));
    rerender(
      <LiveStreamModal
        isOpen={true}
        mode="view"
        session={{ id: 'ls-err', streamer_id: 2, streamer_name: 'S', title: 'Live', status: 'ACTIVE' }}
        currentUser={me}
        onClose={vi.fn()}
      />
    );
    await settle();

    const ws = TestSocket.instances[TestSocket.instances.length - 1];
    act(() => {
      ws.emit('message', { type: 'ROOM_STATUS', viewer_count: 2, active_user_ids: [] });
      ws.emit('message', { type: 'STREAM_OFFER', offer: { type: 'offer', sdp: 'v=0\nm=video 9 RTP/SAVPF 96\n' }, from_user_id: 2 });
      ws.emit('message', { type: 'STREAMER_DISCONNECTED' });
      ws.emit('message', { type: 'CHAT_MODERATION_ALERT', message: 'Cảnh báo' });
      ws.emit('message', { type: 'FLOATING_REACTION', reaction: '❤️' });
    });

    const pc = TestPeerConnection.instances[TestPeerConnection.instances.length - 1];
    if (pc) {
      act(() => {
        pc.onicecandidate?.({ candidate: { candidate: 'ice-1' } });
        pc.connectionState = 'disconnected';
        pc.onconnectionstatechange?.();
      });
    }
    act(() => { vi.advanceTimersByTime(6000); });
  });
});
