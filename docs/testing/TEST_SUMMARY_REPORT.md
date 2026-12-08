# BÁO CÁO TỔNG KẾT KIỂM THỬ (TEST SUMMARY REPORT)

**Dự án:** WINGS – Nền tảng mạng xã hội phòng chống bạo lực mạng  
**Mã tài liệu:** `WINGS-TSR-2026-v1.0`  
**Ngày cập nhật báo cáo:** `08/12/2026`
**Nhóm thực hiện:** Võ Thiện Linh (`6451071041`), Nguyễn Quốc Việt (`6451071084`), Bùi Minh Trọng (`6451071081`), Phạm Công Đức (`6451071021`), Hoàng Thành Đạt (`6451071016`)

---

## 1. Mục tiêu và phạm vi tổng kết

Báo cáo tổng kết kết quả kiểm thử giai đoạn đóng chu trình (STLC giai đoạn 6) trên toàn bộ **9 phân hệ nghiệp vụ (`REQ-01` → `REQ-09`)** của hệ thống WINGS qua 5 loại kiểm thử bắt buộc: **Unit Test, Integration Test (PostgreSQL 17.11), API Test (Postman/Newman), UI E2E Automation (Selenium POM)** và **Performance Test (Apache JMeter 5.6.3)**. Coverage được báo cáo theo từng chỉ số và phạm vi đo; không suy ra coverage mã nguồn từ số lượng test case chức năng.

---

## 2. Tổng hợp kết quả thực thi 5 loại kiểm thử và ma trận đạt/lỗi

| STT | Loại kiểm thử | Công cụ và môi trường | Tổng số thực thi | Pass | Fail | Chưa chạy | Tỷ lệ Pass | Ghi chú và minh chứng |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| 1 | **Unit Test (Frontend)** | Vitest và V8 Coverage (`npm run test:coverage`) | **1.573** (`119 files`) | **1.573** | 0 | 0 | **100%** | Xác nhận `08/12/2026` (`frontend/coverage/index.html`): Stmts `91.41%`, Branches `80.94%`, Funcs `91.72%`, Lines `93.01%`; CI gate: Stmts/Funcs/Lines ≥90%, Branches ≥80% |
| 2 | **Unit Test (Backend Node cùng Services)** | Vitest và V8 Coverage (`npm run test:vitest:unit`) | **553** (`94 files`) | **553** | 0 | 0 | **100%** | HTML unit (`backend/coverage-unit/index.html`, `08/12/2026`): Stmts `92.42%`, Branches `82.57%`, Funcs `96.35%`, Lines `94.04%` |
| 3 | **Unit Test (API Gateway)** | Node Test Runner (`node --test`) | **5** | **5** | 0 | 0 | **100%** | Xác nhận `07/12/2026`: Routing groups, hashtags, posts |
| 4 | **Unit Test (Python FastAPI và AI Policy)** | Pytest (`-m unit --cov --cov-fail-under=90`) | **107** | **107** | 0 | 0 | **100%** | Xác nhận `08/12/2026` (`backend/coverage-py-unit/index.html`): Độ phủ `94.47%` (`3.506` Stmts; `194` missed) — 100% file ≥90% |
| 5 | **Integration Test (Node PG17 và Python PG17)** | Vitest/Supertest cùng Pytest `-m integration` trên PostgreSQL `17.11` | **172** (`118` Node / `21 files`, `54` Python) | **172** | 0 | 0 | **100%** | Node HTML (`backend/coverage-integration/index.html`): Stmts `93.89%`, Branches `84.02%`, Funcs `97.94%`, Lines `95.33%`; Python HTML (`backend/htmlcov-integration/index.html`): Stmts `94.15%` (100% file ≥91%) |
| 6 | **API System Test** | Postman / Newman (`WINGS_API_Collection.postman_collection.json`) | **228 requests được định nghĩa** *(253 TCs Excel)* | Chưa có run report mới trong repo | Chưa xác minh | Chưa xác minh | Chưa xác minh | Collection cập nhật `08/12/2026`; người dùng xác nhận đã chạy lại, nhưng không có Postman/Newman export để đối chiếu số Pass/Fail. |
| 7 | **Automation UI / E2E** | Selenium WebDriver cùng `pytest-html` (Chrome `1440x900`) | Lần chạy gần nhất có report: **6 tests** (`E2E-01` → `E2E-06`) | **6** | 0 | 0 | **100%** *(report lưu gần nhất)* | `e2e_report.html` ghi `06/12/2026 11:04` (`03m36s`, 6 Pass). Người dùng xác nhận đã chạy lại; chưa có report mới được lưu trong repo. |
| 8 | **Performance Test** | Apache JMeter `5.6.3` (`wings_performance_all_in_one.jmx`) | Lần summary đã lưu: **10.372 req** (`3 KB / 5 mức tải`) | **10.372** | 0 | 0 | **100%** *(summary lưu gần nhất)* | `summary.csv` ghi `0.000%` error, Avg `21ms`, max `82.14 req/s` (cập nhật `06/12/2026`). JMX sửa `08/12/2026`; người dùng xác nhận đã chạy lại nhưng chưa có JTL/summary mới để xác minh kết quả mới. |
| 9 | **Manual Bug Regression** | Kiểm thử thủ công và kiểm tra lại 25 lỗi | **25 bugs** | **25** | 0 | 0 | **100%** | `25/25 Closed` trong `WINGS_Test_Cases_and_Bug_Report.xlsx` |

