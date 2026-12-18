"""Daily RSS/Atom collector for approved news sources."""

from __future__ import annotations

import argparse
import calendar
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import feedparser
import requests
import yaml

from clean import (
    ALLOWED_DOMAINS,
    classify_domain,
    deduplicate_items,
    make_excerpt,
    make_item_id,
    strip_html,
)

IST = timezone(timedelta(hours=5, minutes=30))
MAX_ITEMS_PER_SOURCE_PER_DAY = 20
RETENTION_DAYS = 30
REQUEST_TIMEOUT_SECONDS = 20
USER_AGENT = "DailyNewsReaderBot/1.0 (+https://github.com/)"

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_CONFIG_PATH = ROOT_DIR / "config" / "sources.yaml"
DEFAULT_DATA_DIR = ROOT_DIR / "data"


def load_sources(config_path: Path = DEFAULT_CONFIG_PATH) -> list[dict[str, Any]]:
    """Load approved sources from YAML configuration."""
    with config_path.open("r", encoding="utf-8") as fh:
        payload = yaml.safe_load(fh) or {}
    sources = payload.get("sources", [])
    if not isinstance(sources, list):
        raise ValueError("config/sources.yaml must contain a 'sources' list")
    return sources


def parse_entry_datetime(entry: dict[str, Any], now_ist: datetime) -> datetime:
    """Extract entry publication datetime in IST, falling back to now_ist."""
    parsed_struct = entry.get("published_parsed") or entry.get("updated_parsed")
    if parsed_struct:
        timestamp = calendar.timegm(parsed_struct)
        return datetime.fromtimestamp(timestamp, tz=timezone.utc).astimezone(IST)
    return now_ist


def fetch_feed(url: str) -> feedparser.FeedParserDict:
    """Fetch and parse a single RSS/Atom feed."""
    response = requests.get(
        url,
        timeout=REQUEST_TIMEOUT_SECONDS,
        headers={"User-Agent": USER_AGENT},
    )
    response.raise_for_status()
    return feedparser.parse(response.content)


def build_item(
    entry: dict[str, Any],
    source: dict[str, Any],
    now_ist: datetime,
) -> dict[str, Any] | None:
    """Convert a feedparser entry into the canonical news item schema."""
    link = (entry.get("link") or "").strip()
    title = strip_html(entry.get("title"))
    if not link or not title:
        return None

    raw_summary = entry.get("summary") or entry.get("description") or ""
    excerpt = make_excerpt(raw_summary)
    published_dt = parse_entry_datetime(entry, now_ist)

    domain = classify_domain(
        title=title,
        excerpt=excerpt,
        default_domain=source.get("default_domain", "World"),
        keyword_matching=bool(source.get("keyword_matching", False)),
    )

    return {
        "id": make_item_id(link),
        "title": title,
        "source": source["name"],
        "type": source["type"],
        "domain": domain,
        "published": published_dt.isoformat(timespec="seconds"),
        "date": published_dt.strftime("%Y-%m-%d"),
        "excerpt": excerpt,
        "summary": "",
        "url": link,
    }


def collect_from_sources(
    sources: list[dict[str, Any]],
    now_ist: datetime | None = None,
    fetcher=fetch_feed,
) -> tuple[dict[str, list[dict[str, Any]]], list[str]]:
    """Fetch all sources, cap at 20 items per source per day, and group by IST date."""
    current_ist = now_ist or datetime.now(IST)
    cutoff_date = (current_ist.date() - timedelta(days=RETENTION_DAYS - 1)).strftime("%Y-%m-%d")
    by_date: dict[str, list[dict[str, Any]]] = {}
    errors: list[str] = []

    for source in sources:
        name = source["name"]
        url = source["url"]
        try:
            parsed = fetcher(url)
            entries = list(getattr(parsed, "entries", []) or [])
            if getattr(parsed, "bozo", False) and not entries:
                raise ValueError(f"Malformed feed: {getattr(parsed, 'bozo_exception', 'unknown')}")

            per_source_by_date: dict[str, list[dict[str, Any]]] = {}
            for entry in entries:
                item = build_item(entry, source, current_ist)
                if not item or item["date"] < cutoff_date:
                    continue
                per_source_by_date.setdefault(item["date"], []).append(item)

            for day, day_items in per_source_by_date.items():
                day_items.sort(key=lambda x: x["published"], reverse=True)
                capped = day_items[:MAX_ITEMS_PER_SOURCE_PER_DAY]
                by_date.setdefault(day, []).extend(capped)
        except Exception as exc:  # noqa: BLE001
            msg = f"{name} ({url}): {exc}"
            errors.append(msg)
            print(f"[WARN] Skipping source {msg}", file=sys.stderr)

    return by_date, errors


