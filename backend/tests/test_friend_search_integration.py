import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi import HTTPException

pytestmark = pytest.mark.integration

from app.database import Base
from app.models.user import User
from app.models.post import Post
from app.models.friendship import Friendship
from app.models.user_settings import UserSettings
from app.routes.friend import (
    get_current_user_id as friend_get_user_id,
    send_friend_request as route_send_request,
    accept_friend_request as route_accept_request,
    reject_friend_request as route_reject_request,
    cancel_friend_request as route_cancel_request,
    unfriend as route_unfriend,
    get_friend_requests as route_get_requests,
    get_friends as route_get_friends,
    get_friend_suggestions as route_get_suggestions,
    get_friendship_status as route_get_status,
)
from app.routes.search import (
    get_optional_user_id as search_get_optional_user_id,
    search_all as route_search_all,
)
from app.utils.security import create_access_token, hash_password

engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

ALICE_ID = "11111111-1111-1111-1111-111111111111"
BOB_ID = "22222222-2222-2222-2222-222222222222"
CHARLIE_ID = "33333333-3333-3333-3333-333333333333"
DAVID_ID = "44444444-4444-4444-4444-444444444444"
BANNED_ID = "55555555-5555-5555-5555-555555555555"


@pytest.fixture(scope="function")
def db_session():
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    try:
        users = [
            User(
                id=ALICE_ID,
                username="alice_wings",
                email="alice@wings.vn",
                phone="0901111111",
                full_name="Alice Nguyễn",
                password_hash=hash_password("Password123"),
                status="active",
                bio="Yêu công nghệ và AI",
            ),
            User(
                id=BOB_ID,
                username="bob_security",
                email="bob@wings.vn",
                phone="0902222222",
                full_name="Bob Trần",
                password_hash=hash_password("Password123"),
                status="active",
                bio="Chuyên gia bảo mật mạng",
            ),
            User(
                id=CHARLIE_ID,
                username="charlie_dev",
                email="charlie@wings.vn",
                phone="0903333333",
                full_name="Charlie Lê",
                password_hash=hash_password("Password123"),
                status="active",
                bio="Fullstack Developer",
            ),
            User(
                id=DAVID_ID,
                username="david_designer",
                email="david@wings.vn",
                phone="0904444444",
                full_name="David Phạm",
                password_hash=hash_password("Password123"),
                status="active",
                bio="UI/UX Designer",
            ),
            User(
                id=BANNED_ID,
                username="hacker_banned",
                email="banned@wings.vn",
                phone="0905555555",
                full_name="Tài Khoản Bị Khóa",
                password_hash=hash_password("Password123"),
                status="banned",
                bio="Vi phạm tiêu chuẩn cộng đồng",
            ),
        ]
        db.add_all(users)
        db.commit()
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


