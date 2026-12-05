#!/usr/bin/env bash
# ==============================================================================
# WINGS - Script triển khai trên máy chủ (được CD upload và gọi qua SSH,
# cũng có thể chạy tay). Đặt tại <DEPLOY_PATH>/scripts/deploy.sh.
#
# Chế độ registry (mặc định): kéo image dựng sẵn từ GHCR theo --tag, healthcheck,
# tự động rollback về tag chạy thành công trước đó nếu healthcheck thất bại.
# Chế độ --build-local: build trực tiếp từ mã nguồn bằng compose gốc (dev/lần đầu).
# ==============================================================================
set -euo pipefail

MODE="monolith"                 # monolith | microservices
IMAGE_PREFIX="${IMAGE_PREFIX:-}" # ví dụ: ghcr.io/<owner>
IMAGE_TAG="${IMAGE_TAG:-}"
BUILD_LOCAL=false
HEALTH_URL="http://127.0.0.1:5000/api/health"
HEALTH_RETRIES=36
HEALTH_INTERVAL=5

AI_MODELS_REPO="${AI_MODELS_REPO:-Vo-Thien-Linh/WingsAI-CyberShield}"
AI_MODELS_RELEASE_TAG="${AI_MODELS_RELEASE_TAG:-models-v1}"
IMAGE_MODEL_URL="${IMAGE_MODEL_URL:-https://github.com/${AI_MODELS_REPO}/releases/download/${AI_MODELS_RELEASE_TAG}/efficientnet_b1_best.pt}"
TEXT_MODEL_URL="${TEXT_MODEL_URL:-https://github.com/${AI_MODELS_REPO}/releases/download/${AI_MODELS_RELEASE_TAG}/model.safetensors}"

usage() {
  cat <<'EOF'
Cách dùng: scripts/deploy.sh [tùy chọn]
  --mode <monolith|microservices>  Kiến trúc triển khai (mặc định: monolith)
  --registry <prefix>              Tiền tố image, ví dụ ghcr.io/<owner>   (hoặc env IMAGE_PREFIX)
  --tag <tag>                      Tag image cần chạy, ví dụ a1b2c3d     (hoặc env IMAGE_TAG)
  --build-local                    Build từ mã nguồn thay vì kéo image từ registry
  --health-url <url>               URL healthcheck (mặc định http://127.0.0.1:5000/api/health)
  -h, --help                       Hiển thị trợ giúp
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)         MODE="$2"; shift 2 ;;
    --registry)     IMAGE_PREFIX="$2"; shift 2 ;;
    --tag)          IMAGE_TAG="$2"; shift 2 ;;
    --build-local)  BUILD_LOCAL=true; shift ;;
    --health-url)   HEALTH_URL="$2"; shift 2 ;;
    -h|--help)      usage; exit 0 ;;
    *) echo "Tham số không hợp lệ: $1" >&2; usage; exit 1 ;;
  esac
done

cd "$(dirname "${BASH_SOURCE[0]}")/.."
ROOT="$(pwd)"

case "$MODE" in
  monolith)       BASE_FILE="docker-compose.yml";               PROD_FILE="docker-compose.prod.yml" ;;
  microservices)  BASE_FILE="docker-compose.microservices.yml"; PROD_FILE="docker-compose.microservices.prod.yml" ;;
  *) echo "❌ --mode phải là monolith hoặc microservices" >&2; exit 1 ;;
esac

STATE_DIR="$ROOT/.deploy-state"
STATE_FILE="$STATE_DIR/last_good_tag.$MODE"
mkdir -p "$STATE_DIR"

echo "🚀 WINGS deploy | mode=$MODE | build-local=$BUILD_LOCAL | dir=$ROOT"

# ---- Kiểm tra điều kiện tiên quyết -------------------------------------------
command -v docker >/dev/null || { echo "❌ Chưa cài Docker" >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "❌ Chưa cài Docker Compose v2" >&2; exit 1; }
[ -f "$BASE_FILE" ] || { echo "❌ Thiếu $BASE_FILE" >&2; exit 1; }

# backend/.env chứa secret thật (DATABASE_URL, JWT_SECRET_KEY, Cloudinary, SMTP...).
# Không tự sao chép từ .env.example để tránh chạy production bằng giá trị giả.
if [ ! -f backend/.env ]; then
  echo "❌ Thiếu $ROOT/backend/.env. Hãy tạo từ backend/.env.example và điền giá trị thật." >&2
  exit 1
fi

