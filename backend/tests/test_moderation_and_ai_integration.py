"""Integration tests for AI text & image moderation (`app/routes/moderate.py`, `app/services/ai_services.py`, `app/image_moderation/`)."""

import builtins
import contextlib
import importlib
import io
import types
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

pytestmark = pytest.mark.integration

from app.image_moderation import config as im_cfg
from app.image_moderation import policy as im_pol
from app.routes import moderate as moderate_route
from app.services import ai_services as ai_svc


def test_moderate_text_and_image_routes(monkeypatch):
    mod_app = FastAPI()
    mod_app.include_router(moderate_route.router)

    monkeypatch.setattr(moderate_route, "infer_image", lambda url: {"scores": {"safe": 0.96, "nsfw": 0.02, "violence": 0.02}})
    monkeypatch.setattr(moderate_route, "infer_image_bytes", lambda data: {"scores": {"safe": 0.95, "nsfw": 0.03, "violence": 0.02}})

    with TestClient(mod_app) as mod_client:
        # Text moderation via active model
        assert mod_client.post("/moderate", json={"text": "Xin chào mọi người"}).json()["label"] == "Normal"
        assert mod_client.post("/moderate", json={"text": "Đồ ngu khốn"}).json()["label"] in ("Toxic", "Hate Speech", "Violence")
        assert mod_client.post("/moderate", json={"text": "Kỳ thị súc vật"}).json()["label"] in ("Hate Speech", "Violence", "Toxic")
        assert mod_client.post("/moderate", json={"text": "Tao sẽ giết mày"}).json()["label"] in ("Violence", "Hate Speech", "Toxic")

        # Image moderation decisions: safe, sensitive, rejected, pending_review
        assert mod_client.post("/moderate/image", json={"image_url": "https://cdn.test/a.jpg"}).json()["decision"] == "safe"
        monkeypatch.setattr(moderate_route, "infer_image", lambda url: {"scores": {"safe": 0.1, "nsfw": 0.85, "violence": 0.05}})
        assert mod_client.post("/moderate/image", json={"image_url": "https://cdn.test/nsfw.jpg"}).json()["decision"] == "sensitive"
        monkeypatch.setattr(moderate_route, "infer_image", lambda url: {"scores": {"safe": 0.05, "nsfw": 0.05, "violence": 0.90}})
        assert mod_client.post("/moderate/image", json={"image_url": "https://cdn.test/viol.jpg"}).json()["decision"] == "rejected"
        monkeypatch.setattr(moderate_route, "infer_image", lambda url: {"scores": {"safe": 0.5, "nsfw": 0.3, "violence": 0.2}})
        assert mod_client.post("/moderate/image", json={"image_url": "https://cdn.test/unc.jpg"}).json()["decision"] == "pending_review"

        # Text moderation fallback keyword path (model=None)
        monkeypatch.setattr(ai_svc, "model", None)
        assert mod_client.post("/moderate", json={"text": ""}).json()["label"] == "Normal"
        assert mod_client.post("/moderate", json={"text": "Xin chào mọi người"}).json()["label"] == "Normal"
        assert mod_client.post("/moderate", json={"text": "Đồ ngu khốn"}).json()["label"] == "Toxic"
        assert mod_client.post("/moderate", json={"text": "Kỳ thị súc vật"}).json()["label"] == "Hate Speech"
        assert mod_client.post("/moderate", json={"text": "Tao sẽ giết mày"}).json()["label"] == "Violence"

        # Image preview upload & unsupported media type
        res_prev = mod_client.post("/moderate/image/preview", files={"file": ("ok.png", io.BytesIO(b"\x89PNG\r\n\x1a\n123"), "image/png")})
        assert res_prev.status_code == 200
        assert mod_client.post("/moderate/image/preview", files={"file": ("bad.txt", io.BytesIO(b"hi"), "text/plain")}).status_code == 415

        # Inference timeout fails closed to pending_review
        monkeypatch.setattr(moderate_route, "infer_image", lambda url: (_ for _ in ()).throw(moderate_route.ImageModerationFailure("timeout")))
        monkeypatch.setattr(moderate_route, "infer_image_bytes", lambda data: (_ for _ in ()).throw(moderate_route.ImageModerationFailure("timeout")))
        assert mod_client.post("/moderate/image", json={"image_url": "https://cdn.test/fail.jpg"}).json()["decision"] == "pending_review"
        assert mod_client.post("/moderate/image/preview", files={"file": ("f.png", io.BytesIO(b"123"), "image/png")}).status_code == 200