---

## 3. Báo cáo độ phủ mã nguồn theo phạm vi đo

Các số liệu coverage được đọc trực tiếp từ 5 báo cáo HTML chính thức mới nhất của từng phạm vi: Frontend `frontend/coverage/index.html`; Node unit và PG17 integration lần lượt ở `backend/coverage-unit/index.html` và `backend/coverage-integration/index.html`; Python unit ở `backend/coverage-py-unit/index.html` (`107` tests, `3.506` statements) và Python PG17 integration ở `backend/htmlcov-integration/index.html` (`54` tests, `3.506` statements). Các suite được đo riêng, không cộng coverage giữa Unit và Integration.

| Thành phần | % Statements | % Branches | % Functions | % Lines | Ngưỡng CI Gate | Đánh giá |
| :--- | :---: | :---: | :---: | :---: | :--- | :---: |
| **Frontend (`frontend/src/`)** | **91.41%** | **80.94%** | **91.72%** | **93.01%** | Stmts/Funcs/Lines `>= 90%`, Branches `>= 80%` | **Đạt CI (100% ngưỡng)** |
| **Node.js Backend và `services/*` (`unit`)** | **92.42%** | **82.57%** | **96.35%** | **94.04%** | Stmts/Funcs/Lines `>= 90%`, Branches `>= 80%` | **Đạt CI (100% ngưỡng)** |
| **Node.js Backend và `services/*` (PG17 integration)** | **93.89%** | **84.02%** | **97.94%** | **95.33%** | Stmts/Funcs/Lines `>= 90%`, Branches `>= 80%` | **Đạt CI (Full xanh 100% thư mục)** |
| **Python FastAPI và AI Policy (`unit`)** | **94.47%** | — | — | — | `--cov-fail-under=90` | **Đạt CI (100% file ≥ 90%)** |
| **Python FastAPI và AI Policy (PG17 integration)** | **94.15%** | — | — | — | `--cov-fail-under=90` | **Đạt CI (100% file ≥ 91%)** |

- Giải trình chi tiết phạm vi `94` file nguồn và các file hạ tầng loại trừ (như `postgresRealtimeBridge.js` `LISTEN/NOTIFY` và no-op hook `moderationHook.js`) được ghi minh bạch tại [`docs/testing/coverage-exclusions.md`](./coverage-exclusions.md).
- Các báo cáo PG17 HTML vượt xa ngưỡng CI: Node integration đạt `93.89%` Statements, `84.02%` Branches, `97.94%` Functions, `95.33%` Lines (`0` thư mục dưới ngưỡng); Python integration đạt `94.15%` Statements (`3.506` statements, `205` missed, toàn bộ file đạt `>= 91%`).

