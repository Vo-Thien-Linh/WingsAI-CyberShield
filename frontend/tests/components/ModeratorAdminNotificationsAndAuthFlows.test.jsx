// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../src/utils/exportUtils', () => ({
  EXCEL_OVERRIDE_COLUMNS: ['STT', 'Nội dung', 'Nhãn cũ', 'Nhãn mới', 'Loại', 'Lý do', 'Người duyệt'],
  exportOverrideLogsToExcel: vi.fn(() => true),
  exportOverrideLogsToCSV: vi.fn(() => true),
  exportUncertainItemsToExcel: vi.fn(() => true),
  exportUncertainItemsToCSV: vi.fn(() => true),
}));
import ModeratorView from '../../src/components/ModeratorView';
import AdminDashboardView from '../../src/components/AdminDashboardView';
import NotificationsView from '../../src/components/NotificationsView';
import AuthModal from '../../src/components/AuthModal';
import { authService } from '../../src/services/authService';
import * as api from '../../src/api/client';
import * as exportUtils from '../../src/utils/exportUtils';
import { viewer, author, installBrowserFixtures } from '../helpers/browser-fixtures';

beforeEach(() => {
  installBrowserFixtures({ ...viewer, role: 'admin' });
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(window, 'alert').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ModeratorView, AdminDashboardView, NotificationsView & AuthModal extended flows', () => {
  test('ModeratorView filters, paginates, refreshes, handles image queue and overrides export', async () => {
    vi.spyOn(api, 'fetchPendingImageModeration').mockResolvedValue({
      success: true,
      data: [{ id: 'img-1', type: 'post', content: 'Ảnh chờ duyệt', imageUrl: '/hold.jpg', status: 'pending_review' }],
    });
    vi.spyOn(api, 'fetchImageAppealQueue').mockResolvedValue({
      success: true,
      data: [{ id: 'img-2', type: 'story', content: 'Ảnh khiếu nại', imageUrl: '/appeal.jpg', status: 'appeal_pending' }],
    });
    const reviewSpy = vi.spyOn(api, 'reviewImageModeration').mockResolvedValue({ success: true });
    const onResolveAppeal = vi.fn().mockRejectedValueOnce(Object.assign(new Error('409 conflict'), { status: 409 })).mockResolvedValueOnce({ success: true });
    const onResolveReport = vi.fn().mockResolvedValue({ success: true });
    const onUnhidePost = vi.fn();
    const onRefresh = vi.fn().mockResolvedValue();

    // 12 appeals to trigger pagination
    const appeals = Array.from({ length: 12 }, (_, i) => ({
      id: `ap-${i + 1}`,
      status: i === 0 ? 'pending' : i % 2 === 0 ? 'approved' : 'rejected',
      contentType: i % 3 === 0 ? 'post' : i % 3 === 1 ? 'group_post' : 'comment',
      groupName: i % 3 === 1 ? 'Nhóm A' : undefined,
      aiPredictedLabel: i % 2 === 0 ? 'Toxic' : 'Hate Speech',
      user: { name: `User ${i + 1}`, username: `u${i + 1}` },
      originalText: `Nội dung ${i + 1}`,
      appealReason: `Lý do ${i + 1}`,
      imageUrl: i === 0 ? '/ap.jpg' : undefined,
    }));
    const reports = [
      { id: 'rp-1', status: 'pending', targetType: 'message', targetExcerpt: 'Tin nhắn vi phạm', imageUrl: '/r1.jpg', reason: 'Quấy rối', reporter: author, targetAuthor: viewer },
      { id: 'rp-2', status: 'resolved_violation', targetType: 'post', targetExcerpt: 'Bài vi phạm', newLabel: 'Toxic', adminNotes: 'Đã xử lý' },
      { id: 'rp-3', status: 'dismissed', targetType: 'post', targetExcerpt: 'Báo cáo sai', oldLabel: 'Normal' },
    ];
    const aiOverrides = [
      { id: 'ov-1', rawText: 'Văn bản 1', originalAiLabel: 'Normal', correctedLabel: 'Toxic', contentType: 'post', overrideReason: 'Chỉnh nhãn', adminName: 'Mod A', imageUrl: '/ov.jpg' },
      { id: 'ov-2', rawText: 'Bình luận 2', originalAiLabel: 'Toxic', correctedLabel: 'Normal', contentType: 'comment', overrideReason: 'Gỡ oan', adminName: 'Admin' },
    ];
    const posts = [
      {
        id: 'hp-1',
        content: 'Bài bị ẩn',
        isHidden: true,
        ai_status: 'hidden',
        ai_label: 'Violence',
        aiStatus: { label: 'Violence', action: 'hide' },
        author,
        comments: [{ id: 'hc-1', content: 'Bình luận bị ẩn', isHidden: true, ai_label: 'Toxic', author }],
      },
    ];

    render(
      <ModeratorView
        isAdmin={true}
        appeals={appeals}
        onResolveAppeal={onResolveAppeal}
        reports={reports}
        onResolveReport={onResolveReport}
        aiOverrides={aiOverrides}
        posts={posts}
        onUnhidePost={onUnhidePost}
        currentUser={{ ...viewer, role: 'moderator' }}
        onRefresh={onRefresh}
      />
    );
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Appeals tab filters + pagination
    fireEvent.click(screen.getByText(/Chờ xử lý \(1\)/));
    fireEvent.click(screen.getByText(/Đã chấp nhận/));
    fireEvent.click(screen.getByText(/Đã từ chối/));
    fireEvent.click(screen.getByText(/Tất cả \(12\)/));

    const typeSelect = screen.getByDisplayValue('Tất cả loại nội dung');
    fireEvent.change(typeSelect, { target: { value: 'group_post' } });
    const labelSelect = screen.getByDisplayValue('Tất cả nhãn hiện tại');
    fireEvent.change(labelSelect, { target: { value: 'Violence' } });
    expect(screen.getByText('Không tìm thấy khiếu nại nào phù hợp')).toBeTruthy();
    fireEvent.click(screen.getAllByText('Đặt lại bộ lọc')[0]);

    // Click thumbnail window.open & pagination next/prev
    fireEvent.click(screen.getByAltText('Thumbnail'));
    expect(window.open).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Sau'));
    fireEvent.click(screen.getByText('Trước'));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '1' }));

    // Open appeal detail on resolved appeal
    fireEvent.click(screen.getAllByText('Xem chi tiết')[0]);
    const closeApBtn = document.querySelector('button[title="Đóng"], button svg.lucide-x')?.closest('button');
    if (closeApBtn) fireEvent.click(closeApBtn);

    // Switch to Image Review and Image Appeals
    fireEvent.click(screen.getByText('Duyệt ảnh'));
    fireEvent.click(screen.getByText('CSV'));
    fireEvent.click(screen.getByText('Xuất Excel Train'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'An toàn' })); });
    expect(reviewSpy).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Duyệt khiếu nại'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Nhạy cảm' })); });

    // Switch to Reports tab
    fireEvent.click(screen.getByText('Báo cáo'));
    await act(async () => { fireEvent.click(screen.getByText('Làm mới')); });
    expect(onRefresh).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Xuất file (CSV / Excel)'));
    expect(exportUtils.exportOverrideLogsToCSV).toHaveBeenCalled();
    fireEvent.click(screen.getByAltText('Hình ảnh vi phạm'));
    fireEvent.click(screen.getAllByText('Đổi phán quyết')[0]);
    const xBtn = document.querySelectorAll('button');
    const modalClose = Array.from(xBtn).find(b => b.textContent === 'Hủy');
    if (modalClose) fireEvent.click(modalClose);

    // Switch to Hidden Content tab
    fireEvent.click(screen.getByText('Nội dung bị ẩn'));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByText('Khôi phục bài viết'));
    expect(onUnhidePost).toHaveBeenCalledWith('hp-1');
    const cmtSubTab = screen.queryByText(/Bình luận bị ẩn/i);
    if (cmtSubTab) fireEvent.click(cmtSubTab);

    // Switch to Overrides tab
    fireEvent.click(screen.getByText(/Nhật ký gán nhãn/));
    fireEvent.change(screen.getByPlaceholderText('Lọc nhanh câu văn, lý do, người sửa...'), { target: { value: 'không tồn tại' } });
    expect(screen.getByText('Không tìm thấy bản ghi nào khớp với điều kiện lọc')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Lọc nhanh câu văn, lý do, người sửa...'), { target: { value: '' } });

    const ovLabelSel = document.querySelector('select');
    if (ovLabelSel) {
      fireEvent.change(ovLabelSel, { target: { value: 'Toxic' } });
      fireEvent.change(ovLabelSel, { target: { value: 'all' } });
    }
    fireEvent.click(screen.getByText('Chọn tất cả đang lọc'));
    fireEvent.click(screen.getByText('Bỏ chọn đang lọc'));
    const rowCheckboxes = document.querySelectorAll('tbody input[type="checkbox"]');
    if (rowCheckboxes[0]) fireEvent.click(rowCheckboxes[0]);
    fireEvent.click(screen.getByText(/Xuất CSV/));
    fireEvent.click(screen.getByText(/Xuất Excel/));
    fireEvent.click(screen.getByText('Tùy chỉnh & Xuất file'));
  });

  test('AdminDashboardView exercises error retry, empty clear filter, search clear, temp sanction & trust adjustment sliders', async () => {
    const getUsersSpy = vi.spyOn(api, 'fetchUsersList')
      .mockRejectedValueOnce(new Error('Mất kết nối DB'))
      .mockResolvedValueOnce({ success: true, data: [], pagination: { total: 0, totalPages: 1 } })
      .mockResolvedValue({
        success: true,
        data: [{ id: author.id, name: author.name, username: author.username, email: author.email, role: 'user', status: 'active', trustScore: 80 }],
        pagination: { total: 1, totalPages: 1 },
      });

    const onNavigateToModeration = vi.fn();
    render(<AdminDashboardView currentUser={{ ...viewer, role: 'admin' }} onNavigateToModeration={onNavigateToModeration} />);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Error state -> retry -> empty state
    expect(screen.getByText('Không thể tải danh sách người dùng')).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByText('Thử lại')); });

    // Search + clear X button & role filter
    const searchInput = screen.getByPlaceholderText(/Tìm theo tên, email/);
    fireEvent.change(searchInput, { target: { value: 'abc' } });
    const form = searchInput.closest('form');
    const clearX = form.querySelector('button[type="button"]');
    await act(async () => { fireEvent.click(clearX); });
    expect(getUsersSpy).toHaveBeenCalled();

    // Refresh users to show author row
    await act(async () => { fireEvent.click(screen.getByText('Làm mới')); });

    // Open Moderation shortcut + switch to Dashboard Overview tab
    fireEvent.click(screen.getByText('Mở khu vực kiểm duyệt'));
    expect(onNavigateToModeration).toHaveBeenCalled();
    fireEvent.click(screen.getByText('Tổng quan hệ thống'));
    fireEvent.click(screen.getByText('Người dùng và phân quyền'));

    // Trust score dialog deltas (-10, -5, +5, +10, 100, range, number) and close
    const trustBtn = screen.queryByTitle(/Điểm uy tín|Tinh chỉnh/i) || screen.queryByText(/80/);
    if (trustBtn) {
      fireEvent.click(trustBtn.closest('button') || trustBtn);
      const numInput = document.querySelector('input[type="number"]');
      if (numInput) {
        fireEvent.change(numInput, { target: { value: '55' } });
        fireEvent.click(screen.getByText('-10'));
        fireEvent.click(screen.getByText('+5'));
        fireEvent.click(screen.getByText('100'));
        const rangeInput = document.querySelector('input[type="range"]');
        if (rangeInput) fireEvent.change(rangeInput, { target: { value: '92' } });
        fireEvent.click(screen.getAllByText('Hủy')[0]);
      }
    }

    // Sanction dialog (temporary vs permanent) and cancel
    const lockBtn = screen.queryByTitle(/Khóa tài khoản|Xử phạt/i);
    if (lockBtn) {
      fireEvent.click(lockBtn);
      fireEvent.click(screen.getByText('Khóa tạm thời'));
      const durSel = document.querySelector('.fixed select');
      if (durSel) fireEvent.change(durSel, { target: { value: '7' } });
      fireEvent.click(screen.getByText('Khóa vĩnh viễn'));
      fireEvent.click(screen.getAllByText('Hủy')[0]);
    }
  });

  test('NotificationsView handles epoch IDs, uncontrolled filter, story mention, report receipt, appeal and delete', () => {
    vi.useFakeTimers();
    const onMarkAsRead = vi.fn();
    const onDeleteNotification = vi.fn();
    const onViewPost = vi.fn();
    const onOpenProfile = vi.fn();
    const onOpenStoryViewer = vi.fn();
    const onOpenAppealModal = vi.fn();

    const notifications = [
      { id: 'notif-1729867123456', type: 'like', user: author, content: 'đã thích bài viết của bạn', isRead: false, targetPost: { id: 'p1', contentSnippet: 'Bài viết test', image: '/p1.jpg' }, payload: { reactionTypes: ['like', 'love'] } },
      { id: 'n2', type: 'story_mention', user: author, content: 'đã nhắc đến bạn trong một tin', isRead: true, payload: { storyId: 's1' } },
      { id: 'n3', type: 'report_receipt', user: { id: 'system', name: 'Hệ thống' }, content: 'Báo cáo của bạn đã được tiếp nhận', isRead: true },
      { id: 'n4', type: 'ai_moderation', user: { id: 'system', name: 'AI' }, content: 'Bài viết của bạn bị ẩn vì Bạo lực', isRead: false, targetPostId: 'p2' },
    ];

    render(
      <NotificationsView
        notifications={notifications}
        currentUser={viewer}
        onMarkAsRead={onMarkAsRead}
        onDeleteNotification={onDeleteNotification}
        onViewPost={onViewPost}
        onOpenProfile={onOpenProfile}
        onOpenStoryViewer={onOpenStoryViewer}
        onOpenAppealModal={onOpenAppealModal}
      />
    );

    // Click profile avatar, post snippet, story mention, appeal button, delete button
    fireEvent.click(screen.getAllByAltText(author.name)[0]);
    expect(onOpenProfile).toHaveBeenCalled();

    fireEvent.click(screen.getAllByText('Xem bài viết')[0]);
    expect(onViewPost).toHaveBeenCalledWith('p1', expect.any(Object));

    fireEvent.click(screen.getByText('Nhấn để xem tin được gắn thẻ'));
    expect(onOpenStoryViewer).toHaveBeenCalled();

    fireEvent.click(screen.getByText('Gửi kháng cáo'));
    expect(onOpenAppealModal).toHaveBeenCalled();

    fireEvent.click(screen.getAllByTitle('Xóa thông báo này')[0]);
    expect(onDeleteNotification).toHaveBeenCalledWith('notif-1729867123456');

    // Uncontrolled filter buttons + empty reset button
    fireEvent.click(screen.getAllByText(/^Tương tác$/)[0]);
    fireEvent.click(screen.getAllByText(/^Hệ thống & AI$/)[0]);
    fireEvent.click(screen.getAllByText(/^Chưa đọc$/)[0]);
    act(() => { vi.advanceTimersByTime(30000); });
  });

  test('AuthModal handles forgot-password 3-step flow, account suggestions, quick login and password toggle', async () => {
    localStorage.setItem(
      'nexussocial_saved_accounts',
      JSON.stringify([{ identifier: 'saved@example.com', name: 'Saved User', avatar: '/av.png' }])
    );
    const forgotReqSpy = vi.spyOn(authService, 'forgotPassword').mockResolvedValue({ success: true, message: 'Đã gửi OTP' });
    const verifyForgotSpy = vi.spyOn(authService, 'verifyResetOtp').mockResolvedValue({ success: true });
    const resetPwdSpy = vi.spyOn(authService, 'resetPassword').mockResolvedValue({ success: true, user: viewer, access_token: 'tok' });

    render(<AuthModal isOpen={true} initialTab="login" onClose={vi.fn()} onAuthSuccess={vi.fn()} />);

    // Open account suggestions, select account, toggle password eye, click quick login
    const idInput = screen.getByPlaceholderText(/Nhập email/);
    fireEvent.focus(idInput);
    fireEvent.click(screen.getByText('Saved User'));
    expect(idInput.value).toBe('saved@example.com');

    fireEvent.click(screen.getByText(/Admin \(Võ Thiện Linh\)/));
    expect(idInput.value).toBe('linh.vothien@example.com');
    fireEvent.click(screen.getByText(/Người dùng \(Lê Thu Trang\)/));
    expect(idInput.value).toBe('thutrang@example.com');

    // Forgot password multi-step flow: Step 1 -> 2 -> 3 -> back navigation -> submit
    fireEvent.click(screen.getByText('Quên mật khẩu?'));
    await act(async () => {
      fireEvent.submit(screen.getByPlaceholderText('ten@gmail.com hoặc 09...').closest('form'));
    });
    expect(forgotReqSpy).toHaveBeenCalled();

    const otpInput = screen.getByPlaceholderText('------');
    fireEvent.change(otpInput, { target: { value: '123456' } });
    await act(async () => { fireEvent.submit(otpInput.closest('form')); });
    expect(verifyForgotSpy).toHaveBeenCalled();

    // Back from step 3 -> step 2 -> forward to step 3 -> submit new password
    fireEvent.click(screen.getByText('Nhập lại mã OTP'));
    await act(async () => { fireEvent.submit(screen.getByPlaceholderText('------').closest('form')); });

    const newPwd = screen.getByPlaceholderText(/Tối thiểu 8 ký tự/);
    const confPwd = screen.getByPlaceholderText('Nhập lại mật khẩu mới');
    fireEvent.change(newPwd, { target: { value: 'NewPass123' } });
    fireEvent.change(confPwd, { target: { value: 'NewPass123' } });
    await act(async () => { fireEvent.submit(newPwd.closest('form')); });
    expect(resetPwdSpy).toHaveBeenCalled();
  });
});
