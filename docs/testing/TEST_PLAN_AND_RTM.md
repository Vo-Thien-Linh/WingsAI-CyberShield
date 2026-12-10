# KẾ HOẠCH KIỂM THỬ VÀ MA TRẬN TRUY VẾT YÊU CẦU

**Dự án:** WINGS – Nền tảng mạng xã hội phòng chống bạo lực mạng
**Ngày cập nhật:** `08/12/2026`
**Môi trường chuẩn:** Staging (`start-staging.bat`) và quy trình CI/CD (`.github/workflows/ci.yml`)

---

## I. KẾ HOẠCH KIỂM THỬ (TEST PLAN)

### 1. Định danh kế hoạch kiểm thử (Test Plan Identifier)
- **Mã kế hoạch:** `WINGS-TP-2026-v1.0`
- **Tài liệu tham chiếu:**
  - Kiến trúc và cơ sở dữ liệu: `database/schema.sql`, `database/migrations/`
  - Cổng kiểm định CI/CD: `.github/workflows/ci.yml`
  - Khởi chạy Staging: `start-staging.bat`, `docker-compose.dev-db.yml`
  - Bộ kiểm thử API: `tests/api/WINGS_API_Collection.postman_collection.json`, `tests/api/WINGS_Local.postman_environment.json`
  - Bộ kiểm thử E2E Selenium: `tests/e2e/` (`run-e2e.bat`, `run-e2e.sh`)
  - Bộ kiểm thử hiệu năng JMeter: `tests/performance/wings_performance_all_in_one.jmx`
  - Thiết kế test case (hộp đen và hộp trắng): [`docs/testing/TEST_DESIGN_BLACKBOX_WHITEBOX.md`](./TEST_DESIGN_BLACKBOX_WHITEBOX.md)
  - Sổ quản lý test case và danh sách lỗi (Excel / Google Sheets): [`docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx`](./WINGS_Test_Cases_and_Bug_Report.xlsx)
  - Báo cáo tổng kết kiểm thử: [`docs/testing/TEST_SUMMARY_REPORT.xlsx`](./TEST_SUMMARY_REPORT.xlsx)

### 2. Giới thiệu đề tài và mục tiêu kiểm thử
Mục tiêu của kế hoạch kiểm thử là đảm bảo toàn bộ **9 phân hệ nghiệp vụ** của mạng xã hội WINGS hoạt động đúng đặc tả chức năng, an toàn phân quyền (Auth/RBAC), ổn định khi tích hợp nhiều microservice (FastAPI, Express Services, AI Inference Service, API Gateway, React Frontend) trên cơ sở dữ liệu **PostgreSQL 17**, đạt đầy đủ các ngưỡng chất lượng trước khi bàn giao và triển khai.

### 3. Phạm vi và thành phần kiểm thử (9 phân hệ)

| Mã phân hệ | Tên phân hệ | Thành phần liên quan |
| :--- | :--- | :--- |
| **REQ-01** | Xác thực và tài khoản (`Auth`) | Đăng ký, xác thực OTP/Email, đăng nhập JWT, quên/đổi mật khẩu, hồ sơ cá nhân, cài đặt và quyền riêng tư, xử phạt/mở khóa tài khoản (`FastAPI`, `user-service`, `Frontend`) |
| **REQ-02** | Bạn bè và tìm kiếm | Gửi/chấp nhận/từ chối lời mời kết bạn, quyền riêng tư kết bạn, gợi ý bạn bè, **theo dõi/bỏ theo dõi độc lập (`Follow`)**, tìm kiếm người dùng và bài viết (`FastAPI`, `user-service`, `Frontend`) |
| **REQ-03** | Bài viết và hashtag | Tạo/sửa/xóa bài viết, đăng video và quét video AI, lưu bài viết, bình luận/trả lời theo cấp, thả cảm xúc, hashtag và xu hướng, quyền riêng tư bài viết (`post-service`, `Frontend`) |
| **REQ-04** | Nhóm cộng đồng | Tạo nhóm, duyệt thành viên và bài viết, phân quyền Owner/Moderator/Member, cài đặt nhóm, rời nhóm (`post-service`, `Frontend`) |
| **REQ-05** | Tin ngắn (`Stories`) | Đăng story ảnh/video/âm thanh, xem story, xóa story, hết hạn story, phản hồi và chia sẻ story (`post-service`, `Frontend`) |
| **REQ-06** | Tin nhắn và nhóm trò chuyện | Nhắn tin 1-1 hai chiều, thu hồi tin nhắn, chat nhóm, trạng thái hoạt động, báo cáo tin nhắn, signaling cuộc gọi (`FastAPI`, `Frontend`) |
| **REQ-07** | Phát trực tiếp (`Livestreams`) | Tạo/kết thúc phiên livestream, bình luận livestream, kiểm duyệt nội dung livestream (`FastAPI`, `Frontend`) |
| **REQ-08** | Kiểm duyệt và quản trị | Kiểm duyệt ảnh/video/text AI (`ai-service`), giữ/duyệt bài và story, điểm uy tín (`Trust Score`), khiếu nại (`Report/Appeal`), xuất báo cáo quản trị (`moderation-service`, `FastAPI`, `ai-service`, `Frontend`) |
| **REQ-09** | Thông báo, tải tệp và Gateway | Thông báo thời gian thực SSE, đánh dấu đã đọc/xóa thông báo, dọn dẹp ticket Cloudinary, định tuyến API Gateway và kiểm tra sức khỏe dịch vụ (`notification-service`, `gateway`, `Frontend`) |

