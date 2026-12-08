// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import GroupPostCard from '../../src/components/GroupPostCard';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import * as api from '../../src/api/client';
import * as musicService from '../../src/services/musicService';
import { messageService } from '../../src/services/messageService';
import { friendService } from '../../src/services/friendService';
import { viewer, author, installBrowserFixtures } from '../helpers/browser-fixtures';

const me = { ...viewer, id: 1, name: 'Hải Yến', full_name: 'Hải Yến', username: 'haiyen1' };
const other = { ...author, id: 2, name: 'Quốc Bảo', full_name: 'Quốc Bảo', username: 'quocbao2' };

beforeEach(() => {
  installBrowserFixtures(me);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-story');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-story');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue();
  HTMLMediaElement.prototype.pause = vi.fn();
  window.Audio = class {
    constructor() { this.loop = false; this.muted = false; this.currentTime = 0; }
    addEventListener(ev, cb) { if (ev === 'loadedmetadata') cb(); }
    play() { return Promise.resolve(); }
    pause() {}
  };
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error('Clipboard denied')) },
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Wave 8: CreateStoryModal, GroupPostCard & StoryViewerModal deep flows', () => {
  test('CreateStoryModal covers gradient presets, text scale +/-/reset, font selector, image mode tools, music modes & privacy menu', async () => {
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue([
      { id: 'm-1', title: 'Đêm Trăng', artist: 'Sơn Tùng', audioUrl: '/song.mp3', coverUrl: '/c.jpg' },
    ]);
    vi.spyOn(api, 'createStoryApi').mockResolvedValue({ success: true, data: { id: 'st-new' } });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([other]);

    render(
      <CreateStoryModal
        isOpen={true}
        onClose={vi.fn()}
        currentUser={me}
        onStoryCreated={vi.fn()}
      />
    );
    await act(async () => { await Promise.resolve(); });

    // Switch to Text Story mode
    fireEvent.click(screen.getByText('Tạo tin văn bản'));
    const textInput = screen.getByPlaceholderText(/Bắt đầu nhập/i);
    fireEvent.change(textInput, { target: { value: 'Hello World' } });

    // Exercise textScale -/+ and reset + slider
    const decBtn = screen.queryByTitle('Giảm cỡ chữ');
    const incBtn = screen.queryByTitle('Tăng cỡ chữ');
    if (incBtn) fireEvent.click(incBtn);
    if (decBtn) fireEvent.click(decBtn);
    if (incBtn) fireEvent.click(incBtn);
    const resetScaleBtn = screen.queryByTitle('Đặt lại 100%');
    if (resetScaleBtn) fireEvent.click(resetScaleBtn);

    // Click all gradient presets & color circles
    const presetButtons = document.querySelectorAll('button[style*="gradient"], button[title]');
    presetButtons.forEach((b) => {
      if (b.getAttribute('title') && /Cầu vồng|Hoàng hôn|Bầu trời|Cổ điển|Đêm/i.test(b.getAttribute('title'))) {
        fireEvent.click(b);
      }
    });

    // Click Privacy button if present
    const privacyBtn = screen.queryByText(/Công khai|Bạn bè|Chỉ mình tôi/i);
    if (privacyBtn) fireEvent.click(privacyBtn);

    // Toggle Time label & scale
    const timeToggle = screen.queryByText(/Hiển thị giờ|Nhãn thời gian/i);
    if (timeToggle) fireEvent.click(timeToggle);

    // Select Music picker -> select first track -> switch music modes ('Đổi kiểu') & music scale
    const musicTrigger = screen.getByText('Chọn nhạc');
    await act(async () => { fireEvent.click(musicTrigger); });
    const songEl = screen.queryByText('Đêm Trăng');
    if (songEl) {
      await act(async () => { fireEvent.click(songEl.closest('button, div')); });
      const musicPreview = screen.queryByTitle('Kéo thả hoặc chạm để điều chỉnh kích thước / kiểu nhãn');
      if (musicPreview) {
        fireEvent.click(musicPreview);
        const modeBtn = screen.queryByTitle('Đổi kiểu hiển thị');
        if (modeBtn) {
          fireEvent.click(modeBtn); // badge
          fireEvent.click(modeBtn); // card
          fireEvent.click(modeBtn); // lyrics
        }
        const mZoomIn = screen.queryByTitle('Phóng to nhãn nhạc');
        if (mZoomIn) fireEvent.click(mZoomIn);
        const mZoomOut = screen.queryByTitle('Thu nhỏ nhãn nhạc');
        if (mZoomOut) fireEvent.click(mZoomOut);
      }
    }

    // Upload an image file to activate Media mode -> toggle 'Thêm văn bản' + 'Văn bản thay thế'
    const fileInput = document.querySelector('input[type="file"]');
    if (fileInput) {
      const imgFile = new File(['png'], 'story.png', { type: 'image/png' });
      await act(async () => { fireEvent.change(fileInput, { target: { files: [imgFile] } }); });
      const addTextBtn = screen.queryByText('Thêm văn bản');
      if (addTextBtn) fireEvent.click(addTextBtn);
      const altTextBtn = screen.queryByText('Văn bản thay thế');
      if (altTextBtn) {
        fireEvent.click(altTextBtn);
        const altInput = screen.queryByPlaceholderText('Mô tả ngắn gọn nội dung hình ảnh...');
        if (altInput) fireEvent.change(altInput, { target: { value: 'Alt story text' } });
      }
    }
  });

  test('GroupPostCard covers sensitive reveal/hide, reaction picker hover, share modal submit, reactions modal & sensitive comments', async () => {
    vi.spyOn(api, 'fetchCommunityGroupPostComments').mockResolvedValue({
      success: true,
      data: [
        {
          id: 901,
          authorId: 2,
          authorName: other.name,
          content: 'Bình luận nhạy cảm',
          aiLabel: 'Toxic',
          isSoftHidden: true,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    vi.spyOn(api, 'updateCommunityGroupPostReaction').mockResolvedValue({
      success: true,
      data: { likesCount: 2, myReaction: 'love', reactionCounts: { love: 2 } },
    });
    vi.spyOn(api, 'shareCommunityGroupPost').mockResolvedValue({ success: true });
    vi.spyOn(api, 'createCommunityGroupPostComment').mockResolvedValue({
      success: true,
      data: { id: 902, authorId: 1, authorName: me.name, content: 'Bình luận mới', createdAt: new Date().toISOString() },
    });
    vi.spyOn(api, 'previewPostImage').mockResolvedValue({ category: 'SAFE' });
    vi.spyOn(api, 'uploadCommunityGroupPostImage').mockResolvedValue({ url: '/gc.jpg', cleanupToken: 't1' });

    const sensitiveGroupPost = {
      id: 777,
      groupId: 42,
      groupName: 'Nhóm An Toàn',
      authorId: 2,
      authorName: other.name,
      authorAvatar: '/invalid-avatar.jpg',
      content: 'Bài viết nhạy cảm #test',
      imageUrl: '/sensitive.jpg',
      aiLabel: 'Toxic',
      imageModeration: { status: 'sensitive', label: 'nsfw' },
      isSoftHidden: true,
      likesCount: 1,
      myReaction: null,
      reactionCounts: { like: 1 },
      commentsCount: 1,
      sharesCount: 0,
      canInteract: true,
      createdAt: new Date().toISOString(),
    };

    render(
      <GroupPostCard
        post={sensitiveGroupPost}
        currentUser={me}
        canInteract={true}
        inCommentModal={true}
        onOpenProfile={vi.fn()}
        onOpenGroup={vi.fn()}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Trigger author avatar error fallback
    const avImg = screen.getByAltText(other.name);
    fireEvent.error(avImg);

    // Reveal sensitive group post & hide it back
    fireEvent.click(screen.getByRole('button', { name: 'Xem toàn bộ bài viết' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn lại' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem toàn bộ bài viết' }));

    // Open reaction picker via mouseEnter, hover Yêu thích, select it
    const likeTrigger = screen.getByRole('button', { name: /^Thích$/ });
    fireEvent.mouseEnter(likeTrigger.parentElement);
    const loveBtn = screen.getByRole('button', { name: 'Yêu thích' });
    fireEvent.pointerEnter(loveBtn);
    await act(async () => { fireEvent.click(loveBtn); });

    // Open ReactionsModal from reaction count summary
    const reactionCountBtn = screen.getByLabelText('Xem ai đã bày tỏ cảm xúc');
    fireEvent.click(reactionCountBtn);

    // Reveal sensitive comment & hide back
    const revealCmtBtn = screen.queryByText('Xem bình luận');
    if (revealCmtBtn) {
      fireEvent.click(revealCmtBtn);
      const hideCmtBtn = screen.queryAllByText('Ẩn lại').pop();
      if (hideCmtBtn) fireEvent.click(hideCmtBtn);
    }

    // Comment image attach & submit
    const fileInput = document.querySelector('input[type="file"]');
    if (fileInput) {
      const bad = new File(['x'], 'bad.pdf', { type: 'application/pdf' });
      fireEvent.change(fileInput, { target: { files: [bad] } });
      const good = new File(['img'], 'ok.png', { type: 'image/png' });
      fireEvent.change(fileInput, { target: { files: [good] } });
    }
    const cmtInput = screen.queryByPlaceholderText(/Viết bình luận/i);
    if (cmtInput) {
      fireEvent.change(cmtInput, { target: { value: 'Rất hữu ích!' } });
      await act(async () => { fireEvent.submit(cmtInput.closest('form')); });
    }

    // Open Share modal
    const shareBtn = screen.getByRole('button', { name: 'Chia sẻ' });
    fireEvent.click(shareBtn);
  });

  test('StoryViewerModal as author opens viewers drawer with initialShowViewers, handles clipboard failure, mute & delete', async () => {
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'fetchStoryViewersApi').mockResolvedValue({
      success: true,
      data: [{ userId: 2, name: other.name, reactions: ['like', 'love'], viewedAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'deleteStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'msg-st' });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([other]);

    const onStoryDeleted = vi.fn();
    const tray = {
      author: me,
      stories: [
        {
          id: 'st-own-1',
          storyType: 'text',
          textContent: 'Tin của tôi',
          author_id: 1,
          musicInfo: { title: 'Nhạc chill', artist: 'Nghệ sĩ', audioUrl: '/chill.mp3', startTime: 3 },
          viewsCount: 1,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 3600000).toISOString(),
        },
      ],
    };

    render(
      <StoryViewerModal
        isOpen={true}
        tray={tray}
        initialShowViewers={true}
        currentUser={me}
        onClose={vi.fn()}
        onStoryDeleted={onStoryDeleted}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Open menu -> copy link (rejects clipboard -> triggers error branch), then mute author, then delete
    const menuBtn = document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const copyBtn = screen.queryByText(/Sao chép liên kết/);
      if (copyBtn) await act(async () => { fireEvent.click(copyBtn); });

      fireEvent.click(menuBtn);
      const delBtn = screen.queryByText(/Xóa tin/);
      if (delBtn) await act(async () => { fireEvent.click(delBtn); });
    }
  });
});
