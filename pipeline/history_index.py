"""Permanent archive snapshot saver & unified history index builder.

Permanently retains ALL historical daily JSON reports, daily PPTX briefings,
weekly sales snapshots, and daily SEO snapshots without ever deleting expired
files. Computes the 60-day (2-month) archive boundary so the main page stays
focused on recent editions while older editions (age >= 60 days) are cleanly
surfaced in the dedicated History Database tab with year-month filtering,
full-text search, and on-demand viewing.
"""

from __future__ import annotations

import json
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

CST = timezone(timedelta(hours=8))
ARCHIVE_THRESHOLD_DAYS = 60
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _parse_date(raw: str) -> date | None:
    if not raw or not _DATE_RE.fullmatch(raw):
        return None
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return None


def _compact_search(parts: list[str], limit: int = 3600) -> str:
    seen: set[str] = set()
    cleaned: list[str] = []
    for p in parts:
        s = re.sub(r"\s+", " ", str(p or "")).strip()
        if not s:
            continue
        low = s.lower()
        if low in seen:
            continue
        seen.add(low)
        cleaned.append(s)
    joined = " | ".join(cleaned)
    return joined[:limit]


def save_sales_snapshot(docs_dir: Path, dataset: dict[str, Any], date_str: str | None = None) -> Path:
    """Permanently archive a dated weekly sales snapshot under docs/data/archive/sales/."""
    snap_date = date_str or dataset.get("meta", {}).get("updated_at") or datetime.now(CST).strftime("%Y-%m-%d")
    if _parse_date(snap_date) is None:
        snap_date = datetime.now(CST).strftime("%Y-%m-%d")
    sales_arch_dir = docs_dir / "data" / "archive" / "sales"
    sales_arch_dir.mkdir(parents=True, exist_ok=True)
    snap_path = sales_arch_dir / f"{snap_date}.json"
    snap_path.write_text(json.dumps(dataset, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return snap_path


def save_seo_snapshot(docs_dir: Path, payload: dict[str, Any], date_str: str | None = None) -> Path:
    """Permanently archive a dated daily SEO trends snapshot under docs/data/archive/seo/."""
    snap_date = date_str or payload.get("date") or datetime.now(CST).strftime("%Y-%m-%d")
    if _parse_date(snap_date) is None:
        snap_date = datetime.now(CST).strftime("%Y-%m-%d")
    seo_arch_dir = docs_dir / "data" / "archive" / "seo"
    seo_arch_dir.mkdir(parents=True, exist_ok=True)
    snap_path = seo_arch_dir / f"{snap_date}.json"
    snap_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return snap_path


def save_micromobility_seo_snapshot(docs_dir: Path, payload: dict[str, Any], date_str: str | None = None) -> Path:
    """Permanently archive a dated Micro-mobility SEO snapshot under docs/data/archive/micromobility_seo/."""
    snap_date = date_str or payload.get("date") or datetime.now(CST).strftime("%Y-%m-%d")
    if _parse_date(snap_date) is None:
        snap_date = datetime.now(CST).strftime("%Y-%m-%d")
    mm_arch_dir = docs_dir / "data" / "archive" / "micromobility_seo"
    mm_arch_dir.mkdir(parents=True, exist_ok=True)
    snap_path = mm_arch_dir / f"{snap_date}.json"
    snap_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return snap_path


def save_mm_daily_snapshot(docs_dir: Path, payload: dict[str, Any], date_str: str | None = None) -> Path:
    """Permanently archive a dated Micro-mobility Daily Intelligence snapshot under docs/data/archive/mm_daily/."""
    snap_date = date_str or payload.get("date") or datetime.now(CST).strftime("%Y-%m-%d")
    if _parse_date(snap_date) is None:
        snap_date = datetime.now(CST).strftime("%Y-%m-%d")
    arch_dir = docs_dir / "data" / "archive" / "mm_daily"
    arch_dir.mkdir(parents=True, exist_ok=True)
    snap_path = arch_dir / f"{snap_date}.json"
    clean = {k: v for k, v in payload.items() if not k.startswith("_")}
    snap_path.write_text(json.dumps(clean, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return snap_path


def save_ces_snapshot(docs_dir: Path, payload: dict[str, Any], date_str: str | None = None) -> Path:
    """Permanently archive a dated CES Bicycle vs Micro-mobility snapshot under docs/data/archive/ces/."""
    snap_date = date_str or payload.get("date") or datetime.now(CST).strftime("%Y-%m-%d")
    if _parse_date(snap_date) is None:
        snap_date = datetime.now(CST).strftime("%Y-%m-%d")
    arch_dir = docs_dir / "data" / "archive" / "ces"
    arch_dir.mkdir(parents=True, exist_ok=True)
    snap_path = arch_dir / f"{snap_date}.json"
    snap_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return snap_path


def rebuild_history_index(
    docs_dir: Path,
    *,
    reference_date: str | None = None,
    article_window_days: int = 7,
    window_start_cst: str | None = None,
    archive_threshold_days: int = ARCHIVE_THRESHOLD_DAYS,
) -> dict[str, Any]:
    """Scan all permanent snapshots and write docs/data/index.json and docs/data/history_index.json."""
    now_cst = datetime.now(CST)
    data_dir = docs_dir / "data"
    archive_dir = data_dir / "archive"
    sales_arch_dir = archive_dir / "sales"
    seo_arch_dir = archive_dir / "seo"
    mm_seo_arch_dir = archive_dir / "micromobility_seo"
    mm_daily_arch_dir = archive_dir / "mm_daily"

    daily_files = sorted(
        (p for p in archive_dir.glob("20*.json") if _DATE_RE.fullmatch(p.stem)),
        key=lambda p: p.stem,
        reverse=True,
    ) if archive_dir.is_dir() else []

    sales_files = sorted(
        (p for p in sales_arch_dir.glob("20*.json") if _DATE_RE.fullmatch(p.stem)),
        key=lambda p: p.stem,
        reverse=True,
    ) if sales_arch_dir.is_dir() else []

    seo_files = sorted(
        (p for p in seo_arch_dir.glob("20*.json") if _DATE_RE.fullmatch(p.stem)),
        key=lambda p: p.stem,
        reverse=True,
    ) if seo_arch_dir.is_dir() else []

    mm_seo_files = sorted(
        (p for p in mm_seo_arch_dir.glob("20*.json") if _DATE_RE.fullmatch(p.stem)),
        key=lambda p: p.stem,
        reverse=True,
    ) if mm_seo_arch_dir.is_dir() else []

    all_date_stems = (
        [p.stem for p in daily_files]
        + [p.stem for p in sales_files]
        + [p.stem for p in seo_files]
        + [p.stem for p in mm_seo_files]
    )
    ref_dt = _parse_date(reference_date or "")
    if ref_dt is None and all_date_stems:
        ref_dt = _parse_date(max(all_date_stems))
    if ref_dt is None:
        ref_dt = now_cst.date()
    ref_date_str = ref_dt.isoformat()
    cutoff_dt = ref_dt - timedelta(days=archive_threshold_days)
    cutoff_date_60d = cutoff_dt.isoformat()

    if not window_start_cst:
        window_start_cst = (ref_dt - timedelta(days=max(1, article_window_days) - 1)).isoformat()

    daily_entries: list[dict[str, Any]] = []
    index_entries: list[dict[str, Any]] = []
    year_months: set[str] = set()

    for af in daily_files:
        try:
            d = json.loads(af.read_text(encoding="utf-8"))
        except Exception:
            continue
        day_str = str(d.get("date") or af.stem)
        day_dt = _parse_date(day_str) or _parse_date(af.stem)
        if day_dt is None:
            continue
        age_days = max(0, (ref_dt - day_dt).days)
        is_over_60d = age_days >= archive_threshold_days
        ym = day_str[:7]
        year_months.add(ym)

        pptx_rel = f"data/archive/{af.stem}_briefing.pptx"
        has_pptx = (docs_dir / pptx_rel).is_file()

        summary = d.get("summary") or {}
        counts = summary.get("counts") or {}
        articles = d.get("articles") or []
        bikes = d.get("complete_bikes") or []
        sources = d.get("sources") or []

        top_brands = [b.get("name", "") for b in (summary.get("top_brands") or [])[:6] if b.get("name")]
        bike_models = [
            f"{b.get('brand', '')} {b.get('model_name', '')}".strip()
            for b in bikes
            if b.get("model_name")
        ]
        events = [e.get("name", "") for e in (summary.get("events") or [])[:5] if e.get("name")]
        conclusions = [c.get("title", "") for c in (summary.get("conclusions") or [])[:2] if c.get("title")]
        headlines = [
            (a.get("title_zh") or a.get("title") or "").strip()
            for a in articles[:3]
            if (a.get("title_zh") or a.get("title"))
        ]

        search_parts: list[str] = [day_str, ym, *top_brands, *bike_models, *events, *conclusions]
        for s in sources:
            if s.get("name"):
                search_parts.append(str(s["name"]))
        for a in articles:
            if a.get("title_zh"):
                search_parts.append(str(a["title_zh"]))
            if a.get("title"):
                search_parts.append(str(a["title"]))
            if a.get("source_name"):
                search_parts.append(str(a["source_name"]))

        total_articles = int(counts.get("total_articles", len(articles)))
        complete_bikes = int(counts.get("complete_bikes", len(bikes)))
        new_articles = int(d.get("new_articles_count", counts.get("new_articles", 0)))

        daily_entries.append(
            {
                "type": "daily",
                "date": day_str,
                "year_month": ym,
                "age_days": age_days,
                "is_over_60d": is_over_60d,
                "generated_at_cst": d.get("generated_at_cst", ""),
                "total_articles": total_articles,
                "complete_bikes": complete_bikes,
                "new_articles": new_articles,
                "sources_count": len(sources),
                "file": f"data/archive/{af.name}",
                "pptx_file": pptx_rel,
                "has_pptx": has_pptx,
                "top_brands": top_brands,
                "bike_models": bike_models[:8],
                "events": events,
                "conclusions_preview": conclusions,
                "headline_preview": headlines,
                "search_text": _compact_search(search_parts, limit=3800),
            }
        )

        index_entries.append(
            {
                "date": day_str,
                "year_month": ym,
                "age_days": age_days,
                "is_over_60d": is_over_60d,
                "generated_at_cst": d.get("generated_at_cst", ""),
                "total_articles": total_articles,
                "complete_bikes": complete_bikes,
                "new_articles": new_articles,
                "sources_count": len(sources),
                "file": f"data/archive/{af.name}",
                "pptx_file": pptx_rel,
                "has_pptx": has_pptx,
            }
        )

    sales_entries: list[dict[str, Any]] = []
    for sf in sales_files:
        try:
            sd = json.loads(sf.read_text(encoding="utf-8"))
        except Exception:
            continue
        day_str = sf.stem
        day_dt = _parse_date(day_str)
        if day_dt is None:
            continue
        age_days = max(0, (ref_dt - day_dt).days)
        is_over_60d = age_days >= archive_threshold_days
        ym = day_str[:7]
        year_months.add(ym)

        meta = sd.get("meta") or {}
        ws = meta.get("weekly_sync") or {}
        bulletins = ws.get("latest_bulletins") or []
        countries = sd.get("countries") or []
        headlines = [
            (b.get("title_zh") or b.get("title") or "").strip()
            for b in bulletins[:3]
            if (b.get("title_zh") or b.get("title"))
        ]
        search_parts = [day_str, ym, meta.get("title_zh", "")]
        for c in countries:
            if c.get("name_zh"):
                search_parts.append(str(c["name_zh"]))
            if c.get("iso2"):
                search_parts.append(str(c["iso2"]))
        for b in bulletins:
            search_parts.append(str(b.get("title_zh") or ""))
            search_parts.append(str(b.get("title") or ""))
            search_parts.append(str(b.get("country_zh") or ""))
            search_parts.append(str(b.get("source_name") or ""))

        sales_entries.append(
            {
                "type": "sales",
                "date": day_str,
                "year_month": ym,
                "age_days": age_days,
                "is_over_60d": is_over_60d,
                "file": f"data/archive/sales/{sf.name}",
                "last_synced_at_cst": ws.get("last_synced_at_cst") or day_str,
                "countries_count": len(countries),
                "bulletins_count": len(bulletins),
                "headline_preview": headlines,
                "search_text": _compact_search(search_parts, limit=2600),
            }
        )

    seo_entries: list[dict[str, Any]] = []
    for ef in seo_files:
        try:
            ed = json.loads(ef.read_text(encoding="utf-8"))
        except Exception:
            continue
        day_str = str(ed.get("date") or ef.stem)
        day_dt = _parse_date(day_str) or _parse_date(ef.stem)
        if day_dt is None:
            continue
        age_days = max(0, (ref_dt - day_dt).days)
        is_over_60d = age_days >= archive_threshold_days
        ym = day_str[:7]
        year_months.add(ym)

        rows = ed.get("rows") or []
        meta = ed.get("meta") or {}
        top_movers = sorted(rows, key=lambda r: (r.get("wow_pct") or 0, r.get("score_7d") or 0), reverse=True)[:4]
        movers_summary = [
            {
                "country_zh": m.get("country_zh", ""),
                "category_short": m.get("category_short", ""),
                "wow_pct": m.get("wow_pct", 0),
                "score_7d": m.get("score_7d", 0),
            }
            for m in top_movers
        ]
        search_parts = [day_str, ym, ed.get("window_7d", ""), ed.get("window_30d", "")]
        for r in rows:
            search_parts.append(f"{r.get('country_zh', '')} {r.get('category_short', '')}")
            for kw in (r.get("top_keywords") or [])[:3]:
                if kw.get("query_zh"):
                    search_parts.append(str(kw["query_zh"]))
                if kw.get("query"):
                    search_parts.append(str(kw["query"]))

        seo_entries.append(
            {
                "type": "seo",
                "date": day_str,
                "year_month": ym,
                "age_days": age_days,
                "is_over_60d": is_over_60d,
                "file": f"data/archive/seo/{ef.name}",
                "generated_at_cst": ed.get("generated_at_cst") or day_str,
                "window_7d": ed.get("window_7d", ""),
                "window_30d": ed.get("window_30d", ""),
                "pairs_count": int(meta.get("pairs_count", len(rows))),
                "total_hot_keywords": int(meta.get("total_hot_keywords", 0)),
                "top_movers": movers_summary,
                "search_text": _compact_search(search_parts, limit=3000),
            }
        )

    mm_seo_entries: list[dict[str, Any]] = []
    for mf in mm_seo_files:
        try:
            md = json.loads(mf.read_text(encoding="utf-8"))
        except Exception:
            continue
        day_str = str(md.get("date") or mf.stem)
        day_dt = _parse_date(day_str) or _parse_date(mf.stem)
        if day_dt is None:
            continue
        age_days = max(0, (ref_dt - day_dt).days)
        is_over_60d = age_days >= archive_threshold_days
        ym = day_str[:7]
        year_months.add(ym)

        rows = md.get("rows") or []
        meta = md.get("meta") or {}
        top_movers = sorted(rows, key=lambda r: (r.get("wow_pct") or 0, r.get("score_7d") or 0), reverse=True)[:4]
        movers_summary = [
            {
                "country_zh": m.get("country_zh", ""),
                "category_short": m.get("category_short", ""),
                "wow_pct": m.get("wow_pct", 0),
                "score_7d": m.get("score_7d", 0),
            }
            for m in top_movers
        ]
        search_parts = [day_str, ym, "微型移動", "Micro-mobility", md.get("window_7d", ""), md.get("window_30d", "")]
        for r in rows:
            search_parts.append(f"{r.get('country_zh', '')} {r.get('category_short', '')}")
            for kw in (r.get("top_keywords") or [])[:3]:
                if kw.get("query_zh"):
                    search_parts.append(str(kw["query_zh"]))
                if kw.get("query"):
                    search_parts.append(str(kw["query"]))

        mm_seo_entries.append(
            {
                "type": "micromobility_seo",
                "date": day_str,
                "year_month": ym,
                "age_days": age_days,
                "is_over_60d": is_over_60d,
                "file": f"data/archive/micromobility_seo/{mf.name}",
                "generated_at_cst": md.get("generated_at_cst") or day_str,
                "window_7d": md.get("window_7d", ""),
                "window_30d": md.get("window_30d", ""),
                "pairs_count": int(meta.get("pairs_count", len(rows))),
                "total_hot_keywords": int(meta.get("total_hot_keywords", 0)),
                "top_movers": movers_summary,
                "search_text": _compact_search(search_parts, limit=3000),
            }
        )

    mm_daily_files = sorted(
        (p for p in mm_daily_arch_dir.glob("20*.json") if _DATE_RE.fullmatch(p.stem)),
        key=lambda p: p.stem,
        reverse=True,
    ) if mm_daily_arch_dir.is_dir() else []
    mm_daily_entries: list[dict[str, Any]] = []
    for mf in mm_daily_files:
        try:
            md = json.loads(mf.read_text(encoding="utf-8"))
        except Exception:
            continue
        day_str = str(md.get("date") or mf.stem)
        day_dt = _parse_date(day_str) or _parse_date(mf.stem)
        if day_dt is None:
            continue
        age_days = max(0, (ref_dt - day_dt).days)
        ym = day_str[:7]
        year_months.add(ym)
        items = md.get("items") or []
        board = md.get("brand_board") or []
        search_parts = [day_str, ym, "微型移動每日情報", "Micro-mobility"]
        for it in items[:80]:
            search_parts.append(str(it.get("title_zh") or ""))
            search_parts.append(str(it.get("title") or ""))
        mm_daily_entries.append(
            {
                "type": "mm_daily",
                "date": day_str,
                "year_month": ym,
                "age_days": age_days,
                "is_over_60d": age_days >= archive_threshold_days,
                "file": f"data/archive/mm_daily/{mf.name}",
                "generated_at_cst": md.get("generated_at_cst") or day_str,
                "items_count": len(items),
                "active_brands": sum(1 for b in board if b.get("count_30d")),
                "top_brands": [
                    {"name_zh": b.get("name_zh", ""), "count_7d": b.get("count_7d", 0)}
                    for b in board[:4] if b.get("count_7d")
                ],
                "headline_preview": (md.get("summary_lines") or [])[:2],
                "search_text": _compact_search(search_parts, limit=3000),
            }
        )

    latest_daily_date = daily_entries[0]["date"] if daily_entries else ref_date_str

    # 1. Write backward-compatible docs/data/index.json (ALL permanent daily archives)
    index_payload = {
        "latest_date": latest_daily_date,
        "permanent_archive": True,
        "archive_threshold_days": archive_threshold_days,
        "cutoff_date_60d": cutoff_date_60d,
        "retention_days": article_window_days,
        "article_window_days": article_window_days,
        "window_start_cst": window_start_cst,
        "total_archives": len(index_entries),
        "archives": index_entries,
    }
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "index.json").write_text(
        json.dumps(index_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    # 2. Write unified docs/data/history_index.json for the History Database tab
    history_payload = {
        "schema_version": "1.1",
        "updated_at_cst": now_cst.strftime("%Y-%m-%d %H:%M CST"),
        "reference_date": ref_date_str,
        "archive_threshold_days": archive_threshold_days,
        "cutoff_date_60d": cutoff_date_60d,
        "permanent_retention": True,
        "counts": {
            "daily_total": len(daily_entries),
            "daily_over_60d": sum(1 for x in daily_entries if x["is_over_60d"]),
            "daily_recent": sum(1 for x in daily_entries if not x["is_over_60d"]),
            "pptx_total": sum(1 for x in daily_entries if x["has_pptx"]),
            "sales_total": len(sales_entries),
            "sales_over_60d": sum(1 for x in sales_entries if x["is_over_60d"]),
            "seo_total": len(seo_entries),
            "seo_over_60d": sum(1 for x in seo_entries if x["is_over_60d"]),
            "micromobility_seo_total": len(mm_seo_entries),
            "micromobility_seo_over_60d": sum(1 for x in mm_seo_entries if x["is_over_60d"]),
            "mm_daily_total": len(mm_daily_entries),
            "mm_daily_over_60d": sum(1 for x in mm_daily_entries if x["is_over_60d"]),
        },
        "year_months": sorted(year_months, reverse=True),
        "daily": daily_entries,
        "sales": sales_entries,
        "seo": seo_entries,
        "micromobility_seo": mm_seo_entries,
        "mm_daily": mm_daily_entries,
    }
    (data_dir / "history_index.json").write_text(
        json.dumps(history_payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return history_payload
