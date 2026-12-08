import pytest
from app.services.livestream_service import LiveStreamService

pytestmark = pytest.mark.unit

def test_livestream_moderation_normal_content():
    text = "Chào mọi người nhé, buổi live vui quá!"
    is_blocked, score, reason = LiveStreamService.analyze_content(text)
    assert not is_blocked
    assert reason is None

def test_livestream_moderation_blacklist_keyword():
    text = "thằng vcl này nói linh tinh"
    is_blocked, score, reason = LiveStreamService.analyze_content(text)
    assert is_blocked
    assert score >= 0.60
    assert reason is not None

def test_livestream_moderation_ai_toxic_content():
    text = "mày là đồ điên, đồ khùng, đồ mất dạy"
    is_blocked, score, reason = LiveStreamService.analyze_content(text)
    assert is_blocked
    assert score >= 0.60
    assert "AI" in reason or "Ngôn từ" in reason

def test_livestream_moderation_ai_violence_content():
    text = "tao sẽ đánh chết mày, đâm chết cả nhà mày"
    is_blocked, score, reason = LiveStreamService.analyze_content(text)
    assert is_blocked
    assert score >= 0.60


@pytest.mark.parametrize(
    "confidence, expected_blocked",
    [(0.53, False), (0.59, False), (0.60, True), (0.85, True)],
)
def test_livestream_moderation_ai_confidence_threshold(
    monkeypatch, confidence, expected_blocked
):
    import app.services.livestream_service as livestream_module

    monkeypatch.setattr(
        livestream_module,
        "predict_vi_content",
        lambda _text: {
            "label": "Toxic",
            "confidence": confidence,
            "action": "warn",
            "reason": "AI phat hien ngon tu doc hai.",
        },
    )

    # Noi dung khong chua tu khoa nao trong BLACK_LIST_KEYWORDS.
    is_blocked, score, reason = LiveStreamService.analyze_content(
        "may noi chuyen that kho nghe day"
    )

    assert score == pytest.approx(confidence)
    assert is_blocked is expected_blocked
    if expected_blocked:
        assert reason is not None
        assert "AI" in reason
    else:
        assert reason is None
