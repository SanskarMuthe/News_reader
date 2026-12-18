"""Unit tests for Phase 1 collector and cleaner."""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "collector"))

from clean import (  # noqa: E402
    classify_domain,
    deduplicate_items,
    is_near_duplicate,
    make_excerpt,
    make_item_id,
    strip_html,
)
from fetch import (  # noqa: E402
    IST,
    collect_from_sources,
    merge_and_write_daily_files,
)


def test_strip_html_removes_scripts_and_tags() -> None:
    raw = '<p>Hello <b>world</b>!</p><script>alert("xss")</script> More &amp; text.'
    assert strip_html(raw) == "Hello world! More & text."


def test_make_excerpt_truncates_cleanly() -> None:
    long_text = "word " * 100
    excerpt = make_excerpt(long_text, max_chars=50)
    assert len(excerpt) <= 50
    assert excerpt.endswith("…")


def test_make_item_id_ignores_utm_params() -> None:
    id1 = make_item_id("https://example.com/news/item-1?utm_source=rss")
    id2 = make_item_id("https://example.com/news/item-1/")
    assert id1 == id2
    assert len(id1) == 16


def test_classify_domain_keyword_and_fallback() -> None:
    assert classify_domain("RBI cuts repo rate", "Inflation eased", "India", keyword_matching=True) == "Finance"
    assert classify_domain("Local festival held", "Crowds gathered", "India", keyword_matching=True) == "India"
    assert classify_domain("RBI cuts repo rate", "Inflation eased", "World", keyword_matching=False) == "World"


def test_deduplicate_items_merges_urls_and_near_duplicates() -> None:
    items = [
        {
            "id": "a",
            "title": "India wins test series in Melbourne",
            "source": "The Hindu",
            "type": "newspaper",
            "domain": "Sports",
            "published": "2026-12-05T08:00:00+05:30",
            "date": "2026-12-05",
            "excerpt": "Short",
            "summary": "Existing AI summary",
            "url": "https://example.com/1",
        },
        {
            "id": "b",
            "title": "India wins test series in Melbourne!",
            "source": "BBC",
            "type": "channel",
            "domain": "Sports",
            "published": "2026-12-05T08:05:00+05:30",
            "date": "2026-12-05",
            "excerpt": "Longer excerpt from second source",
            "summary": "",
            "url": "https://other.example.com/2",
        },
    ]
    assert is_near_duplicate(items[0]["title"], items[1]["title"])
    merged = deduplicate_items(items)
    assert len(merged) == 1
    assert merged[0]["summary"] == "Existing AI summary"
    assert merged[0]["excerpt"] == "Longer excerpt from second source"


def test_collect_caps_20_per_source_per_day_and_skips_failing_source() -> None:
    now_ist = datetime(2026, 12, 5, 6, 0, tzinfo=IST)
    utc_struct = datetime(2026, 12, 5, 0, 0, tzinfo=timezone.utc).timetuple()

    sources = [
        {"name": "Good Source", "type": "newspaper", "url": "https://good.example/rss", "default_domain": "India"},
        {"name": "Bad Source", "type": "channel", "url": "https://bad.example/rss", "default_domain": "World"},
    ]

    def fake_fetcher(url: str):
        if "bad.example" in url:
            raise RuntimeError("timeout")
        entries = [
            {
                "title": f"Headline {i}",
                "link": f"https://good.example/article-{i}",
                "summary": f"Summary {i}",
                "published_parsed": utc_struct,
            }
            for i in range(25)
        ]
        return SimpleNamespace(entries=entries, bozo=False)

    by_date, errors = collect_from_sources(sources, now_ist=now_ist, fetcher=fake_fetcher)
    assert len(errors) == 1
    assert "2026-12-05" in by_date
    assert len(by_date["2026-12-05"]) == 20


def test_merge_and_write_prunes_old_files_and_writes_index(tmp_path: Path) -> None:
    now_ist = datetime(2026, 12, 5, 6, 0, tzinfo=IST)
    old_day = (now_ist.date() - timedelta(days=35)).strftime("%Y-%m-%d")
    (tmp_path / f"{old_day}.json").write_text('{"date":"' + old_day + '","items":[]}', encoding="utf-8")

    by_date = {
        "2026-12-05": [
            {
                "id": "abc123",
                "title": "Test story",
                "source": "The Hindu - India",
                "type": "newspaper",
                "domain": "India",
                "published": "2026-12-05T06:00:00+05:30",
                "date": "2026-12-05",
                "excerpt": "Excerpt text",
                "summary": "",
                "url": "https://example.com/story",
            }
        ]
    }
    kept = merge_and_write_daily_files(by_date, tmp_path, now_ist=now_ist)
    assert kept == ["2026-12-05"]
    assert not (tmp_path / f"{old_day}.json").exists()

    index_data = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))
    assert index_data["dates"] == ["2026-12-05"]
    assert index_data["sources"] == ["The Hindu - India"]
