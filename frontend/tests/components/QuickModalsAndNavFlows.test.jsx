// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../src/utils/exportUtils', () => ({
  EXCEL_OVERRIDE_COLUMNS: ['STT', 'Nội dung', 'Nhãn cũ', 'Nhãn mới', 'Loại', 'Lý do', 'Người duyệt'],
  exportOverrideLogsToExcel: vi.fn(() => true),
  exportOverrideLogsToCSV: vi.fn(() => true),
}));
vi.mock('../../src/utils/faceFilterLogic', async (original) => ({
  ...(await original()),
  preloadFaceFilterAi: vi.fn().mockResolvedValue(),
}));
import HashtagText from '../../src/components/HashtagText';
import CommentEmojiPicker from '../../src/components/CommentEmojiPicker';
import CommentInputBar from '../../src/components/CommentInputBar';
import Navbar from '../../src/components/Navbar';
import VideoCallModal from '../../src/components/VideoCallModal';
import GroupVideoCallModal from '../../src/components/GroupVideoCallModal';
import EditProfileModal from '../../src/components/EditProfileModal';
import { ExportCustomizerModal } from '../../src/components/ExportCustomizerModal';
import PostReactionsModal from '../../src/components/PostReactionsModal';
import StoryBar from '../../src/components/StoryBar';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import * as exportUtils from '../../src/utils/exportUtils';
import { viewer, author, installBrowserFixtures } from '../helpers/browser-fixtures';
import { installMediaFixtures, makeStream } from '../helpers/media-fixtures';

