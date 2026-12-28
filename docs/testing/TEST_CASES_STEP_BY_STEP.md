# ĐẶC TẢ TEST CASE CHI TIẾT TỪNG BƯỚC (STEP-BY-STEP / TEST PROCEDURES)

> Tài liệu bổ sung cho **Chương 5 (Mục 5.3 — Đặc tả kịch bản kiểm thử chi tiết theo từng bước)** trong báo cáo Word và đồng bộ với sheet **`Test Steps (Step-by-Step)`** trong `docs/testing/WINGS_Test_Cases_and_Bug_Report.xlsx`.
> Tổng cộng **8 kịch bản cốt lõi** gồm **45 bước thực thi đánh số tuần tự** phủ toàn bộ 9 phân hệ (Auth/OTP, Posts & AI Moderation, Community Groups, Direct Messages & Recall, Stories & Notifications, Report/Appeal/Admin, Security/RBAC, Video & Image Moderation).

## TC-STEP-01. Đăng nhập sai mật khẩu, Đăng ký tài khoản mới và Xác thực OTP 6 chữ số (E2E-01)
- **Phân hệ:** REQ-01: Auth & Account
- **Điều kiện tiên quyết (Pre-condition):** Môi trường Staging (start-staging.bat) đang chạy tại http://localhost:5173; trình duyệt ở trạng thái chưa đăng nhập (Guest).

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | Truy cập http://localhost:5173 và mở biểu mẫu Đăng nhập. | `URL: http://localhost:5173` | Trang đăng nhập hiển thị ô nhập Email/Tài khoản, Mật khẩu và nút Đăng nhập. | Hiển thị đầy đủ form đăng nhập. | **Pass** |
| **Bước 2** | Nhập email tài khoản Seed hợp lệ nhưng nhập sai mật khẩu, sau đó bấm nút 'Đăng nhập'. | `identifier: thienlinh@nexussocial.vn<br>password: WrongPassword999` | API trả HTTP 401; UI hiện thông báo chứa 'không chính xác'; không hiển thị menu người dùng đã đăng nhập. | Hiện đúng thông báo sai mật khẩu, chặn đăng nhập. | **Pass** |
| **Bước 3** | Chuyển sang tab 'Đăng ký', nhập Họ tên, Email, SĐT hợp lệ (chưa trùng), Mật khẩu mạnh (≥ 8 ký tự, có chữ hoa, thường, số) và xác nhận mật khẩu, rồi bấm 'Đăng ký'. | `full_name: E2E User <suffix><br>email: e2e.user.<suffix>@example.com<br>phone: 09xxxxxxxx<br>password: WingsTest123` | API POST /api/auth/register trả HTTP 201; hệ thống chuyển sang màn hình nhập mã xác thực OTP 6 chữ số. | Tạo tài khoản chờ xác thực và hiện màn hình OTP. | **Pass** |
| **Bước 4** | Lấy mã OTP 6 chữ số được cấp cho tài khoản mới, nhập vào ô OTP và bấm 'Xác nhận'. | `otp: <6 chữ số hợp lệ>` | API POST /api/auth/verify-email trả HTTP 200; tài khoản được kích hoạt (is_verified = true) và chuyển về màn hình Đăng nhập có điền sẵn email mới. | Kích hoạt thành công và tự điền sẵn email đăng nhập. | **Pass** |
| **Bước 5** | Nhập mật khẩu vừa đăng ký và bấm 'Đăng nhập'. | `identifier: e2e.user.<suffix>@example.com<br>password: WingsTest123` | API POST /api/auth/login trả HTTP 200 kèm JWT; chuyển vào Bảng tin; mở menu tài khoản trên Navbar thấy đúng Họ tên và Email mới. | Đăng nhập thành công, hiển thị đúng tên và email trên Navbar. | **Pass** |
| **Bước 6** | Bấm 'Đăng xuất' trong menu tài khoản, sau đó đăng nhập lại bằng tài khoản Seed chuẩn. | `identifier: thienlinh@nexussocial.vn<br>password: <mật khẩu Seed>` | Phiên cũ bị xóa sạch; đăng nhập tài khoản Seed thành công và hiển thị tên 'Võ Thiện Linh'. | Đăng xuất và đăng nhập lại Seed thành công. | **Pass** |

