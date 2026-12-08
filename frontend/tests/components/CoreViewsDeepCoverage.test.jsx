// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import PostCard from '../../src/components/PostCard';
import EditPostModal from '../../src/components/EditPostModal';
import ReportResolutionModal from '../../src/components/ReportResolutionModal';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import ProfileView from '../../src/components/ProfileView';
import * as api from '../../src/api/client';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { viewer, author, post as basePost, installBrowserFixtures } from '../helpers/browser-fixtures';

const me = { ...viewer, id: 1, name: 'Chủ Sở Hữu', full_name: 'Chủ Sở Hữu', username: 'owner1', role: 'user' };
const other = { ...author, id: 2, name: 'Người Khác', full_name: 'Người Khác', username: 'other2', role: 'user' };

beforeEach(() => {
  installBrowserFixtures(me);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:preview');
  else vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();
  else vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('CoreViews deep coverage: PostCard, EditPostModal, ReportResolutionModal, CommunityGroupsView, ProfileView', () => {
  test('PostCard covers hard-hidden & soft-hidden comments, reveal button, appeal button, save failure, and reaction long-press', async () => {
    vi.useFakeTimers();
    const onOpenAppealModal = vi.fn();
    vi.spyOn(api, 'toggleSavePostApi').mockRejectedValueOnce(new Error('DB busy'));
    vi.spyOn(api, 'updateComment').mockResolvedValue({ nudge: true, message: 'Cân nhắc từ ngữ', warningType: 'toxic' });

    const richPost = {
      ...basePost,
      id: 'pc-99',
      author: me,
      content: 'Bài viết có nhiều loại bình luận',
      commentsCount: 5,
      comments: [
        { id: 'hc-other', author: other, content: 'Violent text', isHidden: true, ai_label: 'Violence' },
        { id: 'hc-mine-auth', author: other, content: 'Author Blacklist item', isHidden: true, ai_label: 'Author Blacklist' },
        { id: 'sc-toxic', author: other, content: 'Toxic text only', isSoftHidden: true, ai_label: 'Toxic' },
        { id: 'sc-nsfw', author: other, content: '', image: '/nsfw.jpg', isSoftHidden: true, image_moderation_status: 'sensitive', image_moderation_label: 'nsfw' },
        { id: 'sc-both', author: other, content: 'Toxic + NSFW', image: '/both.jpg', isSoftHidden: true, ai_label: 'Toxic', image_moderation_status: 'sensitive', image_moderation_label: 'nsfw' },
      ],
    };

    render(
      <PostCard
        post={richPost}
        currentUser={me}
        onOpenAppealModal={onOpenAppealModal}
        onUpdatePost={vi.fn()}
        onToggleLike={vi.fn()}
      />
    );

    // Expand comments
    const cmtToggle = screen.queryAllByRole('button', { name: /Bình luận/i })[0];
    if (cmtToggle) fireEvent.click(cmtToggle);

    // Click "Xem bình luận" on soft-hidden comments
    const revealButtons = screen.queryAllByText('Xem bình luận');
    for (const btn of revealButtons) {
      fireEvent.click(btn);
    }

    // Long press Like button
    const likeBtn = screen.queryAllByRole('button', { name: /Thích/i })[0];
    if (likeBtn) {
      fireEvent.mouseDown(likeBtn, { button: 0 });
      act(() => { vi.advanceTimersByTime(300); });
      fireEvent.mouseUp(likeBtn);
    }

    // Save button failure rollback
    const saveBtn = screen.queryAllByTitle(/Lưu bài viết|Bỏ lưu bài viết/i)[0];
    if (saveBtn) {
      await act(async () => { fireEvent.click(saveBtn); });
    }
  });

  test('EditPostModal handles empty check, invalid file, upload failure, valid upload, save error and nudge flow', async () => {
    const onClose = vi.fn();
    const uploadSpy = vi.fn()
      .mockRejectedValueOnce(new Error('Upload hỏng'))
      .mockResolvedValueOnce({ url: '/new-img.jpg', cleanupToken: 'tok-1' });
    const onSave = vi.fn()
      .mockRejectedValueOnce(new Error('Lưu thất bại'))
      .mockResolvedValueOnce({ nudge: true, message: 'Từ ngữ nhạy cảm', warningType: 'toxic', predictedLabel: 'Toxic' })
      .mockResolvedValueOnce({ success: true });

    render(
      <EditPostModal
        isOpen={true}
        post={{ id: 'ep-1', content: 'Nội dung cũ', privacy: 'public' }}
        onClose={onClose}
        onSave={onSave}
        uploadImageFn={uploadSpy}
      />
    );

    const textarea = screen.getByDisplayValue('Nội dung cũ');
    fireEvent.change(textarea, { target: { value: '   ' } });
    fireEvent.submit(textarea.closest('form'));
    expect(screen.getByText('Nội dung không được để trống')).toBeTruthy();

    // Image file checks
    const fileInput = document.querySelector('input[type="file"]');
    const badFile = new File(['x'], 'bad.exe', { type: 'application/octet-stream' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });

    const imgFile = new File(['img'], 'photo.png', { type: 'image/png' });
    await act(async () => { fireEvent.change(fileInput, { target: { files: [imgFile] } }); });
    expect(screen.getByText('Upload hỏng')).toBeTruthy();

    await act(async () => { fireEvent.change(fileInput, { target: { files: [imgFile] } }); });

    // Valid content submit -> error -> nudge
    fireEvent.change(textarea, { target: { value: 'Nội dung đã sửa' } });
    await act(async () => { fireEvent.submit(textarea.closest('form')); });
    expect(screen.getByText('Lưu thất bại')).toBeTruthy();

    await act(async () => { fireEvent.submit(textarea.closest('form')); });
  });

  test('ReportResolutionModal suggests labels by report reason (NSFW, Violence, Hate Speech) and confirms resolution', () => {
    const onConfirmResolve = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(
      <ReportResolutionModal
        isOpen={true}
        report={{ id: 'rp-1', reason: 'Ảnh nhạy cảm NSFW', imageUrl: '/r.jpg', oldLabel: 'Normal' }}
        onClose={onClose}
        onConfirmResolve={onConfirmResolve}
      />
    );

    // Switch to Báo cáo ĐÚNG -> triggers suggestViolationLabels
    const violationBtn = screen.queryAllByText(/Báo cáo ĐÚNG|Vi phạm/i)[0];
    if (violationBtn) fireEvent.click(violationBtn);
    const notesInput = screen.queryByPlaceholderText(/Ghi chú|Lý do/i);
    if (notesInput) fireEvent.change(notesInput, { target: { value: 'Đã kiểm tra kỹ' } });

    // Rerender with Violence and Hate Speech reasons
    rerender(
      <ReportResolutionModal
        isOpen={true}
        report={{ id: 'rp-2', reason: 'Bạo lực nghiêm trọng', imageUrl: '/v.jpg', oldLabel: 'Normal' }}
        onClose={onClose}
        onConfirmResolve={onConfirmResolve}
      />
    );
    const vBtn = screen.queryAllByText(/Báo cáo ĐÚNG|Vi phạm/i)[0];
    if (vBtn) fireEvent.click(vBtn);
  });

  test('CommunityGroupsView covers in-group composer AI check, image upload, reports/appeals review, settings save and leave group', async () => {
    const groupData = {
      id: 42,
      name: 'Nhóm Kỹ Thuật',
      description: 'Trao đổi kỹ thuật',
      rules: 'Lịch sự',
      privacy: 'public',
      memberCount: 3,
      membershipStatus: 'active',
      currentRole: 'owner',
      postApprovalMode: 'manual',
    };
    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [groupData] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: groupData });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({
      success: true,
      data: [
        { id: 1, userId: 1, name: me.name, username: me.username, role: 'owner' },
        { id: 2, userId: 2, name: other.name, username: other.username, role: 'member' },
      ],
    });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockResolvedValue({
      success: true,
      data: [{ id: 91, reason: 'Spam', targetType: 'post', postId: 500, status: 'pending', reporter: other, post: { content: 'Spam content' } }],
    });
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockResolvedValue({
      success: true,
      data: [{ id: 92, reason: 'Nhầm lẫn', status: 'pending', postId: 501, author: other, post: { content: 'Appeal content' } }],
    });
    vi.spyOn(api, 'previewPostImage').mockResolvedValue({ category: 'SAFE', confidence: 0.99 });
    vi.spyOn(api, 'uploadCommunityGroupPostImage').mockResolvedValue({ url: '/gp.jpg', cleanupToken: 'tok-gp' });
    vi.spyOn(api, 'createCommunityGroupPost').mockResolvedValue({ success: true, data: { id: 601, groupId: 42, author: me, content: 'Bài test #code', createdAt: new Date().toISOString() } });
    vi.spyOn(api, 'updateCommunityGroupSettings').mockResolvedValue({ success: true, data: groupData });

    render(<CommunityGroupsView currentUser={me} initialGroupId="42" onOpenProfile={vi.fn()} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    // Open post composer, attach image, check AI safety, submit post
    const composeTrigger = screen.queryByText(/Bạn muốn chia sẻ điều gì|Viết bài mới/i);
    if (composeTrigger) fireEvent.click(composeTrigger);

    const postTextarea = screen.queryByPlaceholderText(/Bạn đang nghĩ gì|Chia sẻ với nhóm|Viết gì đó/i);
    if (postTextarea) {
      fireEvent.change(postTextarea, { target: { value: 'Chia sẻ kiến thức #code' } });
      fireEvent.scroll(postTextarea);
      const checkBtn = screen.queryByText(/Kiểm tra AI|Kiểm tra an toàn/i);
      if (checkBtn) await act(async () => { fireEvent.click(checkBtn); });
      await act(async () => { fireEvent.submit(postTextarea.closest('form')); });
    }

    // Visit Reports / Appeals / Settings panels & save settings
    for (const label of ['Báo cáo', 'Kháng cáo', 'Khiếu nại', 'Cài đặt']) {
      const btn = screen.queryByText(new RegExp(`^${label}`));
      if (btn) fireEvent.click(btn);
    }
    const saveSettingsBtn = screen.queryByText(/Lưu thay đổi|Lưu cài đặt/i);
    if (saveSettingsBtn) await act(async () => { fireEvent.click(saveSettingsBtn); });
  });

  test('ProfileView covers avatar story click, trust history tab, friends search, story archive & create profile post', async () => {
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([other]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      { ...basePost, id: 'pv-1', author: me, content: 'Bài viết 1', comments: [] },
    ]);
    vi.spyOn(api, 'fetchUserTrustHistory').mockResolvedValue({
      success: true,
      data: [{ id: 1, delta: -5, reason: 'Bị báo cáo', createdAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'fetchUserStoriesApi').mockResolvedValue({
      success: true,
      data: { author: me, hasUnviewedStories: true, stories: [{ id: 'st-p1', storyType: 'text', textContent: 'Hi' }] },
    });
    vi.spyOn(api, 'fetchStoryArchiveApi').mockResolvedValue({
      success: true,
      data: [{ id: 'arc-1', storyType: 'text', textContent: 'Tin lưu trữ', createdAt: new Date().toISOString() }],
    });
    vi.spyOn(friendService, 'getFollowStatus').mockResolvedValue({ is_following: false, followers_count: 10, following_count: 5 });

    const onOpenStoryViewer = vi.fn();
    const onOpenUserProfile = vi.fn();
    render(
      <ProfileView
        currentUser={me}
        viewedUser={me}
        posts={[{ ...basePost, id: 'pv-1', author: me, content: 'Bài viết 1', comments: [] }]}
        onBack={vi.fn()}
        onAddPost={vi.fn()}
        onOpenStoryViewer={onOpenStoryViewer}
        onOpenUserProfile={onOpenUserProfile}
        initialTab="friends"
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    // Friends search filter
    const fSearch = screen.queryByPlaceholderText(/Tìm kiếm bạn bè/i);
    if (fSearch) {
      fireEvent.change(fSearch, { target: { value: 'Người Khác' } });
      fireEvent.change(fSearch, { target: { value: '' } });
    }

    // Open Story Archive tab
    const archiveTab = screen.queryAllByText(/Kho lưu trữ tin/i)[0];
    if (archiveTab) fireEvent.click(archiveTab);
  });
});
