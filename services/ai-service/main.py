"""Standalone inference API for PhoBERT text and EfficientNet image moderation."""
import os
import sys
from pathlib import Path

backend_dir = Path(os.getenv("BACKEND_APP_DIR", Path(__file__).resolve().parents[2] / "backend"))
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from fastapi import FastAPI
import uvicorn
from app.routes.moderate import get_ai_models_status, router as moderation_router

app = FastAPI(title="WINGS AI Inference Service", version="1.0.0")
app.include_router(moderation_router, prefix="/api/v1")
app.include_router(moderation_router, prefix="/api")


@app.on_event("startup")
def warmup_models():
    status = get_ai_models_status()
    print(f"[AI Inference Service] Model readiness: {status['models']}")


@app.get("/health")
@app.get("/api/health")
def health_check():
    return get_ai_models_status()


if __name__ == "__main__":
    if os.name == "nt":
        try:
            import ctypes
            kernel32 = ctypes.windll.kernel32
            handle = kernel32.GetStdHandle(-10)
            mode = ctypes.c_uint32()
            if kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
                kernel32.SetConsoleMode(handle, (mode.value & ~0x0040) | 0x0080)
        except Exception:
            pass
    port = int(os.getenv("AI_SERVICE_PORT", "8001"))
    print(f"[AI Inference Service] listening on 0.0.0.0:{port}")
    uvicorn.run(app, host="0.0.0.0", port=port)

