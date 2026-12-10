# TÀI LIỆU THIẾT KẾ TEST CASE — HỘP ĐEN VÀ HỘP TRẮNG (TEST DESIGN)

**Dự án:** WINGS – Nền tảng mạng xã hội phòng chống bạo lực mạng  
**Mã tài liệu:** `WINGS-TD-2026-v1.0`  
**Ngày cập nhật:** `07/12/2026`  
**Tài liệu liên quan:**
- Kế hoạch kiểm thử và ma trận truy vết (RTM): [`docs/testing/TEST_PLAN_AND_RTM.md`](./TEST_PLAN_AND_RTM.md)
- Sổ quản lý test case và báo cáo lỗi (253 TCs / 25 Bugs): [`docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx`](./WINGS_Test_Cases_and_Bug_Report.xlsx)
- Báo cáo tổng kết kiểm thử: [`docs/testing/TEST_SUMMARY_REPORT.xlsx`](./TEST_SUMMARY_REPORT.xlsx)

---

## PHẦN I. THIẾT KẾ TEST CASE HỘP ĐEN (BLACK-BOX TESTING)

Các kỹ thuật hộp đen được áp dụng trực tiếp trên đặc tả nghiệp vụ và ràng buộc đầu vào của 9 phân hệ WINGS nhằm phát hiện lỗi kiểm tra biên, phân lớp dữ liệu và tổ hợp điều kiện phức tạp.

### 1. Phân vùng tương đương (EP) và phân tích giá trị biên (BVA)

