"""
Luồng 5 (E2E-05): Đăng / xem Story & nhận Notification trên UI.

Kịch bản 2 người dùng song song (User A = Võ Thiện Linh, User B = Lê Thu Trang):
1. User A đăng Story văn bản mới -> Xác nhận thẻ 'Tin của bạn' hiển thị trên StoryBar.
2. User B thấy Story của User A trên Trang chủ -> Bấm xem trong StoryViewerModal -> Xác nhận nội dung Story
   hiển thị đúng và thả cảm xúc Yêu thích lên Story.
3. User A mở giao diện Thông báo -> Xác nhận nhận được thông báo tương tác Story từ User B trên UI.
"""

from __future__ import annotations

import pytest

from config import USER_A, USER_B, unique_suffix
from pages.auth_page import AuthPage
from pages.story_notif_page import StoryNotifPage


@pytest.mark.e2e
@pytest.mark.story_notif
def test_e2e_05_story_create_view_and_ui_notification(browser_factory, evidence) -> None:
    driver_a = browser_factory("author_a")
    driver_b = browser_factory("viewer_b")

    AuthPage(driver_a).login_expect_success(USER_A.email, USER_A.password, expected_name=USER_A.full_name)
    AuthPage(driver_b).login_expect_success(USER_B.email, USER_B.password, expected_name=USER_B.full_name)

    page_a = StoryNotifPage(driver_a)
    page_b = StoryNotifPage(driver_b)

    suffix = unique_suffix()
    story_text = f"Story E2E WINGS {suffix}"

    # ------------------------------------------------------------------
    # 1. USER A ĐĂNG STORY MỚI
    # ------------------------------------------------------------------
    page_a.create_text_story(story_text)
    evidence.capture(
        driver_a,
        step_name="01_story_created_author_a",
        label="[E2E-05.1] User A đăng Story văn bản thành công trên StoryBar",
    )

    # ------------------------------------------------------------------
    # 2. USER B XEM STORY CỦA USER A & THẢ CẢM XÚC
    # ------------------------------------------------------------------
    page_b.open_story_by_author(USER_A.full_name)
    rendered_story = page_b.wait_story_text_in_viewer(story_text)
    assert story_text in rendered_story, (
        f"Nội dung Story trong trình xem không khớp mong đợi: {rendered_story!r}"
    )

    page_b.react_in_story_viewer(reaction_label="Yêu thích")
    evidence.capture(
        driver_b,
        step_name="02_story_viewed_and_reacted_viewer_b",
        label="[E2E-05.2] User B xem Story của User A và thả cảm xúc Yêu thích",
    )
    page_b.close_story_viewer()

    # ------------------------------------------------------------------
    # 3. USER A NHẬN NOTIFICATION TRÊN GIAO DIỆN THÔNG BÁO
    # ------------------------------------------------------------------
    notif_text = page_a.open_notifications_and_wait_for_actor(
        actor_name=USER_B.full_name,
        keyword="tin",
    )
    assert USER_B.full_name in notif_text, (
        f"Không thấy thông báo từ {USER_B.full_name} trên giao diện Thông báo: {notif_text!r}"
    )
    evidence.capture(
        driver_a,
        step_name="03_notification_received_ui_author_a",
        label="[E2E-05.3] User A nhận được Notification tương tác Story trên UI",
    )
