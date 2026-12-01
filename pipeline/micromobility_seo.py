"""Daily Global Micro-mobility SEO Keyword Trends & Media Intelligence Collector.

Collects daily localized micro-mobility SEO & search interest signals across 9 markets
(DE, GB, FR, NL, US, CA, TW, JP, AU) and 10 micro-mobility categories:
  micromobility, escooter, ebike_mm, emoped, shared_mm, euc_pev, eskate,
  ecargo_mm, battery_swap, mm_policy.

Data sources (100% live, zero paid API keys):
  1. Google Autocomplete / Suggest API (localized by country `gl` & language `hl`)
  2. Google News localized RSS (`when:30d`, `gl`, `hl`, `ceid`)
  3. Wikimedia Pageviews REST API (30-day daily real-user lookup counts)
  4. 8 dedicated Micro-mobility Media & Community sources:
     - Micromobility Industries (micromobility.io & /regions/asia)
     - Rider Guide (riderguide.com)
     - ERideHero (eridehero.com)
     - Zag Daily (zagdaily.com)
     - Fluctuo Blog (blog.fluctuo.com)
     - Electroheads (electroheads.com)
     - Reddit (r/ElectricScooters, r/micromobility, r/ElectricUnicycle, r/onewheel)
     - Mobile01 (Taiwan micro-mobility / e-scooter / e-bike forum)

Outputs docs/data/micromobility_seo_trends.json and archives permanent dated
snapshots under docs/data/archive/micromobility_seo/YYYY-MM-DD.json.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import email.utils
import html
import json
import math
import re
import time
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

from pipeline.seo_trends import (
    CST,
    SEO_COUNTRIES,
    SEO_REGIONS,
    USER_AGENT,
    _fetch_gnews_30d_hist,
    _fetch_google_suggest,
    _fetch_wikimedia_30d,
    _lang_bucket,
    build_daily_analysis_and_forecast,
    compute_row_forecast,
)
from pipeline.mm_relevance import is_relevant_mm_item
from pipeline.translator import ZhTranslator

WEB_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, text/html, */*",
}

MICROMOBILITY_CATEGORIES: list[dict[str, Any]] = [
    {
        "id": "micromobility",
        "name_zh": "微型移動（綜合）",
        "short_zh": "微型移動",
        "icon": "🛴",
        "color": "#0e7490",
        "queries": {
            "en": "micromobility",
            "de": "Mikromobilität",
            "fr": "micromobilité",
            "nl": "micromobiliteit",
            "ja": "マイクロモビリティ",
            "zh": "微型移動",
        },
        "news_queries": {
            "en": "(micromobility OR micro-mobility OR \"urban mobility\") (scooter OR e-bike OR fleet OR market)",
            "de": "(Mikromobilität OR \"Micro-Mobility\" OR E-Scooter Sharing)",
            "fr": "(micromobilité OR \"mobilité douce\" OR trottinette électrique)",
            "nl": "(micromobiliteit OR deelscooter OR \"elektrische step\")",
            "ja": "(マイクロモビリティ OR 特定小型原付 OR 電動キックボード)",
            "zh": "(微型移動 OR 微型電動二輪車 OR 電動滑板車)",
        },
        "wiki": {
            "en": "Micromobility",
            "de": "Mikromobilität",
            "fr": "Micromobilité",
            "nl": "Micromobiliteit",
            "ja": "マイクロモビリティ",
            "zh": "微移動",
        },
    },
    {
        "id": "escooter",
        "name_zh": "電動滑板車 (E-Scooter)",
        "short_zh": "電動滑板車",
        "icon": "⚡",
        "color": "#c84b28",
        "queries": {
            "en": "electric scooter",
            "de": "E-Scooter",
            "fr": "trottinette électrique",
            "nl": "elektrische step",
            "ja": "電動キックボード",
            "zh": "電動滑板車",
        },
        "news_queries": {
            "en": '("electric scooter" OR "e-scooter" OR Segway OR Ninebot OR Niu OR Apollo)',
            "de": '("E-Scooter" OR "Elektro-Tretroller" OR Ninebot OR Segway)',
            "fr": '("trottinette électrique" OR Ninebot OR Segway)',
            "nl": '("elektrische step" OR "e-step")',
            "ja": "(電動キックボード OR LUUP OR Segway)",
            "zh": "(電動滑板車 OR Ninebot OR Segway)",
        },
        "wiki": {
            "en": "Electric_kick_scooter",
            "de": "E-Tretroller",
            "fr": "Trottinette_électrique",
            "nl": "Elektrische_step",
            "ja": "電動キックスケーター",
            "zh": "電動滑板車",
        },
    },
    {
        "id": "ebike_mm",
        "name_zh": "都會電輔車 (Urban E-Bike)",
        "short_zh": "都會電輔車",
        "icon": "🚲",
        "color": "#1d634f",
        "queries": {
            "en": "commuter e-bike",
            "de": "City E-Bike",
            "fr": "vélo électrique urbain",
            "nl": "elektrische stadsfiets",
            "ja": "電動アシスト自転車 通勤",
            "zh": "電輔車",
        },
        "news_queries": {
            "en": '("commuter e-bike" OR "folding e-bike" OR "urban e-bike" OR Aventon OR Lectric OR Rad Power)',
            "de": '("City E-Bike" OR "Urban E-Bike" OR VanMoof OR Cowboy)',
            "fr": '("vélo électrique" urbain OR Cowboy OR Angell)',
            "nl": '("elektrische stadsfiets" OR VanMoof OR Cowboy OR fatbike)',
            "ja": "(電動アシスト自転車 通勤 OR e-bike 街乗り)",
            "zh": "(電輔車 OR 摺疊電動自行車 OR 通勤電輔車)",
        },
        "wiki": {
            "en": "Electric_bicycle",
            "de": "E-Bike",
            "fr": "Vélo_à_assistance_électrique",
            "nl": "Elektrische_fiets",
            "ja": "電動アシスト自転車",
            "zh": "電動自行車",
        },
    },
    {
        "id": "emoped",
        "name_zh": "輕型電動機車／電輕摩 (E-Moped)",
        "short_zh": "輕型電摩",
        "icon": "🛵",
        "color": "#2b5b84",
        "queries": {
            "en": "electric moped",
            "de": "Elektroroller",
            "fr": "scooter électrique",
            "nl": "elektrische scooter",
            "ja": "電動バイク",
            "zh": "微型電動二輪車",
        },
        "news_queries": {
            "en": '("electric moped" OR "e-moped" OR "light electric vehicle" OR Gogoro OR NIU OR Ather)',
            "de": "(Elektroroller OR E-Roller OR Leichtkraftroller)",
            "fr": '("scooter électrique" OR "moto électrique" urbain)',
            "nl": '("elektrische scooter" OR snorfiets elektrisch)',
            "ja": "(電動バイク OR 電動スクーター OR 原付一種 電動)",
            "zh": "(微型電動二輪車 OR 輕型電動機車 OR 綠牌電動車)",
        },
        "wiki": {
            "en": "Electric_motorcycles_and_scooters",
            "de": "Elektroroller",
            "fr": "Scooter_électrique",
            "nl": "Elektrische_scooter",
            "ja": "電動オートバイ",
            "zh": "電動機車",
        },
    },
    {
        "id": "shared_mm",
        "name_zh": "共享微型移動 (Shared Fleet)",
        "short_zh": "共享運具",
        "icon": "📱",
        "color": "#b87a1e",
        "queries": {
            "en": "Lime scooter",
            "de": "E-Scooter mieten",
            "fr": "trottinette libre-service",
            "nl": "deelscooter",
            "ja": "LUUP 電動キックボード",
            "zh": "共享電動車",
        },
        "news_queries": {
            "en": '(Lime OR Voi OR Dott OR Tier OR Bird) (scooter OR e-bike OR micromobility OR fleet)',
            "de": "(Lime OR Voi OR Dott OR Bolt) (E-Scooter OR Sharing)",
            "fr": "(Lime OR Dott OR Voi OR Vélib) (trottinette OR vélo partagé)",
            "nl": "(Check OR Felyx OR Lime OR Dott) (deelscooter OR deelfiets)",
            "ja": "(LUUP OR Hello Cycling OR Docomo Bike Share)",
            "zh": "(GoShare OR WeMo OR iRent OR YouBike 2.0E)",
        },
        "wiki": {
            "en": "Scooter-sharing_system",
            "de": "E-Scooter-Verleihsystem",
            "fr": "Trottinette_en_libre-service",
            "nl": "Deelfiets",
            "ja": "シェアサイクル",
            "zh": "公共自行車",
        },
    },
    {
        "id": "euc_pev",
        "name_zh": "電動獨輪車與 PEV (EUC / Onewheel)",
        "short_zh": "獨輪車/PEV",
        "icon": "🛞",
        "color": "#6e4b8a",
        "queries": {
            "en": "electric unicycle",
            "de": "elektrisches Einrad",
            "fr": "gyroroue",
            "nl": "elektrische eenwieler",
            "ja": "電動一輪車",
            "zh": "電動獨輪車",
        },
        "news_queries": {
            "en": '("electric unicycle" OR Onewheel OR InMotion OR LeaperKim OR Begode OR Kingsong)',
            "de": "(Einrad elektrisch OR Onewheel OR Monowheel)",
            "fr": "(gyroroue OR Onewheel OR InMotion)",
            "nl": "(elektrische eenwieler OR Onewheel)",
            "ja": "(電動一輪車 OR Onewheel)",
            "zh": "(電動獨輪車 OR 平衡車 OR Onewheel)",
        },
        "wiki": {
            "en": "Electric_unicycle",
            "de": "Elektrisches_Einrad",
            "fr": "Gyroroue",
            "nl": "Zelfbalancerende_eenwieler",
            "ja": "電動一輪車",
            "zh": "電動獨輪車",
        },
    },
    {
        "id": "eskate",
        "name_zh": "電動滑板 (E-Skateboard)",
        "short_zh": "電動滑板",
        "icon": "🛹",
        "color": "#4c6a5a",
        "queries": {
            "en": "electric skateboard",
            "de": "E-Skateboard",
            "fr": "skateboard électrique",
            "nl": "elektrisch skateboard",
            "ja": "電動スケートボード",
            "zh": "電動滑板",
        },
        "news_queries": {
            "en": '("electric skateboard" OR "e-skateboard" OR Meepo OR Exway OR Backfire OR Evolve)',
            "de": '("E-Skateboard" OR "Elektro Skateboard")',
            "fr": '("skateboard électrique" OR "longboard électrique")',
            "nl": '("elektrisch skateboard" OR "e-skateboard")',
            "ja": "(電動スケートボード OR 電動スケボー)",
            "zh": "(電動滑板 OR 電動長板)",
        },
        "wiki": {
            "en": "Electric_skateboard",
            "de": "Elektro-Skateboard",
            "fr": "Skateboard_électrique",
            "nl": "Skateboard",
            "ja": "スケートボード",
            "zh": "滑板",
        },
    },
    {
        "id": "ecargo_mm",
        "name_zh": "最後一哩電動載貨 (E-Cargo / Delivery)",
        "short_zh": "最後一哩載貨",
        "icon": "📦",
        "color": "#8c5a3c",
        "queries": {
            "en": "electric cargo bike",
            "de": "E-Lastenrad",
            "fr": "vélo cargo électrique",
            "nl": "elektrische bakfiets",
            "ja": "電動カーゴバイク",
            "zh": "電動載貨車",
        },
        "news_queries": {
            "en": '("electric cargo bike" OR "e-cargo" OR "last-mile delivery" micromobility)',
            "de": '("E-Lastenrad" OR "Elektro-Lastenrad" OR Letzte Meile)',
            "fr": '("vélo cargo électrique" OR cyclologistique)',
            "nl": '("elektrische bakfiets" OR stadslogistiek fiets)',
            "ja": "(電動カーゴバイク OR ラストワンマイル モビリティ)",
            "zh": "(電動貨運自行車 OR 最後一哩 電動車 OR 電動三輪車)",
        },
        "wiki": {
            "en": "Cargo_bike",
            "de": "Lastenfahrrad",
            "fr": "Vélo_cargo",
            "nl": "Bakfiets",
            "ja": "カーゴバイク",
            "zh": "載貨自行車",
        },
    },
    {
        "id": "battery_swap",
        "name_zh": "換電與充電基建 (Battery Swap)",
        "short_zh": "換電與電池",
        "icon": "🔋",
        "color": "#b42318",
        "queries": {
            "en": "e-scooter battery",
            "de": "E-Scooter Akku",
            "fr": "batterie trottinette électrique",
            "nl": "e-bike accu",
            "ja": "電動バイク バッテリー交換",
            "zh": "電動車 換電",
        },
        "news_queries": {
            "en": '("battery swapping" OR "swappable battery" OR "UL 2849" OR "lithium battery") (e-bike OR scooter OR micromobility)',
            "de": "(Wechselakku OR Akkutausch OR Akku Brand) (E-Bike OR E-Scooter)",
            "fr": "(batterie amovible OR échange batterie) (scooter OR vélo électrique)",
            "nl": "(accu brand OR verwisselbare accu) (e-bike OR scooter)",
            "ja": "(バッテリー交換 OR ガチャコ OR 電動バイク 充電)",
            "zh": "(換電站 OR Gogoro 電池 OR 電動滑板車 電池安全)",
        },
        "wiki": {
            "en": "Battery_swapping",
            "de": "Lithium-Ionen-Akkumulator",
            "fr": "Accumulateur_lithium-ion",
            "nl": "Lithium-ion-accu",
            "ja": "リチウムイオン二次電池",
            "zh": "電池交換站",
        },
    },
    {
        "id": "mm_policy",
        "name_zh": "法規路權與安全 (Policy & Safety)",
        "short_zh": "法規與安全",
        "icon": "⚖️",
        "color": "#56544d",
        "queries": {
            "en": "e-scooter law",
            "de": "E-Scooter Gesetz",
            "fr": "réglementation trottinette",
            "nl": "elektrische step regels",
            "ja": "特定小型原付 ルール",
            "zh": "電動滑板車 法規",
        },
        "news_queries": {
            "en": '("e-scooter" OR "e-bike" OR micromobility) (law OR ban OR regulation OR helmet OR speed limit)',
            "de": "(E-Scooter OR E-Bike) (Gesetz OR Pflicht OR Verbot OR Regelung)",
            "fr": "(trottinette électrique OR vélo électrique) (loi OR interdiction OR réglementation)",
            "nl": "(elektrische step OR fatbike) (regels OR wet OR verbod OR helmplicht)",
            "ja": "(特定小型原付 OR 電動キックボード) (規制 OR 法改正 OR 違反)",
            "zh": "(電動滑板車 法規 OR 微型電動二輪車 掛牌 OR 電輔車 規範)",
        },
        "wiki": {
            "en": "Electric_bicycle_laws",
            "de": "Elektrokleinstfahrzeuge-Verordnung",
            "fr": "Engin_de_déplacement_personnel",
            "nl": "Bijzondere_bromfiets",
            "ja": "特定小型原動機付自転車",
            "zh": "電動自行車",
        },
    },
]

MICROMOBILITY_MEDIA_SOURCES: list[dict[str, Any]] = [
    {
        "id": "micromobility_io",
        "name": "Micromobility Industries",
        "url": "https://micromobility.io/regions/asia",
        "home_url": "https://micromobility.io/",
        "feed_urls": [
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote("site:micromobility.io/news when:60d")
            + "&hl=en-US&gl=US&ceid=US:en",
        ],
        "min_title_words": 4,
        "lang": "en",
        "region_tag": "global",
        "focus": "全球與亞洲微型移動產業峰會、投資與生態系地圖",
    },
    {
        "id": "riderguide",
        "name": "Rider Guide",
        "url": "https://riderguide.com/",
        "feed_urls": ["https://riderguide.com/feed/"],
        "lang": "en",
        "region_tag": "americas",
        "focus": "北美電動滑板車實測數據、續航與煞車評鑑權威",
    },
    {
        "id": "eridehero",
        "name": "ERideHero",
        "url": "https://eridehero.com/",
        "feed_urls": ["https://eridehero.com/feed/"],
        "lang": "en",
        "region_tag": "americas",
        "focus": "電動滑板車、電輔車與 PEV 實測排名與採購指南",
    },
    {
        "id": "zagdaily",
        "name": "Zag Daily",
        "url": "https://zagdaily.com/",
        "feed_urls": ["https://zagdaily.com/feed/"],
        "lang": "en",
        "region_tag": "europe",
        "focus": "歐洲微型移動商業動態、共享運具營運與政策追蹤",
    },
    {
        "id": "fluctuo",
        "name": "Fluctuo Blog",
        "url": "https://blog.fluctuo.com/",
        "feed_urls": ["https://blog.fluctuo.com/rss/"],
        "max_age_days": 730,
        "lang": "en",
        "region_tag": "europe",
        "focus": "歐洲共享微型移動車隊數據、騎乘率與城市標案分析",
    },
    {
        "id": "electroheads",
        "name": "Electroheads",
        "url": "https://electroheads.com/",
        "feed_urls": [
            "https://electroheads.com/blogs/news.atom",
            "https://electroheads.com/blogs/e-scooter-reviews.atom",
            "https://electroheads.com/blogs/e-bike-reviews.atom",
        ],
        "lang": "en",
        "region_tag": "europe",
        "focus": "英國電動滑板車、電輔車與輕型電動載具深度評測",
    },
    {
        "id": "reddit_mm",
        "name": "Reddit 微型移動社群",
        "url": "https://www.reddit.com/r/ElectricScooters/",
        "feed_urls": [
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote(f"site:reddit.com/r/{sub} when:30d")
            + "&hl=en-US&gl=US&ceid=US:en"
            for sub in ("ElectricScooters", "ElectricUnicycle", "onewheel", "ebikes")
        ],
        "per_feed_limit": 3,
        "lang": "en",
        "region_tag": "global",
        "focus": "r/ElectricScooters・r/ElectricUnicycle・r/onewheel・r/ebikes 實戰口碑",
    },
    {
        "id": "mobile01_mm",
        "name": "Mobile01 行動載具討論",
        "url": "https://www.mobile01.com/",
        "feed_urls": [
            "https://news.google.com/rss/search?q="
            + urllib.parse.quote(f"site:mobile01.com {kw}")
            + "&hl=zh-TW&gl=TW&ceid=TW:zh-Hant"
            for kw in ("電動滑板車 when:365d", "微型電動二輪車 when:365d", "電輔車 when:365d", "Gogoro when:60d", "電動機車 when:60d")
        ],
        "per_feed_limit": 4,
        "require_title_re": r"電動|電輔|滑板車|微型|Gogoro|換電|eReady|EV|獨輪|平衡車|電池|二輪",
        "lang": "zh-TW",
        "region_tag": "apac",
        "focus": "台灣 Mobile01 電動滑板車、微電車、電輔車與行動載具熱議",
    },
]

_CAT_MATCHERS: list[tuple[str, re.Pattern[str]]] = [
    ("battery_swap", re.compile(r"\b(battery\s+swap|battery\s+swapping|swappable\s+batter|ul\s*2849|charging\s+cabinet)\b|換電站|換電網路|電池交換", re.I)),
    ("escooter", re.compile(r"\b(e-?scooters?|electric\s+scooters?|kick\s+scooter|ninebot|segway|gotrax|apollo|kaabo|nami|dualtron|trottinette)\b|電動滑板車|滑板車", re.I)),
    ("shared_mm", re.compile(r"\b(shared|fleet|lime|voi|dott|tier|bird|bolt|felyx|luup|bike-?share|scooter-?share|tender|ridership|goshare|wemo)\b|共享|租借", re.I)),
    ("emoped", re.compile(r"\b(moped|e-?moped|vespa|gogoro|ather|niu|lev|light\s+electric\s+vehicle|motorcycle|scooter\s+electric)\b|微型電動二輪車|微電車|電動機車|輕型電摩", re.I)),
    ("euc_pev", re.compile(r"\b(unicycle|euc|onewheel|inmotion|begode|leaperkim|kingsong|gyroroue|pev)\b|獨輪車|平衡車", re.I)),
    ("eskate", re.compile(r"\b(e-?skateboard|electric\s+skateboard|longboard|meepo|exway|backfire|evolve)\b|電動滑板", re.I)),
    ("ecargo_mm", re.compile(r"\b(cargo|last[- ]mile|delivery|bakfiets|lastenrad|logistics)\b|載貨|貨運|最後一哩", re.I)),
    ("battery_swap", re.compile(r"\b(battery|batteries|swap|swapping|charging|fire|lithium|charger)\b|換電|電池|充電", re.I)),
    ("mm_policy", re.compile(r"\b(law|laws|legal|ban|banned|regulation|policy|helmet|speed\s+limit|safety|permit|rule)\b|法規|掛牌|路權|安全|規範", re.I)),
    ("ebike_mm", re.compile(r"\b(e-?bikes?|electric\s+bikes?|pedelec|folding\s+e-?bike|commuter\s+bike|aventon|lectric|rad\s+power|vanmoof|cowboy|tenways)\b|電輔車|電動自行車|電動輔助自行車", re.I)),
]


def _classify_mm_category(text: str) -> str:
    for cid, pat in _CAT_MATCHERS:
        if pat.search(text):
            return cid
    return "micromobility"


def _parse_iso_pub(raw: str) -> str:
    if not raw:
        return ""
    raw = raw.strip()
    try:
        dt = email.utils.parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(CST).strftime("%Y-%m-%d")
    except Exception:
        m = re.search(r"(\d{4}-\d{2}-\d{2})", raw)
        return m.group(1) if m else ""


def _parse_media_feed(url: str, source: dict[str, Any], limit: int = 10) -> list[dict[str, Any]]:
    resp = requests.get(url, headers=WEB_HEADERS, timeout=14)
    resp.raise_for_status()
    root = ET.fromstring(resp.content)
    atom_ns = "{http://www.w3.org/2005/Atom}"
    nodes = root.findall(".//item") + root.findall(f".//{atom_ns}entry")
    out: list[dict[str, Any]] = []
    is_gnews = "news.google.com" in url
    for node in nodes[: limit * 4]:
        if len(out) >= limit:
            break
        raw_title = (node.findtext("title") or node.findtext(f"{atom_ns}title") or "").strip()
        title = html.unescape(re.sub(r"\s+", " ", raw_title))
        if is_gnews:
            title = re.sub(r"\s+[-–|]\s+[^-–|]{2,42}$", "", title).strip()
        link = (node.findtext("link") or "").strip()
        if not link:
            l_el = node.find(f"{atom_ns}link")
            if l_el is not None:
                link = (l_el.attrib.get("href") or "").strip()
        pub_raw = (
            node.findtext("pubDate")
            or node.findtext(f"{atom_ns}published")
            or node.findtext(f"{atom_ns}updated")
            or ""
        )
        summary_raw = (
            node.findtext("description")
            or node.findtext(f"{atom_ns}summary")
            or ""
        )
        summary = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", summary_raw))).strip()[:180]
        if not title or not link:
            continue
        pub_date = _parse_iso_pub(pub_raw)
        if not is_relevant_mm_item(
            title,
            summary,
            date_str=pub_date,
            min_title_words=int(source.get("min_title_words", 0)),
            max_age_days=source.get("max_age_days", 365),
        ):
            continue
        if source.get("require_title_re") and not re.search(source["require_title_re"], title, re.I):
            continue
        cat_id = _classify_mm_category(f"{title} {summary}")
        out.append(
            {
                "source_id": source["id"],
                "source_name": source["name"],
                "source_url": source["url"],
                "source_lang": source["lang"],
                "region_tag": source["region_tag"],
                "title": title,
                "url": link,
                "date": pub_date,
                "summary": summary,
                "category_id": cat_id,
            }
        )
    return out


def fetch_micromobility_media_pulse(max_per_source: int = 8) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Crawl all 8 Micro-mobility media & community sources in parallel."""

    def _one(src: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        t0 = time.time()
        merged: dict[str, dict[str, Any]] = {}
        err_msg = None
        for f_url in src["feed_urls"]:
            try:
                for it in _parse_media_feed(f_url, src, limit=int(src.get("per_feed_limit", max_per_source))):
                    key = it["url"].rstrip("/")
                    if key not in merged:
                        merged[key] = it
            except Exception as exc:
                err_msg = f"{type(exc).__name__}: {exc}"
        items = sorted(merged.values(), key=lambda x: x.get("date") or "", reverse=True)[:max_per_source]
        status = "ok" if items or err_msg is None else "error"
        stat = {
            "id": src["id"],
            "name": src["name"],
            "url": src["url"],
            "focus": src["focus"],
            "region_tag": src["region_tag"],
            "lang": src["lang"],
            "status": status,
            "error": err_msg if status == "error" else None,
            "item_count": len(items),
            "elapsed_sec": round(time.time() - t0, 2),
        }
        return stat, items

    stats: list[dict[str, Any]] = []
    all_items: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        for stat, items in pool.map(_one, MICROMOBILITY_MEDIA_SOURCES):
            stats.append(stat)
            all_items.extend(items)

    all_items.sort(key=lambda x: x.get("date") or "", reverse=True)
    return stats, all_items


def run_micromobility_seo_trends(docs_dir: Path) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    now_cst = now_utc.astimezone(CST)
    date_str = now_cst.strftime("%Y-%m-%d")

    end_date = now_cst.date()
    date_keys = [(end_date - timedelta(days=29 - i)).isoformat() for i in range(30)]
    wiki_start = (end_date - timedelta(days=30)).strftime("%Y%m%d")
    wiki_end = end_date.strftime("%Y%m%d")

    out_path = docs_dir / "data" / "micromobility_seo_trends.json"

    # Load previous day's keywords per (iso2, cat_id) to tag newly appearing hot search queries as `is_new`
    prev_kw_map: dict[str, set[str]] = {}
    prev_date: str | None = None
    if out_path.exists():
        try:
            prev_doc = json.loads(out_path.read_text(encoding="utf-8"))
            prev_date = prev_doc.get("date") if prev_doc.get("date") != date_str else prev_doc.get("compared_with_date")
            for r in prev_doc.get("rows") or []:
                k = f"{r.get('country_iso2')}:{r.get('category_id')}"
                prev_kw_map[k] = {str(kw.get("query") or "").lower() for kw in (r.get("top_keywords") or [])}
        except Exception:
            pass

    print(
        f"[micromobility-seo] Collecting 7d & 30d Micro-mobility SEO trends for "
        f"{len(SEO_COUNTRIES)} markets x {len(MICROMOBILITY_CATEGORIES)} categories + {len(MICROMOBILITY_MEDIA_SOURCES)} media/community sources..."
    )

    # 1. Wikimedia 30d real-user views in parallel
    wiki_tasks: dict[tuple[str, str], str] = {}
    for c in SEO_COUNTRIES:
        wl = c["wiki_lang"]
        for cat in MICROMOBILITY_CATEGORIES:
            art = cat["wiki"].get(wl)
            if art:
                wiki_tasks[(wl, cat["id"])] = art

    wiki_results: dict[tuple[str, str], list[int]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
        futs = {
            pool.submit(_fetch_wikimedia_30d, wl, art, wiki_start, wiki_end, date_keys): (wl, cid)
            for (wl, cid), art in wiki_tasks.items()
        }
        for fut in concurrent.futures.as_completed(futs):
            wiki_results[futs[fut]] = fut.result()

    # 2. Google Suggest + Google News 30d histograms across all 90 (country, category) pairs
    pair_jobs = [(c, cat) for c in SEO_COUNTRIES for cat in MICROMOBILITY_CATEGORIES]

    def _collect_pair(pair: tuple[dict[str, str], dict[str, Any]]) -> dict[str, Any]:
        c, cat = pair
        lb = _lang_bucket(c["hl"])
        seed_q = cat["queries"][lb]
        news_q = cat["news_queries"][lb]
        suggestions = _fetch_google_suggest(c, seed_q)
        gnews = _fetch_gnews_30d_hist(c, news_q, date_keys)
        return {
            "iso2": c["iso2"],
            "cat_id": cat["id"],
            "seed_query": seed_q,
            "suggestions": suggestions,
            "gnews_daily": gnews["daily"],
            "gnews_status": gnews["status"],
        }

    pair_data: dict[tuple[str, str], dict[str, Any]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=14) as pool:
        for res in pool.map(_collect_pair, pair_jobs):
            pair_data[(res["iso2"], res["cat_id"])] = res

    # 3. Crawl the 8 Micro-mobility media & community sources
    media_stats, media_items = fetch_micromobility_media_pulse(max_per_source=8)
    cat_media_counts: dict[str, int] = {}
    for mi in media_items:
        cat_media_counts[mi["category_id"]] = cat_media_counts.get(mi["category_id"], 0) + 1

    # 4. Batch-translate non-Chinese Google Suggest keywords + English media headlines into Traditional Chinese
    translator = ZhTranslator(docs_dir / "data" / "translation_cache.json")
    by_lang_texts: dict[str, list[str]] = {"en": [], "de": [], "fr": [], "nl": [], "ja": []}
    for c in SEO_COUNTRIES:
        lb = _lang_bucket(c["hl"])
        if lb == "zh":
            continue
        for cat in MICROMOBILITY_CATEGORIES:
            for s in pair_data[(c["iso2"], cat["id"])]["suggestions"][:6]:
                by_lang_texts.setdefault(lb, []).append(s)
    for mi in media_items:
        if mi["source_lang"] != "zh-TW":
            by_lang_texts.setdefault("en", []).append(mi["title"])

    tr_maps: dict[str, dict[str, str]] = {}
    for lb, texts in by_lang_texts.items():
        if texts:
            tr_maps[lb] = translator.translate_batch(texts, src_lang=lb)
    translator.save()

    for mi in media_items:
        if mi["source_lang"] == "zh-TW":
            mi["title_zh"] = mi["title"]
        else:
            mi["title_zh"] = tr_maps.get("en", {}).get(mi["title"]) or mi["title"]

    # 5. Build unified 7d & 30d metrics + damped-trend forecasts per (country, category)
    raw_entries: list[dict[str, Any]] = []
    for c in SEO_COUNTRIES:
        wl = c["wiki_lang"]
        lb = _lang_bucket(c["hl"])
        for cat in MICROMOBILITY_CATEGORIES:
            pd = pair_data[(c["iso2"], cat["id"])]
            wiki_d = wiki_results.get((wl, cat["id"]), [0] * 30)
            news_d = pd["gnews_daily"]

            w_eff = wiki_d[:-1] if (len(wiki_d) == 30 and wiki_d[-1] == 0 and sum(wiki_d[:-1]) > 0) else wiki_d
            wiki_7d = sum(w_eff[-7:])
            wiki_prev_7d = sum(w_eff[-14:-7])
            wiki_30d = sum(w_eff)

            news_7d = sum(news_d[-7:])
            news_prev_7d = sum(news_d[-14:-7])
            news_30d = sum(news_d)

            w_max = max(max(wiki_d), 1)
            n_max = max(max(news_d), 1)
            daily_30d: list[int] = []
            for i in range(30):
                w_norm = (wiki_d[i] / w_max) * 65.0 if sum(wiki_d) > 0 else 0.0
                n_norm = (news_d[i] / n_max) * (35.0 if sum(wiki_d) > 0 else 100.0)
                daily_30d.append(round(w_norm + n_norm))

            if wiki_prev_7d >= 100 and news_prev_7d >= 3:
                w_wow = ((wiki_7d - wiki_prev_7d) / wiki_prev_7d) * 100.0
                n_wow = ((news_7d - news_prev_7d) / news_prev_7d) * 100.0
                wow_pct = round(0.65 * w_wow + 0.35 * max(-60.0, min(120.0, n_wow)), 1)
            elif wiki_prev_7d >= 50:
                wow_pct = round(((wiki_7d - wiki_prev_7d) / wiki_prev_7d) * 100.0, 1)
            elif news_prev_7d >= 1:
                wow_pct = round(max(-75.0, min(180.0, ((news_7d - news_prev_7d) / news_prev_7d) * 100.0)), 1)
            else:
                wow_pct = 0.0

            wiki_weekly_avg = wiki_30d / (len(w_eff) / 7.0) if w_eff else 0.0
            news_weekly_avg = news_30d / (30.0 / 7.0)
            if wiki_weekly_avg >= 100 and news_weekly_avg >= 3:
                w_m = ((wiki_7d - wiki_weekly_avg) / wiki_weekly_avg) * 100.0
                n_m = ((news_7d - news_weekly_avg) / news_weekly_avg) * 100.0
                mom_7v30 = round(0.65 * w_m + 0.35 * max(-60.0, min(120.0, n_m)), 1)
            elif wiki_weekly_avg >= 50:
                mom_7v30 = round(((wiki_7d - wiki_weekly_avg) / wiki_weekly_avg) * 100.0, 1)
            elif news_weekly_avg >= 0.5:
                mom_7v30 = round(max(-75.0, min(180.0, ((news_7d - news_weekly_avg) / news_weekly_avg) * 100.0)), 1)
            else:
                mom_7v30 = 0.0

            media_bonus = min(cat_media_counts.get(cat["id"], 0) * 0.65, 6.0)
            raw_7d = math.log1p(wiki_7d) * 6.2 + news_7d * 1.45 + len(pd["suggestions"]) * 1.2 + media_bonus
            raw_30d = math.log1p(wiki_30d / 4.286) * 6.2 + (news_30d / 4.286) * 1.45 + len(pd["suggestions"]) * 1.2 + media_bonus * 0.6

            key_id = f"{c['iso2']}:{cat['id']}"
            prev_set = prev_kw_map.get(key_id, set())
            kw_objs = []
            for s in pd["suggestions"][:6]:
                zh = s if lb == "zh" else (tr_maps.get(lb, {}).get(s) or s)
                kw_objs.append(
                    {
                        "query": s,
                        "query_zh": zh,
                        "is_new": bool(prev_set and s.lower() not in prev_set),
                    }
                )

            raw_entries.append(
                {
                    "country_iso2": c["iso2"],
                    "country_zh": c["name_zh"],
                    "region": c["region"],
                    "lang_label": c["lang_label"],
                    "category_id": cat["id"],
                    "category_zh": cat["name_zh"],
                    "category_short": cat["short_zh"],
                    "seed_query": pd["seed_query"],
                    "raw_7d": raw_7d,
                    "raw_30d": raw_30d,
                    "wiki_7d": wiki_7d,
                    "wiki_30d": wiki_30d,
                    "news_7d": news_7d,
                    "news_30d": news_30d,
                    "media_mentions": cat_media_counts.get(cat["id"], 0),
                    "wow_pct": wow_pct,
                    "momentum_7v30_pct": mom_7v30,
                    "daily_30d": daily_30d,
                    "top_keywords": kw_objs,
                    "new_keywords_count": sum(1 for k in kw_objs if k["is_new"]),
                }
            )

    max_raw = max((max(r["raw_7d"], r["raw_30d"]) for r in raw_entries), default=1.0)
    min_raw = min((min(r["raw_7d"], r["raw_30d"]) for r in raw_entries), default=0.0)
    span = max(max_raw - min_raw, 1.0)

    rows: list[dict[str, Any]] = []
    for r in raw_entries:
        s7 = round(18 + ((r["raw_7d"] - min_raw) / span) * 82, 1)
        s30 = round(18 + ((r["raw_30d"] - min_raw) / span) * 82, 1)
        r["score_7d"] = min(100.0, max(12.0, s7))
        r["score_30d"] = min(100.0, max(12.0, s30))
        r.pop("raw_7d", None)
        r.pop("raw_30d", None)
        r["forecast"] = compute_row_forecast(r)
        rows.append(r)

    daily_brief = build_daily_analysis_and_forecast(rows, date_str)
    ok_news = sum(1 for v in pair_data.values() if v["gnews_status"] == "ok")
    ok_media = sum(1 for s in media_stats if s["status"] == "ok")
    total_kws = sum(len(r["top_keywords"]) for r in rows)

    payload = {
        "schema_version": "1.0",
        "domain": "micromobility",
        "date": date_str,
        "compared_with_date": prev_date,
        "generated_at_utc": now_utc.isoformat(),
        "generated_at_cst": now_cst.strftime("%Y-%m-%d %H:%M CST"),
        "window_7d": f"{date_keys[-7]} ～ {date_keys[-1]}",
        "window_30d": f"{date_keys[0]} ～ {date_keys[-1]}",
        "date_keys_30d": date_keys,
        "daily_brief": daily_brief,
        "meta": {
            "schedule_zh": "每日 07:00 CST 自動撈取更新",
            "pairs_count": len(rows),
            "gnews_ok_pairs": ok_news,
            "total_hot_keywords": total_kws,
            "media_sources_ok": ok_media,
            "media_sources_total": len(media_stats),
            "media_items_count": len(media_items),
            "methodology_zh": (
                "結合四大每日即時微型移動公開訊號計算 9 大市場 × 10 大微型移動類別 SEO 熱度與流量預測："
                "（1）Google Autocomplete 在地化即時熱搜長尾詞（按國家 gl 與語系 hl 擷取）；"
                "（2）Google News 區域在地化 7 日與 30 日新聞搜尋聲量；"
                "（3）Wikimedia 多語系近 30 日每日真實用戶查詢量；"
                "（4）八大微型移動專責媒體與社群脈動（Micromobility Industries／亞洲區、Rider Guide、ERideHero、Zag Daily、Fluctuo、Electroheads、Reddit 與 Mobile01）。"
                "「未來 7 日／30 日流量預測」採用 14 日／29 日加權阻尼線性趨勢（φ=0.85）結合週動能均值回歸推估。"
            ),
        },
        "regions": SEO_REGIONS,
        "countries": SEO_COUNTRIES,
        "categories": [
            {k: v for k, v in c.items() if k in ("id", "name_zh", "short_zh", "icon", "color")}
            for c in MICROMOBILITY_CATEGORIES
        ],
        "media_sources": media_stats,
        "media_pulse": media_items[:60],
        "rows": rows,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Permanently archive dated Micro-mobility SEO snapshot and refresh unified history index
    from pipeline.history_index import rebuild_history_index, save_micromobility_seo_snapshot

    snap_path = save_micromobility_seo_snapshot(docs_dir, payload, date_str=date_str)
    rebuild_history_index(docs_dir)

    print(
        f"[micromobility-seo] Wrote {out_path} & archived {snap_path} "
        f"({len(rows)} rows, {total_kws} live keywords, gnews ok={ok_news}/{len(rows)}, "
        f"media ok={ok_media}/{len(media_stats)}, pulse={len(media_items)} items)"
    )
    return payload


def main() -> None:
    ap = argparse.ArgumentParser(description="Daily Micro-mobility SEO keyword trends & media pulse collector")
    ap.add_argument("--docs-dir", type=Path, default=Path("docs"))
    args = ap.parse_args()
    run_micromobility_seo_trends(args.docs_dir)


if __name__ == "__main__":
    main()
