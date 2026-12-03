"""Weekly Friday SEO Hot-Search Research Report Generator (每週五 SEO 熱門搜尋調研報告).

Synthesizes a data-grounded Traditional Chinese market research report every Friday
(and on demand) from:
  1. docs/data/seo_trends.json               (Global Cycling SEO 9x10 matrix & 7d/30d forecast)
  2. docs/data/micromobility_seo_trends.json (Global Micro-mobility SEO 9x10 matrix & 8-source pulse)
  3. docs/data/mm_daily_intel.json           (14 major Micro-mobility brands daily moves)
  4. docs/data/ces_mobility.json             (CES 2027 Bicycle vs Micro-mobility exhibitors)
  5. Bicycle Cluster public news             (https://www.bicyclecluster.com/sitemap-news.xml)

Outputs:
  * docs/data/weekly_seo_report.json
  * docs/data/weekly_seo_report.md
  * docs/data/archive/weekly_reports/YYYY-MM-DD.json
  * docs/data/archive/weekly_reports/YYYY-MM-DD.md
"""

from __future__ import annotations

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pipeline.seo_trends import CST
from pipeline.sources import SOURCES, _fetch_bicycle_cluster
from pipeline.translator import ZhTranslator


def _load_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _fmt_pct(v: Any) -> str:
    try:
        n = float(v)
    except Exception:
        return "—"
    return f"{n:+.1f}%"


def _summarize_seo_domain(doc: dict[str, Any]) -> dict[str, Any]:
    rows = doc.get("rows") or []
    brief = doc.get("daily_brief") or {}
    rising = [r for r in rows if (r.get("forecast") or {}).get("forecast_7d_pct", 0) >= 3]
    flat = [r for r in rows if -3 < (r.get("forecast") or {}).get("forecast_7d_pct", 0) < 3]
    cooling = [r for r in rows if (r.get("forecast") or {}).get("forecast_7d_pct", 0) <= -3]

    top_surgers = sorted(
        rows,
        key=lambda r: (
            (r.get("forecast") or {}).get("forecast_7d_pct", -999),
            r.get("score_7d", 0),
        ),
        reverse=True,
    )[:8]

    top_cooling = sorted(
        rows,
        key=lambda r: (r.get("forecast") or {}).get("forecast_7d_pct", 999),
    )[:5]

    new_kws: list[dict[str, Any]] = []
    for r in rows:
        for k in r.get("top_keywords") or []:
            if k.get("is_new"):
                new_kws.append(
                    {
                        "country_zh": r.get("country_zh", ""),
                        "category_short": r.get("category_short", ""),
                        "query": k.get("query", ""),
                        "query_zh": k.get("query_zh") or k.get("query", ""),
                        "score_7d": r.get("score_7d", 0),
                    }
                )
    new_kws.sort(key=lambda x: x["score_7d"], reverse=True)

    def _pack(r: dict[str, Any]) -> dict[str, Any]:
        fc = r.get("forecast") or {}
        top_k = (r.get("top_keywords") or [{}])[0]
        return {
            "country_zh": r.get("country_zh", ""),
            "country_iso2": r.get("country_iso2", ""),
            "region": r.get("region", ""),
            "category_short": r.get("category_short", ""),
            "score_7d": round(float(r.get("score_7d", 0)), 1),
            "score_30d": round(float(r.get("score_30d", 0)), 1),
            "momentum_7v30_pct": round(float(r.get("momentum_7v30_pct", 0)), 1),
            "forecast_7d_pct": round(float(fc.get("forecast_7d_pct", 0)), 1),
            "forecast_30d_pct": round(float(fc.get("forecast_30d_pct", 0)), 1),
            "trend_signal": fc.get("trend_signal", "平穩持平"),
            "confidence_zh": fc.get("confidence_zh", "中"),
            "top_keyword": top_k.get("query", ""),
            "top_keyword_zh": top_k.get("query_zh") or top_k.get("query", ""),
        }

    # Regional top leader
    reg_leaders: list[dict[str, Any]] = []
    for reg_id, reg_name in (("europe", "歐洲"), ("americas", "美洲"), ("apac", "亞太")):
        sub = [r for r in rows if r.get("region") == reg_id]
        if sub:
            best = max(sub, key=lambda r: (r.get("score_7d", 0), (r.get("forecast") or {}).get("forecast_7d_pct", 0)))
            reg_leaders.append({"region_zh": reg_name, **_pack(best)})

    return {
        "date": doc.get("date", ""),
        "window_7d": doc.get("window_7d", ""),
        "window_30d": doc.get("window_30d", ""),
        "total_pairs": len(rows),
        "rising_count": len(rising),
        "flat_count": len(flat),
        "cooling_count": len(cooling),
        "global_forecast_7d_pct": round(float(brief.get("global_forecast_7d_pct", 0)), 1),
        "global_forecast_30d_pct": round(float(brief.get("global_forecast_30d_pct", 0)), 1),
        "global_band_pct": round(float(brief.get("global_band_pct", 0)), 1),
        "top_surgers": [_pack(r) for r in top_surgers],
        "top_cooling": [_pack(r) for r in top_cooling],
        "regional_leaders": reg_leaders,
        "new_keywords": new_kws[:12],
    }


