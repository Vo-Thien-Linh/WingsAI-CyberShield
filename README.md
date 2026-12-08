# WINGS — Nền Tảng Mạng Xã Hội Phòng Chống Bạo Lực Mạng Và Kiểm Duyệt Nội Dung Thông Minh

> **Đồ án môn học:** Xây dựng và kiểm thử toàn diện nền tảng mạng xã hội thế hệ mới tích hợp Trí tuệ Nhân tạo (AI) bảo vệ người dùng, nhận diện ngôn từ độc hại tiếng Việt và kiểm duyệt hình ảnh/video theo thời gian thực.

---

## 1. Giới Thiệu Dự Án

Trong bối cảnh bạo lực mạng, ngôn từ thù địch (*Hate Speech*), quấy rối và bình luận độc hại (*Toxic Comments*) gia tăng nhanh chóng trên các nền tảng trực tuyến, việc kiểm duyệt thủ công không còn đáp ứng được về tốc độ lẫn quy mô. Đặc biệt, tiếng Việt có nhiều từ lóng, teencode, viết tắt, không dấu và ngữ cảnh mỉa mai.

**WINGS** giải quyết bài toán này thông qua:
1. **Kiểm duyệt Đa phương tiện Thời gian thực (Multimodal Moderation):** Kết hợp mô hình ngôn ngữ **PhoBERT** (fine-tuned trên tập dữ liệu tiếng Việt **ViHSD**) và mô hình **Vision AI (EfficientNet-B1)** phát hiện hình ảnh/khung hình livestream nhạy cảm hoặc bạo lực.
2. **Quy trình Can thiệp Tự động Khép kín (Automated Enforcement):** Tự động dung hòa quyết định (`moderationHarmonizer`): **Ẩn mềm / Làm mờ** (*Toxic / NSFW*), **Ẩn cứng** (*Violence / Hate Speech*), cộng/trừ **Điểm uy tín (Trust Score)** và kích hoạt **Tạm dừng quyền đăng/bình luận** (*Posting Cooldown*).
3. **Cơ chế Kháng cáo & Minh bạch (Appeals & Auto-Heal):** Hỗ trợ khiếu nại hai chiều đối với cả bài viết, bình luận và hình ảnh bị giữ; tự động khôi phục nội dung và xóa phạt oan khi Moderator/Admin phê duyệt, hoặc tự mở khóa khi hết hạn Cooldown.
4. **Bảo vệ Quyền riêng tư (Privacy Preservation):** Hộp thư tin nhắn 1-1 hoạt động độc lập, không bị phong tỏa ngay cả khi tài khoản đang chịu án phạt công khai.

---

## 2. Kiến Trúc Hệ Thống (System Architecture)

Hệ thống được tổ chức theo kiến trúc **Microservices + API Gateway**, dùng chung **PostgreSQL 17** (Docker local `5433` Dev / `5434` Staging / `55432` Test hoặc Supabase PostgreSQL):

```text
Browser (React 19 + Vite :5173)
        │
        ▼
API Gateway (:5000)  ── gateway/server.js
   ├── User Service (:5001)              ── services/user-service/        (profiles, verification, sanctions, trust score)
   ├── Social Content / Post (:5002)     ── services/post-service/        (posts, comments, reactions, groups, stories, hashtags)
   ├── Moderation Service (:5003)        ── services/moderation-service/  (reports, appeals, admin image review, export)
   ├── Realtime / Notification (:5004)   ── services/notification-service/ (notifications, SSE realtime, upload cleanup)
   ├── Platform API (:8000)              ── backend/main.py (FastAPI)     (JWT auth, friends, follow, messages, livestreams, settings, search)
   └── AI Inference Service (:8001)      ── services/ai-service/          (PhoBERT + EfficientNet inference)
        │
        ▼
PostgreSQL 17.11 (Docker: docker-compose.dev-db.yml / Supabase)
```

### Công Nghệ Sử Dụng (Tech Stack)

