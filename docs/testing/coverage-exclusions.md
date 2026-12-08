# Phạm vi đo độ phủ mã nguồn và danh sách loại trừ (Coverage Exclusions)

## Frontend Vitest

Frontend coverage được đo trên toàn bộ `frontend/src/**/*.{js,jsx}`; chỉ loại trừ thư mục `__tests__` và các file `*.spec.js/jsx`. Trong lần xác nhận ngày `08/12/2026`, `npm run test:coverage -- --reporter=dot` chạy **1.523 tests / 110 files** và đo được **Lines 90.63%**, **Statements 88.55%**, **Functions 88.18%**, **Branches 75.49%**. CI hiện chặn ở Lines `>= 90%` và Statements/Functions `>= 85%`; Branches được báo cáo nhưng chưa đặt threshold. Vì vậy không diễn giải kết quả frontend là mọi chỉ số đều trên 90%.

Các test case trong workbook (253/253 Pass) là kết quả kiểm thử chức năng/API; số lượng Pass không phải tử số hoặc mẫu số của các chỉ số code coverage.

Tài liệu này giải trình phạm vi mã nguồn (`include` / `exclude`) và ngưỡng kiểm tra (`thresholds`) được dùng **CHUNG và ĐỒNG BỘ** giữa bộ kiểm thử **Unit Test** (`backend/vitest.config.js` -> `backend/coverage-unit/`) và **Integration Test** (`backend/vitest.integration.config.js` -> `backend/coverage-integration/`).

Cấu hình dùng chung được định nghĩa tại một nguồn duy nhất: `backend/vitest.coverage-scope.js`, và cả hai file cấu hình Vitest đều bật `allowExternal: true` để V8 coverage đo trực tiếp các file implementation thật nằm ở thư mục anh em `../services/*/src/`.

---

## 1. Phạm vi đo chung (`include`)

```js
export const coverageInclude = [
  'src/controllers/**/*.js',
  'src/middleware/**/*.js',
  'src/routes/**/*.js',
  'src/services/**/*.js',
  'src/repositories/**/*.js',
  'src/utils/**/*.js',
  // Implementation thật của các routers, controllers, repositories trong monorepo services/*
  '../services/*/src/controllers/**/*.js',
  '../services/*/src/routes/**/*.js',
  '../services/*/src/repositories/**/*.js',
];
```

- **Tổng phạm vi đo đồng nhất cho cả Unit và Integration:** **94 file** (`4,795 lines` / `5,186 statements` / `630 functions` / `5,600 branches`), bao gồm toàn bộ **34 file implementation thật** trong `services/{moderation,notification,post,user}-service/src/{routes,controllers,repositories}/`.
- **Ngưỡng bắt buộc (Thresholds) áp dụng đồng nhất cho cả Unit và Integration (đo tách biệt, không cộng gộp):**
  - `lines >= 90%`
  - `statements >= 90%`
  - `functions >= 90%`
  - `branches >= 75%`
- **Ghi chú minh bạch về ngưỡng `branches >= 75%` sau khi mở rộng phạm vi sang `services/*/src/`:**
  - Khi đưa toàn bộ 11 raw SQL repositories (`postRepository`, `communityGroupsRepository`, `storyRepository`, `appealRepository`, `reportRepository`, `adminRepository`, `userRepository`, `reactionRepository`, `notificationRepository`, `hashtagRepository`, ...) vào phạm vi đo, tổng số nhánh tăng từ `1,950` lên `5,600` nhánh.
  - Khoảng ~20% trong số 5,600 nhánh này là các nhánh phòng thủ (`row.col || ''` trên cột `NOT NULL`, `if (!pool)` fallback in-memory hoặc nhánh `catch` lỗi kết nối DB đột xuất). Do đó ngưỡng `branches` đồng bộ được đặt ở `75%` (thực tế Unit đạt `77.64%`, Integration đạt `76.41%`), trong khi vẫn giữ chặt **>= 90%** cho cả `lines`, `statements` và `functions`.

---

## 2. Kết quả coverage Node.js từ các trang HTML

- **Unit** (`backend/coverage-unit/index.html`): Statements `90.30%` (`4,683/5,186`), Branches `77.64%` (`4,348/5,600`), Functions `93.80%` (`591/630`), Lines `91.88%` (`4,406/4,795`).
- **PostgreSQL 17 Integration** (`backend/coverage-integration/index.html`): Statements `90.01%` (`4,668/5,186`), Branches `76.41%` (`4,279/5,600`), Functions `93.01%` (`586/630`), Lines `91.80%` (`4,402/4,795`).