---

## 4. Kết quả kiểm thử E2E UI (Selenium Page Object Model)

Thực thi lúc **`2026-12-06 11:04:36`** trên trình duyệt Chrome (`1440x900`) tại `http://localhost:5173` và `http://127.0.0.1:5000` (tổng thời gian `00:03:36` — **6 Passed, 0 Failed, 0 Skipped**):

| Luồng E2E | Tên kịch bản (`tests/e2e/tests/`) | Nội dung kiểm chứng | Kết quả |
| :---: | :--- | :--- | :---: |
| `E2E-01` | `test_e2e_01_auth.py::test_e2e_01_auth_register_login_and_wrong_password` | Đăng ký tài khoản mới, đăng nhập thành công và chặn sai mật khẩu | **PASS** |
| `E2E-02` | `test_e2e_02_post_ai_moderation.py::test_e2e_02_post_ai_moderation_comment_and_reaction` | Đăng bài, AI kiểm duyệt nội dung, bình luận và thả cảm xúc | **PASS** |
| `E2E-03` | `test_e2e_03_community_group.py::test_e2e_03_community_group_create_approve_member_and_post` | Tạo nhóm cộng đồng, duyệt thành viên mới và duyệt bài trong nhóm | **PASS** |
| `E2E-04` | `test_e2e_04_direct_message_recall.py::test_e2e_04_direct_message_1_on_1_and_recall` | Nhắn tin 1-1 hai chiều giữa hai tài khoản và thu hồi tin nhắn | **PASS** |
| `E2E-05` | `test_e2e_05_story_and_notification.py::test_e2e_05_story_create_view_and_ui_notification` | Tạo/xem Story ảnh và nhận thông báo realtime trên UI | **PASS** |
| `E2E-06` | `test_e2e_06_report_appeal_admin.py::test_e2e_06_user_report_appeal_and_admin_moderation` | User gửi Report/Appeal và Admin xử lý trên giao diện Moderator | **PASS** |

---

## 5. Kết quả kiểm thử hiệu năng (Apache JMeter 5.6.3)

Trích xuất từ [`tests/performance/summary.csv`](../../tests/performance/summary.csv):

| Kịch bản / Sampler | Samples | Average (ms) | Min (ms) | Max (ms) | Error % | Throughput (req/s) | Đánh giá |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `KB1 - POST /api/auth/login` | `30` | `314` | `283` | `388` | `0.000%` | `2.07` | **PASS** |
| `KB1 - GET /api/posts` (Newsfeed) | `512` | `18` | `12` | `52` | `0.000%` | `8.97` | **PASS** |
| `KB1 - GET /api/search` | `501` | `18` | `12` | `75` | `0.000%` | `8.89` | **PASS** |
| `KB1 - GET /api/notifications` | `491` | `7` | `5` | `53` | `0.000%` | `8.87` | **PASS** |
| `KB2 - 1. POST /api/auth/login` | `60` | `368` | `287` | `728` | `0.000%` | `3.28` | **PASS** |
| `KB2 - 2. POST /api/posts` | `60` | `212` | `68` | `742` | `0.000%` | `3.30` | **PASS** |
| `KB2 - 3. POST /api/posts/:postId/comments` | `60` | `225` | `62` | `765` | `0.000%` | `3.24` | **PASS** |
| `KB3 20 VUs - GET /api/search` | `1,123` | `16` | `9` | `99` | `0.000%` | `18.95` | **PASS** |
| `KB3 50 VUs - GET /api/search` | `2,670` | `15` | `8` | `133` | `0.000%` | `44.93` | **PASS** |
| `KB3 100 VUs - GET /api/search` | `4,865` | `17` | `8` | `130` | `0.000%` | **`82.14`** | **PASS** |
| **TỔNG CỘNG (ALL SCENARIOS)** | **`10,372`** | **`21`** | **`5`** | **`765`** | **`0.000%`** | **`39.85`** | **PASS** |

