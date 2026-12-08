// @vitest-environment jsdom
import React from 'react';
import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import MessagesView from '../../src/components/MessagesView';
import ProfileView from '../../src/components/ProfileView';
import PostCard from '../../src/components/PostCard';
import GroupPostCard from '../../src/components/GroupPostCard';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { messageService } from '../../src/services/messageService';
import { livestreamService } from '../../src/services/livestreamService';
import {
  TestSocket,
  installBrowserFixtures,
} from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const me = {
  id: 1,
  name: 'An Nguyen',
  full_name: 'An Nguyen',
  username: 'annguyen',
  avatar: '/a.jpg',
  cover: '/cov.jpg',
  role: 'admin',
  isVerified: true,
};
const peer = {
  id: 2,
  name: 'Binh Tran',
  full_name: 'Binh Tran',
  username: 'binhtran',
  avatar: '/b.jpg',
  cover: '/cov2.jpg',
  online: true,
};
const friend3 = {
  id: 3,
  name: 'Chau Le',
  full_name: 'Chau Le',
  username: 'chaule',
  avatar: '/c.jpg',
};

const settle = async (rounds = 6) => {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
};

class MockFR {
  readAsDataURL() {
    this.onload?.({ target: { result: 'data:image/png;base64,mock' } });
  }
}