**Ngoài phạm vi:** Kiểm thử xâm nhập chuyên sâu (Penetration Testing) hạ tầng cloud production, tải video/ảnh trực tiếp lên CDN Cloudinary thật trong môi trường CI (thay thế bằng cơ chế mock và dọn dẹp ticket).

### 4. Chiến lược và công cụ kiểm thử theo Testing Pyramid

| Tầng kiểm thử | Công cụ | Mục tiêu và cách thực thi |
| :--- | :--- | :--- |
| **Unit Test (~70%)** | Vitest (Frontend cùng Node.js Backend/Gateway)<br>Pytest (FastAPI cùng AI Policy) | Kiểm thử hàm, service, repository, component React độc lập (mock DB và dịch vụ ngoài). |
| **Integration Test (~20%)** | Vitest cùng Supertest trên PostgreSQL 17.11<br>Pytest (`-m integration`) trên PostgreSQL 17.11 | Kiểm thử chuỗi HTTP → Middleware/RBAC → Service → PostgreSQL 17 thật (`wings_integration_test`). |
| **API / System Test** | Postman và Newman | Chạy tự động **228 requests** (`2xx`, `4xx`, `5xx`) qua API Gateway trên môi trường Staging (`tests/api/`). |
| **UI / E2E Test (~10%)** | Selenium (Page Object Model) | Kiểm thử **6 luồng E2E cốt lõi** (`E2E-01` → `E2E-06`) trên trình duyệt thật tại `http://localhost:5173` (`tests/e2e/`). |
| **Performance Test** | Apache JMeter 5.6.3 | Đo tải Load/Stress (`20 → 50 → 100 VUs`), thông lượng (`RPS`), độ trễ (`Avg/Max/p95`) và tỷ lệ lỗi API trên Staging (`tests/performance/`). |

### 5. Môi trường kiểm thử

| STT | Môi trường | Cấu hình cụ thể |
| :---: | :--- | :--- |
| 1 | **Cơ sở dữ liệu** | Docker `postgres:17.11` container `wings-pg-staging` (`127.0.0.1:5434`, DB `wings_staging`), khởi tạo và nạp lại qua `backend/scripts/initializeStagingDatabase.js`. |
| 2 | **Dịch vụ Staging (`start-staging.bat`)** | Platform API (`:8000`), AI Inference Service (`:8001`), User Service (`:5001`), Post Service (`:5002`), Moderation Service (`:5003`), Notification Service (`:5004`), API Gateway (`:5000`), Frontend Vite (`:5173`). |
| 3 | **Môi trường CI/CD (GitHub Actions)** | Ubuntu Latest, Node.js 20, Python 3.11, Docker service `postgres:17.11` (`wings_integration_test`). |

