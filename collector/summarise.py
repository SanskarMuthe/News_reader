"""Daily AI summariser using the Gemini API."""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any

import requests

DEFAULT_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
BATCH_SIZE = 15  # 10-20 items per API call per SPEC.md
MAX_RETRIES = 3
REQUEST_TIMEOUT_SECONDS = 45
RATE_LIMIT_DELAY_SECONDS = 2.0

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = ROOT_DIR / "data"


def chunk_items(items: list[dict[str, Any]], size: int = BATCH_SIZE) -> list[list[dict[str, Any]]]:
    """Split items into batches of 10-20 items."""
    return [items[i : i + size] for i in range(0, len(items), size)]


def build_prompt(batch: list[dict[str, Any]]) -> str:
    """Build a prompt instructing Gemini to summarize strictly from headline and excerpt."""
    compact = [
        {
            "id": item["id"],
            "title": item.get("title", ""),
            "excerpt": item.get("excerpt", ""),
        }
        for item in batch
    ]
    return (
        "Summarise each news item below in 1-2 short, neutral sentences using ONLY the "
        "provided title and excerpt. Do not invent facts or add outside context. "
        "Return a JSON array of objects with keys \"id\" and \"summary\".\n\n"
        + json.dumps(compact, ensure_ascii=False)
    )


def call_gemini_batch(
    batch: list[dict[str, Any]],
    api_key: str,
    model: str = DEFAULT_MODEL,
    session: Any = requests,
) -> dict[str, str]:
    """Call the Gemini API for one batch with retry/backoff on rate limits."""
    url = f"{GEMINI_API_BASE}/{model}:generateContent"
    payload = {
        "contents": [{"parts": [{"text": build_prompt(batch)}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "id": {"type": "STRING"},
                        "summary": {"type": "STRING"},
                    },
                    "required": ["id", "summary"],
                },
            },
        },
    }

    last_exc: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            response = session.post(
                url,
                params={"key": api_key},
                json=payload,
                timeout=REQUEST_TIMEOUT_SECONDS,
            )
            if response.status_code in {429, 500, 502, 503, 504}:
                raise RuntimeError(f"Transient HTTP {response.status_code}")
            response.raise_for_status()
            data = response.json()
            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "[]")
            )
            parsed = json.loads(text)
            if not isinstance(parsed, list):
                return {}
            return {
                str(entry["id"]): str(entry["summary"]).strip()
                for entry in parsed
                if isinstance(entry, dict) and entry.get("id") and entry.get("summary")
            }
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt < MAX_RETRIES:
                time.sleep(RATE_LIMIT_DELAY_SECONDS * (2 ** (attempt - 1)))

    print(f"[WARN] Gemini batch failed after {MAX_RETRIES} attempts: {last_exc}", file=sys.stderr)
    return {}


def summarise_data_dir(
    data_dir: Path,
    api_key: str,
    model: str = DEFAULT_MODEL,
    batch_caller=call_gemini_batch,
) -> int:
    """Summarise all unsummarised items across daily JSON files without repeating any."""
    updated_count = 0
    for day_path in sorted(data_dir.glob("????-??-??.json"), reverse=True):
        with day_path.open("r", encoding="utf-8") as fh:
            day_payload = json.load(fh)

        items = day_payload.get("items", [])
        pending = [item for item in items if not (item.get("summary") or "").strip()]
        if not pending:
            continue

        summaries_by_id: dict[str, str] = {}
        for idx, batch in enumerate(chunk_items(pending, BATCH_SIZE)):
            if idx > 0:
                time.sleep(RATE_LIMIT_DELAY_SECONDS)
            result = batch_caller(batch, api_key=api_key, model=model)
            summaries_by_id.update(result)

        changed = False
        for item in items:
            if not (item.get("summary") or "").strip() and item["id"] in summaries_by_id:
                item["summary"] = summaries_by_id[item["id"]]
                updated_count += 1
                changed = True

        if changed:
            with day_path.open("w", encoding="utf-8") as fh:
                json.dump(day_payload, fh, ensure_ascii=False, indent=2)

    return updated_count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Summarise collected news items via Gemini API.")
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL)
    args = parser.parse_args(argv)

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        print("[WARN] GEMINI_API_KEY is not set; skipping AI summarisation.", file=sys.stderr)
        return 0

    count = summarise_data_dir(args.data_dir, api_key=api_key, model=args.model)
    print(f"Added AI summaries for {count} item(s) using model {args.model}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