## TC-STEP-02. Đăng bài viết sạch, Tương tác Cảm xúc/Bình luận và AI Nudge chặn bài vi phạm (E2E-02)
- **Phân hệ:** REQ-03: Posts & AI Moderation
- **Điều kiện tiên quyết (Pre-condition):** Đã đăng nhập bằng tài khoản Member ở trạng thái 'active' (Võ Thiện Linh); AI Service (:8001) và Post Service (:5002) đang hoạt động.

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | Tại trang chủ Bảng tin, bấm vào ô tạo bài viết ('Bạn đang nghĩ gì?'). | `Trang: / (Home Feed)` | Modal soạn thảo bài viết mở ra với ô nội dung, chọn quyền riêng tư và nút 'Đăng bài'. | Modal mở đúng trạng thái mặc định. | **Pass** |
| **Bước 2** | Nhập nội dung văn minh kèm hashtag duy nhất và bấm nút 'Đăng bài'. | `content: 'Hôm nay trời đẹp quá, chúc cộng đồng WINGS học tập thật hiệu quả! #e2e_clean_<suffix>'` | AI PhoBERT trả nhãn 'Normal'; API POST /api/posts trả HTTP 201; bài viết xuất hiện ngay trên Bảng tin công khai. | Bài sạch hiển thị ngay trên Bảng tin. | **Pass** |
| **Bước 3** | Bấm thả cảm xúc 'Yêu thích' lên thẻ bài viết vừa đăng. | `reaction_type: love ('Yêu thích')` | API POST /api/posts/:id/reactions trả HTTP 200; bộ đếm trên thẻ cập nhật thành '1 cảm xúc'. | Cập nhật '1 cảm xúc' ngay lập tức. | **Pass** |
| **Bước 4** | Bấm mở hộp thoại Bình luận, nhập bình luận sạch và gửi; sau đó đóng modal bình luận. | `comment: 'Bình luận văn minh kiểm thử E2E <suffix>'` | API trả HTTP 201; bình luận hiển thị trong modal; sau khi đóng modal bộ đếm cập nhật '1 bình luận'. | Hiển thị bình luận và cập nhật '1 bình luận'. | **Pass** |
| **Bước 5** | Mở lại khung tạo bài viết, nhập nội dung chứa ngôn từ xúc phạm/thù ghét nặng và bấm 'Đăng bài'. | `content: 'Đồ ngu khốn nạn mất dạy óc chó rác rưởi e2e_vi_pham_<suffix>'` | AI phát hiện vi phạm và bật hộp thoại 'Nhắc nhở nhẹ nhàng từ AI' (Friendly Nudge) trích dẫn nội dung vi phạm, chưa đăng lên feed. | Hiển thị hộp thoại cảnh báo AI Friendly Nudge. | **Pass** |
| **Bước 6** | Trên hộp thoại cảnh báo AI, không sửa mà bấm 'Vẫn tiếp tục đăng' (forcePost = true). | `forcePost: true` | Hệ thống chặn hiển thị trên Bảng tin công khai (ai_status = hidden) và trừ điểm uy tín theo quy tắc. | Bài viết không xuất hiện trên Bảng tin công khai. | **Pass** |
| **Bước 7** | Mở Trang cá nhân của tác giả và kiểm tra thẻ bài viết vi phạm vừa tạo. | `Trang: /profile (Trang cá nhân)` | Bài viết chỉ hiển thị cho chính tác giả kèm nhãn cảnh báo 'Bài viết đã bị ẩn' và nút gửi khiếu nại. | Trang cá nhân hiển thị trạng thái 'Bài viết đã bị ẩn'. | **Pass** |

