# KẾ HOẠCH KIỂM THỬ VÀ MA TRẬN TRUY VẾT YÊU CẦU

**Dự án:** WINGS – Nền tảng phòng chống bạo lực mạng  
**Môi trường chuẩn:** Staging (`start-staging.bat`) & CI/CD Pipeline (`.github/workflows/ci.yml`)

---

## I. TEST PLAN

### 1. Test Plan Identifier
- **Mã kế hoạch:** `WINGS-TP-2026-v1.0`
- **Tài liệu tham chiếu:**
  - Kiến trúc & DB: `database/schema.sql`, `database/migrations/`
  - CI/CD Quality Gate: `.github/workflows/ci.yml`
  - Staging Runner: `start-staging.bat`, `docker-compose.dev-db.yml`
  - API Collection: `tests/api/WINGS_API_Collection.postman_collection.json`, `tests/api/WINGS_Local.postman_environment.json`
  - E2E Selenium Suite: `tests/e2e/` (`run-e2e.bat`, `run-e2e.sh`)
  - Performance JMeter Suite: `tests/performance/wings_performance_all_in_one.jmx`
  - Quản lý Test Case & Bug Report: `docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx`

### 2. Giới thiệu đề tài và mục tiêu kiểm thử
Mục tiêu của kế hoạch kiểm thử là đảm bảo toàn bộ **9 phân hệ nghiệp vụ** của mạng xã hội WINGS hoạt động đúng chức năng, an toàn phân quyền (Auth/RBAC), ổn định khi tích hợp nhiều microservice (FastAPI, Express Services, AI Inference Service, API Gateway, React Frontend) trên cơ sở dữ liệu **PostgreSQL 17**, đạt đầy đủ các ngưỡng chất lượng trước khi bàn giao/triển khai.

### 3. Test Items & Scope (Phạm vi 9 phân hệ)

| Mã phân hệ | Tên phân hệ | Thành phần liên quan |
| :--- | :--- | :--- |
| **REQ-01** | Auth & Account | Đăng ký, xác thực OTP/Email, đăng nhập JWT, quên/đổi mật khẩu, hồ sơ cá nhân, cài đặt & quyền riêng tư, xử phạt/mở khóa tài khoản (`FastAPI`, `user-service`, `Frontend`) |
| **REQ-02** | Friends & Search | Gửi/chấp nhận/từ chối lời mời kết bạn, quyền riêng tư kết bạn, gợi ý bạn bè, **theo dõi/bỏ theo dõi độc lập (`Follow`)**, tìm kiếm người dùng/bài viết (`FastAPI`, `user-service`, `Frontend`) |
| **REQ-03** | Posts & Hashtags | Tạo/sửa/xóa bài viết, lưu bài viết, bình luận/reply theo cấp, thả cảm xúc, hashtag & trending, quyền riêng tư bài viết (`post-service`, `Frontend`) |
| **REQ-04** | Community Groups | Tạo nhóm, duyệt thành viên/bài viết, phân quyền Owner/Moderator/Member, cài đặt nhóm, rời nhóm (`post-service`, `Frontend`) |
| **REQ-05** | Stories | Đăng story ảnh/video/âm thanh, xem story, xóa story, hết hạn story, phản hồi & chia sẻ story (`post-service`, `Frontend`) |
| **REQ-06** | Messages & Chat Groups | Nhắn tin 1-1, thu hồi tin nhắn, chat nhóm, trạng thái hoạt động, báo cáo tin nhắn, signaling cuộc gọi (`FastAPI`, `Frontend`) |
| **REQ-07** | Livestreams | Tạo/kết thúc livestream, bình luận livestream, kiểm duyệt nội dung livestream (`FastAPI`, `Frontend`) |
| **REQ-08** | Moderation & Admin | Kiểm duyệt ảnh/text AI (`ai-service`), giữ/duyệt bài & story, Trust Score, Report & Appeal, xuất báo cáo Admin (`moderation-service`, `FastAPI`, `ai-service`, `Frontend`) |
| **REQ-09** | Notifications, Upload & Gateway | Thông báo realtime SSE, đánh dấu đã đọc/xóa thông báo, cleanup Cloudinary ticket, định tuyến API Gateway & Health check (`notification-service`, `gateway`, `Frontend`) |

