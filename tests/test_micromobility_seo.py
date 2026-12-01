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


if __name__ == "__main__":
    unittest.main()