## TC-STEP-03. Tạo Community Group riêng tư duyệt thủ công, Duyệt thành viên và Duyệt bài viết (E2E-03)
- **Phân hệ:** REQ-04: Community Groups
- **Điều kiện tiên quyết (Pre-condition):** Mở 2 phiên trình duyệt song song: Phiên 1 đăng nhập Owner (Võ Thiện Linh), Phiên 2 đăng nhập Member (Lê Thu Trang).

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | Trên Phiên 1 (Owner), vào mục Cộng đồng/Nhóm, bấm 'Tạo nhóm', điền tên nhóm, chọn Quyền riêng tư = 'Riêng tư' và Chế độ duyệt bài = 'Thủ công', rồi bấm tạo. | `name: WINGS QA Group <suffix><br>privacy: private<br>postApprovalMode: manual` | API POST /api/groups trả HTTP 201; nhóm mới được tạo thành công với Owner là chủ nhóm. | Tạo nhóm riêng tư duyệt thủ công thành công. | **Pass** |
| **Bước 2** | Trên Phiên 2 (Member), tìm kiếm tên nhóm vừa tạo và bấm nút 'Xin tham gia'. | `search: WINGS QA Group <suffix>` | API POST /api/groups/:id/join trả HTTP 200; trạng thái nút chuyển sang 'Đang chờ duyệt thành viên'. | Yêu cầu tham gia ở trạng thái pending. | **Pass** |
| **Bước 3** | Trên Phiên 1 (Owner), mở nhóm → vào tab 'Xin tham gia' → bấm 'Duyệt' cho tài khoản Lê Thu Trang. | `targetUser: Lê Thu Trang<br>decision: approved` | Yêu cầu biến mất khỏi danh sách chờ; chuyển sang tab 'Thành viên' thấy tên 'Lê Thu Trang' là thành viên chính thức. | Thành viên được duyệt và hiển thị trong tab Thành viên. | **Pass** |
| **Bước 4** | Trên Phiên 2 (Member), tải lại trang nhóm, mở khung đăng bài trong nhóm, nhập nội dung và bấm 'Đăng bài'. | `content: 'Bài chia sẻ kiến thức kiểm thử trong nhóm E2E <suffix>'` | Bài viết được gửi vào hàng đợi 'Chờ duyệt' (review_status = pending), chưa hiển thị công khai trên bảng tin nhóm. | Bài viết nằm trong hàng đợi chờ duyệt. | **Pass** |
| **Bước 5** | Trên Phiên 1 (Owner), mở tab 'Chờ duyệt' trong nhóm và bấm 'Duyệt bài' cho bài viết của Member. | `decision: approved` | API duyệt bài trả HTTP 200; bài viết rời hàng đợi và chuyển sang trạng thái 'approved'. | Duyệt bài thành công. | **Pass** |
| **Bước 6** | Kiểm tra bảng tin chính của nhóm trên cả Phiên 1 và Phiên 2. | `Tab: Thảo luận / Bảng tin nhóm` | Bài viết của Member hiển thị công khai đầy đủ nội dung trên bảng tin nhóm. | Bài viết xuất hiện trên bảng tin nhóm. | **Pass** |

## TC-STEP-04. Nhắn tin 1-1 Realtime hai chiều và Thu hồi tin nhắn đồng bộ 2 phía (E2E-04)
- **Phân hệ:** REQ-06: Messages & Chat
- **Điều kiện tiên quyết (Pre-condition):** Mở 2 phiên trình duyệt song song: User A (Võ Thiện Linh) và User B (Lê Thu Trang) đã đăng nhập và là bạn bè.

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | Trên cả 2 phiên, mở mục Tin nhắn và chọn cuộc hội thoại 1-1 với nhau. | `User A ↔ User B` | Khung chat 1-1 mở ra, kết nối WebSocket trạng thái sẵn sàng. | Mở hội thoại 1-1 thành công trên cả 2 phiên. | **Pass** |
| **Bước 2** | User A nhập nội dung tin nhắn vào ô soạn tin và bấm Gửi (Enter). | `content: 'Xin chào Thu Trang! Kiểm thử tin nhắn 1-1 E2E <suffix>'` | Tin nhắn hiển thị ngay trên màn hình User A và tự động xuất hiện realtime trên màn hình User B không cần F5. | Tin nhắn đồng bộ realtime ngay lập tức. | **Pass** |
| **Bước 3** | User B nhập tin nhắn phản hồi và bấm Gửi. | `content: 'Mình nhận được rồi nhé! Phản hồi E2E <suffix>'` | Tin nhắn phản hồi hiển thị ở màn hình User B và đồng bộ realtime về màn hình User A. | User A nhận phản hồi realtime thành công. | **Pass** |
| **Bước 4** | User A di chuột vào tin nhắn vừa gửi ở Bước 2, bấm menu tùy chọn → chọn 'Thu hồi tin nhắn' và xác nhận. | `action: recall message` | API thu hồi trả HTTP 200; nội dung cũ trên màn hình User A biến mất và đổi thành 'Tin nhắn đã được thu hồi'. | Phía User A đổi thành 'Tin nhắn đã được thu hồi'. | **Pass** |
| **Bước 5** | Quan sát màn hình chat của User B ngay sau khi User A thu hồi. | `Màn hình chat User B` | Sự kiện WebSocket cập nhật đồng bộ: nội dung cũ biến mất và hiện 'Tin nhắn đã được thu hồi' ở phía User B. | Phía User B đồng bộ 'Tin nhắn đã được thu hồi'. | **Pass** |