### 6. Tiêu chí bắt đầu (Entry Criteria) và tiêu chí hoàn thành (Exit Criteria)
- **Tiêu chí bắt đầu (`Entry Criteria`):**
  - Mã nguồn vượt qua bước kiểm tra kiến trúc 3 lớp (`routes / controllers / repositories`).
  - Môi trường Staging (`start-staging.bat`) hoặc PostgreSQL 17 CI hoạt động ổn định, schema và dữ liệu mẫu đã được nạp sạch.
- **Tiêu chí hoàn thành (`Exit Criteria`):**
  - **Unit Test:** Pass `100%`. Báo cáo coverage theo Lines, Statements, Functions và Branches. Frontend CI gate (`frontend/vitest.config.js`, `.github/workflows/ci.yml`): Lines `>= 90%`, Statements `>= 90%`, Functions `>= 90%`, Branches `>= 80%`. Node Backend CI gate: Statements/Functions/Lines `>= 90%`, Branches `>= 80%`. Python gate: Statements `>= 90%`.
  - **Integration Test:** Pass `100%` các bộ Node và Pytest trên PostgreSQL 17.11; Node gate: Statements/Functions/Lines `>= 90%`, Branches `>= 80%`; Python gate: Statements `>= 90%`.
  - **API Test (Postman/Newman):** Pass `100%` (`228/228` requests, `702/702` assertions, `0` lỗi) trên Staging qua Newman CLI sau khi bỏ cờ `--watch` trong `start-staging.bat`.
  - **UI / E2E Test (Selenium):** Pass `100%` 6 luồng E2E cốt lõi (`E2E-01` → `E2E-06`), kèm báo cáo HTML và ảnh chụp màn hình minh chứng.
  - **Performance Test (JMeter):** Tỷ lệ lỗi `< 1%`, thời gian phản hồi đạt ngưỡng chấp nhận dưới tải mục tiêu (`20 → 50 → 100 VUs`).
  - **Defect:** Không còn lỗi mức độ `Critical` hoặc `High` chức năng ở trạng thái mở trên Staging.

### 7. Tiêu chí tạm dừng và tiếp tục (Suspension / Resumption Criteria)
- **Tiêu chí tạm dừng (`Suspension`):**
  - Môi trường Staging (`start-staging.bat`, Docker PostgreSQL `:5434`, hoặc API Gateway `:5000`) gặp sự cố ngừng hoạt động.
  - Tỷ lệ test case bị `Blocked` `> 30%` hoặc phát sinh lỗi `Blocker` khiến không thể đăng nhập hay khởi chạy ứng dụng.
- **Tiêu chí tiếp tục (`Resumption`):**
  - Đã khắc phục lỗi hạ tầng hoặc blocker, reset sạch Staging DB (`node scripts/initializeStagingDatabase.js --reset`) và xác nhận Smoke Test `GET /api/health` trả `200 OK` cho toàn bộ 8 services.

### 8. Phân tích rủi ro sản phẩm và phương án ứng phó

| Mã rủi ro | Mức độ | Mô tả rủi ro | Phương án kiểm thử và ứng phó |
| :---: | :---: | :--- | :--- |
| **R1** | Cao | AI Moderation bỏ sót nội dung độc hại hoặc lộ ảnh Story/Post đang bị giữ chờ kiểm duyệt ra cho bạn bè thấy | Phủ dày Unit, PG17 Integration và E2E (`E2E-02`, `E2E-06`), áp dụng bảng quyết định Fail-Closed và xác nhận đóng `BUG-009`. |
| **R2** | Cao | Lỗi phân quyền Auth/RBAC (người dùng thường gọi API quản trị, xem bài `Private/Friends-only` trái phép, hiện nút cài đặt trên trang người khác) | Bắt buộc có ca kiểm thử tiêu cực `401/403` cho cả 9 phân hệ trong Postman và Integration; xác nhận đóng `BUG-001`, `BUG-014`, `BUG-016`, `BUG-017`. |
| **R3** | Cao | Nghẽn cổ chai CPU và độ trễ tăng cao dưới tải đồng thời tại `Login (bcrypt)` và `AI Service (:8001)` | Đo tải thực tế bằng JMeter (KB1, KB2, KB3: `20 → 50 → 100 VUs`) để đánh giá `Avg`, `Max`, thông lượng và đề xuất tối ưu. |
| **R4** | Trung bình | Dữ liệu kiểm thử bị trùng hoặc tài khoản mẫu bị tụt điểm uy tín / dính thời gian chờ giữa các lần chạy E2E và API | Tự động hóa reset Staging DB (`--reset`), sinh dữ liệu duy nhất theo dấu thời gian, và làm sạch trạng thái tài khoản mẫu trong `tests/e2e/conftest.py`. |
| **R5** | Trung bình | Lệch hành vi giữa máy các thành viên và môi trường CI/CD | Chuẩn hóa Docker `postgres:17.11` (`docker-compose.dev-db.yml`), `start-staging.bat`, `run-e2e.bat/.sh`, và ép ngưỡng tự động trên GitHub Actions. |

