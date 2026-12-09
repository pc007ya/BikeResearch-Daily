"""Climate Warming x Ski Resorts vs Downhill MTB Keyword Ebb & Flow & Sensitivity Pipeline.

Tracks the structural shift from winter ski resorts to summer/green-season Downhill MTB
Bike Parks driven by climate warming across 6 major alpine/ski markets (US, CA, DE/Alps,
FR/Alps, JP, AU):
  1. Live 30-day Wikimedia real-user views + Google News 30d histograms + Google Autocomplete
     long-tail keywords for BOTH tracks:
       - Track A: Ski Resort / Skiing (滑雪場／滑雪)
       - Track B: Downhill MTB / Bike Park (下坡車／登山車公園)
  2. Live Ski-to-MTB & climate adaptation news wire + MTB Guides & Ride MTB articles
  3. Curated primary-source references (Birkie 2026: 1,600+ abandoned US ski resorts;
     MTB Guides 2026: Is Mountain Biking Replacing Skiing?)
  4. Asia (Japan) vs Europe/North America Bike Park Commercial Model & Benchmark Matrix

Outputs:
  * docs/data/climate_ski_mtb.json
"""

from __future__ import annotations

import argparse
import concurrent.futures
import html
import json
import math
import re
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import requests

from pipeline.micromobility_seo import WEB_HEADERS, _parse_iso_pub
from pipeline.seo_trends import (
    CST,
    _fetch_gnews_30d_hist,
    _fetch_google_suggest,
    _fetch_wikimedia_30d,
)
from pipeline.sources import SOURCES, fetch_source_feed
from pipeline.translator import ZhTranslator

CLIMATE_MARKETS: list[dict[str, Any]] = [
    {
        "iso2": "US",
        "name_zh": "美國（洛磯山／美東）",
        "short_zh": "美國",
        "region": "americas",
        "hl": "en",
        "gl": "US",
        "ceid": "US:en",
        "wiki_lang": "en",
        "ski_seed": "ski resort",
        "mtb_seed": "downhill mountain biking bike park",
        "ski_news_q": '("ski resort" OR "ski season") (snow OR warming OR climate OR closed)',
        "mtb_news_q": '("bike park" OR "downhill mountain biking" OR "ski resort") ("mountain bike" OR MTB)',
        "ski_wiki": "Ski_resort",
        "mtb_wiki": "Downhill_mountain_biking",
        "altitude_profile": "中低海拔美東雪場高風險（全美逾 1,600 座廢棄雪場）",
    },
    {
        "iso2": "CA",
        "name_zh": "加拿大（Whistler／BC）",
        "short_zh": "加拿大",
        "region": "americas",
        "hl": "en",
        "gl": "CA",
        "ceid": "CA:en",
        "wiki_lang": "en",
        "ski_seed": "ski resort canada",
        "mtb_seed": "whistler bike park downhill mtb",
        "ski_news_q": '("Whistler" OR "ski resort" Canada) (snow OR climate OR season)',
        "mtb_news_q": '("Whistler Bike Park" OR "bike park" OR "downhill MTB") Canada',
        "ski_wiki": "Skiing",
        "mtb_wiki": "Mountain_biking",
        "altitude_profile": "全球下坡聖地標竿（Whistler 夏季產值 $3,800 萬美元）",
    },
    {
        "iso2": "DE",
        "name_zh": "德語阿爾卑斯（德／奧／瑞）",
        "short_zh": "德奧瑞",
        "region": "europe",
        "hl": "de",
        "gl": "DE",
        "ceid": "DE:de",
        "wiki_lang": "de",
        "ski_seed": "skigebiet",
        "mtb_seed": "bikepark downhill mtb",
        "ski_news_q": "(Skigebiet OR Skitourismus) (Schneemangel OR Klimawandel OR Winter)",
        "mtb_news_q": "(Bikepark OR Downhill MTB) (Leogang OR Alpen OR Skigebiet)",
        "ski_wiki": "Skigebiet",
        "mtb_wiki": "Downhill",
        "altitude_profile": "Leogang UCI 世界盃標竿（年搭纜車 1.6 萬→27 萬人次）",
    },
    {
        "iso2": "FR",
        "name_zh": "法國阿爾卑斯（太陽門／Les Gets）",
        "short_zh": "法國",
        "region": "europe",
        "hl": "fr",
        "gl": "FR",
        "ceid": "FR:fr",
        "wiki_lang": "fr",
        "ski_seed": "station de ski",
        "mtb_seed": "bikepark vtt descente",
        "ski_news_q": '("station de ski" OR enneigement) (climat OR réchauffement OR fermeture)',
        "mtb_news_q": '("bike park" OR "VTT de descente" OR "Portes du Soleil") VTT',
        "ski_wiki": "Station_de_sports_d%27hiver",
        "mtb_wiki": "Descente_(cyclisme)",
        "altitude_profile": "太陽門跨區聯票 5 座園區 128km（日票 €36／季票 €394）",
    },
    {
        "iso2": "JP",
        "name_zh": "日本（長野富士見／白馬／北海道）",
        "short_zh": "日本",
        "region": "apac",
        "hl": "ja",
        "gl": "JP",
        "ceid": "JP:ja",
        "wiki_lang": "ja",
        "ski_seed": "スキー場",
        "mtb_seed": "マウンテンバイク ダウンヒル バイクパーク",
        "ski_news_q": "(スキー場 OR ゲレンデ) (暖冬 OR 雪不足 OR グリーンシーズン)",
        "mtb_news_q": "(マウンテンバイク OR 富士見パノラマ OR 白馬岩岳 OR バイクパーク) ダウンヒル",
        "ski_wiki": "スキー場",
        "mtb_wiki": "マウンテンバイク",
        "altitude_profile": "綠色季節避暑轉型（富士見 1,780m／白馬岩岳 ¥4,900 體驗票）",
    },
    {
        "iso2": "AU",
        "name_zh": "澳洲（雪山／塔斯馬尼亞）",
        "short_zh": "澳洲",
        "region": "apac",
        "hl": "en",
        "gl": "AU",
        "ceid": "AU:en",
        "wiki_lang": "en",
        "ski_seed": "ski resort australia",
        "mtb_seed": "mtb bike park australia",
        "ski_news_q": '("ski season" OR "Perisher" OR "Thredbo") (snow OR climate OR warming)',
        "mtb_news_q": '("Thredbo MTB" OR "Maydena" OR "bike park") mountain bike Australia',
        "ski_wiki": "Skiing_in_Australia",
        "mtb_wiki": "Downhill_mountain_biking",
        "altitude_profile": "南半球雪季高度敏感，Thredbo／Maydena 夏季下坡強勢成長",
    },
]

