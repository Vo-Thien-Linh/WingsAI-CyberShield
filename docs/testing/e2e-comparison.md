# Báo cáo So sánh 2 Bộ Test E2E Selenium (WINGS)

> **Đối tượng so sánh:**
> - **Bản A (`e2e_selenium/`):** Bộ test cục bộ trên nhánh `thanhdat` (chưa commit).
> - **Bản B (`e2e/` + `run-e2e.bat`):** Bộ test đồng đội đã push lên nhánh `origin/test/e2e-selenium` (commit `e0ca544`).
>
> **Môi trường benchmark thực tế (Staging):**
> - PostgreSQL Staging (`127.0.0.1:5434`), Platform API (`:8000`), AI Service (`:8001`), Microservices (`:5001`–`:5004`), API Gateway (`:5000`), Frontend Vite (`http://localhost:5173`).
> - Máy chạy: Windows 11, Python 3.11.7, Chrome + Selenium Manager.
> - Phương pháp đo: Reset DB Staging 1 lần trước mỗi bộ, sau đó chạy **3 lần liên tiếp ở chế độ headless KHÔNG reset DB giữa lần 2 và lần 3** để đo độ ổn định/flaky, kèm **1 lần chạy có giao diện (`HEADLESS=false`)** và **1 lần test cài mới venv sạch bằng `run-e2e.bat`**.

---

## 1. Bảng so sánh tổng quan theo tiêu chí (Bước 1 + Bước 2)

