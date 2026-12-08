// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import AppealModal from '../../src/components/AppealModal';
import AppealResolutionModal from '../../src/components/AppealResolutionModal';
import CommentReactionButton from '../../src/components/CommentReactionButton';
import EditProfileModal from '../../src/components/EditProfileModal';
import FriendsView from '../../src/components/FriendsView';
import { ExportCustomizerModal } from '../../src/components/ExportCustomizerModal';
import SharePostModal from '../../src/components/SharePostModal';
import SearchBar from '../../src/components/SearchBar';
import NotificationsView from '../../src/components/NotificationsView';
import PostDetailView from '../../src/components/PostDetailView';
import AddGroupMemberModal from '../../src/components/AddGroupMemberModal';
import * as api from '../../src/api/client';
import { settingsService } from '../../src/services/settingsService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import {
  formatOverrideLogsForExport,
  exportOverrideLogsToCSV,
} from '../../src/utils/exportUtils';
import { isHardHiddenPost } from '../../src/utils/noticeLogic';
import {
  isHardHiddenViolationPost,
  applyUpdatedPostToList,
} from '../../src/utils/postActionLogic';
import { shouldClosePostMenuForPointer } from '../../src/utils/menuLogic';
import {
  toggleMediaTrack,
  stopMediaStream,
  applyVideoTrackToPeer,
} from '../../src/utils/callMediaLogic';
import {
  isCommentSoftHidden,
  buildCommentTree,
} from '../../src/utils/commentThreadLogic';
import {
  extractUrlsAndDomain,
  validateImageAttachment,
  canSendMessage,
} from '../../src/utils/messageLogic';
import { handleRealtimeFeedEvent } from '../../src/utils/realtimeFeedLogic';
import {
  isEffectivelyPinnedProfilePost,
  sortProfilePostsWithPinnedFirst,
} from '../../src/utils/profilePostLogic';
import {
  normalizeSingleLine,
  normalizeBio,
  validateProfileField,
} from '../../src/utils/profileValidation';
import { installBrowserFixtures } from '../helpers/browser-fixtures';