PRIMARY_REFERENCES: list[dict[str, str]] = [
    {
        "title": "Over 1,600 US ski resorts have been abandoned. Now, many are being reborn as MTB trails",
        "title_zh": "全美超過 1,600 座滑雪場已廢棄，如今正大量重生為登山車林道",
        "source": "American Birkebeiner (birkie.com)",
        "date": "2026-01",
        "url": "https://www.birkie.com/2026/01/over-1600-us-ski-resorts-have-been-abandoned-now-many-are-being-reborn-as-mtb-trails/",
        "takeaway_zh": "受氣候暖化、降雪不穩與小型雪場營運成本攀升影響，全美累計逾 1,600 座滑雪場停業，越來越多場域改建為全年無雪期可騎乘的 MTB 越野林道與下坡公園。",
    },
    {
        "title": "Is Mountain Biking Replacing Skiing? The Big Shift (2026)",
        "title_zh": "登山車正在取代滑雪嗎？2026 雪場轉型大趨勢深度解析",
        "source": "MTB Guides (mtb-guides.com)",
        "date": "2026",
        "url": "https://mtb-guides.com/is-mountain-biking-replacing-skiing/",
        "takeaway_zh": "剖析滑雪季縮短如何促使阿爾卑斯與北美雪場將纜車資產全面導入夏季 Bike Park，並比較裝備門檻、氣候韌性與全年現金流結構。",
    },
]