| Tiêu chí | Bản A (`e2e_selenium/`) | Bản B (`e2e/` + `run-e2e.bat`) | Bản nào tốt hơn |
|---|---|---|---|
| **Cấu trúc thư mục & POM** | 30 file `.py` (1.949 dòng). Tách rõ `config/`, `locators/`, `pages/`, `tests/`, `utils/`. | 17 file `.py` (2.210 dòng). Tách `pages/`, `tests/`, `config.py`, `conftest.py`; locator khai báo trực tiếp trong `pages/*.py` (chưa tách `locators/`). | **Bản A** (tách `locators/` chuẩn POM hơn) |
| **Ngôn ngữ & Framework** | Python + `pytest` + `selenium` + `pytest-html` + `python-dotenv` + `requests`. | Python + `pytest` + `selenium` + `pytest-html` + `python-dotenv` + `requests`. | Ngang nhau |
| **Độ ổn định (3 lần liên tiếp headless, không reset DB giữa lần 2–3)** | **16/18 PASS** (Lần 1: 6/6, Lần 2: 5/6 — fail `E2E-03`, Lần 3: 5/6 — fail `E2E-03`). Tỉ lệ pass: **88.9%**, lỗi lặp lại có tính quy luật khi DB có sẵn group cũ. | **18/18 PASS** (Lần 1: 6/6, Lần 2: 6/6, Lần 3: 6/6). Tỉ lệ pass: **100% (0% flaky)**. | **Bản B** (vượt trội) |
| **Thời gian chạy trung bình (6 luồng headless)** | Lần 1: `210.98s` (03:30)<br>Lần 2: `217.53s` (03:37)<br>Lần 3: `215.07s` (03:35)<br>**TB: `214.5s`** | Lần 1: `188.52s` (03:08)<br>Lần 2: `204.01s` (03:24)<br>Lần 3: `192.75s` (03:12)<br>**TB: `195.1s`** (~nhanh hơn 10%) | **Bản B** |
| **Chạy có giao diện (`HEADLESS=false`)** | `E2E-01` PASS trong `24.89s`. | `E2E-01` PASS trong `32.67s`. | Ngang nhau |
| **Tổng số `assert` trong test** | **12** `assert` (nhiều bước chỉ dựa vào `wait` không văng exception). | **25** `assert` (kiểm chứng kỹ nội dung, bộ đếm, trạng thái, và tính vắng mặt của bài vi phạm). | **Bản B** (chặt gấp đôi) |
| **Cách chờ (`WebDriverWait` vs `time.sleep`)** | **0** `time.sleep` toàn bộ codebase. | **2** `time.sleep(2)` trong `e2e/conftest.py:92,111` (ở vòng lặp kiểm tra health staging, không có `time.sleep` trong `pages/` hay `tests/`). | **Bản A** (0 `time.sleep`) |
| **Độ ổn định của Locator** | 103 `By.XPATH`, 2 `By.ID`, 0 `By.CSS`. Có lỗi locator nghiêm trọng dùng `//div[...]//button[...][last()]` ở `locators/group_locators.py:95,102` gây click nhầm group cũ khi chạy lại. | 124 `By.XPATH`, 4 `By.ID`, 0 `By.CSS`. Scope chặt theo `//article[.//h3[normalize-space()=...]]`, `//div[starts-with(@id, 'post-')]`, `//tr[contains(., ...)]`, `By.ID("nav-privileged-btn")`. | **Bản B** |
| **Dữ liệu test & Dọn dẹp / Hygiene** | Sinh dữ liệu unique (`uuid`). Có best-effort xóa bài viết qua API (`utils/api_cleanup.py`). Không reset cooldown/trustScore của tài khoản seed sau khi đăng bài vi phạm. | Sinh dữ liệu unique (`uuid`/timestamp). Có `_restore_seed_accounts_hygiene()` trong `e2e/conftest.py:134-183` tự xóa cooldown & hồi `trustScore=100` qua Admin API trước session và sau các test AI/Moderation. Chưa xóa bài/group tạo ra. | **Bản B** (chống khóa tài khoản khi chạy lại nhiều lần tốt hơn; nên gộp thêm cleanup từ A) |
| **Cấu hình & Biến môi trường** | Đọc đầy đủ `BASE_URL`, `API_BASE_URL`, `BROWSER`, `HEADLESS`, và toàn bộ tài khoản (`TEST_USER1_*`, `TEST_USER2_*`, `ADMIN_*`) từ `.env`. Có `.env.example`. | Đọc `BASE_URL`, `API_BASE_URL`, `HEADLESS`, timeout từ `.env`, có `.env.example`. **Hardcode** `SEED_PASSWORD = "Password123"` và 5 tài khoản seed trong `e2e/config.py:72-122`, không hỗ trợ ghi đè qua `.env`. | **Bản A** |
| **Hỗ trợ đa trình duyệt & đa hệ điều hành** | Hỗ trợ `chrome`, `edge`, `firefox` qua biến `BROWSER` (`utils/driver_factory.py`). Dùng `Keys.CONTROL` (chưa xử lý `Keys.COMMAND` cho macOS). Thiếu script wrapper `.bat`/`.sh`. | Chỉ hỗ trợ `chrome` (`e2e/conftest.py:242`). Xử lý tốt `Keys.COMMAND` cho macOS (`e2e/pages/base_page.py:21`). Có `run-e2e.bat` tự tạo `.venv` + cài package + cờ `--headless`, `--reset-db`, `-k`. Thiếu `run-e2e.sh` cho macOS/Linux. | **Bản B** (nhờ `run-e2e.bat` + macOS modifier; cần gộp multi-browser từ A và thêm `run-e2e.sh`) |
| **Kiểm tra Staging trước khi chạy** | Không có pre-flight health check (nếu staging chưa bật thì chờ hết timeout Selenium mới fail). | Có `_check_staging_ready()` (`e2e/conftest.py:79-115`) kiểm tra `/health` của Gateway và Frontend trước khi mở Chrome, báo lỗi rõ hướng dẫn chạy `./start-staging`. | **Bản B** |
| **Screenshot & HTML Report** | Chụp theo bước vào `e2e_selenium/reports/screenshots/<flow>/<timestamp>_<step>.png` (đúng cấu trúc yêu cầu). Tự chụp khi fail. Nhúng base64 vào `e2e_selenium/reports/report.html`. | Chụp theo bước + khi fail (29 ảnh PNG `96KB`–`773KB`, hiển thị rõ UI, không trang trắng) và nhúng base64 vào `e2e/reports/e2e_report.html` (`1.31 MB`, `render_collapsed = none`). Nhược điểm: lưu phẳng vào `e2e/reports/screenshots/*.png`, không tách thư mục con `<luồng>/` và không có `<timestamp>`. | **Hòa** (A đúng cấu trúc thư mục ảnh; B mở sẵn report đẹp hơn) |
| **Quản lý dependency & Git hygiene** | `requirements.txt` dùng `>=` (không pin version). Chưa thêm `e2e_selenium/.venv/` và `e2e_selenium/reports/` vào `.gitignore`. | `requirements.txt` dùng `>=` (không pin version — khi chạy `run-e2e.bat` trên venv mới tự kéo bản `selenium 4.54.0` / `pytest 9.2.0` khác máy dev). Đã thêm `e2e/.venv/`, `e2e/reports/`, `e2e/.env` vào `.gitignore`. | **Bản B** (`.gitignore` đầy đủ; cả hai đều cần pin version) |

