"""
Luồng 3 (E2E-03): Tạo Group & duyệt thành viên / duyệt bài viết trong Community Group.

Kịch bản 2 người dùng song song (Owner = Võ Thiện Linh, Member = Lê Thu Trang):
1. Owner tạo Community Group mới (Riêng tư + Quản trị viên duyệt bài thủ công).
2. Member tìm nhóm và gửi yêu cầu 'Xin tham gia' -> Chuyển sang trạng thái 'Đang chờ duyệt thành viên'.
3. Owner mở tab 'Xin tham gia' -> Duyệt Member vào nhóm -> Xác nhận Member trở thành thành viên chính thức.
4. Member mở lại nhóm và đăng bài viết -> Bài viết được đưa vào hàng đợi chờ duyệt.
5. Owner mở tab 'Chờ duyệt' -> Bấm 'Duyệt bài' -> Xác nhận bài viết xuất hiện trên bảng tin của nhóm.
"""

from __future__ import annotations

import pytest

from config import USER_A, USER_B, unique_suffix
from pages.auth_page import AuthPage
from pages.group_page import GroupPage


@pytest.mark.e2e
@pytest.mark.group
def test_e2e_03_community_group_create_approve_member_and_post(browser_factory, evidence) -> None:
    owner_driver = browser_factory("owner_a")
    member_driver = browser_factory("member_b")

    owner_auth = AuthPage(owner_driver)
    member_auth = AuthPage(member_driver)
    owner_group = GroupPage(owner_driver)
    member_group = GroupPage(member_driver)

    owner_auth.login_expect_success(USER_A.email, USER_A.password, expected_name=USER_A.full_name)
    member_auth.login_expect_success(USER_B.email, USER_B.password, expected_name=USER_B.full_name)

    suffix = unique_suffix()
    group_name = f"WINGS QA Group {suffix}"
    post_content = f"Bài chia sẻ kiến thức kiểm thử trong nhóm E2E {suffix}"

    # ------------------------------------------------------------------
    # 1. CHỦ NHÓM TẠO GROUP RIÊNG TƯ & DUYỆT BÀI THỦ CÔNG
    # ------------------------------------------------------------------
    owner_group.create_private_manual_group(name=group_name)
    evidence.capture(
        owner_driver,
        step_name="01_group_created",
        label="[E2E-03.1] Chủ nhóm tạo thành công Community Group riêng tư",
    )

    # ------------------------------------------------------------------
    # 2. THÀNH VIÊN XIN THAM GIA & CHỦ NHÓM DUYỆT THÀNH VIÊN
    # ------------------------------------------------------------------
    member_group.search_and_request_join_private_group(group_name)
    evidence.capture(
        member_driver,
        step_name="02_member_requested_join",
        label="[E2E-03.2] Thành viên gửi yêu cầu xin tham gia nhóm",
    )

    owner_group.search_and_open_group(group_name)
    owner_group.open_member_requests_and_approve(USER_B.full_name)

    # Kiểm tra trong tab Thành viên đã có tên Lê Thu Trang
    owner_group.click(owner_group.TAB_MEMBERS)
    owner_group.wait_text_visible(USER_B.full_name, scope_xpath="//main")
    evidence.capture(
        owner_driver,
        step_name="03_member_approved_in_list",
        label="[E2E-03.3] Chủ nhóm đã duyệt và hiển thị thành viên mới trong danh sách",
    )

    # ------------------------------------------------------------------
    # 3. THÀNH VIÊN ĐĂNG BÀI CHỜ DUYỆT & CHỦ NHÓM DUYỆT BÀI VIẾT
    # ------------------------------------------------------------------
    member_group.search_and_open_group(group_name)
    submit_notice = member_group.submit_member_post_for_approval(post_content)
    assert "chờ" in submit_notice.lower() or "thành công" in submit_notice.lower(), (
        f"Không thấy thông báo gửi bài chờ duyệt thành công: {submit_notice!r}"
    )
    evidence.capture(
        member_driver,
        step_name="04_member_post_pending",
        label="[E2E-03.4] Thành viên gửi bài viết vào hàng đợi chờ duyệt",
    )

    owner_group.search_and_open_group(group_name)
    approve_notice = owner_group.open_review_queue_and_approve_post(post_content)
    assert "đã duyệt" in approve_notice.lower(), (
        f"Thông báo duyệt bài không khớp mong đợi: {approve_notice!r}"
    )

    # Xác nhận bài viết hiển thị trên tab Bài viết của cả Chủ nhóm lẫn Thành viên
    owner_rendered = owner_group.verify_post_visible_in_group_feed(post_content)
    assert post_content in owner_rendered, f"Bài đã duyệt chưa xuất hiện trong nhóm: {owner_rendered!r}"

    member_group.search_and_open_group(group_name)
    member_rendered = member_group.verify_post_visible_in_group_feed(post_content)
    assert post_content in member_rendered, (
        f"Thành viên chưa thấy bài đã duyệt trên bảng tin nhóm: {member_rendered!r}"
    )
