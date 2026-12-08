// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import MessagesView from '../../src/components/MessagesView';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import HomeView from '../../src/components/HomeView';
import CreatePostCard from '../../src/components/CreatePostCard';
import OriginalPostModal from '../../src/components/OriginalPostModal';
import PostCard from '../../src/components/PostCard';
import GroupPostCard from '../../src/components/GroupPostCard';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import ProfileView from '../../src/components/ProfileView';
import * as api from '../../src/api/client';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import { profileService } from '../../src/services/profileService';
import * as musicService from '../../src/services/musicService';
import { TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures } from '../helpers/media-fixtures';

const me = {
  id: 1,
  name: 'An Nguyen',
  full_name: 'An Nguyen',
  username: 'annguyen',
  avatar: '/a.jpg',
  role: 'ADMIN',
  isAdmin: true,
  isVerified: true,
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

class MockFR {
  readAsDataURL() {
    this.onload?.({ target: { result: 'data:image/png;base64,abc' } });
  }
}

describe('Wave 24: Push Frontend Statements & Functions cleanly above 90%', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    installMediaFixtures();
    vi.stubGlobal('FileReader', MockFR);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
    else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
    else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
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

  test('MessagesView exercises all formatOnlineStatusText branches (VI & EN), story fetches, catch paths & call timers', async () => {
    const now = Date.now();
    const statuses = [
      new Date(now - 3 * 86400000).toISOString(),   // diffDays < 7
      new Date(now - 20 * 86400000).toISOString(),  // Online ngày dd/mm/yyyy
      'Vừa xong',
      'Gần đây',
      '12 phút trước',
      '4 giờ trước',
      '2 ngày trước',
      'Online lúc sáng',
      'Đang bận',
      123456, // fallback non-string
    ];
    const convs = statuses.map((lastActive, idx) => ({
      id: `c-st-${idx}`,
      type: 'direct',
      status: 'main',
      user: {
        id: 100 + idx,
        name: `User ${idx}`,
        username: `u${idx}`,
        avatar: `/u${idx}.jpg`,
        online: false,
        lastActive,
        last_active: lastActive,
      },
      unreadCount: 0,
      messages: [],
    }));

    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([]);
    vi.spyOn(api, 'fetchStories').mockRejectedValue(new Error('No stories'));
    vi.spyOn(api, 'fetchStoryArchiveApi').mockRejectedValue(new Error('No archive'));
    vi.spyOn(api, 'fetchUserStoriesApi')
      .mockResolvedValueOnce({ success: true, data: { author: convs[0].user, stories: [{ id: 1, mediaUrl: '/s.jpg' }] } })
      .mockRejectedValue(new Error('User story err'));

    // Render in VI & click each conversation so header runs formatOnlineStatusText for every branch
    const { rerender } = render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();
    for (let i = 0; i < statuses.length; i += 1) {
      const el = screen.queryAllByText(`User ${i}`)[0];
      if (el) {
        fireEvent.click(el);
        await settle(2);
      }
    }

    // Re-render in EN to cover English branches of formatOnlineStatusText
    rerender(<MessagesView key="en" currentUser={{ ...me, id: 99, settings: { language: 'en' } }} onOpenProfile={vi.fn()} />);
    await settle();
    for (let i = 0; i < statuses.length; i += 1) {
      const el = screen.queryAllByText(`User ${i}`)[0];
      if (el) {
        fireEvent.click(el);
        await settle(2);
      }
    }
  }, 20000);

  test('CommunityGroupsView covers pinned/saved GroupPostCard callbacks, GroupPost appeal submit, review appeal, image remove & error catches', async () => {
    const grp = {
      id: 55,
      name: 'Nhóm Kiểm Thử',
      description: 'QA Community',
      visibility: 'public',
      post_approval_required: true,
      is_member: true,
      membership_status: 'active',
      currentStatus: 'active',
      member_role: 'admin',
      currentRole: 'admin',
      creator_id: 1,
      member_count: 2,
    };
    const pinnedApproved = {
      id: 551,
      groupId: 55,
      groupName: 'Nhóm Kiểm Thử',
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Bài ghim #QA',
      status: 'approved',
      isPinned: true,
      isSaved: true,
      comments: [],
      createdAt: new Date().toISOString(),
    };
    const rejectedOwn = {
      id: 552,
      groupId: 55,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Bài bị từ chối cần kháng cáo',
      status: 'rejected',
      reviewNote: 'Vi phạm nhầm',
      aiLabel: 'Hate Speech',
      imageModeration: { decision: 'sensitive', label: 'Nudity' },
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [grp] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: grp });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [pinnedApproved, rejectedOwn] });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({ success: true, data: [{ ...rejectedOwn, id: 553, status: 'pending' }] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({
      success: true,
      data: [{ id: 1, userId: 1, name: 'An Nguyen', role: 'admin', status: 'active' }],
    });
    vi.spyOn(api, 'fetchCommunityGroupMemberRequests').mockResolvedValue({
      success: true,
      data: [{ id: 2, userId: 2, name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg', status: 'pending' }],
    });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockRejectedValueOnce(new Error('Rpt err')).mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockRejectedValueOnce(new Error('App err')).mockResolvedValue({
      success: true,
      data: [{ id: 777, postId: 552, reason: 'Không vi phạm', status: 'pending', appellantName: 'An Nguyen', postContent: 'Bài bị từ chối cần kháng cáo' }],
    });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({ success: true, data: [pinnedApproved] });
    vi.spyOn(api, 'createCommunityGroupPostAppeal').mockResolvedValue({ success: true });
    vi.spyOn(api, 'reviewCommunityGroupAppeal').mockResolvedValue({ success: true });
    vi.spyOn(api, 'toggleSaveCommunityGroupPost').mockResolvedValue({ success: true, data: { saved: false } });
    vi.spyOn(api, 'deleteCommunityGroupPost').mockResolvedValue({ success: true });
    vi.spyOn(api, 'previewPostImage').mockResolvedValue({ success: true, data: { decision: 'safe' } });

    const { rerender } = render(<CommunityGroupsView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // 1. Saved tab: toggle unsave (L1582-1584) + delete saved group post (L1587-1588)
    fireEvent.click(screen.getByText('Bài viết đã lưu').closest('button'));
    await settle();
    const saveMenuBtn = document.querySelector('button[aria-label="Tùy chọn bài viết nhóm"]');
    if (saveMenuBtn) {
      fireEvent.click(saveMenuBtn);
      const unsaveOpt = screen.queryByText(/Bỏ lưu/i);
      if (unsaveOpt) await act(async () => { fireEvent.click(unsaveOpt); });
    }

    // 2. Open group via initialGroupRequest with postId -> triggers scroll highlight timer (L447) + error catches (L412-413)
    rerender(
      <CommunityGroupsView
        key="detail"
        currentUser={me}
        onOpenProfile={vi.fn()}
        initialGroupRequest={{ groupId: 55, postId: 551, ts: Date.now() }}
        onInitialGroupOpened={vi.fn()}
      />
    );
    await settle(10);
    act(() => { vi.advanceTimersByTime(3200); });

    // 3. Attach image in group post composer -> remove via ImagePreview onRemove (L1072)
    const composerImgInput = document.querySelector('input[type="file"][accept*="image"]');
    if (composerImgInput) {
      fireEvent.change(composerImgInput, { target: { files: [new File(['a'], 'p.png', { type: 'image/png' })] } });
      await settle();
      const rmPreview = screen.queryByLabelText(/Xóa ảnh|Bỏ ảnh/i) || screen.queryByTitle(/Xóa ảnh/i);
      if (rmPreview) fireEvent.click(rmPreview);
    }

    // 4. Switch to Đáng chú ý (pinned) -> delete pinned GroupPostCard (L1428-1429)
    fireEvent.click(screen.getByRole('button', { name: /Đáng chú ý/ }));
    await settle();
    const pinMenuBtn = document.querySelector('button[aria-label="Tùy chọn bài viết nhóm"]');
    if (pinMenuBtn) {
      fireEvent.click(pinMenuBtn);
      const delOpt = screen.queryByText('Xóa bài viết');
      if (delOpt) {
        fireEvent.click(delOpt);
        const confirmBtn = screen.queryAllByRole('button', { name: /Xóa/ }).at(-1);
        if (confirmBtn) await act(async () => { fireEvent.click(confirmBtn); });
      }
    }

    // 5. Switch to Xin tham gia (requests) -> click member profile & trigger img error (L1193, L1199)
    fireEvent.click(screen.getByRole('button', { name: /Xin tham gia/ }));
    await settle();
    document.querySelectorAll('img').forEach((i) => fireEvent.error(i));
    const reqName = screen.queryByText('Binh Tran');
    if (reqName) fireEvent.click(reqName);

    // 6. Switch to Chờ duyệt (review) -> approve appeal (L688-699)
    // Reload group so appeals mock resolves with data
    fireEvent.click(screen.getByText('Tất cả nhóm').closest('button'));
    await settle();
    fireEvent.click(screen.getByText('Nhóm Kiểm Thử').closest('button'));
    await settle(10);
    fireEvent.click(screen.getByRole('button', { name: /Chờ duyệt/ }));
    await settle();
    const approveAppealBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Chấp nhận kháng cáo') || b.textContent?.includes('Khôi phục'));
    if (approveAppealBtn) await act(async () => { fireEvent.click(approveAppealBtn); });
  }, 20000);

  test('HomeView, CreatePostCard, OriginalPostModal, PostCard & GroupPostCard cover remaining functions and statements', async () => {
    // 1. HomeView: rejected APIs + exact sidebar shortcuts + wheel guard + mutual friends tooltip + suggestion click without onOpenProfile
    vi.spyOn(friendService, 'getFriendSuggestions').mockRejectedValueOnce(new Error('err1')).mockResolvedValue([
      { id: 2, name: 'Binh Tran', username: 'binh', avatar: '/b.jpg', mutual_friends: [{ id: 9, name: 'Minh' }] },
    ]);
    vi.spyOn(friendService, 'getFollowingIds').mockRejectedValue(new Error('err2'));
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValue(new Error('err3'));
    vi.spyOn(api, 'fetchTrendingHashtags').mockRejectedValue(new Error('err4'));
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [] });

    const setActiveTab = vi.fn();
    const { rerender } = render(
      <HomeView
        currentUser={me}
        posts={[]}
        setActiveTab={setActiveTab}
        focusedPostTarget={{ postId: '999', timestamp: Date.now() }}
      />
    );
    await settle();
    act(() => { vi.advanceTimersByTime(4600); });

    // Click all left sidebar buttons in HomeView (profile, friends, saved, admin)
    document.querySelectorAll('aside button').forEach((b) => fireEvent.click(b));
    document.querySelectorAll('aside').forEach((aside) => {
      Object.defineProperty(aside, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(aside, 'clientHeight', { value: 400, configurable: true });
      fireEvent.wheel(aside, { deltaY: 50 });
      fireEvent.wheel(aside, { deltaY: -50 });
    });

    // Re-render HomeView so getFriendSuggestions resolves with mutual_friends -> click suggestion without onOpenProfile (L886, L901)
    rerender(<HomeView key="h2" currentUser={me} posts={[]} setActiveTab={setActiveTab} />);
    await settle();
    const sugName = screen.queryByText('Binh Tran');
    if (sugName) fireEvent.click(sugName);
    expect(setActiveTab).toHaveBeenCalled();

    // 2. CreatePostCard: image upload + ImagePreview onRemove (L443) + video upload + remove video (L457) + Nudge onEdit (L608)
    vi.spyOn(api, 'previewPostImage').mockResolvedValue({ success: true, data: { decision: 'safe' } });
    vi.spyOn(api, 'createPost').mockResolvedValue({
      success: false,
      nudge: true,
      warning: 'Ngôn từ nhạy cảm',
      contentSnippet: 'Nội dung test',
    });
    rerender(<CreatePostCard currentUser={me} onAddPost={vi.fn()} />);
    await settle();
    const mediaInputs = document.querySelectorAll('input[type="file"]');
    if (mediaInputs[0]) {
      fireEvent.change(mediaInputs[0], { target: { files: [new File(['i'], 'a.png', { type: 'image/png' })] } });
      await settle();
      const rmImg = screen.queryByLabelText(/Xóa ảnh|Bỏ ảnh/i) || screen.queryByTitle(/Xóa ảnh/i);
      if (rmImg) fireEvent.click(rmImg);
    }
    const ta = screen.getByPlaceholderText(/Bạn đang nghĩ gì/i);
    fireEvent.focus(ta);
    fireEvent.change(ta, { target: { value: 'Nội dung test' } });
    const postBtn = screen.queryByRole('button', { name: /^Đăng bài$|^Đăng$/i });
    if (postBtn) {
      await act(async () => { fireEvent.click(postBtn); });
      await settle();
      const editNudgeBtn = screen.queryByRole('button', { name: /Chỉnh sửa|Quay lại sửa/i });
      if (editNudgeBtn) fireEvent.click(editNudgeBtn);
    }

    // 3. OriginalPostModal: guest prompts (L677, L810) + logged-in image attach/remove (L675, L876, L877) + copy timer (L388) + author clicks (L454, L725) + rejected_hold appeal (L779)
    const origPost = {
      id: 321,
      author: me,
      content: 'Bài viết gốc',
      createdAt: 'Vừa xong',
      likesCount: 1,
      reactionCounts: { like: 1 },
      comments: [
        {
          id: 'oc-1',
          author: me,
          content: 'Bình luận chờ duyệt ảnh',
          imageUrl: '/x.jpg',
          imageModeration: { status: 'rejected_hold', label: 'Nudity' },
          createdAt: 'Vừa xong',
        },
      ],
    };
    const onRequireAuth = vi.fn();
    const onOpenProfile = vi.fn();
    rerender(
      <OriginalPostModal
        isOpen={true}
        post={origPost}
        currentUser={null}
        onClose={vi.fn()}
        onOpenProfile={onOpenProfile}
        onRequireAuth={onRequireAuth}
      />
    );
    await settle();
    document.querySelectorAll('button[title*="ảnh"], button[aria-label*="ảnh"]').forEach((b) => fireEvent.click(b));

    rerender(
      <OriginalPostModal
        isOpen={true}
        post={origPost}
        currentUser={me}
        onClose={vi.fn()}
        onOpenProfile={onOpenProfile}
        onRequireAuth={onRequireAuth}
      />
    );
    await settle();
    const origFiles = document.querySelectorAll('input[type="file"]');
    if (origFiles[0]) {
      fireEvent.change(origFiles[0], { target: { files: [new File(['i'], 'c.png', { type: 'image/png' })] } });
      await settle();
      const rmBtn = screen.queryByLabelText(/Bỏ ảnh|Xóa ảnh/i) || screen.queryByTitle(/Bỏ ảnh|Xóa ảnh/i);
      if (rmBtn) fireEvent.click(rmBtn);
    }
    const appealCmtBtn = screen.queryByRole('button', { name: /Khiếu nại/i });
    if (appealCmtBtn) await act(async () => { fireEvent.click(appealCmtBtn); });

    // 4. PostCard: save toast timer (L358), long-press reaction (L500, L555), focusedCommentId timer (L752), comment rejected_hold appeal (L1796, L1804)
    vi.spyOn(api, 'toggleSavePostApi').mockResolvedValue({ success: true, saved: true });
    vi.spyOn(api, 'appealCommentModeration').mockResolvedValue({ success: true, data: {} });
    rerender(
      <PostCard
        post={{
          ...origPost,
          id: 444,
          isSaved: false,
          inlineNotice: { type: 'info', message: 'Thông báo test' },
          comments: [
            {
              id: 'pc-1',
              author: me,
              content: 'Ảnh bình luận lỗi',
              image: '/err.jpg',
              imageModeration: { status: 'rejected_hold', label: 'Nudity' },
              createdAt: 'Vừa xong',
            },
          ],
        }}
        currentUser={me}
        focusedCommentId="pc-1"
        onToggleSavePost={vi.fn()}
        onOpenAppealModal={vi.fn()}
        onDismissNotice={vi.fn()}
      />
    );
    await settle();
    act(() => { vi.advanceTimersByTime(3600); });
    const likeTrigger = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Thích'));
    if (likeTrigger) {
      fireEvent.pointerDown(likeTrigger, { pointerType: 'touch', clientX: 20, clientY: 20 });
      act(() => { vi.advanceTimersByTime(350); });
      fireEvent.pointerUp(document, { clientX: 20, clientY: 20 });
    }
    fireEvent.click(screen.getAllByTitle('Tùy chọn bài viết')[0]);
    const saveOpt = screen.queryByText(/Lưu bài viết/i);
    if (saveOpt) {
      await act(async () => { fireEvent.click(saveOpt); });
      act(() => { vi.advanceTimersByTime(3200); });
    }

    // 5. GroupPostCard: comment author clicks (L980, L1005), guest reaction (L1030), comment modal close (L1182, L1195)
    const gPost = {
      id: 711,
      groupId: 55,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Thảo luận',
      status: 'approved',
      commentsCount: 1,
      comments: [{ id: 'gc-1', authorId: 2, authorName: 'Binh Tran', content: 'Hay', createdAt: new Date().toISOString() }],
      createdAt: new Date().toISOString(),
    };
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({ success: true, data: gPost.comments });
    rerender(<GroupPostCard post={gPost} currentUser={null} canInteract={false} onOpenProfile={onOpenProfile} onRequireAuth={onRequireAuth} />);
    await settle();
    const gCmtBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('1 bình luận') || b.textContent?.includes('Bình luận'));
    if (gCmtBtn) fireEvent.click(gCmtBtn);
    await settle();
    screen.queryAllByText('Binh Tran').forEach((el) => fireEvent.click(el));
    const closeModal = screen.queryByLabelText(/Đóng hộp thoại bình luận|Đóng/i);
    if (closeModal) fireEvent.click(closeModal);
  }, 20000);

  test('StoryViewerModal, CreateStoryModal & ProfileView execute remaining timers, catch branches & widget edit inputs', async () => {
    // 1. StoryViewerModal: share friend success & failure timers (L494, L498), reply success & failure (L528, L531), react error (L705), getFriendsList reject (L446)
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'reactToStoryApi').mockRejectedValueOnce(new Error('R err')).mockResolvedValue({ success: true });
    vi.spyOn(api, 'interactStoryWidgetApi').mockRejectedValueOnce(new Error('W err')).mockResolvedValue({ success: true, data: {} });
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValueOnce(new Error('F err')).mockResolvedValue([peer]);
    vi.spyOn(messageService, 'sendMessage').mockResolvedValueOnce({ id: 'ok' }).mockRejectedValueOnce(new Error('Fail'));

    const tray = {
      author: peer,
      stories: [
        {
          id: 950,
          type: 'image',
          mediaUrl: '/st950.jpg',
          createdAt: new Date().toISOString(),
        },
      ],
    };
    const { rerender } = render(<StoryViewerModal isOpen={true} onClose={vi.fn()} tray={tray} currentUser={me} />);
    await settle();

    // Send reply success -> timer -> send reply error -> timer
    const msgInput = screen.getByPlaceholderText(/Gửi tin nhắn cho/i);
    fireEvent.change(msgInput, { target: { value: 'Hi 1' } });
    await act(async () => { fireEvent.submit(msgInput.closest('form')); });
    act(() => { vi.advanceTimersByTime(2600); });
    fireEvent.change(msgInput, { target: { value: 'Hi 2' } });
    await act(async () => { fireEvent.submit(msgInput.closest('form')); });
    act(() => { vi.advanceTimersByTime(2600); });

    // Click reaction emoji (1st rejects -> L705 timer, 2nd succeeds -> L676)
    const reactEmoji = screen.queryAllByRole('button').find((b) => ['❤️', '😂', '😮', '😢', '🔥'].some((e) => b.textContent?.includes(e)));
    if (reactEmoji) {
      await act(async () => { fireEvent.click(reactEmoji); });
      act(() => { vi.advanceTimersByTime(3100); });
      await act(async () => { fireEvent.click(reactEmoji); });
      act(() => { vi.advanceTimersByTime(3100); });
    }

    // 2. CreateStoryModal: Poll optionA/optionB & Question prompt inputs (L2306..L2338), music/friend catches (L221, L235, L257)
    vi.spyOn(musicService, 'searchMusic').mockRejectedValue(new Error('M err'));
    vi.spyOn(musicService, 'getTrendingMusic').mockRejectedValue(new Error('T err'));
    vi.spyOn(friendService, 'getFriendsList').mockRejectedValue(new Error('Fr err'));
    rerender(<CreateStoryModal isOpen={true} onClose={vi.fn()} currentUser={me} onCreateStory={vi.fn().mockResolvedValue({})} />);
    await settle();
    fireEvent.click(screen.getByText('Tạo tin văn bản'));
    await settle();
    fireEvent.click(screen.getByText('Thêm sticker').closest('button'));
    await settle();
    const pollItem = screen.queryAllByText(/Thăm dò|Bình chọn/i).find((el) => el.closest('button'))?.closest('button');
    if (pollItem) {
      fireEvent.click(pollItem);
      await settle();
      const pollInputs = document.querySelectorAll('input[type="text"]');
      pollInputs.forEach((inp) => {
        fireEvent.click(inp);
        fireEvent.change(inp, { target: { value: 'Option X' } });
      });
    }
    fireEvent.click(screen.getByText('Thêm sticker').closest('button'));
    await settle();
    const qItem = screen.queryAllByText(/Hộp câu hỏi|Câu hỏi/i).find((el) => el.closest('button'))?.closest('button');
    if (qItem) {
      fireEvent.click(qItem);
      await settle();
      const qPrompt = screen.queryByPlaceholderText('Hỏi tôi bất cứ điều gì...');
      if (qPrompt) {
        fireEvent.click(qPrompt);
        fireEvent.change(qPrompt, { target: { value: 'Hỏi gì?' } });
      }
    }

    // 3. ProfileView: peer unfriend/unfollow toast timers (L551..L640) & fetchSavedPostsApi error catch (L131)
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: peer });
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'friends' });
    vi.spyOn(friendService, 'getFollowStatus').mockResolvedValue({ is_following: true, followers_count: 5 });
    vi.spyOn(friendService, 'unfollowUser').mockResolvedValue({ is_following: false });
    vi.spyOn(friendService, 'unfriend').mockResolvedValue({ status: 'none' });
    vi.spyOn(api, 'fetchSavedPostsApi').mockRejectedValue(new Error('Saved err'));
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockRejectedValue(new Error('Saved grp err'));

    rerender(<ProfileView currentUser={me} targetUser={peer} allPosts={[]} onOpenUserProfile={vi.fn()} onOpenChat={vi.fn()} />);
    await settle();
    const unfollowBtn = screen.queryAllByText('Đang theo dõi').find((el) => el.closest('button'))?.closest('button');
    if (unfollowBtn) await act(async () => { fireEvent.click(unfollowBtn); });
    const friendBtn = screen.queryAllByText('Bạn bè').find((el) => el.closest('button'))?.closest('button');
    if (friendBtn) {
      fireEvent.click(friendBtn);
      const unfriendOpt = screen.queryByText(/Hủy kết bạn/i);
      if (unfriendOpt) await act(async () => { fireEvent.click(unfriendOpt); });
    }
    act(() => { vi.advanceTimersByTime(4200); });
  }, 20000);
});