---

## 2. Bảng đối chiếu từng luồng (E2E-01 → E2E-06)

| Luồng | Phạm vi & Assertion của Bản A (`e2e_selenium/`) | Phạm vi & Assertion của Bản B (`e2e/`) | Đánh giá |
|---|---|---|---|
| **E2E-01: Auth (Đăng ký, Sai mật khẩu, Đăng nhập)** | Đăng ký user mới (chỉ check có text thông báo chứa `"otp"`/`"xác thực"`/`"thành công"`, **không** hoàn tất bước nhập OTP 6 số) → đăng nhập sai mật khẩu (check có thông báo lỗi) → đăng nhập đúng bằng tài khoản seed. *(3 assert)* | Đăng nhập sai mật khẩu (assert từ khóa `"không chính xác"`/`"sai"`) → Đăng ký tài khoản mới + **lấy & nhập mã OTP 6 số kích hoạt thật** (có cả fallback DOM và fetch sniffer nếu bật SMTP thật) → assert auto-prefill email sau OTP → đăng nhập bằng **chính tài khoản vừa đăng ký** → mở dropdown assert đủ `full_name` & `email` → đăng xuất → đăng nhập lại bằng tài khoản seed. *(4 assert chặt)* | **Bản B vượt trội** (phủ trọn vòng đời đăng ký + OTP + login user mới) |
| **E2E-02: Đăng bài + AI Moderation + Bình luận/Cảm xúc** | Đăng bài sạch → assert thấy trên feed → thả cảm xúc + bình luận (chỉ chờ hiện, ít assert bộ đếm) → đăng bài vi phạm → kiểm tra modal cảnh báo AI (`"nhắc nhở"`/`"ngôn từ"`/`"cảnh báo"`) → bấm "Vẫn tiếp tục đăng" → assert bài vi phạm bị ẩn khỏi feed. *(3 assert)* | Đăng bài sạch → assert xuất hiện trên feed → thả cảm xúc cụ thể (`Yêu thích`) → assert bộ đếm `"1 cảm xúc"` → bình luận trong modal → assert nội dung bình luận & bộ đếm `"1 bình luận"` → đăng bài vi phạm → assert tiêu đề `FriendlyNudgeModal` và đoạn text vi phạm trong modal → bấm `"Vẫn tiếp tục đăng"` → assert **KHÔNG** thấy trên feed công khai VÀ mở Trang cá nhân assert bài bị gắn nhãn ẩn/vi phạm (`"bị ẩn"`/`"vi phạm"`/`"Thù địch"`). *(5 assert chặt)* | **Bản B tốt hơn** (kiểm chứng cả feed công khai lẫn trạng thái ẩn trên Profile) |
| **E2E-03: Tạo Group & Duyệt thành viên / bài viết** | 2 browser song song: Chủ nhóm tạo nhóm Riêng tư + duyệt thủ công → Thành viên xin tham gia → Chủ nhóm duyệt thành viên → Thành viên đăng bài → Chủ nhóm duyệt bài → kiểm tra bài hiện trên tab Bài viết. **Bị FAIL ở lần chạy 2 & 3** do locator `group_join_btn` dùng `[last()]` click nhầm nhóm cũ. *(1 assert)* | 2 browser song song: Chủ nhóm tạo nhóm Riêng tư + duyệt thủ công → Thành viên tìm đúng tên nhóm và xin tham gia (chờ badge `"Đang chờ duyệt thành viên"`) → Chủ nhóm duyệt thành viên → **assert tên thành viên có trong tab `Thành viên`** → Thành viên gửi bài → assert notice chứa `"chờ"`/`"duyệt"` → Chủ nhóm duyệt bài → assert notice chứa `"được duyệt"`/`"đăng"` → **assert bài hiển thị ở cả browser Chủ nhóm lẫn Thành viên**. *(5 assert chặt, PASS 3/3)* | **Bản B vượt trội** (vừa ổn định 100%, vừa assert đủ cả 2 phía) |
| **E2E-04: Nhắn tin 1-1 & Thu hồi** | 2 browser song song: A gửi tin cho B → B thấy tin → A thu hồi → assert tin biến mất ở cả A và B. *(2 assert)* | 2 browser song song: A gửi tin cho B → B nhận realtime → **B nhắn phản hồi ngược lại cho A** (kiểm tra chat 2 chiều) → A thu hồi tin → assert tin biến mất ở cả A và B + **assert số bong bóng `"Tin nhắn đã được thu hồi"` tăng lên ở cả 2 bên**. *(4 assert chặt)* | **Bản B tốt hơn** |
| **E2E-05: Story & Notification trên UI** | 2 browser song song: A tạo Story văn bản → A mở xem Story của chính mình. Để kích hoạt Notification, **đi đường vòng** bằng cách cho A đăng thêm 1 bài viết rồi B vào bình luận bài viết đó để A nhận thông báo. *(1 assert)* | 2 browser song song: A tạo Story văn bản → **B mở Story của A từ StoryBar**, duyệt đến đúng Story vừa tạo, **assert đúng nội dung `story_text` trong `StoryViewerModal`**, rồi **thả cảm xúc `Yêu thích` trực tiếp trên Story** → A mở tab Thông báo, **assert nhận đúng thông báo từ B liên quan đến Story**. *(3 assert chặt, đúng nghiệp vụ Story → Notification)* | **Bản B vượt trội** (đúng luồng nghiệp vụ thật, không workaround) |
| **E2E-06: Report / Appeal & Admin Moderation** | 2 browser: User tạo bài vi phạm → gửi Appeal; User 2 gửi Report bài sạch → Admin vào Moderation mở tab Khiếu nại duyệt Appeal và mở tab Báo cáo xử lý Report. Chỉ assert không timeout khi click nút xác nhận. *(2 assert)* | 2 browser: User 1 đăng bài sạch, User 2 gửi Report bài đó → User 2 đăng bài vi phạm (ép đăng sau AI nudge) rồi vào Profile gửi Appeal → Admin vào Khu vực kiểm duyệt: xử lý Appeal và **assert dòng khiếu nại đổi trạng thái `"Đã chấp nhận"`**; xử lý Report và **assert thẻ báo cáo đổi trạng thái `"Báo cáo SAI"`**. *(4 assert chặt)* | **Bản B tốt hơn** (assert kết quả trạng thái cuối cùng trên UI Admin) |