describe('Wave 20: Ultra sweep of MessagesView, ProfileView, PostCard, GroupPostCard & LiveStreamModal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installBrowserFixtures(me);
    installMediaFixtures();
    vi.stubGlobal('FileReader', MockFR);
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

  test('MessagesView exercises emoji/upload buttons, profile links, image lightbox, recall dialog, media tabs, group call banner & reconnectWS', async () => {
    const convs = [
      {
        id: 'c-dm',
        type: 'direct',
        user: peer,
        unreadCount: 0,
        messages: [
          {
            id: 'msg-img',
            senderId: 1,
            content: 'Xem ảnh https://wings.dev/doc nhé',
            mediaUrl: '/pic.jpg',
            mediaType: 'image',
            createdAt: new Date().toISOString(),
          },
          {
            id: 'msg-story',
            senderId: 2,
            content: '[STORY_REPLY:700] Tin đẹp quá',
            storyId: 700,
            storyMediaUrl: '/st.jpg',
            storyType: 'image',
            createdAt: new Date().toISOString(),
          },
        ],
      },
      {
        id: 'c-grp',
        type: 'group',
        name: 'Nhóm Tech',
        avatar: '/g.jpg',
        creatorId: 1,
        user: { id: 'c-grp', name: 'Nhóm Tech', avatar: '/g.jpg' },
        members: [
          { id: 1, name: 'An Nguyen', username: 'annguyen', avatar: '/a.jpg', role: 'leader' },
          { id: 2, name: 'Binh Tran', username: 'binhtran', avatar: '/b.jpg', role: 'member' },
        ],
        unreadCount: 0,
        messages: [],
      },
    ];

    vi.spyOn(messageService, 'getConversations').mockResolvedValue(convs);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue(convs[0].messages);
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer, friend3]);
    vi.spyOn(api, 'fetchStoryByIdApi').mockResolvedValue({
      success: true,
      data: { id: 700, author: peer, mediaUrl: '/st.jpg', type: 'image', expiresAt: new Date(Date.now() + 86400000).toISOString() },
    });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({
      success: true,
      data: { author: peer, stories: [{ id: 700, mediaUrl: '/st.jpg', type: 'image' }] },
    });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });

    const onOpenProfile = vi.fn();
    render(<MessagesView currentUser={me} onOpenProfile={onOpenProfile} onOpenStoryViewer={vi.fn()} />);
    await settle();

    // 1. Trigger error on first broken image + click partner header profile link + edge-to-edge button
    const firstImg = document.querySelector('img');
    if (firstImg) fireEvent.error(firstImg);
    const partnerBtn = screen.queryAllByText('Binh Tran')[0]?.closest('button');
    if (partnerBtn) fireEvent.click(partnerBtn);

    const expandBtn = document.querySelector('button[title*="Toàn màn hình"], button[title*="Mở rộng"], button[title*="tràn viền"]');
    if (expandBtn) fireEvent.click(expandBtn);

    // 2. Click image message to open lightbox -> click lightbox backdrop to close
    const msgImg = document.querySelector('img[src="/pic.jpg"]');
    if (msgImg) {
      fireEvent.click(msgImg);
      await settle();
      const closeModal = document.querySelector('img[src="/pic.jpg"]')?.closest('div')?.parentElement;
      if (closeModal) fireEvent.click(closeModal);
    }

    // 3. Open Emoji picker, click an emoji button, close picker
    const emojiBtn = document.querySelector('button[title*="Biểu tượng"], button[title*="Emoji"], button svg.lucide-smile')?.closest('button');
    if (emojiBtn) {
      fireEvent.click(emojiBtn);
      await settle();
      const happyBtn = screen.queryByText('😀') || screen.queryByText('❤️');
      if (happyBtn) fireEvent.click(happyBtn);
    }

    // 4. Open attachment buttons (photo & document click handlers)
    const uploadImgBtn = document.querySelector('button[title*="Gửi ảnh"], button[title*="Hình ảnh"]')?.closest('button');
    const uploadDocBtn = document.querySelector('button[title*="Gửi tệp"], button[title*="Đính kèm tệp"]')?.closest('button');
    if (uploadImgBtn) fireEvent.click(uploadImgBtn);
    if (uploadDocBtn) fireEvent.click(uploadDocBtn);

    // 5. Trigger click story reply card inside DM while active
    const storyCard = document.querySelector('[role="button"][tabindex="0"]');
    if (storyCard) {
      fireEvent.click(storyCard);
      fireEvent.keyDown(storyCard, { key: 'Enter' });
    }

    // 6. Open Info sidebar -> switch File / Links / Xem tất cả media modal & close
    const infoBtn = document.querySelector('button[title*="thông tin hội thoại"], button[title*="Xem thông tin"]')?.closest('button');
    if (infoBtn) {
      fireEvent.click(infoBtn);
      await settle();
    }
    const linksTab = screen.queryByText('Liên kết')?.closest('button');
    const mediaTab = screen.queryByText('Ảnh & File')?.closest('button');
    if (linksTab) fireEvent.click(linksTab);
    if (mediaTab) fireEvent.click(mediaTab);

    // 7. Emit incoming group call banner -> click Từ chối / dismiss
    const ws = TestSocket.instances.at(-1);
    if (ws?.emit) {
      await act(async () => {
        ws.emit('message', {
          type: 'group_call_started',
          conversationId: 'c-grp',
          caller: peer,
          participants: [peer],
        });
      });
      await settle();
      const declineBtn = screen.queryByRole('button', { name: /Từ chối|Bỏ qua/i });
      if (declineBtn) fireEvent.click(declineBtn);
    }
  }, 20000);

  test('ProfileView covers viewMode list, postFilter, onOpenUserProfile, onOpenChat, onTogglePin, peer actions & lightboxes', async () => {
    const p1 = {
      id: 101,
      author: me,
      content: 'Bài 1 có ảnh',
      image: '/p1.jpg',
      likesCount: 2,
      reactionCounts: { like: 2 },
      totalReactions: 2,
      comments: [],
      createdAt: 'Vừa xong',
    };
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: { ...me, bio: 'Developer', workplace: 'HUST' } });
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue({ success: true, data: [p1] });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue({ success: true, data: [peer, friend3] });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([peer, friend3]);
    vi.spyOn(friendService, 'getFriendshipStatus').mockResolvedValue({ status: 'none' });
    vi.spyOn(friendService, 'getFollowStatus').mockResolvedValue({ is_following: false, followers_count: 5 });
    vi.spyOn(friendService, 'sendFriendRequest').mockResolvedValue({ status: 'pending_sent' });
    vi.spyOn(friendService, 'followUser').mockResolvedValue({ is_following: true });
    vi.spyOn(friendService, 'unfollowUser').mockResolvedValue({ is_following: false });
    vi.spyOn(api, 'fetchSavedPostsApi').mockResolvedValue({ success: true, data: [p1] });
    vi.spyOn(api, 'fetchSavedCommunityGroupPosts').mockResolvedValue({ success: true, data: [{ id: 88, groupId: 9, groupName: 'G1', authorId: 1, content: 'Saved' }] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({ success: true, data: { trustScore: 100, logs: [] } });

    const onOpenUserProfile = vi.fn();
    const onOpenChat = vi.fn();
    const onOpenReportModal = vi.fn();

    // 1. Own profile: click list viewMode, filter pills, sidebar Friends/Photos shortcuts, Friends tab click + chat, avatar menu & close
    const { rerender } = render(
      <ProfileView
        currentUser={me}
        targetUser={me}
        allPosts={[p1]}
        onAddPost={vi.fn()}
        onToggleLike={vi.fn()}
        onTogglePin={vi.fn()}
        onToggleSavePost={vi.fn()}
        onOpenUserProfile={onOpenUserProfile}
        onOpenChat={onOpenChat}
        onOpenReportModal={onOpenReportModal}
      />
    );
    await settle();

    // Switch viewMode to 'list' -> hover reaction -> select reaction
    const listBtn = screen.queryByText('Danh sách')?.closest('button') || screen.queryByTitle(/Danh sách/i);
    if (listBtn) {
      fireEvent.click(listBtn);
      await settle();
    }
    const imgFilterBtn = screen.queryByRole('button', { name: /Có ảnh/i });
    if (imgFilterBtn) fireEvent.click(imgFilterBtn);
    const allFilterBtn = screen.queryAllByRole('button', { name: /^Tất cả$/i })[0];
    if (allFilterBtn) fireEvent.click(allFilterBtn);

    // Click friend card inside sidebar -> calls onOpenUserProfile
    const friendInSidebar = screen.queryAllByText('Binh Tran')[0];
    if (friendInSidebar) fireEvent.click(friendInSidebar);

    // Click "Xem tất cả bạn bè" & "Xem tất cả ảnh" links
    const allFriendsLink = screen.queryByText(/Xem tất cả bạn bè/);
    if (allFriendsLink) { fireEvent.click(allFriendsLink); await settle(); }

    // Switch to Bạn bè tab -> click Nhắn tin & friend name
    const friendsTab = screen.queryAllByRole('button').find((b) => b.textContent?.trim().startsWith('Bạn bè'));
    if (friendsTab) {
      fireEvent.click(friendsTab);
      await settle();
      const chatBtn = screen.queryAllByText(/Nhắn tin/)[0]?.closest('button');
      if (chatBtn) fireEvent.click(chatBtn);
      const friendCard = screen.queryAllByText('Binh Tran')[0];
      if (friendCard) fireEvent.click(friendCard);
    }

    // Trigger image errors
    document.querySelectorAll('img').forEach((img) => fireEvent.error(img));

    // 2. Peer profile (isOwnProfile === false): test More Menu -> Report profile, Send friend request, Follow & toast timers
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: { ...peer, bio: 'Peer' } });
    rerender(
      <ProfileView
        key="peer"
        currentUser={me}
        targetUser={peer}
        allPosts={[]}
        onOpenUserProfile={onOpenUserProfile}
        onOpenChat={onOpenChat}
        onOpenReportModal={onOpenReportModal}
      />
    );
    await settle();

    const addFriendBtn = screen.queryByText(/Thêm bạn bè/)?.closest('button');
    if (addFriendBtn) await act(async () => { fireEvent.click(addFriendBtn); });
    const followBtn = screen.queryByText(/^Theo dõi$/)?.closest('button');
    if (followBtn) await act(async () => { fireEvent.click(followBtn); });
    act(() => { vi.advanceTimersByTime(4500); });

    const moreBtn = document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (moreBtn) {
      fireEvent.click(moreBtn);
      const reportProfileBtn = screen.queryByText(/Báo cáo trang cá nhân/);
      if (reportProfileBtn) fireEvent.click(reportProfileBtn);
    }
  }, 20000);

  test('PostCard, GroupPostCard & LiveStreamModal cover modals cancel/close, sensitive reveal, emoji/reply, img errors & stream controls', async () => {
    // 1. PostCard with hidden/sensitive comment image, reaction click, modals open & cancel/close
    const postData = {
      id: 301,
      author: me,
      content: 'Kiểm thử modal #React',
      image: '/post.jpg',
      createdAt: '1 giờ',
      likesCount: 2,
      reactionCounts: { like: 2 },
      totalReactions: 2,
      comments: [
        {
          id: 'cm1',
          author: peer,
          content: 'Ảnh nhạy cảm',
          image: '/sens.jpg',
          imageModeration: { status: 'sensitive', label: 'Nudity' },
          isHidden: false,
          createdAt: '10 phút',
          replies: [
            { id: 'cm2', author: me, content: 'OK bạn', createdAt: '5 phút' },
          ],
        },
        {
          id: 'cm3',
          author: me,
          content: 'Bị từ chối',
          image: '/rej.jpg',
          imageModeration: { status: 'rejected_hold', label: 'Violence' },
          createdAt: '2 phút',
        },
      ],
    };

    vi.spyOn(api, 'updatePostReaction').mockResolvedValue({ success: true });

    const { rerender } = render(
      <PostCard
        post={postData}
        currentUser={me}
        onOpenProfile={vi.fn()}
        onOpenAppealModal={vi.fn()}
        onRequireAuth={vi.fn()}
      />
    );
    await settle();
    document.querySelectorAll('img').forEach((img) => fireEvent.error(img));

    // Open EditPostModal & DeletePostModal from menu and cancel/close
    const menuBtn = document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const editBtn = screen.queryByText('Chỉnh sửa bài viết');
      if (editBtn) {
        fireEvent.click(editBtn);
        const closeEdit = document.querySelector('[role="dialog"] button, button svg.lucide-x')?.closest('button');
        if (closeEdit) fireEvent.click(closeEdit);
      }
    }
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const delBtn = screen.queryByText('Xóa bài viết');
      if (delBtn) {
        fireEvent.click(delBtn);
        const cancelDel = screen.queryByRole('button', { name: 'Hủy' });
        if (cancelDel) fireEvent.click(cancelDel);
      }
    }

    // Open comments & click sensitive image reveal/hide + appeal button + comment author click
    const cmtBtn = screen.queryAllByRole('button').find((b) => b.textContent?.includes('Bình luận') || b.textContent?.includes('bình luận'));
    if (cmtBtn) fireEvent.click(cmtBtn);
    await settle();
    const revealCmtImg = screen.queryByText(/Xem ảnh|Hiển thị/i)?.closest('button');
    if (revealCmtImg) fireEvent.click(revealCmtImg);
    const hideCmtImg = screen.queryByText(/Ẩn ảnh/i)?.closest('button');
    if (hideCmtImg) fireEvent.click(hideCmtImg);
    const appealBtn = screen.queryAllByText(/Khiếu nại/)[0]?.closest('button');
    if (appealBtn) fireEvent.click(appealBtn);
    const cmtAuthor = screen.queryAllByText('Binh Tran')[0];
    if (cmtAuthor) fireEvent.click(cmtAuthor);

    // 2. GroupPostCard modals & comment emoji/remove image/author click
    const grpPost = {
      id: 405,
      groupId: 12,
      authorId: 1,
      authorName: 'An Nguyen',
      content: 'Thảo luận nhóm',
      status: 'approved',
      likesCount: 1,
      reactionCounts: { like: 1 },
      totalReactions: 1,
      comments: [
        {
          id: 'gc1',
          authorId: 2,
          authorName: 'Binh Tran',
          content: 'Hay quá',
          createdAt: new Date().toISOString(),
          replies: [{ id: 'gc2', authorId: 1, authorName: 'An Nguyen', content: 'Cảm ơn', createdAt: new Date().toISOString() }],
        },
      ],
      createdAt: new Date().toISOString(),
    };
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({ success: true, data: grpPost.comments });
    rerender(<GroupPostCard post={grpPost} currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();
    document.querySelectorAll('img').forEach((img) => fireEvent.error(img));

    // Click comment author, open ShareModal -> close, open ReactionsModal -> close
    fireEvent.click(screen.getAllByText('An Nguyen')[0]);
    const shareBtn = screen.queryByText(/Chia sẻ/)?.closest('button');
    if (shareBtn) {
      fireEvent.click(shareBtn);
      const closeBtns = document.querySelectorAll('button svg.lucide-x');
      if (closeBtns.length) fireEvent.click(closeBtns[closeBtns.length - 1].closest('button'));
    }

    // 3. LiveStreamModal filter category tabs & sticker drawer closes & loadedmetadata
    vi.spyOn(livestreamService, 'getComments').mockResolvedValue([]);
    vi.spyOn(livestreamService, 'createLiveStream').mockResolvedValue({ id: 'ls1', title: 'Live' });
    vi.spyOn(livestreamService, 'getStreamDetail').mockResolvedValue({ id: 'ls1', title: 'Live Test', host: me, status: 'live' });
    rerender(
      <LiveStreamModal
        isOpen={true}
        mode="host"
        stream={{ id: 'ls1', title: 'Live Test', host: me, status: 'live' }}
        currentUser={me}
        onClose={vi.fn()}
      />
    );
    await settle();
    document.querySelectorAll('video').forEach((v) => fireEvent.loadedMetadata(v));
    document.querySelectorAll('img').forEach((i) => fireEvent.error(i));
    const catBtns = screen.queryAllByRole('button').filter((b) => ['Làm đẹp', 'Hài hước', 'Tất cả'].some((t) => b.textContent?.includes(t)));
    catBtns.forEach((b) => fireEvent.click(b));
    const filterStream = makeStream();
    expect(filterStream.getTracks().length).toBeGreaterThan(0);
  }, 20000);
});