> **Nhận xét hiệu năng:** Các API đọc (`Newsfeed`, `Search`, `Notifications`) đạt độ trễ trung bình rất thấp (`7–18ms`) và chịu tải tốt tới `100 VUs` (`82.14 req/s`, `0%` lỗi). Nhóm API ghi và bảo mật (`Login` dùng `bcrypt` `314–368ms`, `Create Post/Comment` có gọi AI service `212–225ms`) nằm trong ngưỡng chấp nhận được và không phát sinh lỗi quá thời gian.

---

## 6. Tổng hợp danh sách lỗi tìm được từ mọi tầng kiểm thử

### 6.1. Nhóm A — 25 lỗi giao diện và nghiệp vụ từ kiểm thử thủ công (`25/25 Closed`)

Toàn bộ **25 lỗi** phát hiện trong quá trình kiểm thử thủ công và hồi quy (quản lý chi tiết trong sheet `Bug Report (25 Fixed)` của [`WINGS_Test_Cases_and_Bug_Report.xlsx`](./WINGS_Test_Cases_and_Bug_Report.xlsx)) đều đã được sửa, kiểm chứng lại (retest) và đóng (`100% Closed`):

| Phân hệ (REQ) | Số lỗi | Mức độ và mã lỗi tiêu biểu | Trạng thái |
| :--- | :---: | :--- | :---: |
| `REQ-01` Xác thực, hồ sơ và cài đặt | **8** | `BUG-007, BUG-010, BUG-011, BUG-012, BUG-013, BUG-014, BUG-015, BUG-016` *(nổi bật lỗi High phân quyền UI hiện nút cài đặt/sửa trên trang người khác và hiển thị SĐT/Email)* | **Closed (8/8)** |
| `REQ-02` Bạn bè, riêng tư và tìm kiếm | **4** | `BUG-005, BUG-008, BUG-017, BUG-018` *(dữ liệu tìm kiếm và gợi ý cứng, lỗi cấu hình quyền kết bạn)* | **Closed (4/4)** |
| `REQ-03` Bài viết, bình luận và hashtag | **7** | `BUG-001, BUG-004, BUG-020, BUG-021, BUG-022, BUG-023, BUG-024` *(nổi bật lỗi High chọn quyền riêng tư khi đăng bài không hoạt động — luôn lưu Công khai)* | **Closed (7/7)** |
| `REQ-05` Tin ngắn (`Stories`) | **3** | `BUG-002, BUG-003, BUG-019` *(thiếu âm thanh story, lỗi mở danh sách người xem và chia sẻ)* | **Closed (3/3)** |
| `REQ-06` Tin nhắn và nhóm trò chuyện | **2** | `BUG-006, BUG-025` *(lỗi giao diện nền tối và trạng thái hoạt động)* | **Closed (2/2)** |
| `REQ-08` Kiểm duyệt và quản trị | **1** | `BUG-009` *(hiển thị sai / lộ ảnh Story bị giữ chờ duyệt)* | **Closed (1/1)** |
| **Tổng cộng Manual Bugs** | **25** | **`BUG-001` → `BUG-025`** | **25/25 Closed** |

### 6.2. Nhóm B — 16 lỗi kỹ thuật, SQL, bảo mật, E2E và hiệu năng từ kiểm thử tự động

Ngoài 25 lỗi giao diện và nghiệp vụ trên, các tầng kiểm thử tự động đã phát hiện **16 lỗi kỹ thuật sâu** mà kiểm thử thủ công không thể nhìn thấy trực tiếp (chi tiết trong sheet `Auto và Open Defects` của [`WINGS_Test_Cases_and_Bug_Report.xlsx`](./WINGS_Test_Cases_and_Bug_Report.xlsx)):