### 9. Phân công vai trò và lịch trình thực hiện

**Phân công nhóm:**

| STT | Họ và tên | MSSV | Vai trò kiểm thử | Hạng mục phụ trách chính |
| :---: | :--- | :--- | :--- | :--- |
| 1 | Võ Thiện Linh | `6451071041` | Nhóm trưởng / Test Lead, Unit-IT và API | Test Plan, RTM, Unit Test và Integration PG17, chủ trì kiểm thử API (Postman/Newman 228 requests), thiết lập CI/CD; cùng nhóm rà soát API cần kiểm thử |
| 2 | Nguyễn Quốc Việt | `6451071084` | Kiểm thử hiệu năng và Unit Test | Performance Test (JMeter `KB1–KB3`), viết Unit Test nhỏ, phối hợp rà soát API cần kiểm thử và hỗ trợ sửa lỗi |
| 3 | Bùi Minh Trọng | `6451071081` | Kiểm thử tự động giao diện (E2E) và Unit Test | Automation E2E Selenium (`E2E-01` → `E2E-06`), viết Unit Test nhỏ, phối hợp rà soát API cần kiểm thử và hỗ trợ sửa lỗi |
| 4 | Phạm Công Đức | `6451071021` | Kiểm thử thủ công, hiệu năng và Unit Test | Kiểm thử thủ công tìm 25 lỗi tồn đọng, phối hợp Performance Test (JMeter), viết Unit Test nhỏ và rà soát API |
| 5 | Hoàng Thành Đạt | `6451071016` | Kiểm thử tự động giao diện (E2E) và Unit Test | Automation E2E Selenium (`E2E-01` → `E2E-06`), xuất báo cáo HTML, viết Unit Test nhỏ và phối hợp sửa lỗi |

**Lịch trình thực hiện (theo 6 giai đoạn STLC):**

| Giai đoạn STLC | Nội dung thực hiện | Thời gian dự kiến |
| :--- | :--- | :--- |
| GĐ 1–2: Phân tích và lập kế hoạch | Phân tích 9 phân hệ, lập Test Plan (IEEE 829) và khởi tạo ma trận RTM | Tuần 1–2 |
| GĐ 3–4: Thiết kế và dựng môi trường | Thiết kế test case (hộp đen EP/BVA/bảng quyết định và hộp trắng CFG, lập bảng Excel/Google Sheets), dựng Staging Docker PG17 và CI/CD | Tuần 3–4 |
| GĐ 5: Thực thi kiểm thử và sửa lỗi | Chạy Unit (`2.286` tests), PG17 Integration (`192` ca), API (`228` requests), E2E Selenium (`6` luồng), Performance JMeter; retest `25` bug regression. Tổng cộng `2.737` mục kiểm thử theo suite; kết quả Pass/Fail dựa trên report lần chạy mới nhất. | Tuần 5–10 |
| GĐ 6: Đóng chu trình và bảo vệ | Lập báo cáo tổng kết (`Test Summary Report`), rà soát tài liệu bàn giao và trình bày bảo vệ | Tuần 11–12 |