# ---- Đồng bộ cấu hình & tự động tải trọng số AI nếu thiếu --------------------
download_github_release_asset_private() {
  local asset_name="$1" out_file="$2"
  [ -n "${GHCR_TOKEN:-}" ] || return 1
  local api_url="https://api.github.com/repos/${AI_MODELS_REPO}/releases/tags/${AI_MODELS_RELEASE_TAG}"
  local release_json asset_api_url
  release_json="$(curl -fsSL -H "Authorization: Bearer $GHCR_TOKEN" -H "Accept: application/vnd.github+json" "$api_url" 2>/dev/null)" || return 1
  asset_api_url="$(printf '%s\n' "$release_json" | grep -B3 "\"name\": *\"${asset_name}\"" | grep '"url": *"https://api.github.com/repos/.*/releases/assets/' | head -n1 | sed -E 's/.*"url": *"([^"]+)".*/\1/')"
  [ -n "$asset_api_url" ] || return 1
  curl -fL --retry 3 --retry-delay 3 --connect-timeout 20 \
    -H "Authorization: Bearer $GHCR_TOKEN" \
    -H "Accept: application/octet-stream" \
    -o "$out_file" "$asset_api_url"
}

ensure_model_weight() {
  local dest="$1" url="$2" min_bytes="$3" label="$4"
  local size=0
  if [ -f "$dest" ]; then
    size="$(wc -c < "$dest" | tr -d ' ')"
    if [ "$size" -ge "$min_bytes" ]; then
      echo "✅ Đã có sẵn model $label ($((size / 1024 / 1024)) MB): $dest"
      return 0
    fi
    echo "⚠️ File $dest quá nhỏ (${size} bytes), tiến hành tải lại..."
  fi

  mkdir -p "$(dirname "$dest")"
  local tmp="${dest}.part"
  rm -f "$tmp"
  echo "📥 Đang tải model $label từ: $url"

  if ! curl -fL --retry 3 --retry-delay 3 --connect-timeout 20 -o "$tmp" "$url"; then
    local asset_name="${url##*/}"
    if ! download_github_release_asset_private "$asset_name" "$tmp"; then
      rm -f "$tmp"
      echo "❌ Không thể tải model $label từ $url" >&2
      echo "👉 Hãy tạo GitHub Release tag '${AI_MODELS_RELEASE_TAG}' trên repo '${AI_MODELS_REPO}' và đính kèm 2 file:" >&2
      echo "   - efficientnet_b1_best.pt" >&2
      echo "   - model.safetensors" >&2
      echo "   (Hoặc copy trực tiếp file trọng số vào: $dest)" >&2
      exit 1
    fi
  fi

  size="$(wc -c < "$tmp" | tr -d ' ')"
  if [ "$size" -lt "$min_bytes" ]; then
    rm -f "$tmp"
    echo "❌ File tải về cho $label không hợp lệ (${size} bytes < ${min_bytes} bytes). Kiểm tra lại Release/URL." >&2
    exit 1
  fi

  mv -f "$tmp" "$dest"
  echo "✅ Tải hoàn tất $label ($((size / 1024 / 1024)) MB)"
}

sync_model_metadata() {
  local img_dir="$1" txt_dir="$2"
  mkdir -p "$img_dir" "$txt_dir"

  if [ -f "$ROOT/backend/ml_models/image_moderation/config.json" ] && \
     [ "$(cd "$(dirname "$ROOT/backend/ml_models/image_moderation/config.json")" && pwd)" != "$(cd "$img_dir" && pwd)" ]; then
    cp -f "$ROOT/backend/ml_models/image_moderation/config.json" "$img_dir/config.json"
  fi

  for f in config.json tokenizer_config.json added_tokens.json vocab.txt bpe.codes; do
    if [ -f "$ROOT/backend/app/ai_model/$f" ] && \
       [ "$(cd "$ROOT/backend/app/ai_model" && pwd)" != "$(cd "$txt_dir" && pwd)" ]; then
      cp -f "$ROOT/backend/app/ai_model/$f" "$txt_dir/$f"
    fi
  done

  for req_file in "$img_dir/config.json" "$txt_dir/config.json" "$txt_dir/vocab.txt" "$txt_dir/bpe.codes"; do
    if [ ! -f "$req_file" ]; then
      echo "❌ Thiếu file cấu hình/tokenizer AI bắt buộc: $req_file" >&2
      exit 1
    fi
  done
}

