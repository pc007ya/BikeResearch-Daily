import json
import unittest
from pathlib import Path

from pipeline.seo_trends import build_daily_analysis_and_forecast, compute_row_forecast


class SeoForecastTests(unittest.TestCase):
    def test_rising_series_with_partial_final_day_stays_bullish(self):
        # 29 complete days trending upward from 30 -> 72, followed by partial-day 0 at index 29
        daily = [round(30 + i * 1.5) for i in range(29)] + [0]
        row = {
            "country_iso2": "US",
            "country_zh": "美國",
            "region": "americas",
            "category_id": "ebike",
            "category_short": "電動車",
            "seed_query": "e-bike",
            "score_7d": 92.0,
            "score_30d": 64.0,
            "wow_pct": 28.0,
            "momentum_7v30_pct": 24.0,
            "wiki_7d": 320,
            "wiki_30d": 1200,
            "news_7d": 65,
            "news_30d": 220,
            "daily_30d": daily,
            "top_keywords": [{"query": "e-bike classes", "query_zh": "電輔車分級", "is_new": True}],
        }
        fc = compute_row_forecast(row)
        self.assertGreater(fc["forecast_7d_pct"], 8.0)
        self.assertEqual(fc["confidence_zh"], "高")
        self.assertIn(fc["trend_signal"], ("強勢看漲", "溫和上升"))
        self.assertEqual(len(fc["daily_forecast_7d"]), 7)
        self.assertGreaterEqual(fc["band_pct"], 4.5)
        self.assertLessEqual(fc["band_pct"], 24.0)

    def test_low_volume_row_tagged_observe_confidence(self):
        row = {
            "score_7d": 28.0,
            "score_30d": 25.0,
            "wow_pct": 120.0,
            "momentum_7v30_pct": 150.0,
            "wiki_7d": 1,
            "wiki_30d": 3,
            "news_7d": 4,
            "news_30d": 6,
            "daily_30d": [0] * 25 + [10, 20, 30, 40, 0],
        }
        fc = compute_row_forecast(row)
        self.assertEqual(fc["confidence_zh"], "觀察")
        self.assertLessEqual(fc["forecast_7d_pct"], 75.0)
        self.assertGreaterEqual(fc["forecast_7d_pct"], -40.0)

    def test_live_seo_trends_json_has_daily_brief_and_forecasts(self):
        seo_path = Path(__file__).resolve().parents[1] / "docs" / "data" / "seo_trends.json"
        data = json.loads(seo_path.read_text(encoding="utf-8"))
        self.assertIn("daily_brief", data)
        brief = data["daily_brief"]
        self.assertEqual(len(brief["summary_lines"]), 3)
        self.assertEqual(len(brief["regional_leaders"]), 3)
        self.assertGreaterEqual(len(brief["top_forecast"]), 5)
        for row in data["rows"]:
            self.assertIn("forecast", row)
            self.assertEqual(len(row["forecast"]["daily_forecast_7d"]), 7)


if __name__ == "__main__":
    unittest.main()