### 10. Sản phẩm bàn giao (Test Deliverables)
- Test Plan (IEEE 829 rút gọn) và Ma trận truy vết RTM (`docs/testing/TEST_PLAN_AND_RTM.md`, `docs/testing/Tai_Lieu_Test_Plan.docx`).
- Tài liệu thiết kế test case hộp đen và hộp trắng (`docs/testing/TEST_DESIGN_BLACKBOX_WHITEBOX.md` — EP, BVA, Decision Table, CFG và độ phủ nhánh).
- File Excel / Google Sheets quản lý `253` test case được ghi thành dòng (`228` API + `25` manual bug regression), RTM, thiết kế kiểm thử và bug report: `docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx`. Con số này không bao gồm các test trong Unit, Integration và E2E.
- Báo cáo độ phủ HTML/Terminal (Vitest, Pytest), ghi rõ phạm vi đo và từng chỉ số; không gộp các chỉ số thành một tỷ lệ chung.
- Bộ kịch bản API Postman/Newman (`tests/api/` — `228/228` requests và `702/702` assertions Pass `100%` qua Newman CLI trên Staging; Environment đã xóa sạch `*Token`).
- Bộ kịch bản E2E Selenium POM, báo cáo HTML và ảnh chụp màn hình (`tests/e2e/reports/e2e_report.html` — 6/6 luồng Pass 100%, đã vá chống flaky cho `E2E-03`, `E2E-04`, `E2E-06`).
- Bộ kịch bản và báo cáo hiệu năng JMeter Non-GUI (`tests/performance/wings_performance_all_in_one.jmx` đã tắt `View Results Tree`, kèm `tests/performance/results.jtl` và HTML Dashboard `tests/performance/report/index.html` — `10.321` requests, `0,00%` lỗi, `p95 = 73 ms`, `39,61 req/s`, đỉnh `81,85 req/s` ở `100 VUs`).
- Báo cáo tổng kết kiểm thử (`docs/testing/TEST_SUMMARY_REPORT.xlsx`).
- Kịch bản và kết quả kiểm thử hệ thống API (Postman/Newman), Automation UI/E2E (Selenium) và Performance (JMeter) (`docs/testing/WINGS_System_Test_Scenarios.xlsx`).

---

## II. MA TRẬN TRUY VẾT YÊU CẦU (RTM)

**Tổng quan số lượng đã kiểm chứng và thực thi hoàn tất:**
- **Unit Test (`2.286` tests — 100% PASS):**
  - Frontend Vitest (`frontend/coverage/index.html`): **1.573 tests / 119 files** — Statements `91.41%`, Branches `80.94%`, Functions `91.72%`, Lines `93.01%` (đo `frontend/src`, `ProfileView.jsx` đạt `90.06%` Stmts / `81.91%` Branches / `91.28%` Funcs / `90.51%` Lines).
  - Node Backend Unit (`backend/coverage-unit/index.html`): **599 tests / 97 files** — Statements `96.11%`, Branches `90.38%`, Functions `98.13%`, Lines `96.92%`.
  - API Gateway Unit: **7/7 tests**.
  - Python Pytest `-m unit` (`backend/coverage-py-unit/index.html`): **107 passed**, coverage `94.47%` trên `3.506` statements của `app/` và `main.py` (`100%` file đạt `>= 90%`).
- **Integration Test (PostgreSQL 17.11 — `192` ca, `100% PASS`):**
  - Node.js PG17 (`backend/coverage-integration/index.html`): **132 tests / 22 files** — Statements `95.90%`, Branches `90.20%`, Functions `98.44%`, Lines `96.75%` (cả 4 chỉ số đều `>= 90%`).
  - Python Pytest `-m integration` (`backend/htmlcov-integration/index.html`): **60 passed**, coverage `98.72%` trên `3.528` statements (`100%` file, class và function đều `>= 90%`).
- **API Test (Postman/Newman):** **228/228 requests** và **702/702 assertions** Pass `100%` (`0` lỗi) trên 9 phân hệ bằng Newman CLI trên Staging.
- **Manual Bug Regression:** **25/25 lỗi** từ kiểm thử thủ công đã sửa và kiểm chứng lại (`100% Closed / Pass`).
- **E2E UI (Selenium POM):** **6/6 luồng Pass 100%** (`E2E-01` → `E2E-06`, đã vá chống flaky cho `E2E-03`, `E2E-04`, `E2E-06`).
- **Performance Test (JMeter):** Report lưu trong repo ngày `09/12/2026` ghi **10.321 samples**, `0.00%` lỗi, `p95 = 73 ms`, throughput trung bình `39,61 req/s`, đỉnh `81,85 req/s` ở 100 VUs. Samples là lượt request đo tải, không phải test case.

