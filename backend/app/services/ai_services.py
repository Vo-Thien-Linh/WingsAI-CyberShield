import os

try:
    import torch
    import torch.nn.functional as F
    from transformers import AutoTokenizer, AutoModelForSequenceClassification
    HAS_TORCH_TRANSFORMERS = True
except ImportError as err:
    print(f"[AI PhoBERT] Canh bao: Thieu thu vien torch hoac transformers ({err}). AI se hoat dong o che do du phong (fallback).")
    torch = None
    F = None
    AutoTokenizer = None
    AutoModelForSequenceClassification = None
    HAS_TORCH_TRANSFORMERS = False

try:
    from pyvi import ViTokenizer
    HAS_PYVI = True
except ImportError:
    ViTokenizer = None
    HAS_PYVI = False

DEFAULT_ID2LABEL = {0: "Normal", 1: "Toxic", 2: "Hate Speech", 3: "Violence"}


def _normalize_id2label(raw_id2label) -> dict:
    if not isinstance(raw_id2label, dict):
        return dict(DEFAULT_ID2LABEL)
    normalized = {}
    for k, v in raw_id2label.items():
        try:
            idx = int(k)
        except (TypeError, ValueError):
            continue
        label_str = str(v or "").strip()
        if not label_str or label_str.upper().startswith("LABEL_"):
            label_str = DEFAULT_ID2LABEL.get(idx, "Normal")
        normalized[idx] = label_str
    return normalized or dict(DEFAULT_ID2LABEL)


def segment_vi_text(text: str) -> str:
    cleaned = str(text or "").strip()
    if not cleaned:
        return ""
    if HAS_PYVI and ViTokenizer is not None:
        try:
            return ViTokenizer.tokenize(cleaned)
        except Exception:
            return cleaned
    return cleaned


MODEL_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "../ai_model"))
MODEL_SOURCE = "fallback"

print(f"[AI PhoBERT] Dang nap mo hinh tu: {MODEL_DIR}...")
if HAS_TORCH_TRANSFORMERS and os.path.exists(MODEL_DIR):
    try:
        tokenizer = AutoTokenizer.from_pretrained(MODEL_DIR)
        model = AutoModelForSequenceClassification.from_pretrained(MODEL_DIR)
        model.eval()
        ID2LABEL = _normalize_id2label(getattr(model.config, "id2label", None))
        MODEL_SOURCE = "phobert"
        print(f"[AI PhoBERT] Nap mo hinh thanh cong! Danh sach nhan: {ID2LABEL} (PyVi={HAS_PYVI})")
    except Exception as e:
        print(f"[AI PhoBERT] Loi nap mo hinh: {e}")
        tokenizer = None
        model = None
        ID2LABEL = dict(DEFAULT_ID2LABEL)
else:
    tokenizer = None
    model = None
    ID2LABEL = dict(DEFAULT_ID2LABEL)

def predict_vi_content(text: str) -> dict:
    if not text or not str(text).strip():
        return {
            "label": "Normal",
            "confidence": 1.0,
            "action": "allow",
            "reason": "Noi dung hop le.",
            "model_source": MODEL_SOURCE,
        }

    if not model or not tokenizer or not torch:
        # Fallback từ khóa tiếng Việt an toàn khi chưa có file trọng số model.safetensors (~540MB)
        lower = str(text).lower()
        violence_kw = ['đánh', 'đập', 'giết', 'chém', 'bạo lực', 'bắn chết', 'chết', 'đâm', 'đánh chết', 'giết chết', 'chém chết', 'chặt đầu', 'bắn']
        hate_speech_kw = ['kỳ thị', 'mọi rợ', 'phản động', 'cút xéo', 'súc vật', 'bọn mọi', 'lũ mọi', 'đồ súc vật']
        toxic_kw = ['thần kinh', 'ngu', 'chó', 'rác', 'khốn', 'điên', 'óc chó', 'khùng', 'mất dạy', 'đồ khốn', 'đồ điên', 'thằng điên', 'thằng khùng']

        if any(w in lower for w in violence_kw):
            return {
                "label": "Violence",
                "confidence": 0.95,
                "action": "hide",
                "reason": "Phát hiện nội dung có yếu tố đe dọa hoặc bạo lực (Chế độ dự phòng).",
                "model_source": MODEL_SOURCE,
            }
        if any(w in lower for w in hate_speech_kw):
            return {
                "label": "Hate Speech",
                "confidence": 0.92,
                "action": "hide",
                "reason": "Phát hiện phát ngôn mang tính thù địch, kích động (Chế độ dự phòng).",
                "model_source": MODEL_SOURCE,
            }
        if any(w in lower for w in toxic_kw):
            return {
                "label": "Toxic",
                "confidence": 0.91,
                "action": "warn",
                "reason": "Phát hiện từ ngữ xúc phạm hoặc công kích độc hại (Chế độ dự phòng).",
                "model_source": MODEL_SOURCE,
            }

        return {
            "label": "Normal",
            "confidence": 0.99,
            "action": "allow",
            "reason": "Nội dung an toàn, không phát hiện vi phạm.",
            "model_source": MODEL_SOURCE,
        }

    prepared_text = segment_vi_text(text)
    inputs = tokenizer(
        prepared_text,
        return_tensors="pt",
        truncation=True,
        max_length=128,
        padding=True
    )

    with torch.no_grad():
        outputs = model(**inputs)
        probs = F.softmax(outputs.logits, dim=-1)[0]

    top_prob, top_idx = torch.max(probs, dim=0)
    idx = top_idx.item()
    label = ID2LABEL.get(idx, ID2LABEL.get(str(idx), "Normal"))
    confidence = round(top_prob.item(), 4)

    # Quyết định hành động xử lý vi phạm
    if label == "Violence":
        action = "hide" if confidence >= 0.80 else "warn"
        reason = "Phat hien noi dung co yeu to de doa hoac bao luc."
    elif label == "Hate Speech":
        action = "hide" if confidence >= 0.80 else "warn"
        reason = "Phat hien phat ngon mang tinh thu dich, kich dong."
    elif label == "Toxic":
        action = "warn"
        reason = "Phat hien tu ngu xuc pham hoac cong kich doc hai."
    else:
        action = "allow"
        reason = "Noi dung an toan, khong phat hien vi pham."

    return {
        "label": label,
        "confidence": confidence,
        "action": action,
        "reason": reason,
        "model_source": MODEL_SOURCE,
    }


def get_text_model_status() -> dict:
    loaded = MODEL_SOURCE == "phobert" and model is not None and tokenizer is not None
    return {
        "name": "phobert",
        "loaded": loaded,
        "mode": MODEL_SOURCE,
    }
