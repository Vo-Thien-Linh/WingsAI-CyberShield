import io
import json
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, text

from app import database as db_mod
from app.image_moderation import inference as inf

pytestmark = pytest.mark.integration


# ---------------------------------------------------------------------------
# 1. app/image_moderation/inference.py (22.4% -> >= 90%)
# ---------------------------------------------------------------------------


def _make_fake_pil_module(valid_bytes=b"FAKE_PNG_OK"):
    class FakeImageObj:
        def __init__(self, data):
            self._data = data
            self.loaded = False

        def load(self):
            if self._data != valid_bytes:
                raise ValueError("corrupt image bytes")
            self.loaded = True

        def convert(self, mode):
            return self

    class FakeImage:
        @staticmethod
        def open(buf):
            raw = buf.read()
            if raw != valid_bytes:
                raise ValueError("cannot identify image")
            return FakeImageObj(raw)

    class FakeImageOps:
        @staticmethod
        def exif_transpose(img):
            return img

    return FakeImage, FakeImageOps, FakeImageObj


def _make_fake_torch_stack(probs_list):
    class FakeTensor:
        def __init__(self, data):
            self._data = data

        def unsqueeze(self, dim):
            return self

        def __getitem__(self, idx):
            return self

        def tolist(self):
            return list(self._data)

    class FakeLinear:
        def __init__(self, in_features, out_features):
            self.in_features = in_features
            self.out_features = out_features

    class FakeModel:
        def __init__(self):
            self.classifier = [None, FakeLinear(1280, 1000)]
            self.loaded_state = None
            self.eval_called = False

        def load_state_dict(self, state):
            self.loaded_state = state

        def eval(self):
            self.eval_called = True

        def __call__(self, tensor):
            return FakeTensor(probs_list)

    fake_torch = SimpleNamespace(
        nn=SimpleNamespace(Linear=FakeLinear),
        load=lambda path, map_location="cpu", weights_only=True: {"state_dict": {"w": 1}},
        no_grad=lambda: nullcontext(),
        softmax=lambda logits, dim=1: FakeTensor(probs_list),
    )
    fake_models = SimpleNamespace(efficientnet_b1=lambda weights=None: FakeModel())
    fake_transforms = SimpleNamespace(
        Compose=lambda steps: (lambda img: FakeTensor([0.0])),
        Resize=lambda x: ("resize", x),
        CenterCrop=lambda x: ("crop", x),
        ToTensor=lambda: "to_tensor",
        Normalize=lambda mean, std: ("norm", mean, std),
    )
    return fake_torch, fake_models, fake_transforms


def test_inference_allowed_host_and_fetch_image(monkeypatch):
    assert inf._allowed_host("cloudinary.com") is True
    assert inf._allowed_host("res.cloudinary.com") is True
    assert inf._allowed_host("evil-cloudinary.com") is False
    assert inf._allowed_host("") is False
    assert inf._allowed_host(None) is False

    # Disallowed scheme / host
    with pytest.raises(inf.ImageModerationFailure, match="not allowed"):
        inf._fetch_image("http://res.cloudinary.com/demo/a.jpg")
    with pytest.raises(inf.ImageModerationFailure, match="not allowed"):
        inf._fetch_image("https://example.com/a.jpg")

    # DNS failure
    monkeypatch.setattr(inf.socket, "getaddrinfo", lambda host, port: (_ for _ in ()).throw(OSError("dns fail")))
    with pytest.raises(inf.ImageModerationFailure, match="cannot be resolved"):
        inf._fetch_image("https://res.cloudinary.com/demo/a.jpg")

    # Stub DNS success
    monkeypatch.setattr(inf.socket, "getaddrinfo", lambda host, port: [("ok",)])
    fake_img_mod, fake_ops_mod, _ = _make_fake_pil_module(b"VALID_PNG")
    monkeypatch.setattr(inf, "Image", fake_img_mod)
    monkeypatch.setattr(inf, "ImageOps", fake_ops_mod)

    class FakeResp:
        def __init__(self, payload):
            self._payload = payload

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self, n):
            return self._payload[:n]

    # Too large
    monkeypatch.setattr(inf.urllib.request, "urlopen", lambda req, timeout=5: FakeResp(b"0123456789"))
    with pytest.raises(inf.ImageModerationFailure, match="too large"):
        inf._fetch_image("https://res.cloudinary.com/demo/a.jpg", max_bytes=4)

    # Undecodable bytes
    monkeypatch.setattr(inf.urllib.request, "urlopen", lambda req, timeout=5: FakeResp(b"BAD"))
    with pytest.raises(inf.ImageModerationFailure, match="cannot be decoded"):
        inf._fetch_image("https://res.cloudinary.com/demo/a.jpg", max_bytes=1024)

    # Valid image
    monkeypatch.setattr(inf.urllib.request, "urlopen", lambda req, timeout=5: FakeResp(b"VALID_PNG"))
    img = inf._fetch_image("https://res.cloudinary.com/demo/a.jpg", max_bytes=1024)
    assert img.loaded is True


