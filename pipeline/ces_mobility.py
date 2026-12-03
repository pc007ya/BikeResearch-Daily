"""CES 2027 Mobility Exhibitor & News Collector — Strictly Classified into Bicycle vs Micro-mobility.

Fetches the live official CES 2027 Exhibitor Directory (https://exhibitors.ces.tech/)
and CES cycling / micro-mobility news feeds, excludes autonomous-driving / robotaxi /
full-size passenger car / generic 3C electronics noise, and classifies every exhibitor
and news story into two clear primary domains:
  1. `bicycle`        — 自行車／電輔車 (電助力自行車、電輔轉換套件、自行車智慧配件／感測)
  2. `micromobility`  — 微型移動 (電摩與越野電車、電動滑板車、個人代步／PEV、電動出行充電與安全)

Outputs:
  * docs/data/ces_mobility.json
  * docs/data/archive/ces/YYYY-MM-DD.json (permanent snapshot)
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
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests

from pipeline.micromobility_seo import WEB_HEADERS, _parse_iso_pub
from pipeline.mm_relevance import is_autonomous_topic, is_relevant_mm_item
from pipeline.seo_trends import CST
from pipeline.translator import ZhTranslator

CES_GALLERY_URL = "https://exhibitors.ces.tech/8_0/explore/exhibitor-gallery.cfm?featured=false"
CES_PROXY_URL = "https://exhibitors.ces.tech/8_0/ajax/remote-proxy.cfm"
CES_DETAIL_BASE = "https://exhibitors.ces.tech/8_0/exhibitor/exhibitor-details.cfm?exhid="

CES_DOMAINS: list[dict[str, Any]] = [
    {"id": "bicycle", "name_zh": "自行車／電輔車", "en": "Bicycle / E-Bike", "icon": "🚲", "color": "#c84b28"},
    {"id": "micromobility", "name_zh": "微型移動", "en": "Micro-mobility", "icon": "🛴", "color": "#0e7490"},
]

CES_SUBCATEGORIES: list[dict[str, Any]] = [
    # Bicycle / E-Bike domain
    {"id": "ebike_complete", "domain": "bicycle", "name_zh": "電助力自行車／整車", "icon": "🚲", "color": "#c84b28"},
    {"id": "bike_drive_kit", "domain": "bicycle", "name_zh": "電輔動力／轉換套件", "icon": "⚙️", "color": "#d97706"},
    {"id": "bike_tech_gear", "domain": "bicycle", "name_zh": "自行車智慧配件／感測", "icon": "🛰️", "color": "#9a3412"},
    # Micro-mobility domain
    {"id": "emoto_offroad", "domain": "micromobility", "name_zh": "電摩與越野電車", "icon": "🏍️", "color": "#0e7490"},
    {"id": "escooter", "domain": "micromobility", "name_zh": "電動滑板車", "icon": "🛴", "color": "#0284c7"},
    {"id": "personal_mobility", "domain": "micromobility", "name_zh": "個人代步／PEV", "icon": "⚡", "color": "#0891b2"},
    {"id": "mm_charging", "domain": "micromobility", "name_zh": "電動出行充電與安全", "icon": "🔋", "color": "#7c3aed"},
]

SUBCAT_MAP = {c["id"]: c for c in CES_SUBCATEGORIES}

# Explicit exclude patterns for non-bicycle / non-micromobility CES booths
_EXCLUDE_RE = re.compile(
    r"\b("
    r"autonomous|self[- ]driving|driverless|robotaxi|lidar|adas|passenger\s+car|sedan|"
    r"wheelchair|hospital|medical\s+device|stroller|baby\s+carriage|drone|uav|evtol|aircraft|aviation|marine|boat|yacht|"
    r"supply\s+chain|freight\s+forwarding|logistics\s+software|semiconductor|wafer|chipset|"
    r"3c\s+electronics|in-vehicle\s+wireless|phone\s+charger|smartphone\s+charger|laptop\s+charger|power\s+strip|surge\s+protector|"
    r"power\s+stations?|energy\s+storage\s+system|residential\s+storage|home\s+battery|solar\s+inverter|cell\s+manufacturer|"
    r"pytes|lishen\s+battery"
    r")\b",
    re.I,
)

# Known curated CES 2027 mobility exhibitor name overrides (ensures clean classification even with brief official blurbs)
_EXPLICIT_RULES: list[tuple[re.Pattern[str], str]] = [
    # Bicycle / E-Bike
    (re.compile(r"\b(velopower|velotric|hitway|kenebike|c-star\s+industrial|envo\s+drive)\b", re.I), "ebike_complete"),
    (re.compile(r"\b(cyplore|kamingo)\b", re.I), "bike_drive_kit"),
    (re.compile(r"\b(ainstec|imotek)\b", re.I), "bike_tech_gear"),
    # Micro-mobility: E-moto & Off-road
    (re.compile(r"\b(gr1t\s+motorcycles|wuxi\s+yologo|hangzhou\s+kumoshi|zhejiang\s+bosuer|inmotion\s+technologies|ulak\s+yazilim)\b", re.I), "emoto_offroad"),
    # Micro-mobility: E-scooter
    (re.compile(r"\b(dashmoto|shenzhen\s+g-cycle|apollo\s+scooters|shenzhen\s+leqi|yongkang\s+chic|zhejiang\s+mingbao)\b", re.I), "escooter"),
    # Micro-mobility: Personal mobility / PEV
    (re.compile(r"\b(onhilo|shenzhen\s+chitado)\b", re.I), "personal_mobility"),
    # Micro-mobility: Charging & battery safety
    (re.compile(r"\b(ecog\s+gmbh|pumpkin\s+co|tmevnet|tessan\s+power|flashpoint\s+safety)\b", re.I), "mm_charging"),
]

# General keyword-based classifiers for any additional CES exhibitors or news
_BIKE_DRIVE_RE = re.compile(
    r"\b(e-?bike\s+conversion|bike\s+conversion|bicycle\s+motor|e-?bike\s+(?:drive|motor|drivetrain|transmission)|mid-?drive\s+e-?bike)\b",
    re.I,
)
_BIKE_TECH_RE = re.compile(
    r"\b(cycling\s+(?:data|helmet|radar|computer|hud|navigation|trainer|biomechanic)|bicycle\s+(?:helmet|radar|lock|light|sensor)|indoor\s+cycling|smart\s+bike\s+helmet)\b",
    re.I,
)
_BIKE_COMPLETE_RE = re.compile(
    r"\b(e-?bikes?|electric\s+bikes?|bicycles?|pedelecs?|road\s+and\s+gravel\s+bicycles?|mountain\s+bikes?|gravel\s+bikes?|cargo\s+bikes?|folding\s+bikes?|electric\s+trikes?)\b|電輔車|電助力自行車|自行車",
    re.I,
)
_EMOTO_RE = re.compile(
    r"\b(electric\s+motorcycles?|e-?motorcycles?|e-?mopeds?|e-?dirt\s+bikes?|off[- ]road\s+dirt\s+bikes?|electric\s+off-road\s+bikes?|high-speed\s+electric\s+motorcycle)\b|電摩|越野電車|電動機車",
    re.I,
)
_ESCOOTER_RE = re.compile(
    r"\b(e-?scooters?|electric\s+scooters?|kick\s+scooters?|hyper\s*scooters?)\b|電動滑板車",
    re.I,
)
_PEV_RE = re.compile(
    r"\b(micro[- ]?mobility|personal\s+mobility|short[- ]distance\s+travel|light\s+electric\s+vehicles?|self[- ]balancing|electric\s+unicycles?|hoverboards?|e-?skateboards?|electric\s+two[- ]wheelers?)\b|微型移動|個人代步|獨輪車",
    re.I,
)
_CHARGING_RE = re.compile(
    r"\b(ev\s+charging\s+infrastructure|fast\s+charging\s+infrastructure|electric\s+(?:commercial\s+)?vehicle\s+charging|megawatt\s+charging|battery\s+swap(?:ping)?\s+(?:station|network)|lithium\s+battery\s+fire\s+mitigation)\b|換電站|充電站",
    re.I,
)


def classify_ces_entry(name: str, description: str = "") -> tuple[str, str] | None:
    """Classify a CES exhibitor or news item into (domain, subcategory) or None if irrelevant.

    Returns:
      ('bicycle', subcategory_id) | ('micromobility', subcategory_id) | None
    """
    n = (name or "").strip()
    d = (description or "").strip()
    blob = f"{n} {d}"

    # 1. Explicit curated exhibitor match (takes precedence, never dropped by generic exclusions)
    for pat, subcat in _EXPLICIT_RULES:
        if pat.search(n):
            return SUBCAT_MAP[subcat]["domain"], subcat

    # 2. Drop autonomous driving, robotaxis, full-size cars, 3C electronics, medical devices, etc.
    if is_autonomous_topic(blob) or _EXCLUDE_RE.search(blob):
        return None

    # 3. Bicycle / E-Bike classification
    if _BIKE_DRIVE_RE.search(blob):
        return "bicycle", "bike_drive_kit"
    if _BIKE_TECH_RE.search(blob):
        return "bicycle", "bike_tech_gear"
    if _BIKE_COMPLETE_RE.search(blob):
        return "bicycle", "ebike_complete"

    # 4. Micro-mobility classification
    if _EMOTO_RE.search(blob):
        return "micromobility", "emoto_offroad"
    if _ESCOOTER_RE.search(blob):
        return "micromobility", "escooter"
    if _PEV_RE.search(blob):
        return "micromobility", "personal_mobility"
    if _CHARGING_RE.search(blob):
        return "micromobility", "mm_charging"

    return None


def _clean_booth(booths: Any) -> str:
    if not isinstance(booths, list) or not booths:
        return ""
    cleaned = [re.sub(r"randomstring$", "", str(b), flags=re.I).strip() for b in booths if b]
    return ", ".join(x for x in cleaned if x)[:48]


def fetch_ces_exhibitors() -> tuple[list[dict[str, Any]], int, str | None]:
    """Fetch and classify live CES 2027 exhibitors from exhibitors.ces.tech."""
    sess = requests.Session()
    sess.headers.update({"User-Agent": WEB_HEADERS["User-Agent"]})
    try:
        sess.get(CES_GALLERY_URL, timeout=20).raise_for_status()
        ajax_headers = {
            "Referer": CES_GALLERY_URL,
            "X-Requested-With": "XMLHttpRequest",
            "Accept": "application/json, text/javascript, */*; q=0.01",
        }
        first = sess.get(
            f"{CES_PROXY_URL}?action=search&searchtype=exhibitorgallery&searchsize=100&start=0",
            headers=ajax_headers,
            timeout=20,
        ).json()
        res0 = first["DATA"]["results"]["exhibitor"]
        total_found = int(res0.get("found", 0))
        hits: list[dict[str, Any]] = list(res0.get("hit", []))

        def _fetch_page(start: int) -> list[dict[str, Any]]:
            r = sess.get(
                f"{CES_PROXY_URL}?action=search&searchtype=exhibitorgallery&searchsize=100&start={start}",
                headers=ajax_headers,
                timeout=20,
            ).json()
            return r["DATA"]["results"]["exhibitor"].get("hit", [])

        starts = list(range(100, min(total_found, 6000), 100))
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            for batch in pool.map(_fetch_page, starts):
                hits.extend(batch)
    except Exception as exc:
        return [], 0, f"{type(exc).__name__}: {exc}"

    classified: dict[str, dict[str, Any]] = {}
    for h in hits:
        f = h.get("fields") or {}
        eid = str(f.get("exhid_l") or "").strip()
        name = re.sub(r"\s+", " ", str(f.get("exhname_t") or "")).strip()
        desc = re.sub(r"\s+", " ", str(f.get("exhdesc_t") or "")).strip()
        if not name or not eid or eid in classified:
            continue
        cls = classify_ces_entry(name, desc)
        if not cls:
            continue
        domain, subcat = cls
        sub_meta = SUBCAT_MAP[subcat]
        dom_meta = next(d for d in CES_DOMAINS if d["id"] == domain)
        halls = f.get("hallid_la") or []
        classified[eid] = {
            "id": eid,
            "name": name,
            "booth": _clean_booth(f.get("boothsdisplay_la") or f.get("booths_la")),
            "hall": str(halls[0]) if halls else "",
            "domain": domain,
            "domain_zh": dom_meta["name_zh"],
            "subcategory": subcat,
            "subcategory_zh": sub_meta["name_zh"],
            "subcategory_icon": sub_meta["icon"],
            "subcategory_color": sub_meta["color"],
            "description": desc[:320],
            "url": f"{CES_DETAIL_BASE}{urllib.parse.quote(eid)}",
        }

    # Sort: bicycle first or alphabetical within subcategory
    sub_order = {c["id"]: i for i, c in enumerate(CES_SUBCATEGORIES)}
    items = sorted(
        classified.values(),
        key=lambda x: (sub_order.get(x["subcategory"], 99), x["name"].lower()),
    )
    return items, total_found, None


def fetch_ces_news(max_items: int = 24) -> list[dict[str, Any]]:
    """Fetch recent CES bicycle & micro-mobility news via Google News RSS, strictly classified."""
    queries = [
        ("bicycle", '("CES 2027" OR "CES 2026") ("e-bike" OR "electric bike" OR bicycle OR cycling) when:120d'),
        ("micromobility", '("CES 2027" OR "CES 2026") (micromobility OR "e-scooter" OR "electric scooter" OR "electric motorcycle" OR "personal mobility") when:120d'),
    ]
    merged: dict[str, dict[str, Any]] = {}
    for hint_domain, q in queries:
        url = (
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote(q)
            + "&hl=en-US&gl=US&ceid=US:en"
        )
        try:
            resp = requests.get(url, headers=WEB_HEADERS, timeout=15)
            resp.raise_for_status()
            root = ET.fromstring(resp.content)
        except Exception:
            continue
        for node in root.findall(".//item")[:20]:
            raw_title = (node.findtext("title") or "").strip()
            title = html.unescape(re.sub(r"\s+", " ", raw_title))
            src_el = node.find("source")
            publisher = (src_el.text or "Google News").strip() if src_el is not None else "Google News"
            title = re.sub(r"\s+[-–|]\s+[^-–|]{2,60}$", "", title).strip()
            link = (node.findtext("link") or "").strip()
            pub_date = _parse_iso_pub(node.findtext("pubDate") or "")
            if not title or not link:
                continue
            if not is_relevant_mm_item(title, "", date_str=pub_date, max_age_days=180):
                continue
            cls = classify_ces_entry(title, "")
            if cls:
                domain, subcat = cls
            else:
                # Only keep if headline explicitly mentions CES + bike/mobility
                if not re.search(r"\bCES\b", title, re.I):
                    continue
                domain = hint_domain
                subcat = "ebike_complete" if domain == "bicycle" else "personal_mobility"
            key = re.sub(r"[^a-z0-9]+", "", title.lower())[:80]
            if key in merged:
                continue
            dom_meta = next(d for d in CES_DOMAINS if d["id"] == domain)
            sub_meta = SUBCAT_MAP[subcat]
            merged[key] = {
                "title": title,
                "url": link,
                "date": pub_date,
                "publisher": publisher,
                "domain": domain,
                "domain_zh": dom_meta["name_zh"],
                "subcategory": subcat,
                "subcategory_zh": sub_meta["name_zh"],
            }
    items = sorted(merged.values(), key=lambda x: x.get("date") or "", reverse=True)
    return items[:max_items]


def run_ces_mobility(docs_dir: Path) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    now_cst = now_utc.astimezone(CST)
    date_str = now_cst.strftime("%Y-%m-%d")
    out_path = docs_dir / "data" / "ces_mobility.json"

    t0 = time.time()
    print("[ces] Scanning live CES 2027 exhibitor directory & CES mobility news...")
    exhibitors, total_scanned, err = fetch_ces_exhibitors()
    news_items = fetch_ces_news(max_items=24)

    translator = ZhTranslator(docs_dir / "data" / "translation_cache.json")
    descs = [e["description"] for e in exhibitors if e.get("description")]
    titles = [n["title"] for n in news_items if n.get("title")]
    tr_desc = translator.translate_batch(descs, src_lang="en") if descs else {}
    tr_news = translator.translate_batch(titles, src_lang="en") if titles else {}
    translator.save()

    for e in exhibitors:
        clean = re.sub(r"\s+", " ", e.get("description") or "").strip()
        e["description_zh"] = tr_desc.get(clean, clean) if clean else ""
    for n in news_items:
        clean = re.sub(r"\s+", " ", n.get("title") or "").strip()
        n["title_zh"] = tr_news.get(clean, clean)

    bike_cnt = sum(1 for e in exhibitors if e["domain"] == "bicycle")
    mm_cnt = sum(1 for e in exhibitors if e["domain"] == "micromobility")
    by_sub = {c["id"]: sum(1 for e in exhibitors if e["subcategory"] == c["id"]) for c in CES_SUBCATEGORIES}

    bike_names = "、".join(e["name"] for e in exhibitors if e["domain"] == "bicycle")[:90]
    mm_names = "、".join(e["name"] for e in exhibitors if e["domain"] == "micromobility")[:90]
    summary_lines = [
        f"CES 2027 官方展商名錄實測掃描 {total_scanned:,} 家展商，篩選出 {len(exhibitors)} 家二輪／個人移動與充電相關展商（已排除自動駕駛、Robotaxi 與一般 3C 攤位）。",
        f"自行車／電輔車（Bicycle）共 {bike_cnt} 家：涵蓋電助力自行車整車（{by_sub['ebike_complete']} 家）、電輔動力轉換套件（{by_sub['bike_drive_kit']} 家）與智慧配件感測（{by_sub['bike_tech_gear']} 家），代表廠商含 {bike_names}。",
        f"微型移動（Micro-mobility）共 {mm_cnt} 家：涵蓋電摩與越野電車（{by_sub['emoto_offroad']} 家）、電動滑板車（{by_sub['escooter']} 家）、個人代步（{by_sub['personal_mobility']} 家）與充電安全（{by_sub['mm_charging']} 家），代表廠商含 {mm_names}。",
    ]

    payload = {
        "schema_version": 1,
        "edition": "CES 2027",
        "date": date_str,
        "generated_at_utc": now_utc.isoformat(timespec="seconds"),
        "generated_at_cst": now_cst.strftime("%Y-%m-%d %H:%M CST"),
        "source_url": CES_GALLERY_URL,
        "status": "ok" if not err else "error",
        "error": err,
        "elapsed_sec": round(time.time() - t0, 2),
        "total_directory_scanned": total_scanned,
        "counts": {
            "total": len(exhibitors),
            "bicycle": bike_cnt,
            "micromobility": mm_cnt,
            "news_total": len(news_items),
            "by_subcategory": by_sub,
        },
        "domains": CES_DOMAINS,
        "subcategories": CES_SUBCATEGORIES,
        "summary_lines": summary_lines,
        "exhibitors": exhibitors,
        "news": news_items,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    from pipeline.history_index import rebuild_history_index, save_ces_snapshot

    snap = save_ces_snapshot(docs_dir, payload, date_str=date_str)
    rebuild_history_index(docs_dir)
    print(
        f"[ces] Wrote {out_path} & archived {snap} "
        f"(scanned={total_scanned}, total={len(exhibitors)}, bicycle={bike_cnt}, micromobility={mm_cnt}, news={len(news_items)})"
    )
    return payload


def main() -> None:
    ap = argparse.ArgumentParser(description="CES 2027 Bicycle vs Micro-mobility exhibitor & news collector")
    ap.add_argument("--docs-dir", type=Path, default=Path("docs"))
    run_ces_mobility(ap.parse_args().docs_dir)


if __name__ == "__main__":
    main()