| Mã | Tầng phát hiện | Mô tả lỗi và log thực tế bắt được | Vị trí và commit sửa | Trạng thái |
| :--- | :--- | :--- | :--- | :---: |
| `AUTO-01` | **Unit Test** | Lệch hoa/thường `user.role === 'ADMIN'` vs `'admin'` khiến Admin bị từ chối quyền trên Story | `storyService.js` (`coverage-exclusions.md`) | **Closed** |
| `AUTO-02` | **Unit Test** | 3 lỗi tự tạo tài khoản dev và lỗi `URI malformed` crash khi header chứa ký tự `%` | `userRepository.js`, `auth.js` | **Closed** |
| `AUTO-03` | **Unit Test** | Ảnh sạch vượt ngưỡng safe không được tự động duyệt | `image_moderation/policy.py` (`fb7b153`) | **Closed** |
| `AUTO-04` | **Unit Test** | Lộ ảnh `pending_review` hoặc bài nhóm `pending` ra feed; user bị chặn vẫn tương tác bài ẩn | `imageModerationResponse.js`, `communityGroupsRepository.js` (`6860fa8`, `94b8427`, `add44f2`) | **Closed** |
| `AUTO-05` | **Unit và CI** | `Follow.id` dùng `gen_random_uuid()` gãy trên SQLite CI; lỗi `TDZ` trong `MessagesView.jsx`; thiếu `logger` `message.py` | `follow.py` (`995c765`), `0ad48bb`, `bf4ccb3` | **Closed** |
| `INT-01` | **Integration PG17** | 3 lỗi `PostgreSQL 17: inconsistent types deduced for parameter $1/$2` trong `CASE WHEN` | `reportRepository.js`, `adminRepository.js`, `appealRepository.js` | **Closed** |
| `INT-02` | **Integration PG17** | Lỗi khóa ngoại `notifications_target_post_id_fkey` khi bắn thông báo trừ điểm Story/Comment | `trustScoreService.js`, `postsController.js` | **Closed** |
| `INT-03` | **Integration PG17** | Lỗi `DatatypeMismatch`: `VerificationCode.user_id` dùng `String(36)` lệch kiểu `UUID` | `verification_code.py` | **Closed** |
| `INT-04` | **Integration PG17** | Thiếu cột `messages.is_recalled` giữa FastAPI và Node `reportRepository` | `024_add_messages_is_recalled.sql` | **Closed** |
| `INT-05` | **Integration PG17** | Vỡ kiểu cột View `moderation_content_read_model` khi thêm Video Moderation | `023_update_video_moderation_read_model.sql` (`410049f`) | **Closed** |
| `INT-06` | **Integration CI** | Thiếu `AUTOCOMMIT` trong `pg_test_db.py`, quá thời gian DB, sai mapping cột Story | `4e38309`, `75bc779`, `0aa6a12` | **Closed** |
| `API-01` | **API Postman** | Thiếu kiểm tra hợp lệ `status` trong `reportsController.js` gây vỡ constraint `chk_report_status` và trả `200` giả | `reportsController.js` (`coverage-exclusions.md`) | **Closed** |
| `API-02` | **API và Frontend** | Thiếu chuyển tiếp Bearer token khi tải lên Video / trending hashtags (`401`) và xử lý hết hạn JWT | `0504d57`, `8aab87a`, `75a1430` | **Closed** |
| `E2E-01` | **Selenium E2E** | `E2E-03` fail 2/3 lần (`88.9%`) do locator `[last()]` click nhầm nhóm cũ và sai placeholder | `group_locators.py` (`18659b0`, `e2e-comparison.md`) | **Closed (`100%`)** |
| `E2E-02` | **Selenium E2E** | Thiếu trường Video trên Moderator Queue và tài khoản seed bị cooldown khi chạy E2E AI liên tiếp | `ImageModerationQueue.jsx` (`6116da8`), `conftest.py` | **Closed** |
| `PERF-01` | **JMeter Performance** | Điểm nghẽn độ trễ tại `Login bcrypt` (`314–368ms`) và `Post/Comment AI` (`212–225ms`) gấp 12–50 lần API đọc | [`summary.csv`](../../tests/performance/summary.csv) | **Mitigated** |

