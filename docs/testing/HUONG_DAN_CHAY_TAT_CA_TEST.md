# HƯỚNG DẪN CHẠY TẤT CẢ CÁC BỘ KIỂM THỬ — WINGS

> Tài liệu tổng hợp câu lệnh chạy toàn bộ **6 mảng kiểm thử** (Unit, Integration PG17, API Newman, E2E Selenium, Performance JMeter, Security OWASP ZAP/SCA) trên **Windows PowerShell**, dùng chung cho cả máy đã cài sẵn và máy thành viên mới clone về.

---

## Phần A — Chuẩn bị 1 lần duy nhất (dành cho máy thành viên mới)

### 1. Phần mềm yêu cầu
- **Node.js `>= 22.x`** *(bắt buộc cho Vitest 5.1+ tránh lỗi `Map.groupBy`)*
- **Python `>= 3.11`** *(kèm `pip`)*
- **Docker Desktop** *(bật sẵn khi chạy Integration PG17 và Staging)*
- **Google Chrome** *(cho Selenium E2E)*
- *(Tùy chọn theo mảng)* **Apache JMeter 5.6.3**, **OWASP ZAP**, và **Newman**:
  ```powershell
  npm install -g newman newman-reporter-htmlextra
  ```

### 2. Cài đặt thư viện (chạy tại thư mục gốc dự án)
```powershell
cd frontend; npm install; cd ..
cd backend; npm install; pip install -r requirements.txt; pip install pytest pytest-cov httpx; cd ..
```

### 3. Tạo file cấu hình cục bộ `backend/.env`
```powershell
copy backend\.env.example backend\.env
```
Mở `backend\.env` và điền `JWT_SECRET_KEY` (chuỗi bất kỳ tối thiểu 32 ký tự).

### 4. Lưu 2 biến môi trường Staging vào Windows (chỉ chạy 1 lần)
```powershell
setx POSTGRES_STAGING_PASSWORD "wings_staging_only_password"
setx STAGING_DATABASE_URL "postgresql://wings_staging:wings_staging_only_password@127.0.0.1:5434/wings_staging?sslmode=disable"
```
> Sau khi chạy `setx`, **đóng terminal cũ và mở terminal mới** để Windows nạp 2 biến trên. Từ đó trở đi chỉ cần chạy `.\start-staging.bat`.

### 5. Khởi tạo container DB Integration Test (chỉ chạy lần đầu)
```powershell
docker compose -f docker-compose.dev-db.yml up -d --wait postgres-test
```

---

## Phần B — Câu lệnh chạy tất cả các bộ kiểm thử

*(Chạy từ thư mục gốc dự án, ví dụ `cd d:\BTL_Project1`.)*

### 1. Unit Test *(Không cần Docker / Không cần Staging)*

- **Frontend React 19 (Vitest + V8 Coverage — 1.573 tests):**
  ```powershell
  cd frontend; npm run test:coverage; cd ..
  ```
  - Báo cáo HTML: `frontend/coverage/index.html`

- **Backend Node.js & Microservices (Vitest + V8 Coverage — 553+ tests):**
  ```powershell
  cd backend; npm run test:vitest:unit; cd ..
  ```
  - Báo cáo HTML: `backend/coverage-unit/index.html`

- **API Gateway Routing & Security Headers (Node Test Runner — 7 tests):**
  ```powershell
  cd gateway; npm test; cd ..
  ```

- **Backend Python FastAPI & AI Policy (Pytest `-m unit` — 107 tests):**
  ```powershell
  cd backend; $env:PYTHONPATH="."; $env:JWT_SECRET_KEY="wings-unit-test-jwt-secret-key-at-least-32-chars-2026"; python -m pytest -m unit -p no:cacheprovider --cov --cov-fail-under=90 --cov-report=term --cov-report=html:coverage-py-unit tests; cd ..
  ```
  - Báo cáo HTML: `backend/coverage-py-unit/index.html`

---

### 2. Integration Test *(Docker PostgreSQL 17 — cổng `:55432`, DB `wings_integration_test`)*

- **Bật container DB test (nếu đang tắt):**
  ```powershell
  docker start wings-integration-test
  ```
  *(Nếu máy chưa có container thì dùng lệnh ở Phần A — bước 5.)*

- **Backend Node.js PG17 Integration (Vitest + Supertest — 118 tests):**
  ```powershell
  cd backend; $env:TEST_DATABASE_URL="postgresql://wings_test:wings_test_only_password@127.0.0.1:55432/wings_integration_test?sslmode=disable"; $env:DATABASE_URL=$env:TEST_DATABASE_URL; $env:JWT_SECRET_KEY="wings-integration-test-jwt-secret-key-at-least-32-chars-2026"; npm run test:vitest:integration; cd ..
  ```
  - Báo cáo HTML: `backend/coverage-integration/index.html`