def test_image_moderation_config_policy_and_ai_fallbacks(monkeypatch):
    # Image moderation config defaults & invalid float parsing
    monkeypatch.setenv("IMAGE_MOD_TEST_BAD", "not-a-float")
    assert im_cfg._number("IMAGE_MOD_TEST_BAD", 0.55) == 0.55
    monkeypatch.setattr(im_cfg, "MODEL_CONFIG_PATH", Path("nonexistent_model_config_12345.json"))
    assert im_cfg._model_auto_approve_safe() == 0.60

    # Image moderation policy edge cases
    assert im_pol.decide_image_moderation("not-a-dict")["decision"] == im_pol.PENDING_REVIEW
    pending_res = im_pol.decide_image_moderation({"safe": 0.45, "nsfw": 0.45, "violence": 0.10})
    assert pending_res["decision"] == im_pol.PENDING_REVIEW
    assert im_pol.decide_content_moderation([])["decision"] == im_pol.SAFE
    multi = im_pol.decide_content_moderation([
        {"scores": {"safe": 0.95, "nsfw": 0.03, "violence": 0.02}},
        {"scores": {"safe": 0.05, "nsfw": 0.10, "violence": 0.85}},
    ])
    assert multi["decision"] == im_pol.REJECTED
    preview = im_pol.image_preview_payload(pending_res)
    assert preview["category"] == "PENDING_REVIEW" and preview["confidenceLabel"] == "Nội dung nhạy cảm"

    # Mocked PyTorch/PhoBERT forward pass + fallback reload when torch missing or weights corrupt
    real_import = builtins.__import__
    saved_ai = (
        ai_svc.torch, ai_svc.F, ai_svc.AutoTokenizer, ai_svc.AutoModelForSequenceClassification,
        ai_svc.HAS_TORCH_TRANSFORMERS, ai_svc.tokenizer, ai_svc.model, ai_svc.ID2LABEL, ai_svc.MODEL_SOURCE,
    )
    try:
        fake_torch = types.SimpleNamespace(
            no_grad=lambda: contextlib.nullcontext(),
            max=lambda probs, dim=0: (types.SimpleNamespace(item=lambda: 0.91), types.SimpleNamespace(item=lambda: 1)),
        )
        fake_F = types.SimpleNamespace(softmax=lambda logits, dim=-1: [[0.09, 0.91, 0.0, 0.0]])
        ai_svc.torch, ai_svc.F = fake_torch, fake_F
        ai_svc.tokenizer = lambda text, **kw: {"input_ids": [[1, 2]]}
        ai_svc.model = lambda **kw: types.SimpleNamespace(logits=[[0.1, 0.9, 0.0, 0.0]])
        assert ai_svc.predict_vi_content("test")["label"] == "Toxic"

        def _block_torch(name, *a, **kw):
            if name == "torch" or name.startswith("torch."):
                raise ImportError("no torch")
            return real_import(name, *a, **kw)

        monkeypatch.setattr(builtins, "__import__", _block_torch)
        importlib.reload(ai_svc)
        assert ai_svc.HAS_TORCH_TRANSFORMERS is False
        assert ai_svc.predict_vi_content("hôm nay vui")["label"] == "Normal"

        monkeypatch.setattr(builtins, "__import__", real_import)
        try:
            import transformers
        except ImportError:
            import sys
            fake_torch_mod = types.ModuleType("torch")
            fake_torch_nn = types.ModuleType("torch.nn")
            fake_torch_nn_f = types.ModuleType("torch.nn.functional")
            fake_torch_nn.functional = fake_torch_nn_f
            fake_torch_mod.nn = fake_torch_nn
            transformers = types.ModuleType("transformers")
            transformers.AutoTokenizer = type("AutoTokenizer", (), {"from_pretrained": classmethod(lambda cls, *a, **kw: None)})
            transformers.AutoModelForSequenceClassification = type("AutoModelForSequenceClassification", (), {"from_pretrained": classmethod(lambda cls, *a, **kw: None)})
            monkeypatch.setitem(sys.modules, "torch", fake_torch_mod)
            monkeypatch.setitem(sys.modules, "torch.nn", fake_torch_nn)
            monkeypatch.setitem(sys.modules, "torch.nn.functional", fake_torch_nn_f)
            monkeypatch.setitem(sys.modules, "transformers", transformers)
        monkeypatch.setattr(
            transformers.AutoTokenizer,
            "from_pretrained",
            classmethod(lambda cls, *a, **kw: (_ for _ in ()).throw(RuntimeError("corrupt model"))),
        )
        importlib.reload(ai_svc)
        assert ai_svc.model is None
    finally:
        monkeypatch.setattr(builtins, "__import__", real_import)
        (
            ai_svc.torch, ai_svc.F, ai_svc.AutoTokenizer, ai_svc.AutoModelForSequenceClassification,
            ai_svc.HAS_TORCH_TRANSFORMERS, ai_svc.tokenizer, ai_svc.model, ai_svc.ID2LABEL, ai_svc.MODEL_SOURCE,
        ) = saved_ai
