"""Cleaning, normalization, domain tagging, and deduplication utilities."""

from __future__ import annotations

import hashlib
import html
import re
from difflib import SequenceMatcher
from html.parser import HTMLParser
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

ALLOWED_DOMAINS = (
    "India",
    "World",
    "Politics",
    "Finance",
    "Sports",
    "Technology",
    "Science",
    "Health",
    "Environment",
    "Documentaries",
)

DOMAIN_KEYWORDS: dict[str, tuple[str, ...]] = {
    "Finance": (
        "rbi",
        "reserve bank",
        "economy",
        "economic",
        "inflation",
        "gdp",
        "stock",
        "market",
        "rupee",
        "tariff",
        "budget",
        "tax",
        "bank",
        "imf",
        "world bank",
        "trade",
    ),
    "Politics": (
        "election",
        "parliament",
        "minister",
        "prime minister",
        "president",
        "senate",
        "congress",
        "cabinet",
        "bill",
        "policy",
        "diplomat",
        "summit",
        "government",
        "opposition",
    ),
    "Technology": (
        "ai",
        "artificial intelligence",
        "software",
        "cyber",
        "semiconductor",
        "chip",
        "tech",
        "digital",
        "data",
        "robot",
        "quantum",
        "internet",
        "smartphone",
        "startup",
    ),
    "Science": (
        "isro",
        "nasa",
        "space",
        "orbit",
        "rocket",
        "physics",
        "astronomy",
        "research",
        "scientist",
        "discovery",
        "genome",
        "satellite",
    ),
    "Health": (
        "health",
        "who",
        "vaccine",
        "hospital",
        "disease",
        "virus",
        "medical",
        "medicine",
        "doctor",
        "mental health",
        "nutrition",
        "outbreak",
    ),
    "Environment": (
        "climate",
        "carbon",
        "emission",
        "renewable",
        "solar",
        "flood",
        "drought",
        "wildfire",
        "biodiversity",
        "pollution",
        "forest",
        "glacier",
    ),
    "Sports": (
        "cricket",
        "football",
        "olympic",
        "tennis",
        "badminton",
        "chess",
        "match",
        "tournament",
        "world cup",
        "medal",
        "athlete",
    ),
    "India": (
        "india",
        "delhi",
        "mumbai",
        "bengaluru",
        "chennai",
        "kolkata",
        "lok sabha",
        "rajya sabha",
        "supreme court of india",
    ),
    "Documentaries": ("documentary",),
}

_TRACKING_QUERY_PREFIXES = ("utm_", "fbclid", "gclid", "mc_cid", "mc_eid")


class _HTMLTextExtractor(HTMLParser):
    """Strip HTML tags safely and ignore script/style contents."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self._chunks: list[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style"}:
            self._skip_depth += 1

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style"} and self._skip_depth > 0:
            self._skip_depth -= 1
        elif tag.lower() in {"p", "br", "div", "li"}:
            self._chunks.append(" ")

    def handle_data(self, data: str) -> None:
        if self._skip_depth == 0:
            self._chunks.append(data)

    def handle_entityref(self, name: str) -> None:
        if self._skip_depth == 0:
            self._chunks.append(html.unescape(f"&{name};"))

    def handle_charref(self, name: str) -> None:
        if self._skip_depth == 0:
            self._chunks.append(html.unescape(f"&#{name};"))

    def get_text(self) -> str:
        return "".join(self._chunks)


def strip_html(raw: str | None) -> str:
    """Return plain, whitespace-normalized text from untrusted feed HTML."""
    if not raw:
        return ""
    extractor = _HTMLTextExtractor()
    extractor.feed(raw)
    extractor.close()
    text = html.unescape(extractor.get_text())
    return re.sub(r"\s+", " ", text).strip()


def make_excerpt(raw: str | None, max_chars: int = 280) -> str:
    """Clean feed text and truncate to a short excerpt without copying full articles."""
    text = strip_html(raw)
    if len(text) <= max_chars:
        return text
    truncated = text[: max_chars - 1].rsplit(" ", 1)[0].rstrip(".,;:")
    if not truncated:
        truncated = text[: max_chars - 1]
    return f"{truncated}…"


def normalize_url(url: str) -> str:
    """Normalize a URL by removing common tracking parameters and trailing slashes."""
    parsed = urlparse(url.strip())
    filtered_query = [
        (k, v)
        for k, v in parse_qsl(parsed.query, keep_blank_values=True)
        if not k.lower().startswith(_TRACKING_QUERY_PREFIXES)
    ]
    clean_path = parsed.path.rstrip("/") or "/"
    return urlunparse(
        (
            parsed.scheme.lower(),
            parsed.netloc.lower(),
            clean_path,
            parsed.params,
            urlencode(filtered_query),
            "",
        )
    )


def make_item_id(url: str) -> str:
    """Generate a deterministic short ID from the normalized item URL."""
    canonical = normalize_url(url)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:16]


def classify_domain(
    title: str,
    excerpt: str,
    default_domain: str,
    keyword_matching: bool = False,
) -> str:
    """Assign a domain from ALLOWED_DOMAINS using optional keyword matching."""
    fallback = default_domain if default_domain in ALLOWED_DOMAINS else "World"
    if not keyword_matching:
        return fallback

    haystack = f" {title} {excerpt} ".lower()
    for domain, keywords in DOMAIN_KEYWORDS.items():
        for kw in keywords:
            pattern = rf"\b{re.escape(kw)}\b"
            if re.search(pattern, haystack):
                return domain
    return fallback


def _normalize_title_for_compare(title: str) -> str:
    lowered = title.lower()
    alnum = re.sub(r"[^a-z0-9\s]", " ", lowered)
    return re.sub(r"\s+", " ", alnum).strip()


def is_near_duplicate(title_a: str, title_b: str, threshold: float = 0.86) -> bool:
    """Return True if two headlines are identical or near-identical."""
    norm_a = _normalize_title_for_compare(title_a)
    norm_b = _normalize_title_for_compare(title_b)
    if not norm_a or not norm_b:
        return False
    if norm_a == norm_b:
        return True
    return SequenceMatcher(None, norm_a, norm_b).ratio() >= threshold


def deduplicate_items(items: list[dict]) -> list[dict]:
    """Merge items sharing the same normalized URL or near-identical headlines."""
    deduped: list[dict] = []
    seen_urls: dict[str, int] = {}

    for item in items:
        norm_url = normalize_url(item["url"])
        existing_idx = seen_urls.get(norm_url)

        if existing_idx is None:
            for idx, existing in enumerate(deduped):
                if is_near_duplicate(item["title"], existing["title"]):
                    existing_idx = idx
                    break

        if existing_idx is None:
            seen_urls[norm_url] = len(deduped)
            deduped.append(item)
        else:
            existing = deduped[existing_idx]
            # Preserve existing summary if present; keep richer excerpt
            if not existing.get("summary") and item.get("summary"):
                existing["summary"] = item["summary"]
            if len(item.get("excerpt", "")) > len(existing.get("excerpt", "")):
                existing["excerpt"] = item["excerpt"]

    return deduped