ASIA_JAPAN_CASES: list[dict[str, Any]] = [
    {
        "name": "長野縣・富士見麗景度假村（Fujimi Panorama Resort）",
        "tag": "日本最大級下坡基地",
        "elevation": "山頂 1,780m（箱型纜車 Gondola）",
        "strategy": "避暑觀光 ＋ 初階技能分流",
        "highlights": [
            "無雪期（4 月底～11 月中）營運全日本規模最大登山車公園，箱型纜車直載人車上山頂。",
            "除進階下坡道外，特設 Skill-up Area 與初學者全套護具租賃套票，降低入門門檻。",
            "結合入笠山健行、高山花卉與溫泉，吸引東京首都圈（JR 特急約 2 小時）週末家庭客群。",
        ],
    },
    {
        "name": "長野縣・白馬山谷（Hakuba Iwatake MTB Park & Hakuba 47）",
        "tag": "多雪場聯合轉型",
        "elevation": "白馬岩岳山頂景觀平台",
        "strategy": "低價體驗票 ＋ 網美地標留客",
        "highlights": [
            "世界級車道團隊打造下坡與 Pump Track（土坡曲道），推出含 2 小時租車、安全帽與初級纜車的 Trial Pass（約 ¥4,900）。",
            "山頂打造 Hakuba Mountain Harbor 網美咖啡廳，讓不騎車的同行家屬也能消費，破解單車客小眾痛點。",
        ],
    },
    {
        "name": "北海道・二世古（Niseko）與安比高原",
        "tag": "粉雪聖地夏季延伸",
        "elevation": "國際高消費避暑度假區",
        "strategy": "e-MTB 奢華戶外導覽",
        "highlights": [
            "鎖定歐美與亞洲高消費觀光客，將夏季單車定位為高爾夫、泛舟、健行之外的奢華戶外選配。",
            "大量引進 e-MTB（電動登山車）導覽團，讓無運動基礎遊客也能輕鬆體驗林道。",
        ],
    },
]

GLOBAL_BUSINESS_PILLARS: list[dict[str, str]] = [
    {
        "pillar": "1. 纜車通票金融化與跨區聯盟",
        "mechanism": "仿效冬季 Epic Pass，推出夏季單車季票與跨山頭聯票，鎖定高頻率重度玩家並提前鎖定現金流。",
        "benchmark": "法國 Les Gets 太陽門（Portes du Soleil）跨國雪區：串聯 5 座 Bike Park、128 公里車道，單日票約 €36、季票 €394。",
    },
    {
        "pillar": "2. 頂級賽事行銷（IP 帶動觀光）",
        "mechanism": "主辦世界級極限單車賽事，透過全球轉播建立「朝聖地」地位，吸引全球車友於非賽事期間前來朝聖。",
        "benchmark": "奧地利 EPIC Bikepark Leogang：長年主辦 UCI 世界盃下坡賽，年搭乘人次從 1.6 萬成長至單季 27 萬人次（16.8×）。",
    },
    {
        "pillar": "3. 全年齡分級漏斗與品牌租賃",
        "mechanism": "與車廠（Giant、Specialized 等）合作設立官方租賃試乘中心，從 5 歲兒童區（Kid Zone）涵蓋至職業級賽道。",
        "benchmark": "加拿大 Whistler Blackcomb：年投入逾 $20 萬美元維運車道，夏季單車與節慶創造 $3,800 萬美元經濟產值，過夜客均消 $655。",
    },
    {
        "pillar": "4. 延長「雙季節」房地產與住宿收益",
        "mechanism": "以 Bike Park 填補夏季飯店與度假木屋空置期，實現「冬滑夏騎」雙旺季，直接推升村內商業與不動產租金報酬。",
        "benchmark": "法國 Les Gets、義大利 Paganella 出現明顯「雙季節置產族」，帶動餐飲、單車維修店與夏季住宿營收全面翻倍。",
    },
]

SUCCESS_FORMULA: list[dict[str, str]] = [
    {
        "title": "極低前期 CAPEX，但高持續維運 OPEX（Trail Crew 修路隊）",
        "detail": "現有冬季纜車無需重建，前期資本支出極低；但泥土車道受暴雨沖刷極易損壞，必須聘請專職修路隊每日養護，這也是高票價與高回訪率的護城河。",
    },
    {
        "title": "「1 個重度玩家 ＋ 3 個陪同家屬」家庭客單放大公式",
        "detail": "單靠硬核下坡車手無法養活大型度假村，必須搭配山頂景觀餐廳、兒童滑步車區與 e-MTB 親子林道，將單人極限運動轉化為高客單價家庭度假消費。",
    },
]


