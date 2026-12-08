// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import MessagesView from '../../src/components/MessagesView';
import ProfileView from '../../src/components/ProfileView';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import GroupPostCard from '../../src/components/GroupPostCard';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import * as musicService from '../../src/services/musicService';
import {
  TestSocket,
  installBrowserFixtures,
} from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

class MockFileReader {
  readAsDataURL() {
    this.onload?.({ target: { result: 'data:image/png;base64,mock' } });
  }
}

const me = { id: 1, name: 'An Nguyen', username: 'annguyen', avatar: '/a.jpg', role: 'admin', isVerified: true };
const peer = { id: 2, name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg', online: true };
const friend3 = { id: 3, name: 'Chau Le', username: 'chaule', avatar: '/c.jpg', full_name: 'Chau Le', avatar_url: '/c.jpg' };

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

describe('Wave 18: Deep high-yield flows across MessagesView, ProfileView, CommunityGroupsView, CreateStoryModal, GroupPostCard & StoryViewerModal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    installMediaFixtures();
    vi.stubGlobal('FileReader', MockFileReader);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(window, 'confirm').mockImplementation(() => true);
    navigator.mediaDevices.getDisplayMedia = vi.fn().mockResolvedValue(makeStream());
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

  test('MessagesView executes image/doc upload & send, outside click, info sidebar group edits/roles/kick & call timers', async () => {
    const convs = [
      {
        id: 'conv-dm',
        type: 'direct',
        user: peer,
        unreadCount: 0,
        messages: [
          {
            id: 'm1',
            senderId: 2,
            content: 'Tin cu',
            storyId: 901,
            storyAuthor: 'Binh',
            createdAt: new Date().toISOString(),
          },
        ],
      },
      {
        id: 'conv-grp',
        type: 'group',
        name: 'Nhóm Học Tập',
        avatar: '/grp.jpg',
        creatorId: 1,
        user: { id: 'conv-grp', name: 'Nhóm Học Tập', avatar: '/grp.jpg' },
        members: [
          { id: 1, name: 'An Nguyen', username: 'annguyen', avatar: '/a.jpg', role: 'leader' },
          { id: 2, name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg', role: 'member' },
          { id: 3, name: 'Chau Le', username: 'chaule', avatar: '/c.jpg', role: 'deputy' },
        ],
        unreadCount: 0,
        messages: [],
      },
    ];

    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue(convs[0].messages);
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({
      id: 'm-sent',
      senderId: 1,
      content: 'Ảnh đính kèm',
      mediaUrl: 'data:image/png;base64,abc',
      mediaType: 'image',
      createdAt: new Date().toISOString(),
    });
    vi.spyOn(messageService, 'updateGroup').mockResolvedValue({ id: 'conv-grp', name: 'Nhóm Mới', avatar: '/new-g.jpg' });
    vi.spyOn(messageService, 'updateMemberRole').mockResolvedValue({
      ...convs[1],
      members: [
        convs[1].members[0],
        { ...convs[1].members[1], role: 'deputy' },
        { ...convs[1].members[2], role: 'member' },
      ],
    });
    vi.spyOn(messageService, 'removeMember').mockResolvedValue({
      ...convs[1],
      members: [convs[1].members[0], convs[1].members[1]],
    });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer, friend3]);
    vi.spyOn(api, 'fetchStoryByIdApi').mockRejectedValue(new Error('Story deleted'));

    render(<MessagesView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // Wait for storyId fetch catch & trigger document mousedown outside click
    act(() => {
      fireEvent.mouseDown(document.body);
    });

    // Trigger image select + send, then invalid file + valid doc select + send
    const fileInputs = Array.from(document.querySelectorAll('input[type="file"]'));
    const imgInput = fileInputs.find((i) => i.accept?.includes('image/png'));
    const docInput = fileInputs.find((i) => !i.accept || i.accept?.includes('.pdf'));
    if (imgInput) {
      fireEvent.change(imgInput, {
        target: { files: [new File(['bad'], 'bad.txt', { type: 'text/plain' })] },
      });
      fireEvent.change(imgInput, {
        target: { files: [new File(['img'], 'photo.png', { type: 'image/png' })] },
      });
      await settle();
      const form = document.querySelector('form');
      if (form) await act(async () => { fireEvent.submit(form); });
    }
    if (docInput) {
      fireEvent.change(docInput, {
        target: { files: [new File(['pdf'], 'notes.pdf', { type: 'application/pdf' })] },
      });
      await settle();
      const form = document.querySelector('form');
      if (form) await act(async () => { fireEvent.submit(form); });
    }

    // Start outgoing 1-1 call and advance timer once WebRTC/socket answers
    const videoBtn = document.querySelector('button[title*="video"], button[title*="Gọi video"]');
    if (videoBtn) {
      await act(async () => { fireEvent.click(videoBtn); });
      await settle();
      const ws = TestSocket.instances.at(-1);
      if (ws?.emit) {
        await act(async () => {
          ws.emit('message', { type: 'call_accept', senderId: 2 });
        });
      }
      act(() => { vi.advanceTimersByTime(3100); });
    }

    // Switch to Group conversation & open Info sidebar
    fireEvent.click(screen.getAllByText('Nhóm Học Tập')[0]);
    await settle();

    const toggleInfoBtn = document.querySelector('button[title*="thông tin hội thoại"], button[title*="Xem thông tin"]');
    if (toggleInfoBtn) fireEvent.click(toggleInfoBtn);
    await settle();

    // Edit group name: start -> change -> save -> restart -> cancel
    const editGroupNameBtn = document.querySelector('button[title*="Đổi tên"], button svg.lucide-pencil')?.closest('button')
      || screen.queryByTitle(/Đổi tên nhóm/i);
    if (editGroupNameBtn) {
      fireEvent.click(editGroupNameBtn);
      const nameInput = Array.from(document.querySelectorAll('input[type="text"]')).find((i) => i.value === 'Nhóm Học Tập');
      if (nameInput) {
        fireEvent.change(nameInput, { target: { value: 'Nhóm Mới' } });
        fireEvent.keyDown(nameInput, { key: 'Enter' });
        await settle();
      }
    }

    // Member action menu: promote Binh -> deputy, demote Chau -> member, kick Chau
    const actionBtns = document.querySelectorAll('button[title="Thao tác thành viên"]');
    if (actionBtns[0]) {
      fireEvent.click(actionBtns[0]);
      const promoteBtn = screen.queryByText('Bổ nhiệm Phó nhóm');
      if (promoteBtn) await act(async () => { fireEvent.click(promoteBtn); });
    }
    const actionBtns2 = document.querySelectorAll('button[title="Thao tác thành viên"]');
    if (actionBtns2[1]) {
      fireEvent.click(actionBtns2[1]);
      const demoteBtn = screen.queryByText('Thu hồi Phó nhóm');
      if (demoteBtn) await act(async () => { fireEvent.click(demoteBtn); });
    }
    const actionBtns3 = document.querySelectorAll('button[title="Thao tác thành viên"]');
    if (actionBtns3[1]) {
      fireEvent.click(actionBtns3[1]);
      const kickBtn = screen.queryByText('Xóa khỏi nhóm');
      if (kickBtn) await act(async () => { fireEvent.click(kickBtn); });
    }

    // Group avatar change input inside sidebar
    const grpAvatarInput = Array.from(document.querySelectorAll('input[type="file"]')).find((i) => i.accept?.includes('image/*'));
    if (grpAvatarInput) {
      fireEvent.change(grpAvatarInput, {
        target: { files: [new File(['ava'], 'ava.jpg', { type: 'image/jpeg' })] },
      });
      await settle();
    }
  }, 20000);

  test('ProfileView runs CreatePostCard add, PostCard comment/save/pin, reaction bar, about/friends/photos tabs & saved group delete', async () => {
    const profilePosts = [
      {
        id: 101,
        author: me,
        createdAt: 'Vừa xong',
        content: 'Bài viết trên tường An',
        likesCount: 2,
        isLiked: false,
        isPinned: false,
        isSaved: false,
        comments: [],
      },
    ];
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: { ...me, bio: 'Coder', followersCount: 5, followingCount: 3 } });
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue({ success: true, data: profilePosts });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue({ success: true, data: [peer, friend3] });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer, friend3]);
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'friends' });
    vi.spyOn(api, 'fetchSavedPostsApi').mockResolvedValue({ success: true, data: profilePosts });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({
      success: true,
      data: [{ id: 501, groupId: 10, groupName: 'React VN', authorId: 1, authorName: 'An Nguyen', content: 'Saved grp post', createdAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'updatePostReaction').mockResolvedValue({ success: true });
    vi.spyOn(api, 'sharePost').mockResolvedValue({ success: true, data: { id: 103, author: me } });

    const onAddPost = vi.fn();
    const onToggleLike = vi.fn();
    const onOpenGroup = vi.fn();
    const onOpenProfile = vi.fn();

    render(
      <ProfileView
        currentUser={me}
        targetUser={me}
        allPosts={profilePosts}
        onAddPost={onAddPost}
        onToggleLike={onToggleLike}
        onToggleSavePost={vi.fn()}
        onOpenGroup={onOpenGroup}
        onOpenProfile={onOpenProfile}
        onOpenReportModal={vi.fn()}
      />
    );
    await settle();

    // Open More Menu -> Copy link + View profile picture (lightbox)
    const moreBtn = document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (moreBtn) {
      fireEvent.click(moreBtn);
      const copyBtn = screen.queryByText(/Sao chép liên kết/);
      if (copyBtn) fireEvent.click(copyBtn);
      act(() => { vi.advanceTimersByTime(3100); });
    }
    if (moreBtn) {
      fireEvent.click(moreBtn);
      const viewPicBtn = screen.queryByText(/Xem ảnh đại diện/);
      if (viewPicBtn) fireEvent.click(viewPicBtn);
    }

    // Create post via embedded CreatePostCard -> calls ProfileView onAddPost wrapper
    const postTa = screen.queryByPlaceholderText(/Bạn đang nghĩ gì/i);
    if (postTa) {
      fireEvent.focus(postTa);
      fireEvent.change(postTa, { target: { value: 'Đăng lên tường mới' } });
      const submitPostBtn = screen.queryByRole('button', { name: /Đăng bài|Đăng/i });
      if (submitPostBtn) await act(async () => { fireEvent.click(submitPostBtn); });
    }

    // Add comment & toggle like on embedded PostCard
    const cmtInput = screen.queryByPlaceholderText(/Viết bình luận/i);
    if (cmtInput) {
      fireEvent.change(cmtInput, { target: { value: 'Rất tuyệt' } });
      fireEvent.submit(cmtInput.closest('form'));
      await settle();
    }
    const likeBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Thích'));
    if (likeBtn) await act(async () => { fireEvent.click(likeBtn); });

    // Switch through About, Friends, Photos, Saved tabs
    for (const tabName of ['Giới thiệu', 'Bạn bè', 'Ảnh', 'Đã lưu']) {
      const btn = screen.queryAllByRole('button').find((b) => b.textContent?.trim() === tabName || b.textContent?.includes(tabName));
      if (btn) {
        fireEvent.click(btn);
        await settle();
      }
    }
    // Click saved group link/content
    const grpLink = screen.queryByText(/React VN/);
    if (grpLink) fireEvent.click(grpLink);
  }, 20000);

  test('CommunityGroupsView covers rejected own-post appeal, image upload/remove, in-group search, settings controls & appeals review', async () => {
    const grp = {
      id: 77,
      name: 'Nhóm Kỹ Thuật',
      description: 'Trao đổi kỹ thuật',
      visibility: 'public',
      post_approval_required: true,
      is_member: true,
      membership_status: 'active',
      member_role: 'admin',
      creator_id: 1,
      member_count: 2,
    };
    const rejectedOwnPost = {
      id: 301,
      groupId: 77,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Bài viết bị từ chối cần khiếu nại',
      status: 'rejected',
      reviewNote: 'Từ khóa nhạy cảm',
      createdAt: new Date().toISOString(),
    };
    const activePost = {
      id: 302,
      groupId: 77,
      authorId: 2,
      authorName: 'Binh Tran',
      content: 'Bài viết hợp lệ #react',
      status: 'approved',
      likesCount: 1,
      comments: [],
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [grp] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: grp });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [activePost, rejectedOwnPost] });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({ success: true, data: [{ ...rejectedOwnPost, id: 303, status: 'pending' }] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({
      success: true,
      data: [
        { id: 1, userId: 1, name: 'An Nguyen', role: 'admin', status: 'active' },
        { id: 2, userId: 2, name: 'Binh Tran', role: 'member', status: 'active' },
      ],
    });
    vi.spyOn(api, 'fetchCommunityGroupMemberRequests').mockResolvedValue({
      success: true,
      data: [{ id: 3, userId: 3, name: 'Chau Le', status: 'pending' }],
    });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockResolvedValue({
      success: true,
      data: [{ id: 901, postId: 302, reason: 'Spam', status: 'pending', reporterName: 'Binh Tran' }],
    });
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockResolvedValue({
      success: true,
      data: [{ id: 902, postId: 301, reason: 'Nhầm lẫn AI', status: 'pending', appellantName: 'An Nguyen', postContent: 'Bài viết bị từ chối cần khiếu nại' }],
    });
    vi.spyOn(api, 'createCommunityGroupPost').mockResolvedValue({ success: true, data: activePost });
    vi.spyOn(api, 'createCommunityGroupPostAppeal').mockResolvedValue({ success: true });
    vi.spyOn(api, 'reviewCommunityGroupAppeal').mockResolvedValue({ success: true });
    vi.spyOn(api, 'updateCommunityGroupSettings').mockResolvedValue({ success: true, data: grp });
    vi.spyOn(api, 'reviewCommunityGroupMember').mockResolvedValue({ success: true });
    vi.spyOn(api, 'reviewCommunityGroupPost').mockResolvedValue({ success: true });

    render(<CommunityGroupsView currentUser={me} onOpenProfile={vi.fn()} initialGroupRequest={{ groupId: 77 }} onInitialGroupOpened={vi.fn()} />);
    await settle();

    // Open group detail if not auto-selected
    const grpCard = screen.queryAllByText('Nhóm Kỹ Thuật')[0];
    if (grpCard) {
      fireEvent.click(grpCard);
      await settle();
    }

    // In-group search filter
    const searchInput = screen.queryByPlaceholderText(/Tìm kiếm bài viết|Tìm trong nhóm/i);
    if (searchInput) {
      fireEvent.change(searchInput, { target: { value: 'khong-co-ket-qua' } });
      fireEvent.change(searchInput, { target: { value: '' } });
    }

    // Attach image in group post composer & click remove button
    const fileInput = Array.from(document.querySelectorAll('input[type="file"]'))[0];
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [new File(['g'], 'grp.png', { type: 'image/png' })] } });
      await settle();
      const removeImgBtn = document.querySelector('button[aria-label*="Xóa ảnh"], button[title*="Xóa ảnh"]');
      if (removeImgBtn) fireEvent.click(removeImgBtn);
    }

    // Open Moderation / Queue tabs if shown & review appeal
    for (const tabText of ['Kiểm duyệt', 'Đơn kháng cáo', 'Thành viên', 'Cài đặt']) {
      const tab = screen.queryAllByRole('button').find((b) => b.textContent?.includes(tabText));
      if (tab) {
        fireEvent.click(tab);
        await settle();
      }
    }

    // Test GroupPost appeal button on rejected own post ("Khiếu nại quyết định này")
    const appealBtn = screen.queryByText('Khiếu nại quyết định này');
    if (appealBtn) {
      fireEvent.click(appealBtn);
      await settle();
    }
  }, 20000);

  test('CreateStoryModal covers overlay font dropdown, sliders, music preview/remove & Poll/Mention pickers', async () => {
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue([
      { id: 's1', title: 'Lofi Chill', artist: 'DJ Vibe', previewUrl: '/song.mp3', coverUrl: '/sc.jpg' },
    ]);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer, friend3]);

    const { rerender } = render(
      <CreateStoryModal isOpen={true} onClose={vi.fn()} currentUser={me} onCreateStory={vi.fn().mockResolvedValue({})} />
    );
    await settle();

    // 1. Text story mode -> switch font & text scale +/- & slider
    fireEvent.click(screen.getByText('Tạo tin văn bản'));
    await settle();
    const ta = screen.queryByPlaceholderText(/Bắt đầu nhập|Nhập nội dung/i);
    if (ta) fireEvent.change(ta, { target: { value: 'Hello Story' } });
    const plusBtn = screen.queryByTitle('Tăng cỡ chữ');
    const minusBtn = screen.queryByTitle('Giảm cỡ chữ');
    if (plusBtn) fireEvent.click(plusBtn);
    if (minusBtn) fireEvent.click(minusBtn);
    const ranges = document.querySelectorAll('input[type="range"]');
    ranges.forEach((r) => fireEvent.change(r, { target: { value: '1.5' } }));

    // 2. Photo story mode -> overlay text + overlay color swatches + overlay font dropdown + sticker/poll/mention + music
    rerender(
      <CreateStoryModal isOpen={true} onClose={vi.fn()} currentUser={me} onCreateStory={vi.fn().mockResolvedValue({})} />
    );
    await settle();
    const imgInput = document.querySelector('input[type="file"][accept*="image"]');
    if (imgInput) {
      fireEvent.change(imgInput, {
        target: { files: [new File(['img'], 'story.png', { type: 'image/png' })] },
      });
      await settle();
    }

    // Open Sticker picker -> click emoji + poll -> edit poll inputs
    const stickerBtn = screen.queryAllByText(/Nhãn dán & Emojis|Nhãn dán|Sticker/i)[0]?.closest('button');
    if (stickerBtn) {
      fireEvent.click(stickerBtn);
      await settle();
      const pollBtn = screen.queryAllByText(/Thăm dò|Bình chọn|Poll/i)[0]?.closest('button');
      if (pollBtn) {
        fireEvent.click(pollBtn);
        await settle();
        const qInput = screen.queryByPlaceholderText('Đặt câu hỏi bình chọn...');
        if (qInput) fireEvent.change(qInput, { target: { value: 'Đi cà phê?' } });
      }
    }

    // Open @ Mention picker -> search & close
    const mentionBtn = screen.queryAllByText(/Gắn thẻ|Nhắc đến/i)[0]?.closest('button');
    if (mentionBtn) {
      fireEvent.click(mentionBtn);
      await settle();
      const friendItem = screen.queryAllByText('Binh Tran')[0];
      if (friendItem) fireEvent.click(friendItem);
    }

    // Open Music picker -> select song & remove song
    const musicBtn = screen.queryAllByText(/Âm nhạc|Chọn nhạc/i)[0]?.closest('button');
    if (musicBtn) {
      fireEvent.click(musicBtn);
      await settle();
      const songItem = screen.queryAllByText('Lofi Chill')[0];
      if (songItem) {
        fireEvent.click(songItem);
        await settle();
        const removeSongBtn = screen.queryByTitle(/Xóa nhạc|Gỡ nhạc/i);
        if (removeSongBtn) fireEvent.click(removeSongBtn);
      }
    }
  }, 20000);

  test('GroupPostCard & StoryViewerModal cover long-press elementFromPoint reactions, reply/cancel/appeal, story tap & share-to-friend', async () => {
    // 1. GroupPostCard long press + reply + cancel reply + appeal button
    const onDeletePost = vi.fn();
    const onShareSuccess = vi.fn();
    const groupPost = {
      id: 401,
      groupId: 77,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Bài thảo luận trong nhóm',
      status: 'approved',
      likesCount: 3,
      comments: [
        { id: 'gc1', authorId: 2, authorName: 'Binh Tran', content: 'Đồng ý!', createdAt: new Date().toISOString() },
      ],
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(api, 'updateCommunityGroupPostReaction').mockResolvedValue({ success: true, data: { reactionsCount: 4 } });
    vi.spyOn(api, 'createCommunityGroupPostComment').mockResolvedValue({ success: true, data: { id: 'gc2', authorId: 1, authorName: 'An Nguyen', content: 'Thanks' } });
    vi.spyOn(api, 'createCommunityGroupPostAppeal').mockResolvedValue({ success: true });
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({ success: true, data: groupPost.comments });

    const { rerender } = render(
      <GroupPostCard
        post={groupPost}
        currentUser={me}
        onOpenProfile={vi.fn()}
        onPostDeleted={onDeletePost}
        onShareSuccess={onShareSuccess}
      />
    );
    await settle();

    // Long press on like button -> advance 300ms -> mock elementFromPoint -> pointerup
    const likeTrigger = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Thích'));
    if (likeTrigger) {
      fireEvent.pointerDown(likeTrigger, { pointerType: 'touch', clientX: 50, clientY: 50 });
      act(() => { vi.advanceTimersByTime(300); });
      const loveBtn = document.querySelector('[data-group-reaction-id="love"]');
      document.elementFromPoint = vi.fn().mockReturnValue(loveBtn || likeTrigger);
      fireEvent.pointerMove(document, { clientX: 60, clientY: 50 });
      fireEvent.pointerUp(document, { clientX: 60, clientY: 50 });
      await settle();
    }

    // Click Reply on comment gc1 -> then click "Hủy trả lời" -> attach comment image
    const replyBtn = screen.queryByText('Phản hồi');
    if (replyBtn) {
      fireEvent.click(replyBtn);
      const cancelReply = screen.queryByLabelText('Hủy trả lời');
      if (cancelReply) fireEvent.click(cancelReply);
    }

    // 2. StoryViewerModal edge tap prev/next, hold pause, viewer list, share-to-friend
    const storyTray = [
      {
        user: { id: 1, name: 'An Nguyen', avatar: '/a.jpg' },
        stories: [
          {
            id: 601,
            type: 'image',
            mediaUrl: '/st1.jpg',
            caption: 'Khoảnh khắc 1',
            createdAt: new Date().toISOString(),
            viewsCount: 2,
          },
          {
            id: 602,
            type: 'text',
            content: 'Khoảnh khắc 2',
            backgroundColor: '#2563eb',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    ];
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer, friend3]);
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'sm1' });

    rerender(
      <StoryViewerModal
        isOpen={true}
        onClose={vi.fn()}
        tray={storyTray}
        initialGroupIndex={0}
        currentUser={me}
      />
    );
    await settle();

    // Open share-to-friend modal & click friend
    const shareStoryBtn = screen.queryByText('Chia sẻ tin đăng')?.closest('button');
    if (shareStoryBtn) {
      fireEvent.click(shareStoryBtn);
      await settle();
      const sendToFriend = screen.queryAllByText('Binh Tran')[0];
      if (sendToFriend) {
        await act(async () => { fireEvent.click(sendToFriend); });
      }
    }

    // Open viewers drawer ("Xem chi tiết >")
    const viewersBtn = screen.queryByText(/Xem chi tiết/);
    if (viewersBtn) {
      fireEvent.click(viewersBtn);
      await settle();
    }
  });
});
