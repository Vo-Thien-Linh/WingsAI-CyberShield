"""
Luồng 2 (E2E-02): Đăng bài viết + Kiểm duyệt AI (bài sạch lên feed / bài vi phạm bị giữ hoặc cảnh báo)
                  + Bình luận / Thả cảm xúc.

Kịch bản kiểm thử End-to-End trên môi trường Staging:
1. Đăng nhập User -> Đăng bài viết sạch kèm #hashtag duy nhất -> AI duyệt hiển thị công khai trên Bảng tin.
2. Thả cảm xúc (Yêu thích) và gửi Bình luận trên bài viết vừa tạo -> Kiểm tra bộ đếm cảm xúc & bình luận cập nhật.
3. Đăng bài viết có ngôn từ vi phạm -> AI bật hộp thoại cảnh báo (Friendly Nudge) -> Bấm 'Vẫn tiếp tục đăng'
   -> Kiểm tra bài vi phạm bị chặn khỏi Bảng tin công khai và gắn trạng thái 'Bài viết đã bị ẩn' trên Trang cá nhân.
"""

from __future__ import annotations

import pytest

from config import USER_A, unique_suffix
from pages.auth_page import AuthPage
from pages.feed_page import FeedPage


@pytest.mark.e2e
@pytest.mark.post_ai
def test_e2e_02_post_ai_moderation_comment_and_reaction(driver, evidence) -> None:
    auth = AuthPage(driver)
    feed = FeedPage(driver)

    auth.login_expect_success(
        identifier=USER_A.email,
        password=USER_A.password,
        expected_name=USER_A.full_name,
    )

    suffix = unique_suffix()

    # ------------------------------------------------------------------
    # 1. ĐĂNG BÀI VIẾT SẠCH -> KIỂM DUYỆT AI CHO PHÉP LÊN BẢNG TIN
    # ------------------------------------------------------------------
    clean_tag = f"#e2e_clean_{suffix}"
    clean_content = (
        f"Hôm nay trời đẹp quá, chúc cộng đồng WINGS học tập thật hiệu quả! {clean_tag}"
    )

    post_card = feed.create_clean_post_and_wait_on_feed(clean_content)
    assert clean_tag in post_card.text, (
        f"Bài viết sạch chưa hiển thị nội dung mong đợi trên Bảng tin: {post_card.text!r}"
    )
    evidence.capture(
        driver,
        step_name="01_clean_post_on_feed",
        label="[E2E-02.1] Bài viết sạch được AI duyệt lên Bảng tin",
    )

    # ------------------------------------------------------------------
    # 2. THẢ CẢM XÚC & BÌNH LUẬN TRÊN BÀI VIẾT SẠCH
    # ------------------------------------------------------------------
    feed.react_to_post(clean_tag, reaction_label="Yêu thích")

    comment_text = f"Bình luận văn minh kiểm thử E2E {suffix}"
    rendered_comment = feed.open_comments_and_submit(clean_tag, comment_text)
    assert comment_text in rendered_comment, (
        f"Bình luận mới không hiển thị trong hộp thoại bình luận: {rendered_comment!r}"
    )
    evidence.capture(
        driver,
        step_name="02_comment_and_reaction_in_modal",
        label="[E2E-02.2] Thả cảm xúc và gửi bình luận trên bài viết",
    )

    feed.close_comment_modal()
    updated_card_text = feed.get_post_card_text(clean_tag)
    assert "1 cảm xúc" in updated_card_text, (
        f"Bộ đếm cảm xúc trên bài viết chưa cập nhật: {updated_card_text!r}"
    )
    assert "1 bình luận" in updated_card_text, (
        f"Bộ đếm bình luận trên bài viết chưa cập nhật: {updated_card_text!r}"
    )

    # ------------------------------------------------------------------
    # 3. ĐĂNG BÀI VIẾT VI PHẠM -> CẢNH BÁO AI & GIỮ/ẨN KHỎI BẢNG TIN
    # ------------------------------------------------------------------
    violating_marker = f"e2e_vi_pham_{suffix}"
    violating_content = f"Đồ ngu khốn nạn mất dạy óc chó rác rưởi {violating_marker}"

    feed.compose_and_click_submit(violating_content)
    nudge_text = feed.wait_for_ai_nudge_warning()
    assert "Nhắc nhở nhẹ nhàng từ AI" in nudge_text, (
        f"Không thấy tiêu đề cảnh báo từ AI trên hộp thoại: {nudge_text!r}"
    )
    assert violating_marker in nudge_text, (
        f"Hộp thoại cảnh báo AI không trích dẫn đúng nội dung vi phạm: {nudge_text!r}"
    )
    evidence.capture(
        driver,
        step_name="03_ai_nudge_warning_modal",
        label="[E2E-02.3] Hộp thoại cảnh báo AI phát hiện nội dung vi phạm",
    )

    # Bấm 'Vẫn tiếp tục đăng' để xác nhận AI chặn bài không cho lên Bảng tin công khai
    feed.confirm_force_post_after_nudge()
    assert not feed.is_post_visible_on_public_feed(violating_marker, timeout=3.0), (
        "Bài viết vi phạm vẫn hiển thị công khai trên Bảng tin Trang chủ!"
    )

    # Mở Trang cá nhân của tác giả để xác nhận bài viết bị gắn nhãn vi phạm và 'Trạng thái: hidden'
    auth.open_my_profile()
    hidden_card_el = feed.wait_visible(feed.post_card_locator(violating_marker))
    feed.scroll_into_view(hidden_card_el)
    hidden_card_text = hidden_card_el.text
    assert (
        "Trạng thái: hidden" in hidden_card_text
        or "Bài viết đã bị ẩn" in hidden_card_text
        or "Cảnh báo: Nội dung nhạy cảm" in hidden_card_text
    ), f"Bài viết vi phạm trên Trang cá nhân chưa hiển thị trạng thái bị giữ/ẩn bởi AI: {hidden_card_text!r}"
    assert any(
        lbl in hidden_card_text for lbl in ("Hate Speech", "Toxic", "Violence")
    ), f"Bài viết vi phạm chưa hiển thị nhãn phân loại AI: {hidden_card_text!r}"