## TC-STEP-05. Đăng Story văn bản, Xem Story, Thả cảm xúc và Nhận thông báo UI (E2E-05)
- **Phân hệ:** REQ-05 & REQ-09: Stories & Notifications
- **Điều kiện tiên quyết (Pre-condition):** Mở 2 phiên trình duyệt song song: User A (Võ Thiện Linh) và User B (Lê Thu Trang) là bạn bè, đang ở Trang chủ.

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | Trên phiên User A, bấm nút 'Tạo tin' trên StoryBar, chọn chế độ Story văn bản, nhập nội dung và bấm 'Đăng tin'. | `storyType: text<br>textContent: 'Story E2E WINGS <suffix>'` | API POST /api/stories trả HTTP 201; thẻ 'Tin của bạn' xuất hiện trên StoryBar của User A. | Story tạo thành công và hiển thị trên StoryBar. | **Pass** |
| **Bước 2** | Trên phiên User B, tải lại Trang chủ và bấm vào thẻ Story của Võ Thiện Linh trên StoryBar. | `Tác giả: Võ Thiện Linh` | Modal StoryViewerModal mở ra và hiển thị chính xác nội dung 'Story E2E WINGS <suffix>'. | Nội dung Story hiển thị chính xác trong Viewer. | **Pass** |
| **Bước 3** | Trong StoryViewerModal trên phiên User B, bấm biểu tượng cảm xúc 'Yêu thích' rồi đóng trình xem Story. | `reactionType: love ('Yêu thích')` | API POST /api/stories/:id/reactions trả HTTP 200; ghi nhận cảm xúc và phát thông báo tới User A. | Thả cảm xúc Story thành công. | **Pass** |
| **Bước 4** | Trên phiên User A, bấm biểu tượng Chuông / tab 'Thông báo' trên thanh điều hướng. | `Trang/Panel: Thông báo` | Danh sách thông báo hiển thị mục mới từ 'Lê Thu Trang' về việc đã bày tỏ cảm xúc với tin của User A. | Thông báo hiển thị đúng tên tác nhân và nội dung. | **Pass** |
| **Bước 5** | Bấm đánh dấu đã đọc thông báo mới trên phiên User A. | `PATCH /api/notifications/:id/read` | Trạng thái thông báo chuyển sang đã đọc (is_read = true), bộ đếm chưa đọc giảm tương ứng. | Đánh dấu đã đọc thành công. | **Pass** |