def test_inference_runtime_infer_and_status(monkeypatch, tmp_path):
    inf._runtime.cache_clear()
    try:
        # Dependencies unavailable
        monkeypatch.setattr(inf, "torch", None)
        with pytest.raises(inf.ImageModerationFailure, match="dependencies unavailable"):
            inf._runtime()
        status_unavail = inf.get_image_model_status()
        assert status_unavail == {"name": "efficientnet-b1", "loaded": False, "mode": "unavailable"}

        fake_torch, fake_models, fake_transforms = _make_fake_torch_stack([0.85, 0.10, 0.05])
        fake_img_mod, fake_ops_mod, fake_img_cls = _make_fake_pil_module(b"VALID_PNG")
        monkeypatch.setattr(inf, "torch", fake_torch)
        monkeypatch.setattr(inf, "models", fake_models)
        monkeypatch.setattr(inf, "transforms", fake_transforms)
        monkeypatch.setattr(inf, "Image", fake_img_mod)
        monkeypatch.setattr(inf, "ImageOps", fake_ops_mod)
        monkeypatch.setattr(inf, "MODEL_DIR", tmp_path)

        # _resolve_weights_path: missing config
        cfg_path = tmp_path / "config.json"
        monkeypatch.setattr(inf, "CONFIG_PATH", cfg_path)
        assert inf._resolve_weights_path() is None
        assert inf.get_image_model_status()["loaded"] is False

        # _resolve_weights_path: missing weights_file key
        cfg_path.write_text(json.dumps({"labels": ["safe", "nsfw"]}), encoding="utf-8")
        assert inf._resolve_weights_path() is None

        # _runtime: bad labels
        inf._runtime.cache_clear()
        with pytest.raises(inf.ImageModerationFailure, match="unexpected model labels"):
            inf._runtime()

        # _resolve_weights_path: weights_file set but neither primary nor fallback exists
        cfg_data = {
            "labels": ["safe", "nsfw", "violence"],
            "weights_file": "nonexistent_test_weights_90.pt",
            "preprocess": {"resize_shorter_side": 256, "center_crop": 240},
            "mean": [0.485, 0.456, 0.406],
            "std": [0.229, 0.224, 0.225],
        }
        cfg_path.write_text(json.dumps(cfg_data), encoding="utf-8")
        assert inf._resolve_weights_path() is None

        # Create primary weights file
        weights_file = tmp_path / "nonexistent_test_weights_90.pt"
        weights_file.write_bytes(b"weights")
        assert inf._resolve_weights_path() == weights_file

        # get_image_model_status triggers _runtime load failure branch
        monkeypatch.setattr(
            fake_torch,
            "load",
            lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("load boom")),
        )
        inf._runtime.cache_clear()
        assert inf.get_image_model_status()["loaded"] is False

        # Restore working load -> get_image_model_status loads model and caches it
        monkeypatch.setattr(
            fake_torch,
            "load",
            lambda path, map_location="cpu", weights_only=True: {"state_dict": {"w": 1}},
        )
        inf._runtime.cache_clear()
        status_loaded = inf.get_image_model_status()
        assert status_loaded == {"name": "efficientnet-b1", "loaded": True, "mode": "efficientnet-b1"}
        # Second call hits cache_info().currsize > 0 branch
        assert inf.get_image_model_status()["loaded"] is True

        # _infer_pil valid probabilities + infer_image_bytes + infer_image
        res_bytes = inf.infer_image_bytes(b"VALID_PNG")
        assert res_bytes["scores"]["safe"] == pytest.approx(0.85)

        with pytest.raises(inf.ImageModerationFailure, match="cannot be decoded"):
            inf.infer_image_bytes(b"CORRUPT")

        monkeypatch.setattr(inf, "_fetch_image", lambda url: fake_img_cls(b"VALID_PNG"))
        res_url = inf.infer_image("https://res.cloudinary.com/demo/ok.png")
        assert res_url["scores"]["nsfw"] == pytest.approx(0.10)

        # Invalid probabilities -> ImageModerationFailure propagated through infer_image_bytes & infer_image
        bad_torch, _, _ = _make_fake_torch_stack([0.5, 0.5, 0.5])
        monkeypatch.setattr(inf, "torch", bad_torch)
        with pytest.raises(inf.ImageModerationFailure, match="invalid model probabilities"):
            inf.infer_image_bytes(b"VALID_PNG")
        with pytest.raises(inf.ImageModerationFailure, match="invalid model probabilities"):
            inf.infer_image("https://res.cloudinary.com/demo/ok.png")

        # Unexpected exception in infer_image -> wrapped as "image moderation failed"
        monkeypatch.setattr(inf, "_fetch_image", lambda url: (_ for _ in ()).throw(RuntimeError("unexpected")))
        with pytest.raises(inf.ImageModerationFailure, match="image moderation failed"):
            inf.infer_image("https://res.cloudinary.com/demo/ok.png")
    finally:
        inf._runtime.cache_clear()


