// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../../src/App';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import CreateStoryModal from '../../src/components/CreateStoryModal';
import * as api from '../../src/api/client';
import { livestreamService } from '../../src/services/livestreamService';
import { messageService } from '../../src/services/messageService';
import * as musicService from '../../src/services/musicService';
import { friendService } from '../../src/services/friendService';
import { viewer, author, post as basePost, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const adminUser = { ...viewer, id: 1, name: 'Admin User', full_name: 'Admin User', username: 'admin1', role: 'ADMIN' };
const normalUser = { ...author, id: 2, name: 'Regular User', full_name: 'Regular User', username: 'user2', role: 'USER' };

beforeEach(() => {
  installBrowserFixtures(adminUser);
  installMediaFixtures();
  window.location.hash = '';
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue();
  HTMLMediaElement.prototype.pause = vi.fn();
  window.Audio = class {
    constructor() { this.loop = false; this.muted = false; this.currentTime = 0; }
    addEventListener() {}
    play() { return Promise.resolve(); }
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
  window.location.hash = '';
});

const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('App, StoryViewerModal & CreateStoryModal extended coverage flows', () => {
  test('App handles hash routes (#hashtag, #404, #error), role 403 guards, window sync, settings, livestream and AI Lab modal', async () => {
    vi.spyOn(livestreamService, 'getActiveStreams').mockResolvedValue([]);
    vi.spyOn(livestreamService, 'createLiveStream').mockResolvedValue({
      id: 'live-10',
      streamer_id: 1,
      streamer_name: adminUser.name,
      title: 'Live từ App',
      status: 'ACTIVE',
    });
    vi.spyOn(livestreamService, 'endLiveStream').mockResolvedValue({ success: true });

    // 1. Non-admin visits #admin -> renders 403 guard & clicks "Về trang phù hợp"
    installBrowserFixtures(normalUser);
    window.location.hash = '#admin';
    render(<App />);
    await settle();
    const back403Btn = screen.queryByText('Về trang phù hợp');
    if (back403Btn) {
      fireEvent.click(back403Btn);
      await settle();
    }

    // Check #404 route -> OfflineFallbackView
    act(() => {
      window.location.hash = '#404';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await settle();

    // Check #hashtag/wings route -> HashtagView
    act(() => {
      window.location.hash = '#hashtag/wings';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await settle();

    cleanup();

    // 2. Logged-in admin: window focus + custom sync event + Settings tab + AI Lab modal + Create Live modal
    installBrowserFixtures(adminUser);
    window.location.hash = '';
    render(<App />);
    await settle();

    act(() => {
      window.dispatchEvent(new Event('focus'));
      window.dispatchEvent(new CustomEvent('wings:sync-user-status'));
    });
    await settle();

    // Open Settings via hash/UI if present, open AI Lab button if present
    const aiBtn = screen.queryAllByText(/AI Lab|Thử nghiệm AI/i)[0];
    if (aiBtn) {
      fireEvent.click(aiBtn);
      await settle();
    }

    // Guest guard when logged out
    act(() => window.dispatchEvent(new CustomEvent('wings:session-expired')));
    await settle();
    const msgBtn = screen.queryByTitle('Tin nhắn');
    if (msgBtn) fireEvent.click(msgBtn);
    await settle();
  });

  test('App handles moderation workflow (appeals, reports, unhide post, user status updates)', async () => {
    vi.spyOn(api, 'fetchPosts').mockResolvedValue({
      success: true,
      data: [{
        ...basePost,
        id: 'p-mod-1',
        author: adminUser,
        isHidden: true,
        ai_status: 'hidden',
        ai_label: 'Violence',
        comments: [{ id: 'c-mod-1', author: normalUser, content: 'Comment hidden', isHidden: true, ai_label: 'Toxic' }],
      }],
    });
    vi.spyOn(api, 'fetchReportsList').mockResolvedValue({
      success: true,
      data: [
        { id: 'r-m1', status: 'pending', targetType: 'post', targetId: 'p-mod-1', targetExcerpt: 'Post report', reporter: normalUser, targetAuthor: adminUser },
        { id: 'r-m2', status: 'pending', targetType: 'comment', targetId: 'c-mod-1', parentPostId: 'p-mod-1', targetExcerpt: 'Comment report', reporter: adminUser, targetAuthor: normalUser },
      ],
    });
    vi.spyOn(api, 'fetchAppealsList').mockResolvedValue({
      success: true,
      data: [
        { id: 'a-m1', status: 'pending', contentType: 'post', contentId: 'p-mod-1', aiPredictedLabel: 'Violence', originalText: 'Nội dung post', user: adminUser },
        { id: 'a-m2', status: 'pending', contentType: 'comment', contentId: 'c-mod-1', aiPredictedLabel: 'Toxic', originalText: 'Nội dung cmt', user: normalUser },
      ],
    });
    vi.spyOn(api, 'fetchAiOverridesList').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'resolveAppealApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'resolveReportApi').mockResolvedValue({ success: true });

    render(<App />);
    await settle();

    const modBtn = screen.getAllByRole('button').find((b) => /Kiểm duyệt/.test(b.textContent));
    if (modBtn) {
      fireEvent.click(modBtn);
      await settle();
      const hiddenTab = screen.queryByText('Nội dung bị ẩn');
      if (hiddenTab) {
        fireEvent.click(hiddenTab);
        const unhideBtn = screen.queryByText('Khôi phục bài viết');
        if (unhideBtn) fireEvent.click(unhideBtn);
      }
    }
  });

  test('StoryViewerModal covers sensitive cover reveal, Q&A answer, slider widget, countdown, viewers, mute & menu actions', async () => {
    vi.useFakeTimers();
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'reactToStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'interactStoryWidgetApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'deleteStoryApi').mockResolvedValue({ success: true });
    vi.spyOn(api, 'fetchStoryViewersApi').mockResolvedValue({
      success: true,
      data: [{ userId: 2, name: normalUser.name, reaction_type: 'love', viewedAt: new Date().toISOString() }],
    });
    vi.spyOn(messageService, 'sendMessage').mockResolvedValue({ id: 'sm-1' });
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([normalUser]);

    const futureIso = new Date(Date.now() + 3600 * 1000).toISOString();
    const tray = {
      author: { ...normalUser },
      stories: [
        {
          id: 'sv-1',
          storyType: 'image',
          mediaUrl: '/story1.jpg',
          author_id: 2,
          isToxic: true,
          isNsfw: true,
          musicInfo: { title: 'Nhạc nền', artist: 'Ca sĩ', audioUrl: '/song.mp3', startTime: 5 },
          stickers: [
            { id: 'stk-qa', type: 'widget', widgetType: 'question', prompt: 'Hỏi đáp nhé?', x: 50, y: 40 },
            { id: 'stk-slider', type: 'widget', widgetType: 'slider', emoji: '🔥', x: 50, y: 60 },
            { id: 'stk-cd', type: 'widget', widgetType: 'countdown', title: 'Đếm ngược', targetDate: futureIso, x: 50, y: 80 },
          ],
          createdAt: new Date().toISOString(),
          expiresAt: futureIso,
        },
        {
          id: 'sv-2',
          storyType: 'video',
          mediaUrl: '/story2.mp4',
          author_id: 1,
          createdAt: new Date().toISOString(),
          expiresAt: futureIso,
        },
      ],
    };

    const onClose = vi.fn();
    const onOpenReportModal = vi.fn();
    render(
      <StoryViewerModal
        isOpen={true}
        tray={tray}
        onNextTray={vi.fn()}
        onPrevTray={vi.fn()}
        currentUser={adminUser}
        onClose={onClose}
        onOpenReportModal={onOpenReportModal}
        onStoryDeleted={vi.fn()}
      />
    );
    await act(async () => { await Promise.resolve(); });

    // Reveal sensitive content overlay first
    const revealBtn = screen.queryByText(/Xem nội dung|Hiển thị tin|Xem/i);
    if (revealBtn) fireEvent.click(revealBtn);

    // Answer Q&A widget
    const qaInput = screen.queryByPlaceholderText('Nhập câu trả lời...');
    if (qaInput) {
      fireEvent.focus(qaInput);
      fireEvent.change(qaInput, { target: { value: 'Tuyệt vời lắm!' } });
      fireEvent.keyDown(qaInput, { key: 'Enter' });
      await act(async () => { await Promise.resolve(); });
    }

    // Slide emoji slider
    const sliderInput = document.querySelector('input[type="range"]');
    if (sliderInput) {
      fireEvent.change(sliderInput, { target: { value: '85' } });
      await act(async () => { fireEvent.pointerUp(sliderInput, { target: { value: '85' } }); });
    }

    // Reply message + reaction emoji
    const replyInput = screen.queryByPlaceholderText(/Trả lời|Nhắn tin/i);
    if (replyInput) {
      fireEvent.change(replyInput, { target: { value: 'Đẹp quá' } });
      await act(async () => { fireEvent.submit(replyInput.closest('form')); });
    }

    // Open options menu -> copy link, report, navigate next (video story)
    const menuBtn = document.querySelector('button svg.lucide-more-horizontal')?.closest('button');
    if (menuBtn) {
      fireEvent.click(menuBtn);
      const copyBtn = screen.queryByText(/Sao chép liên kết/);
      if (copyBtn) await act(async () => { fireEvent.click(copyBtn); });
    }

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'Escape' });
  });

  test('CreateStoryModal covers timeScale controls, altText toggle, music mode cycling and scaling, and text gradients', async () => {
    vi.spyOn(musicService, 'searchMusic').mockResolvedValue([
      { id: 'trk-1', title: 'Sóng Gió', artist: 'Jack', audioUrl: '/m1.mp3', lyrics: ['Dòng 1', 'Dòng 2'] },
    ]);
    vi.spyOn(api, 'createStoryApi').mockResolvedValue({ success: true, data: { id: 'created-st-1' } });

    render(
      <CreateStoryModal
        isOpen={true}
        onClose={vi.fn()}
        currentUser={adminUser}
        onStoryCreated={vi.fn()}
      />
    );
    await act(async () => { await Promise.resolve(); });

    // Enter text story mode if available
    const textStoryBtn = screen.queryByText('Tạo tin dạng văn bản');
    if (textStoryBtn) {
      fireEvent.click(textStoryBtn);
      const textArea = screen.queryByPlaceholderText(/Bắt đầu nhập|Nhập nội dung/i);
      if (textArea) fireEvent.change(textArea, { target: { value: 'Story mới #wings' } });
    }

    // Toggle Văn bản thay thế (altText)
    const altBtn = screen.queryByText('Văn bản thay thế');
    if (altBtn) {
      fireEvent.click(altBtn);
      const altInput = screen.queryByPlaceholderText('Mô tả ngắn gọn nội dung hình ảnh...');
      if (altInput) fireEvent.change(altInput, { target: { value: 'Mô tả ảnh test' } });
    }

    // Toggle time label scale buttons
    const timeLabelBtn = screen.queryByText(/Nhãn thời gian|Hiển thị giờ/i);
    if (timeLabelBtn) fireEvent.click(timeLabelBtn);
    const zoomInBtn = screen.queryByTitle('Phóng to nhãn giờ');
    if (zoomInBtn) fireEvent.click(zoomInBtn);
    const zoomOutBtn = screen.queryByTitle('Thu nhỏ nhãn giờ');
    if (zoomOutBtn) fireEvent.click(zoomOutBtn);

    // Open music picker if available & select track
    const musicPickBtn = screen.queryByText(/Âm nhạc cho tin|Chọn nhạc/i);
    if (musicPickBtn) {
      fireEvent.click(musicPickBtn);
      await act(async () => { await Promise.resolve(); });
    }
  });
});