def _fetch_ski_mtb_news(limit: int = 12) -> list[dict[str, Any]]:
    q = '("ski resort" OR "ski area") ("bike park" OR "mountain biking" OR "downhill MTB") (summer OR climate OR snow OR trails) when:180d'
    url = f"https://news.google.com/rss/search?q={urllib.parse.quote(q)}&hl=en-US&gl=US&ceid=US:en"
    out: list[dict[str, Any]] = []
    try:
        resp = requests.get(url, headers=WEB_HEADERS, timeout=15)
        resp.raise_for_status()
        root = ET.fromstring(resp.content)
        for node in root.findall(".//item")[:limit]:
            raw_t = (node.findtext("title") or "").strip()
            title = html.unescape(re.sub(r"\s+", " ", raw_t))
            src_el = node.find("source")
            pub = (src_el.text or "Google News").strip() if src_el is not None else "Google News"
            title = re.sub(r"\s+[-–|]\s+[^-–|]{2,60}$", "", title).strip()
            link = (node.findtext("link") or "").strip()
            d_str = _parse_iso_pub(node.findtext("pubDate") or "")
            if title and link:
                out.append({"title": title, "url": link, "date": d_str, "source": pub})
    except Exception:
        pass
    return out


def run_climate_ski_mtb(docs_dir: Path) -> dict[str, Any]:
    now_utc = datetime.now(timezone.utc)
    now_cst = now_utc.astimezone(CST)
    date_str = now_cst.strftime("%Y-%m-%d")
    end_date = now_cst.date()
    date_keys = [(end_date - timedelta(days=29 - i)).isoformat() for i in range(30)]
    wiki_start = (end_date - timedelta(days=30)).strftime("%Y%m%d")
    wiki_end = end_date.strftime("%Y%m%d")

    print(f"[climate-mtb] Collecting live Ski vs Downhill MTB keyword ebb & flow across {len(CLIMATE_MARKETS)} markets...")

    def _collect_market(m: dict[str, Any]) -> dict[str, Any]:
        ski_wiki = _fetch_wikimedia_30d(m["wiki_lang"], m["ski_wiki"], wiki_start, wiki_end, date_keys)
        mtb_wiki = _fetch_wikimedia_30d(m["wiki_lang"], m["mtb_wiki"], wiki_start, wiki_end, date_keys)
        ski_news = _fetch_gnews_30d_hist(m, m["ski_news_q"], date_keys)["daily"]
        mtb_news = _fetch_gnews_30d_hist(m, m["mtb_news_q"], date_keys)["daily"]
        ski_sugg = _fetch_google_suggest(m, m["ski_seed"])[:5]
        mtb_sugg = _fetch_google_suggest(m, m["mtb_seed"])[:5]

        def _metrics(w_arr: list[int], n_arr: list[int]) -> tuple[float, float, float, list[int]]:
            w_eff = w_arr[:-1] if (len(w_arr) == 30 and w_arr[-1] == 0 and sum(w_arr[:-1]) > 0) else w_arr
            w7, wp7 = sum(w_eff[-7:]), sum(w_eff[-14:-7])
            n7, np7 = sum(n_arr[-7:]), sum(n_arr[-14:-7])
            score = round(math.log1p(w7) * 7.2 + n7 * 1.4, 1)
            prev_score = round(math.log1p(wp7) * 7.2 + np7 * 1.4, 1)
            wow = round(((score - prev_score) / max(prev_score, 1.0)) * 100.0, 1) if prev_score > 0 else 0.0
            w_max = max(max(w_arr), 1)
            n_max = max(max(n_arr), 1)
            daily = [
                round(((w_arr[i] / w_max) * 65.0 if sum(w_arr) > 0 else 0.0) + (n_arr[i] / n_max) * 35.0)
                for i in range(30)
            ]
            return score, wow, float(w7), daily

        ski_sc, ski_wow, ski_w7, ski_d30 = _metrics(ski_wiki, ski_news)
        mtb_sc, mtb_wow, mtb_w7, mtb_d30 = _metrics(mtb_wiki, mtb_news)
        ratio = round((mtb_sc / max(ski_sc, 1.0)) * 100.0, 1)
        return {
            "iso2": m["iso2"],
            "name_zh": m["name_zh"],
            "short_zh": m["short_zh"],
            "region": m["region"],
            "altitude_profile": m["altitude_profile"],
            "ski_seed": m["ski_seed"],
            "mtb_seed": m["mtb_seed"],
            "ski_score_7d": ski_sc,
            "mtb_score_7d": mtb_sc,
            "ski_wow_pct": ski_wow,
            "mtb_wow_pct": mtb_wow,
            "ski_wiki_7d": int(ski_w7),
            "mtb_wiki_7d": int(mtb_w7),
            "ski_news_7d": sum(ski_news[-7:]),
            "mtb_news_7d": sum(mtb_news[-7:]),
            "mtb_to_ski_ratio_pct": ratio,
            "daily_30d_ski": ski_d30,
            "daily_30d_mtb": mtb_d30,
            "ski_keywords": ski_sugg,
            "mtb_keywords": mtb_sugg,
        }

    markets_out: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for res in pool.map(_collect_market, CLIMATE_MARKETS):
            markets_out.append(res)

    # Fetch live Ski-to-MTB news + latest from MTB Guides & Ride MTB
    news_wire = _fetch_ski_mtb_news(limit=10)
    partner_articles: list[dict[str, Any]] = []
    for sid in ("mtb_guides", "ride_mtb"):
        src = next((s for s in SOURCES if s["id"] == sid), None)
        if src:
            res = fetch_source_feed(src, max_items=5)
            for it in res.get("items") or []:
                partner_articles.append(
                    {
                        "source": src["name"],
                        "source_url": src["url"],
                        "title": it["title"],
                        "url": it["url"],
                        "date": (it.get("published_at") or "")[:10],
                    }
                )

    # Translate English/German/French/Japanese news & keywords to zh-TW
    translator = ZhTranslator(docs_dir / "data" / "translation_cache.json")
    to_tr = [n["title"] for n in news_wire] + [p["title"] for p in partner_articles]
    for m in markets_out:
        to_tr.extend(m["ski_keywords"])
        to_tr.extend(m["mtb_keywords"])
    tr_map = translator.translate_batch(to_tr, src_lang="auto") if to_tr else {}
    translator.save()

    for n in news_wire:
        n["title_zh"] = tr_map.get(re.sub(r"\s+", " ", n["title"]).strip(), n["title"])
    for p in partner_articles:
        p["title_zh"] = tr_map.get(re.sub(r"\s+", " ", p["title"]).strip(), p["title"])
    for m in markets_out:
        m["ski_keywords_zh"] = [{"q": k, "zh": tr_map.get(k, k)} for k in m["ski_keywords"]]
        m["mtb_keywords_zh"] = [{"q": k, "zh": tr_map.get(k, k)} for k in m["mtb_keywords"]]

    avg_ratio = round(sum(m["mtb_to_ski_ratio_pct"] for m in markets_out) / max(len(markets_out), 1), 1)
    payload = {
        "schema_version": 1,
        "date": date_str,
        "generated_at_utc": now_utc.isoformat(timespec="seconds"),
        "generated_at_cst": now_cst.strftime("%Y-%m-%d %H:%M CST"),
        "window_7d": f"{date_keys[-7]} ～ {date_keys[-1]}",
        "window_30d": f"{date_keys[0]} ～ {date_keys[-1]}",
        "date_keys_30d": date_keys,
        "kpis": {
            "avg_mtb_to_ski_ratio_pct": avg_ratio,
            "abandoned_us_ski_resorts": "1,600+",
            "leogang_growth_note": "1.6萬 → 27萬（16.8×）",
            "whistler_summer_impact": "$3,800 萬美元",
        },
        "markets": markets_out,
        "primary_references": PRIMARY_REFERENCES,
        "asia_japan_cases": ASIA_JAPAN_CASES,
        "global_business_pillars": GLOBAL_BUSINESS_PILLARS,
        "success_formula": SUCCESS_FORMULA,
        "news_wire": news_wire,
        "partner_articles": partner_articles,
    }

    out_path = docs_dir / "data" / "climate_ski_mtb.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"[climate-mtb] Wrote {out_path} ({len(markets_out)} markets, avg_ratio={avg_ratio}%, "
        f"news={len(news_wire)}, partner_articles={len(partner_articles)})"
    )
    return payload


def main() -> None:
    ap = argparse.ArgumentParser(description="Build Climate Warming x Ski Resorts vs Downhill MTB analysis JSON")
    ap.add_argument("--docs-dir", type=Path, default=Path("docs"))
    run_climate_ski_mtb(ap.parse_args().docs_dir)


if __name__ == "__main__":
    main()