**Ngoài phạm vi:** Kiểm thử xâm nhập chuyên sâu (Penetration Testing) hạ tầng cloud production, tải video/ảnh trực tiếp lên CDN Cloudinary thật trong môi trường CI (sử dụng mock hoặc cleanup ticket).

### 4. Test Approach & Tools (Chiến lược & Công cụ theo Testing Pyramid)

| Tầng kiểm thử | Công cụ | Mục tiêu & Cách thực thi |
| :--- | :--- | :--- |
| **Unit Test (~70%)** | Vitest (Frontend + Node.js Backend/Gateway)<br>Pytest (FastAPI + AI Policy) | Kiểm thử hàm, service, repository, component React độc lập (mock DB/external API). |
| **Integration Test (~20%)** | Node Test Runner / Vitest + Supertest + PostgreSQL 17.11<br>Pytest (`-m integration`) + PostgreSQL 17.11 | Kiểm thử chuỗi HTTP → Middleware/RBAC → Service → PostgreSQL 17 thật (`wings_integration_test`). |
| **API / System Test** | Postman và Newman | Chạy tự động 228 requests (`2xx`, `4xx`, `5xx`) qua API Gateway trên môi trường Staging (`tests/api/`). |
| **UI / E2E Test (~10%)** | Selenium (Page Object Model) | Kiểm thử 6 luồng E2E cốt lõi (`E2E-01` → `E2E-06`) trên trình duyệt thật tại `http://localhost:5173` (`tests/e2e/`). |
| **Performance Test** | Apache JMeter 5.6.3 | Đo tải Load/Stress (`20 → 50 → 100 VUs`), Throughput (RPS), Latency (`Avg/Max/P95`) và tỷ lệ lỗi API trên Staging (`tests/performance/`). |

### 5. Môi trường kiểm thử

| STT | Môi trường | Cụ thể |
| :---: | :--- | :--- |
| 1 | **Database** | Docker `postgres:17.11` container `wings-pg-staging` (`127.0.0.1:5434`, DB `wings_staging`), khởi tạo/reset qua `backend/scripts/initializeStagingDatabase.js`. |
| 2 | **Services (Staging Local — `start-staging.bat`)** | Platform API (`:8000`), AI Inference Service (`:8001`), User Service (`:5001`), Post Service (`:5002`), Moderation Service (`:5003`), Notification Service (`:5004`), API Gateway (`:5000`), Frontend Vite (`:5173`). |
| 3 | **Môi trường CI/CD (GitHub Actions)** | Ubuntu Latest, Node.js 20, Python 3.11, Docker service `postgres:17.11` (`wings_integration_test`). |

### 6. Tiêu chí bắt đầu (Entry Criteria) và Pass/Fail (Exit Criteria)
- **Entry Criteria (Tiêu chí bắt đầu):**
  - Code đã vượt qua pre-flight check kiến trúc 3 lớp (`routes / controllers / repositories`).
  - Môi trường Staging (`start-staging.bat`) hoặc PostgreSQL 17 CI hoạt động ổn định, schema & seed đã được nạp sạch.
- **Pass / Exit Criteria (Tiêu chí hoàn thành):**
  - **Unit Test:** Pass 100%. Code Coverage > 90%.
  - **Integration Test:** Pass 100% các suite `api-*.integration.test.js`, `http-postgres-chain.integration.test.js`, `pytest -m integration` (Coverage >= 90%).
  - **API Test (Postman/Newman):** Pass 100% (`228/228` requests) với môi trường `tests/api/WINGS_Local.postman_environment.json`.
  - **UI / E2E Test (Selenium):** Pass 100% 6 luồng E2E cốt lõi (`E2E-01` → `E2E-06`), có HTML report và ảnh chụp màn hình minh chứng.
  - **Performance Test (JMeter):** Tỷ lệ lỗi < 1%, thời gian phản hồi đạt ngưỡng chấp nhận dưới tải mục tiêu (`20 → 50 → 100 VUs`).
  - **Defect:** Không còn lỗi mức độ `Critical` hoặc `High` ở trạng thái mở (`Open`).

