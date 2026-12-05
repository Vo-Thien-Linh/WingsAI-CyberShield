"""
Luồng 6 (E2E-06): User gửi Report / Appeal và Admin xử lý trên giao diện Moderation.

Kịch bản End-to-End 2 phiên trình duyệt (User + Admin):
1. User B (Lê Thu Trang) đăng một bài viết mới gắn mã duy nhất; User A (Võ Thiện Linh) gửi Báo cáo (Report)
   bài viết đó qua ReportModal.
2. User A đăng một bài viết bị AI gắn nhãn vi phạm (Hate Speech), mở Trang cá nhân và gửi Đơn khiếu nại (Appeal)
   qua AppealModal.
3. Admin (admin@nexussocial.vn) đăng nhập vào Khu vực kiểm duyệt (ModeratorView):
   - Xử lý đơn Khiếu nại (Chấp nhận minh oan -> chuyển trạng thái 'Đã chấp nhận').
   - Xử lý đơn Báo cáo vi phạm (Thẩm định -> chuyển trạng thái đã xử lý trên giao diện Moderation).
"""

from __future__ import annotations

import pytest

from config import ADMIN_ACCOUNT, USER_A, USER_B, unique_suffix
from pages.auth_page import AuthPage
from pages.feed_page import FeedPage
from pages.moderation_page import ModerationPage


@pytest.mark.e2e
@pytest.mark.moderation
def test_e2e_06_user_report_appeal_and_admin_moderation(browser_factory, evidence) -> None:
    user_driver = browser_factory("user_flow")
    admin_driver = browser_factory("admin_mod")

    user_auth = AuthPage(user_driver)
    user_feed = FeedPage(user_driver)
    user_mod = ModerationPage(user_driver)

    admin_auth = AuthPage(admin_driver)
    admin_mod = ModerationPage(admin_driver)

    suffix = unique_suffix()
    report_marker = f"e2e_report_post_{suffix}"
    appeal_marker = f"e2e_appeal_post_{suffix}"

    # ------------------------------------------------------------------
    # 1. USER B ĐĂNG BÀI MỚI & USER A GỬI BÁO CÁO (REPORT)
    # ------------------------------------------------------------------
    user_auth.login_expect_success(USER_B.email, USER_B.password, expected_name=USER_B.full_name)
    reported_post_content = f"Chia sẻ thảo luận cuối tuần cùng cộng đồng WINGS #{report_marker}"
    user_feed.create_clean_post_and_wait_on_feed(reported_post_content)
    user_auth.logout()

    user_auth.submit_login_form(USER_A.email, USER_A.password)
    user_auth.wait_until_logged_in(expected_name=USER_A.full_name)
    user_feed.wait_visible(user_feed.post_card_locator(report_marker))

    user_mod.submit_post_report(
        unique_post_text=report_marker,
        details=f"Kiểm thử gửi báo cáo vi phạm E2E {suffix}",
    )
    evidence.capture(
        user_driver,
        step_name="01_user_submitted_report",
        label="[E2E-06.1] User A đã gửi Báo cáo bài viết thành công",
    )

    # ------------------------------------------------------------------
    # 2. USER A ĐĂNG BÀI BỊ AI ẨN & GỬI ĐƠN KHIẾU NẠI (APPEAL)
    # ------------------------------------------------------------------
    violating_post_content = f"Đồ ngu khốn nạn mất dạy óc chó rác rưởi {appeal_marker}"
    user_feed.compose_and_click_submit(violating_post_content)
    user_feed.wait_for_ai_nudge_warning()
    user_feed.confirm_force_post_after_nudge()

    user_auth.open_my_profile()
    user_feed.wait_visible(user_feed.post_card_locator(appeal_marker))

    appeal_reason = f"Giải trình ngữ cảnh kiểm thử E2E minh oan {suffix}"
    user_mod.submit_ai_post_appeal(unique_post_text=appeal_marker, appeal_reason=appeal_reason)
    evidence.capture(
        user_driver,
        step_name="02_user_submitted_appeal",
        label="[E2E-06.2] User A đã gửi Đơn khiếu nại phán quyết AI thành công",
    )

    # ------------------------------------------------------------------
    # 3. ADMIN XỬ LÝ CẢ KHIẾU NẠI (APPEAL) VÀ BÁO CÁO (REPORT) TRÊN MODERATION
    # ------------------------------------------------------------------
    admin_auth.login_expect_success(
        ADMIN_ACCOUNT.email,
        ADMIN_ACCOUNT.password,
        expected_name=ADMIN_ACCOUNT.full_name,
    )
    admin_mod.open_admin_moderation_area()

    resolved_appeal_row = admin_mod.approve_appeal_by_marker(
        marker_text=appeal_marker,
        admin_note=f"Admin đã xác minh và chấp thuận khiếu nại E2E {suffix}",
    )
    assert "Đã chấp nhận" in resolved_appeal_row, (
        f"Trạng thái khiếu nại chưa chuyển sang 'Đã chấp nhận': {resolved_appeal_row!r}"
    )
    evidence.capture(
        admin_driver,
        step_name="03_admin_resolved_appeal",
        label="[E2E-06.3] Admin duyệt xử lý Khiếu nại thành công trên ModeratorView",
    )

    resolved_report_card = admin_mod.dismiss_report_by_marker(
        marker_text=report_marker,
        admin_note=f"Admin đã thẩm định báo cáo E2E {suffix}",
    )
    assert "Báo cáo SAI" in resolved_report_card, (
        f"Trạng thái báo cáo chưa cập nhật sau khi Admin xử lý: {resolved_report_card!r}"
    )
    evidence.capture(
        admin_driver,
        step_name="04_admin_resolved_report",
        label="[E2E-06.4] Admin xử lý Báo cáo vi phạm thành công trên ModeratorView",
    )
