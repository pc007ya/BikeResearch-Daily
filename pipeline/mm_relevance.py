"""Shared relevance gate for Micro-mobility media items.

Drops content that is off-topic for micro-mobility even when published by
micro-mobility outlets (e.g. Zag Daily's "connected" desk covers robotaxis):
  * autonomous / self-driving / robotaxi / driverless vehicle news
  * company directory or help-center pages surfaced by Google News `site:` queries
  * bare subreddit landing pages and marketplace index pages
  * stale items older than `max_age_days`
"""

from __future__ import annotations

import re
from datetime import date, datetime

# Autonomous-driving & robotaxi topics are explicitly out of scope for micro-mobility.
AUTONOMOUS_EXCLUDE_RE = re.compile(
    r"\b("
    r"autonomous|self[- ]driving|driverless|robo[- ]?taxis?|robo[- ]?vans?|robo[- ]?bus(es)?|"
    r"robotaxi|robotruck|autonomous\s+vehicles?|AVs?\b(?=\s+(software|fleet|testing|deployment|operations))|"
    r"weride|waymo|pony\.ai|zoox|mobileye|aurora\s+innovation|baidu\s+apollo|apollo\s+go|"
    r"lidar|adas|level\s*[45]\s+autonomy|tesla\s+fsd|full\s+self[- ]driving"
    r")\b"
    r"|自動駕駛|無人駕駛|自驾|无人驾驶|robotaxi",
    re.I,
)

# Generic non-article page titles returned by `site:` searches.
_JUNK_TITLE_RE = re.compile(
    r"^(r/[A-Za-z0-9_]+|小惡魔市集|單車 - 小惡魔市集|historical stock price|pausing your ride|"
    r"manufacturing partners|style guide|checkout|login|sign in|user agreement|"
    r"wallet terms\s*&\s*conditions|terms of (?:service|use)|privacy policy|Q[1-4]\s+20\d\d)$"
    r"|súgóközpont|help\s*center|helpcenter|felhasználó profilja|user profile|\|\s*biography\b",
    re.I,
)


def is_autonomous_topic(text: str) -> bool:
    return bool(AUTONOMOUS_EXCLUDE_RE.search(text or ""))


def _age_days(date_str: str, today: date | None = None) -> int | None:
    if not date_str:
        return None
    try:
        d = datetime.strptime(date_str[:10], "%Y-%m-%d").date()
    except ValueError:
        return None
    return ((today or date.today()) - d).days


def is_relevant_mm_item(
    title: str,
    summary: str = "",
    *,
    date_str: str = "",
    min_title_words: int = 0,
    max_age_days: int | None = 365,
    today: date | None = None,
) -> bool:
    """Return True when an item is on-topic, fresh and a real article."""
    t = (title or "").strip()
    if not t:
        return False
    # Title-only: newsletter digests (e.g. micromobility.io) list several unrelated stories in
    # their summaries, so a summary mention of "driverless vans" must not drop a Lime contract story.
    if is_autonomous_topic(t):
        return False
    if _JUNK_TITLE_RE.search(t):
        return False
    if min_title_words:
        # CJK titles carry meaning without spaces; only gate Latin-script titles by word count.
        if not re.search(r"[\u3040-\u30ff\u4e00-\u9fff]", t) and len(t.split()) < min_title_words:
            return False
    if max_age_days is not None:
        age = _age_days(date_str, today)
        if age is not None and age > max_age_days:
            return False
    return True