### 7. Tiêu chí tạm dừng & tiếp tục (Suspension / Resumption Criteria)
- **Tiêu chí tạm dừng (Suspension):**
  - Môi trường Staging (`start-staging.bat`, Docker PostgreSQL `:5434`, hoặc API Gateway `:5000`) gặp sự cố ngừng hoạt động.
  - Tỷ lệ test case bị `Blocked` > 30% hoặc phát sinh lỗi `Blocker` khiến không thể đăng nhập / khởi chạy ứng dụng.
- **Tiêu chí tiếp tục (Resumption):**
  - Đã khắc phục lỗi hạ tầng/blocker, reset sạch Staging DB (`node scripts/initializeStagingDatabase.js --reset`) và xác nhận Smoke Test `GET /api/health` trả `200 OK` cho toàn bộ 8 services.

### 8. Phân tích rủi ro sản phẩm & Phương án ứng phó (Risks & Contingencies)

| Mã rủi ro | Mức độ | Mô tả rủi ro | Phương án kiểm thử & ứng phó |
| :---: | :---: | :--- | :--- |
| **R1** | Cao | AI Moderation bỏ sót nội dung độc hại hoặc lộ ảnh Story/Post đang bị giữ chờ kiểm duyệt ra cho bạn bè thấy | Phủ dày Unit + PG17 Integration + E2E (`E2E-02`, `E2E-06`), xác nhận đóng `BUG-009`. |
| **R2** | Cao | Lỗi phân quyền Auth/RBAC (user thường gọi API Admin, xem bài `Private/Friends-only` trái phép, hiện nút Cài đặt trên trang người khác) | Bắt buộc có ca kiểm thử tiêu cực `401/403` cho cả 9 phân hệ trong Postman & Integration; xác nhận đóng `BUG-001`, `BUG-014`, `BUG-016`, `BUG-017`. |
| **R3** | Cao | Nghẽn cổ chai CPU/độ trễ tăng cao dưới tải đồng thời tại `Login (bcrypt)` và `AI Service (:8001)` | Đo tải thực tế bằng JMeter (KB1, KB2, KB3: `20 → 50 → 100 VUs`) để đánh giá `Avg`, `Max`, `Throughput` và đề xuất tối ưu. |
| **R4** | Trung bình | Dữ liệu test bị trùng hoặc tài khoản seed bị tụt Trust Score / cooldown giữa các lần chạy E2E & API | Tự động hóa reset Staging DB (`--reset`), sinh dữ liệu unique theo timestamp, và fixture hygiene reset trong `tests/e2e/conftest.py`. |
| **R5** | Trung bình | Lệch hành vi giữa máy các thành viên và môi trường CI/CD | Chuẩn hóa Docker `postgres:17.11` (`docker-compose.dev-db.yml`), `start-staging.bat`, `run-e2e.bat/.sh`, và chạy CI tự động trên GitHub Actions. |

### 9. Phân công vai trò (Responsibilities) & Lịch trình (Schedule)

**Phân công nhóm:**