# ---- Chế độ build từ mã nguồn -------------------------------------------------
if [ "$BUILD_LOCAL" = true ]; then
  ensure_model_weight "$ROOT/backend/ml_models/image_moderation/efficientnet_b1_best.pt" "$IMAGE_MODEL_URL" 10000000 "EfficientNet-B1 (Image)"
  ensure_model_weight "$ROOT/backend/app/ai_model/model.safetensors" "$TEXT_MODEL_URL" 100000000 "PhoBERT (Text)"
  docker compose -f "$BASE_FILE" up -d --build --remove-orphans
  COMPOSE=(docker compose -f "$BASE_FILE")
else
  [ -n "$IMAGE_PREFIX" ] || { echo "❌ Thiếu --registry / IMAGE_PREFIX" >&2; exit 1; }
  [ -n "$IMAGE_TAG" ]    || { echo "❌ Thiếu --tag / IMAGE_TAG" >&2; exit 1; }
  [ -f "$PROD_FILE" ]    || { echo "❌ Thiếu $PROD_FILE" >&2; exit 1; }

  export IMAGE_PREFIX
  export AI_MODELS_ROOT="${AI_MODELS_ROOT:-/opt/wings/models}"

  sync_model_metadata "$AI_MODELS_ROOT/image_moderation" "$AI_MODELS_ROOT/text_moderation"
  ensure_model_weight "$AI_MODELS_ROOT/image_moderation/efficientnet_b1_best.pt" "$IMAGE_MODEL_URL" 10000000 "EfficientNet-B1 (Image)"
  ensure_model_weight "$AI_MODELS_ROOT/text_moderation/model.safetensors" "$TEXT_MODEL_URL" 100000000 "PhoBERT (Text)"

  COMPOSE=(docker compose -f "$BASE_FILE" -f "$PROD_FILE")

  apply_tag() {
    export IMAGE_TAG="$1"
    echo "📦 Triển khai tag: $IMAGE_TAG"
    "${COMPOSE[@]}" pull
    "${COMPOSE[@]}" up -d --no-build --remove-orphans
  }
fi

# ---- Healthcheck --------------------------------------------------------------
verify_ai_models() {
  local base_url="${HEALTH_URL%/api/health}"
  local status_url="${base_url}/api/v1/moderate/status"
  local body
  body="$(curl -fsSL --max-time 5 "$status_url" 2>/dev/null || true)"
  if [ -n "$body" ]; then
    echo "🤖 Trạng thái AI Models ($status_url): $body"
  fi
}

wait_healthy() {
  echo "🩺 Healthcheck: $HEALTH_URL"
  local i code
  for i in $(seq 1 "$HEALTH_RETRIES"); do
    code="$(curl -s -o /dev/null -w '%{http_code}' "$HEALTH_URL" || true)"
    # Gateway trả 200 khi mọi service UP, 207 khi có service chưa sẵn sàng.
    if [ "$code" = "200" ]; then
      echo "✅ Tất cả dịch vụ UP (lần thử $i)"
      verify_ai_models
      return 0
    fi
    echo "⏳ Chờ dịch vụ... ($i/$HEALTH_RETRIES, HTTP ${code:-000})"
    sleep "$HEALTH_INTERVAL"
  done
  return 1
}

if [ "$BUILD_LOCAL" = true ]; then
  wait_healthy || { echo "❌ Healthcheck thất bại"; "${COMPOSE[@]}" logs --tail=60; exit 1; }
  exit 0
fi

PREVIOUS_TAG=""
[ -f "$STATE_FILE" ] && PREVIOUS_TAG="$(cat "$STATE_FILE")"

apply_tag "$IMAGE_TAG"

if wait_healthy; then
  echo "$IMAGE_TAG" > "$STATE_FILE"
  docker image prune -f >/dev/null
  echo "🎉 Triển khai thành công: $IMAGE_TAG"
  exit 0
fi

echo "❌ Healthcheck thất bại với tag $IMAGE_TAG" >&2
"${COMPOSE[@]}" logs --tail=60 || true

if [ -n "$PREVIOUS_TAG" ] && [ "$PREVIOUS_TAG" != "$IMAGE_TAG" ]; then
  echo "↩️ Rollback về tag chạy tốt trước đó: $PREVIOUS_TAG" >&2
  apply_tag "$PREVIOUS_TAG" || true
  wait_healthy || echo "⚠️ Rollback cũng chưa healthy, cần kiểm tra thủ công" >&2
else
  echo "⚠️ Không có tag cũ để rollback" >&2
fi
exit 1
