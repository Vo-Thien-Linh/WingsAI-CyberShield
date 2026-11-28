import os
import json
import unittest
import pytest

pytestmark = pytest.mark.unit

from app.image_moderation.config import DEFAULT_THRESHOLDS, MODEL_CONFIG_PATH, get_image_moderation_thresholds
from app.image_moderation.policy import PENDING_REVIEW, REJECTED, SAFE, SENSITIVE, decide_content_moderation, decide_image_moderation, image_preview_payload


class ImageModerationPolicyTests(unittest.TestCase):
    def test_default_thresholds_when_env_missing(self):
        for name in ("IMAGE_MOD_VIOLENCE_REJECT", "IMAGE_MOD_NSFW_BLUR", "IMAGE_MOD_REVIEW_FLOOR", "IMAGE_MOD_SAFE_MIN"):
            os.environ.pop(name, None)
        self.assertEqual(get_image_moderation_thresholds(), DEFAULT_THRESHOLDS)

    def test_invalid_thresholds_fall_back(self):
        os.environ["IMAGE_MOD_REVIEW_FLOOR"] = "0.9"
        os.environ["IMAGE_MOD_NSFW_BLUR"] = "0.7"
        try:
            self.assertEqual(get_image_moderation_thresholds(), DEFAULT_THRESHOLDS)
        finally:
            os.environ.pop("IMAGE_MOD_REVIEW_FLOOR", None)
            os.environ.pop("IMAGE_MOD_NSFW_BLUR", None)

    def test_ordered_decisions(self):
        self.assertEqual(decide_image_moderation({"safe": .9, "nsfw": .05, "violence": .05})["decision"], SAFE)
        self.assertEqual(decide_image_moderation({"safe": .1, "nsfw": .1, "violence": .8})["decision"], REJECTED)
        self.assertEqual(decide_image_moderation({"safe": .1, "nsfw": .8, "violence": .1})["decision"], SENSITIVE)
        self.assertEqual(decide_image_moderation({"safe": .5, "nsfw": .1, "violence": .4})["decision"], PENDING_REVIEW)
        self.assertEqual(decide_image_moderation(None, failed=True)["decision"], PENDING_REVIEW)
        self.assertEqual(decide_content_moderation([{"scores": {"safe": .99, "nsfw": .005, "violence": .005}}, {"scores": {"safe": .1, "nsfw": .1, "violence": .8}}])["decision"], REJECTED)

    def test_preview_payload_preserves_confidence_for_selected_image_label(self):
        result = decide_image_moderation({"safe": .05, "nsfw": .08, "violence": .87})
        payload = image_preview_payload(result)
        self.assertEqual(payload["category"], "VIOLATION")
        self.assertEqual(payload["confidence"], .87)
        self.assertEqual(payload["confidenceLabel"], "Bạo lực")
        self.assertEqual(payload["source"], "efficientnet-b1")

    def test_failed_preview_does_not_invent_confidence(self):
        payload = image_preview_payload(decide_image_moderation(None, failed=True))
        self.assertEqual(payload["category"], "PENDING_REVIEW")
        self.assertIsNone(payload["confidence"])
        self.assertEqual(payload["source"], "unavailable")

    def test_model_config_auto_approve_threshold_is_loaded_and_auto_hide_is_preserved(self):
        with MODEL_CONFIG_PATH.open("r", encoding="utf-8") as handle:
            thresholds = json.load(handle)["thresholds"]
        self.assertEqual(thresholds["auto_approve_safe"], 0.60)
        self.assertEqual(thresholds["auto_hide"], 0.50)
        self.assertEqual(DEFAULT_THRESHOLDS.safe_min, 0.60)

    def test_safe_score_auto_approves_only_above_sixty_percent(self):
        for safe in (0.6531660, 0.6001):
            scores = {"safe": safe, "nsfw": (1 - safe) / 2, "violence": (1 - safe) / 2}
            self.assertEqual(decide_image_moderation(scores)["decision"], SAFE)

        for safe in (0.6000, 0.5999):
            scores = {"safe": safe, "nsfw": (1 - safe) / 2, "violence": (1 - safe) / 2}
            self.assertEqual(decide_image_moderation(scores)["decision"], PENDING_REVIEW)

    def test_medium_violence_stays_in_review_even_with_low_safe_score(self):
        result = decide_image_moderation({"safe": 0.1128123, "nsfw": 0.0931805, "violence": 0.7940072})
        self.assertEqual(result["decision"], PENDING_REVIEW)

    def test_non_numeric_env_threshold_falls_back_to_default(self):
        os.environ["IMAGE_MOD_SAFE_MIN"] = "not-a-float"
        try:
            self.assertEqual(get_image_moderation_thresholds(), DEFAULT_THRESHOLDS)
        finally:
            os.environ.pop("IMAGE_MOD_SAFE_MIN", None)

    def test_malformed_scores_empty_batch_and_pending_preview_label(self):
        self.assertEqual(decide_image_moderation({"safe": 1.0})["decision"], PENDING_REVIEW)
        empty_batch = decide_content_moderation([])
        self.assertEqual(empty_batch["decision"], SAFE)
        self.assertEqual(empty_batch["images"], [])

        pending = decide_image_moderation({"safe": 0.45, "nsfw": 0.15, "violence": 0.40})
        payload = image_preview_payload(pending)
        self.assertEqual(payload["category"], "PENDING_REVIEW")
        self.assertEqual(payload["confidenceLabel"], "Bạo lực")
        self.assertEqual(payload["confidence"], 0.40)


if __name__ == "__main__":
    unittest.main()
