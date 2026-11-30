# 🚀 Hướng dẫn CD Pipeline - WINGS

CD nằm ở [`.github/workflows/cd.yml`](../../.github/workflows/cd.yml), chạy sau CI ([`ci.yml`](../../.github/workflows/ci.yml)).

```mermaid
flowchart LR
    CI["CI thành công (push main/master/develop)"] --> P["prepare: env, tag, matrix"]
    TAG["Tag v* trên main"] --> P
    MAN["Chạy thủ công"] --> P
    P --> B["build-and-push: image lên GHCR"]
    P -.opt-in.-> M["database-migration"]
    B --> D["deploy: SSH + scripts/deploy.sh"]
    M -.-> D
    D --> H["Healthcheck /api/health = 200"]
    H -->|lỗi| R["Rollback về tag tốt trước đó"]
```

## 1. Kích hoạt

| Sự kiện | Môi trường | Ghi chú |
| :-- | :-- | :-- |
| CI xanh trên `main` / `master` | `production` | Chỉ nhận CI chạy bởi `push`, không nhận PR |
| CI xanh trên `develop` | `staging` | |
| Push tag `v*` | `production` | Tag **phải nằm trên `main`**, nếu không job fail |
| Chạy thủ công | chọn | Chọn môi trường, kiến trúc, migration |

CD luôn checkout **đúng commit đã qua CI** (`workflow_run.head_sha`).

> [!IMPORTANT]
> `workflow_run` chỉ kích hoạt khi `cd.yml` đã có trên nhánh mặc định (`main`). Cần merge file này vào `main` trước thì CD tự động mới chạy.

## 2. Kiến trúc triển khai

Repo variable `DEPLOY_STRATEGY` (hoặc input khi chạy tay), mặc định `monolith`:

| Giá trị | Compose | Image được build |
| :-- | :-- | :-- |
| `monolith` | `docker-compose.yml` + `docker-compose.prod.yml` | gateway, frontend, express, fastapi, ai-service |
| `microservices` | `docker-compose.microservices.yml` + `docker-compose.microservices.prod.yml` | gateway, frontend, fastapi, ai-service, user/post/moderation/notification-service |
| `build-only` | (không deploy) | tất cả 9 image |

Hai file `*.prod.yml` chỉ thêm `image:` trỏ về GHCR (`ghcr.io/<owner>/wings-<tên>:<tag>`) nên máy chủ **không build lại**, chạy đúng image CI đã dựng.

> [!NOTE]
> `microservices` dùng PostgreSQL chạy trong compose (`wings_dev`), còn `monolith` dùng `DATABASE_URL` (Supabase) trong `backend/.env`.

## 3. Cấu hình GitHub

Tạo 2 **Environments**: `staging` và `production` (Settings → Environments). Nên bật *Required reviewers* cho `production`.

**Secrets (đặt theo từng environment, để staging không ghi đè production):**

| Secret | Ý nghĩa |
| :-- | :-- |
| `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY` | Truy cập SSH (thiếu → chỉ build/push, bỏ qua deploy) |
| `SERVER_PORT` | Mặc định 22 |
| `SERVER_DEPLOY_PATH` | Mặc định `/opt/wings` |
| `DATABASE_URL` | Chỉ cần khi chạy migration thủ công |

**Variables (tùy chọn):** `DEPLOY_STRATEGY`, `HEALTH_URL` (mặc định `http://127.0.0.1:5000/api/health`), `AI_MODELS_ROOT` (mặc định `/opt/wings/models`), `AI_MODELS_RELEASE_TAG` (mặc định `models-v1`), `IMAGE_MODEL_URL`, `TEXT_MODEL_URL`, `PUBLIC_API_URL`.

`PUBLIC_API_URL` để **trống** là đúng: frontend gọi cùng origin, nginx proxy `/api/` sang `api-gateway`. Chỉ đặt khi API ở domain khác (giá trị được build cứng vào bundle).

## 4. Chuẩn bị máy chủ & Tự động tải Model AI

```text
<SERVER_DEPLOY_PATH>/
├── backend/.env              # BẮT BUỘC, tạo tay từ backend/.env.example (secret thật)
└── (CD tự upload compose + scripts/deploy.sh + config/tokenizer AI)
<AI_MODELS_ROOT>/             # mặc định /opt/wings/models (tự động tạo & tải nếu thiếu)
├── image_moderation/         # config.json + efficientnet_b1_best.pt
└── text_moderation/          # PhoBERT: config, tokenizer, model.safetensors
```

- Cài Docker + Docker Compose v2, mở cổng 80 (và 5000 nếu cần).
- Trọng số model (`efficientnet_b1_best.pt` ~26.5MB và `model.safetensors` ~540MB) bị `.gitignore` nên không nằm trong Docker image. Thay vì phải chép tay, chỉ cần tạo **GitHub Release** tag `models-v1` (lưu ý: không đặt tiền tố `v*` để tránh kích hoạt nhầm trigger release) và đính kèm 2 file trên vào mục Assets:
  - Lần deploy đầu tiên, `cd.yml` upload bộ `config.json`/tokenizer còn `scripts/deploy.sh` **tự động tải 2 file trọng số** vào `<AI_MODELS_ROOT>`; các lần deploy sau thấy đủ file sẽ bỏ qua ngay.
  - Ở máy local, thành viên nhóm có thể chạy `python scripts/download_models.py` để tự kéo đủ 2 model về.
- Kiểm tra nhanh trạng thái nạp 2 model sau khi deploy qua `GET /api/v1/moderate/status` (trả `all_models_loaded: true` khi cả `phobert` và `efficientnet-b1` đều nạp thành công).
- `deploy.sh` không tự tạo `backend/.env` từ file mẫu để tránh chạy production bằng giá trị giả.

## 5. Healthcheck và rollback

`scripts/deploy.sh` chờ tối đa ~3 phút cho `GET /api/health` trả **200** (mọi service UP; 207 nghĩa là còn service lỗi). Nếu thất bại: in log, tự động chạy lại **tag tốt gần nhất** (lưu ở `.deploy-state/`), rồi job báo đỏ.

## 6. Database migration

Mặc định **không tự chạy**. `npm run migrate` chạy `schema.sql` + `seed.sql` + `migrations/*.sql` mỗi lần, **không phù hợp với DB đang có dữ liệu**. Chỉ bật `run_migrations` khi chạy tay cho DB mới. Với DB hiện có, áp dụng migration thủ công như README mô tả.

## 7. Chạy tay trên máy chủ

```bash
# Dùng image từ GHCR
./scripts/deploy.sh --mode monolith --registry ghcr.io/<owner> --tag <tag>
# Build trực tiếp từ mã nguồn (dev / lần đầu)
./scripts/deploy.sh --mode microservices --build-local
```

> [!TIP]
> Nếu package GHCR chưa liên kết với repo hoặc máy chủ không pull được, đăng nhập sẵn bằng PAT có `read:packages` (`docker login ghcr.io`) rồi chạy lại.