# ---------------------------------------------------------------------------
# 2. app/database.py (70.1% -> >= 90%)
# ---------------------------------------------------------------------------


def test_database_is_local_or_docker_postgres_branches():
    assert db_mod._is_local_or_docker_postgres("") is False
    assert db_mod._is_local_or_docker_postgres("postgresql://[invalid-localhost/db") is True
    assert db_mod._is_local_or_docker_postgres("postgresql://[invalid/db") is False
    assert db_mod._is_local_or_docker_postgres("postgresql://u:p@postgres:5432/app") is True
    assert db_mod._is_local_or_docker_postgres("postgresql://u:p@localhost:5432/app") is True
    assert db_mod._is_local_or_docker_postgres("postgresql://u:p@db.local:5432/app") is True
    assert db_mod._is_local_or_docker_postgres("postgresql://u:p@127.0.0.1:5432/app") is True
    assert db_mod._is_local_or_docker_postgres("postgresql://u:p@10.0.0.5:5432/app") is True
    assert db_mod._is_local_or_docker_postgres("postgresql://u:p@8.8.8.8:5432/app") is False
    assert db_mod._is_local_or_docker_postgres("postgresql://u:p@db.supabase.co:5432/app") is False


def test_database_ensure_schema_migrations_sqlite_and_pg_and_get_db():
    # 1. Real in-memory SQLite with minimal tables -> runs every SQLite ALTER TABLE + CREATE TABLE
    sqlite_eng = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    try:
        with sqlite_eng.connect() as conn:
            conn.execute(text("CREATE TABLE users (id TEXT PRIMARY KEY)"))
            conn.execute(text("CREATE TABLE messages (id INTEGER PRIMARY KEY)"))
            conn.execute(text("CREATE TABLE conversations (id INTEGER PRIMARY KEY)"))
            conn.commit()
        db_mod.ensure_schema_migrations(sqlite_eng)
        with sqlite_eng.connect() as conn:
            user_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(users)")).fetchall()}
            msg_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(messages)")).fetchall()}
            conv_cols = {r[1] for r in conn.execute(text("PRAGMA table_info(conversations)")).fetchall()}
            assert {"banned_until", "ban_reason", "cooldown_until", "trust_score", "created_at", "last_seen"} <= user_cols
            assert {"is_recalled", "media_url", "media_type"} <= msg_cols
            assert {"blocked_by", "type", "name", "avatar_url"} <= conv_cols
    finally:
        sqlite_eng.dispose()

    # 2. Simulated PostgreSQL engine with minimal columns -> runs all PG ALTER TABLE statements
    executed_sql = []

    class FakeResult:
        def __init__(self, rows):
            self._rows = rows

        def fetchall(self):
            return self._rows

    class FakePgConn:
        def __init__(self, fail_timeout=False, fail_query=False):
            self.fail_timeout = fail_timeout
            self.fail_query = fail_query
            self.committed = False

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def execute(self, stmt):
            sql = str(stmt)
            executed_sql.append(sql)
            if self.fail_timeout and sql.startswith("SET "):
                raise RuntimeError("timeout setting unsupported")
            if self.fail_query and "information_schema.columns" in sql:
                raise RuntimeError("pg metadata query failed")
            if "information_schema.columns" in sql:
                return FakeResult([("id",)])
            return FakeResult([])

        def commit(self):
            self.committed = True

    fake_pg_eng = SimpleNamespace(
        url="postgresql://wings_test@127.0.0.1:55432/wings_integration_test",
        connect=lambda: FakePgConn(fail_timeout=True, fail_query=False),
    )
    db_mod.ensure_schema_migrations(fake_pg_eng)
    assert any("ALTER TABLE conversations ALTER COLUMN user1_id DROP NOT NULL" in s for s in executed_sql)
    assert any("CREATE TABLE IF NOT EXISTS conversation_members" in s for s in executed_sql)

    # Inner exception branch (lines 198-199)
    fake_pg_inner_err = SimpleNamespace(
        url="postgresql://wings_test@127.0.0.1:55432/wings_integration_test",
        connect=lambda: FakePgConn(fail_timeout=False, fail_query=True),
    )
    db_mod.ensure_schema_migrations(fake_pg_inner_err)

    # Outer exception branch (lines 200-201)
    fake_bad_eng = SimpleNamespace(
        url="postgresql://wings_test@127.0.0.1:55432/wings_integration_test",
        connect=lambda: (_ for _ in ()).throw(RuntimeError("cannot connect")),
    )
    db_mod.ensure_schema_migrations(fake_bad_eng)

    # 3. get_db generator lifecycle
    gen = db_mod.get_db()
    session = next(gen)
    assert session is not None
    gen.close()
