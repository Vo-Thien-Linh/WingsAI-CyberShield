import os
from pathlib import Path
from dotenv import load_dotenv

# Load .env file from backend root or parent
env_path = Path(__file__).resolve().parent.parent / '.env'
load_dotenv(dotenv_path=env_path)

class Settings:
    PROJECT_NAME: str = "WINGS - Phòng Chống Bạo Lực Mạng API"
    VERSION: str = "1.0.0"
    API_V1_PREFIX: str = "/api/v1"
    
    # Database
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL", 
        "postgresql://postgres:postgres@localhost:5432/nexussocial"
    )
    
    # JWT
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "").strip()
    if len(JWT_SECRET_KEY) < 32:
        raise RuntimeError("JWT_SECRET_KEY must be set in backend/.env with at least 32 characters.")
    if JWT_SECRET_KEY == "nexussocial-super-secret-jwt-key-2026-very-secure":
        raise RuntimeError("The built-in JWT secret is not safe; configure a unique JWT_SECRET_KEY.")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 # 24 hours
    
    # CORS: chỉ nhận allowlist rõ ràng; wildcard không được phép.
    _configured_cors = [item.strip() for item in os.getenv("CORS_ALLOWED_ORIGINS", "").split(",") if item.strip() and item.strip() != "*"]
    CORS_ORIGINS: list = _configured_cors or (
        [] if os.getenv("NODE_ENV", "").lower() == "production" else [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
    )

settings = Settings()