def merge_and_write_daily_files(
    by_date: dict[str, list[dict[str, Any]]],
    data_dir: Path,
    now_ist: datetime | None = None,
) -> list[str]:
    """Merge new items into daily JSON files, prune >30 days, and update index.json."""
    current_ist = now_ist or datetime.now(IST)
    data_dir.mkdir(parents=True, exist_ok=True)
    cutoff_date = (current_ist.date() - timedelta(days=RETENTION_DAYS - 1)).strftime("%Y-%m-%d")

    for day, new_items in by_date.items():
        if day < cutoff_date:
            continue
        day_path = data_dir / f"{day}.json"
        existing_items: list[dict[str, Any]] = []
        if day_path.exists():
            with day_path.open("r", encoding="utf-8") as fh:
                existing_payload = json.load(fh)
                existing_items = existing_payload.get("items", [])

        merged = deduplicate_items(existing_items + new_items)
        merged.sort(key=lambda x: x["published"], reverse=True)
        with day_path.open("w", encoding="utf-8") as fh:
            json.dump({"date": day, "items": merged}, fh, ensure_ascii=False, indent=2)

    # Prune old daily files beyond 30-day retention
    kept_dates: list[str] = []
    all_sources: set[str] = set()
    for path in sorted(data_dir.glob("????-??-??.json")):
        day_str = path.stem
        if day_str < cutoff_date:
            path.unlink()
        else:
            kept_dates.append(day_str)
            with path.open("r", encoding="utf-8") as fh:
                day_payload = json.load(fh)
                for item in day_payload.get("items", []):
                    all_sources.add(item["source"])

    kept_dates.sort(reverse=True)
    index_payload = {
        "last_updated": current_ist.isoformat(timespec="seconds"),
        "dates": kept_dates,
        "sources": sorted(all_sources),
        "domains": list(ALLOWED_DOMAINS),
    }
    with (data_dir / "index.json").open("w", encoding="utf-8") as fh:
        json.dump(index_payload, fh, ensure_ascii=False, indent=2)

    return kept_dates


def verify_feeds(config_path: Path = DEFAULT_CONFIG_PATH) -> int:
    """Verify each feed in config/sources.yaml and print a status report."""
    sources = load_sources(config_path)
    failures = 0
    for source in sources:
        name = source["name"]
        url = source["url"]
        try:
            parsed = fetch_feed(url)
            count = len(getattr(parsed, "entries", []) or [])
            if count == 0:
                print(f"[FAIL] {name}: 0 entries ({url})")
                failures += 1
            else:
                print(f"[OK]   {name}: {count} entries ({url})")
        except Exception as exc:  # noqa: BLE001
            print(f"[FAIL] {name}: {exc} ({url})")
            failures += 1
    return 1 if failures == len(sources) else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Collect daily news from approved RSS feeds.")
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG_PATH)
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--verify", action="store_true", help="Verify feeds without writing data.")
    args = parser.parse_args(argv)

    if args.verify:
        return verify_feeds(args.config)

    sources = load_sources(args.config)
    now_ist = datetime.now(IST)
    by_date, errors = collect_from_sources(sources, now_ist=now_ist)

    total_items = sum(len(items) for items in by_date.values())
    if total_items == 0 and len(errors) == len(sources):
        print("[ERROR] All sources failed. Keeping existing data.", file=sys.stderr)
        return 1

    kept_dates = merge_and_write_daily_files(by_date, args.data_dir, now_ist=now_ist)
    print(f"Collected {total_items} items across {len(by_date)} day(s). Retained {len(kept_dates)} day(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
