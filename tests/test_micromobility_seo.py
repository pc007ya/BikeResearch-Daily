import json
from pathlib import Path
import unittest

from pipeline.micromobility_seo import (
    MICROMOBILITY_CATEGORIES,
    MICROMOBILITY_MEDIA_SOURCES,
    SEO_COUNTRIES,
    _classify_mm_category,
)


DOCS_DIR = Path(__file__).resolve().parent.parent / "docs"
MM_DATA_PATH = DOCS_DIR / "data" / "micromobility_seo_trends.json"
HISTORY_INDEX_PATH = DOCS_DIR / "data" / "history_index.json"


class TestMicromobilitySeo(unittest.TestCase):
    def test_categories_and_language_queries_cover_all_markets(self):
        self.assertEqual(len(MICROMOBILITY_CATEGORIES), 10)
        self.assertEqual(len(SEO_COUNTRIES), 9)
        required_langs = {"en", "de", "fr", "nl", "ja", "zh"}
        for cat in MICROMOBILITY_CATEGORIES:
            self.assertTrue(required_langs.issubset(set(cat["queries"].keys())))
            self.assertTrue(required_langs.issubset(set(cat["news_queries"].keys())))
            self.assertTrue(required_langs.issubset(set(cat["wiki"].keys())))

    def test_all_eight_requested_media_sources_present(self):
        self.assertEqual(len(MICROMOBILITY_MEDIA_SOURCES), 8)
        urls = [s["url"] for s in MICROMOBILITY_MEDIA_SOURCES]
        expected_domains = [
            "micromobility.io/regions/asia",
            "riderguide.com",
            "eridehero.com",
            "zagdaily.com",
            "blog.fluctuo.com",
            "electroheads.com",
            "reddit.com",
            "mobile01.com",
        ]
        for domain in expected_domains:
            self.assertTrue(
                any(domain in u for u in urls),
                f"Expected media source containing {domain} in {urls}",
            )

    def test_category_classifier(self):
        self.assertEqual(
            _classify_mm_category("Best dual-motor electric scooter range test"),
            "escooter",
        )
        self.assertEqual(
            _classify_mm_category("Gogoro battery swap network expands in Asia"),
            "battery_swap",
        )
        self.assertEqual(
            _classify_mm_category("Lime and Voi shared scooter fleet ridership Q4"),
            "shared_mm",
        )
        self.assertEqual(
            _classify_mm_category("InMotion V14 electric unicycle suspension review"),
            "euc_pev",
        )

    def test_generated_micromobility_json_schema(self):
        self.assertTrue(MM_DATA_PATH.exists(), "docs/data/micromobility_seo_trends.json must exist")
        data = json.loads(MM_DATA_PATH.read_text(encoding="utf-8"))
        self.assertEqual(data.get("domain"), "micromobility")
        self.assertEqual(len(data.get("rows", [])), 90)
        self.assertEqual(len(data.get("categories", [])), 10)
        self.assertEqual(len(data.get("media_sources", [])), 8)
        self.assertGreater(len(data.get("media_pulse", [])), 20)

        brief = data.get("daily_brief", {})
        self.assertIn("global_forecast_7d_pct", brief)
        self.assertIn("global_forecast_30d_pct", brief)
        self.assertTrue(brief.get("summary_lines"))
        self.assertTrue(brief.get("top_forecast"))

        for row in data["rows"]:
            fc = row.get("forecast", {})
            self.assertIn("forecast_7d_pct", fc)
            self.assertIn("forecast_30d_pct", fc)
            self.assertEqual(len(fc.get("daily_forecast_7d", [])), 7)
            self.assertEqual(len(row.get("daily_30d", [])), 30)

    def test_history_index_tracks_micromobility_seo(self):
        self.assertTrue(HISTORY_INDEX_PATH.exists())
        idx = json.loads(HISTORY_INDEX_PATH.read_text(encoding="utf-8"))
        self.assertIn("micromobility_seo", idx)
        self.assertGreaterEqual(len(idx["micromobility_seo"]), 1)
        counts = idx.get("counts", {})
        self.assertEqual(counts.get("micromobility_seo_total"), len(idx["micromobility_seo"]))
        self.assertIn("mm_daily", idx)
        self.assertGreaterEqual(len(idx["mm_daily"]), 1)
        self.assertEqual(counts.get("mm_daily_total"), len(idx["mm_daily"]))

    def test_autonomous_driving_filter_and_live_json_cleanliness(self):
        from pipeline.mm_relevance import is_autonomous_topic, is_relevant_mm_item

        # Explicitly reject autonomous / robotaxi / junk static pages
        for bad in (
            "WeRide gains certification for autonomous vehicle software updates",
            "Bolt starts self-driving operations in Luxembourg",
            "Waymo expands driverless robotaxi service in Austin",
            "User Agreement",
            "Wallet Terms & Conditions",
            "Dean Kamen | Biography, Segway, & Facts",
        ):
            self.assertFalse(is_relevant_mm_item(bad), f"Should have filtered out: {bad}")

        # Keep genuine micro-mobility stories
        for good in (
            "Lime, Bolt and Voi Win Düsseldorf Contracts",
            "Rivian Spinoff ALSO Pauses TM-B E-Bike Shipments to Fix Charging Issues",
            "Apollo Phantom 2.0 electric scooter review",
        ):
            self.assertTrue(is_relevant_mm_item(good), f"Should have kept: {good}")

        # Verify live micromobility_seo_trends.json media_pulse has zero autonomous items
        seo_data = json.loads(MM_DATA_PATH.read_text(encoding="utf-8"))
        for it in seo_data.get("media_pulse", []):
            self.assertFalse(
                is_autonomous_topic(it.get("title", "")),
                f"Autonomous topic leaked into media_pulse: {it.get('title')}",
            )

        # Verify live mm_daily_intel.json schema & cleanliness
        mm_daily_path = DOCS_DIR / "data" / "mm_daily_intel.json"
        self.assertTrue(mm_daily_path.exists())
        daily = json.loads(mm_daily_path.read_text(encoding="utf-8"))
        self.assertEqual(len(daily.get("brands", [])), 14)
        brand_urls = [b["url"] for b in daily["brands"]]
        self.assertIn("https://www.li.me/", brand_urls)
        self.assertIn("https://ridealso.com/", brand_urls)
        self.assertGreater(len(daily.get("items", [])), 30)
        for it in daily["items"]:
            self.assertFalse(
                is_autonomous_topic(it.get("title", "")),
                f"Autonomous topic leaked into mm_daily_intel: {it.get('title')}",
            )

    def test_ces_bicycle_vs_micromobility_classification(self):
        from pipeline.ces_mobility import classify_ces_entry

        # Bicycle / E-Bike exhibitors
        self.assertEqual(classify_ces_entry("Velopower, Inc.", "Velotric electric bikes and trikes")[0], "bicycle")
        self.assertEqual(classify_ces_entry("Envo Drive Systems", "electric bike architecture")[0], "bicycle")
        self.assertEqual(classify_ces_entry("CYPLORE LIMITED", "ultra-light e-bike conversion systems")[0], "bicycle")
        self.assertEqual(classify_ces_entry("Ainstec", "real-time cycling data HUD")[0], "bicycle")

        # Micro-mobility exhibitors
        self.assertEqual(classify_ces_entry("GR1T Motorcycles GmbH", "electric motorcycles for urban riders")[0], "micromobility")
        self.assertEqual(classify_ces_entry("dashmoto, Inc.", "electric scooter urban mobility")[0], "micromobility")
        self.assertEqual(classify_ces_entry("Inmotion Technologies Co., Ltd.", "next-gen off-road EV")[0], "micromobility")
        self.assertEqual(classify_ces_entry("EcoG GmbH", "fast charging infrastructure")[0], "micromobility")

        # Excluded (autonomous / portable power stations)
        self.assertIsNone(classify_ces_entry("WeRide", "autonomous robotaxi software"))
        self.assertIsNone(classify_ces_entry("Bluetti Apex 200", "2,560Wh portable power station"))

        # Verify live generated docs/data/ces_mobility.json
        ces_path = DOCS_DIR / "data" / "ces_mobility.json"
        self.assertTrue(ces_path.exists())
        ces = json.loads(ces_path.read_text(encoding="utf-8"))
        self.assertGreaterEqual(ces["counts"]["bicycle"], 7)
        self.assertGreaterEqual(ces["counts"]["micromobility"], 16)
        names = {e["name"] for e in ces["exhibitors"]}
        self.assertTrue("Velopower, Inc." in names or "Velotric" in names)
        for expected in ("Envo Drive Systems", "GR1T Motorcycles GmbH", "dashmoto, Inc.", "EcoG GmbH"):
            self.assertIn(expected, names)

    def test_weekly_friday_seo_report_generated(self):
        rep_json = DOCS_DIR / "data" / "weekly_seo_report.json"
        rep_md = DOCS_DIR / "data" / "weekly_seo_report.md"
        self.assertTrue(rep_json.exists())
        self.assertTrue(rep_md.exists())
        rep = json.loads(rep_json.read_text(encoding="utf-8"))
        self.assertTrue(rep.get("executive_summary"))
        self.assertTrue(rep.get("recommendations"))
        self.assertGreaterEqual(len(rep.get("cycling_seo", {}).get("top_surgers", [])), 5)
        self.assertGreaterEqual(len(rep.get("micromobility_seo", {}).get("top_surgers", [])), 5)
        self.assertIn("每週五 SEO 熱門搜尋調研報告", rep_md.read_text(encoding="utf-8"))

    def test_demand_map_json_and_key_specs(self):
        dm_path = DOCS_DIR / "data" / "demand_map.json"
        self.assertTrue(dm_path.exists())
        dm = json.loads(dm_path.read_text(encoding="utf-8"))
        self.assertEqual(len(dm.get("countries", [])), 9)
        self.assertEqual(len(dm.get("spec_domains", [])), 6)
        for c in dm["countries"]:
            s7 = sum(c["category_shares_7d"].values())
            self.assertAlmostEqual(s7, 100.0, delta=0.5)
        for sd in dm["spec_domains"]:
            items = dm["keyword_specs"][sd["id"]]["items"]
            self.assertEqual(len(items), 10)
        ai = dm.get("ai_insights", {})
        self.assertTrue(ai.get("trends") and ai.get("gaps_opportunities") and ai.get("actions"))

    def test_climate_ski_mtb_json(self):
        cm_path = DOCS_DIR / "data" / "climate_ski_mtb.json"
        self.assertTrue(cm_path.exists())
        cm = json.loads(cm_path.read_text(encoding="utf-8"))
        self.assertEqual(len(cm.get("markets", [])), 6)
        self.assertEqual(len(cm.get("asia_japan_cases", [])), 3)
        self.assertEqual(len(cm.get("global_business_pillars", [])), 4)
        ref_urls = [r["url"] for r in cm.get("primary_references", [])]
        self.assertTrue(any("birkie.com" in u for u in ref_urls))
        self.assertTrue(any("mtb-guides.com/is-mountain-biking-replacing-skiing" in u for u in ref_urls))
        partner_srcs = {p["source"] for p in cm.get("partner_articles", [])}
        self.assertIn("MTB Guides", partner_srcs)
        self.assertIn("Ride MTB", partner_srcs)


if __name__ == "__main__":
    unittest.main()