---

## 3. Danh sách thiếu sót & sai sót cụ thể (kèm `file:line`)

### 3.1. Thiếu sót / sai sót của Bản A (`e2e_selenium/`)

| # | Mức độ | Vị trí (`file:line`) | Mô tả vấn đề | Hướng sửa |
|---|---|---|---|---|
| A1 | **Cao** | `e2e_selenium/locators/group_locators.py:92-103` | XPath `(//div[.//*[contains(normalize-space(), name)]]//button[...])[last()]` khớp nhầm container `<div>` cha bao ngoài toàn bộ danh sách nhóm, khiến `[last()]` luôn click nhóm cuối cùng (nhóm cũ từ lần chạy trước) → làm `E2E-03` **FAIL liên tiếp** ở lần chạy 2 và 3 tại `e2e_selenium/pages/group_page.py:69`. | Scope chính xác theo `//article[.//h3[normalize-space()=...]]//button[...]` như Bản B. |
| A2 | **Cao** | `e2e_selenium/locators/group_locators.py:53-56` | `GROUP_SEARCH_INPUT` tìm `placeholder` chứa `'Tìm nhóm'` trong khi UI thực tế dùng `placeholder='Tìm theo tên hoặc mô tả'`, dẫn đến bộ lọc không bao giờ được nhập. | Dùng `//input[@placeholder='Tìm theo tên hoặc mô tả']`. |
| A3 | **Cao** | `e2e_selenium/tests/test_e2e_01_auth.py:24-35` | `E2E-01` không thực hiện nhập OTP kích hoạt và không đăng nhập bằng chính tài khoản vừa đăng ký (chỉ dừng ở thông báo gửi OTP rồi login bằng tài khoản seed). | Bổ sung bước lấy OTP + kích hoạt + đăng nhập user mới như Bản B. |
| A4 | **Trung** | `e2e_selenium/conftest.py` (thiếu) | Không có pre-flight health check Staging và không reset cooldown/trustScore của tài khoản seed sau khi đăng bài vi phạm → chạy nhiều lần liên tiếp dễ bị hệ thống khóa đăng bài (cooldown 10 phút). | Gộp `_check_staging_ready()` và `_restore_seed_accounts_hygiene()` từ Bản B. |
| A5 | **Trung** | `e2e_selenium/tests/test_e2e_05_story_notification.py` | Dùng bài viết + bình luận làm workaround để sinh thông báo thay vì cho User B xem và tương tác trực tiếp trên Story của User A. | Thay bằng luồng B xem `StoryViewerModal` + thả cảm xúc Story của A như Bản B. |
| A6 | **Trung** | `e2e_selenium/pages/base_page.py` | Thiếu xử lý phím `Keys.COMMAND` cho macOS khi clear input; thiếu script khởi chạy 1 lệnh `run-e2e.bat` / `run-e2e.sh`. | Dùng `Keys.COMMAND if sys.platform == "darwin" else Keys.CONTROL` và cung cấp wrapper script. |
| A7 | **Thấp** | `.gitignore` & `e2e_selenium/requirements.txt` | Chưa ignore `e2e_selenium/.venv/` và `e2e_selenium/reports/`; `requirements.txt` dùng `>=` chưa pin version. | Pin version và cập nhật `.gitignore`. |