**Tổng số mục kiểm thử theo suite: `2.737`** = `2.286` Unit + `192` Integration + `228` API requests + `6` E2E flows + `25` manual bug-regression cases. Đây là tổng các mục được thống kê trong từng suite, không phải số yêu cầu chức năng duy nhất. File Excel testcase hiện có `253` dòng testcase (`228` API + `25` regression), còn Unit/Integration/E2E được báo cáo bằng bộ chạy và báo cáo riêng. Không cộng `10.321` mẫu JMeter vì đó là số lần request đo tải. Security test IDs ghi nhận kết quả từ các suite hiện có nên không cộng thêm để tránh đếm lặp; scan ZAP/SCA được báo cáo riêng.

> **Ghi chú bằng chứng:** Toàn bộ các bộ Unit, Integration PG17, Newman API (`228/228`, `702/702` assertions), E2E Selenium (`6/6`) và JMeter (`10.321` samples, `0.00%` lỗi) đã được xác minh đạt 100% Pass.

| Req ID | Phân hệ và yêu cầu chính | Unit Test (`2.286` tests) | Integration Test — PG17 (`192` ca) | API Test — Newman (`228/228` Pass) | E2E UI — Selenium (`6/6` Pass) | Performance — JMeter (`10.321` samples) | Trạng thái |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **REQ-01** | **Auth và Account:** Đăng ký, OTP, Login JWT, Reset Password, Profile, Settings, Sanction/Ban | • `backend/tests/test_auth_service_unit.py`<br>• `backend/tests/test_security_and_email_unit.py`<br>• `backend/tests/test_settings_service_unit.py`<br>• `backend/tests/unit/user-repository-and-controller.unit.test.js`<br>• `backend/tests/unit/profile-validation.unit.test.js`<br>• `backend/tests/auth-middleware.test.js`, `auth-jwt-rejection-reason.test.js`, `rbac.test.js`, `user-sanctions.test.js`, `user-verification.test.js`<br>• `frontend/tests/profile-validation.test.js`, `rbac.test.js`, `user-settings-integration.test.js` | • `backend/tests/test_auth_api_integration.py`<br>• `backend/tests/test_auth_account_integration.py`<br>• `backend/tests/test_config_security_email_integration.py`<br>• `backend/tests/test_settings_and_search_integration.py`<br>• `backend/tests/api-auth-account.integration.test.js`<br>• `backend/tests/http-postgres-chain.integration.test.js` | **41/41 requests Pass** (`1. Auth và Account`: Register, OTP, Login, Me, Reset Password, Settings, Profile, Sanction, `4xx`) cùng **8 Bug Fixes** (`BUG-007, 010–016`) | `E2E-01`: Đăng nhập / Đăng ký OTP / Sai mật khẩu (`test_e2e_01_auth.py`) — **PASS** | `KB1/KB2`: Login Load (`20–30 VUs`, `Avg 314–368ms`, `0% err`) — **PASS** | **ALL PASS** |
| **REQ-02** | **Friends và Search:** Kết bạn, Friend Request Privacy, Gợi ý bạn bè, **Follow/Unfollow**, Tìm kiếm User/Post | • `backend/tests/test_friend_service_unit.py`<br>• `backend/tests/test_moderation_and_search_routes_unit.py`<br>• `backend/tests/privacy-mask.test.js`<br>• `frontend/tests/search-posts.test.js`, `reaction-friendship.test.js`, `follow-service.test.js` | • `backend/tests/test_friends_api_integration.py`<br>• `backend/tests/test_friend_request_privacy.py`<br>• `backend/tests/test_friend_search_integration.py`<br>• `backend/tests/api-friend-search.integration.test.js` | **21/21 requests Pass** (`2. Friends và Search`: Kết bạn, Privacy, Search và **7 req Follow/Unfollow mới**) cùng **4 Bug Fixes** (`BUG-005, 008, 017, 018`) | *(Phủ gián tiếp qua tương tác bạn bè trong E2E-04/05)* | `KB1/KB3`: Search Load và Stress (`20→50→100 VUs`, `82.14 req/s`, `Avg 17ms`, `0% err`) — **PASS** | **ALL PASS** |
| **REQ-03** | **Posts và Hashtags:** Tạo/Sửa/Xóa bài, **Video Post và Quét Video AI**, Comment theo cấp, Reaction, Saved Posts, Hashtag và Privacy | • `backend/tests/unit/post-service.unit.test.js`<br>• `backend/tests/unit/post-and-reaction-repositories.unit.test.js`<br>• `backend/tests/post-create.test.js`, `post-video.test.js`, `post-edit.test.js`, `post-delete.test.js`, `saved-posts.test.js`<br>• `backend/tests/comment-create-outcomes.test.js`, `commentReactions.test.js`, `commentThreadingOrder.test.js`<br>• `backend/tests/hashtag-*.test.js`, `post-privacy-*.test.js`, `reaction-*.test.js`<br>• `frontend/tests/components/EditPostModal.test.jsx`, `DeletePostModal.test.jsx`, `post-action-logic.test.js`, `post-privacy.test.js`, `hashtag-*.test.js`, `reaction-logic.test.js` | • `backend/tests/api-posts.integration.test.js`<br>• `backend/tests/api-comment-and-sanction-flow.integration.test.js` | **28/28 requests Pass** (`3. Posts và Hashtags`: CRUD Post, Comments, Reactions, Save, Hashtag, Trending và **4 req Video Post Moderation mới**) cùng **7 Bug Fixes** (`BUG-001, 004, 020–024`) | `E2E-02`: Đăng bài, kiểm duyệt AI, bình luận và cảm xúc (`test_e2e_02_post_ai_moderation.py`) — **PASS** | `KB1/KB2`: Newsfeed Read (`Avg 18ms`), Create Post (`212ms`) và Comment (`225ms`, `0% err`) — **PASS** | **ALL PASS** |
| **REQ-04** | **Community Groups:** Tạo nhóm, Duyệt thành viên và bài viết, Role Owner/Mod/Member | • `backend/tests/unit/community-groups-service.unit.test.js`<br>• `backend/tests/unit/community-groups-repository.unit.test.js`<br>• `backend/tests/community-groups-service.test.js`<br>• `frontend/tests/components/CreateGroupModal.test.jsx`, `group-home-feed.test.js`, `group-post-composer.test.js`, `group-post-reactions.test.js` | • `backend/tests/api-groups.integration.test.js`<br>• `backend/tests/http-postgres-chain.integration.test.js` | **42/42 requests Pass** (`4. Community Groups`: Create, Join/Approve, Group Posts, Roles, Settings, Leave, `400/403/404`) | `E2E-03`: Tạo và duyệt thành viên / bài viết trong Group (`test_e2e_03_community_group.py`) — **PASS** | — | **ALL PASS** |
| **REQ-05** | **Stories:** Đăng Story ảnh/**video**/âm thanh, Xem Story, Xóa Story, Reaction/Share | • `backend/tests/unit/story-service.unit.test.js`<br>• `backend/tests/unit/story-repository.unit.test.js`<br>• `backend/tests/stories-feature.test.js`, `story-video.test.js`<br>• `frontend/tests/creation-flow-logic.test.js`, `creation-flow-sync.test.js`, `face-filter-logic.test.js` | • `backend/tests/api-stories.integration.test.js` | **13/13 requests Pass** (`5. Stories`: Create text/media/**video story**, Feed, View, Reactions, Delete, `400/403/404`) cùng **3 Bug Fixes** (`BUG-002, 003, 019`) | `E2E-05`: Đăng / xem Story và thả cảm xúc (`test_e2e_05_story_and_notification.py`) — **PASS** | — | **ALL PASS** |
| **REQ-06** | **Messages và Chat Groups:** Chat 1-1, Thu hồi tin nhắn, Group Chat, Presence, Báo cáo tin nhắn, Call Signaling | • `backend/tests/test_message_service_unit.py`<br>• `backend/tests/test_message_service.py`<br>• `backend/tests/test_group_chat.py`<br>• `backend/tests/test_call_signaling.py`<br>• `backend/tests/secure-message-reporting.test.js`<br>• `frontend/tests/chat-time-dividers.test.js`, `message-media-and-links.test.js`, `message-recall-and-block.test.js`, `group-chat-logic.test.js`, `group-video-call.test.js`, `call-*.test.js`, `secureMessageReporting.test.js` | • `backend/tests/test_messages_api_integration.py` | **29/29 requests Pass** (`6. Messages và Chat Groups`: 1-1 DM, Recall, Group Chat CRUD, Report, Call, `400/403`) cùng **2 Bug Fixes** (`BUG-006, 025`) | `E2E-04`: Nhắn tin 1-1 hai chiều và thu hồi tin nhắn (`test_e2e_04_direct_message_recall.py`) — **PASS** | — | **ALL PASS** |
| **REQ-07** | **Livestreams:** Tạo/Kết thúc phiên live, Xem danh sách, Kiểm duyệt bình luận và khung hình live | • `backend/tests/test_livestream_service_unit.py`<br>• `backend/tests/test_livestream_moderation.py` | • `backend/tests/test_livestream_api_integration.py` | **13/13 requests Pass** (`7. Livestreams`: Start, List, Get, Comment, Moderate Frame, End/Terminate, `400/403`) | — | — | **ALL PASS** |
| **REQ-08** | **Moderation và Admin:** Kiểm duyệt AI ảnh/**video**/text, Image/Video Hold và Review, Report và Appeal, Trust Score, Export | • `backend/tests/unit/moderation-clients-and-helpers.unit.test.js`<br>• `backend/tests/unit/report-and-admin-moderation.unit.test.js`<br>• `backend/tests/unit/appeal-repository.unit.test.js`<br>• `backend/tests/unit/trust-score-service.unit.test.js`<br>• `backend/tests/test_image_moderation_policy.py`<br>• `backend/tests/image-*.test.js`, `moderation-rules.test.js`, `report-*.test.js`, `appeal-*.test.js`, `trust-score-service.test.js`, `remoderate-and-nudge.test.js`<br>• `frontend/tests/image-moderation-*.test.js`, `moderation-notice.test.js`, `raw-status-chip-hidden-for-image-review.test.js` | • `backend/tests/test_moderation_and_ai_integration.py`<br>• `backend/tests/api-report-and-appeal-flow.integration.test.js`<br>• `backend/tests/api-trust-history.integration.test.js`<br>• `backend/tests/real-db-moderation.test.js`<br>• `backend/tests/real-db-trust-score.integration.test.js`<br>• `backend/tests/trust-penalty-integration.test.js` | **29/29 requests Pass** (`8. Moderation và Admin`: Moderate text/image, Upload Image/Video `400`, Queue, Decide, Report, Appeal, Trust Score, Export, `403/404/409/422`) cùng **1 Bug Fix** (`BUG-009`) | `E2E-06`: User gửi Report/Appeal và Admin xử lý trên ModeratorView (`test_e2e_06_report_appeal_admin.py`) — **PASS** | `KB2`: AI Moderation kiểm duyệt bài và bình luận đồng thời (`0% err`) — **PASS** | **ALL PASS** |
| **REQ-09** | **Notifications, Upload và Gateway:** Thông báo, SSE Realtime, Upload Cleanup, Gateway Routing và Health | • `backend/tests/unit/notification-and-content-controllers.unit.test.js`<br>• `backend/tests/unit/service-routers.unit.test.js`<br>• `backend/tests/cloudinary-cleanup-ticket.test.js`, `realtime-*.test.js`, `postgres-realtime-bridge.test.js`, `http-routes-and-auth-middleware.test.js`<br>• `gateway/tests/hashtags-routing.test.js`<br>• `frontend/tests/notification-*.test.js`, `realtime-feed*.test.js`, `notice-logic.test.js` | • `backend/tests/api-notifications.integration.test.js` | **12/12 requests Pass** (`9. Notifications và Health`: Notifications CRUD, Upload cleanup cùng replay guard, Health và `404/500`) | `E2E-05`: Nhận Notification realtime trên UI (`test_e2e_05_story_and_notification.py`) — **PASS** | `KB1`: `GET /api/notifications` (`30 VUs`, `Avg 7ms`, `0% err`) và `KB3`: Gateway Stress (`100 VUs`, `82.14 req/s`) — **PASS** | **ALL PASS** |
