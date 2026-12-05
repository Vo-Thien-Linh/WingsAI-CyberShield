"""Tải tự động 2 file trọng số AI (PhoBERT & EfficientNet-B1) từ GitHub Releases về máy local."""
import os
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = os.getenv("AI_MODELS_REPO", "Vo-Thien-Linh/WingsAI-CyberShield")
RELEASE_TAG = os.getenv("AI_MODELS_RELEASE_TAG", "models-v1")

MODELS = [
    {
        "label": "EfficientNet-B1 (Image Moderation)",
        "dest": ROOT / "backend" / "ml_models" / "image_moderation" / "efficientnet_b1_best.pt",
        "url": os.getenv(
            "IMAGE_MODEL_URL",
            f"https://github.com/{REPO}/releases/download/{RELEASE_TAG}/efficientnet_b1_best.pt",
        ),
        "min_bytes": 10_000_000,
    },
    {
        "label": "PhoBERT (Text Moderation)",
        "dest": ROOT / "backend" / "app" / "ai_model" / "model.safetensors",
        "url": os.getenv(
            "TEXT_MODEL_URL",
            f"https://github.com/{REPO}/releases/download/{RELEASE_TAG}/model.safetensors",
        ),
        "min_bytes": 100_000_000,
    },
]


def ensure_weight(item: dict) -> None:
    dest: Path = item["dest"]
    min_bytes: int = item["min_bytes"]
    label: str = item["label"]
    url: str = item["url"]

    if dest.exists() and dest.stat().st_size >= min_bytes:
        mb = dest.stat().st_size / (1024 * 1024)
        print(f"[OK] Đã có sẵn {label} ({mb:.1f} MB): {dest}")
        return

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"[DOWNLOAD] Đang tải {label} từ:\n  {url}")

    req = urllib.request.Request(url, headers={"User-Agent": "WINGS-Model-Downloader/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as resp, tmp.open("wb") as out:
            shutil.copyfileobj(resp, out, length=1024 * 1024)
    except urllib.error.URLError as exc:
        if tmp.exists():
            tmp.unlink()
        print(
            f"[ERROR] Không thể tải {label}: {exc}\n"
            f"-> Hãy tạo GitHub Release tag '{RELEASE_TAG}' trên repo '{REPO}' "
            f"và đính kèm 'efficientnet_b1_best.pt' + 'model.safetensors'.",
            file=sys.stderr,
        )
        sys.exit(1)

    size = tmp.stat().st_size
    if size < min_bytes:
        tmp.unlink()
        print(f"[ERROR] File tải về quá nhỏ ({size} bytes < {min_bytes} bytes).", file=sys.stderr)
        sys.exit(1)

    tmp.replace(dest)
    print(f"[OK] Tải hoàn tất {label} ({size / (1024 * 1024):.1f} MB) -> {dest}")


def main() -> None:
    for item in MODELS:
        ensure_weight(item)
    print("Hoàn tất kiểm tra & tải đủ 2 model AI!")


if __name__ == "__main__":
    main()