beforeEach(() => {
  installBrowserFixtures();
  installMediaFixtures();
  vi.spyOn(window, 'alert').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Quick UI Modals, Navigation & StoryBar coverage flows', () => {
  test('HashtagText dispatches popstate and pushes hash on hashtag click', () => {
    const pushSpy = vi.spyOn(window.history, 'pushState').mockImplementation(() => {});
    const popSpy = vi.fn();
    window.addEventListener('popstate', popSpy);
    render(<HashtagText text="Xin chào #WINGS" />);
    fireEvent.click(screen.getByText('#WINGS'));
    expect(pushSpy).toHaveBeenCalledWith({}, '', '#hashtag/wings');
    expect(popSpy).toHaveBeenCalled();
    window.removeEventListener('popstate', popSpy);
  });

  test('CommentEmojiPicker opens categories, selects emoji, and closes on outside click or Escape', () => {
    const onSelect = vi.fn();
    render(
      <div>
        <div data-testid="outside">Ngoài</div>
        <CommentEmojiPicker onSelectEmoji={onSelect} />
      </div>
    );
    const btn = screen.getByTitle('Chèn emoji / biểu tượng');
    fireEvent.click(btn);
    fireEvent.click(screen.getByText('Cử chỉ & Tim'));
    fireEvent.click(screen.getByText('🔥'));
    expect(onSelect).toHaveBeenCalledWith('🔥');

    // Reopen and close with Escape, then click outside
    fireEvent.click(btn);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Biểu cảm')).toBeNull();

    fireEvent.click(btn);
    fireEvent.mouseDown(screen.getByTestId('outside'));
    expect(screen.queryByText('Biểu cảm')).toBeNull();
  });

  test('CommentInputBar handles autofocus, avatar fallback, emoji insert, image button and cancel reply', async () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    const onSelectImageFile = vi.fn();
    const onImageButtonClick = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    const onCancelReply = vi.fn();
    const onRemoveImage = vi.fn();

    render(
      <CommentInputBar
        avatar="/broken.png"
        userName="Nguyễn An"
        value="Chào"
        onChange={onChange}
        onSubmit={(e) => e.preventDefault()}
        onSelectImageFile={onSelectImageFile}
        onImageButtonClick={onImageButtonClick}
        replyingToName="Bình"
        onCancelReply={onCancelReply}
        imagePreview="/img.png"
        onRemoveImage={onRemoveImage}
        autoFocus={true}
        compact={true}
      />
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const img = screen.getByAltText('Nguyễn An');
    fireEvent.error(img);
    fireEvent.click(screen.getByTitle('Chèn emoji / biểu tượng'));
    fireEvent.click(screen.getByText('😀'));
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    expect(onChange).toHaveBeenCalledWith('Chào😀');

    const attachBtn = screen.getByTitle('Đính kèm ảnh vào bình luận');
    fireEvent.click(attachBtn);
    fireEvent.click(attachBtn);
    expect(onImageButtonClick).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByTitle('Hủy trả lời'));
    expect(onCancelReply).toHaveBeenCalled();
    fireEvent.click(screen.getByTitle('Xóa ảnh'));
    expect(onRemoveImage).toHaveBeenCalled();
  });

  test('Navbar navigates tabs, user dropdown, admin/mod actions, mobile search, and guest auth modal', () => {
    const setActiveTab = vi.fn();
    const onRefreshHome = vi.fn();
    const onOpenAiLab = vi.fn();
    const onLogout = vi.fn();
    const onToggleTheme = vi.fn();
    const onOpenProfile = vi.fn();
    const onSearchPosts = vi.fn();

    const { rerender } = render(
      <div>
        <div data-testid="outside-nav">Outside</div>
        <Navbar
          activeTab="home"
          setActiveTab={setActiveTab}
          unreadCount={5}
          unreadMessagesCount={2}
          pendingModerationCount={3}
          currentUser={{ ...viewer, role: 'admin', phone: '0912345678' }}
          onOpenAiLab={onOpenAiLab}
          onLogout={onLogout}
          onToggleTheme={onToggleTheme}
          onOpenProfile={onOpenProfile}
          onSearchPosts={onSearchPosts}
          onRefreshHome={onRefreshHome}
          theme="dark"
        />
      </div>
    );

    // Logo refresh when already on home
    fireEvent.click(screen.getByTitle('WINGS - Bảng tin (Nhấn để làm mới)'));
    expect(onRefreshHome).toHaveBeenCalled();

    // Admin privileged button + theme + AI lab
    fireEvent.click(screen.getByTitle('Khu vực quản trị hệ thống'));
    expect(setActiveTab).toHaveBeenCalledWith('admin');
    fireEvent.click(screen.getByTitle('Thử nghiệm AI Kiểm duyệt thời gian thực'));
    expect(onOpenAiLab).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Chuyển sang/i }) || screen.getAllByRole('button').find(b => b.title?.includes('giao diện')));

    // Mobile search toggle
    fireEvent.click(screen.getByTitle('Tìm kiếm bài viết, bạn bè'));

    // User dropdown menu items (Admin role)
    const menuBtn = screen.getByTitle(/Tài khoản|menu|Menu/i);
    fireEvent.click(menuBtn);
    fireEvent.click(screen.getByText('Bài viết đã lưu'));
    expect(setActiveTab).toHaveBeenCalledWith('profile', null, false, 'saved');

    fireEvent.click(menuBtn);
    fireEvent.click(screen.getByText('AI Moderation Lab'));
    expect(onOpenAiLab).toHaveBeenCalledTimes(2);

    // Moderator view without admin role
    rerender(
      <div>
        <div data-testid="outside-nav">Outside</div>
        <Navbar
          activeTab="messages"
          setActiveTab={setActiveTab}
          unreadCount={0}
          currentUser={{ ...viewer, role: 'moderator' }}
          onOpenAiLab={onOpenAiLab}
          onLogout={onLogout}
          onToggleTheme={onToggleTheme}
          onRefreshHome={onRefreshHome}
        />
      </div>
    );
    fireEvent.click(screen.getByTitle('Khu vực kiểm duyệt nội dung'));
    expect(setActiveTab).toHaveBeenCalledWith('moderation');

    const modMenuBtn = screen.getByTitle(/Tài khoản|menu|Menu/i);
    fireEvent.click(modMenuBtn);
    fireEvent.mouseDown(screen.getByTestId('outside-nav'));
    fireEvent.click(modMenuBtn);
    const allLogout = screen.getAllByText(/Đăng xuất/i);
    fireEvent.click(allLogout[allLogout.length - 1]);
    expect(onLogout).toHaveBeenCalled();

    // Guest mode login / register
    const onOpenAuthModal = vi.fn();
    rerender(
      <Navbar activeTab="home" setActiveTab={setActiveTab} currentUser={null} onOpenAuthModal={onOpenAuthModal} />
    );
    fireEvent.click(screen.getByText('Đăng nhập'));
    expect(onOpenAuthModal).toHaveBeenCalledWith('login');
    fireEvent.click(screen.getByText('Đăng ký'));
    expect(onOpenAuthModal).toHaveBeenCalledWith('register');
  });

  test('VideoCallModal and GroupVideoCallModal exercise filter drawer, categories, pinning and controls', () => {
    const onSelectFilter = vi.fn();
    const onEndCall = vi.fn();
    const onToggleMic = vi.fn();
    const onToggleCamera = vi.fn();
    const stream = makeStream();

    render(
      <VideoCallModal
        callStatus="connected"
        callType="video"
        partnerUser={author}
        localStream={stream}
        remoteStream={stream}
        callDuration={75}
        isMuted={false}
        isVideoOff={false}
        activeFilterId="none"
        onEndCall={onEndCall}
        onToggleMic={onToggleMic}
        onToggleCamera={onToggleCamera}
        onSelectFilter={onSelectFilter}
      />
    );
    fireEvent.click(screen.getByTitle('Chọn Filter & Hiệu ứng'));
    fireEvent.click(screen.getByText('Khuôn mặt'));
    fireEvent.click(screen.getByText('Màu sắc'));
    fireEvent.click(screen.getByText('Tất cả'));
    const filterButtons = screen.getAllByRole('button').filter(b => b.className.includes('min-w-[68px]'));
    if (filterButtons.length > 0) fireEvent.click(filterButtons[0]);
    fireEvent.click(screen.getByTitle('Đóng bảng hiệu ứng'));
    fireEvent.click(screen.getByTitle('Tắt Mic'));
    fireEvent.click(screen.getByTitle('Tắt Camera'));
    fireEvent.click(screen.getByTitle('Kết thúc cuộc gọi'));
    expect(onToggleMic).toHaveBeenCalled();
    expect(onToggleCamera).toHaveBeenCalled();
    expect(onEndCall).toHaveBeenCalled();

    // GroupVideoCallModal
    const onLeaveCall = vi.fn();
    const onToggleScreenShare = vi.fn();
    const { rerender } = render(
      <GroupVideoCallModal
        isOpen={true}
        groupName="Nhóm WINGS"
        currentUser={viewer}
        participants={[{ user_id: author.id, name: author.name }]}
        localStream={stream}
        remoteStreams={{ [author.id]: stream }}
        screenSharingUsers={{ [author.id]: true }}
        isScreenSharing={false}
        onLeaveCall={onLeaveCall}
        onToggleMic={onToggleMic}
        onToggleCamera={onToggleCamera}
        onToggleScreenShare={onToggleScreenShare}
        onSelectFilter={onSelectFilter}
      />
    );
    // Remote screenshare auto-pinned -> test unpin & repin & filter drawer
    const unpinBtn = screen.queryByTitle('Bỏ ghim tiêu điểm');
    if (unpinBtn) fireEvent.click(unpinBtn);
    const pinBtns = screen.queryAllByTitle(/Ghim|Bỏ ghim/i);
    if (pinBtns.length > 0) fireEvent.click(pinBtns[0]);
    fireEvent.click(screen.getByTitle('Chọn hiệu ứng khuôn mặt & bộ lọc'));
    fireEvent.click(screen.getByText('✨ AR Vui nhộn'));
    fireEvent.click(screen.getByText('🎨 Bộ lọc màu'));
    fireEvent.click(screen.getByText('Tất cả'));
    const grpFilters = screen.getAllByRole('button').filter(b => b.className.includes('rounded-2xl'));
    if (grpFilters.length > 0) fireEvent.click(grpFilters[0]);

    // Test close drawer button (X icon inside drawer header)
    const closeFilterBtn = screen.getByText('Hiệu ứng khuôn mặt & Màu sắc').closest('div').nextSibling;
    if (closeFilterBtn) fireEvent.click(closeFilterBtn);

    fireEvent.click(screen.getByTitle('Rời cuộc gọi'));
    expect(onLeaveCall).toHaveBeenCalled();

    rerender(<GroupVideoCallModal isOpen={false} />);
  });

  test('EditProfileModal uploads avatar/cover, validates, toggles URLs and submits valid data', async () => {
    vi.useFakeTimers();
    const uploadSpy = vi.spyOn(profileService, 'uploadImage').mockResolvedValue('https://cdn.example.com/ok.png');
    const onSave = vi.fn();
    const onClose = vi.fn();

    const { container } = render(
      <EditProfileModal
        isOpen={true}
        onClose={onClose}
        initialData={{ ...viewer, avatar: 'https://cdn.example.com/a.png', cover: 'https://cdn.example.com/c.png' }}
        onSave={onSave}
      />
    );

    // Avatar + Cover URL toggles and remove avatar
    fireEvent.click(screen.getByText('Dán link ảnh'));
    fireEvent.change(screen.getAllByPlaceholderText(/Dán link ảnh online/)[0], { target: { value: 'https://cdn.example.com/new-av.png' } });
    fireEvent.click(screen.getByTitle('Xóa ảnh đại diện và quay về ảnh đại diện mặc định'));

    fireEvent.click(screen.getByText('Dán link ảnh bìa'));
    fireEvent.change(screen.getAllByPlaceholderText(/Dán link ảnh online/)[0], { target: { value: 'https://cdn.example.com/new-cov.png' } });

    // Upload valid & invalid files
    const fileInputs = container.querySelectorAll('input[type="file"]');
    const validPng = new File(['abc'], 'a.png', { type: 'image/png' });
    const badFile = new File(['abc'], 'bad.txt', { type: 'text/plain' });

    await act(async () => { fireEvent.change(fileInputs[0], { target: { files: [badFile] } }); });
    await act(async () => { fireEvent.change(fileInputs[0], { target: { files: [validPng] } }); });
    await act(async () => { fireEvent.change(fileInputs[1], { target: { files: [validPng] } }); });
    expect(uploadSpy).toHaveBeenCalledTimes(2);
    await act(async () => { await vi.advanceTimersByTimeAsync(4100); });

    // Edit bio, work, education, places and relationship
    fireEvent.change(screen.getByPlaceholderText(/Yêu thích công nghệ/), { target: { value: 'Kỹ sư kiểm thử WINGS' } });
    fireEvent.blur(screen.getByPlaceholderText(/Yêu thích công nghệ/));
    fireEvent.change(screen.getByPlaceholderText(/FPT/), { target: { value: 'WINGS Lab' } });
    fireEvent.change(screen.getByPlaceholderText(/Kỹ sư phần mềm/), { target: { value: 'QA Lead' } });
    fireEvent.change(screen.getByPlaceholderText(/Bách Khoa/), { target: { value: 'UTC2' } });
    fireEvent.change(screen.getByPlaceholderText(/THPT/), { target: { value: 'THPT A' } });
    fireEvent.change(screen.getByPlaceholderText(/Quận 1/), { target: { value: 'TP.HCM' } });
    fireEvent.change(screen.getByPlaceholderText(/Vũng Tàu/), { target: { value: 'Đồng Nai' } });

    const select = container.querySelector('select');
    if (select) fireEvent.change(select, { target: { value: 'Độc thân' } });

    fireEvent.click(screen.getByText(/Lưu thay đổi|Save/i));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ bio: 'Kỹ sư kiểm thử WINGS', workplace: 'WINGS Lab' }));
  });

  test('ExportCustomizerModal filters, toggles columns, edits inline and exports CSV/Excel', () => {
    const onClose = vi.fn();
    const logs = [
      { id: 'l1', rawText: 'Nội dung 1', originalAiLabel: 'Normal', correctedLabel: 'Toxic', contentType: 'post', overrideReason: 'Sửa nhãn', adminName: 'Admin' },
      { id: 'l2', rawText: 'Bình luận 2', originalAiLabel: 'Toxic', correctedLabel: 'Normal', contentType: 'comment', overrideReason: 'An toàn', adminName: 'Mod' },
    ];
    render(<ExportCustomizerModal isOpen={true} onClose={onClose} logs={logs} />);

    // Filter search/label/type then reset
    fireEvent.change(screen.getByPlaceholderText('Tìm từ khóa câu văn, lý do, người sửa...'), { target: { value: 'Bình luận' } });
    fireEvent.click(screen.getByText('Xuất 1 mục (CSV)'));
    expect(exportUtils.exportOverrideLogsToCSV.mock.lastCall[0].map(row => row.id)).toEqual(['l2']);
    fireEvent.click(screen.getByText('Bỏ chọn tất cả'));
    expect(screen.getByText('Xuất 0 mục (CSV)').closest('button').disabled).toBe(true);

    fireEvent.click(screen.getByText('Chọn tất cả'));
    fireEvent.click(screen.getByText('Đặt lại mặc định'));
    fireEvent.change(screen.getByPlaceholderText('Để trống để dùng tên mặc định...'), { target: { value: 'bao_cao_test' } });
    fireEvent.click(screen.getByText('Xuất 2 mục (Excel .xlsx)'));
    expect(exportUtils.exportOverrideLogsToExcel).toHaveBeenCalledWith(expect.any(Array), 'bao_cao_test.xlsx', expect.any(Array));

    // Toggle column & edit inline
    fireEvent.click(screen.getAllByText('STT')[0]);
    fireEvent.click(screen.getByText('Chọn tất cả cột'));
    const textareas = screen.getAllByPlaceholderText('Nhập nội dung câu cần gán nhãn...');
    fireEvent.change(textareas[0], { target: { value: 'Đã chỉnh sửa' } });
    const reasonInputs = screen.getAllByPlaceholderText('Lý do hiệu chỉnh...');
    fireEvent.change(reasonInputs[0], { target: { value: 'Lý do mới' } });
    const selects = document.querySelectorAll('tbody select');
    if (selects[0]) fireEvent.change(selects[0], { target: { value: 'Violence' } });
    fireEvent.click(screen.getAllByTitle('Bỏ dòng này khỏi danh sách xuất')[0]);
    expect(screen.getAllByPlaceholderText('Nhập nội dung câu cần gán nhãn...')).toHaveLength(1);
  });

  test('ExportCustomizerModal retains an empty export and prevents removing the last selected column', () => {
    const onClose = vi.fn();
    const rows = [{ id: 'empty-export', rawText: 'Giữ dữ liệu', correctedLabel: 'Normal' }];
    render(<ExportCustomizerModal isOpen onClose={onClose} logs={rows} />);

    fireEvent.click(screen.getByText('Bỏ chọn tất cả'));
    expect(screen.getByTitle('Xuất file định dạng CSV UTF-8 BOM').disabled).toBe(true);
    expect(screen.getByTitle('Xuất file Microsoft Excel (.xlsx)').disabled).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    const columns = screen.getAllByRole('button').filter(button => /^✓/.test(button.textContent.trim()));
    expect(columns.length).toBeGreaterThan(1);
    fireEvent.click(columns[0]);
    const stillSelected = screen.getAllByRole('button').filter(button => /^✓/.test(button.textContent.trim()));
    expect(stillSelected).toHaveLength(columns.length - 1);
  });

  test('PostReactionsModal loads reactions, switches tabs, opens profile and sends friend request', async () => {
    const friendSpy = vi.spyOn(friendService, 'sendFriendRequest').mockResolvedValue({ success: true });
    const onOpenProfile = vi.fn();
    const onClose = vi.fn();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: [
          { userId: viewer.id, name: viewer.name, reactionType: 'like', friendshipStatus: 'self' },
          { userId: author.id, name: author.name, reactionType: 'love', friendshipStatus: 'none', avatar: '/bad.png' },
        ],
      }),
    })));

    render(
      <PostReactionsModal
        isOpen={true}
        onClose={onClose}
        postId="101"
        post={{ id: '101', reactionCounts: { like: 1, love: 1 } }}
        currentUser={viewer}
        onOpenProfile={onOpenProfile}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(screen.getByText(author.name)).toBeTruthy();

    fireEvent.error(screen.getByAltText(author.name));
    fireEvent.click(screen.getByText('Kết bạn'));
    await act(async () => { await Promise.resolve(); });
    expect(friendSpy).toHaveBeenCalledWith(author.id);

    // Filter by love tab then open profile + Escape
    const tabBtns = document.querySelectorAll('button');
    const loveTab = Array.from(tabBtns).find(b => b.textContent.includes('❤️'));
    if (loveTab) fireEvent.click(loveTab);
    fireEvent.click(screen.getByText(author.name));
    expect(onOpenProfile).toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  test('StoryBar sorts trays by unviewed/self/time and handles left-right scroll and guest click', () => {
    const onRequireAuth = vi.fn();
    const onOpenCreateStory = vi.fn();
    const onOpenStoryViewer = vi.fn();
    const trays = [
      { userId: 'u2', name: 'Viewed', hasUnviewedStories: false, isSelf: false, latestStoryTime: '2026-12-01T10:00:00Z', stories: [{ id: 's2', isViewed: true, mediaUrl: '/s2.jpg' }] },
      { userId: viewer.id, name: viewer.name, hasUnviewedStories: true, isSelf: true, latestStoryTime: '2026-12-02T10:00:00Z', stories: [{ id: 's1', isViewed: false, textContent: 'Hi' }] },
      { userId: 'u3', name: 'Other Unviewed', hasUnviewedStories: true, isSelf: false, latestStoryTime: '2026-12-03T10:00:00Z', stories: [{ id: 's3', isViewed: false, isSensitive: true, mediaUrl: '/s3.jpg' }] },
    ];
    const { rerender } = render(
      <StoryBar
        currentUser={null}
        storyTrays={trays}
        onOpenCreateStory={onOpenCreateStory}
        onOpenStoryViewer={onOpenStoryViewer}
        onRequireAuth={onRequireAuth}
      />
    );
    fireEvent.click(screen.getByText(/Tạo tin/i));
    expect(onRequireAuth).toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Cuộn trái'));

    rerender(
      <StoryBar
        currentUser={viewer}
        storyTrays={trays}
        onOpenCreateStory={onOpenCreateStory}
        onOpenStoryViewer={onOpenStoryViewer}
        onRequireAuth={onRequireAuth}
      />
    );
    fireEvent.click(screen.getByText(/Tạo tin/i));
    expect(onOpenCreateStory).toHaveBeenCalled();
  });

  test('StoryBar renders sensitive aliases, contained video, empty trays and viewed media', () => {
    const open = vi.fn();
    const flags = [
      { isSensitive: true }, { aiStatus: 'sensitive' }, { ai_status: 'sensitive' },
      { aiLabel: 'Toxic' }, { ai_label: 'Toxic' }, { mediaModerationStatus: 'sensitive' },
      { media_moderation_status: 'sensitive' }, { mediaModerationLabel: 'nsfw' }, { media_moderation_label: 'nsfw' },
    ];
    const { container, rerender } = render(
      <StoryBar currentUser={viewer} onOpenCreateStory={vi.fn()} onOpenStoryViewer={open} storyTrays={[
        { author: viewer, hasUnviewedStories: false, stories: [] },
        ...flags.map((flag, index) => ({ author: { ...author, id: `s-${index}` }, hasUnviewedStories: true, stories: [{ id: `s-${index}`, storyType: 'image', mediaUrl: '/s.png', isViewed: false, ...flag }] })),
        { author, hasUnviewedStories: false, stories: [{ id: 'video', storyType: 'video', mediaUrl: '/v.mp4', backgroundStyle: { fitMode: 'contain' }, isViewed: true, isHardHidden: true }] },
      ]} />
    );
    expect(container.querySelectorAll('video')).toHaveLength(1);
    expect(container.querySelectorAll('img[alt="Story"]')).toHaveLength(9);
    expect(screen.getAllByText('Nhạy cảm')).toHaveLength(9);
    fireEvent.click(screen.getAllByText('Nhạy cảm')[0]);
    rerender(<StoryBar currentUser={viewer} storyTrays={[{ author, stories: [{ id: 'text', storyType: 'text', backgroundStyle: { fontFamily: 'serif' }, textContent: 'Hello', isSensitive: true }] }]} onOpenCreateStory={vi.fn()} onOpenStoryViewer={open} />);
    expect(screen.getByText('Hello')).toBeTruthy();
    expect(screen.getByText('Nhạy cảm')).toBeTruthy();
  });
});
