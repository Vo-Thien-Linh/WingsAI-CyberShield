"""Shared PostgreSQL 17 integration-test database helper for pytest.

Mirrors backend/tests/helpers/globalSetup.js & testEnv.js:
- Strictly enforces localhost + *_test database name (never touches wings_dev or production).
- Initializes canonical database/schema.sql + database/migrations/*.sql once per pytest run.
- Truncates all public base tables with RESTART IDENTITY CASCADE before each test.
- Lazy-initialized inside fixtures so `pytest -m unit` never requires PostgreSQL.
"""

import os
from pathlib import Path
from urllib.parse import urlparse

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

_BACKEND_DIR = Path(__file__).resolve().parent.parent
_PROJECT_ROOT = _BACKEND_DIR.parent
_ENV_TEST_PATH = _BACKEND_DIR / ".env.test"

_ENGINE = None
_SESSION_LOCAL = None
_SCHEMA_INITIALIZED = False
_CACHED_TABLES = None


def load_safe_test_database_url() -> str:
    url = os.environ.get("TEST_DATABASE_URL") or os.environ.get("INTEGRATION_TEST_DATABASE_URL")
    if not url and _ENV_TEST_PATH.exists():
        env_vals = dotenv_values(_ENV_TEST_PATH)
        url = env_vals.get("TEST_DATABASE_URL") or env_vals.get("INTEGRATION_TEST_DATABASE_URL")

    if not url:
        raise RuntimeError(
            "Thiếu TEST_DATABASE_URL cho pytest integration. "
            "Hãy cấu hình trong backend/.env.test (ví dụ postgresql://wings_test:...@127.0.0.1:55432/wings_integration_test)."
        )

    parsed = urlparse(url)
    scheme = (parsed.scheme or "").lower()
    if not scheme.startswith("postgresql"):
        raise RuntimeError(f"TEST_DATABASE_URL phải là PostgreSQL, nhận được scheme={scheme!r}")

    host = (parsed.hostname or "").lower()
    if host not in {"localhost", "127.0.0.1", "::1"}:
        raise RuntimeError(
            f"TỪ CHỐI CHẠY TEST: host '{host}' không thuộc localhost/127.0.0.1/::1. "
            "Không bao giờ chạy integration test lên database từ xa!"
        )

    db_name = (parsed.path or "").lstrip("/")
    if not db_name.endswith("_test"):
        raise RuntimeError(
            f"TỪ CHỐI CHẠY TEST: database '{db_name}' không kết thúc bằng '_test'. "
            "Không bao giờ chạy integration test lên wings_dev hoặc database production!"
        )

    return url


def _apply_canonical_schema_and_migrations(engine) -> None:
    global _SCHEMA_INITIALIZED, _CACHED_TABLES
    if _SCHEMA_INITIALIZED:
        return

    schema_path = _PROJECT_ROOT / "database" / "schema.sql"
    migrations_dir = _PROJECT_ROOT / "database" / "migrations"
    migration_files = sorted(
        p for p in migrations_dir.glob("*.sql")
        if p.name != "010_moderation_content_read_model.sql"
    )

    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        conn.exec_driver_sql("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;")
        conn.exec_driver_sql(schema_path.read_text(encoding="utf-8"))
        for mig in migration_files:
            conn.exec_driver_sql(mig.read_text(encoding="utf-8"))

    _SCHEMA_INITIALIZED = True
    _CACHED_TABLES = None


def get_pg_test_engine():
    global _ENGINE, _SESSION_LOCAL
    if _ENGINE is None:
        url = load_safe_test_database_url()
        _ENGINE = create_engine(
            url,
            pool_pre_ping=True,
            future=True,
            connect_args={"connect_timeout": 5},
        )
        _SESSION_LOCAL = sessionmaker(autocommit=False, autoflush=False, bind=_ENGINE)
    _apply_canonical_schema_and_migrations(_ENGINE)
    return _ENGINE


def get_pg_session_local():
    get_pg_test_engine()
    return _SESSION_LOCAL


def reset_pg_test_db() -> None:
    global _CACHED_TABLES
    engine = get_pg_test_engine()
    with engine.begin() as conn:
        if _CACHED_TABLES is None:
            rows = conn.execute(
                text(
                    "SELECT tablename FROM pg_tables "
                    "WHERE schemaname = 'public' ORDER BY tablename"
                )
            ).fetchall()
            _CACHED_TABLES = [f'"public"."{r[0].replace(chr(34), chr(34)*2)}"' for r in rows]
        if _CACHED_TABLES:
            conn.execute(
                text(f"TRUNCATE TABLE {', '.join(_CACHED_TABLES)} RESTART IDENTITY CASCADE")
            )