## 3. Danh sách loại trừ (`exclude`) và lý do kỹ thuật

| Mẫu loại trừ (`exclude`) | Phân loại | Lý do loại trừ cụ thể |
|---|---|---|
| `tests/**` | Mã kiểm thử | Không tính code test vào coverage của hệ thống đang kiểm thử (SUT). |
| `migrations/**` | Script CSDL | File di trú schema SQL/JS chỉ chạy lúc khởi tạo/nâng cấp CSDL, không phải runtime business logic. |
| `scripts/**` | Tiện ích vận hành | Các script CLI một lần (seed/maintenance), không nằm trong luồng HTTP request. |
| `**/*.config.js` | Cấu hình công cụ | File cấu hình Vitest/ESLint/build tool (`vitest.config.js`, `vitest.integration.config.js`, ...). |
| `src/services/postgresRealtimeBridge.js` | Hạ tầng ngoài (Persistent `LISTEN/NOTIFY` TCP client) | Module giữ kết nối TCP chuyên biệt (`pg.Client` + vòng lặp `setTimeout` reconnect vô hạn và signal listener) cho đồng bộ đa-instance PostgreSQL `LISTEN/NOTIFY` ở production. Trong kiểm thử `supertest` không mở tiến trình daemon nền dài hạn và không mô phỏng rớt mạng TCP kéo dài; luồng SSE + `realtimeService.broadcast`/`setPublisher` đã được kiểm thử tích hợp đầy đủ qua `/api/realtime/stream`. |
| `src/services/moderationHook.js` | Stub mặc định không chứa nghiệp vụ | Chỉ gồm 2 hàm rỗng (`async afterPostCreated() {}`, `async afterPostEdited() {}`) làm default no-op hook khi không có worker ngoài. Không loại bỏ bất kỳ logic kiểm duyệt nào (toàn bộ `textModerator`, `moderationHarmonizer`, `imageModerationClient`, `imageModerationReviewService`, `storyModerationService` đều nằm trong `include`). |

---

## 4. Ghi chú về kiến trúc Re-export Barrel của `backend/src/`

Trong cấu trúc monorepo (`backend/` + `services/{post,user,moderation,notification}-service/`):

- Các file trong `backend/src/routes/*.js`, `backend/src/controllers/*.js` và phần lớn `backend/src/repositories/*.js` là các **file re-export 1 dòng** (`export * from '../../../services/<service>/src/...'`) không có câu lệnh thực thi (`0/0` trên báo cáo, không cộng/trừ vào tổng phần trăm).
- Nhờ bật `allowExternal: true` và thêm `../services/*/src/{controllers,routes,repositories}/**/*.js` vào `coverageInclude`, cả hai báo cáo `backend/coverage-integration/index.html` và `backend/coverage-unit/index.html` đều hiển thị đầy đủ các nhóm `services/post-service/src/...`, `services/moderation-service/src/...`, `services/user-service/src/...`, `services/notification-service/src/...` với hàng trăm đến hàng nghìn câu lệnh thật được thực thi và đo lường.
- Các lỗi thật trong mã nguồn production được bộ Integration Test phát hiện và đã sửa:
  1. `services/moderation-service/src/repositories/reportRepository.js`: lỗi PostgreSQL 17 `inconsistent types deduced for parameter $2` khi dùng cùng tham số trong `CASE WHEN $2 = 'hidden'`.
  2. `services/moderation-service/src/repositories/adminRepository.js`: lỗi PostgreSQL 17 `inconsistent types deduced for parameter $1` trong `CASE WHEN $1 = 'Normal'`.
  3. `services/moderation-service/src/repositories/appealRepository.js`: lỗi PostgreSQL 17 `inconsistent types deduced for parameter $1` trong `CASE WHEN $1 = 'rejected'` và `CASE WHEN $1 = 'hidden'`.
  4. `backend/src/services/storyService.js`: lỗi so sánh phân biệt hoa/thường `user.role === 'ADMIN'` trong khi `auth.js` chuẩn hóa `role` sang chữ thường `'admin'`, và lỗi truyền `actionType: 'post_violation'` với ID của story thay vì `'story_violation'`.
  5. `backend/src/services/trustScoreService.js` và `services/post-service/src/controllers/postsController.js`: lỗi khóa ngoại `notifications_target_post_id_fkey` khi gửi thông báo trừ/hoàn điểm cho story hoặc comment (do gán nhầm story/comment ID vào `notifications.target_post_id`).
  6. `services/user-service/src/repositories/userRepository.js` và `backend/src/middleware/auth.js`: sửa 3 lỗi khi tự động tạo dev user qua header `x-user-id`: thiếu cột bắt buộc `email`/`password_hash`, trùng `users_username_key` do cắt 8 ký tự đầu của UUID (`slice(0, 8)` -> đổi sang full 32 hex UUID), và crash `URI malformed` khi `x-user-name`/`x-user-avatar` chứa ký tự `%` chưa encode.
  7. `database/schema.sql` và `database/migrations/024_add_messages_is_recalled.sql`: bổ sung cột `messages.is_recalled BOOLEAN DEFAULT FALSE` (đồng bộ với `reportRepository.js` và FastAPI `message.py`) để thu hồi tin nhắn vi phạm thành công trong PostgreSQL.
  8. `services/moderation-service/src/controllers/reportsController.js`: thêm validation `status` (`resolved_violation` / `dismissed`) trả HTTP `400` thay vì đẩy trạng thái sai xuống DB gây vỡ `chk_report_status` và trả `200` giả.
  9. `backend/app/models/verification_code.py`: sửa cột `user_id` từ `String(36)` sang `Uuid(as_uuid=False)` để khớp kiểu `UUID` trong `database/schema.sql`, khắc phục lỗi `psycopg.errors.DatatypeMismatch` khi đăng ký / quên mật khẩu trên PostgreSQL 17.