def test_friendship_full_lifecycle_request_accept_cancel_reject_unfriend(db_session):
    """
    Kịch bản tích hợp 1 (Friend):
    Gửi lời mời -> Kiểm tra trạng thái -> Xem danh sách chờ -> Chấp nhận -> Tìm trong danh sách bạn bè ->
    Thu hồi lời mời -> Từ chối lời mời -> Hủy kết bạn (Unfriend)
    """
    alice_token = create_access_token({"sub": ALICE_ID, "email": "alice@wings.vn", "role": "USER"})
    bob_token = create_access_token({"sub": BOB_ID, "email": "bob@wings.vn", "role": "USER"})

    alice_uid = friend_get_user_id(authorization=f"Bearer {alice_token}", db=db_session)
    bob_uid = friend_get_user_id(authorization=f"Bearer {bob_token}", db=db_session)

    # 1. Chặn tự kết bạn với chính mình
    with pytest.raises(HTTPException) as exc_self:
        route_send_request(target_user_id=ALICE_ID, current_user_id=alice_uid, db=db_session)
    assert exc_self.value.status_code == 400
    assert route_get_status(target_user_id=ALICE_ID, current_user_id=alice_uid, db=db_session).status == "self"

    # 2. Alice gửi lời mời kết bạn cho Bob
    send_res = route_send_request(target_user_id=BOB_ID, current_user_id=alice_uid, db=db_session)
    assert send_res.success is True
    assert send_res.data["status"] == "pending"
    request_id = send_res.data["friendship_id"]

    # Gửi trùng lần 2 khi đang pending phải bị chặn
    with pytest.raises(HTTPException) as exc_dup:
        route_send_request(target_user_id=BOB_ID, current_user_id=alice_uid, db=db_session)
    assert exc_dup.value.status_code == 400

    # Kiểm tra trạng thái từ 2 phía
    assert route_get_status(target_user_id=BOB_ID, current_user_id=alice_uid, db=db_session).status == "pending_sent"
    assert route_get_status(target_user_id=ALICE_ID, current_user_id=bob_uid, db=db_session).status == "pending_received"

    # 3. Bob xem danh sách lời mời kết bạn đang chờ
    pending_list = route_get_requests(current_user_id=bob_uid, db=db_session)
    assert len(pending_list) == 1
    assert pending_list[0].id == request_id
    assert pending_list[0].user.id == ALICE_ID

    # 4. Bob chấp nhận lời mời của Alice
    accept_res = route_accept_request(request_id=request_id, current_user_id=bob_uid, db=db_session)
    assert accept_res.success is True
    assert accept_res.data["status"] == "accepted"
    assert route_get_status(target_user_id=BOB_ID, current_user_id=alice_uid, db=db_session).status == "friends"

    # 5. Kiểm tra danh sách bạn bè và tìm kiếm trong danh sách bạn bè
    alice_friends = route_get_friends(search="Bob", current_user_id=alice_uid, db=db_session)
    assert len(alice_friends) == 1
    assert alice_friends[0].id == BOB_ID

    assert len(route_get_friends(search="KhôngTồnTại", current_user_id=alice_uid, db=db_session)) == 0

    # 6. Alice gửi lời mời cho Charlie rồi thu hồi (Cancel)
    route_send_request(target_user_id=CHARLIE_ID, current_user_id=alice_uid, db=db_session)
    cancel_res = route_cancel_request(target_user_id=CHARLIE_ID, current_user_id=alice_uid, db=db_session)
    assert cancel_res.success is True
    assert route_get_status(target_user_id=CHARLIE_ID, current_user_id=alice_uid, db=db_session).status == "none"

    # 7. Alice gửi lời mời cho David, David từ chối (Reject)
    req_david = route_send_request(target_user_id=DAVID_ID, current_user_id=alice_uid, db=db_session)
    reject_res = route_reject_request(
        request_id=req_david.data["friendship_id"],
        current_user_id=DAVID_ID,
        db=db_session,
    )
    assert reject_res.success is True
    assert route_get_status(target_user_id=DAVID_ID, current_user_id=alice_uid, db=db_session).status == "none"

    # 8. Alice hủy kết bạn với Bob (Unfriend)
    unfriend_res = route_unfriend(target_user_id=BOB_ID, current_user_id=alice_uid, db=db_session)
    assert unfriend_res.success is True
    assert route_get_status(target_user_id=BOB_ID, current_user_id=alice_uid, db=db_session).status == "none"


def test_mutual_friend_suggestions_and_cross_request_auto_accept(db_session):
    """
    Kịch bản tích hợp 2 (Friend Suggestions & Cross-Request):
    - Gợi ý kết bạn thông minh (Friends of Friends) xếp hạng người có bạn chung lên đầu.
    - Khi A đã gửi lời mời cho B, nếu B cũng bấm gửi lời mời cho A thì tự động trở thành bạn bè.
    """
    # Charlie là bạn chung của cả Alice và Bob
    db_session.add_all([
        Friendship(requester_id=ALICE_ID, addressee_id=CHARLIE_ID, status="accepted"),
        Friendship(requester_id=BOB_ID, addressee_id=CHARLIE_ID, status="accepted"),
    ])
    db_session.commit()

    # Alice lấy danh sách gợi ý kết bạn -> Bob phải đứng đầu với mutual_count == 1 (Charlie)
    suggestions = route_get_suggestions(limit=10, current_user_id=ALICE_ID, db=db_session)
    assert len(suggestions) >= 1
    top_suggestion = suggestions[0]
    assert top_suggestion.id == BOB_ID
    assert top_suggestion.mutual_count == 1
    assert top_suggestion.mutual_friends[0].id == CHARLIE_ID

    # Alice gửi lời mời cho Bob, sau đó Bob cũng gọi gửi lời mời cho Alice -> Tự động accepted!
    route_send_request(target_user_id=BOB_ID, current_user_id=ALICE_ID, db=db_session)
    cross_res = route_send_request(target_user_id=ALICE_ID, current_user_id=BOB_ID, db=db_session)
    assert cross_res.success is True
    assert cross_res.data["status"] == "accepted"
    assert route_get_status(target_user_id=BOB_ID, current_user_id=ALICE_ID, db=db_session).status == "friends"


