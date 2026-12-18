"""Unit tests for Phase 4 Gemini summariser."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "collector"))

from summarise import chunk_items, summarise_data_dir  # noqa: E402


def test_chunk_items_batches_between_10_and_20() -> None:
    items = [{"id": str(i)} for i in range(32)]
    batches = chunk_items(items, size=15)
    assert [len(b) for b in batches] == [15, 15, 2]


def test_summarise_skips_already_summarised_items(tmp_path: Path) -> None:
    day_file = tmp_path / "2026-12-05.json"
    day_file.write_text(
        json.dumps(
            {
                "date": "2026-12-05",
                "items": [
                    {
                        "id": "done1",
                        "title": "Already done",
                        "excerpt": "Excerpt 1",
                        "summary": "Existing summary.",
                    },
                    {
                        "id": "todo1",
                        "title": "Needs summary",
                        "excerpt": "Excerpt 2",
                        "summary": "",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )

    seen_ids: list[str] = []

    def fake_caller(batch, api_key, model):
        for item in batch:
            seen_ids.append(item["id"])
        return {item["id"]: f"Summary for {item['id']}" for item in batch}

    count = summarise_data_dir(tmp_path, api_key="test-key", model="gemini-2.5-flash", batch_caller=fake_caller)
    assert count == 1
    assert seen_ids == ["todo1"]

    updated = json.loads(day_file.read_text(encoding="utf-8"))
    assert updated["items"][0]["summary"] == "Existing summary."
    assert updated["items"][1]["summary"] == "Summary for todo1"