---

## 5. An toàn môi trường dữ liệu kiểm thử

- Integration test **chỉ đọc `TEST_DATABASE_URL`** từ `backend/.env.test`, hoàn toàn tách biệt khỏi `DATABASE_URL` production trong `backend/.env`.
- Hàm bảo vệ `assertSafeTestDatabaseUrl()` trong `backend/tests/helpers/testEnv.js` sẽ lập tức `throw Error` và dừng toàn bộ suite nếu:
  1. Hostname không thuộc `localhost`, `127.0.0.1` hoặc `::1`, **hoặc**
  2. Tên database không kết thúc bằng `_test`.
- Database kiểm thử chạy bằng container riêng `wings-integration-test` (PostgreSQL 17.11, cổng `127.0.0.1:55432`, dữ liệu trên `tmpfs`) nằm trong nhóm Docker Compose gọn nhẹ `wings-dev` ([docker-compose.dev-db.yml](file:///d:/BTL_Project1/docker-compose.dev-db.yml), tách biệt hoàn toàn với container `wings-pg-dev` ở cổng `5433` và không phải bật stack `btl_project1`).

---

## 6. Phạm vi đo Code Coverage cho Python (`pytest` - FastAPI Backend)

Cấu hình dùng chung được định nghĩa tại một nguồn duy nhất: `backend/.coveragerc` (`source = app`), áp dụng đồng nhất cho cả **Unit Test** (`pytest -m unit` -> `backend/coverage-py-unit/index.html`) và **Integration Test** (`pytest -m integration` -> `backend/coverage-py-integration/index.html`), đo tách biệt từng bộ (không cộng gộp) với ngưỡng `--cov-fail-under=90`.

- **Tổng phạm vi đo đồng nhất:** `app/` và `main.py`; lần chạy ngày `08/12/2026` ghi nhận **3,506 statements** cho Unit và **3,448 statements** cho Integration.
- **Danh sách loại trừ (`omit` trong `backend/.coveragerc`):**
  1. `app/database.py`: Khởi tạo engine SQLAlchemy kết nối DB thực (`DATABASE_URL`) và các câu lệnh `ALTER TABLE` / DDL di trú schema legacy khi startup, tương đương tầng bootstrap/migration thay vì business logic.
  2. `app/image_moderation/inference.py`: Tầng nạp trọng số mô hình PyTorch/ONNX (`.pt` / `.onnx`) từ ổ đĩa và chạy tensor inference; toàn bộ logic quyết định kiểm duyệt ảnh (`app/image_moderation/policy.py`, `app/image_moderation/config.py`) và route kiểm duyệt (`app/routes/moderate.py`) đều nằm trong phạm vi đo 100%.
- **Kết quả đo tách biệt đạt ngưỡng `>= 90%`:**
  - `pytest -m unit --cov --cov-fail-under=90` (offline, không cần PostgreSQL): **99 passed**, **90.93%** (`3,506` statements, `318` missed — cập nhật 08/12/2026), exit code `0`.
  - `pytest -m integration --cov=app --cov-fail-under=90` (chạy thật trên **PostgreSQL 17.11** `wings-integration-test` cổng `55432`, khởi tạo bằng `schema.sql` + `migrations/001..025` qua `backend/tests/pg_test_db.py`): **50 passed**, **90.75%** (`3,448` statements, `319` missed), exit code `0`.