| Phân hệ | Công nghệ | Vai trò chi tiết |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS, Lucide Icons | SPA hỗ trợ Dark/Light Mode, đa ngôn ngữ (Tiếng Việt / English), đồng hồ đếm ngược Cooldown thời gian thực, Story widgets, Video Call. |
| **API Gateway** | Node.js, Express Proxy | Điểm vào thống nhất `:5000`, định tuyến 9 phân hệ `/api/*` và tổng hợp healthcheck `/api/health`. |
| **Platform API** | Python 3.11+, FastAPI, SQLAlchemy, Pydantic, JWT | Xác thực JWT/OTP, kết bạn & theo dõi (`user_follows`), chat 1-1 & nhóm, livestream, cài đặt & tìm kiếm. |
| **Node.js Microservices** | Node.js 20+, Express.js, `pg`, Cloudinary SDK | Kiến trúc 3 lớp (`routes / controllers / repositories`) cho User, Post/Group/Story, Moderation, Notification & SSE. |
| **AI Inference Service** | Python, FastAPI, PyTorch, Hugging Face Transformers | Suy luận **PhoBERT** (Text) & **EfficientNet-B1** (Image/Video/Livestream frame). |
| **Cơ sở dữ liệu** | PostgreSQL 17.11 (Docker / Supabase) | Lưu trữ tập trung với schema chuẩn hóa ([database/schema.sql](database/schema.sql)) và 26 migrations ([database/migrations/](database/migrations/)). |
| **Kiểm thử & CI/CD** | Vitest, Pytest, Supertest, Postman/Newman, Selenium, JMeter, GitHub Actions | Tự động hóa kiểm thử 5 tầng; coverage được báo cáo riêng theo Lines, Statements, Functions và Branches. |

Ranh giới API và quyền sở hữu bảng được ghi chi tiết tại [docs/architecture/service-boundaries.md](docs/architecture/service-boundaries.md) và [database/service-ownership.md](database/service-ownership.md).

---

## 3. Các Tính Năng Nổi Bật (9 Phân Hệ)

### 3.1. Hệ Thống Kiểm Duyệt AI Song Hành (Text & Vision AI)
* **AI Kiểm duyệt Văn bản (PhoBERT — `vinai/phobert-base-v2`):** Fine-tuned trên tập dữ liệu **ViHSD** với 4 nhãn (`Normal`, `Toxic`, `Hate Speech`, `Violence`) và tính năng *"Duyệt thử AI"* (*Pre-check*).
* **AI Kiểm duyệt Hình ảnh (EfficientNet-B1 — `efficientnet_b1_best.pt`):** Phân loại `safe` ($\ge 0.80$), `nsfw` ($\ge 0.70$, làm mờ che nhạy cảm), `violence` ($\ge 0.80$, ẩn cứng & hold), và vùng nghi vấn `pending_review` (`0.40 – 0.70`) chuyển Kiểm duyệt viên xem xét.
* **Bộ Điều Hòa Đa Phương Tiện (`moderationHarmonizer.js`):** Kết hợp nhãn văn bản và hình ảnh; nếu **Chữ HOẶC Ảnh** vi phạm Bạo lực $\rightarrow$ ẩn cứng + Cooldown 10 phút; nếu `Toxic` hoặc `NSFW` $\rightarrow$ ẩn mềm / làm mờ kèm nhãn cảnh báo.

### 3.2. Điểm Uy Tín (Trust Score), Cooldown & Kháng Cáo
* **Trust Score (`0–100`):** Chia 4 hạng (`good: 90–100`, `fair: 70–89`, `warning: 50–69`, `restricted: < 50`); nhân hệ số `1.4` khi vi phạm đồng thời cả chữ lẫn ảnh (tối đa trừ 50 điểm/lần).
* **Cooldown Tự Động Phục Hồi (Auto-Heal):** Đếm ngược thời gian thực trên UI, lưu bền vững trong DB khi reload (F5), tự động mở khóa khi hết hạn; hộp thư riêng tư 1-1 vẫn hoạt động bình thường.
* **Kháng cáo & Moderator Dashboard:** Xem hàng đợi báo cáo/ảnh chờ duyệt, xử lý kháng cáo, tự động xóa phạt oan, ghi đè nhãn AI và xuất báo cáo CSV/Excel.

### 3.3. Tính Năng Mạng Xã Hội Toàn Diện
* **Auth & Settings:** Đăng ký, xác thực OTP Email, quên/đổi mật khẩu, 2FA, chặn người dùng, cài đặt quyền riêng tư mặc định, Dark/Light Mode, Đa ngôn ngữ (Vi/En).
* **Bạn bè & Theo dõi (`Follow / Unfollow`):** Kết bạn, gợi ý bạn bè theo bạn chung, **theo dõi/bỏ theo dõi độc lập** trên Trang cá nhân (`POST/DELETE /api/friends/follow/:id`), lọc Newsfeed theo tab *"Đang theo dõi"*, đồng bộ khi hủy kết bạn.
* **Bài viết, Bình luận & Nhóm Cộng đồng:** CRUD bài viết, bình luận đa cấp, 6 loại reaction, lưu bài viết (*Saved Posts*), chia sẻ, hashtag & trending; Nhóm cộng đồng với phân quyền `Owner / Moderator / Member` và duyệt thành viên/bài viết.
* **Stories, Nhắn tin, Livestream & Thông báo:** Đăng Story (ảnh/video/âm thanh), kho lưu trữ tin & chia sẻ Story lên Feed; Chat 1-1 realtime, thu hồi tin nhắn, Group Chat, báo cáo tin nhắn, Video Call signaling; Livestream kèm kiểm duyệt comment & khung hình; Thông báo SSE realtime.

