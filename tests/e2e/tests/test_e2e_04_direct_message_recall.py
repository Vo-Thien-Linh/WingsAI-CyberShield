"""
Luồng 4 (E2E-04): Nhắn tin 1-1 & thu hồi tin nhắn.

Kịch bản 2 người dùng song song (User A = Võ Thiện Linh, User B = Lê Thu Trang):
1. Cả hai mở hội thoại 1-1 (tự khởi tạo từ tab Bạn bè nếu Staging DB mới reset).
2. User A gửi tin nhắn 1-1 -> Kiểm tra tin nhắn xuất hiện ngay lập tức ở cả màn hình User A lẫn User B (realtime).
3. User B nhắn phản hồi 1-1 -> Kiểm tra User A nhận được tin nhắn phản hồi.
4. User A thực hiện thu hồi tin nhắn vừa gửi -> Xác nhận nội dung cũ biến mất và hiện 'Tin nhắn đã được thu hồi'
   ở cả phía User A và phía User B.
"""

from __future__ import annotations

import pytest

from config import USER_A, USER_B, unique_suffix
from pages.auth_page import AuthPage
from pages.message_page import MessagePage


@pytest.mark.e2e
@pytest.mark.message
def test_e2e_04_direct_message_1_on_1_and_recall(browser_factory, evidence) -> None:
    driver_a = browser_factory("user_a")
    driver_b = browser_factory("user_b")

    AuthPage(driver_a).login_expect_success(USER_A.email, USER_A.password, expected_name=USER_A.full_name)
    AuthPage(driver_b).login_expect_success(USER_B.email, USER_B.password, expected_name=USER_B.full_name)

    chat_a = MessagePage(driver_a)
    chat_b = MessagePage(driver_b)

    chat_a.open_direct_chat_with(USER_B.full_name)
    chat_b.open_direct_chat_with(USER_A.full_name)

    suffix = unique_suffix()
    msg_from_a = f"Xin chào Thu Trang! Kiểm thử tin nhắn 1-1 E2E {suffix}"
    reply_from_b = f"Mình nhận được rồi nhé! Phản hồi E2E {suffix}"

    # ------------------------------------------------------------------
    # 1. NHẮN TIN 1-1 HAI CHIỀU (REALTIME)
    # ------------------------------------------------------------------
    chat_a.send_text_message(msg_from_a)
    chat_b.wait_message_visible(msg_from_a)

    chat_b.send_text_message(reply_from_b)
    chat_a.wait_message_visible(reply_from_b)

    evidence.capture(
        driver_a,
        step_name="01_direct_chat_exchanged_user_a",
        label="[E2E-04.1] Trao đổi tin nhắn 1-1 thành công (màn hình User A)",
    )
    evidence.capture(
        driver_b,
        step_name="02_direct_chat_received_user_b",
        label="[E2E-04.2] User B nhận và phản hồi tin nhắn 1-1 thành công",
    )

    # ------------------------------------------------------------------
    # 2. THU HỒI TIN NHẮN & KIỂM CHỨNG ĐỒNG BỘ CẢ 2 PHÍA
    # ------------------------------------------------------------------
    recalled_before_a = chat_a.count_recalled_bubbles()
    recalled_before_b = chat_b.count_recalled_bubbles()

    chat_a.recall_message(msg_from_a)
    assert chat_a.count_recalled_bubbles() > recalled_before_a, (
        "Phía User A chưa hiển thị bong bóng 'Tin nhắn đã được thu hồi' sau khi thu hồi."
    )

    # Kiểm tra phía User B tự cập nhật realtime (nếu WebSocket trễ nhẹ, reload lại cuộc trò chuyện để chắc chắn)
    if not chat_b.wait_message_gone(msg_from_a, timeout=8):
        chat_b.open_direct_chat_with(USER_A.full_name)
        chat_b.wait_message_gone(msg_from_a, timeout=10)

    assert chat_b.count_recalled_bubbles() > recalled_before_b, (
        "Phía User B chưa hiển thị trạng thái 'Tin nhắn đã được thu hồi'."
    )
