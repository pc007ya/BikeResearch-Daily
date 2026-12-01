"""Micro-mobility Daily Intelligence (微型移動每日情報).

Tracks daily moves of the major micro-mobility brands and operators:
  * Lime (https://www.li.me/)            -> Google News `site:li.me` + brand news (li.me returns 403 to crawlers)
  * Also (https://ridealso.com/)         -> Google News brand news (Rivian spin-off; Shopify blog feed is empty)
  * Micromobility Industries newsroom    -> https://micromobility.io/news listing + article pages
  * Zag Daily industry wire              -> https://zagdaily.com/feed/
  * Other major brands (Voi, Dott/Tier, Bolt, Bird, Lyft/Citi Bike, Segway-Ninebot, NIU, Gogoro,
    Yadea, VanMoof, Cowboy, Rad Power Bikes) -> localized Google News brand queries

Every headline is tagged with brands + an event type (city contracts, funding/earnings, product launches,
market expansion/exit, safety/regulation, sustainability/data), translated to Traditional Chinese,
filtered through the shared relevance gate (no autonomous-driving / robotaxi stories), written to
docs/data/mm_daily_intel.json and permanently archived under docs/data/archive/mm_daily/YYYY-MM-DD.json.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import html
import json
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

from pipeline.micromobility_seo import WEB_HEADERS, _parse_iso_pub
from pipeline.mm_relevance import is_relevant_mm_item
from pipeline.seo_trends import CST
from pipeline.translator import ZhTranslator


def _gnews(q: str, hl: str = "en-US", gl: str = "US", ceid: str = "US:en") -> str:
    return f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl={hl}&gl={gl}&ceid={ceid}"


_MM_CTX = "(scooter OR e-scooter OR e-bike OR ebike OR bike OR micromobility OR moped)"

# Major brands. `match` is applied case-sensitively on titles when `case` is True to avoid
# collisions with common words (Lime fruit, Bird animal, Bolt the verb, "also").
MM_BRANDS: list[dict[str, Any]] = [
    {
        "id": "lime", "name": "Lime", "name_zh": "Lime", "segment": "共享營運商", "hq": "美國",
        "url": "https://www.li.me/", "color": "#1fb84a",
        "match": r"\bLime(?:'s|’s)?\b|\bli\.me\b", "case": True,
        "queries": [f"site:li.me when:30d", f'"Lime" {_MM_CTX} when:14d'],
    },
    {
        "id": "also", "name": "Also", "name_zh": "Also（Rivian 分拆）", "segment": "電輔車／新創品牌", "hq": "美國",
        "url": "https://ridealso.com/", "color": "#111827",
        "match": r"\bALSO\b|\bAlso\s+(?:TM-B|Inc|e-bike|ebike|bike)|Rivian(?:'s|’s)?\s+(?:spin[- ]?off|spin[- ]?out|micromobility)|ridealso|\bAlso(?:'s|’s)\b",
        "case": True,
        "queries": ['(Rivian "Also" OR ridealso OR "Also TM-B") when:30d'],
    },
    {
        "id": "voi", "name": "Voi", "name_zh": "Voi", "segment": "共享營運商", "hq": "瑞典",
        "url": "https://www.voi.com/", "color": "#f26961",
        "match": r"\bVoi\b", "case": True, "queries": [f'"Voi" {_MM_CTX} when:14d'],
    },
    {
        "id": "dott", "name": "Dott / Tier", "name_zh": "Dott／Tier", "segment": "共享營運商", "hq": "荷蘭／德國",
        "url": "https://ridedott.com/", "color": "#00a8e8",
        "match": r"\bDott\b|\bTIER\b|\bTier(?=[- ]Dott|\s+Mobility|\s+scooter)", "case": True,
        "queries": [f'("Dott" OR "Tier Mobility" OR "Tier-Dott") {_MM_CTX} when:14d'],
    },
    {
        "id": "bolt", "name": "Bolt", "name_zh": "Bolt", "segment": "共享營運商", "hq": "愛沙尼亞",
        "url": "https://bolt.eu/", "color": "#34d186",
        "match": r"\bBolt(?:'s|’s)?\b(?!\s+EUV|\s+EV\b|\s+1932)(?=.*(?:scooter|e-?bike|bike|micromobility|moped|shared|fleet|Düsseldorf|Lime|Voi|Dott))", "case": True,
        "queries": [f'"Bolt" (scooter OR e-scooter OR e-bike OR micromobility) -Chevy -Chevrolet -1932 when:14d'],
    },
    {
        "id": "bird", "name": "Bird", "name_zh": "Bird", "segment": "共享營運商", "hq": "美國",
        "url": "https://www.bird.co/", "color": "#26ccf0",
        "match": r"\bBird(?:'s|’s)?\b(?=.*(?:scooter|e-bike|micromobility|rides?|fleet|city))|\bBird Global\b|\bThird Lane Mobility\b",
        "case": True, "queries": ['("Bird scooters" OR "Bird Global" OR "Bird e-scooter" OR "Third Lane Mobility") when:30d'],
    },
    {
        "id": "lyft", "name": "Lyft / Citi Bike", "name_zh": "Lyft／Citi Bike", "segment": "共享單車營運", "hq": "美國",
        "url": "https://www.lyft.com/bikes", "color": "#ff00bf",
        "match": r"\bCiti Bike\b|\bLyft\b(?=.*(?:bike|scooter|micromobility|Divvy|Baywheels|Bay Wheels))|\bDivvy\b|\bBay Wheels\b",
        "case": False, "queries": ['("Citi Bike" OR "Lyft bikes" OR "Lyft Urban Solutions" OR Divvy OR "Bay Wheels") when:14d'],
    },
    {
        "id": "segway", "name": "Segway-Ninebot", "name_zh": "Segway-Ninebot 九號", "segment": "整車製造", "hq": "中國",
        "url": "https://www.segway.com/", "color": "#e2231a",
        "match": r"\bSegway\b|\bNinebot\b|九號|九号", "case": False,
        "queries": [f'(Segway OR Ninebot) {_MM_CTX} when:14d'],
    },
    {
        "id": "niu", "name": "NIU", "name_zh": "NIU 小牛電動", "segment": "整車製造", "hq": "中國",
        "url": "https://www.niu.com/", "color": "#d7000f",
        "match": r"\bNIU\b|\bNiu Technologies\b|小牛電動|小牛电动", "case": True,
        "queries": ['("NIU" OR "Niu Technologies") (scooter OR e-bike OR moped OR deliveries OR earnings) when:30d'],
    },
    {
        "id": "gogoro", "name": "Gogoro", "name_zh": "Gogoro 睿能", "segment": "電動機車／換電", "hq": "台灣",
        "url": "https://www.gogoro.com/", "color": "#00a7b5",
        "match": r"\bGogoro\b|睿能", "case": False,
        "queries": ["Gogoro when:14d", _gnews("Gogoro when:7d", hl="zh-TW", gl="TW", ceid="TW:zh-Hant")],
    },
    {
        "id": "yadea", "name": "Yadea", "name_zh": "Yadea 雅迪", "segment": "整車製造", "hq": "中國",
        "url": "https://www.yadea.com/", "color": "#0050a0",
        "match": r"\bYadea\b|雅迪", "case": False, "queries": ["Yadea when:30d"],
    },
    {
        "id": "vanmoof", "name": "VanMoof", "name_zh": "VanMoof", "segment": "電輔車品牌", "hq": "荷蘭",
        "url": "https://www.vanmoof.com/", "color": "#3c3c3c",
        "match": r"\bVanMoof\b", "case": False, "queries": ["VanMoof when:30d"],
    },
    {
        "id": "cowboy", "name": "Cowboy", "name_zh": "Cowboy", "segment": "電輔車品牌", "hq": "比利時",
        "url": "https://cowboy.com/", "color": "#ff5a36",
        "match": r"\bCowboy\b(?=.*(?:e-bike|ebike|bike|Rebirth|Rinkens))|\bCowboy e-?bikes?\b", "case": True,
        "queries": ['("Cowboy e-bike" OR "Cowboy ebike" OR "Cowboy bikes") when:30d'],
    },
    {
        "id": "rad", "name": "Rad Power Bikes", "name_zh": "Rad Power Bikes", "segment": "電輔車品牌", "hq": "美國",
        "url": "https://www.radpowerbikes.com/", "color": "#f05a28",
        "match": r"\bRad Power(?: Bikes)?\b", "case": False, "queries": ['"Rad Power Bikes" when:30d'],
    },
]

EVENT_TYPES: list[dict[str, Any]] = [
    {"id": "contract", "name_zh": "城市標案／營運許可", "icon": "🏙️", "color": "#0e7490",
     "re": r"\b(contracts?|tenders?|permits?|licen[cs]es?|renew(?:s|ed|al)?|wins?|won|awarded|selected|pilot|procurement|concession)\b|Ausschreibung|標案|許可|招標"},
    {"id": "finance", "name_zh": "融資／併購／財報", "icon": "💰", "color": "#a16207",
     "re": r"\b(funding|raises?|raised|investment|invest(?:s|ed|or)?|acquir\w*|merg\w*|IPO|revenue|earnings|profit\w*|EBITDA|quarter(?:ly)?|Q[1-4]|stock|shares|valuation|bankrupt\w*|insolven\w*|layoffs?)\b|財報|營收|融資|併購|上市"},
    {"id": "product", "name_zh": "新品發布／技術", "icon": "🚀", "color": "#7c3aed",
     "re": r"\b(launch(?:es|ed)?|unveil\w*|introduc\w*|reveal\w*|debut\w*|new\s+(?:model|e-?bike|scooter|vehicle)|first look|review|recall\w*|software|update)\b|發表|新車|開箱"},
    {"id": "expansion", "name_zh": "市場擴張／退出", "icon": "🌍", "color": "#15803d",
     "re": r"\b(expand\w*|enters?|entering|arriv\w*|rolls? out|rollout|comes? to|returns? to|exit\w*|pull(?:s|ed)? out|leav\w*|withdraw\w*|suspend\w*|pause\w*|shut\w*|ends? service)\b|擴張|進軍|退出|暫停"},
    {"id": "safety", "name_zh": "安全／法規", "icon": "⚖️", "color": "#b91c1c",
     "re": r"\b(ban\w*|laws?|legal\w*|regulat\w*|helmets?|safety|crash\w*|injur\w*|fire|fines?|speed limit|rules?|lawsuit|sued|court)\b|法規|禁止|事故|安全"},
    {"id": "data", "name_zh": "永續／營運數據", "icon": "📊", "color": "#0369a1",
     "re": r"\b(emissions?|ridership|trips|rides|miles|data|report|survey|study|record|milestone|million)\b|數據|里程|報告"},
]

DIRECT_SOURCES: list[dict[str, Any]] = [
    {"id": "micromobility_io_news", "name": "Micromobility Industries Newsroom", "url": "https://micromobility.io/news", "kind": "mmio"},
    {"id": "zagdaily", "name": "Zag Daily", "url": "https://zagdaily.com/", "kind": "rss", "feed": "https://zagdaily.com/feed/"},
]

_ZH_RE = re.compile(r"[\u4e00-\u9fff]")


def _brand_hits(text: str) -> list[str]:
    hits = []
    for b in MM_BRANDS:
        flags = 0 if b.get("case") else re.I
        if re.search(b["match"], text, flags):
            hits.append(b["id"])
    return hits


def _event_type(text: str) -> str:
    for ev in EVENT_TYPES:
        if re.search(ev["re"], text, re.I):
            return ev["id"]
    return "other"


def _norm_title(t: str) -> str:
    return re.sub(r"[^a-z0-9\u4e00-\u9fff]+", "", t.lower())[:90]


def _parse_rss(url: str, source_name: str, source_id: str, limit: int = 12) -> list[dict[str, Any]]:
    resp = requests.get(url, headers=WEB_HEADERS, timeout=15)
    resp.raise_for_status()
    root = ET.fromstring(resp.content)
    atom = "{http://www.w3.org/2005/Atom}"
    is_gnews = "news.google.com" in url
    out: list[dict[str, Any]] = []
    for node in (root.findall(".//item") + root.findall(f".//{atom}entry"))[: limit * 3]:
        if len(out) >= limit:
            break
        title = html.unescape(re.sub(r"\s+", " ", (node.findtext("title") or node.findtext(f"{atom}title") or ""))).strip()
        publisher = source_name
        if is_gnews:
            src_el = node.find("source")
            if src_el is not None and (src_el.text or "").strip():
                publisher = src_el.text.strip()
            title = re.sub(r"\s+[-–|]\s+[^-–|]{2,60}$", "", title).strip()
        link = (node.findtext("link") or "").strip()
        if not link:
            l_el = node.find(f"{atom}link")
            link = (l_el.attrib.get("href") or "").strip() if l_el is not None else ""
        pub = _parse_iso_pub(node.findtext("pubDate") or node.findtext(f"{atom}published") or node.findtext(f"{atom}updated") or "")
        summary_raw = node.findtext("description") or node.findtext(f"{atom}summary") or ""
        summary = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", summary_raw))).strip()[:220]
        if is_gnews:
            summary = ""  # Google News descriptions only repeat the headline
        if not title or not link:
            continue
        out.append({"title": title, "url": link, "date": pub, "summary": summary,
                    "publisher": publisher, "source_id": source_id, "source_name": source_name})
    return out


def _fetch_mmio_news(limit: int = 14) -> list[dict[str, Any]]:
    """Parse https://micromobility.io/news listing and enrich each story from its article page."""
    page = requests.get("https://micromobility.io/news", headers=WEB_HEADERS, timeout=20)
    page.raise_for_status()
    slugs: list[str] = []
    for s in re.findall(r'href="(/news/[a-z0-9][^"#?]*)"', page.text):
        if s not in slugs:
            slugs.append(s)
    slugs = slugs[:limit]

    def _one(slug: str) -> dict[str, Any] | None:
        url = f"https://micromobility.io{slug}"
        try:
            a = requests.get(url, headers=WEB_HEADERS, timeout=15).text
        except Exception:
            return None
        t = re.search(r"<title>([^<]+)</title>", a)
        title = html.unescape(t.group(1)).strip() if t else ""
        title = re.sub(r"^[\U0001F1E6-\U0001F1FF]{2}\s*", "", title).strip()
        d = re.search(r'"datePublished":\s*"([^"]+)"', a)
        desc = re.search(r'<meta content="([^"]+)" name="description"', a) or re.search(r'<meta name="description" content="([^"]+)"', a)
        if not title or title.lower().startswith("micromobility industries"):
            return None
        return {"title": title, "url": url, "date": (d.group(1)[:10] if d else ""),
                "summary": html.unescape(desc.group(1)).strip()[:220] if desc else "",
                "publisher": "Micromobility Industries", "source_id": "micromobility_io_news",
                "source_name": "Micromobility Industries Newsroom"}

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        return [x for x in pool.map(_one, slugs) if x]