#### 1.1. Bài toán 1: Kiểm tra dữ liệu đăng ký tài khoản (`REQ-01` — `RegisterRequest`)
**Đặc tả nguồn:** [`backend/app/schemas/auth.py`](../../backend/app/schemas/auth.py#L6-L73) (`POST /api/auth/register`):
- `full_name`: sau khi `strip()`, không được rỗng; độ dài hợp lệ từ **3 đến 30 ký tự**.
- `phone`: định dạng số điện thoại Việt Nam `^(0|\+84)(3|5|7|8|9)[0-9]{8}$` (10 chữ số, đầu `03/05/07/08/09` hoặc `+84...`).
- `password`: độ dài **$\ge 8$ ký tự**, có ít nhất 1 chữ hoa (`[A-Z]`), 1 chữ thường (`[a-z]`), 1 chữ số (`\d`), và khớp `confirm_password`.

**Bảng Phân vùng tương đương (EP):**

| Tham số | Mã vùng | Mô tả phân vùng | Hợp lệ? | Dữ liệu mẫu | Kết quả mong đợi |
| :--- | :---: | :--- | :---: | :--- | :--- |
| `full_name` | `EP-FN-1` | Chuỗi rỗng / chỉ khoảng trắng | Không | `"   "` | HTTP `422`: *"Vui lòng nhập tên hiển thị"* |
| `full_name` | `EP-FN-2` | Độ dài $1 \le L \le 2$ (quá ngắn) | Không | `"An"` | HTTP `422`: *"Tên hiển thị phải từ 3 - 30 kí tự"* |
| `full_name` | `EP-FN-3` | Độ dài $3 \le L \le 30$ (hợp lệ) | **Có** | `"Nguyễn Minh An"` | Chấp nhận, chuẩn hóa `strip()` |
| `full_name` | `EP-FN-4` | Độ dài $L > 30$ (quá dài) | Không | `"A" * 31` | HTTP `422`: *"Tên hiển thị phải từ 3 - 30 kí tự"* |
| `phone` | `EP-PH-1` | Bắt đầu `0` + đầu mạng VN `(3\|5\|7\|8\|9)` + 8 số | **Có** | `"0912345678"` | Hợp lệ, lưu `"0912345678"` |
| `phone` | `EP-PH-2` | Bắt đầu `+84` + `(3\|5\|7\|8\|9)` + 8 số | **Có** | `"+84912345678"` | Hợp lệ, chuẩn hóa về `"0912345678"` |
| `phone` | `EP-PH-3` | Sai đầu số (`01...`, `02...`) hoặc chứa chữ/đủ thiếu số | Không | `"0123456789"` / `"09123"` | HTTP `422`: *"Số điện thoại không đúng định dạng hợp lệ"* |
| `password` | `EP-PW-1` | $L < 8$ | Không | `"Abc1234"` | HTTP `422`: *"Mật khẩu bắt buộc 8 kí tự đổ lên..."* |
| `password` | `EP-PW-2` | $L \ge 8$ thiếu chữ hoa hoặc chữ thường hoặc chữ số | Không | `"abcdef12"` / `"ABCDEF12"` / `"Abcdefgh"` | HTTP `422` tương ứng quy tắc thiếu ký tự |
| `password` | `EP-PW-3` | $L \ge 8$, đủ Hoa + Thường + Số, `confirm_password != password` | Không | `"Password123"` vs `"Password124"` | HTTP `422`: *"Mật khẩu xác nhận không khớp"* |
| `password` | `EP-PW-4` | $L \ge 8$, đủ Hoa + Thường + Số, `confirm_password == password` | **Có** | `"Password123"` | Hợp lệ, băm bcrypt |

**Bảng Giá trị biên (BVA — 3 giá trị quanh biên `full_name` `[3, 30]` và `password` `[8, ∞)`):**

| Test Design ID | Trường | Giá trị biên kiểm tra | Loại điểm biên | Kết quả mong đợi | Ánh xạ Test trong Repo |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TD-BVA-01` | `full_name` | `""` (0 ký tự) / `"  "` | Biên rỗng | `422 ValidationError` | `test_auth_account_integration.py` / `TC_01_002` |
| `TD-BVA-02` | `full_name` | `len = 2` (`"An"`) | Dưới biên min ($min - 1$) | `422 ValidationError` | `test_auth_service_unit.py` |
| `TD-BVA-03` | `full_name` | `len = 3` (`"Anh"`) | Đúng biên min ($min$) | **Pass** (chấp nhận) | `test_auth_service_unit.py` |
| `TD-BVA-04` | `full_name` | `len = 4` (`"Minh"`) | Trên biên min ($min + 1$) | **Pass** (chấp nhận) | `test_auth_service_unit.py` |
| `TD-BVA-05` | `full_name` | `len = 29` (`"A"*29`) | Dưới biên max ($max - 1$) | **Pass** (chấp nhận) | `test_auth_service_unit.py` và integration |
| `TD-BVA-06` | `full_name` | `len = 30` (`"A"*30`) | Đúng biên max ($max$) | **Pass** (chấp nhận) | `test_auth_service_unit.py` và integration |
| `TD-BVA-07` | `full_name` | `len = 31` (`"A"*31`) | Vượt biên max ($max + 1$) | `422 ValidationError` | `test_auth_service_unit.py` và integration |
| `TD-BVA-08` | `password` | `len = 7` (`"Pass12a"`) | Dưới biên min ($8 - 1$) | `422 ValidationError` | `test_auth_service_unit.py` / `TC_01_*` |
| `TD-BVA-09` | `password` | `len = 8` (`"Pass12ab"`) | Đúng biên min ($8$) | **Pass** (chấp nhận) | `test_auth_service_unit.py` |

---

#### 1.2. Bài toán 2: Phân hạng điểm uy tín người dùng (`REQ-08` — `getTrustTier(score)`)
**Đặc tả nguồn:** [`backend/src/services/trustScoreService.js`](../../backend/src/services/trustScoreService.js#L11-L24) (`TRUST_TIERS`):
- `90 – 100`: `good` (Thành viên xuất sắc)
- `70 – 89`: `fair` (Bình thường)
- `50 – 69`: `warning` (Cảnh báo)
- `< 50` (`0 – 49`): `restricted` (Hạn chế / Nguy cơ bị khóa)

**Bảng giá trị biên và phân vùng (`EP + BVA`):**

| Test Design ID | Input `score` | Phân vùng (EP) | Điểm biên (BVA) | Output mong đợi | Ánh xạ Test trong Repo |
| :--- | :---: | :--- | :--- | :---: | :--- |
| `TD-BVA-10` | `-1` / `0` | `< 50` (Dưới/biên dưới thang điểm) | Biên dưới $0$ | `'restricted'` | `backend/tests/unit/trust-score-service.unit.test.js` |
| `TD-BVA-11` | `49` | `0..49` | Sát dưới biên $50$ ($50-1$) | `'restricted'` | `backend/tests/unit/trust-score-service.unit.test.js` |
| `TD-BVA-12` | `50` | `50..69` | Đúng biên dưới `WARNING` | `'warning'` | `backend/tests/unit/trust-score-service.unit.test.js` |
| `TD-BVA-13` | `69` | `50..69` | Sát dưới biên $70$ ($70-1$) | `'warning'` | `backend/tests/unit/trust-score-service.unit.test.js` |
| `TD-BVA-14` | `70` | `70..89` | Đúng biên dưới `FAIR` | `'fair'` | `backend/tests/unit/trust-score-service.unit.test.js` |
| `TD-BVA-15` | `89` | `70..89` | Sát dưới biên $90$ ($90-1$) | `'fair'` | `backend/tests/unit/trust-score-service.unit.test.js` |
| `TD-BVA-16` | `90` | `90..100` | Đúng biên dưới `GOOD` | `'good'` | `backend/tests/unit/trust-score-service.unit.test.js` |
| `TD-BVA-17` | `100` | `90..100` | Biên trên thang điểm | `'good'` | `backend/tests/unit/trust-score-service.unit.test.js` |

*(Ngoài ra trong DB, `applyTrustPenalty` bảo vệ biên dưới bằng `GREATEST(0, COALESCE(trust_score, 100) - amount)` tại `trustScoreService.js:95` để điểm uy tín không bao giờ âm, và `calculateTrustDeduction` giới hạn mức trừ tối đa ở trần `50` điểm qua `Math.min(50, ...)` tại dòng 52).*

---

### 2. Kỹ thuật Bảng quyết định (Decision Table Testing)

#### 2.1. Bảng quyết định 1: Kết hợp kiểm duyệt đa phương thức (`harmonizeModeration`)
**Đặc tả nguồn:** [`backend/src/utils/moderationHarmonizer.js`](../../backend/src/utils/moderationHarmonizer.js#L15-L132)  
Hàm kết hợp nhãn văn bản từ PhoBERT (`textMod.label`: `Violence`, `Hate Speech`, `Toxic`, `Normal`) và kết quả ảnh từ EfficientNet (`isImageViolence`, `isImageNsfw`, theo ngưỡng `violence_reject >= 0.8`, `nsfw_blur >= 0.7`, ngoại trừ khi ảnh ở trạng thái `sensitive`/`pending_review` thì không ép `isImageViolence`).

| Điều kiện / Hành động | R1 | R2 | R3 | R4 | R5 | R6 | R7 | R8 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **C1:** `textMod.label` | `Violence` | `Violence` | Khác `Violence` | `Hate Speech` | `Toxic` | `Toxic` | `Normal` | `Normal` |
| **C2:** `isImageViolence` | True | False | **True** | False | False | False | False | False |
| **C3:** `isImageNsfw` | * | * | * | * (T/F) | **True** | False | **True** | False |
| **A1:** `finalLabel` | `'Violence'` | `'Violence'` | `'Violence'` | `'Hate Speech'` | `'Toxic'` | `'Toxic'` | `'Toxic'` | `'Normal'` |
| **A2:** `aiStatus` | `'hidden'` | `'hidden'` | `'hidden'` | `'hidden'` | `'approved'` | `'approved'` | `'approved'` | `'approved'` |
| **A3:** `isHidden` / `isSoftHidden` | True / False | True / False | True / False | True / False | False / **True** | False / **True** | False / **True** | False / False |
| **A4:** `applyCooldown` (`10` phút) | **True (`10`)** | **True (`10`)** | False (`0`) | False (`0`) | False (`0`) | False (`0`) | False (`0`) | False (`0`) |
| **A5:** `notificationMessage` | Có (Bạo lực) | Có (Bạo lực) | Có (Bạo lực) | Có (Thù ghét) | `null` | `null` | `null` | `null` |
| **Ánh xạ Test (`unit`)** | `moderation-clients-and-helpers.unit.test.js` | `moderation-rules.test.js` | `moderation-clients-and-helpers.unit.test.js` | `moderation-rules.test.js` | `moderation-clients-and-helpers.unit.test.js` | `moderation-rules.test.js` | `moderation-clients-and-helpers.unit.test.js` | `moderation-clients-and-helpers.unit.test.js` |

> **Ý nghĩa kiểm thử:** Bảng quyết định chứng minh rõ ưu tiên phân cấp không xung đột: **Cấp 1 (Violence) > Cấp 2 (Hate Speech) > Cấp 3 (Toxic/NSFW) > Cấp 4 (Normal)**, đồng thời phân biệt chính xác quy tắc *chỉ phạt cooldown 10 phút khi `textLabel === 'Violence'`*.

---

#### 2.2. Bảng quyết định 2: Chính sách hiển thị trạng thái kiểm duyệt ảnh theo người xem (`formatImageModerationForViewer`)
**Đặc tả nguồn:** [`backend/src/services/imageModerationResponse.js`](../../backend/src/services/imageModerationResponse.js#L1-L46)  
Áp dụng cho rủi ro **R1** và **R2** (Fail-Closed: tuyệt đối không làm lộ ảnh đang chờ duyệt hoặc bị giữ cho bạn bè hay người lạ xem).

| Điều kiện / Kết quả | R1 | R2 | R3 | R4 | R5 | R6 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **C1:** Có `imageModeration.status`? | False | True | True | True | True | True |
| **C2:** `status` thuộc nhóm nào? | — | `pending_review` / `rejected_hold` / `rejected_admin` / `appeal_pending` / `rejected_final` | `pending_review` / `rejected_hold` / `rejected_admin` / `appeal_pending` | `rejected_final` | `sensitive` | `safe` (hoặc `sensitive` khi không phải author) |
| **C3:** `isAuthor` (`authorId == viewerId`)? | * | **False** (Người xem khác) | **True** (Tác giả) | **True** (Tác giả) | **True** (Tác giả) | **False** (hoặc True với `safe`) |
| **Kết quả trả về** | `null` | **`null` (Fail-Closed)** | Object có `noticeText`, `noticeType = status`, **`canAppeal = (status in ['rejected_admin', 'rejected_hold'])`** | **`null`** (tác giả cũng không còn quyền appeal cuối) | Object có `status: 'sensitive'`, `noticeType: 'sensitive_author'`, `noticeText` | Object công khai `{ ...publicFields, status }` |
| **Ánh xạ Test** | `image-moderation-response.test.js` | `image-moderation-response.test.js` và `TC_08_*` | `image-moderation-response.test.js` | `image-moderation-response.test.js` | `image-moderation-response.test.js` | `image-moderation-response.test.js` |

---

## PHẦN II. THIẾT KẾ TEST CASE HỘP TRẮNG (WHITE-BOX TESTING)

Thực hiện kiểm thử luồng điều khiển (**Control Flow Graph — CFG**), tính **độ phức tạp chu trình Cyclomatic $V(G)$**, xác định **tập đường đi cơ bản (Basis Paths)** và kiểm chứng **độ phủ câu lệnh / nhánh (Statement / Branch Coverage)**.

### 1. Đồ thị luồng điều khiển (CFG) — Hàm `FriendService.follow_user` (`REQ-02`)

**Mã nguồn thực tế:** [`backend/app/services/friend_service.py`](../../backend/app/services/friend_service.py#L48-L82)

```python
48: def follow_user(current_user_id: str, target_user_id: str, db: Session) -> FriendshipActionResponse:
50:     if current_user_id == target_user_id:                               # Node D1
51:         raise HTTPException(400, "Không thể tự theo dõi chính mình")      # Node E1
56:     target_user = db.query(User).filter(User.id == target_user_id).first() # Node N2
57:     if not target_user:                                                 # Node D2
58:         raise HTTPException(404, "Không tìm thấy người dùng này")         # Node E2
63:     blocked = db.query(Friendship).filter(... status=="blocked").first()   # Node N3
70:     if blocked:                                                         # Node D3
71:         raise HTTPException(403, "Không thể theo dõi do tài khoản đã bị chặn") # Node E3
76:     FriendService._ensure_follow(current_user_id, target_user_id, db)   # Node N4
77:     db.commit()
78:     return FriendshipActionResponse(success=True, ...)
```

**Sơ đồ CFG (`follow_user`):**

```mermaid
flowchart TD
    N1["1. Nhận (current_user_id, target_user_id, db)"] --> D1{"2. current_user_id == target_user_id?"}
    D1 -- True --> E1["3. raise HTTP 400"]
    E1 --> Exit(["11. Exit"])
    D1 -- False --> N2["4. Query target_user trong bảng users"]
    N2 --> D2{"5. not target_user?"}
    D2 -- True --> E2["6. raise HTTP 404"]
    E2 --> Exit
    D2 -- False --> N3["7. Query quan hệ blocked trong friendships"]
    N3 --> D3{"8. blocked != None?"}
    D3 -- True --> E3["9. raise HTTP 403"]
    E3 --> Exit
    D3 -- False --> N4["10. _ensure_follow + db.commit + return 200 OK"]
    N4 --> Exit
```

**Tính Độ phức tạp Cyclomatic $V(G)$:**
- Số nút $N = 11$ (Nút `1` đến `11`).
- Số cạnh $E = 13$.
- Số nút quyết định nhị phân $P = 3$ (`D1`, `D2`, `D3`).
- Công thức 1: $V(G) = E - N + 2 = 13 - 11 + 2 = 4$.
- Công thức 2: $V(G) = P + 1 = 3 + 1 = 4$.

**Tập đường đi cơ bản (4 Basis Paths) và thiết kế test case (đạt 100% Statement và 100% Branch Coverage trên `follow_user`):**

| Path ID | Đường đi qua các nút CFG | Điều kiện nhánh cần thỏa | Input mô phỏng | Kết quả mong đợi | Test Case thực thi |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Path 1** | `1 → 2 → 3 → 11` | `D1 = True` | `current_user_id == target_user_id` | HTTP `400`: Không thể tự theo dõi chính mình | `test_friend_service_unit.py` / `TC_02_019` |
| **Path 2** | `1 → 2 → 4 → 5 → 6 → 11` | `D1 = False`, `D2 = True` | `target_user_id` không tồn tại trong DB | HTTP `404`: Không tìm thấy người dùng này | `test_friend_service_unit.py` / `TC_02_025` |
| **Path 3** | `1 → 2 → 4 → 5 → 7 → 8 → 9 → 11` | `D1 = False`, `D2 = False`, `D3 = True` | Hai user tồn tại nhưng có bản ghi `status='blocked'` | HTTP `403`: Không thể theo dõi do bị chặn | `test_friend_service_unit.py` / `TC_02_*` |
| **Path 4** | `1 → 2 → 4 → 5 → 7 → 8 → 10 → 11` | `D1 = False`, `D2 = False`, `D3 = False` | Hai user hợp lệ, chưa chặn | `200 OK`, tạo bản ghi `user_follows` (`is_following: true`) | `test_friends_api_integration.py` / `TC_02_020` |

*(Ghi chú mở rộng: Trong `_ensure_follow` dòng 25–33 có thêm 1 nhánh kiểm tra `if not exists:` để bảo đảm tính idempotent khi bấm Follow lặp lại — được phủ đồng thời bởi test gọi `follow_user` 2 lần liên tiếp trong `test_friends_api_integration.py` -> `TC_02_021`.)*

---

### 2. Đồ thị luồng điều khiển (CFG) — Hàm `formatImageModerationForViewer` (`REQ-08`)

**Mã nguồn thực tế:** [`backend/src/services/imageModerationResponse.js`](../../backend/src/services/imageModerationResponse.js#L6-L46)

```mermaid
flowchart TD
    S(["1. Start (imageModeration, contentType, authorId, viewerId)"]) --> D1{"2. !imageModeration?.status?"}
    D1 -- True --> R1["3. return null"]
    R1 --> End(["13. Exit"])
    D1 -- False --> D2{"4. REVIEW_ONLY && !authorCanSeeReview?"}
    D2 -- True --> R2["5. return null (Fail-Closed)"]
    R2 --> End
    D2 -- False --> D3{"6. !safe/sensitive && !authorCanSeeReview?"}
    D3 -- True --> R3["7. return null (rejected_final)"]
    R3 --> End
    D3 -- False --> D4{"8. !authorCanSeeReview?"}
    D4 -- True --> D5{"9. isAuthor && status == 'sensitive'?"}
    D5 -- True --> R4["10. return sensitive_author + noticeText"]
    R4 --> End
    D5 -- False --> R5["11. return publicFields + status"]
    R5 --> End
    D4 -- False --> R6["12. return author review + canAppeal"]
    R6 --> End
```

**Tính Độ phức tạp Cyclomatic $V(G)$:**
- Số nút $N = 13$, số cạnh $E = 17$, số nút quyết định $P = 5$ (`D1` → `D5`).
- $V(G) = E - N + 2 = 17 - 13 + 2 = 6 = P + 1$.

**6 đường đi cơ bản (Basis Paths) đạt 100% Statement và Branch Coverage:**

| Path ID | Đường đi CFG | Điều kiện kích hoạt | Đầu ra mong đợi | Ánh xạ Test |
| :--- | :--- | :--- | :--- | :--- |
| **Path 1** | `1 → 2 → 3 → 13` | `imageModeration == null` | `null` | `image-moderation-response.test.js` |
| **Path 2** | `1 → 2 → 4 → 5 → 13` | `status='pending_review'`, `viewer != author` | `null` (chặn rò rỉ) | `image-moderation-response.test.js` |
| **Path 3** | `1 → 2 → 4 → 6 → 7 → 13` | `status='rejected_final'`, `viewer == author` | `null` (không cho appeal lại) | `image-moderation-response.test.js` |
| **Path 4** | `1 → 2 → 4 → 6 → 8 → 9 → 10 → 13` | `status='sensitive'`, `viewer == author` | `noticeType: 'sensitive_author'` | `image-moderation-response.test.js` |
| **Path 5** | `1 → 2 → 4 → 6 → 8 → 9 → 11 → 13` | `status='safe'` (hoặc `'sensitive'` với người xem khác) | `{ ...publicFields, status }` | `image-moderation-response.test.js` |
| **Path 6** | `1 → 2 → 4 → 6 → 8 → 12 → 13` | `status='rejected_hold'`, `viewer == author` | `noticeType: 'rejected_hold'`, `canAppeal: true` | `image-moderation-response.test.js` |

---

### 3. Đồ thị luồng điều khiển (CFG) — Hàm `calculateTrustDeduction` (`REQ-08`)

**Mã nguồn thực tế:** [`backend/src/services/trustScoreService.js`](../../backend/src/services/trustScoreService.js#L29-L57)

```mermaid
flowchart TD
    N1["1. Tra textPenalty và imagePenalty từ Map (mặc định 0)"] --> D1{"2. textPenalty > 0?"}
    D1 -- False --> N5["5. return Math.max(textPenalty, imagePenalty)"]
    D1 -- True --> D2{"3. imagePenalty > 0?"}
    D2 -- False --> N5
    D2 -- True --> N4["4. return min(50, round(max * 1.4))"]
    N4 --> Exit(["6. Exit"])
    N5 --> Exit
```

- Số nút $N = 6$, số cạnh $E = 7$, số nút điều kiện nguyên tử $P = 2$ (`textPenalty > 0`, `imagePenalty > 0`).
- $V(G) = 7 - 6 + 2 = 3 = P + 1$.
- **3 Basis Paths:**
  1. `1 → 2(F) → 5 → 6`: `('Normal', 'safe')` → `0`; `('Normal', 'sensitive')` → `10`.
  2. `1 → 2(T) → 3(F) → 5 → 6`: `('Hate Speech', 'safe')` → `20`.
  3. `1 → 2(T) → 3(T) → 4 → 6`: `('Toxic', 'sensitive')` → `round(10 * 1.4) = 14`; `('Violence', 'rejected')` → `min(50, round(35 * 1.4)) = 50`.
- **Kết quả đo độ phủ thực tế trên `trustScoreService.js`:** `100% Statements` / `97.72% Branches` / `100% Functions` / `100% Lines` (xem [`backend/tests/unit/trust-score-service.unit.test.js`](../../backend/tests/unit/trust-score-service.unit.test.js)).

---

### 4. Tổng hợp kết quả độ phủ mã nguồn thực tế

| Thành phần | Công cụ và ngưỡng CI | Kết quả đọc từ HTML (`08/12/2026`) | Kết luận |
| :--- | :--- | :--- | :---: |
| **Frontend React 19 và Utils** | Vitest (`v8`), `npm run test:coverage` | **1.523/1.523 tests** (`110 files`) — Stmts **`88.55%`**, Funcs **`88.18%`**, Lines **`90.63%`**, Branch `75.49%` | **PASS theo CI gate hiện tại: Lines ≥90%, Stmts/Funcs ≥85%** |
| **Backend Node.js và `services/*` Unit** | Vitest (`v8`), `npm run test:vitest:unit` (94 file scope chung) | **404/404 tests** (`82 files`) — Stmts **`90.30%`**, Branches **`77.64%`**, Funcs **`93.80%`**, Lines **`91.88%`** | **PASS (CI Gate)** |
| **Backend Node.js PG17 Integration** | Vitest (`v8`), `npm run test:vitest:integration` | **40 tests** — Stmts `90.01%`, Branches `76.41%`, Funcs `93.01%`, Lines `91.80%` | **PASS (CI Gate)** |
| **Python FastAPI PG17 Integration** | Pytest + `pytest-cov` (`-m integration`) | **50/50 tests** — `3.448` Stmts, `319` Miss → Coverage `90.75%` | **PASS (>=90%)** |
| **Python FastAPI và AI Policy Unit** | Pytest + `pytest-cov` (`--cov-fail-under=90`) | **99/99 tests** — `3.506` Stmts, `318` Miss → Total Coverage **`90.93%`** | **PASS (CI Gate)** |
| **API Gateway Routing** | Node Test Runner (`node --test`) | **5/5 tests** passed | **PASS** |
