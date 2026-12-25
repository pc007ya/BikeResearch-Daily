import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from pptx import Presentation

from pipeline.history_index import (
    ARCHIVE_THRESHOLD_DAYS,
    rebuild_history_index,
    save_sales_snapshot,
    save_seo_snapshot,
)
from pipeline.slides_builder import ALL_SOURCES_SHORT, build_daily_pptx
from pipeline.sources import SOURCES, _fetch_flow_mtb, _fetch_tour_magazin


class _FakeResp:
    def __init__(self, text: str = "", content: bytes | None = None):
        self.text = text
        self.content = content if content is not None else text.encode("utf-8")
        self.status_code = 200

    def raise_for_status(self) -> None:
        return None


class HistoryAndNineSourcesTests(unittest.TestCase):
    def test_nine_sources_configured(self):
        ids = [s["id"] for s in SOURCES]
        self.assertEqual(len(SOURCES), 13)
        self.assertIn("tour_magazin", ids)
        self.assertIn("flow_mtb", ids)
        self.assertIn("bicycle_cluster", ids)
        self.assertIn("mtb_guides", ids)
        self.assertIn("ride_mtb", ids)
        self.assertIn("bicycle_retailer", ids)
        tour = next(s for s in SOURCES if s["id"] == "tour_magazin")
        flow = next(s for s in SOURCES if s["id"] == "flow_mtb")
        bc = next(s for s in SOURCES if s["id"] == "bicycle_cluster")
        mg = next(s for s in SOURCES if s["id"] == "mtb_guides")
        rm = next(s for s in SOURCES if s["id"] == "ride_mtb")
        br = next(s for s in SOURCES if s["id"] == "bicycle_retailer")
        self.assertEqual(tour["url"], "https://www.tour-magazin.de/en/")
        self.assertEqual(flow["url"], "https://flowmountainbike.com/")
        self.assertEqual(bc["url"], "https://www.bicyclecluster.com/analytics")
        self.assertEqual(mg["url"], "https://mtb-guides.com/")
        self.assertEqual(rm["url"], "https://www.ride-mtb.com/")
        self.assertEqual(br["url"], "https://www.bicycleretailer.com/")
        self.assertIn("TOUR Magazin", ALL_SOURCES_SHORT)
        self.assertIn("Flow Mountain Bike", ALL_SOURCES_SHORT)
        self.assertIn("Bicycle Cluster", ALL_SOURCES_SHORT)
        self.assertIn("MTB Guides", ALL_SOURCES_SHORT)
        self.assertIn("Ride MTB", ALL_SOURCES_SHORT)
        self.assertIn("Bicycle Retailer", ALL_SOURCES_SHORT)

    def test_tour_magazin_next_data_parser(self):
        next_payload = {
            "props": {
                "pageProps": {
                    "content": {
                        "blocks": [
                            {
                                "title": "Aero Wind-Tunnel Road Test: Canyon Aeroad CFR",
                                "slug": "road-bikes/aero-bikes/canyon-aeroad-cfr-test",
                                "date": "2026-11-29T08:00:00.000Z",
                                "excerpt": "Wind tunnel test at 45 km/h shows 199 watts.",
                                "image": [{"secure_url": "https://cdn.example.com/aeroad.jpg"}],
                                "tags": [
                                    {"fields": {"title": "Road bikes:Aero road bike", "isCategory": True, "hidden": True}},
                                    {"fields": {"title": "home_flag", "isCategory": False, "hidden": True}},
                                ],
                            },
                            {
                                "title": "Hidden Sponsored Promo",
                                "slug": "promo/hidden",
                                "date": "2026-11-29T07:00:00.000Z",
                                "hidden": True,
                            },
                        ]
                    }
                }
            }
        }
        html_doc = f'<html><script id="__NEXT_DATA__" type="application/json">{json.dumps(next_payload)}</script></html>'
        tour = next(s for s in SOURCES if s["id"] == "tour_magazin")
        with patch("pipeline.sources.requests.get", return_value=_FakeResp(text=html_doc)):
            items = _fetch_tour_magazin(tour, max_items=10)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["source_id"], "tour_magazin")
        self.assertEqual(items[0]["source_lang"], "en")
        self.assertEqual(items[0]["url"], "https://www.tour-magazin.de/en/road-bikes/aero-bikes/canyon-aeroad-cfr-test/")
        self.assertEqual(items[0]["hero_image"], "https://cdn.example.com/aeroad.jpg")
        self.assertEqual(items[0]["categories"], ["Aero road bike"])

    def test_flow_mtb_merges_main_and_tests_feeds(self):
        rss_main = """<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
          <channel>
            <item>
              <title>First Look | Shimano EP810 e-MTB motor</title>
              <link>https://flowmountainbike.com/post-all/shimano-ep810/</link>
              <pubDate>Fri, 20 Nov 2026 08:00:00 +0000</pubDate>
              <description>New e-MTB motor news</description>
            </item>
          </channel>
        </rss>"""
        rss_tests = """<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
          <channel>
            <item>
              <title>Amflow PL Carbon Pro e-MTB Review</title>
              <link>https://flowmountainbike.com/tests/amflow-pl-review/</link>
              <pubDate>Wed, 25 Nov 2026 08:00:00 +0000</pubDate>
              <description>Full Aussie e-MTB test</description>
            </item>
            <item>
              <title>First Look | Shimano EP810 e-MTB motor</title>
              <link>https://flowmountainbike.com/post-all/shimano-ep810</link>
              <pubDate>Fri, 20 Nov 2026 08:00:00 +0000</pubDate>
              <description>Duplicate link without trailing slash</description>
            </item>
          </channel>
        </rss>"""

        def fake_get(url, **kwargs):
            return _FakeResp(text=rss_tests if "/tests/feed/" in url else rss_main)

        flow = next(s for s in SOURCES if s["id"] == "flow_mtb")
        with patch("pipeline.sources.requests.get", side_effect=fake_get):
            items = _fetch_flow_mtb(flow, max_items=10)
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]["title"], "Amflow PL Carbon Pro e-MTB Review")
        self.assertEqual(items[1]["title"], "First Look | Shimano EP810 e-MTB motor")

    def test_permanent_history_index_and_60_day_archival_threshold(self):
        with tempfile.TemporaryDirectory(prefix="bikeresearch-history-") as td:
            docs = Path(td)
            arch = docs / "data" / "archive"
            arch.mkdir(parents=True, exist_ok=True)

            # One recent daily edition (2026-11-29) and one >60d historical edition (2026-09-15 = 75 days old)
            for day, title in (
                ("2026-11-29", "TOUR Magazin 空力公路車實測"),
                ("2026-09-15", "Flow Mountain Bike 電輔車長測"),
            ):
                rep = {
                    "date": day,
                    "generated_at_cst": f"{day} 07:10 CST",
                    "sources": [{"id": "tour_magazin", "name": "TOUR Magazin", "item_count": 5}],
                    "summary": {
                        "counts": {"total_articles": 12, "complete_bikes": 2},
                        "top_brands": [{"name": "Giant"}],
                        "events": [{"name": "Tour de France"}],
                        "conclusions": [{"title": title}],
                    },
                    "complete_bikes": [{"brand": "Giant", "model_name": "Defy Advanced 4"}],
                    "articles": [{"title": title, "title_zh": title, "source_name": "TOUR Magazin"}],
                }
                (arch / f"{day}.json").write_text(json.dumps(rep, ensure_ascii=False), encoding="utf-8")
                (arch / f"{day}_briefing.pptx").write_bytes(b"fake-pptx")

            # Save weekly sales snapshots (one recent, one >60d)
            for day in ("2026-11-27", "2026-09-04"):
                save_sales_snapshot(
                    docs,
                    {
                        "meta": {
                            "title_zh": "全球銷售統計",
                            "updated_at": day,
                            "weekly_sync": {
                                "last_synced_at_cst": f"{day} 08:00 CST",
                                "latest_bulletins": [{"title": "ZIV Germany e-bike sales", "title_zh": "德國 ZIV 電輔車銷量"}],
                            },
                        },
                        "countries": [{"iso2": "DE", "name_zh": "德國"}],
                    },
                    date_str=day,
                )

            # Save daily SEO snapshots (one recent, one >60d)
            for day in ("2026-11-29", "2026-09-20"):
                save_seo_snapshot(
                    docs,
                    {
                        "date": day,
                        "generated_at_cst": f"{day} 07:15 CST",
                        "window_7d": f"{day} ~ {day}",
                        "window_30d": f"{day} ~ {day}",
                        "meta": {"pairs_count": 90, "total_hot_keywords": 500},
                        "rows": [
                            {
                                "country_zh": "德國",
                                "category_short": "電動車",
                                "wow_pct": 12.5,
                                "score_7d": 88.0,
                                "top_keywords": [{"query": "e-bike test", "query_zh": "電輔車實測"}],
                            }
                        ],
                    },
                    date_str=day,
                )

            history = rebuild_history_index(docs, reference_date="2026-11-29")
            self.assertTrue(history["permanent_retention"])
            self.assertEqual(history["archive_threshold_days"], ARCHIVE_THRESHOLD_DAYS)
            self.assertEqual(history["counts"]["daily_total"], 2)
            self.assertEqual(history["counts"]["daily_over_60d"], 1)
            self.assertEqual(history["counts"]["daily_recent"], 1)
            self.assertEqual(history["counts"]["pptx_total"], 2)
            self.assertEqual(history["counts"]["sales_total"], 2)
            self.assertEqual(history["counts"]["sales_over_60d"], 1)
            self.assertEqual(history["counts"]["seo_total"], 2)
            self.assertEqual(history["counts"]["seo_over_60d"], 1)
            self.assertEqual(history["year_months"], ["2026-11", "2026-09"])

            # Verify index.json keeps ALL daily archives (no truncation!) and flags >60d properly
            idx = json.loads((docs / "data" / "index.json").read_text(encoding="utf-8"))
            self.assertTrue(idx["permanent_archive"])
            self.assertEqual(len(idx["archives"]), 2)
            by_date = {a["date"]: a for a in idx["archives"]}
            self.assertFalse(by_date["2026-11-29"]["is_over_60d"])
            self.assertTrue(by_date["2026-09-15"]["is_over_60d"])

    def test_pptx_deck_lists_nine_sources(self):
        with tempfile.TemporaryDirectory(prefix="bikeresearch-pptx-") as td:
            docs = Path(td)
            out_pptx = docs / "data" / "archive" / "2026-11-29_briefing.pptx"
            report = {
                "date": "2026-11-29",
                "generated_at_cst": "2026-11-29 12:00 CST",
                "sources": [{"name": s["name"], "item_count": 3, "lang": s["lang"]} for s in SOURCES],
                "summary": {
                    "counts": {"total_articles": 27, "complete_bikes": 0, "new_bikes": 0, "brands_tracked": 5, "events_tracked": 1, "reviews": 4, "launches": 2},
                    "conclusions": [{"tag": "測試", "title": "九大媒體測試", "detail": "確認九大媒體納入簡報"}],
                    "component_shares": [],
                    "top_brands": [{"name": "Giant", "type": "整車品牌", "mentions": 3, "signals": ["產品評測"], "articles": [{"source": "TOUR Magazin", "title_zh": "測試"}]}],
                    "events": [],
                },
                "complete_bikes": [],
                "articles": [],
            }
            build_daily_pptx(report, docs_dir=docs, out_path=out_pptx, load_photo=lambda _: None)
            prs = Presentation(str(out_pptx))
            slide1_text = "\n".join(s.text for s in prs.slides[0].shapes if s.has_text_frame)
            self.assertIn("九站抓取總篇數", slide1_text)
            self.assertIn("TOUR Magazin", slide1_text)
            self.assertIn("Flow Mountain Bike", slide1_text)

    def test_run_daily_has_no_archive_deletion_code(self):
        src = Path(__file__).resolve().parents[1].joinpath("pipeline/run_daily.py").read_text(encoding="utf-8")
        self.assertNotIn("old_archive.unlink", src)
        self.assertNotIn("Pruned expired archive", src)


if __name__ == "__main__":
    unittest.main()