def _digest_brand_hits(summary: str) -> list[str]:
    """micromobility.io newsletter summaries list multiple stories; tag brands from them too."""
    return _brand_hits(summary) if summary else []


def collect_mm_daily_intel(today_cst: datetime) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    jobs: list[tuple[str, str, str, str | None]] = []  # (kind, url, source_id, brand_id)
    for b in MM_BRANDS:
        for q in b["queries"]:
            url = q if q.startswith("http") else _gnews(q)
            jobs.append(("gnews", url, f"brand:{b['id']}", b["id"]))
    for s in DIRECT_SOURCES:
        jobs.append((s["kind"], s.get("feed") or s["url"], s["id"], None))

    def _run(job: tuple[str, str, str, str | None]) -> tuple[tuple[str, str, str, str | None], list[dict[str, Any]], str | None]:
        kind, url, sid, bid = job
        t0 = time.time()
        try:
            if kind == "mmio":
                items = _fetch_mmio_news()
            elif kind == "rss":
                items = _parse_rss(url, "Zag Daily", sid, limit=14)
            else:
                items = _parse_rss(url, "Google News", sid, limit=10)
            for it in items:
                it["_elapsed"] = round(time.time() - t0, 2)
            return job, items, None
        except Exception as exc:
            return job, [], f"{type(exc).__name__}: {exc}"

    raw: list[tuple[str | None, dict[str, Any]]] = []
    source_stats: dict[str, dict[str, Any]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        for (kind, url, sid, bid), items, err in pool.map(_run, jobs):
            key = sid if not sid.startswith("brand:") else sid
            st = source_stats.setdefault(key, {"id": key, "brand_id": bid, "fetched": 0, "errors": []})
            st["fetched"] += len(items)
            if err:
                st["errors"].append(err)
            for it in items:
                raw.append((bid, it))

    today = today_cst.date()
    merged: dict[str, dict[str, Any]] = {}
    for query_bid, it in raw:
        title = it["title"]
        if not is_relevant_mm_item(title, it.get("summary", ""), date_str=it.get("date", ""), max_age_days=45, today=today):
            continue
        brands = _brand_hits(title)
        if it["source_id"] == "micromobility_io_news":
            brands = list(dict.fromkeys(brands + _digest_brand_hits(it.get("summary", ""))))
        # Brand queries must actually mention the brand (or be the brand's own site) to count.
        if query_bid and query_bid not in brands:
            if not (query_bid == "lime" and "li.me" in (it.get("publisher", "") + it["url"]).lower()):
                if not brands:
                    continue
        if query_bid == "lime" and "li.me" in it.get("publisher", "").lower() and "lime" not in brands:
            brands.insert(0, "lime")
        if not brands and it["source_id"] not in ("micromobility_io_news", "zagdaily"):
            continue
        key = _norm_title(title)
        if key in merged:
            prev = merged[key]
            prev["brands"] = list(dict.fromkeys(prev["brands"] + brands))
            continue
        merged[key] = {
            **{k: v for k, v in it.items() if not k.startswith("_")},
            "brands": brands,
            "event_type": _event_type(f"{title} {it.get('summary', '')}"),
            "lang": "zh-TW" if _ZH_RE.search(title) else "en",
        }

    items = sorted(merged.values(), key=lambda x: (x.get("date") or "", len(x["brands"])), reverse=True)
    return items, list(source_stats.values())


def _build_brand_board(items: list[dict[str, Any]], today: datetime) -> list[dict[str, Any]]:
    d7 = (today.date() - timedelta(days=6)).isoformat()
    d14 = (today.date() - timedelta(days=13)).isoformat()
    d30 = (today.date() - timedelta(days=29)).isoformat()
    board = []
    for b in MM_BRANDS:
        mine = [it for it in items if b["id"] in it["brands"]]
        c7 = sum(1 for it in mine if (it.get("date") or "") >= d7)
        c_prev7 = sum(1 for it in mine if d14 <= (it.get("date") or "") < d7)
        c30 = sum(1 for it in mine if (it.get("date") or "") >= d30)
        ev_counts: dict[str, int] = {}
        for it in mine:
            ev_counts[it["event_type"]] = ev_counts.get(it["event_type"], 0) + 1
        top_ev = max(ev_counts.items(), key=lambda kv: kv[1])[0] if ev_counts else None
        latest = mine[0] if mine else None
        board.append({
            "id": b["id"], "name": b["name"], "name_zh": b["name_zh"], "segment": b["segment"], "hq": b["hq"],
            "url": b["url"], "color": b["color"],
            "count_7d": c7, "count_prev_7d": c_prev7, "count_30d": c30,
            "momentum": c7 - c_prev7,
            "top_event_type": top_ev,
            "event_counts": ev_counts,
            "latest_title": latest["title"] if latest else "",
            "latest_title_zh": latest.get("title_zh", "") if latest else "",
            "latest_date": latest.get("date", "") if latest else "",
            "latest_url": latest["url"] if latest else "",
        })
    board.sort(key=lambda x: (x["count_7d"], x["count_30d"]), reverse=True)
    return board


def _build_summary(items: list[dict[str, Any]], board: list[dict[str, Any]], date_str: str) -> list[str]:
    lines: list[str] = []
    today_items = [it for it in items if it.get("date") == date_str]
    if board and board[0]["count_7d"]:
        top = board[0]
        lines.append(f"近 7 日聲量最高品牌：{top['name_zh']}（{top['count_7d']} 則），最新動態「{top['latest_title_zh'] or top['latest_title']}」。")
    contracts = [it for it in items if it["event_type"] == "contract"][:3]
    if contracts:
        lines.append("城市標案／營運許可焦點：" + "；".join(f"「{c.get('title_zh') or c['title']}」" for c in contracts) + "。")
    fin = [it for it in items if it["event_type"] == "finance"][:2]
    if fin:
        lines.append("資本與財報動向：" + "；".join(f"「{c.get('title_zh') or c['title']}」" for c in fin) + "。")
    risers = [b for b in board if b["momentum"] > 0][:3]
    if risers:
        lines.append("週聲量升溫品牌：" + "、".join(f"{b['name_zh']}（+{b['momentum']}）" for b in risers) + "。")
    lines.append(f"今日新增 {len(today_items)} 則、近 45 日共收錄 {len(items)} 則品牌與產業情報（已排除自動駕駛／Robotaxi 等非微型移動議題）。")
    return lines


def run_mm_daily_intel(docs_dir: Path) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    now_cst = now_utc.astimezone(CST)
    date_str = now_cst.strftime("%Y-%m-%d")
    out_path = docs_dir / "data" / "mm_daily_intel.json"

    prev_urls: set[str] = set()
    if out_path.exists():
        try:
            prev = json.loads(out_path.read_text(encoding="utf-8"))
            if prev.get("date") != date_str:
                prev_urls = {it.get("url") for it in prev.get("items", [])}
            else:
                prev_urls = set(prev.get("_prev_urls", []))
        except Exception:
            pass

    print(f"[mm-daily] Collecting micro-mobility brand intelligence for {len(MM_BRANDS)} brands + {len(DIRECT_SOURCES)} direct sources...")
    items, source_stats = collect_mm_daily_intel(now_cst)

    translator = ZhTranslator(docs_dir / "data" / "translation_cache.json")
    en_texts = [it["title"] for it in items if it["lang"] == "en"]
    tr = translator.translate_batch(en_texts, src_lang="en") if en_texts else {}
    sum_texts = [it["summary"] for it in items if it.get("summary") and it["lang"] == "en"][:40]
    tr_sum = translator.translate_batch(sum_texts, src_lang="en") if sum_texts else {}
    translator.save()
    for it in items:
        clean = re.sub(r"\s+", " ", it["title"]).strip()
        it["title_zh"] = tr.get(clean, it["title"]) if it["lang"] == "en" else it["title"]
        s_clean = re.sub(r"\s+", " ", it.get("summary", "")).strip()
        it["summary_zh"] = tr_sum.get(s_clean, "") if s_clean else ""
        it["is_new"] = bool(prev_urls) and it["url"] not in prev_urls

    board = _build_brand_board(items, now_cst)
    ev_counts = {ev["id"]: sum(1 for it in items if it["event_type"] == ev["id"]) for ev in EVENT_TYPES}
    ev_counts["other"] = sum(1 for it in items if it["event_type"] == "other")

    brand_stats = []
    for b in MM_BRANDS:
        sts = [s for s in source_stats if s.get("brand_id") == b["id"]]
        brand_stats.append({"id": b["id"], "name": b["name"], "fetched": sum(s["fetched"] for s in sts),
                            "errors": sum(len(s["errors"]) for s in sts),
                            "kept": sum(1 for it in items if b["id"] in it["brands"])})
    direct_stats = []
    for s in DIRECT_SOURCES:
        st = next((x for x in source_stats if x["id"] == s["id"]), {"fetched": 0, "errors": []})
        direct_stats.append({"id": s["id"], "name": s["name"], "url": s["url"], "fetched": st["fetched"],
                             "status": "ok" if st["fetched"] else ("error" if st["errors"] else "empty"),
                             "error": (st["errors"] or [None])[0],
                             "kept": sum(1 for it in items if it["source_id"] == s["id"])})

    payload = {
        "schema_version": 1,
        "date": date_str,
        "generated_at_utc": now_utc.isoformat(timespec="seconds"),
        "generated_at_cst": now_cst.strftime("%Y-%m-%d %H:%M CST"),
        "window_days": 45,
        "summary_lines": _build_summary(items, board, date_str),
        "brands": [{k: v for k, v in b.items() if k not in ("queries", "match", "case")} for b in MM_BRANDS],
        "event_types": [{k: v for k, v in ev.items() if k != "re"} for ev in EVENT_TYPES]
        + [{"id": "other", "name_zh": "產業綜合", "icon": "📰", "color": "#6b7280"}],
        "event_counts": ev_counts,
        "brand_board": board,
        "direct_sources": direct_stats,
        "brand_sources": brand_stats,
        "excluded_topics_zh": "自動駕駛、Robotaxi、無人車、光達等非微型移動議題",
        "items": items,
        "_prev_urls": sorted(prev_urls),
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    from pipeline.history_index import rebuild_history_index, save_mm_daily_snapshot

    snap = save_mm_daily_snapshot(docs_dir, payload, date_str=date_str)
    rebuild_history_index(docs_dir)
    translated = sum(1 for it in items if it["lang"] == "en" and it["title_zh"] != it["title"])
    print(f"[mm-daily] Wrote {out_path} & archived {snap} ({len(items)} items, "
          f"{sum(1 for b in board if b['count_30d'])}/{len(board)} brands active, translated {translated}/{len(en_texts)})")
    return payload


def main() -> None:
    ap = argparse.ArgumentParser(description="Micro-mobility daily brand intelligence collector")
    ap.add_argument("--docs-dir", type=Path, default=Path("docs"))
    run_mm_daily_intel(ap.parse_args().docs_dir)


if __name__ == "__main__":
    main()