### 3.2. Thiếu sót / sai sót của Bản B (`e2e/`)

| # | Mức độ | Vị trí (`file:line`) | Mô tả vấn đề | Hướng sửa |
|---|---|---|---|---|
| B1 | **Cao** | `e2e/config.py:72-122` | Hardcode `SEED_PASSWORD = "Password123"` và toàn bộ email/tên của 5 tài khoản seed (`linh.vothien@example.com`, `thutrang@example.com`, `admin@nexussocial.vn`, ...) trực tiếp trong code Python, không đọc từ `.env`. Vi phạm yêu cầu "Mọi cấu hình tài khoản đọc từ `.env`/biến môi trường". | Chuyển toàn bộ tài khoản & mật khẩu sang `os.getenv(...)` có giá trị mặc định staging, bổ sung đầy đủ vào `e2e/.env.example`. |
| B2 | **Trung** | `e2e/conftest.py:92`, `e2e/conftest.py:111` | Còn 2 lệnh `time.sleep(2)` trong vòng lặp chờ Staging sẵn sàng ở `_check_staging_ready()`. Tuy không nằm trong test/page nhưng cần loại bỏ để đạt chuẩn 0 `time.sleep`. | Thay bằng `requests.adapters.HTTPAdapter` kết hợp `urllib3.util.retry.Retry` (hoặc polling bằng `threading.Event().wait()` / retry chuẩn) — không dùng `time.sleep`. |
| B3 | **Trung** | `e2e/conftest.py:242-270` | Chỉ hỗ trợ duy nhất trình duyệt Chrome (`_create_chrome_driver()`), không có tùy chọn `BROWSER=chrome|edge|firefox`. | Gộp `driver_factory` đa trình duyệt (Chrome/Edge/Firefox) dùng Selenium Manager từ Bản A. |
| B4 | **Trung** | `e2e/pages/*.py` (toàn bộ 6 Page Object) | Khai báo locator lẫn chung trong file Page Object, chưa tách thư mục `e2e/locators/` riêng theo chuẩn POM chặt chẽ. | Tách toàn bộ locator sang `e2e/locators/` và import vào `e2e/pages/*.py`. |
| B5 | **Trung** | `e2e/conftest.py:293-336` | Lưu toàn bộ ảnh chụp màn hình phẳng vào `e2e/reports/screenshots/<nodeid>_<step>.png`, chưa chia thư mục con theo từng luồng và chưa có timestamp (`e2e/reports/screenshots/<luồng>/<timestamp>_<bước>.png`). | Tổ chức lại đường dẫn chụp ảnh theo `e2e/reports/screenshots/<flow>/<YYYYMMDD_HHMMSS>_<step>.png` và vẫn nhúng base64 vào `e2e_report.html`. |
| B6 | **Trung** | Root repo (thiếu `run-e2e.sh`) | Có `run-e2e.bat` rất tiện trên Windows, nhưng thiếu `run-e2e.sh` cho macOS/Linux (ảnh hưởng yêu cầu chạy trên máy bất kỳ). | Bổ sung `run-e2e.sh` tương đương 100% các cờ (`--headless`, `--reset-db`, `-k`, `-m`). |
| B7 | **Thấp** | `e2e/requirements.txt:1-5` | Dùng dấu `>=` (không pin version), khiến khi tạo venv mới trên máy khác pip tự cài phiên bản mới hơn (`selenium 4.54.0`, `pytest 9.2.0`), tiềm ẩn lệch hành vi giữa các máy. | Pin cứng phiên bản đã kiểm chứng (`==`) trong `e2e/requirements.txt`. |
| B8 | **Thấp** | `e2e/conftest.py` (cleanup) | Đã reset cooldown/trustScore tốt nhưng chưa có cleanup best-effort cho các bài viết test tạo ra trong quá trình chạy. | Giữ hygiene reset của B và ghi chú rõ cơ chế reset DB (`--reset-db`) + hygiene tự động trong `README.md`. |