def test_unified_search_users_and_posts_with_privacy_and_moderation_filters(db_session):
    """
    Kịch bản tích hợp 3 (Search):
    - Tìm kiếm người dùng theo tên, username, email; tự động ẩn tài khoản bị khóa (banned).
    - Gắn đúng cờ is_friend và is_me khi người dùng đã đăng nhập.
    - Tìm kiếm bài viết:
      + Ẩn bài viết có ai_status == 'hidden'.
      + Bài viết privacy == 'public' hiển thị cho tất cả.
      + Bài viết privacy == 'friends' chỉ hiển thị cho tác giả và bạn bè đã accepted, ẩn khỏi người lạ & khách.
    """
    # Thiết lập Alice và Bob là bạn bè; David là người lạ
    db_session.add(Friendship(requester_id=ALICE_ID, addressee_id=BOB_ID, status="accepted"))

    # Tạo 3 bài viết của Bob cùng chứa từ khóa "CyberShield"
    post_public = Post(
        id=101,
        author_id=BOB_ID,
        content="CyberShield bảo vệ cộng đồng mạng công khai",
        privacy="public",
        ai_status="approved",
    )
    post_friends_only = Post(
        id=102,
        author_id=BOB_ID,
        content="CyberShield tài liệu nội bộ chỉ dành cho bạn bè",
        privacy="friends",
        ai_status="approved",
    )
    post_hidden_by_ai = Post(
        id=103,
        author_id=BOB_ID,
        content="CyberShield bài viết vi phạm đã bị AI ẩn",
        privacy="public",
        ai_status="hidden",
    )
    db_session.add_all([post_public, post_friends_only, post_hidden_by_ai])
    db_session.commit()

    alice_token = create_access_token({"sub": ALICE_ID, "email": "alice@wings.vn", "role": "USER"})
    david_token = create_access_token({"sub": DAVID_ID, "email": "david@wings.vn", "role": "USER"})

    alice_opt_id = search_get_optional_user_id(authorization=f"Bearer {alice_token}")
    david_opt_id = search_get_optional_user_id(authorization=f"Bearer {david_token}")
    guest_opt_id = search_get_optional_user_id(authorization=None)

    # 1. Tìm kiếm người dùng với từ khóa "wings.vn" dưới góc nhìn của Alice
    user_search = route_search_all(
        q="wings.vn",
        type="users",
        limit=10,
        current_user_id=alice_opt_id,
        db=db_session,
    )
    found_user_ids = {u["id"] for u in user_search["users"]}
    assert BANNED_ID not in found_user_ids, "Tài khoản bị khóa (banned) không được xuất hiện trong kết quả tìm kiếm"
    assert ALICE_ID in found_user_ids
    assert BOB_ID in found_user_ids

    alice_item = next(u for u in user_search["users"] if u["id"] == ALICE_ID)
    bob_item = next(u for u in user_search["users"] if u["id"] == BOB_ID)
    david_item = next(u for u in user_search["users"] if u["id"] == DAVID_ID)

    assert alice_item["is_me"] is True
    assert bob_item["is_friend"] is True
    assert david_item["is_friend"] is False

    # 2. Tìm kiếm bài viết "CyberShield" từ góc nhìn của Alice (Bạn bè của Bob) -> Thấy cả bài public và bài friends, không thấy bài hidden
    alice_post_search = route_search_all(
        q="CyberShield",
        type="posts",
        limit=10,
        current_user_id=alice_opt_id,
        db=db_session,
    )
    alice_post_contents = [p["content"] for p in alice_post_search["posts"]]
    assert len(alice_post_contents) == 2
    assert any("công khai" in c for c in alice_post_contents)
    assert any("chỉ dành cho bạn bè" in c for c in alice_post_contents)
    assert not any("đã bị AI ẩn" in c for c in alice_post_contents)

    # 3. Tìm kiếm bài viết "CyberShield" từ góc nhìn của David (Người lạ) -> Chỉ thấy bài public
    david_post_search = route_search_all(
        q="CyberShield",
        type="posts",
        limit=10,
        current_user_id=david_opt_id,
        db=db_session,
    )
    assert len(david_post_search["posts"]) == 1
    assert "công khai" in david_post_search["posts"][0]["content"]

    # 4. Tìm kiếm bài viết "CyberShield" từ khách chưa đăng nhập (Guest) -> Chỉ thấy bài public
    guest_post_search = route_search_all(
        q="CyberShield",
        type="all",
        limit=10,
        current_user_id=guest_opt_id,
        db=db_session,
    )
    assert len(guest_post_search["posts"]) == 1
    assert "công khai" in guest_post_search["posts"][0]["content"]