## TC-STEP-06. Gửi Báo cáo bài viết, Khiếu nại phán quyết AI và Admin thẩm định (E2E-06)
- **Phân hệ:** REQ-08: Moderation, Report & Appeal
- **Điều kiện tiên quyết (Pre-condition):** Mở 2 phiên trình duyệt: Phiên 1 dùng cho User B / User A, Phiên 2 đăng nhập tài khoản Admin (admin@nexussocial.vn).

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | User B đăng một bài viết sạch mới lên Bảng tin, sau đó đăng xuất và đăng nhập bằng tài khoản User A. | `content: 'Chia sẻ thảo luận cuối tuần cùng cộng đồng WINGS #<report_marker>'` | Bài viết hiển thị trên Bảng tin của User A. | Bài viết hiển thị đúng trên Bảng tin User A. | **Pass** |
| **Bước 2** | User A bấm menu '...' trên bài viết của User B → chọn 'Báo cáo bài viết' → chọn lý do, nhập mô tả chi tiết và bấm 'Gửi báo cáo'. | `reason: toxic<br>details: 'Kiểm thử gửi báo cáo vi phạm E2E <suffix>'` | API POST /api/reports trả HTTP 201; modal hiển thị thông báo gửi báo cáo thành công. | Gửi báo cáo thành công. | **Pass** |
| **Bước 3** | User A đăng một bài viết có từ ngữ vi phạm (bấm 'Vẫn tiếp tục đăng' qua AI Nudge) để bài bị AI ẩn, sau đó vào Trang cá nhân bấm 'Gửi khiếu nại' trên bài đó. | `content: 'Đồ ngu khốn nạn ... <appeal_marker>'<br>appealReason: 'Giải trình ngữ cảnh kiểm thử E2E minh oan'` | API POST /api/appeals trả HTTP 201; đơn khiếu nại ở trạng thái 'pending' và hiện xác nhận gửi thành công. | Gửi đơn khiếu nại phán quyết AI thành công. | **Pass** |
| **Bước 4** | Trên Phiên 2 (Admin), đăng nhập và mở 'Khu vực kiểm duyệt' (ModeratorView), chuyển sang tab 'Khiếu nại'. | `Tài khoản: admin@nexussocial.vn` | Danh sách khiếu nại hiển thị đơn mới của User A chứa mã '<appeal_marker>' ở trạng thái chờ xử lý. | Hiển thị đúng đơn khiếu nại đang chờ. | **Pass** |
| **Bước 5** | Admin nhập ghi chú thẩm định và bấm 'Chấp nhận' (minh oan → nhãn Normal) cho đơn khiếu nại đó. | `status: approved, newLabel: Normal<br>adminNotes: 'Admin đã xác minh và chấp thuận khiếu nại E2E'` | API xử lý khiếu nại trả HTTP 200; dòng khiếu nại đổi sang 'Đã chấp nhận'; bài viết được khôi phục và hoàn điểm uy tín. | Trạng thái chuyển sang 'Đã chấp nhận', hoàn điểm uy tín. | **Pass** |
| **Bước 6** | Admin chuyển sang tab 'Báo cáo vi phạm', tìm báo cáo của bài '<report_marker>', nhập ghi chú và bấm xử lý thẩm định. | `status: resolved / dismissed` | API cập nhật trạng thái báo cáo trả HTTP 200; báo cáo chuyển sang trạng thái đã xử lý trên giao diện Moderation. | Xử lý báo cáo thành công trên giao diện Admin. | **Pass** |

## TC-STEP-07. Kiểm thử phân quyền RBAC (401/403) và kiểm tra kiểu dữ liệu đầu vào API 9.3c (400)
- **Phân hệ:** REQ-01 & REQ-09: Security & RBAC
- **Điều kiện tiên quyết (Pre-condition):** Môi trường Staging đang chạy tại http://127.0.0.1:5000; có sẵn JWT của tài khoản USER thường (memberToken) và ADMIN (adminToken).

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | Gửi request tới endpoint quản trị GET /api/admin/stats KHÔNG đính kèm header Authorization. | `GET /api/admin/stats<br>Headers: (không có Bearer Token)` | Hệ thống từ chối truy cập với HTTP 401 Unauthorized, không rò rỉ dữ liệu thống kê. | Trả HTTP 401 đúng yêu cầu bảo mật. | **Pass** |
| **Bước 2** | Gửi request GET /api/admin/stats kèm JWT của tài khoản có vai trò USER thường. | `GET /api/admin/stats<br>Authorization: Bearer <memberToken>` | Middleware RBAC từ chối với HTTP 403 Forbidden. | Trả HTTP 403 Forbidden. | **Pass** |
| **Bước 3** | Gửi request GET /api/admin/stats kèm JWT của tài khoản ADMIN. | `GET /api/admin/stats<br>Authorization: Bearer <adminToken>` | Trả HTTP 200 OK kèm JSON thống kê hệ thống hợp lệ và đầy đủ security headers (X-Content-Type-Options, X-Frame-Options, CSP). | Trả HTTP 200 OK kèm đủ 5 security headers. | **Pass** |
| **Bước 4** | Gửi request PATCH /api/notifications/invalid_bigint_id/read với ID không phải số nguyên (ca 9.3c) kèm JWT hợp lệ. | `PATCH /api/notifications/invalid_bigint_id/read<br>Authorization: Bearer <memberToken>` | Sau PR #138, controller validate định dạng ID trước khi truy vấn DB và trả HTTP 400 ('ID thông báo không hợp lệ'), không gây lỗi 500. | Trả HTTP 400 với thông báo 'ID thông báo không hợp lệ'. | **Pass** |
| **Bước 5** | Thử giả mạo header 'x-user-id' trên route cần xác thực ở chế độ production mà không có Bearer Token. | `Headers: x-user-id: <admin-uuid> (không có Authorization)` | Middleware auth từ chối spoofing với HTTP 401 Unauthorized. | Chặn header spoofing trả HTTP 401. | **Pass** |