- **Backend Python PG17 Integration (Pytest `-m integration` — 54 tests):**
  ```powershell
  cd backend; $env:PYTHONPATH="."; $env:JWT_SECRET_KEY="wings-integration-test-jwt-secret-key-at-least-32-chars-2026"; $env:DATABASE_URL="postgresql://wings_test:wings_test_only_password@127.0.0.1:55432/wings_integration_test?sslmode=disable"; $env:TEST_DATABASE_URL=$env:DATABASE_URL; python -m pytest -m integration -p no:cacheprovider --cov --cov-fail-under=90 --cov-report=term --cov-report=html:htmlcov-integration tests; cd ..
  ```
  - Báo cáo HTML: `backend/htmlcov-integration/index.html`

> **Lưu ý:** Chạy **tuần tự từng bộ** Integration (không chạy song song 2 cửa sổ cùng lúc vì dùng chung database `wings_integration_test`).

---

### 3. Khởi động Môi trường Staging *(Bắt buộc cho Mục 4, 5, 6, 7)*

```powershell
.\start-staging.bat
```
- Chờ đến khi hiển thị `API Gateway da san sang!` (`http://127.0.0.1:5000`, Frontend `http://localhost:5173`, Staging DB `:5434`).
- Reset sạch dữ liệu Staging khi cần:
  ```powershell
  cd backend; node scripts\initializeStagingDatabase.js --reset; cd ..
  ```

---

### 4. API Test *(Postman / Newman — 228 requests, 700 assertions)*

```powershell
newman run tests/api/WINGS_API_Collection.postman_collection.json `
  -e tests/api/WINGS_Local.postman_environment.json `
  -r cli,htmlextra,json `
  --reporter-htmlextra-export tests/api/reports/newman_report.html `
  --reporter-json-export tests/api/reports/newman_report.json `
  --reporter-htmlextra-title "WINGS API Test Report (228 Requests)"
```
- Báo cáo HTML: `tests/api/reports/newman_report.html`

---

### 5. UI / E2E Automation Test *(Selenium POM — 6 luồng `E2E-01` → `E2E-06`)*

- **Chạy có mở trình duyệt Chrome thật (khuyên dùng khi demo bảo vệ):**
  ```powershell
  .\run-e2e.bat
  ```
- **Chạy ẩn (headless) kèm reset DB Staging:**
  ```powershell
  .\run-e2e.bat --reset-db --headless
  ```
- Báo cáo HTML + ảnh chụp màn hình: `tests/e2e/reports/e2e_report.html`

---

### 6. Performance Test *(Apache JMeter 5.6.3 — 3 kịch bản `KB1–KB3`)*

- **Chạy Non-GUI xuất JTL và HTML Dashboard:**
  ```powershell
  jmeter -n -t tests/performance/wings_performance_all_in_one.jmx -l tests/performance/results.jtl -e -o tests/performance/html-report
  ```
- Báo cáo HTML: `tests/performance/html-report/index.html`
- Bảng số liệu tổng hợp: `tests/performance/summary.csv`

---

### 7. Security Test *(SCA & OWASP ZAP Passive Scan)*

- **Quét lỗ hổng thư viện phụ thuộc (SCA):**
  ```powershell
  cd frontend; npm audit; cd ..
  cd backend; npm audit; cd ..
  cd backend; pip-audit; cd ..
  ```
- **Kiểm thử bảo mật động (DAST — OWASP ZAP):**
  1. Mở **OWASP ZAP** và cấu hình Local Proxy (`127.0.0.1:8090`).
  2. Duyệt ứng dụng Staging tại `http://localhost:5173` và chạy bộ Newman qua proxy để thu thập Passive Alerts.
  3. Xuất báo cáo từ ZAP và đối chiếu với 7 tài liệu trong thư mục `docs/security/`.

---

## Phần C — Bảng mở nhanh tất cả báo cáo HTML

| STT | Bộ kiểm thử | Vị trí file HTML |
| :---: | :--- | :--- |
| 1 | Frontend Unit & Component (Vitest) | `frontend/coverage/index.html` |
| 2 | Backend Node.js Unit (Vitest) | `backend/coverage-unit/index.html` |
| 3 | Backend Node.js PG17 Integration (Vitest) | `backend/coverage-integration/index.html` |
| 4 | Backend Python Unit (Pytest) | `backend/coverage-py-unit/index.html` |
| 5 | Backend Python PG17 Integration (Pytest) | `backend/htmlcov-integration/index.html` |
| 6 | API Test (Newman) | `tests/api/reports/newman_report.html` |
| 7 | UI / E2E Automation (Selenium) | `tests/e2e/reports/e2e_report.html` |
| 8 | Performance Test (JMeter) | `tests/performance/html-report/index.html` |
