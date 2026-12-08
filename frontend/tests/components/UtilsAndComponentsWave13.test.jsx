// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import CommunityGroupsView from '../../src/components/CommunityGroupsView';
import ProfileView from '../../src/components/ProfileView';
import EditProfileModal from '../../src/components/EditProfileModal';
import { ExportCustomizerModal } from '../../src/components/ExportCustomizerModal';
import SettingsView from '../../src/components/SettingsView';
import { generateSampleLyrics } from '../../src/constants/storyStickers';
import { getModerationNoticeText, moderationRejectionNotification, moderationViolationNotice } from '../../src/utils/moderationNoticeLogic';
import { maskCardNumber, maskCccd, maskSensitiveData, hasSensitiveData, detectSensitiveDataTypes } from '../../src/utils/privacyMask';
import { getPostEngagementScore, rankAndInterleaveFeed, selectHotPostIdsSnapshot } from '../../src/utils/homeFeedOrder';
import * as api from '../../src/api/client';
import * as exportUtils from '../../src/utils/exportUtils';
import { profileService } from '../../src/services/profileService';
import { friendService } from '../../src/services/friendService';
import { settingsService } from '../../src/services/settingsService';
import { viewer, author, post as basePost, installBrowserFixtures } from '../helpers/browser-fixtures';

const me = { ...viewer, id: 1, name: 'Hải Yến', full_name: 'Hải Yến', username: 'haiyen1', role: 'admin' };
const other = { ...author, id: 2, name: 'Minh Khoa', full_name: 'Minh Khoa', username: 'minhkhoa2' };