def _fetch_bicycle_cluster_highlights(docs_dir: Path, limit: int = 6) -> list[dict[str, Any]]:
    src = next((s for s in SOURCES if s["id"] == "bicycle_cluster"), None)
    if not src:
        return []
    try:
        items = _fetch_bicycle_cluster(src, max_items=limit)
    except Exception:
        return []
    translator = ZhTranslator(docs_dir / "data" / "translation_cache.json")
    en_titles = [it["title"] for it in items if not re.search(r"[\u4e00-\u9fff]", it["title"])]
    tr = translator.translate_batch(en_titles, src_lang="en") if en_titles else {}
    translator.save()
    out: list[dict[str, Any]] = []
    for it in items:
        clean = re.sub(r"\s+", " ", it["title"]).strip()
        out.append(
            {
                "date": (it.get("published_at") or "")[:10],
                "title": clean,
                "title_zh": tr.get(clean, clean),
                "url": it.get("url", ""),
            }
        )
    return out


def _build_markdown(report: dict[str, Any]) -> str:
    cyc = report["cycling_seo"]
    mm = report["micromobility_seo"]
    brands = report["brand_intel"]
    ces = report["ces_summary"]
    bc = report["bicycle_cluster_highlights"]

    lines: list[str] = [
        f"# 每週五 SEO 熱門搜尋調研報告（{report['date']}）",
        "",
        f"- 報告產出時間：{report['generated_at_cst']}",
        f"- 自行車 SEO 區間：{cyc['window_7d']}（7日）／ {cyc['window_30d']}（30日）",
        f"- 微型移動 SEO 區間：{mm['window_7d']}（7日）／ {mm['window_30d']}（30日）",
        "- 資料來源：Google Autocomplete、Google News、Wikimedia 多語系查詢統計、八大微型移動媒體社群、14 大品牌情報、CES 2027 官方展商名錄與 Bicycle Cluster 公開產業新聞（註：bicyclecluster.com/analytics 需登入帳號，本報告僅整合其公開新聞與全站自有 SEO 數據）",
        "",
        "## 執行摘要",
        "",
    ]
    for bullet in report["executive_summary"]:
        lines.append(f"- {bullet}")

    lines.extend(
        [
            "",
            "## 一、全球自行車 SEO 熱門搜尋與流量預測",
            "",
            f"本週涵蓋 {cyc['total_pairs']} 組市場×車種，其中 **{cyc['rising_count']} 組看漲、{cyc['flat_count']} 組持平、{cyc['cooling_count']} 組降溫**；全球預估未來 7 日流量變動 **{_fmt_pct(cyc['global_forecast_7d_pct'])}**、未來 30 日 **{_fmt_pct(cyc['global_forecast_30d_pct'])}**（區間 ±{cyc['global_band_pct']}%）。",
            "",
            "### 未來 7 日看漲 Top 8 題材與核心長尾詞",
            "",
            "| 市場 | 車種 | 7日熱度 | 7日 vs 30日 | 未來7日預測 | 訊號 | 核心熱搜長尾詞（原文 → 繁中） |",
            "|---|---|---:|---:|---:|---|---|",
        ]
    )
    for r in cyc["top_surgers"]:
        kw = f"{r['top_keyword']} → {r['top_keyword_zh']}" if r["top_keyword_zh"] != r["top_keyword"] else r["top_keyword"]
        lines.append(
            f"| {r['country_zh']} | {r['category_short']} | {r['score_7d']} | {_fmt_pct(r['momentum_7v30_pct'])} | {_fmt_pct(r['forecast_7d_pct'])} | {r['trend_signal']} | {kw} |"
        )

    if cyc["top_cooling"]:
        lines.extend(["", "### 降溫與觀望提醒（Bottom 5）", ""])
        for r in cyc["top_cooling"]:
            lines.append(
                f"- {r['country_zh']}・{r['category_short']}：7日熱度 {r['score_7d']}，未來 7 日預估 {_fmt_pct(r['forecast_7d_pct'])}（{r['trend_signal']}）"
            )

    lines.extend(
        [
            "",
            "## 二、全球微型移動（Micro-mobility）SEO 熱門搜尋與流量預測",
            "",
            f"本週涵蓋 {mm['total_pairs']} 組市場×類別，其中 **{mm['rising_count']} 組看漲、{mm['flat_count']} 組持平、{mm['cooling_count']} 組降溫**；全球預估未來 7 日流量變動 **{_fmt_pct(mm['global_forecast_7d_pct'])}**、未來 30 日 **{_fmt_pct(mm['global_forecast_30d_pct'])}**（區間 ±{mm['global_band_pct']}%）。",
            "",
            "### 未來 7 日看漲 Top 8 題材與核心長尾詞",
            "",
            "| 市場 | 類別 | 7日熱度 | 7日 vs 30日 | 未來7日預測 | 訊號 | 核心熱搜長尾詞（原文 → 繁中） |",
            "|---|---|---:|---:|---:|---|---|",
        ]
    )
    for r in mm["top_surgers"]:
        kw = f"{r['top_keyword']} → {r['top_keyword_zh']}" if r["top_keyword_zh"] != r["top_keyword"] else r["top_keyword"]
        lines.append(
            f"| {r['country_zh']} | {r['category_short']} | {r['score_7d']} | {_fmt_pct(r['momentum_7v30_pct'])} | {_fmt_pct(r['forecast_7d_pct'])} | {r['trend_signal']} | {kw} |"
        )

    lines.extend(["", "## 三、品牌動向 × CES 2027 × Bicycle Cluster 交叉觀察", ""])
    if brands.get("top_brands"):
        lines.append("### 微型移動大品牌近 7 日聲量排行")
        lines.append("")
        for b in brands["top_brands"][:6]:
            lines.append(
                f"- **{b['name_zh']}**：近 7 日 {b['count_7d']} 則（30日 {b['count_30d']} 則），最新動態「{b['latest_title_zh'] or b['latest_title']}」"
            )
    if ces.get("total"):
        lines.extend(
            [
                "",
                f"### CES 2027 展商結構對照（共 {ces['total']} 家）",
                "",
                f"- 自行車／電輔車（Bicycle）：{ces['bicycle']} 家（電助力自行車整車、超輕電輔轉換套件、騎乘 HUD 與生物力學）",
                f"- 微型移動（Micro-mobility）：{ces['micromobility']} 家（電摩與越野電車、電動滑板車、個人代步與充電安全）",
            ]
        )
    if bc:
        lines.extend(["", "### Bicycle Cluster B2B 供應鏈與展會動態", ""])
        for it in bc:
            lines.append(f"- [{it['date']}] [{it['title_zh']}]({it['url']})")

    lines.extend(["", "## 四、本週策略與內容／選品建議", ""])
    for idx, rec in enumerate(report["recommendations"], 1):
        lines.append(f"{idx}. {rec}")
    lines.append("")
    return "\n".join(lines)