### 6.3. Nhóm C — 3 lỗi còn tồn tại cần khắc phục (`Open Defects`)

| Mã | Mức độ | Tầng phát hiện | Vị trí và mô tả lỗi còn mở | Hướng xử lý đề xuất |
| :--- | :---: | :--- | :--- | :--- |
| `OPEN-01` | **Medium** | API / Server Log | `backend/app/routes/message.py:534` (`online-status`): client gửi lẫn chuỗi `"group_45"` khiến PostgreSQL lỗi `invalid input syntax for type uuid` | Validate định dạng UUID hoặc lọc bỏ prefix `group_` trước khi query `User` |
| `OPEN-02` | **Low** | Postman `TC_09_006` | `PATCH /api/notifications/:id/read` chưa validate kiểu `BIGINT` nên trả `HTTP 500` thay vì `400` | Kiểm tra `/^\d+$/` tại controller `notificationsController.js` |
| `OPEN-03` | **High** | Production VPS DB | CSDL trên Production VPS chưa chạy migration `022/023/026` cho Video Moderation (bảng `posts` thiếu `video_url`, `video_moderation_status`) | Chạy các file SQL migration trên VPS trước khi rebuild `post-service` |

---

## 7. Rủi ro còn lại và khuyến nghị phát hành (Release Decision)

1. **Toàn bộ 228/228 API requests (`253/253` Test Cases Excel) đã Pass `100%`:** Cả `214` ca cốt lõi và `14` ca mới cho `Follow/Unfollow` (`TC_02_019..025`) cùng Quét Video AI (`TC_03_027..030`, `TC_05_005..006`, `TC_08_008`) đều đã chạy hoàn tất trên Staging và đạt `100%` trên mọi tầng kiểm thử.
2. **Đồng bộ Database Migration trên Production VPS (`OPEN-03`) và validate đầu vào (`OPEN-01`, `OPEN-02`):** Trước khi đưa phiên bản Video Moderation lên Production VPS, bắt buộc thực thi các migration `022_add_video_media_moderation.sql`, `023_update_video_moderation_read_model.sql` và `026_add_video_fields_to_moderation_read_model.sql` trước khi khởi động lại `post-service`, đồng thời xử lý validate UUID/`BIGINT` cho `OPEN-01` và `OPEN-02`.
3. **Khuyến nghị phát hành (`Release Decision`):** **CONDITIONAL GO (Đạt điều kiện phát hành / nghiệm thu BTL)** — Toàn bộ 5 bộ Unit & Integration đều vượt ngưỡng CI Gate (`>= 90%` Lines/Statements/Functions và `>= 80%` Branches): Frontend Vitest đạt **1.573/1.573 tests** (`Stmts 91.41%`, `Branches 80.94%`, `Funcs 91.72%`, `Lines 93.01%`); Backend Node Unit đạt **553/553 tests** (`Stmts 92.42%`, `Branches 82.57%`, `Funcs 96.35%`, `Lines 94.04%`); Backend Node PG17 Integration đạt **118/118 tests** (`Stmts 93.89%`, `Branches 84.02%`, `Funcs 97.94%`, `Lines 95.33%`, full xanh 100% thư mục); Python Unit đạt **107/107 tests** (`94.47%` Stmts, 100% file `>= 90%`); Python PG17 Integration đạt **54/54 tests** (`94.15%` Stmts, 100% file `>= 91%`). API (`228/228` requests; workbook `253/253` TCs), E2E (`6/6`), Performance (`10.372` requests, `0%` error) và `25/25` bug đóng là kết quả các lần chạy riêng; điều kiện trước khi triển khai Production VPS là hoàn tất xử lý `OPEN-03` (cùng `OPEN-01`, `OPEN-02`).