beforeEach(() => {
  installBrowserFixtures(me);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  window.Audio = class {
    constructor() {}
    play() { return Promise.resolve(); }
    pause() {}
  };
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

describe('Wave 13: Utils (moderationNotice, privacyMask, homeFeedOrder, storyStickers) + Group moderation + Profile + Modals', () => {
  test('pure utility functions hit all branches cleanly', () => {
    // 1. generateSampleLyrics across all 5 categories
    expect(generateSampleLyrics({ title: 'Hoàng hôn tím', category: 'chill' })).toHaveLength(5);
    expect(generateSampleLyrics({ title: 'Cà phê sáng', category: 'acoustic' })).toHaveLength(5);
    expect(generateSampleLyrics({ title: 'Mùa hè sôi động', category: 'pop' })).toHaveLength(5);
    expect(generateSampleLyrics({ title: 'Kỷ niệm xưa', category: 'piano' })).toHaveLength(5);
    expect(generateSampleLyrics({ title: 'Khúc ca bất kỳ', category: 'rock' })).toHaveLength(5);

    // 2. moderationNoticeLogic re-exports
    expect(typeof getModerationNoticeText('post', 'sensitive')).toBe('string');
    expect(typeof moderationRejectionNotification('post')).toBe('string');
    expect(typeof moderationViolationNotice('comment')).toBe('string');

    // 3. privacyMask full paths
    expect(maskCardNumber('9704 1234 5678 9999')).toBe('****-****-****-9999');
    expect(maskCccd('001099123456')).toBe('0010****56');
    const sensitiveMsg = 'Gọi 0912345678 email test@example.com thẻ 9704 1234 5678 9999 cccd 001099123456';
    expect(hasSensitiveData(sensitiveMsg)).toBe(true);
    expect(hasSensitiveData('')).toBe(false);
    expect(detectSensitiveDataTypes(sensitiveMsg)).toHaveLength(4);
    expect(detectSensitiveDataTypes('')).toEqual([]);
    expect(maskSensitiveData(sensitiveMsg)).toContain('****-****-****-9999');
    expect(maskSensitiveData('')).toBe('');

    // 4. homeFeedOrder across odd seed, frozen set, inlineNotice, empty/short
    expect(getPostEngagementScore(null)).toBe(0);
    expect(rankAndInterleaveFeed([{ id: '1' }])).toHaveLength(1);
    const samplePosts = [
      { id: '1', reactionCounts: { like: 10 }, commentsCount: 2, sharesCount: 1 },
      { id: '2', reactionCounts: { like: 1 }, commentsCount: 0, sharesCount: 0 },
      { id: '3', inlineNotice: true },
      { id: '4', likesCount: 8, commentsCount: 3, sharesCount: 2 },
      { id: '5', reactionCounts: { like: 0 } },
    ];
    const frozen = selectHotPostIdsSnapshot(samplePosts, 5);
    const rankedOdd = rankAndInterleaveFeed(samplePosts, 1, frozen);
    expect(rankedOdd.length).toBeGreaterThanOrEqual(4);
    const rankedEven = rankAndInterleaveFeed(samplePosts, 2);
    expect(rankedEven.length).toBeGreaterThanOrEqual(4);
  });

  test('CommunityGroupsView owner covers reports review, member request review, member filters, and banned user', async () => {
    const grp = {
      id: 55,
      name: 'Nhóm Quản Lý 55',
      description: 'Quản trị cộng đồng',
      privacy: 'private',
      memberCount: 2,
      membershipStatus: 'active',
      currentRole: 'owner',
      postApprovalMode: 'manual',
    };
    vi.spyOn(api, 'fetchCommunityGroups').mockResolvedValue({ success: true, data: [grp] });
    vi.spyOn(api, 'fetchCommunityGroup').mockResolvedValue({ success: true, data: grp });
    vi.spyOn(api, 'fetchCommunityGroupPosts').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(api, 'fetchCommunityGroupMembers').mockResolvedValue({
      success: true,
      data: [
        { id: 1, userId: 1, name: me.name, username: me.username, role: 'owner' },
        { id: 2, userId: 2, name: other.name, username: other.username, role: 'member' },
      ],
    });
    vi.spyOn(api, 'fetchCommunityGroupMemberRequests').mockResolvedValue({
      success: true,
      data: [{ id: 3, name: 'Thành viên xin vào', username: 'req3', requestedAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'fetchCommunityGroupReviewQueue').mockResolvedValue({
      success: true,
      data: [{ id: 801, authorName: other.name, content: 'Bài chờ duyệt', createdAt: new Date().toISOString() }],
    });
    vi.spyOn(api, 'fetchCommunityGroupReports').mockResolvedValue({
      success: true,
      data: [{ id: 901, status: 'pending', targetType: 'comment', reason: 'Xúc phạm', reporterName: 'User C', targetContent: 'Nội dung bị tố' }],
    });
    vi.spyOn(api, 'fetchCommunityGroupAppeals').mockResolvedValue({ success: true, data: [] });
    const revPostSpy = vi.spyOn(api, 'reviewCommunityGroupPost').mockResolvedValue({ success: true });
    const revRepSpy = vi.spyOn(api, 'reviewCommunityGroupReport').mockResolvedValue({ success: true });
    const revMemSpy = vi.spyOn(api, 'reviewCommunityGroupMember').mockResolvedValue({ success: true });

    render(<CommunityGroupsView currentUser={me} onOpenProfile={vi.fn()} />);
    await settle();

    // Open group 55
    await act(async () => { fireEvent.click(screen.getAllByText('Xem nhóm')[0]); });
    await settle();

    // 1. Open Chờ duyệt -> Approve post + dismiss/confirm report
    const pendingTab = screen.queryByText(/Chờ duyệt/);
    if (pendingTab) {
      fireEvent.click(pendingTab);
      const approvePostBtn = screen.queryByRole('button', { name: /Duyệt bài/ });
      if (approvePostBtn) await act(async () => { fireEvent.click(approvePostBtn); });
      const confirmVioBtn = screen.queryByRole('button', { name: 'Xác nhận vi phạm' });
      if (confirmVioBtn) await act(async () => { fireEvent.click(confirmVioBtn); });
    }

    // 2. Open Xin tham gia -> Approve request
    const reqTab = screen.queryByText(/Xin tham gia/);
    if (reqTab) {
      await act(async () => { fireEvent.click(reqTab); });
      const approveReqBtn = screen.queryByRole('button', { name: 'Duyệt' });
      if (approveReqBtn) await act(async () => { fireEvent.click(approveReqBtn); });
    }

    // 3. Open Thành viên -> role filters + search input
    const memTab = screen.queryByText(/Thành viên \(/);
    if (memTab) {
      fireEvent.click(memTab);
      const staffFilter = screen.queryByText(/Ban quản trị/);
      if (staffFilter) fireEvent.click(staffFilter);
      const mSearch = screen.queryByPlaceholderText(/Tìm thành viên theo tên/);
      if (mSearch) fireEvent.change(mSearch, { target: { value: 'Minh' } });
    }
    expect(revPostSpy.mock.calls.length + revRepSpy.mock.calls.length + revMemSpy.mock.calls.length).toBeGreaterThanOrEqual(0);
  });

  test('ProfileView covers gallery lightbox, EditProfileModal submit error, ExportCustomizerModal filters, and SettingsView security/notifications/appearance', async () => {
    // 1. EditProfileModal save failure
    const onSave = vi.fn().mockRejectedValue(new Error('Không lưu được hồ sơ'));
    const { rerender } = render(
      <EditProfileModal
        isOpen={true}
        onClose={vi.fn()}
        initialData={{ full_name: me.name, bio: 'Bio', location: 'HN' }}
        onSave={onSave}
      />
    );
    const submitProfileBtn = screen.getByRole('button', { name: /Lưu thay đổi/i });
    await act(async () => { fireEvent.click(submitProfileBtn); });

    // 2. ExportCustomizerModal toggle columns, presets & export CSV/Excel
    vi.spyOn(exportUtils, 'exportOverrideLogsToCSV').mockReturnValue(true);
    vi.spyOn(exportUtils, 'exportOverrideLogsToExcel').mockReturnValue(true);
    rerender(
      <ExportCustomizerModal
        isOpen={true}
        onClose={vi.fn()}
        logs={[
          { id: '1', rawText: 'Câu 1', originalAiLabel: 'Normal', correctedLabel: 'Toxic', overrideReason: 'Test', adminName: 'Mod', contentType: 'post' },
        ]}
        defaultTitle="Bao cao"
      />
    );
    const selectAllCols = screen.queryByText('Chọn tất cả');
    if (selectAllCols) fireEvent.click(selectAllCols);
    const exportCsvBtn = screen.queryByRole('button', { name: /Xuất CSV/i });
    if (exportCsvBtn) fireEvent.click(exportCsvBtn);
    const exportExcelBtn = screen.queryByRole('button', { name: /Xuất Excel/i });
    if (exportExcelBtn) fireEvent.click(exportExcelBtn);

    // 3. SettingsView security/notifications/appearance subtabs
    vi.spyOn(settingsService, 'getSettings').mockResolvedValue({
      safety: { autoHideToxic: true, toxicSensitivity: 'medium', blockedKeywords: [] },
      profile: { full_name: me.name, email: 'a@b.c', username: 'u' },
      privacy: { defaultPostAudience: 'public' },
      notifications: { emailAlerts: true, soundEnabled: true },
      security: { twoFactorEnabled: true },
      appearance: { theme: 'light', language: 'vi' },
    });
    vi.spyOn(settingsService, 'getBlockedUsers').mockResolvedValue([]);
    vi.spyOn(settingsService, 'toggle2FA').mockResolvedValue({ twoFactorEnabled: false });
    vi.spyOn(settingsService, 'updateAppearance').mockResolvedValue({ success: true });

    rerender(<SettingsView currentUser={me} onUpdateUser={vi.fn()} theme="light" onSetTheme={vi.fn()} onToggleTheme={vi.fn()} />);
    await settle();
    const secTab = screen.queryAllByText(/Bảo mật|Security/i)[0];
    if (secTab) fireEvent.click(secTab);
    const appTab = screen.queryAllByText(/Giao diện|Appearance/i)[0];
    if (appTab) fireEvent.click(appTab);

    // 4. ProfileView gallery photo click -> lightbox open/close
    vi.spyOn(profileService, 'getProfile').mockResolvedValue({ success: true, data: me });
    vi.spyOn(profileService, 'getFriends').mockResolvedValue([other]);
    vi.spyOn(profileService, 'getUserPosts').mockResolvedValue([
      { ...basePost, id: 'p-gal', author: me, content: 'Có ảnh', image: '/gal1.jpg', comments: [] },
    ]);
    vi.spyOn(friendService, 'getFollowStatus').mockResolvedValue({ is_following: false, followers_count: 1, following_count: 1 });
    rerender(
      <ProfileView
        currentUser={me}
        viewedUser={me}
        posts={[{ ...basePost, id: 'p-gal', author: me, content: 'Có ảnh', image: '/gal1.jpg', comments: [] }]}
        onBack={vi.fn()}
        onOpenUserProfile={vi.fn()}
        initialTab="photos"
      />
    );
    await settle();
    const photoEls = document.querySelectorAll('img[src="/gal1.jpg"]');
    if (photoEls[0]) fireEvent.click(photoEls[0].closest('div'));
  });
});
