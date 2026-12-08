# Security Test Cases

| ID | Mục tiêu | Kết quả |
|---|---|---|
| SEC-T01 | Gateway chỉ cấp CORS cho allowlist | PASS: 2 gateway unit tests |
| SEC-T02 | CORS preflight/headers không wildcard | PASS staging: allowed 204, untrusted 403 |
| SEC-T03 | Story group ID không truy vấn DB | PASS: invalid ID 400; seed UUID request PASS |
| SEC-T04 | Online status UUID hợp lệ và group ID bị từ chối | PASS: Python integration 1 test |
| SEC-T05 | Notification ID không hợp lệ | PASS: controller unit test, 400 |
| SEC-T06 | Security headers | PASS staging curl: CSP/nosniff/frame/referrer/permissions |
| SEC-T07 | Video/Story regression | PASS trong backend Node unit suite 427/427 |
| SEC-T08 | ZAP Passive After Fix | NOT EXECUTED |
| SEC-T09 | Newman 228 requests | PASS: 228 requests, 700 assertions, 0 failed |
| SEC-T10 | Python/FastAPI + PostgreSQL test DB | PASS 86/86; coverage `app/` 95% |
| SEC-T11 | Frontend regression/build | PASS 286/286; build PASS |
| SEC-T12 | Dependency audit | `pip-audit` PASS; npm còn 1 frontend/3 backend High đã ghi nhận |
| SEC-T13 | Gateway không lộ lỗi proxy | PASS source review; cần staging 503 retest |
| SEC-T14 | Credential runtime không nằm trong Compose/startup | PASS source review; cần rotate credential cũ ngoài Git |
| SEC-T15 | Gateway health and service readiness | PASS: health 200, 6/6 services UP |
| SEC-T16 | ZAP proxy forwarding | PASS: proxy `127.0.0.1:8090`, 4/4 staging URLs HTTP 200 |

## Video moderation security cases

| ID | Mục tiêu | Kết quả |
|---|---|---|
| VIDEO-SEC-01..03,10 | Mọi frame dưới Violence 0.80 và NSFW 0.75 | PASS: auto-approved |
| VIDEO-SEC-04,06,08,16 | Violence bằng/vượt 0.80 hoặc frame bạo lực đơn lẻ | PASS: không auto-approve, reject flow |
| VIDEO-SEC-05,07,09,16 | NSFW bằng/vượt 0.75 hoặc frame nhạy cảm đơn lẻ | PASS: không auto-approve, hidden flow |
| VIDEO-SEC-11..15,19 | Empty/incomplete frame, thiếu score, score lỗi, AI failure | PASS: pending_review fail-closed |
| VIDEO-SEC-17..18,20 | Không tạo review/penalty chỉ vì score dưới ngưỡng; giữ moderation độc lập | PASS |
| VIDEO-SEC-STORY-01 | Story dùng cùng 2 FPS và boundary policy | PASS |

Tổng kiểm thử video mới: 50/50 PASS trong Node unit suite.