def run_weekly_seo_report(docs_dir: Path, *, force: bool = True) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    now_cst = now_utc.astimezone(CST)
    date_str = now_cst.strftime("%Y-%m-%d")

    cyc_doc = _load_json(docs_dir / "data" / "seo_trends.json")
    mm_doc = _load_json(docs_dir / "data" / "micromobility_seo_trends.json")
    daily_mm = _load_json(docs_dir / "data" / "mm_daily_intel.json")
    ces_doc = _load_json(docs_dir / "data" / "ces_mobility.json")

    cyc = _summarize_seo_domain(cyc_doc)
    mm = _summarize_seo_domain(mm_doc)
    bc_highlights = _fetch_bicycle_cluster_highlights(docs_dir, limit=6)

    top_brands = [
        {
            "name_zh": b.get("name_zh", ""),
            "count_7d": b.get("count_7d", 0),
            "count_30d": b.get("count_30d", 0),
            "latest_title": b.get("latest_title", ""),
            "latest_title_zh": b.get("latest_title_zh", ""),
        }
        for b in (daily_mm.get("brand_board") or [])
        if b.get("count_30d", 0) > 0
    ][:8]

    ces_counts = ces_doc.get("counts") or {}
    ces_summary = {
        "edition": ces_doc.get("edition", "CES 2027"),
        "total": ces_counts.get("total", 0),
        "bicycle": ces_counts.get("bicycle", 0),
        "micromobility": ces_counts.get("micromobility", 0),
    }

    cyc_top1 = cyc["top_surgers"][0] if cyc["top_surgers"] else None
    mm_top1 = mm["top_surgers"][0] if mm["top_surgers"] else None

    exec_summary = [
        f"自行車 SEO 走勢：90 組市場×車種中 {cyc['rising_count']} 組看漲、{cyc['cooling_count']} 組降溫，未來 7 日整體預估 {_fmt_pct(cyc['global_forecast_7d_pct'])}（30日 {_fmt_pct(cyc['global_forecast_30d_pct'])}）。",
        f"微型移動 SEO 走勢：90 組市場×類別中 {mm['rising_count']} 組看漲、{mm['cooling_count']} 組降溫，未來 7 日整體預估 {_fmt_pct(mm['global_forecast_7d_pct'])}（30日 {_fmt_pct(mm['global_forecast_30d_pct'])}）。",
    ]
    if cyc_top1:
        exec_summary.append(
            f"本週自行車最看漲題材：{cyc_top1['country_zh']}「{cyc_top1['category_short']}」（未來 7 日 {_fmt_pct(cyc_top1['forecast_7d_pct'])}，熱搜詞：{cyc_top1['top_keyword']}）。"
        )
    if mm_top1:
        exec_summary.append(
            f"本週微型移動最看漲題材：{mm_top1['country_zh']}「{mm_top1['category_short']}」（未來 7 日 {_fmt_pct(mm_top1['forecast_7d_pct'])}，熱搜詞：{mm_top1['top_keyword']}）。"
        )
    if top_brands:
        exec_summary.append(
            f"品牌與展會焦點：微型移動近 7 日以 {top_brands[0]['name_zh']}（{top_brands[0]['count_7d']} 則）聲量居冠；CES 2027 已分類收錄自行車 {ces_summary['bicycle']} 家、微型移動 {ces_summary['micromobility']} 家。"
        )

    recommendations: list[str] = []
    if cyc_top1:
        recommendations.append(
            f"自行車 SEO 內容與商品頁優先佈局 {cyc_top1['country_zh']}「{cyc_top1['category_short']}」，切入在地長尾詞「{cyc_top1['top_keyword']}」（{cyc_top1['top_keyword_zh']}），搶占未來 7 日 {_fmt_pct(cyc_top1['forecast_7d_pct'])} 流量波段。"
        )
    if mm_top1:
        recommendations.append(
            f"微型移動產品與通路關注 {mm_top1['country_zh']}「{mm_top1['category_short']}」，針對熱搜詞「{mm_top1['top_keyword']}」（{mm_top1['top_keyword_zh']}）強化法規合規、續航與安全規格說明。"
        )
    if cyc["top_cooling"]:
        c0 = cyc["top_cooling"][0]
        recommendations.append(
            f"庫存與廣告預算控管：{c0['country_zh']}「{c0['category_short']}」預估未來 7 日回落 {_fmt_pct(c0['forecast_7d_pct'])}，建議降低泛字投放改以高轉換型號詞防守。"
        )
    recommendations.append(
        "B2B 供應鏈與展會籌備：結合 CES 2027 輕量化電輔轉換套件（CYPLORE、Kamingo）與 Bicycle Cluster 近期追蹤的 EUROBIKE／Taichung Bike Week 2027 雙節點檔期，提前規劃 Q1–Q2 新品樣機與歐洲合規認證。"
    )

    arch_dir = docs_dir / "data" / "archive" / "weekly_reports"
    arch_dir.mkdir(parents=True, exist_ok=True)

    report: dict[str, Any] = {
        "schema_version": 1,
        "title": f"每週五 SEO 熱門搜尋調研報告（{date_str}）",
        "date": date_str,
        "weekday_zh": ["週一", "週二", "週三", "週四", "週五", "週六", "週日"][now_cst.weekday()],
        "generated_at_utc": now_utc.isoformat(timespec="seconds"),
        "generated_at_cst": now_cst.strftime("%Y-%m-%d %H:%M CST"),
        "schedule_note": "每週五 08:30 CST 自動產出並永久封存",
        "executive_summary": exec_summary,
        "cycling_seo": cyc,
        "micromobility_seo": mm,
        "brand_intel": {"top_brands": top_brands},
        "ces_summary": ces_summary,
        "bicycle_cluster_highlights": bc_highlights,
        "recommendations": recommendations,
        "markdown_file": "data/weekly_seo_report.md",
        "archive_markdown_file": f"data/archive/weekly_reports/{date_str}.md",
    }

    md_text = _build_markdown(report)
    report["markdown"] = md_text

    # Write dated archive files first so history list includes today
    (arch_dir / f"{date_str}.md").write_text(md_text, encoding="utf-8")
    (arch_dir / f"{date_str}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Build archive index inside latest JSON
    past = sorted(arch_dir.glob("20*.json"), key=lambda p: p.stem, reverse=True)
    report["history"] = [
        {
            "date": p.stem,
            "json_file": f"data/archive/weekly_reports/{p.name}",
            "md_file": f"data/archive/weekly_reports/{p.stem}.md",
        }
        for p in past
    ]

    (docs_dir / "data" / "weekly_seo_report.md").write_text(md_text, encoding="utf-8")
    (docs_dir / "data" / "weekly_seo_report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(
        f"[weekly-seo-report] Wrote docs/data/weekly_seo_report.json & .md "
        f"(date={date_str}, cycling_fc7={cyc['global_forecast_7d_pct']:+.1f}%, "
        f"mm_fc7={mm['global_forecast_7d_pct']:+.1f}%, bc_news={len(bc_highlights)})"
    )
    return report


def main() -> None:
    ap = argparse.ArgumentParser(description="Generate Weekly Friday SEO Hot-Search Research Report")
    ap.add_argument("--docs-dir", type=Path, default=Path("docs"))
    run_weekly_seo_report(ap.parse_args().docs_dir)


if __name__ == "__main__":
    main()