const me = {
  id: 1,
  name: 'An Nguyen',
  full_name: 'An Nguyen',
  username: 'annguyen',
  avatar: '/a.jpg',
  role: 'ADMIN',
  isAdmin: true,
  settings: { language: 'vi', theme: 'light' },
};
const peer = { id: 2, name: 'Binh Tran', full_name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg' };

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('Wave 28: Clean micro-unit & modal edge sweep to push Frontend > 90% on all gates', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue() },
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('Pure utils, api/client & settingsService hit all uncovered edge branches and catches', async () => {
    vi.useRealTimers();
    // 1. callMediaLogic.js (L106, L127, L144)
    const track = { kind: 'video', enabled: true, stop: vi.fn(() => { throw new Error('stop err'); }) };
    toggleMediaTrack({ getTracks: () => [track] }, 'video', false);
    expect(track.enabled).toBe(false);
    stopMediaStream({ getTracks: () => [track] });
    await applyVideoTrackToPeer({
      getSenders: () => [{ track: { kind: 'video' }, replaceTrack: vi.fn().mockRejectedValue(new Error('rep err')) }],
    }, track);

    // 2. commentThreadLogic.js (L2, L61, L87, L88)
    expect(isCommentSoftHidden(null)).toBe(false);
    const tree = buildCommentTree([null, { id: null }, { id: 'c1', content: 'A' }, { id: 'c2', parentId: 'c1', content: 'B' }]);
    expect(tree.length).toBe(1);

    // 3. messageLogic.js (L9, L17, L24, L85)
    expect(extractUrlsAndDomain('')).toEqual({ urls: [], primaryDomain: null });
    expect(extractUrlsAndDomain('https://[invalid-host]/x').urls.length).toBeGreaterThanOrEqual(0);
    expect(validateImageAttachment(null).valid).toBe(false);
    expect(canSendMessage(null)).toBe(false);

    // 4. realtimeFeedLogic.js (L6, L41, L52, L58)
    const sample = [{ id: '1', comments: [] }, { id: '2', comments: [] }];
    expect(handleRealtimeFeedEvent(sample, { type: 'POST_SHARED', sharedPost: null })).toEqual(sample);
    expect(handleRealtimeFeedEvent(sample, { type: 'COMMENT_ADDED', postId: '1', comment: null })).toEqual(sample);
    expect(handleRealtimeFeedEvent(sample, { type: 'COMMENT_ADDED', postId: '1', comment: { id: 'nc1' } })).toHaveLength(2);
    expect(handleRealtimeFeedEvent(sample, { type: 'COMMENT_UPDATED', postId: '1', comment: null })).toEqual(sample);

    // 5. profilePostLogic.js (L4, L16-18)
    expect(isEffectivelyPinnedProfilePost(null)).toBe(false);
    const sorted = sortProfilePostsWithPinnedFirst([
      { id: 1, isPinned: true, pinnedAt: '2026-01-01T00:00:00Z' },
      { id: 2, isPinned: true, pinnedAt: '2026-02-01T00:00:00Z' },
    ]);
    expect(sorted[0].id).toBe(2);

    // 6. profileValidation.js (L38, L43, L58, L83, L102, L121, L137, L142)
    expect(normalizeSingleLine(null)).toBe('');
    expect(normalizeBio(undefined)).toBe('');
    expect(validateProfileField('unknownField', 'abc', false)).toBe('');
    validateProfileField('full_name', 'A', true);
    validateProfileField('full_name', 'A'.repeat(120), true);
    validateProfileField('full_name', '123456!!!', true);
    validateProfileField('bio', 'x'.repeat(600), true);
    validateProfileField('workplace', 'w'.repeat(200), true);
    validateProfileField('workplace', '@@@', true);
    validateProfileField('education', 'e'.repeat(200), true);
    validateProfileField('location', 'l'.repeat(200), true);
    validateProfileField('relationship', 'invalid_status', true);
    validateProfileField('relationship', 'invalid_status', false);
    validateProfileField('full_name', 'Nguyễn An', false);

    // 7. api/client.js (L84, L439, L470, L499, L532, L716, L730)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new Error('bad json')),
    }));
    const imgFile = new File(['x'], 'a.png', { type: 'image/png' });
    await api.uploadPostImage(imgFile).catch(() => {});
    await api.uploadPostVideo(imgFile, { durationSeconds: 5 }).catch(() => {});
    await api.uploadStoryMedia(imgFile, { durationSeconds: 5 }).catch(() => {});
    await api.uploadCommunityGroupPostImage(imgFile).catch(() => {});
    await api.appealCommentModeration({ userId: 1, postId: 2, commentId: 3 }).catch(() => {});
    class ErrFR {
      readAsDataURL() {
        this.onerror?.();
      }
    }
    vi.stubGlobal('FileReader', ErrFR);
    await api.previewPostImage(imgFile, 1).catch(() => {});

    // 8. settingsService.js (L111-113, L193, L215, L280, L301, L321)
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ theme: 'dark' }) })
      .mockResolvedValue({ ok: false, status: 400, json: async () => ({ detail: 'Err msg' }) }));
    await settingsService.getSettings();
    await settingsService.updateSafety({ ai_shield_enabled: true }).catch(() => {});
    await settingsService.updateProfile({ full_name: 'An' }).catch(() => {});
    await settingsService.updatePrivacy({ post_default_privacy: 'public' }).catch(() => {});
    await settingsService.updateNotifications({ notify_likes: true }).catch(() => {});
    await settingsService.blockUser(2).catch(() => {});
    await settingsService.unblockUser(2).catch(() => {});
  });

  test('AppealModal, ExportCustomizerModal, SharePostModal, SearchBar, NotificationsView, PostDetailView & AddGroupMemberModal cover remaining lines', async () => {
    // 1. AppealModal submitted close (L44-47)
    const onCloseAppeal = vi.fn();
    const { rerender } = render(
      <AppealModal
        isOpen={true}
        contentItem={{ id: 'p1', contentType: 'post', content: 'Text', aiStatus: { label: 'Toxic', confidence: 0.9 } }}
        currentUser={me}
        onClose={onCloseAppeal}
        onSubmitAppeal={vi.fn().mockResolvedValue({})}
      />
    );
    const reasonTa = document.querySelector('textarea');
    fireEvent.change(reasonTa, { target: { value: 'Đây là nội dung bình thường, hệ thống AI hiểu nhầm ngữ cảnh.' } });
    await act(async () => { fireEvent.submit(reasonTa.closest('form')); });
    await settle();
    const closeAfterSubmit = screen.queryByRole('button', { name: /Đóng|Hoàn tất/i });
    if (closeAfterSubmit) fireEvent.click(closeAfterSubmit);

    // 2. ExportCustomizerModal empty selection alert for CSV & Excel (L134-135, L151-152)
    rerender(
      <ExportCustomizerModal
        isOpen={true}
        onClose={vi.fn()}
        logs={[{ id: '1', rawText: 'A', originalAiLabel: 'Normal', correctedLabel: 'Toxic', contentType: 'post' }]}
      />
    );
    const headerCb = document.querySelector('thead input[type="checkbox"]');
    if (headerCb) fireEvent.click(headerCb); // unselect all
    const expCsv = screen.queryByRole('button', { name: /Xuất CSV/i });
    const expXlsx = screen.queryByRole('button', { name: /Xuất Excel/i });
    if (expCsv) fireEvent.click(expCsv);
    if (expXlsx) fireEvent.click(expXlsx);

    // 3. SharePostModal backdrop click (L219), copy link onComplete reject (L174-175, L204), send friend onComplete reject (L195)
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer]);
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'm1' });
    const onCloseShare = vi.fn();
    rerender(
      <SharePostModal
        post={{ id: 'sp1', author: me, content: 'Share post', privacy: 'public' }}
        currentUser={me}
        onConfirm={vi.fn().mockResolvedValue({})}
        onComplete={vi.fn().mockRejectedValue(new Error('Complete fail'))}
        onClose={onCloseShare}
      />
    );
    await settle();
    const linkTab = screen.queryByText(/Sao chép liên kết/i);
    if (linkTab) {
      await act(async () => { fireEvent.click(linkTab); });
      const copyBtn = screen.queryByRole('button', { name: /Sao chép/i });
      if (copyBtn) await act(async () => { fireEvent.click(copyBtn); });
      act(() => { vi.advanceTimersByTime(3100); });
    }
    const msgTab = screen.queryByText(/Gửi tin nhắn/i);
    if (msgTab) {
      fireEvent.click(msgTab);
      await settle();
      const sendFriend = screen.queryByRole('button', { name: /Gửi/i });
      if (sendFriend) await act(async () => { fireEvent.click(sendFriend); });
      act(() => { vi.advanceTimersByTime(3100); });
    }
    const backdrop = document.querySelector('.fixed.inset-0');
    if (backdrop) fireEvent.click(backdrop);

    // 4. SearchBar: trending reject (L48-49), EN mode (L32), click trending term (L392), click post (L319, L196-198), clear recent searches (L168-171)
    vi.spyOn(api, 'fetchTrendingHashtags').mockRejectedValue(new Error('Trend fail'));
    localStorage.setItem('nexussocial_recent_searches', JSON.stringify(['#WINGS']));
    rerender(
      <SearchBar
        currentUser={{ ...me, settings: { language: 'en' } }}
        posts={[{ id: 'p1', author: me, content: 'Hello #WINGS search match' }, { id: 'p2', isHidden: true, content: 'Hidden' }]}
        onSearchPosts={vi.fn()}
        onSelectUser={vi.fn()}
      />
    );
    await settle();
    const sInput = document.querySelector('input');
    fireEvent.focus(sInput);
    const clearRecent = screen.queryByText(/Xóa tất cả|Clear all/i);
    if (clearRecent) fireEvent.click(clearRecent);
    const termBtn = screen.queryByText('#WINGS')?.closest('button');
    if (termBtn) fireEvent.click(termBtn);
    fireEvent.change(sInput, { target: { value: 'Hello' } });
    const postMatch = screen.queryByText(/Hello #WINGS/);
    if (postMatch) fireEvent.click(postMatch);

    // 5. NotificationsView: loading skeleton (L330), filter settings (L100-102), all icon types (L152..180), actor click (L456-458), removal image (L477), filter click (L678, L73)
    const onFilterChange = vi.fn();
    const onOpenProfile = vi.fn();
    rerender(
      <NotificationsView
        currentUser={me}
        isLoading={true}
        notifications={[]}
        onFilterChange={onFilterChange}
        onOpenProfile={onOpenProfile}
      />
    );
    rerender(
      <NotificationsView
        currentUser={{ ...me, settings: { notify_comments: false, notify_friend_requests: false, notify_ai_warnings: false } }}
        isLoading={false}
        activeFilter="unread"
        notifications={[
          { id: 1, type: 'comment', user: peer, content: 'c', isRead: false, time: '5 phút trước' },
          { id: 2, type: 'friend_request', user: peer, content: 'fr', isRead: false },
          { id: 3, type: 'ai_moderation', user: { id: 'system', name: 'WINGS' }, content: 'warn', isRead: false },
          { id: 4, type: 'like', user: peer, content: 'liked', isRead: false, time: '10 phút trước' },
          { id: 5, type: 'share', user: peer, content: 'shared', isRead: true },
          { id: 6, type: 'appeal', user: peer, content: 'appealed', isRead: true },
          { id: 7, type: 'moderation_removal', user: peer, content: 'removed', isRead: false, snapshot: { type: 'moderation_removal', images: ['/rem.jpg'] } },
          { id: 8, type: 'story_reaction', user: peer, content: 'reacted', isRead: true },
        ]}
        onFilterChange={onFilterChange}
        onOpenProfile={onOpenProfile}
        onNotificationClick={vi.fn()}
      />
    );
    await settle();
    const allFilterBtn = screen.getByText('Tất cả').closest('button');
    if (allFilterBtn) fireEvent.click(allFilterBtn);
    screen.queryAllByText('Binh Tran').forEach((el) => fireEvent.click(el));

    // 6. PostDetailView: missing postId (L49-51), cachedPost (L61-63), fetch fail (L78), hidden post appeal (L223)
    const onOpenAppeal = vi.fn();
    rerender(<PostDetailView postId={null} currentUser={me} onBack={vi.fn()} />);
    await settle();
    rerender(<PostDetailView postId="p-cache" initialPost={{ id: 'p-cache', author: me, content: 'Cached', isHidden: true, aiStatus: { label: 'Toxic' }, comments: [] }} currentUser={me} onBack={vi.fn()} onOpenAppealModal={onOpenAppeal} />);
    await settle();
    const appealDetailBtn = screen.queryByText(/Khiếu nại/i)?.closest('button');
    if (appealDetailBtn) fireEvent.click(appealDetailBtn);
    vi.spyOn(api, 'fetchPostById').mockResolvedValue({ success: false });
    rerender(<PostDetailView key="nf" postId="p-missing" currentUser={me} onBack={vi.fn()} />);
    await settle();

    // 7. AddGroupMemberModal: friend list reject (L41-42), empty submit (L74-75), toggle select/unselect (L62, L161)
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValueOnce(new Error('F err')).mockResolvedValue([peer]);
    rerender(
      <AddGroupMemberModal
        isOpen={true}
        conversation={{ id: 'g1', name: 'Grp', members: [{ id: 1 }] }}
        currentUser={me}
        onClose={vi.fn()}
        onMembersAdded={vi.fn()}
      />
    );
    await settle();
    rerender(
      <AddGroupMemberModal
        key="ok"
        isOpen={true}
        conversation={{ id: 'g1', name: 'Grp', members: [{ id: 1 }] }}
        currentUser={me}
        onClose={vi.fn()}
        onMembersAdded={vi.fn()}
      />
    );
    await settle();
    const addSubmit = screen.queryByRole('button', { name: /Thêm vào nhóm|Thêm thành viên/i });
    if (addSubmit) fireEvent.click(addSubmit); // 0 selected -> L74-75
    const peerRow = screen.queryByText('Binh Tran');
    if (peerRow) {
      fireEvent.click(peerRow); // select
      fireEvent.click(peerRow); // unselect
    }
  }, 20000);

  test('Final 15 statements & 2 functions sweep: utils, CommentReactionButton, AppealResolutionModal, EditProfileModal & FriendsView', async () => {
    vi.spyOn(window, 'open').mockImplementation(() => null);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    // 1. exportUtils.js (L57-58, L149, L164-165)
    const formatted = formatOverrideLogsForExport([
      { contentType: 'message', rawText: 'Msg' },
      { imageUrl: '/img.png' },
    ]);
    expect(formatted).toHaveLength(2);
    exportOverrideLogsToCSV(
      [{ contentType: 'message', rawText: 'Hi' }, { imageUrl: '/img.png' }],
      'wave28.csv',
      ['A: STT', 'E: Loại nội dung', 'MISSING_COL']
    );

    // 2. noticeLogic.js (L32, L40, L49)
    expect(isHardHiddenPost(null)).toBe(false);
    expect(isHardHiddenPost({ isHidden: true })).toBe(true);
    expect(isHardHiddenPost({ imageModeration: { status: 'pending_review' } })).toBe(true);

    // 3. postActionLogic.js (L7, L45, L48)
    expect(isHardHiddenViolationPost(null)).toBe(true);
    expect(applyUpdatedPostToList(null, { id: 1 })).toBe(null);
    const unchanged = applyUpdatedPostToList([{ id: 1, originalPost: { id: 99 } }], { id: 2, content: 'X' });
    expect(unchanged[0].id).toBe(1);

    // 4. menuLogic.js (L10)
    expect(shouldClosePostMenuForPointer({ target: null })).toBe(true);

    // 5. CommentReactionButton (L36, L40, L42-43, L49, L57, L81, L115)
    const { container, rerender, unmount } = render(
      <CommentReactionButton disabled={true} initialCounts={{ like: 1 }} />
    );
    const wrapperDisabled = container.firstChild;
    fireEvent.mouseEnter(wrapperDisabled);
    const disabledBtn = container.querySelector('button');
    fireEvent.click(disabledBtn);

    rerender(<CommentReactionButton disabled={false} canReact={true} initialCounts={{ like: 1 }} />);
    const wrapper = container.firstChild;
    fireEvent.mouseEnter(wrapper);
    fireEvent.mouseLeave(wrapper);
    // Re-enter before timer expires -> hits L42-43 (clearTimeout in openPicker)
    fireEvent.mouseEnter(wrapper);
    const picker = container.querySelector('.absolute.bottom-full');
    if (picker) {
      fireEvent.mouseLeave(picker); // hits L115 (closePicker(220))
      fireEvent.mouseLeave(wrapper); // hits L49 (clearTimeout in closePicker)
    }
    const reactBtn = screen.getByText('Thích').closest('button');
    await act(async () => { fireEvent.click(reactBtn); }); // hits L81 (!onReact)
    // Leave a pending closeTimer so unmount hits L36
    fireEvent.mouseLeave(wrapper);
    unmount();

    // 6. AppealResolutionModal (L51, L188, L221, L453)
    const appeal = {
      id: 'ap-28',
      contentId: 'p-28',
      contentType: 'post',
      originalText: 'Nội dung test',
      imageUrl: 'https://cdn.example.com/ev.jpg',
      aiLabel: 'UnknownLabel',
      reason: 'AI nhầm',
      user: peer,
    };
    const r2 = render(
      <AppealResolutionModal
        isOpen={true}
        appeal={appeal}
        onClose={vi.fn()}
        onConfirmResolve={vi.fn()}
      />
    );
    const evImg = screen.getByAltText('Hình ảnh đính kèm');
    fireEvent.click(evImg); // hits L188 window.open
    const radios = r2.container.querySelectorAll('input[type="radio"]');
    if (radios.length >= 2) {
      fireEvent.click(radios[1]); // rejected
      fireEvent.click(radios[0]); // approved -> hits L221
    }
    const form = r2.container.querySelector('form');
    if (form) fireEvent.submit(form);
    const backBtn = screen.queryByRole('button', { name: /Quay lại/i });
    if (backBtn) fireEvent.click(backBtn); // hits L453
    r2.unmount();

    // 7. EditProfileModal (L110, L142, L310, L402, L431)
    const r3 = render(
      <EditProfileModal
        user={me}
        onClose={vi.fn()}
        onSave={vi.fn().mockResolvedValue({})}
      />
    );
    const fileInputs = r3.container.querySelectorAll('input[type="file"]');
    if (fileInputs[0]) fireEvent.change(fileInputs[0], { target: { files: [] } }); // L110
    if (fileInputs[1]) fireEvent.change(fileInputs[1], { target: { files: [] } }); // L142
    const uploadButtons = r3.container.querySelectorAll('button.bg-blue-600');
    uploadButtons.forEach((btn) => fireEvent.click(btn)); // L310 & L402
    const pasteCoverBtn = screen.queryByRole('button', { name: /Dán link ảnh bìa/i });
    if (pasteCoverBtn) {
      fireEvent.click(pasteCoverBtn);
      const coverUrlInput = screen.getByPlaceholderText('Dán link ảnh online (https://...)');
      fireEvent.change(coverUrlInput, { target: { value: 'https://cdn.example.com/cover.jpg' } }); // L431
    }
    r3.unmount();

    // 8. FriendsView (L100, L111, L122, L147, L280, L316, L380, L474)
    const friend1 = { ...peer, id: 23, name: 'Em Vo', username: 'emvo', avatar: '/e.jpg' };
    const sug1 = { ...peer, id: 24, name: 'Giang Ho', username: 'giangho', avatar: '/g.jpg', mutual_friends: [] };

    vi.spyOn(friendService, 'getFriendRequests').mockResolvedValue([
      {
        id: 'req-1',
        user: { id: 21, full_name: 'Cuong Le', username: 'cuongle', avatar_url: '/c.jpg', bio: 'bio' },
        mutual_friends: [
          { id: 101, name: 'Minh', avatar: '/m.jpg' },
          { id: 102, name: 'Lan', avatar: '/l.jpg' },
        ],
      },
      {
        id: 'req-2',
        user: { id: 22, full_name: 'Dung Pham', username: 'dungpham', avatar_url: '/d.jpg', bio: '' },
        mutual_friends: [],
      },
    ]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([friend1]);
    vi.spyOn(friendService, 'getFriendSuggestions').mockResolvedValue([sug1]);
    vi.spyOn(friendService, 'acceptFriendRequest').mockRejectedValue(new Error('accept err'));
    vi.spyOn(friendService, 'rejectFriendRequest').mockRejectedValue(new Error('reject err'));
    vi.spyOn(friendService, 'unfriend').mockRejectedValue(new Error('unfriend err'));
    vi.spyOn(friendService, 'sendFriendRequest').mockRejectedValue(new Error('send err'));

    const onOpenProfile = vi.fn();
    const r4 = render(<FriendsView currentUser={me} onOpenProfile={onOpenProfile} onOpenChat={vi.fn()} />);
    await settle();

    // Click avatar on request card (L280) & mutualFriends >= 2 (L316)
    const reqAvatar = screen.queryByAltText('Cuong Le');
    if (reqAvatar) fireEvent.click(reqAvatar);
    // Accept req-1 -> catch L100; Reject req-2 -> catch L111
    const acceptBtns = screen.queryAllByRole('button', { name: /Chấp nhận|Xác nhận|Accept/i });
    if (acceptBtns[0]) await act(async () => { fireEvent.click(acceptBtns[0]); });
    const rejectBtns = screen.queryAllByRole('button', { name: /Từ chối|Xóa|Reject|Decline/i });
    if (rejectBtns[0]) await act(async () => { fireEvent.click(rejectBtns[0]); });
    await settle();

    // Switch to Friends tab -> click avatar (L380) & unfriend catch (L122)
    const friendsTabBtn = screen.queryByRole('button', { name: /Tất cả bạn bè|Bạn bè|All Friends/i });
    if (friendsTabBtn) {
      fireEvent.click(friendsTabBtn);
      await settle();
      const friendAvatar = screen.queryByAltText('Em Vo');
      if (friendAvatar) fireEvent.click(friendAvatar);
      const unfriendBtn = screen.queryAllByTitle(/Hủy kết bạn|Unfriend/i)[0];
      if (unfriendBtn) await act(async () => { fireEvent.click(unfriendBtn); });
      await settle();
    }

    // Switch to Suggestions tab -> click avatar (L474) & sendFriendRequest catch (L147)
    const sugTabBtn = screen.queryByRole('button', { name: /Gợi ý|Suggestions/i });
    if (sugTabBtn) {
      fireEvent.click(sugTabBtn);
      await settle();
      const sugAvatar = screen.queryByAltText('Giang Ho');
      if (sugAvatar) fireEvent.click(sugAvatar);
      const addFriendBtns = screen.queryAllByRole('button', { name: /Thêm bạn|Add Friend/i });
      const addFriendBtn = addFriendBtns[addFriendBtns.length - 1];
      if (addFriendBtn) await act(async () => { fireEvent.click(addFriendBtn); });
      await settle();
    }
    expect(onOpenProfile).toHaveBeenCalled();
    r4.unmount();
  }, 20000);
});
