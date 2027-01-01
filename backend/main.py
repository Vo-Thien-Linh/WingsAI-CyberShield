import uvicorn
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

from app.config import settings
from app.database import engine, Base, SessionLocal
from app.services.auth_service import seed_default_users
from app.routes.auth import router as auth_router
from app.routes.friend import router as friend_router
from app.routes.settings import router as settings_router
from app.routes.message import router as message_router
from app.routes.search import router as search_router
from app.routes.livestream import router as livestream_router

# 1. Khởi tạo ứng dụng FastAPI với Swagger UI tài liệu tự động
app = FastAPI(
    title=settings.PROJECT_NAME,
    description="Backend API cho Nền tảng Phòng chống Bạo lực mạng và Kiểm duyệt Nội dung Thông minh",
    version=settings.VERSION,
    docs_url="/docs",
    redoc_url="/redoc"
)

# 2. Cấu hình CORS cho phép Frontend kết nối
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS or ["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=False,
    allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "x-user-id", "x-user-name", "x-user-avatar"],
)

@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
    response.headers["Content-Security-Policy"] = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'"
    return response

# 3. Tự động khởi tạo bảng CSDL và nạp dữ liệu mẫu khi khởi động
@app.on_event("startup")
def on_startup():
    try:
        # Tạo bảng nếu chưa tồn tại
        Base.metadata.create_all(bind=engine)
        # Nạp dữ liệu mẫu
        db = SessionLocal()
        try:
            seed_default_users(db)
        finally:
            db.close()
        print("[WINGS] Khoi dong Backend FastAPI thanh cong! Swagger docs: http://localhost:8000/docs")
    except Exception as e:
        print("[WINGS] Canh bao khoi tao database:", e)

# 4. Custom handler cho lỗi validate dữ liệu đầu vào (chuẩn hóa thông báo tiếng Việt)
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    errors = exc.errors()
    msg = "Dữ liệu không hợp lệ"
    if errors:
        # Lấy thông báo lỗi đầu tiên từ Pydantic
        first_err = errors[0]
        msg = first_err.get("msg", msg)
        # Bỏ qua tiền tố "Value error, " nếu có
        if "Value error, " in msg:
            msg = msg.replace("Value error, ", "")

    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"detail": msg}
    )

# 5. Đăng ký các Routes
app.include_router(auth_router, prefix="/api/v1")
app.include_router(auth_router, prefix="/api") # Hỗ trợ cả alias /api/auth
app.include_router(friend_router, prefix="/api/v1")
app.include_router(friend_router, prefix="/api")
app.include_router(settings_router, prefix="/api/v1")
app.include_router(settings_router, prefix="/api")
app.include_router(message_router, prefix="/api/v1")
app.include_router(message_router, prefix="/api")
app.include_router(search_router, prefix="/api/v1")
app.include_router(search_router, prefix="/api")
app.include_router(livestream_router, prefix="/api/v1")
app.include_router(livestream_router, prefix="/api")

@app.get("/", tags=["Hệ thống"])
def root():
    return {
        "status": "online",
        "project": settings.PROJECT_NAME,
        "swagger_docs": "http://localhost:8000/docs",
        "version": settings.VERSION
    }

@app.get("/health", tags=["Hệ thống"])
@app.get("/api/health", tags=["Hệ thống"])
def health_check():
    return {"status": "OK", "message": "Backend FastAPI đang hoạt động tốt trên cổng 8000!"}

if __name__ == "__main__":
    import os
    if os.name == "nt":
        try:
            import ctypes
            kernel32 = ctypes.windll.kernel32
            handle = kernel32.GetStdHandle(-10)
            mode = ctypes.c_uint32()
            if kernel32.GetConsoleMode(handle, ctypes.byref(mode)):
                # Disable QuickEdit (0x0040) so clicking the CMD window cannot freeze FastAPI
                kernel32.SetConsoleMode(handle, (mode.value & ~0x0040) | 0x0080)
        except Exception:
            pass
    port = int(os.getenv("PLATFORM_SERVICE_PORT", "8000"))
    enable_reload = os.getenv("PLATFORM_API_RELOAD", "false").lower() in {"1", "true", "yes"}
    if enable_reload:
        uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True, reload_dirs=["app"])
    else:
        uvicorn.run(app, host="0.0.0.0", port=port)

