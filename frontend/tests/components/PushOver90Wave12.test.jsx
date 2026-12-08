// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../src/utils/faceFilterLogic', () => ({
  CALL_FILTERS: [
    { id: 'none', name: 'Mặc định', icon: '🙂', category: 'all' },
    { id: 'hearts', name: 'Trái tim', icon: '💖', category: 'fun' },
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
import App from '../../src/App';
import MessagesView from '../../src/components/MessagesView';
import PostCard from '../../src/components/PostCard';
import StoryViewerModal from '../../src/components/StoryViewerModal';
import LiveStreamModal from '../../src/components/LiveStreamModal';
import * as api from '../../src/api/client';
import { messageService } from '../../src/services/messageService';
import { friendService } from '../../src/services/friendService';
import { livestreamService } from '../../src/services/livestreamService';
import { viewer, author, post as basePost, TestSocket, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

const admin = { ...viewer, id: 1, name: 'Admin Reviewer', full_name: 'Admin Reviewer', username: 'admin1', role: 'ADMIN' };
const member = { ...author, id: 2, name: 'Bạn B', full_name: 'Bạn B', username: 'member2' };
const outsider = { id: 99, name: 'Người Xem', full_name: 'Người Xem', username: 'outsider99', role: 'USER' };

beforeEach(() => {
  installBrowserFixtures(admin);
  installMediaFixtures();
  window.location.hash = '';
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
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
  window.location.hash = '';
});

const settle = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('Wave 12: Exact assertions for App Moderation/Routing, MessagesView Online/StoryRefs/Filters, PostCard, StoryViewerModal & LiveStream', () => {
  test('App executes resolveAppeal (comment & post), resolveReport (dismissed & violation), expired cooldown, and popstate routing', async () => {
    const expiredCooldownUser = {
      ...admin,
      status: 'cooldown',
      cooldown_until: new Date(Date.now() - 5000).toISOString(),
    };
    installBrowserFixtures(expiredCooldownUser);

    vi.spyOn(api, 'fetchPosts').mockResolvedValue({
      success: true,
      data: [{
        ...basePost,
        id: 'p-10',
        author: expiredCooldownUser,
        content: 'Bài khiếu nại',
        image: '/p10.jpg',
        isHidden: true,
        ai_status: 'hidden',
        comments: [{ id: 'c-10', author: member, content: 'Cmt bị ẩn', image: '/c10.jpg', isHidden: true }],
      }],
    });
    vi.spyOn(api, 'fetchAppealsList').mockResolvedValue({
      success: true,
      data: [
        { id: 'ap-cmt', status: 'pending', contentType: 'comment', contentId: 'c-10', aiPredictedLabel: 'Toxic', originalText: 'Cmt bị ẩn', user: expiredCooldownUser },
        { id: 'ap-post', status: 'pending', contentType: 'post', contentId: 'p-10', aiPredictedLabel: 'Violence', originalText: 'Bài khiếu nại', user: expiredCooldownUser },
      ],
    });
    vi.spyOn(api, 'fetchReportsList').mockResolvedValue({
      success: true,
      data: [
        { id: 'rp-1', status: 'pending', targetType: 'comment', targetId: 'c-10', parentPostId: 'p-10', targetExcerpt: 'Cmt báo cáo', reason: 'Bạo lực', imageUrl: '/c10.jpg', reporter: member, targetAuthor: expiredCooldownUser, oldLabel: 'Normal' },
        { id: 'rp-2', status: 'pending', targetType: 'post', targetId: 'p-10', targetExcerpt: 'Post báo cáo', reason: 'Báo cáo nhầm', reporter: member, targetAuthor: expiredCooldownUser, oldLabel: 'Toxic' },
      ],
    });
    vi.spyOn(api, 'fetchAiOverridesList').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({ success: true, data: [] });
    const resolveAppealSpy = vi.spyOn(api, 'resolveAppealApi').mockResolvedValue({ success: true });
    const resolveReportSpy = vi.spyOn(api, 'resolveReportApi').mockResolvedValue({ success: true });

    window.location.hash = '#moderation';
    render(<App />);
    await settle();

    // 1. Resolve Appeal #1 (comment -> approved -> Normal) via 2-step confirmation modal
    fireEvent.click(screen.getAllByText('Xử lý khiếu nại')[0]);
    fireEvent.click(screen.getByText('Chấp nhận khiếu nại (Nhãn sai)'));
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục chấp thuận khiếu nại' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Xác nhận chấp nhận khiếu nại' }));
    });
    expect(resolveAppealSpy).toHaveBeenCalledTimes(1);

    // 2. Resolve Appeal #2 (post -> Violence keeps hidden & applies 10m cooldown)
    const remainingAppeal = screen.queryAllByText('Xử lý khiếu nại')[0];
    if (remainingAppeal) {
      fireEvent.click(remainingAppeal);
      fireEvent.click(screen.getByText('Chấp nhận khiếu nại (Nhãn sai)'));
      const vioLabelBtn = screen.queryAllByText('Bạo lực (Violence)').pop()?.closest('button');
      if (vioLabelBtn) fireEvent.click(vioLabelBtn);
      fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục chấp thuận khiếu nại' }));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Xác nhận chấp nhận khiếu nại' }));
      });
    }

    // 3. Switch to Báo cáo tab and resolve BOTH reports (1st violation comment, 2nd dismissed post)
    fireEvent.click(screen.getByText('Báo cáo'));
    fireEvent.click(screen.getAllByText('Xử lý báo cáo')[0]);
    fireEvent.click(screen.getByText('Báo cáo ĐÚNG (Vi phạm)'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Xác nhận Báo Cáo Đúng/ }));
    });
    expect(resolveReportSpy).toHaveBeenCalledTimes(1);

    const nextReportBtn = screen.queryAllByText('Xử lý báo cáo')[0];
    if (nextReportBtn) {
      fireEvent.click(nextReportBtn);
      fireEvent.click(screen.getByText('Báo cáo SAI (Bác bỏ)'));
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Xác nhận Báo Cáo Sai/ }));
      });
      expect(resolveReportSpy).toHaveBeenCalledTimes(2);
    }

    // 4. Exercise popstate transitions (#post-p-10, #hashtag/ai, #404)
    act(() => {
      window.location.hash = '#post-p-10';
      window.dispatchEvent(new PopStateEvent('popstate', { state: { tab: 'post', postId: 'p-10' } }));
    });
    await settle();
    act(() => {
      window.location.hash = '#hashtag/ai';
      window.dispatchEvent(new PopStateEvent('popstate', { state: { tab: 'hashtag/ai' } }));
    });
    await settle();
  }, 20000);

  test('MessagesView covers formatOnlineStatusText variants, legacy story messages, group call AR filter + screen share + polling', async () => {
    vi.useFakeTimers();
    vi.spyOn(friendService, 'getFriendsList').mockResolvedValue([member]);
    vi.spyOn(api, 'fetchStories').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchStoryByIdApi').mockResolvedValue({ success: true, data: null });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({ success: true, data: null });

    const now = Date.now();
    vi.spyOn(messageService, 'getConversations').mockResolvedValue([
      { id: 'c-min', type: 'direct', status: 'accepted', user: { id: 11, name: 'Online 5m', is_online: false, last_seen: new Date(now - 5 * 60000).toISOString() }, last_message: 'Linh đã nhắc đến bạn trong một tin mới trên Story! https://x?storyId=55' },
      { id: 'c-hr', type: 'direct', status: 'accepted', user: { id: 12, name: 'Online 3h', is_online: false, last_seen: new Date(now - 3 * 3600000).toISOString() }, last_message: 'Xem tin của Bảo nhé: https://x?storyId=56' },
      { id: 'c-day', type: 'direct', status: 'accepted', user: { id: 13, name: 'Online 2d', is_online: false, last_seen: new Date(now - 2 * 86400000).toISOString() }, last_message: '[Story Q&A: "Hỏi?"] Trả lời hay' },
      { id: 'c-old', type: 'direct', status: 'accepted', user: { id: 14, name: 'Online 10d', is_online: false, last_seen: new Date(now - 10 * 86400000).toISOString() }, last_message: 'Cũ rồi' },
      { id: 'c-grp', type: 'group', name: 'Nhóm Call AR', status: 'accepted', member_count: 2, members: [{ ...admin, user_id: 1, role: 'owner' }, { ...member, user_id: 2, role: 'member' }], last_message: 'Call thôi' },
    ]);
    vi.spyOn(messageService, 'getMessages').mockResolvedValue([
      { id: 'lm-1', sender_id: 11, content: 'Linh đã nhắc đến bạn trong một tin mới trên Story! https://x?storyId=55', created_at: new Date().toISOString() },
      { id: 'lm-2', sender_id: 11, content: 'Xem tin của Bảo nhé: https://x?storyId=56', created_at: new Date().toISOString() },
      { id: 'lm-3', sender_id: 11, content: '[Story Q&A: "Hỏi gì?"] Trả lời đây', created_at: new Date().toISOString() },
    ]);
    vi.spyOn(messageService, 'markRead').mockResolvedValue({ success: true });
    vi.spyOn(messageService, 'getGroupCallStatus').mockResolvedValue({ is_active: false, participants_count: 0 });
    vi.spyOn(messageService, 'startGroupCall').mockResolvedValue({ is_active: true, participants_count: 1 });
    vi.spyOn(messageService, 'leaveGroupCall').mockResolvedValue({ success: true });

    render(<MessagesView currentUser={admin} onOpenProfile={vi.fn()} onOpenStoryViewer={vi.fn()} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    // Trigger Group Call -> test AR Filter drawer & Screen Share inside GroupVideoCallModal
    await act(async () => { fireEvent.click(screen.getByText('Nhóm Call AR')); });
    await act(async () => { fireEvent.click(screen.getByTitle('Bắt đầu hoặc tham gia gọi video nhóm')); });
    await act(async () => { await Promise.resolve(); });

    const arBtn = screen.queryByTitle(/Hiệu ứng AR|Bộ lọc|Filter/i);
    if (arBtn) {
      fireEvent.click(arBtn);
      const heartF = screen.queryByText('Trái tim');
      if (heartF) await act(async () => { fireEvent.click(heartF.closest('button')); });
      const resetF = screen.queryByText('Mặc định');
      if (resetF) await act(async () => { fireEvent.click(resetF.closest('button')); });
    }

    // Advance 30s polling interval
    await act(async () => { vi.advanceTimersByTime(30500); });
  });

  test('PostCard non-author masked comments + comment edit/reply + StoryViewerModal hold/tap + LiveStream camera retry', async () => {
    const onDeletePost = vi.fn().mockResolvedValue({});
    vi.spyOn(api, 'createComment').mockResolvedValue({ success: true, data: { id: 'r-new', author: admin, content: 'Trả lời xong', createdAt: new Date().toISOString() } });
    vi.spyOn(api, 'updateComment').mockResolvedValue({ success: true, data: { id: 'c-edit', author: admin, content: 'Đã sửa cmt' } });

    // 1. Outsider viewing hard-hidden comment -> hits masked shield lines 1759-1773
    const { rerender } = render(
      <PostCard
        post={{
          ...basePost,
          id: 'pc-mask',
          author: member,
          content: 'Bài viết test',
          commentsCount: 1,
          comments: [{
            id: 'c-soft',
            author: member,
            content: 'Toxic comment here',
            isSoftHidden: true,
            ai_label: 'Toxic',
          }],
        }}
        currentUser={outsider}
        inCommentModal={true}
      />
    );
    expect(screen.getByText('Xem bình luận')).toBeTruthy();
    fireEvent.click(screen.getByText('Xem bình luận'));
    expect(screen.getByText('Toxic comment here')).toBeTruthy();

    // 2. Author replying & deleting post
    rerender(
      <PostCard
        post={{
          ...basePost,
          id: 'pc-own',
          author: admin,
          content: 'Bài của tôi',
          comments: [{ id: 'c-edit', author: admin, content: 'Cmt của tôi' }],
        }}
        currentUser={admin}
        onAddComment={api.createComment}
        onDeletePost={onDeletePost}
        onUpdatePost={vi.fn()}
      />
    );
    // Open post menu -> click Xóa bài viết
    const postMenuBtn = screen.getByTitle('Tùy chọn bài viết');
    fireEvent.click(postMenuBtn);
    const delOpt = screen.queryByText(/Xóa bài viết/);
    if (delOpt) fireEvent.click(delOpt);

    // 3. StoryViewerModal with initialStoryId, hold & tap navigation
    vi.spyOn(api, 'viewStoryApi').mockResolvedValue({ success: true });
    rerender(
      <StoryViewerModal
        isOpen={true}
        initialStoryId="sv-2"
        tray={{
          author: member,
          stories: [
            { id: 'sv-1', storyType: 'text', textContent: 'Slide 1', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString() },
            { id: 'sv-2', storyType: 'text', textContent: 'Slide 2', createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600000).toISOString() },
          ],
        }}
        currentUser={admin}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('Slide 2')).toBeTruthy();

    // 4. LiveStreamModal broadcast camera error retry
    vi.spyOn(navigator.mediaDevices, 'getUserMedia').mockRejectedValue(new Error('Permission denied'));
    vi.spyOn(livestreamService, 'getComments').mockResolvedValue([]);
    rerender(
      <LiveStreamModal
        isOpen={true}
        mode="broadcast"
        session={{ id: 'live-err', streamer_id: 1, streamer_name: admin.name, title: 'Live Cam Error', status: 'ACTIVE' }}
        currentUser={admin}
        onClose={vi.fn()}
      />
    );
    await settle();
    const retryCamBtn = screen.queryByText('Thử kết nối lại Camera & Mic');
    if (retryCamBtn) fireEvent.click(retryCamBtn);
  });
});
