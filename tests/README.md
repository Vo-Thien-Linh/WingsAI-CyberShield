# WINGS Social Platform — Enterprise Testing Directory (`tests/`)

Thư mục này tập trung toàn bộ các bộ kiểm thử **System / Black-box** của dự án theo chuẩn Monorepo doanh nghiệp, tách bạch với Unit & Integration Test gắn liền từng service (`frontend/tests/`, `backend/tests/`, `gateway/tests/`).

## 1. Kiến trúc thư mục kiểm thử toàn dự án (Testing Pyramid)

```text
WINGS/
├── frontend/tests/                      # Tầng 1: Frontend Unit & Component Tests (Vitest, >= 90%)
├── gateway/tests/                       # Tầng 1: API Gateway Routing Unit Tests
├── backend/tests/                       # Tầng 1 & 2: Node.js + Python FastAPI Unit & PG17 Integration (>= 90%)
├── tests/                               # Tầng 3 & Phi chức năng: System / Black-box Tests (chạy trên Staging)
│   ├── api/                             # API Automated Tests (Postman / Newman — 228 requests, 9 phân hệ)
│   │   ├── WINGS_API_Collection.postman_collection.json
│   │   ├── WINGS_Local.postman_environment.json
│   │   └── README.md
│   ├── e2e/                             # UI / E2E Automation (Selenium POM — E2E-01 -> E2E-06)
│   │   ├── locators/  pages/  tests/  utils/  fixtures/
│   │   └── README.md
│   └── performance/                     # Load & Stress Tests (Apache JMeter 5.6.3)
│       └── wings_performance_all_in_one.jmx
└── docs/testing/                        # Tài liệu QA (Test Plan, RTM, Excel Test Cases & Bug Report)
    ├── WINGS_Test_Cases_and_Bug_Report.xlsx
    ├── coverage-exclusions.md
    └── e2e-comparison.md
```

## 2. Lệnh chạy nhanh theo từng tầng

### Bước 0: Bật môi trường Staging (bắt buộc cho API, E2E, Performance)
```powershell
.\start-staging.bat
```
*(Reset sạch dữ liệu Staging khi cần: `cd backend; node scripts\initializeStagingDatabase.js --reset`)*

### Tầng 1 & 2 — Unit & Integration Tests (CI/CD >= 90% Coverage)
```powershell
# Frontend Unit (Vitest)
cd frontend; npm run test:coverage

# Backend Node.js Unit & PG17 Integration (Vitest)
cd backend; npm run test:vitest:unit
cd backend; npm run test:vitest:integration

# Python FastAPI Unit & PG17 Integration (Pytest)
cd backend; python -m pytest -m unit --cov=app --cov-fail-under=90 tests
cd backend; python -m pytest -m integration --cov=app --cov-fail-under=90 tests
```

### Tầng 3A — API Automated Test (Postman / Newman — 228 requests)
```powershell
npm run test:api
```

### Tầng 3B — UI / E2E Automation (Selenium — 6 luồng cốt lõi)
```powershell
# Windows
.\run-e2e.bat --headless

# macOS / Linux
./run-e2e.sh --headless
```

### Tầng Phi chức năng — Performance Test (Apache JMeter)
```powershell
# Chạy từ thư mục bin của JMeter để xuất HTML Dashboard
.\jmeter.bat -n -t "D:\BTL_Project1\tests\performance\wings_performance_all_in_one.jmx" -l "D:\BTL_Project1\tests\performance\result.jtl" -e -o "D:\BTL_Project1\tests\performance\html-report"
```