---

## 4. Kết luận & Chiến lược Gộp (Bước 4)

### Quyết định: Chọn **Bản B (`e2e/`)** làm nền tảng chính
Lý do dựa trên số liệu thực tế:
1. **Ổn định tuyệt đối:** Đạt **18/18 PASS (0% flaky)** qua 3 lần chạy liên tiếp không reset DB, nhanh hơn Bản A ~10% (`195s` vs `214.5s`). Bản A fail liên tục ở `E2E-03` do lỗi locator `[last()]`.
2. **Chất lượng kiểm thử & assertion vượt trội:** 25 assertion chặt chẽ (gấp đôi Bản A), phủ đúng nghiệp vụ thật ở cả 6 luồng (đặc biệt `E2E-01` OTP 6 số và `E2E-05` xem/react Story sinh Notification).
3. **Sẵn sàng vận hành cho team:** Đã có `_check_staging_ready()`, `_restore_seed_accounts_hygiene()`, `run-e2e.bat`, hỗ trợ `Keys.COMMAND` macOS và `.gitignore` sạch.

### Các điểm mạnh từ **Bản A (`e2e_selenium/`)** sẽ gộp sang bản hợp nhất (`e2e/` trên nhánh `test/e2e-merged`)
1. **Tách riêng `e2e/locators/`** để cấu trúc POM tách bạch hoàn toàn giữa Locator / Page / Test.
2. **Đưa toàn bộ tài khoản & cấu hình vào `.env` / `.env.example`** (không hardcode mật khẩu hay tài khoản trong `e2e/config.py`).
3. **Hỗ trợ đa trình duyệt (`BROWSER=chrome|edge|firefox`)** qua Selenium Manager (`e2e/utils/driver_factory.py`).
4. **Cấu trúc thư mục screenshot theo luồng + timestamp:** `e2e/reports/screenshots/<flow>/<timestamp>_<step>.png` kèm nhúng base64 vào `e2e/reports/e2e_report.html`.
5. **Loại bỏ 2 lệnh `time.sleep(2)`** trong `e2e/conftest.py` bằng `urllib3` `Retry` trên `requests.Session` (đạt **0 `time.sleep`** toàn bộ bộ test).
6. **Pin cứng version** trong `e2e/requirements.txt`, bổ sung **`run-e2e.sh`** cho macOS/Linux song song với `run-e2e.bat`, và cập nhật `e2e/README.md` chi tiết cho cả Windows (PowerShell/CMD) & macOS/Linux.