| STT | Họ và tên | MSSV | Vai trò kiểm thử | Hạng mục phụ trách chính |
| :---: | :--- | :--- | :--- | :--- |
| 1 | Võ Thiện Linh | `6451071041` | Nhóm trưởng / Test Lead, Unit-IT & API | Test Plan, RTM, Unit Test & Integration PG17, chủ trì API Test (Postman/Newman 228 req), CI/CD; cùng nhóm rà soát API cần test |
| 2 | Nguyễn Quốc Việt | `6451071084` | Performance / Unit Test | Performance Test (JMeter `KB1–KB3`), viết Unit Test nhỏ, phối hợp rà soát API cần test & hỗ trợ fix bug |
| 3 | Bùi Minh Trọng | `6451071081` | Automation UI (E2E) / Unit Test | Automation E2E Selenium (`E2E-01` → `E2E-06`), viết Unit Test nhỏ, phối hợp rà soát API cần test & hỗ trợ fix bug |
| 4 | Phạm Công Đức | `6451071021` | Manual QA / Performance & Unit Test | Test tay tìm 25 bug tồn đọng, Performance Test (JMeter), viết Unit Test nhỏ & phối hợp rà soát API cần test |
| 5 | Hoàng Thành Đạt | `6451071016` | Automation UI (E2E) / Unit Test | Automation E2E Selenium (`E2E-01` → `E2E-06`), viết Unit Test nhỏ, phối hợp rà soát API cần test & hỗ trợ fix bug |

**Lịch trình thực hiện (theo 6 giai đoạn STLC):**

| Giai đoạn STLC | Nội dung thực hiện | Thời gian dự kiến |
| :--- | :--- | :--- |
| GĐ 1–2: Phân tích & Lập kế hoạch | Phân tích 9 phân hệ, lập Test Plan (IEEE 829) & khởi tạo RTM | Tuần 1–2 |
| GĐ 3–4: Thiết kế & Dựng môi trường | Thiết kế Test Case (Hộp đen/trắng, Excel/Jira), dựng Staging Docker PG17 & CI/CD | Tuần 3–4 |
| GĐ 5: Thực thi kiểm thử & Fix Bug | Chạy Unit (705 ca), PG17 Integration (87 ca), API Newman (228 req), E2E Selenium (6 luồng), Performance JMeter (10.372 req) & Re-test 25/25 Bugs | Tuần 5–10 |
| GĐ 6: Đóng chu trình & Bảo vệ | Lập Test Summary Report, tổng hợp bằng chứng & Demo bảo vệ | Tuần 11–12 |

### 10. Sản phẩm bàn giao (Test Deliverables)
- Test Plan (IEEE 829 rút gọn) & Ma trận truy vết RTM (`docs/testing/TEST_PLAN_AND_RTM.md`).
- File Excel quản lý Test Case (253 TCs) & Bug Report (25/25 bugs Closed): `docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx` + Board Jira.
- Báo cáo Coverage HTML/Terminal (Vitest, Pytest — tất cả >= 90%).
- Bộ kịch bản & kết quả chạy API Newman (`tests/api/` — 228 requests: 214 Pass + 14 Follow & Video mới).
- Bộ script E2E Selenium POM + HTML Report + Screenshots (`tests/e2e/`).
- Bộ kịch bản & báo cáo Performance Test JMeter (`tests/performance/wings_performance_all_in_one.jmx`).
- Báo cáo tổng kết kiểm thử (`Test Summary Report`).

---

## II. MA TRẬN TRUY VẾT YÊU CẦU (RTM)

**Tổng quan số lượng đã kiểm chứng thực tế trong repo:**
- **Unit Test:** **705 ca** *(Frontend Vitest: 278 ca [286 test cases runtime] + Backend Node.js Vitest: 375 ca + Gateway: 5 ca + Python Pytest `-m unit`: 47 ca — Coverage >= 90%)*.
- **Integration Test (PostgreSQL 17.11):** **87 ca** *(Backend Node.js PG17: 40 ca / 13 file + Python Pytest `-m integration`: 47 ca — Coverage >= 90%)*.
- **API Test (Postman/Newman):** **228 requests** chia đều cho 9 phân hệ (`214` Pass + `14` Follow & Quét Video AI mới chờ chạy Newman trên Staging).
- **Manual Bug Regression:** **25/25 lỗi** từ kiểm thử thủ công đã sửa và kiểm chứng lại (`100% Closed / Pass`).
- **E2E UI (Selenium POM):** **6 luồng cốt lõi** (`E2E-01` → `E2E-06` — `100% Pass`).
- **Performance Test (JMeter):** **3 kịch bản / 5 stage** (`10.372` requests, `0.00%` error, đạt `82.14 req/s` ở 100 VUs — `PASS`).

