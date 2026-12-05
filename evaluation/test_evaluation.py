"""Offline safeguards: no model, network, or production DB writes."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import evaluate as ev


class EvaluationTests(unittest.TestCase):

    def test_missing_source_does_not_count_as_complete(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(ev, "CACHE", Path(folder)):
            case = {"articles": [{"url": "https://example.org/1", "headline": "Test", "publisher": "P", "publication_date": "2026-11-21", "display_order": 1}]}
            sources, texts, complete = ev.evidence(case)
            self.assertFalse(complete)
            self.assertEqual(texts, [])
            ev.save(ev.cache_path(case["articles"][0]["url"]), {"status": "retrieved", "text": "Evidence"})
            sources, texts, complete = ev.evidence(case)
            self.assertTrue(complete)
            self.assertNotIn("text", sources[0])  # bodies never enter exported reports
            self.assertIn("Evidence", texts[0])
            self.assertFalse(ev.evidence({"articles": []})[2])


    def test_hash_changes_when_evidence_or_rubric_changes(self):
        self.assertNotEqual(ev.digest(["summary", "body1"]), ev.digest(["summary", "body2"]))
        self.assertEqual(ev.digest({"a": 1, "b": 2}), ev.digest({"b": 2, "a": 1}))

    def test_long_prompt_rejected_before_model_call(self):
        with patch("tokenizers.Tokenizer.from_file") as tokenizer:
            tokenizer.return_value.encode.return_value.ids = [1] * ev.CONTEXT
            judge = ev.make_judge()
            with patch.object(ev.httpx, "post", side_effect=AssertionError("Model called")):
                with self.assertRaisesRegex(ValueError, "no text was truncated"):
                    judge.generate("Oversized article bundle")


if __name__ == "__main__":
    unittest.main()