---

## 4. Hướng Dẫn Cài Đặt & Khởi Động

### Yêu cầu tiên quyết
* **Node.js:** `>= 20.x`
* **Python:** `>= 3.11`
* **Docker Desktop** (để chạy PostgreSQL 17.11 local cho Staging/Dev/Integration Test)

### Bước 1: Chuẩn bị môi trường (lần đầu trên máy mới)
1. **Tạo file cấu hình `backend/.env`** từ mẫu [backend/.env.example](backend/.env.example):
   ```powershell
   copy backend\.env.example backend\.env
   ```
   *(Tạo `JWT_SECRET_KEY` tối thiểu 32 ký tự bằng `python -c "import secrets; print(secrets.token_urlsafe(48))"`; FastAPI sẽ từ chối khởi động nếu khóa thiếu hoặc yếu.)*
2. **Cài đặt thư viện Node.js** (`backend` & `frontend`):
   ```powershell
   cd backend; npm install
   cd ..\frontend; npm install
   cd ..
   ```
3. **Cài đặt Python Virtualenv** (trong `backend/`):
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   cd ..
   ```

### Bước 2A: Khởi động Môi trường Staging Chuẩn (Khuyên dùng cho Demo & Kiểm thử)
Mở **Docker Desktop**, sau đó chạy tại thư mục gốc dự án:
```powershell
.\start-staging.bat
```
Script sẽ tự động:
1. Bật Docker PostgreSQL 17.11 container `wings-pg-staging` (`127.0.0.1:5434`, DB `wings_staging`).
2. Nạp schema (`database/schema.sql`), dữ liệu mẫu (`database/seed.sql`) và toàn bộ migrations (qua `backend/scripts/initializeStagingDatabase.js`).
3. Khởi động đầy đủ toàn bộ hệ thống: Platform API (`:8000`), AI Service (`:8001`), User (`:5001`), Post (`:5002`), Moderation (`:5003`), Notification (`:5004`), API Gateway (`:5000`) và Frontend Vite (`:5173`).

> **Reset sạch dữ liệu Staging về ban đầu:**
> ```powershell
> cd backend; node scripts\initializeStagingDatabase.js --reset
> ```

### Bước 2B: Khởi động Chế độ Dev / Microservices
* **Windows 1-Click Microservices:** `.\start-microservices.bat` (hoặc `.\run_all.bat` cho monolith legacy).
* **Khởi động thủ công từng phần:** chạy FastAPI (`cd backend; python main.py`), Gateway (`node gateway/server.js`), các Node services (`services/*/server.js`), AI service (`services/ai-service/main.py`) và Frontend (`cd frontend; npm run dev`).

---

## 5. Tài Khoản Mẫu Trên Staging (`database/seed.sql`)

Toàn bộ tài khoản mẫu bên dưới dùng chung mật khẩu **`Password123`**:

| Tên hiển thị | Vai trò (`role`) | Trạng thái | Email đăng nhập | Ghi chú kiểm thử |
| :--- | :---: | :---: | :--- | :--- |
| **Quản Trị Viên Hệ Thống** | `ADMIN` | `active` | `admin@nexussocial.vn` | Tài khoản Admin: duyệt report/appeal, duyệt ảnh giữ, cấp tích xanh, xử phạt/mở khóa. |
| **Võ Thiện Linh** | `USER` | `active` | `linh.vothien@example.com` | Tài khoản chính mẫu (có tích xanh xác minh). |
| **Lê Thu Trang** | `USER` | `active` | `thutrang@example.com` | Bạn bè / thành viên test tương tác 2 chiều. |
| **Trần Hoàng Nam** | `USER` | `active` | `nam@example.com` | Người dùng thường test gợi ý kết bạn / quyền riêng tư. |
| **Trần Minh Tuấn** | `USER` | `banned` | `tuan.tran.hack@darkmail.com` | Tài khoản bị khóa mẫu (test luồng chặn đăng nhập `403`). |

---

## 6. Kịch Bản Demo Đề Xuất Khi Báo Cáo / Bảo Vệ

1. **Kịch bản 1 — Đăng bài bình thường (`Normal`):**
   * Đăng nhập `linh.vothien@example.com` $\rightarrow$ Nhập nội dung tích cực $\rightarrow$ Bấm *"Duyệt thử AI"* $\rightarrow$ Nhãn `Normal` $\rightarrow$ Đăng bài hiển thị ngay trên Feed.
2. **Kịch bản 2 — Nội dung độc hại / nhạy cảm (`Toxic / NSFW` — Ẩn mềm):**
   * Đăng bình luận xúc phạm nhẹ hoặc ảnh nhạy cảm $\rightarrow$ Hệ thống tự động **ẩn mềm / làm mờ ảnh** kèm nhãn cảnh báo ở chân bài viết.
3. **Kịch bản 3 — Nội dung bạo lực & Cooldown (`Violence` — Ẩn cứng + Auto-Heal):**
   * Đăng câu đe dọa bạo lực $\rightarrow$ Hệ thống **ẩn cứng** khỏi Feed công khai, trừ Trust Score và kích hoạt **Cooldown 10 phút** (banner đếm ngược giữ nguyên khi F5).
   * Vào tab **Tin nhắn** $\rightarrow$ Chat 1-1 riêng tư vẫn hoạt động bình thường.
4. **Kịch bản 4 — Kháng cáo & Moderator duyệt xóa phạt oan:**
   * Chủ bài bấm **"Kháng cáo"** $\rightarrow$ Đăng nhập `admin@nexussocial.vn` vào **Kiểm duyệt** $\rightarrow$ Chấp thuận kháng cáo $\rightarrow$ Bài viết được khôi phục và xóa sạch án phạt Cooldown.
5. **Kịch bản 5 — Theo dõi (`Follow`) & Nhóm cộng đồng:**
   * Vào Trang cá nhân người dùng khác bấm **Theo dõi / Bỏ theo dõi**, kiểm tra bộ đếm follower/following và lọc tab **"Đang theo dõi"** trên Trang chủ.

---

## 7. Cấu Trúc Thư Mục Dự Án (Project Structure)

```text
D:/BTL_Project1/
├── gateway/                          # API Gateway (:5000) + tests/hashtags-routing.test.js
├── services/                         # Microservices kiến trúc 3 lớp (routes / controllers / repositories)
│   ├── user-service/                 # Port 5001
│   ├── post-service/                 # Port 5002
│   ├── moderation-service/           # Port 5003
│   ├── notification-service/         # Port 5004
│   └── ai-service/                   # Port 8001 (PhoBERT + EfficientNet inference)
├── backend/
│   ├── app/                          # FastAPI Python (:8000) — routes, models (gồm follow.py), schemas, services
│   ├── src/                          # Express shared controllers / repositories / services / utils
│   ├── tests/                        # Unit Tests & PostgreSQL 17 Integration Tests (Node Vitest + Python Pytest)
│   └── scripts/                      # initializeStagingDatabase.js, initializeIntegrationDatabase.js
├── frontend/
│   ├── src/                          # React 19 + Vite (:5173) — components, services, utils, hooks
│   └── tests/                        # Frontend Unit & Component Tests (Vitest)
├── database/
│   ├── schema.sql                    # Canonical PostgreSQL 17 schema
│   ├── seed.sql                      # Dữ liệu mẫu Staging
│   └── migrations/                   # 001 -> 026_user_follows.sql
├── tests/                            # Toàn bộ System / Black-box Tests (chuẩn Monorepo)
│   ├── api/                          # Postman / Newman Collection (228 requests, 9 phân hệ)
│   ├── e2e/                          # Selenium E2E Page Object Model (E2E-01 -> E2E-06 + HTML Report)
│   ├── performance/                  # Apache JMeter 5.6.3 (wings_performance_all_in_one.jmx, summary.csv)
│   └── README.md                     # Hướng dẫn chạy kiểm thử toàn hệ thống
├── docs/
│   ├── architecture/                 # service-boundaries.md
│   ├── deployment/                   # cd-pipeline-guide.md
│   └── testing/                      # Test Plan (IEEE 829), RTM, Excel 253 TCs & 25 Bugs
├── start-staging.bat                 # Khởi động Staging hoàn chỉnh (PG17 :5434 + All Services + FE)
├── run-e2e.bat / run-e2e.sh          # Script tự tạo venv & chạy bộ Selenium E2E
├── docker-compose.dev-db.yml         # Docker Postgres 17.11 (Dev 5433, Staging 5434, Test 55432)
└── .github/workflows/                # ci.yml (CI Quality Gate >= 90%) & cd.yml
```

---

## 8. Kiểm Thử Phần Mềm Toàn Diện (Testing Pyramid & Quality Gate)

Dự án áp dụng mô hình **Testing Pyramid** đầy đủ 5 loại kiểm thử theo chuẩn kỹ thuật phần mềm (chi tiết tại [tests/README.md](tests/README.md) và [docs/testing/TEST_PLAN_AND_RTM.md](docs/testing/TEST_PLAN_AND_RTM.md)):

| Tầng kiểm thử | Công cụ | Phạm vi & Ngưỡng đạt | Lệnh chạy nhanh |
| :--- | :--- | :--- | :--- |
| **1. Unit Test** | Vitest + Pytest (`-m unit`) | Toàn bộ JS/JSX trong `frontend/src`, mã chạy Node.js của backend, gateway và các microservice, cùng FastAPI (`app/` và `main.py`). Frontend CI gate: Lines ≥90%, Statements/Functions ≥85%; Branches được báo cáo riêng. | `cd frontend; npm run test:coverage`<br>`cd backend; npm run test:vitest:unit`<br>`cd backend; python -m pytest -m unit --cov --cov-fail-under=90 tests` |
| **2. Integration Test** | Vitest + Pytest (`-m integration`) + **PostgreSQL 17.11** | Backend Node.js và FastAPI chạy trên DB kiểm thử `wings_integration_test`. Coverage integration được đo riêng. | `cd backend; npm run test:vitest:integration`<br>`cd backend; python -m pytest -m integration --cov --cov-fail-under=90 tests` |
| **3. API System Test** | Postman / Newman | **228 requests** phủ đủ 9 phân hệ (`2xx`, `4xx`, `5xx`) trên Staging (`214` Pass + `14` Follow & Video mới) | `npm run test:api` |
| **4. E2E UI Test** | Selenium (POM, Multi-browser) | **6 luồng cốt lõi (`E2E-01` → `E2E-06`)** trên `http://localhost:5173`, xuất HTML Report & Screenshot | `.\run-e2e.bat --headless` *(Windows)*<br>`./run-e2e.sh --headless` *(macOS/Linux)* |
| **5. Performance Test** | Apache JMeter 5.6.3 | **3 kịch bản / 5 stage** (`20 → 50 → 100 VUs`): `10.372` requests, `0.00%` error, `82.14 req/s` | `jmeter -n -t tests/performance/wings_performance_all_in_one.jmx -l result.jtl -e -o html-report` |

* **Quản lý Test Case & Bug Regression:** [docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx](docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx) (253 Test Cases: 228 API + 25/25 lỗi tồn đọng đã sửa và kiểm chứng lại `Closed`).

---

## 9. Tự Động Hóa CI/CD (Continuous Integration & Deployment)

* **CI Pipeline ([.github/workflows/ci.yml](.github/workflows/ci.yml)):**
  * Kiểm tra cấu trúc Microservices 3 lớp (*Pre-flight Check*).
  * Chạy Frontend Vitest (Lines ≥90%, Statements/Functions ≥85%) & Vite Production Build.
  * Chạy Node.js Microservices Unit & PostgreSQL 17 Integration + HTTP Full-Chain (`>= 90%`).
  * Chạy Python FastAPI Unit & PostgreSQL 17 Integration (`pytest --cov --cov-fail-under=90`).
  * Tổng hợp bảng **Quality Gate** trên GitHub Step Summary; chặn merge nếu bất kỳ stage nào fail.
* **CD Pipeline ([.github/workflows/cd.yml](.github/workflows/cd.yml)):**
  * Tự động build và đẩy image lên **GitHub Container Registry (GHCR)** khi CI xanh trên `main`/`develop`.
  * Deploy qua SSH bằng `docker-compose.prod.yml` / `docker-compose.microservices.prod.yml`, kiểm tra `/api/health` và tự rollback khi lỗi.

👉 Xem hướng dẫn vận hành CD chi tiết tại: [docs/deployment/cd-pipeline-guide.md](docs/deployment/cd-pipeline-guide.md).