| Req ID | Phân hệ & Yêu cầu chính | Unit Test (Đã có — 705 ca) | Integration Test — PG17 (Đã có — 87 ca) | API Test — Newman (228 req) | E2E UI — Selenium (6 luồng) | Performance — JMeter (3 kịch bản) | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **REQ-01** | **Auth & Account:** Đăng ký, OTP, Login JWT, Reset Password, Profile, Settings, Sanction/Ban | • `backend/tests/test_auth_service_unit.py`<br>• `backend/tests/test_security_and_email_unit.py`<br>• `backend/tests/test_settings_service_unit.py`<br>• `backend/tests/unit/user-repository-and-controller.unit.test.js`<br>• `backend/tests/unit/profile-validation.unit.test.js`<br>• `backend/tests/auth-middleware.test.js`, `auth-jwt-rejection-reason.test.js`, `rbac.test.js`, `user-sanctions.test.js`, `user-verification.test.js`<br>• `frontend/tests/profile-validation.test.js`, `rbac.test.js`, `user-settings-integration.test.js` | • `backend/tests/test_auth_api_integration.py`<br>• `backend/tests/test_auth_account_integration.py`<br>• `backend/tests/test_config_security_email_integration.py`<br>• `backend/tests/test_settings_and_search_integration.py`<br>• `backend/tests/api-auth-account.integration.test.js`<br>• `backend/tests/http-postgres-chain.integration.test.js` | **41 requests** (`1. Auth & Account`: Register, OTP, Login, Me, Reset Password, Settings, Profile, Sanction, `4xx`) + **8 Bug Fixes** (`BUG-007, 010–016`) | `E2E-01`: Đăng nhập / Đăng ký OTP / Sai mật khẩu (`test_e2e_01_auth.py`) — **PASS** | `KB1/KB2`: Login Load (`20–30 VUs`, `Avg 314–368ms`, `0% err`) — **PASS** | **ALL PASS** |
| **REQ-02** | **Friends & Search:** Kết bạn, Friend Request Privacy, Gợi ý bạn bè, **Follow/Unfollow**, Tìm kiếm User/Post | • `backend/tests/test_friend_service_unit.py`<br>• `backend/tests/test_moderation_and_search_routes_unit.py`<br>• `backend/tests/privacy-mask.test.js`<br>• `frontend/tests/search-posts.test.js`, `reaction-friendship.test.js`, `follow-service.test.js` | • `backend/tests/test_friends_api_integration.py`<br>• `backend/tests/test_friend_request_privacy.py`<br>• `backend/tests/test_friend_search_integration.py`<br>• `backend/tests/api-friend-search.integration.test.js` | **21 requests** (`2. Friends & Search`: Kết bạn, Privacy, Search + **7 req Follow/Unfollow**) + **4 Bug Fixes** (`BUG-005, 008, 017, 018`) | *(Phủ gián tiếp qua tương tác bạn bè trong E2E-04/05)* | `KB1/KB3`: Search Load & Stress (`20→50→100 VUs`, `82.14 req/s`, `Avg 17ms`, `0% err`) — **PASS** | Unit + Int: **PASS**<br>API: `14/21` Pass, `7` Follow mới |
| **REQ-03** | **Posts & Hashtags:** Tạo/Sửa/Xóa bài, **Video Post & Quét Video AI**, Comment theo cấp, Reaction, Saved Posts, Hashtag & Privacy | • `backend/tests/unit/post-service.unit.test.js`<br>• `backend/tests/unit/post-and-reaction-repositories.unit.test.js`<br>• `backend/tests/post-create.test.js`, `post-video.test.js`, `post-edit.test.js`, `post-delete.test.js`, `saved-posts.test.js`<br>• `backend/tests/comment-create-outcomes.test.js`, `commentReactions.test.js`, `commentThreadingOrder.test.js`<br>• `backend/tests/hashtag-*.test.js`, `post-privacy-*.test.js`, `reaction-*.test.js`<br>• `frontend/tests/components/EditPostModal.test.jsx`, `DeletePostModal.test.jsx`, `post-action-logic.test.js`, `post-privacy.test.js`, `hashtag-*.test.js`, `reaction-logic.test.js` | • `backend/tests/api-posts.integration.test.js`<br>• `backend/tests/api-comment-and-sanction-flow.integration.test.js` | **28 requests** (`3. Posts & Hashtags`: CRUD Post, Comments, Reactions, Save, Hashtag, Trending + **4 req Video Post Moderation**) + **7 Bug Fixes** (`BUG-001, 004, 020–024`) | `E2E-02`: Đăng bài + Kiểm duyệt AI + Bình luận + Cảm xúc (`test_e2e_02_post_ai_moderation.py`) — **PASS** | `KB1/KB2`: Newsfeed Read (`Avg 18ms`) + Create Post (`212ms`) & Comment (`225ms`, `0% err`) — **PASS** | Unit + Int: **PASS**<br>API: `24/28` Pass, `4` Video mới |
| **REQ-04** | **Community Groups:** Tạo nhóm, Duyệt thành viên & bài viết, Role Owner/Mod/Member | • `backend/tests/unit/community-groups-service.unit.test.js`<br>• `backend/tests/unit/community-groups-repository.unit.test.js`<br>• `backend/tests/community-groups-service.test.js`<br>• `frontend/tests/components/CreateGroupModal.test.jsx`, `group-home-feed.test.js`, `group-post-composer.test.js`, `group-post-reactions.test.js` | • `backend/tests/api-groups.integration.test.js`<br>• `backend/tests/http-postgres-chain.integration.test.js` | **42 requests** (`4. Community Groups`: Create, Join/Approve, Group Posts, Roles, Settings, Leave, `400/403/404`) | `E2E-03`: Tạo & duyệt thành viên / bài viết trong Group (`test_e2e_03_community_group.py`) — **PASS** | — | **ALL PASS** |
| **REQ-05** | **Stories:** Đăng Story ảnh/**video**/âm thanh, Xem Story, Xóa Story, Reaction/Share | • `backend/tests/unit/story-service.unit.test.js`<br>• `backend/tests/unit/story-repository.unit.test.js`<br>• `backend/tests/stories-feature.test.js`, `story-video.test.js`<br>• `frontend/tests/creation-flow-logic.test.js`, `creation-flow-sync.test.js`, `face-filter-logic.test.js` | • `backend/tests/api-stories.integration.test.js` | **13 requests** (`5. Stories`: Create text/media/**video story**, Feed, View, Reactions, Delete, `400/403/404`) + **3 Bug Fixes** (`BUG-002, 003, 019`) | `E2E-05`: Đăng / xem Story & thả cảm xúc (`test_e2e_05_story_and_notification.py`) — **PASS** | — | Unit + Int: **PASS**<br>API: `11/13` Pass, `2` Video mới |
| **REQ-06** | **Messages & Chat Groups:** Chat 1-1, Thu hồi tin nhắn, Group Chat, Presence, Báo cáo tin nhắn, Call Signaling | • `backend/tests/test_message_service_unit.py`<br>• `backend/tests/test_message_service.py`<br>• `backend/tests/test_group_chat.py`<br>• `backend/tests/test_call_signaling.py`<br>• `backend/tests/secure-message-reporting.test.js`<br>• `frontend/tests/chat-time-dividers.test.js`, `message-media-and-links.test.js`, `message-recall-and-block.test.js`, `group-chat-logic.test.js`, `group-video-call.test.js`, `call-*.test.js`, `secureMessageReporting.test.js` | • `backend/tests/test_messages_api_integration.py` | **29 requests** (`6. Messages & Chat Groups`: 1-1 DM, Recall, Group Chat CRUD, Report, Call, `400/403`) + **2 Bug Fixes** (`BUG-006, 025`) | `E2E-04`: Nhắn tin 1-1 hai chiều & thu hồi tin nhắn (`test_e2e_04_direct_message_recall.py`) — **PASS** | — | **ALL PASS** |
| **REQ-07** | **Livestreams:** Tạo/Kết thúc phiên live, Xem danh sách, Kiểm duyệt comment & khung hình live | • `backend/tests/test_livestream_service_unit.py`<br>• `backend/tests/test_livestream_moderation.py` | • `backend/tests/test_livestream_api_integration.py` | **13 requests** (`7. Livestreams`: Start, List, Get, Comment, Moderate Frame, End/Terminate, `400/403`) | — | — | **ALL PASS** |
| **REQ-08** | **Moderation & Admin:** Kiểm duyệt AI ảnh/**video**/text, Image/Video Hold & Review, Report & Appeal, Trust Score, Export | • `backend/tests/unit/moderation-clients-and-helpers.unit.test.js`<br>• `backend/tests/unit/report-and-admin-moderation.unit.test.js`<br>• `backend/tests/unit/appeal-repository.unit.test.js`<br>• `backend/tests/unit/trust-score-service.unit.test.js`<br>• `backend/tests/test_image_moderation_policy.py`<br>• `backend/tests/image-*.test.js`, `moderation-rules.test.js`, `report-*.test.js`, `appeal-*.test.js`, `trust-score-service.test.js`, `remoderate-and-nudge.test.js`<br>• `frontend/tests/image-moderation-*.test.js`, `moderation-notice.test.js`, `raw-status-chip-hidden-for-image-review.test.js` | • `backend/tests/test_moderation_and_ai_integration.py`<br>• `backend/tests/api-report-and-appeal-flow.integration.test.js`<br>• `backend/tests/api-trust-history.integration.test.js`<br>• `backend/tests/real-db-moderation.test.js`<br>• `backend/tests/real-db-trust-score.integration.test.js`<br>• `backend/tests/trust-penalty-integration.test.js` | **29 requests** (`8. Moderation & Admin`: Moderate text/image, Upload Image/Video `400`, Queue, Decide, Report, Appeal, Trust Score, Export, `403/404/409/422`) + **1 Bug Fix** (`BUG-009`) | `E2E-06`: User gửi Report/Appeal & Admin xử lý trên ModeratorView (`test_e2e_06_report_appeal_admin.py`) — **PASS** | `KB2`: AI Moderation kiểm duyệt bài/bình luận đồng thời (`0% err`) — **PASS** | Unit + Int: **PASS**<br>API: `28/29` Pass, `1` Video mới |
| **REQ-09** | **Notifications, Upload & Gateway:** Thông báo, SSE Realtime, Upload Cleanup, Gateway Routing & Health | • `backend/tests/unit/notification-and-content-controllers.unit.test.js`<br>• `backend/tests/unit/service-routers.unit.test.js`<br>• `backend/tests/cloudinary-cleanup-ticket.test.js`, `realtime-*.test.js`, `postgres-realtime-bridge.test.js`, `http-routes-and-auth-middleware.test.js`<br>• `gateway/tests/hashtags-routing.test.js`<br>• `frontend/tests/notification-*.test.js`, `realtime-feed*.test.js`, `notice-logic.test.js` | • `backend/tests/api-notifications.integration.test.js` | **12 requests** (`9. Notifications & Health`: Notifications CRUD, Upload cleanup + replay guard, Health & `404/500`) | `E2E-05`: Nhận Notification realtime trên UI (`test_e2e_05_story_and_notification.py`) — **PASS** | `KB1`: `GET /api/notifications` (`30 VUs`, `Avg 7ms`, `0% err`) & `KB3`: Gateway Stress (`100 VUs`, `82.14 req/s`) — **PASS** | **ALL PASS** |
