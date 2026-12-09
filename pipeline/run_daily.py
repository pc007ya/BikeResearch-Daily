"""Daily orchestrator: crawl 9 cycling media -> translate EN/DE/zh-CN to zh-TW -> extract complete bikes -> 3D reverse-engineer -> export PPTX slides & permanent history archives."""

from __future__ import annotations

import argparse
import json
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from pipeline.archive_assets import build_published_model, dated_deck, prune_models, referenced_packages
from pipeline.bike_extractor import extract_complete_bike, is_complete_bike_article
from pipeline.history_index import ARCHIVE_THRESHOLD_DAYS, rebuild_history_index
from pipeline.reconstruct_3d import build_bike_3d_model
from pipeline.slides_builder import build_daily_pptx
from pipeline.sources import SOURCES, crawl_all_sources
from pipeline.taxonomy import (
    build_executive_summary,
    classify_article,
    detect_brands,
    detect_events,
    make_zh_takeaway,
)
from pipeline.translator import ZhTranslator, translate_geo_label

CST = timezone(timedelta(hours=8))


def _parse_iso_dt(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def run_pipeline(
    docs_dir: Path,
    max_per_source: int = 18,
    max_bikes: int = 12,
    retention_days: int = 7,
) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    now_cst = now_utc.astimezone(CST)
    date_str = now_cst.strftime("%Y-%m-%d")
    article_window_days = max(1, retention_days)
    cutoff_date_cst = now_cst.date() - timedelta(days=article_window_days - 1)
    fallback_cutoff_cst = now_cst.date() - timedelta(days=29)
    window_start_str = cutoff_date_cst.isoformat()

    data_dir = docs_dir / "data"
    archive_dir = data_dir / "archive"
    models_dir = docs_dir / "models"
    archive_dir.mkdir(parents=True, exist_ok=True)
    models_dir.mkdir(parents=True, exist_ok=True)

    print(
        f"[1/5] Crawling {len(SOURCES)} cycling sources "
        f"(date={date_str}, news window={window_start_str}..{date_str}, permanent archive enabled)..."
    )
    raw_feeds = crawl_all_sources(max_per_source=max_per_source)

    source_stats: list[dict[str, Any]] = []
    all_raw_items: list[dict[str, Any]] = []
    dropped_old = 0
    for feed in raw_feeds:
        src = feed["source"]
        kept_items: list[dict[str, Any]] = []
        fallback_items: list[dict[str, Any]] = []
        for it in feed["items"]:
            pub_dt = _parse_iso_dt(it.get("published_at"))
            if pub_dt is not None and pub_dt.astimezone(CST).date() < cutoff_date_cst:
                if pub_dt.astimezone(CST).date() >= fallback_cutoff_cst:
                    fallback_items.append(it)
                dropped_old += 1
                continue
            kept_items.append(it)
        # For lower-frequency magazine/test sources (e.g., e-MTB / Flow MTB), fall back to recent 30d issues
        if not kept_items and fallback_items:
            kept_items = fallback_items[:6]
            dropped_old = max(0, dropped_old - len(kept_items))
        source_stats.append(
            {
                "id": src["id"],
                "name": src["name"],
                "url": src["url"],
                "focus": src["focus"],
                "lang": src["lang"],
                "status": feed["status"],
                "error": feed["error"],
                "item_count": len(kept_items),
                "raw_item_count": len(feed["items"]),
                "elapsed_sec": feed["elapsed_sec"],
            }
        )
        print(
            f"   - {src['name']:18s}: status={feed['status']} "
            f"kept={len(kept_items)}/{len(feed['items'])} ({feed['elapsed_sec']}s)"
        )
        all_raw_items.extend(kept_items)

    print(f"   * Filtered out {dropped_old} stale feed items outside active news window (all historical archives retained permanently)")

    # Deduplicate by URL and sort newest first
    seen_urls: set[str] = set()
    unique_items: list[dict[str, Any]] = []
    for it in all_raw_items:
        u = it["url"].rstrip("/")
        if u not in seen_urls:
            seen_urls.add(u)
            unique_items.append(it)
    unique_items.sort(key=lambda x: x["published_at"], reverse=True)

    # Batch translate ALL English, German & Simplified Chinese titles/summaries to Traditional Chinese
    print(f"[2/5] Translating {len(unique_items)} EN/DE/zh-CN articles uniformly to Traditional Chinese (zh-TW)...")
    translator = ZhTranslator(data_dir / "translation_cache.json")
    en_texts: list[str] = []
    de_texts: list[str] = []
    zhcn_texts: list[str] = []
    for it in unique_items:
        if it["source_lang"] == "de":
            bucket = de_texts
        elif it["source_lang"].lower() == "zh-cn":
            bucket = zhcn_texts
        else:
            bucket = en_texts
        bucket.append(it["title"])
        if it.get("summary_raw"):
            bucket.append(it["summary_raw"][:220])
    tr_en = translator.translate_batch(en_texts, src_lang="en")
    tr_de = translator.translate_batch(de_texts, src_lang="de")
    tr_zhcn = translator.translate_batch(zhcn_texts, src_lang="zh-CN")

    def _get_zh(raw: str, lang: str) -> str:
        clean = " ".join((raw or "").split())
        if not clean:
            return ""
        if lang == "de":
            mapping = tr_de
        elif lang.lower() == "zh-cn":
            mapping = tr_zhcn
        else:
            mapping = tr_en
        return mapping.get(clean) or translator.translate(clean, src_lang=lang)

    print(f"[3/5] Analyzing articles, extracting complete bikes & building parametric 3D models...")

    articles: list[dict[str, Any]] = []
    bikes: list[dict[str, Any]] = []
    seen_bike_keys: dict[str, int] = {}

    for it in unique_items:
        lang = it["source_lang"]
        title_zh = _get_zh(it["title"], lang)
        summary_zh = _get_zh(it.get("summary_raw", "")[:220], lang)

        text_for_nlp = f"{it['title']} {it['summary_raw']} {it['full_text'][:3500]}"
        brands = detect_brands(text_for_nlp, it.get("categories"), title=it["title"])
        events = detect_events(text_for_nlp, it.get("categories"))
        is_bike = is_complete_bike_article(it)

        bike_data: dict[str, Any] | None = None
        if is_bike and len(bikes) < max_bikes:
            try:
                bike_data = extract_complete_bike(it, brands)
                bike_data["title_zh"] = title_zh
                # Translate multi-size geometry row labels (EN/DE -> zh-TW)
                gt = bike_data.get("geometry_table") or {}
                for row in gt.get("raw_rows") or []:
                    row["label_zh"] = translate_geo_label(row.get("label", ""))

                norm_model_key = "".join(ch for ch in bike_data["model_name"].lower() if ch.isalnum())
                if norm_model_key in seen_bike_keys:
                    prev_idx = seen_bike_keys[norm_model_key]
                    if bike_data["measured_ratio"] > bikes[prev_idx]["measured_ratio"]:
                        model_info = build_published_model(bike_data, docs_dir, build_bike_3d_model)
                        bike_data["model_3d"] = model_info
                        bikes[prev_idx] = bike_data
                        print(f"   ^ Upgraded duplicate bike: {bike_data['model_name']} ({int(bike_data['measured_ratio']*100)}%)")
                    else:
                        bike_data = bikes[prev_idx]
                else:
                    print(
                        f"   + Complete bike: [{bike_data['source_name']}] "
                        f"{bike_data['brand']} {bike_data['model_name']} "
                        f"({bike_data['category_key']}, measured={int(bike_data['measured_ratio']*100)}%)"
                    )
                    model_info = build_published_model(bike_data, docs_dir, build_bike_3d_model)
                    bike_data["model_3d"] = model_info
                    seen_bike_keys[norm_model_key] = len(bikes)
                    bikes.append(bike_data)
            except Exception as exc:
                print(f"   ! Failed bike extraction/3D for {it['title'][:50]}: {exc}", file=sys.stderr)
                is_bike = False
                bike_data = None

        cls = classify_article(it, is_complete_bike=(bike_data is not None))
        takeaway_zh = make_zh_takeaway(it, brands, events, cls, bike_data)

        articles.append(
            {
                "id": it["id"],
                "source_id": it["source_id"],
                "source_name": it["source_name"],
                "source_lang": lang,
                "title": it["title"],
                "title_zh": title_zh,
                "url": it["url"],
                "published_at": it["published_at"],
                "author": it["author"],
                "categories": it["categories"][:5],
                "summary_raw": it["summary_raw"][:280],
                "summary_zh": summary_zh,
                "takeaway_zh": takeaway_zh,
                "hero_image": (bike_data["hero_image"] if bike_data else it["hero_image"]),
                "brands": brands,
                "events": events,
                "classification": cls,
                "bike_slug": bike_data["slug"] if bike_data else None,
            }
        )

    translator.save()

    # Compare against the most recent previous day's archive to tag newly added items with `is_new`
    prev_archive_date: str | None = None
    prev_article_urls: set[str] = set()
    prev_bike_urls: set[str] = set()
    prev_bike_keys: set[str] = set()
    prior_archives = sorted(
        (af for af in archive_dir.glob("20*.json") if af.stem < date_str),
        reverse=True,
    )
    if prior_archives:
        try:
            prev_doc = json.loads(prior_archives[0].read_text(encoding="utf-8"))
            prev_archive_date = prev_doc.get("date") or prior_archives[0].stem
            for pa in prev_doc.get("articles") or []:
                u = (pa.get("url") or "").rstrip("/")
                if u:
                    prev_article_urls.add(u)
            for pb in prev_doc.get("complete_bikes") or []:
                u = (pb.get("url") or "").rstrip("/")
                if u:
                    prev_bike_urls.add(u)
                mk = "".join(ch for ch in (pb.get("model_name") or "").lower() if ch.isalnum())
                if mk:
                    prev_bike_keys.add(mk)
        except Exception as exc:
            print(f"   ! Warning: could not read previous archive {prior_archives[0].name}: {exc}", file=sys.stderr)

    new_articles_count = 0
    for art in articles:
        u = (art.get("url") or "").rstrip("/")
        if prev_archive_date is not None:
            is_new = bool(u and u not in prev_article_urls)
        else:
            pub_dt = _parse_iso_dt(art.get("published_at"))
            is_new = bool(pub_dt and pub_dt.astimezone(CST).strftime("%Y-%m-%d") == date_str)
        art["is_new"] = is_new
        if is_new:
            new_articles_count += 1

    new_bikes_count = 0
    for bk in bikes:
        u = (bk.get("url") or "").rstrip("/")
        mk = "".join(ch for ch in (bk.get("model_name") or "").lower() if ch.isalnum())
        if prev_archive_date is not None:
            is_new = bool((u and u not in prev_bike_urls) and (not mk or mk not in prev_bike_keys))
        else:
            pub_dt = _parse_iso_dt(bk.get("published_at"))
            is_new = bool(pub_dt and pub_dt.astimezone(CST).strftime("%Y-%m-%d") == date_str)
        bk["is_new"] = is_new
        if is_new:
            new_bikes_count += 1

    print(
        f"[4/5] Synthesizing executive summary ({len(bikes)} complete bikes, "
        f"NEW vs {prev_archive_date or 'none'}: +{new_articles_count} articles / +{new_bikes_count} bikes)..."
    )
    summary = build_executive_summary(articles, bikes, source_stats)
    summary.setdefault("counts", {})["new_articles"] = new_articles_count
    summary["counts"]["new_bikes"] = new_bikes_count

    pptx_rel = dated_deck(date_str)

    report = {
        "schema_version": "1.3",
        "date": date_str,
        "permanent_archive": True,
        "archive_threshold_days": ARCHIVE_THRESHOLD_DAYS,
        "retention_days": article_window_days,
        "article_window_days": article_window_days,
        "window_start_cst": window_start_str,
        "window_end_cst": date_str,
        "compared_with_date": prev_archive_date,
        "new_articles_count": new_articles_count,
        "new_bikes_count": new_bikes_count,
        "generated_at_utc": now_utc.isoformat(),
        "generated_at_cst": now_cst.strftime("%Y-%m-%d %H:%M CST"),
        "pptx_file": pptx_rel,
        "sources": source_stats,
        "summary": summary,
        "complete_bikes": bikes,
        "articles": articles,
    }

    # Build 16:9 Traditional Chinese PowerPoint deck with source citation footers on EVERY slide
    pptx_path = docs_dir / pptx_rel
    build_daily_pptx(report, docs_dir=docs_dir, out_path=pptx_path)
    shutil.copy2(pptx_path, data_dir / "daily_briefing.pptx")

    # Permanently retain ALL archived editions (never delete expired JSON, PPTX, or referenced 3D models).
    # Validate all retained editions before updating archive links.
    retained_reports = [report]
    for af in sorted(archive_dir.glob("20*.json")):
        if af.stem != date_str:
            previous = json.loads(af.read_text(encoding="utf-8"))
            if previous["date"] != af.stem:
                raise ValueError(f"archive edition/date mismatch: {af.name}")
            retained_reports.append(previous)
    referenced_packages(docs_dir, retained_reports)

    # Write daily archive JSON and latest.json (older archive JSON & PPTX files are NEVER deleted)
    archive_path = archive_dir / f"{date_str}.json"
    latest_path = data_dir / "latest.json"
    serialized = json.dumps(report, ensure_ascii=False, indent=2)
    archive_path.write_text(serialized, encoding="utf-8")
    latest_path.write_text(serialized, encoding="utf-8")

    # Prune only unreferenced/orphaned 3D packages; all packages referenced by any historical edition stay forever.
    prune_models(docs_dir, retained_reports)

    # Refresh daily multi-region cycling SEO keyword trends (also saves permanent dated SEO snapshot)
    try:
        from pipeline.seo_trends import run_seo_trends
        run_seo_trends(docs_dir)
    except Exception as exc:
        print(f"   ! Warning: daily SEO trends refresh failed (non-fatal): {exc}", file=sys.stderr)

    # Refresh daily multi-region Micro-mobility SEO keyword trends & 8-source media pulse
    try:
        from pipeline.micromobility_seo import run_micromobility_seo_trends
        run_micromobility_seo_trends(docs_dir)
    except Exception as exc:
        print(f"   ! Warning: daily Micro-mobility SEO refresh failed (non-fatal): {exc}", file=sys.stderr)

    # Refresh Micro-mobility Daily Intelligence (Lime, Also, micromobility.io newsroom & major brands)
    try:
        from pipeline.mm_daily_intel import run_mm_daily_intel
        run_mm_daily_intel(docs_dir)
    except Exception as exc:
        print(f"   ! Warning: Micro-mobility daily intelligence refresh failed (non-fatal): {exc}", file=sys.stderr)

    # Refresh CES 2027 Bicycle vs Micro-mobility exhibitor & news tracker
    try:
        from pipeline.ces_mobility import run_ces_mobility
        run_ces_mobility(docs_dir)
    except Exception as exc:
        print(f"   ! Warning: CES mobility refresh failed (non-fatal): {exc}", file=sys.stderr)

    # Refresh Industry DemandMap & Key Spec analytics
    try:
        from pipeline.demand_map import run_demand_map
        run_demand_map(docs_dir)
    except Exception as exc:
        print(f"   ! Warning: DemandMap refresh failed (non-fatal): {exc}", file=sys.stderr)

    # Refresh Climate Warming x Ski Resort vs Downhill MTB sensitivity tracker
    try:
        from pipeline.climate_ski_mtb import run_climate_ski_mtb
        run_climate_ski_mtb(docs_dir)
    except Exception as exc:
        print(f"   ! Warning: Climate Ski vs MTB refresh failed (non-fatal): {exc}", file=sys.stderr)

    # Every Friday (CST weekday == 4), automatically generate the Weekly SEO Hot-Search Research Report
    try:
        if now_cst.weekday() == 4:
            from pipeline.weekly_seo_report import run_weekly_seo_report
            run_weekly_seo_report(docs_dir)
    except Exception as exc:
        print(f"   ! Warning: Friday weekly SEO report generation failed (non-fatal): {exc}", file=sys.stderr)

    # Rebuild permanent index.json & unified history_index.json (Daily JSON, PPTX, Weekly Sales & Daily SEO)
    history_meta = rebuild_history_index(
        docs_dir,
        reference_date=date_str,
        article_window_days=article_window_days,
        window_start_cst=window_start_str,
    )
    h_counts = history_meta["counts"]
    print(
        f"[5/5] Done! Wrote {latest_path}, {pptx_path}, {len(bikes)} 3D packages; "
        f"permanent archives: {h_counts['daily_total']} daily ({h_counts['daily_over_60d']} >=60d), "
        f"{h_counts['pptx_total']} pptx, {h_counts['sales_total']} sales, {h_counts['seo_total']} seo."
    )
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Run BikeResearch-Daily crawl, translation, 3D & PPTX pipeline")
    parser.add_argument("--docs-dir", default="docs", help="Output directory for GitHub Pages site")
    parser.add_argument("--max-per-source", type=int, default=18)
    parser.add_argument("--max-bikes", type=int, default=12)
    parser.add_argument(
        "--retention-days",
        "--article-window-days",
        dest="retention_days",
        type=int,
        default=7,
        help="Active daily news freshness window in days (historical archives are retained permanently and never deleted)",
    )
    args = parser.parse_args()
    run_pipeline(
        Path(args.docs_dir),
        max_per_source=args.max_per_source,
        max_bikes=args.max_bikes,
        retention_days=args.retention_days,
    )


if __name__ == "__main__":
    main()