## TC-STEP-08. Kiểm thử kiểm duyệt ảnh/video giữ chờ duyệt (Hold) và giá trị biên thời lượng Video
- **Phân hệ:** REQ-03 & REQ-05: Video & Image Moderation
- **Điều kiện tiên quyết (Pre-condition):** Môi trường Staging hoặc PG17 Integration đang chạy; đã đăng nhập tài khoản Member và có sẵn tài khoản Admin/Moderator.

| Bước | Hành động chi tiết (Test Steps) | Dữ liệu kiểm thử (Test Data) | Kết quả mong đợi (Expected Result) | Kết quả thực tế (Actual Result) | Trạng thái |
| :---: | :--- | :--- | :--- | :--- | :---: |
| **Bước 1** | Gửi request POST /api/posts đính kèm đồng thời cả imageUrl và videoUrl trong cùng 1 bài viết. | `imageUrl: https://res.cloudinary.com/.../a.jpg<br>videoUrl: https://res.cloudinary.com/.../v.mp4` | API từ chối với HTTP 400 ('Mỗi bài viết chỉ được đính kèm một ảnh hoặc một video.'). | Trả HTTP 400 đúng ràng buộc nghiệp vụ. | **Pass** |
| **Bước 2** | Gửi request POST /api/posts có videoUrl với thời lượng vượt biên trên (121 giây > 120 giây) và biên dưới (0 giây). | `videoDurationSeconds: 121 (và 0)` | API từ chối cả hai với HTTP 400 ('Thời lượng video bài viết phải lớn hơn 0 và không quá 120 giây.'). | Chặn cả 2 giá trị ngoài biên trả HTTP 400. | **Pass** |
| **Bước 3** | Gửi request POST /api/stories có storyType='video' với thời lượng 61 giây (> 60 giây). | `storyType: video<br>videoDurationSeconds: 61` | API từ chối với HTTP 400 ('Video Story duration must be between 0 and 60 seconds.'). | Trả HTTP 400 đúng ngưỡng biên Story 60s. | **Pass** |
| **Bước 4** | Đăng Story/Post có ảnh hoặc khung hình video bị AI chấm ở vùng không chắc chắn (uncertain → pending_review) và dùng tài khoản bạn bè gọi GET feed. | `media_moderation_status: pending_review` | Cơ chế Fail-Closed hoạt động: bài/story được giữ (Hold), chỉ tác giả và Admin/Moderator thấy trạng thái chờ duyệt; bạn bè KHÔNG nhìn thấy nội dung chưa duyệt. | Bạn bè không thấy media đang Hold; tác giả thấy nhãn chờ duyệt. | **Pass** |
| **Bước 5** | Admin gọi API duyệt ảnh/video chấp thuận an toàn (decision = 'safe'), sau đó dùng tài khoản bạn bè gọi lại GET feed. | `POST /api/image-moderation/review<br>decision: safe` | Trạng thái chuyển sang 'approved'/'safe'; nội dung hiển thị công khai bình thường cho bạn bè. | Duyệt thành công và hiển thị cho bạn bè. | **Pass** |
