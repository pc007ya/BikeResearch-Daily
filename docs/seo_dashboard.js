// Daily Multi-Region Cycling SEO Keyword Trends Dashboard (7-day & 30-day Analysis)
// Loads docs/data/seo_trends.json and renders interactive region/category slicers,
// 7d vs 30d comparison bars, Country × Category heatmap matrix, sortable 7d/30d table
// with 30-day inline SVG sparklines, live Google Suggest hot keywords, and CSV export.

import { SeoQuadrantMotionChart } from "./seo_quadrant.js?v=2.6.2";

let seoData = null;
let initialized = false;
let mountEl = null;
let quadrantChart = null;

const state = {
  region: "all",       // "all" | "europe" | "americas" | "apac"
  countryIso: null,    // null or iso2 e.g. "DE"
  category: "all",     // "all" | category_id
  search: "",
  tableMode: "detail", // "detail" (country x category) | "summary" (category aggregate)
  sortBy: "score_7d",  // "score_7d" | "score_30d" | "wow_pct" | "momentum_7v30_pct" | "wiki_7d"
  sortDir: "desc",
};

const REGION_META = {
  all: { name_zh: "全球 9 大市場", short_zh: "全球" },
  europe: { name_zh: "歐洲（德・英・法・荷）", short_zh: "歐洲" },
  americas: { name_zh: "美洲（美・加）", short_zh: "美洲" },
  apac: { name_zh: "亞太（台・日・澳）", short_zh: "亞太" },
};

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtSignedPct(v) {
  if (v == null || Number.isNaN(v)) return "—";
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}%`;
}

function fmtCompactNum(n) {
  if (!n) return "0";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}萬`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function deltaBadgeHtml(v, emphasize = false) {
  if (v == null || Number.isNaN(v)) return `<span class="seo-delta neutral">—</span>`;
  if (v >= 8) {
    return `<span class="seo-delta hot">${emphasize ? "🔥 " : "▲ "}${fmtSignedPct(v)}</span>`;
  }
  if (v > 1) {
    return `<span class="seo-delta pos">▲ ${fmtSignedPct(v)}</span>`;
  }
  if (v <= -8) {
    return `<span class="seo-delta neg">▼ ${fmtSignedPct(v)}</span>`;
  }
  if (v < -1) {
    return `<span class="seo-delta cool">▼ ${fmtSignedPct(v)}</span>`;
  }
  return `<span class="seo-delta neutral">${fmtSignedPct(v)}</span>`;
}

function sparklineSvg(daily30d, accentColor = "#c84b28") {
  const arr = Array.isArray(daily30d) && daily30d.length ? daily30d : Array(30).fill(0);
  const W = 112;
  const H = 28;
  const pad = 2;
  const maxV = Math.max(...arr, 1);
  const minV = Math.min(...arr, 0);
  const span = Math.max(maxV - minV, 1);

  const pt = (i, v) => {
    const x = pad + (i / Math.max(arr.length - 1, 1)) * (W - pad * 2);
    const y = H - pad - ((v - minV) / span) * (H - pad * 2);
    return [x, y];
  };

  // Split into days 0..23 (30d baseline) and days 23..29 (last 7 days highlighted!)
  const splitIdx = Math.max(0, arr.length - 7);
  const basePts = arr
    .slice(0, splitIdx + 1)
    .map((v, i) => pt(i, v).map((n) => n.toFixed(1)).join(","))
    .join(" ");
  const recentPts = arr
    .slice(splitIdx)
    .map((v, idx) => pt(splitIdx + idx, v).map((n) => n.toFixed(1)).join(","))
    .join(" ");

  const [lx, ly] = pt(arr.length - 1, arr[arr.length - 1]);
  const splitX = pt(splitIdx, arr[splitIdx])[0].toFixed(1);

  return `
    <svg viewBox="0 0 ${W} ${H}" class="seo-spark-svg" aria-hidden="true">
      <rect x="${splitX}" y="1" width="${(W - pad - Number(splitX)).toFixed(1)}" height="${H - 2}" fill="rgba(200,75,40,0.08)" rx="2" />
      <polyline points="${basePts}" fill="none" stroke="#8c897f" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      <polyline points="${recentPts}" fill="none" stroke="${accentColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.3" fill="${accentColor}" />
    </svg>
  `;
}

function getFilteredRows({ ignoreCategory = false, ignoreCountry = false } = {}) {
  if (!seoData) return [];
  const q = state.search.trim().toLowerCase();
  return seoData.rows.filter((r) => {
    if (state.region !== "all" && r.region !== state.region) return false;
    if (!ignoreCountry && state.countryIso && r.country_iso2 !== state.countryIso) return false;
    if (!ignoreCategory && state.category !== "all" && r.category_id !== state.category) return false;
    if (q) {
      const kwBlob = (r.top_keywords || []).map((k) => `${k.query} ${k.query_zh}`).join(" ");
      const blob = `${r.country_zh} ${r.country_iso2} ${r.category_zh} ${r.seed_query} ${kwBlob}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });
}

function getCategoryMeta(catId) {
  return seoData?.categories?.find((c) => c.id === catId) || {
    id: catId,
    name_zh: catId,
    short_zh: catId,
    icon: "🚲",
    color: "#171715",
  };
}

function olsSlope(series) {
  const n = series.length;
  if (n < 2) return 0;
  const xMean = (n - 1) / 2;
  const yMean = series.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (series[i] - yMean);
    den += (i - xMean) * (i - xMean);
  }
  return den > 0 ? num / den : 0;
}

function getRowForecast(r) {
  if (r.forecast && typeof r.forecast.forecast_7d_pct === "number") return r.forecast;
  const raw = (r.daily_30d || []).map((v) => Number(v) || 0);
  let eff = raw.length >= 14 ? raw.slice(0, -1) : [...raw];
  if (eff.length >= 14) {
    const prev6 = eff.slice(-7, -1).reduce((s, v) => s + v, 0) / 6;
    if (prev6 >= 15 && eff[eff.length - 1] < prev6 * 0.35) eff = eff.slice(0, -1);
  }
  if (!eff.length) eff = Array(14).fill(Number(r.score_30d) || 20);
  const r7 = eff.slice(-7);
  const r14 = eff.slice(-14);
  const base7 = r7.reduce((s, v) => s + v, 0) / r7.length;
  const baseAll = eff.reduce((s, v) => s + v, 0) / eff.length;
  let stepSlope = 0.65 * olsSlope(r14) + 0.35 * olsSlope(eff);
  let cur = base7;
  const dailyPred = [];
  for (let i = 0; i < 7; i++) {
    stepSlope *= 0.85;
    cur = Math.max(0, Math.min(100, cur + stepSlope + (baseAll - cur) * 0.03));
    dailyPred.push(Math.round(cur));
  }
  const predAvg = dailyPred.reduce((s, v) => s + v, 0) / 7;
  const seriesPct = ((predAvg - base7) / Math.max(base7, 8)) * 100;
  const wow = Number(r.wow_pct || 0);
  const mom = Number(r.momentum_7v30_pct || 0);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const f7 = Number(
    clamp(
      0.4 * clamp(seriesPct, -40, 60) + 0.35 * clamp(wow * 0.55, -35, 60) + 0.25 * clamp(mom * 0.45, -30, 55),
      -40,
      75
    ).toFixed(1)
  );
  const f30 = Number(clamp(f7 * 0.65 + clamp(mom * 0.25, -25, 35), -35, 55).toFixed(1));
  const s7 = Number(r.score_7d || 20);
  const s30 = Number(r.score_30d || s7);
  const fScore = Number(clamp(s7 * (1 + f7 / 160) + (s30 - s7) * 0.08, 12, 100).toFixed(1));
  const mean14 = r14.reduce((s, v) => s + v, 0) / r14.length;
  const var14 = r14.reduce((s, v) => s + (v - mean14) ** 2, 0) / r14.length;
  const band = Number(clamp(5.5 + (Math.sqrt(var14) / Math.max(mean14, 10)) * 14, 4.5, 24).toFixed(1));
  const signalMass = Number(r.wiki_30d || 0) + Number(r.news_30d || 0) * 8;
  const conf =
    signalMass >= 500 && ((r.wiki_7d || 0) >= 40 || (r.news_7d || 0) >= 20)
      ? "高"
      : signalMass >= 120 && ((r.wiki_7d || 0) >= 10 || (r.news_7d || 0) >= 6)
        ? "中"
        : "觀察";
  const signal =
    f7 >= 12 ? "強勢看漲" : f7 >= 3 ? "溫和上升" : f7 <= -8 ? "明顯回落" : f7 <= -3 ? "小幅降溫" : s7 >= 60 ? "高檔盤整" : "平穩持平";
  return {
    forecast_score_7d: fScore,
    forecast_7d_pct: f7,
    forecast_30d_pct: f30,
    band_pct: band,
    trend_signal: signal,
    confidence_zh: conf,
    daily_forecast_7d: dailyPred,
  };
}

function forecastSignalClass(signal) {
  if (signal === "強勢看漲") return "hot";
  if (signal === "溫和上升") return "pos";
  if (signal === "明顯回落") return "neg";
  if (signal === "小幅降溫") return "cool";
  return "neutral";
}

function buildForecastTrajectorySvg(actualSeries, forecastSeries, bandPct, isPositive) {
  const hist = actualSeries.length ? actualSeries : Array(29).fill(30);
  const pred = forecastSeries.length ? forecastSeries : Array(7).fill(hist[hist.length - 1] || 30);
  const upper = pred.map((v, i) => Math.min(100, v * (1 + ((bandPct / 100) * (i + 1)) / 7)));
  const lower = pred.map((v, i) => Math.max(0, v * (1 - ((bandPct / 100) * (i + 1)) / 7)));

  const allVals = [...hist, ...upper, ...lower];
  const maxV = Math.max(...allVals, 20);
  const minV = Math.max(0, Math.min(...allVals, 0) - 4);
  const span = Math.max(maxV - minV, 12);

  const W = 520;
  const H = 136;
  const padL = 28;
  const padR = 20;
  const padT = 16;
  const padB = 22;
  const totalPts = hist.length + pred.length;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const px = (idx) => padL + (idx / Math.max(totalPts - 1, 1)) * plotW;
  const py = (val) => padT + plotH - ((val - minV) / span) * plotH;

  const histPts = hist.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");
  const splitIdx = hist.length - 1;
  const splitX = px(splitIdx);
  const lastHistVal = hist[splitIdx];

  const predChain = [lastHistVal, ...pred];
  const predPts = predChain
    .map((v, i) => `${px(splitIdx + i).toFixed(1)},${py(v).toFixed(1)}`)
    .join(" ");

  const upperPoly = [
    `${splitX.toFixed(1)},${py(lastHistVal).toFixed(1)}`,
    ...upper.map((v, i) => `${px(splitIdx + 1 + i).toFixed(1)},${py(v).toFixed(1)}`),
  ];
  const lowerPoly = [
    ...lower
      .map((v, i) => `${px(splitIdx + 1 + i).toFixed(1)},${py(v).toFixed(1)}`)
      .reverse(),
    `${splitX.toFixed(1)},${py(lastHistVal).toFixed(1)}`,
  ];
  const bandPolygon = [...upperPoly, ...lowerPoly].join(" ");

  const fcColor = isPositive ? "#1d634f" : "#c84b28";
  const bandFill = isPositive ? "rgba(29,99,79,0.14)" : "rgba(200,75,40,0.14)";
  const endX = px(totalPts - 1);
  const endY = py(pred[pred.length - 1]);

  return `
    <svg viewBox="0 0 ${W} ${H}" class="seo-fc-svg" role="img" aria-label="近30日實測與未來7日搜尋流量預測曲線">
      <line x1="${padL}" y1="${py(minV + span * 0.5).toFixed(1)}" x2="${W - padR}" y2="${py(minV + span * 0.5).toFixed(1)}" stroke="rgba(23,23,21,0.08)" stroke-dasharray="3,3" />
      <rect x="${splitX.toFixed(1)}" y="${padT}" width="${(W - padR - splitX).toFixed(1)}" height="${plotH}" fill="rgba(200,75,40,0.045)" rx="3" />
      <polygon points="${bandPolygon}" fill="${bandFill}" />
      <polyline points="${histPts}" fill="none" stroke="#171715" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      <line x1="${splitX.toFixed(1)}" y1="${padT}" x2="${splitX.toFixed(1)}" y2="${padT + plotH}" stroke="rgba(23,23,21,0.28)" stroke-dasharray="3,3" />
      <polyline points="${predPts}" fill="none" stroke="${fcColor}" stroke-width="2.4" stroke-dasharray="5,3" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${splitX.toFixed(1)}" cy="${py(lastHistVal).toFixed(1)}" r="3.2" fill="#171715" />
      <circle cx="${endX.toFixed(1)}" cy="${endY.toFixed(1)}" r="3.6" fill="${fcColor}" />
      <text x="${padL}" y="${H - 5}" font-size="9.5" fill="#7c7970">30 天前</text>
      <text x="${(splitX - 10).toFixed(1)}" y="${H - 5}" font-size="9.5" font-weight="600" fill="#171715">今日</text>
      <text x="${(W - padR - 40).toFixed(1)}" y="${H - 5}" font-size="9.5" font-weight="600" fill="${fcColor}">未來 +7 日</text>
      <text x="4" y="${(padT + 6).toFixed(1)}" font-size="9" fill="#7c7970">${Math.round(maxV)}</text>
      <text x="4" y="${(padT + plotH).toFixed(1)}" font-size="9" fill="#7c7970">${Math.round(minV)}</text>
    </svg>
  `;
}

function buildShellHtml() {
  return `
    <section class="section sales-section seo-section">
      <div class="section-header sales-header-row">
        <div>
          <div class="section-kicker">DAILY CYCLING SEO &amp; SEARCH TRENDS · 當日關鍵字分析 × 流量預測 × 7日／30日趨勢</div>
          <h2 class="section-title">全球不同地區自行車 SEO 關鍵字熱搜與流量預測</h2>
          <p class="section-desc">每日自動撈取歐洲（德・英・法・荷）、美洲（美・加）與亞太（台・日・澳）共 9 大市場、10 大自行車類別之即時 Google 熱搜關鍵字，於頁首提供當日關鍵字分析與未來 7 日／30 日搜尋流量預測。</p>
        </div>
        <div class="sales-meta-pill" id="seo-meta-pill">每日 07:00 CST 自動更新</div>
      </div>

      <!-- Hierarchical Region + Category + Search Slicers -->
      <div class="sales-slicer-card" id="seo-slicers"></div>

      <!-- TOP HERO: Daily Keyword Analysis + 7d/30d Traffic Forecast -->
      <div class="seo-brief-grid" id="seo-brief-anchor">
        <div class="sales-card seo-brief-card" id="seo-daily-analysis-card"></div>
        <div class="sales-card seo-brief-card" id="seo-traffic-forecast-card"></div>
      </div>

      <!-- Weekly Friday SEO Hot-Search Research Report -->
      <div class="sales-card" id="seo-friday-report-anchor" style="margin-bottom:18px;"></div>

      <!-- 4-Quadrant Matrix & 7d Tracking + 3d Forecast Motion Trajectory Animation -->
      <div class="sales-card seo-quad-card" id="seo-quadrant-anchor"></div>

      <!-- KPI Strip -->
      <div class="kpi-strip sales-kpi-strip" id="seo-kpi-strip"></div>

      <!-- Visual Overview: 7d vs 30d Category Bars + Country x Category Matrix -->
      <div class="sales-charts-grid" id="seo-overview-anchor">
        <div class="sales-card">
          <div class="sales-card-head">
            <div>
              <div class="sub-heading" id="seo-catbars-title">10 大自行車類別：7 日熱度 vs 30 日基準對比</div>
              <div class="sales-card-sub">深色條為近 7 日熱度、底條為 30 日基準；點擊任一類別可快速篩選下方表格</div>
            </div>
          </div>
          <div class="seo-cat-bars" id="seo-cat-bars"></div>
        </div>

        <div class="sales-card">
          <div class="sales-card-head">
            <div>
              <div class="sub-heading">跨地區 × 10 大車種 SEO 7 日熱度矩陣</div>
              <div class="sales-card-sub">顏色越深代表該國近 7 日搜尋熱度越高；點擊任一格可聚焦該國與類別</div>
            </div>
          </div>
          <div class="table-wrap" id="seo-matrix-wrap"></div>
        </div>
      </div>

      <!-- Main 7d / 30d SEO Trend Table -->
      <div class="sales-card sales-pivot-card" id="seo-table-anchor">
        <div class="sales-pivot-head">
          <div>
            <div class="sub-heading">7 日・30 日自行車 SEO 關鍵字趨勢與流量預測總表</div>
            <div class="sales-card-sub" id="seo-table-subtitle">點選欄位標題可自由排序；折線右側橘色區間為近 7 日走勢</div>
          </div>
          <div class="pivot-controls">
            <div class="seg-group" id="seo-tablemode-btns">
              <button class="tool-btn active" data-tmode="detail">地區 × 類別明細</button>
              <button class="tool-btn" data-tmode="summary">10 大類別彙總</button>
            </div>
            <select id="seo-sort-select" class="filter-select" aria-label="排序方式">
              <option value="score_7d">排序：7 日熱度（高→低）</option>
              <option value="forecast_7d_pct">排序：未來 7 日流量預測（高→低）</option>
              <option value="momentum_7v30_pct">排序：7日 vs 30日 飆升動能</option>
              <option value="wow_pct">排序：7日 vs 前7日 週變動</option>
              <option value="score_30d">排序：30 日基準熱度</option>
              <option value="wiki_7d">排序：7 日真實查詢量</option>
            </select>
            <button class="btn btn-accent" id="btn-export-seo-csv">匯出 SEO CSV</button>
          </div>
        </div>
        <div class="table-wrap" id="seo-table-wrap"></div>
      </div>

      <!-- Localized Google Hot Long-Tail Keywords Explorer -->
      <div class="sales-card sales-bulletins-card" id="seo-keywords-anchor">
        <div class="sales-card-head">
          <div>
            <div class="sub-heading" id="seo-kw-title">各地區即時 Google 熱搜長尾關鍵字（在地原文＋繁體中文）</div>
            <div class="sales-card-sub">點擊任一關鍵字可直接開啟 Google 搜尋結果頁（SERP）檢視排名與內容機會</div>
          </div>
        </div>
        <div class="seo-kw-grid" id="seo-kw-grid"></div>
      </div>

      <!-- Methodology Card -->
      <div class="sales-card sales-sources-card" id="seo-method-anchor">
        <div class="sub-heading">SEO 關鍵字趨勢資料來源與流量預測計算方法論</div>
        <p class="sales-method-text" id="seo-method-text"></p>
      </div>
    </section>
  `;
}

function renderSlicers() {
  const el = document.getElementById("seo-slicers");
  if (!el || !seoData) return;

  const regionTabs = [
    { id: "all", label: `🌐 全球 (${seoData.countries.length}國)` },
    ...seoData.regions.map((r) => {
      const cnt = seoData.countries.filter((c) => c.region === r.id).length;
      const flag = r.id === "europe" ? "🇪🇺" : r.id === "americas" ? "🌎" : "🌏";
      return { id: r.id, label: `${flag} ${r.name_zh} (${cnt}國)` };
    }),
  ];

  const visibleCountries =
    state.region === "all"
      ? seoData.countries
      : seoData.countries.filter((c) => c.region === state.region);

  const catPills = [
    { id: "all", label: "全部 10 類", icon: "📊", color: "#171715" },
    ...seoData.categories.map((c) => ({
      id: c.id,
      label: c.short_zh,
      icon: c.icon,
      color: c.color,
    })),
  ];

  el.innerHTML = `
    <div class="slicer-row">
      <div class="slicer-label">地理區域</div>
      <div class="slicer-pills" id="seo-region-pills">
        ${regionTabs
          .map(
            (t) =>
              `<button class="slicer-pill ${state.region === t.id ? "active" : ""}" data-region="${t.id}">${esc(t.label)}</button>`
          )
          .join("")}
      </div>
      <div class="slicer-year-wrap">
        <input type="search" id="seo-search-input" class="filter-input" value="${esc(state.search)}" placeholder="搜尋關鍵字、國家或類別（如 Lastenrad、電輔車）..." />
      </div>
    </div>

    <div class="slicer-row slicer-row-countries">
      <div class="slicer-label">${state.region === "all" ? "篩選國家" : `${REGION_META[state.region].short_zh}各國`}</div>
      <div class="slicer-pills" id="seo-country-pills">
        <button class="slicer-pill sub ${!state.countryIso ? "active" : ""}" data-iso="">全部${state.region === "all" ? " 9 國" : REGION_META[state.region].short_zh}</button>
        ${visibleCountries
          .map(
            (c) =>
              `<button class="slicer-pill sub ${state.countryIso === c.iso2 ? "active" : ""}" data-iso="${c.iso2}">${esc(c.name_zh)} <span class="pill-mini">${esc(c.lang_label)}</span></button>`
          )
          .join("")}
      </div>
    </div>

    <div class="slicer-row">
      <div class="slicer-label">SEO 主題</div>
      <div class="slicer-pills" id="seo-cat-pills">
        ${catPills
          .map(
            (p) => `
          <button class="slicer-pill cat ${state.category === p.id ? "active" : ""}" data-cat="${p.id}" style="--pill-accent:${p.color}">
            <span class="cat-dot" style="background:${p.color}"></span>${p.icon} ${esc(p.label)}
          </button>`
          )
          .join("")}
      </div>
    </div>
  `;

  el.querySelectorAll("#seo-region-pills .slicer-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.region = btn.dataset.region;
      state.countryIso = null;
      renderAll();
    });
  });

  el.querySelectorAll("#seo-country-pills .slicer-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const iso = btn.dataset.iso || null;
      state.countryIso = state.countryIso === iso ? null : iso;
      renderAll();
    });
  });

  el.querySelectorAll("#seo-cat-pills .slicer-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.category = btn.dataset.cat;
      renderAll();
    });
  });

  const searchInput = document.getElementById("seo-search-input");
  searchInput?.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderDailyBriefAndForecast();
    renderQuadrantMotion();
    renderKpis();
    renderTable();
    renderKeywordGrid();
  });
}

function renderDailyBriefAndForecast() {
  const analysisEl = document.getElementById("seo-daily-analysis-card");
  const forecastEl = document.getElementById("seo-traffic-forecast-card");
  if (!analysisEl || !forecastEl || !seoData) return;

  const rows = getFilteredRows();
  const scopeLabel = state.countryIso
    ? seoData.countries.find((c) => c.iso2 === state.countryIso)?.name_zh || state.countryIso
    : REGION_META[state.region]?.name_zh || "全球";
  const catLabel = state.category === "all" ? "全部 10 大類別" : getCategoryMeta(state.category).short_zh;

  if (!rows.length) {
    analysisEl.innerHTML = `<div class="sub-heading">當日關鍵字分析（${esc(seoData.date)}）</div><p class="sales-card-sub">目前篩選範圍無資料，請調整地區、車種或搜尋條件。</p>`;
    forecastEl.innerHTML = `<div class="sub-heading">未來 7 日／30 日搜尋流量預測</div><p class="sales-card-sub">無可供預測的樣本資料。</p>`;
    return;
  }

  const enriched = rows.map((r) => ({ r, fc: getRowForecast(r) }));
  const topHot = [...enriched].sort((a, b) => b.r.score_7d - a.r.score_7d)[0];
  const solid = enriched.filter((x) => x.fc.confidence_zh === "高" || x.fc.confidence_zh === "中");
  const topRisePool = solid.length ? solid : enriched;
  const topRise = [...topRisePool].sort(
    (a, b) => b.fc.forecast_7d_pct - a.fc.forecast_7d_pct || b.r.momentum_7v30_pct - a.r.momentum_7v30_pct
  )[0];

  const topHotKw = (topHot.r.top_keywords || [])[0] || { query: topHot.r.seed_query, query_zh: topHot.r.category_short };
  const topRiseKw = (topRise.r.top_keywords || [])[0] || { query: topRise.r.seed_query, query_zh: topRise.r.category_short };

  // Collect NEW keywords in current filtered scope
  const newKws = [];
  for (const { r } of [...enriched].sort((a, b) => b.r.score_7d - a.r.score_7d)) {
    for (const k of r.top_keywords || []) {
      if (k.is_new) {
        newKws.push({ ...k, country_zh: r.country_zh, region: r.region, category_short: r.category_short });
        if (newKws.length >= 8) break;
      }
    }
    if (newKws.length >= 8) break;
  }

  // Regional leaders (from current category filter across all regions so cross-region context is always clear)
  const regSource = getFilteredRows({ ignoreCountry: true });
  const regLeaders = seoData.regions
    .map((reg) => {
      const sub = regSource.filter((r) => r.region === reg.id);
      if (!sub.length) return null;
      const subEnr = sub.map((r) => ({ r, fc: getRowForecast(r) }));
      const hot = [...subEnr].sort((a, b) => b.r.score_7d - a.r.score_7d)[0];
      const grow = [...subEnr].sort((a, b) => b.fc.forecast_7d_pct - a.fc.forecast_7d_pct)[0];
      const avgFc = subEnr.reduce((s, x) => s + x.fc.forecast_7d_pct, 0) / subEnr.length;
      const kw = (hot.r.top_keywords || [])[0] || { query: hot.r.seed_query, query_zh: "" };
      return { reg, hot, grow, avgFc, kw };
    })
    .filter(Boolean);

  const avgFc7 = enriched.reduce((s, x) => s + x.fc.forecast_7d_pct, 0) / enriched.length;
  const avgFc30 = enriched.reduce((s, x) => s + x.fc.forecast_30d_pct, 0) / enriched.length;
  const avgBand = enriched.reduce((s, x) => s + x.fc.band_pct, 0) / enriched.length;
  const risingCnt = enriched.filter((x) => x.fc.forecast_7d_pct >= 3).length;
  const coolingCnt = enriched.filter((x) => x.fc.forecast_7d_pct <= -3).length;
  const flatCnt = enriched.length - risingCnt - coolingCnt;

  const overallSignal =
    avgFc7 >= 8 ? "強勢看漲" : avgFc7 >= 2.5 ? "溫和上升" : avgFc7 <= -6 ? "明顯回落" : avgFc7 <= -2.5 ? "小幅降溫" : "平穩分化";

  // Build aggregate 29-day complete actual series + 7-day forecast series for the chart
  const actualLen = 29;
  const aggActual = Array.from({ length: actualLen }, (_, i) => {
    const vals = enriched.map(({ r }) => {
      const arr = r.daily_30d || [];
      return Number(arr[i] ?? 0);
    });
    return vals.reduce((s, v) => s + v, 0) / Math.max(vals.length, 1);
  });
  const aggPred = Array.from({ length: 7 }, (_, i) => {
    const vals = enriched.map(({ fc }) => Number(fc.daily_forecast_7d?.[i] ?? 0));
    return vals.reduce((s, v) => s + v, 0) / Math.max(vals.length, 1);
  });

  // Top 5 forecast growth opportunities (favor high/medium confidence + strong projected growth)
  const confScore = { 高: 2, 中: 1, 觀察: 0 };
  const topForecasts = [...enriched]
    .sort((a, b) => {
      const sa = (confScore[a.fc.confidence_zh] || 0) * 6 + a.fc.forecast_7d_pct * 0.7 + a.r.score_7d * 0.25;
      const sb = (confScore[b.fc.confidence_zh] || 0) * 6 + b.fc.forecast_7d_pct * 0.7 + b.r.score_7d * 0.25;
      return sb - sa;
    })
    .slice(0, 5);

  const kwLinkHtml = (kwObj) => {
    const q = kwObj?.query || "";
    const zh = kwObj?.query_zh && kwObj.query_zh.toLowerCase() !== q.toLowerCase() ? `（${esc(kwObj.query_zh)}）` : "";
    return `<a class="seo-inline-kw" href="https://www.google.com/search?q=${encodeURIComponent(q)}" target="_blank" rel="noopener">「${esc(q)}」${zh} ↗</a>`;
  };

  analysisEl.innerHTML = `
    <div class="seo-brief-head">
      <div>
        <div class="section-kicker" style="margin-bottom:2px;">TODAY'S KEYWORD INTELLIGENCE · ${esc(seoData.date)}</div>
        <h3 class="seo-brief-title">當日 SEO 關鍵字深度分析</h3>
      </div>
      <span class="badge badge-neutral">${esc(scopeLabel)} · ${esc(catLabel)}</span>
    </div>

    <div class="seo-brief-bullets">
      <div class="seo-brief-bullet">
        <span class="seo-bullet-tag hot">流量主力</span>
        <div>
          <strong>${esc(topHot.r.country_zh)}「${esc(topHot.r.category_short)}」</strong>今日 7 日熱度 <strong>${topHot.r.score_7d.toFixed(1)}</strong> 居冠，主打長尾詞為 ${kwLinkHtml(topHotKw)}，近 7 日新聞 ${topHot.r.news_7d} 則、真實查詢 ${fmtCompactNum(topHot.r.wiki_7d)} 次。
        </div>
      </div>
      <div class="seo-brief-bullet">
        <span class="seo-bullet-tag rise">飆升焦點</span>
        <div>
          <strong>${esc(topRise.r.country_zh)}「${esc(topRise.r.category_short)}」</strong>預估未來 7 日流量變動 <strong>${fmtSignedPct(topRise.fc.forecast_7d_pct)}</strong>（信心度：${esc(topRise.fc.confidence_zh)}），建議優先搶攻 ${kwLinkHtml(topRiseKw)}。
        </div>
      </div>
      <div class="seo-brief-bullet">
        <span class="seo-bullet-tag action">格局判讀</span>
        <div>
          目前範圍共 <strong>${enriched.length}</strong> 組市場×車種，其中 <strong style="color:var(--verified);">${risingCnt} 組看漲</strong>、${flatCnt} 組持平、<strong style="color:var(--danger);">${coolingCnt} 組降溫</strong>；整體呈「<strong>${esc(overallSignal)}</strong>」格局。
        </div>
      </div>
    </div>

    ${
      regLeaders.length
        ? `<div class="seo-reg-mini-grid">
            ${regLeaders
              .map(
                ({ reg, hot, grow, avgFc, kw }) => `
              <button type="button" class="seo-reg-mini-card ${state.region === reg.id ? "active" : ""}" data-brief-region="${esc(reg.id)}">
                <div class="seo-reg-mini-top">
                  <strong>${esc(reg.name_zh)}</strong>
                  ${deltaBadgeHtml(avgFc)}
                </div>
                <div class="seo-reg-mini-row">最熱：<strong>${esc(hot.r.country_zh)}·${esc(hot.r.category_short)}</strong>（${hot.r.score_7d.toFixed(0)}）</div>
                <div class="seo-reg-mini-kw" title="${esc(kw.query)}">${esc(kw.query)}</div>
                <div class="seo-reg-mini-row">成長王：${esc(grow.r.country_zh)}·${esc(grow.r.category_short)} ${fmtSignedPct(grow.fc.forecast_7d_pct)}</div>
              </button>`
              )
              .join("")}
          </div>`
        : ""
    }

    <div class="seo-new-strip">
      <div class="seo-new-strip-title">
        <span class="badge badge-new">NEW</span> 今日新進榜長尾熱搜詞（較前一日新出現 ${newKws.length} 筆）
      </div>
      <div class="seo-kw-pills-wrap">
        ${
          newKws.length
            ? newKws
                .map((k) => {
                  const showZh = k.query_zh && k.query_zh.toLowerCase() !== k.query.toLowerCase();
                  return `<a class="seo-kw-pill" href="https://www.google.com/search?q=${encodeURIComponent(k.query)}" target="_blank" rel="noopener">
                    <span class="bul-tag ${esc(k.region)}">${esc(k.country_zh)}</span>
                    <strong>${esc(k.query)}</strong>
                    ${showZh ? `<small>${esc(k.query_zh)}</small>` : ""}
                  </a>`;
                })
                .join("")
            : `<span style="font-size:12px;color:var(--ink-muted);">今日篩選範圍內熱搜結構穩定，尚無新進榜長尾詞。</span>`
        }
      </div>
    </div>
  `;

  forecastEl.innerHTML = `
    <div class="seo-brief-head">
      <div>
        <div class="section-kicker" style="margin-bottom:2px;">7-DAY &amp; 30-DAY TRAFFIC FORECAST · 阻尼趨勢預測模型</div>
        <h3 class="seo-brief-title">未來 7 日／30 日搜尋流量預測</h3>
      </div>
      <span class="seo-delta ${forecastSignalClass(overallSignal)}">${esc(overallSignal)}</span>
    </div>

    <div class="seo-fc-metrics">
      <div class="seo-fc-metric">
        <div class="seo-fc-metric-lbl">未來 7 日流量預估</div>
        <div class="seo-fc-metric-val">${deltaBadgeHtml(avgFc7, true)}</div>
        <div class="seo-fc-metric-sub">信賴區間 ±${avgBand.toFixed(1)}%</div>
      </div>
      <div class="seo-fc-metric">
        <div class="seo-fc-metric-lbl">未來 30 日趨勢預估</div>
        <div class="seo-fc-metric-val">${deltaBadgeHtml(avgFc30)}</div>
        <div class="seo-fc-metric-sub">含均值回歸修正</div>
      </div>
      <div class="seo-fc-metric">
        <div class="seo-fc-metric-lbl">看漲／降溫市場比</div>
        <div class="seo-fc-metric-val mono"><strong>${risingCnt}</strong> / ${coolingCnt}</div>
        <div class="seo-fc-metric-sub">平穩 ${flatCnt} 組</div>
      </div>
    </div>

    <div class="seo-fc-chart-box">
      <div class="seo-fc-chart-legend">
        <span><i class="lg-solid"></i> 近 30 日實測日均熱度</span>
        <span><i class="lg-dash ${avgFc7 >= 0 ? "pos" : "neg"}"></i> 未來 7 日預測路徑與信賴區間</span>
      </div>
      ${buildForecastTrajectorySvg(aggActual, aggPred, avgBand, avgFc7 >= 0)}
    </div>

    <div class="seo-fc-top-title">未來 7 日流量潛力 Top 5 預測（點擊可聚焦該市場與車種）</div>
    <div class="table-wrap">
      <table class="data-table seo-fc-mini-table">
        <thead>
          <tr>
            <th>市場 × 車種</th>
            <th class="num-col">熱度預測</th>
            <th class="num-col">7日預估</th>
            <th class="num-col">訊號／信心</th>
            <th>建議搶攻關鍵字</th>
          </tr>
        </thead>
        <tbody>
          ${topForecasts
            .map(({ r, fc }) => {
              const kw = (r.top_keywords || [])[0] || { query: r.seed_query, query_zh: "" };
              return `
                <tr class="seo-fc-pick-row" data-fc-iso="${esc(r.country_iso2)}" data-fc-cat="${esc(r.category_id)}">
                  <td><span class="bul-tag ${esc(r.region)}">${esc(r.country_zh)}</span> <strong>${esc(r.category_short)}</strong></td>
                  <td class="num-col mono">${r.score_7d.toFixed(0)} → <strong>${fc.forecast_score_7d.toFixed(0)}</strong></td>
                  <td class="num-col">${deltaBadgeHtml(fc.forecast_7d_pct)}</td>
                  <td class="num-col">
                    <span class="seo-delta ${forecastSignalClass(fc.trend_signal)}">${esc(fc.trend_signal)}</span>
                    <span class="seo-conf-pill">${esc(fc.confidence_zh)}</span>
                  </td>
                  <td>
                    <a class="seo-inline-kw" href="https://www.google.com/search?q=${encodeURIComponent(kw.query)}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${esc(kw.query)} ↗</a>
                  </td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;

  analysisEl.querySelectorAll("[data-brief-region]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const reg = btn.dataset.briefRegion;
      state.region = state.region === reg ? "all" : reg;
      state.countryIso = null;
      renderAll();
    });
  });

  forecastEl.querySelectorAll(".seo-fc-pick-row").forEach((tr) => {
    tr.addEventListener("click", () => {
      const iso = tr.dataset.fcIso;
      const cid = tr.dataset.fcCat;
      const cObj = seoData.countries.find((c) => c.iso2 === iso);
      if (state.countryIso === iso && state.category === cid) {
        state.countryIso = null;
        state.category = "all";
      } else {
        if (cObj) state.region = cObj.region;
        state.countryIso = iso;
        state.category = cid;
      }
      renderAll();
    });
  });
}

function renderKpis() {
  const pill = document.getElementById("seo-meta-pill");
  if (pill && seoData) {
    pill.textContent = `每日 07:00 CST 自動更新 · 7日(${seoData.window_7d}) / 30日(${seoData.window_30d})`;
  }

  const el = document.getElementById("seo-kpi-strip");
  if (!el || !seoData) return;

  const rows = getFilteredRows();
  if (!rows.length) {
    el.innerHTML = `<div class="kpi-card"><div class="kpi-label">篩選結果</div><div class="kpi-value">0</div><div class="kpi-sub">請調整搜尋關鍵字或地區條件</div></div>`;
    return;
  }

  const top7d = [...rows].sort((a, b) => b.score_7d - a.score_7d)[0];
  const topRise = [...rows].sort((a, b) => b.momentum_7v30_pct - a.momentum_7v30_pct)[0];
  const top30d = [...rows].sort((a, b) => b.score_30d - a.score_30d)[0];
  const totalKws = rows.reduce((s, r) => s + (r.top_keywords?.length || 0), 0);
  const newKws = rows.reduce((s, r) => s + (r.new_keywords_count || 0), 0);

  el.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">近 7 日熱度最高主題</div>
      <div class="kpi-value kpi-value-sm">${esc(top7d.country_zh)} · ${esc(top7d.category_short)} <span class="kpi-yoy accent">${top7d.score_7d}</span></div>
      <div class="kpi-sub">種子詞「${esc(top7d.seed_query)}」· 7日新聞 ${top7d.news_7d} 則 / 查詢 ${fmtCompactNum(top7d.wiki_7d)}</div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">7日 vs 30日 飆升最快（動能冠軍）</div>
      <div class="kpi-value kpi-value-sm">${esc(topRise.country_zh)} · ${esc(topRise.category_short)} ${deltaBadgeHtml(topRise.momentum_7v30_pct, true)}</div>
      <div class="kpi-sub">7日對比前7日週變動：${fmtSignedPct(topRise.wow_pct)}</div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">30 日基準熱度冠軍</div>
      <div class="kpi-value kpi-value-sm">${esc(top30d.country_zh)} · ${esc(top30d.category_short)} <span class="kpi-yoy neutral">${top30d.score_30d}</span></div>
      <div class="kpi-sub">30 日累計查詢 ${fmtCompactNum(top30d.wiki_30d)} · 新聞提及 ${top30d.news_30d} 則</div>
    </div>

    <div class="kpi-card">
      <div class="kpi-label">即時 Google 熱搜關鍵字數</div>
      <div class="kpi-value">${totalKws}${newKws > 0 ? ` <span class="badge badge-new">+${newKws} NEW</span>` : ""}</div>
      <div class="kpi-sub">涵蓋 ${rows.length} 組「國家 × 車種」在地化長尾熱搜詞</div>
    </div>
  `;
}

function renderCategoryBars() {
  const el = document.getElementById("seo-cat-bars");
  const titleEl = document.getElementById("seo-catbars-title");
  if (!el || !seoData) return;

  const baseRows = getFilteredRows({ ignoreCategory: true });
  const scopeLabel = state.countryIso
    ? seoData.countries.find((c) => c.iso2 === state.countryIso)?.name_zh || ""
    : REGION_META[state.region].name_zh;
  if (titleEl) titleEl.textContent = `${scopeLabel} · 10 大自行車類別「7 日 vs 30 日」熱度對比`;

  const agg = seoData.categories.map((cat) => {
    const sub = baseRows.filter((r) => r.category_id === cat.id);
    const n = Math.max(sub.length, 1);
    const avg7 = sub.reduce((s, r) => s + r.score_7d, 0) / n;
    const avg30 = sub.reduce((s, r) => s + r.score_30d, 0) / n;
    const avgMom = sub.reduce((s, r) => s + r.momentum_7v30_pct, 0) / n;
    return { ...cat, avg7, avg30, avgMom };
  });

  agg.sort((a, b) => b.avg7 - a.avg7);

  el.innerHTML = agg
    .map(
      (c) => `
      <button class="seo-cbar-row ${state.category === c.id ? "selected" : ""}" data-cat="${c.id}">
        <div class="seo-cbar-lbl">${c.icon} <strong>${esc(c.short_zh)}</strong></div>
        <div class="seo-cbar-tracks">
          <div class="seo-cbar-track30" title="30日基準：${c.avg30.toFixed(1)}">
            <div class="seo-cbar-fill30" style="width:${c.avg30.toFixed(1)}%"></div>
          </div>
          <div class="seo-cbar-track7" title="7日熱度：${c.avg7.toFixed(1)}">
            <div class="seo-cbar-fill7" style="width:${c.avg7.toFixed(1)}%;background:${c.color}"></div>
          </div>
        </div>
        <div class="seo-cbar-nums">
          <span class="mono-7d">${c.avg7.toFixed(1)}</span>
          <span class="mono-30d">/${c.avg30.toFixed(0)}</span>
          ${deltaBadgeHtml(c.avgMom)}
        </div>
      </button>`
    )
    .join("");

  el.querySelectorAll(".seo-cbar-row").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cid = btn.dataset.cat;
      state.category = state.category === cid ? "all" : cid;
      renderAll();
    });
  });
}

function renderMatrix() {
  const wrap = document.getElementById("seo-matrix-wrap");
  if (!wrap || !seoData) return;

  const countries =
    state.region === "all"
      ? seoData.countries
      : seoData.countries.filter((c) => c.region === state.region);

  const rowMap = new Map(seoData.rows.map((r) => [`${r.country_iso2}:${r.category_id}`, r]));

  wrap.innerHTML = `
    <table class="data-table seo-matrix-table">
      <thead>
        <tr>
          <th>地區</th>
          ${seoData.categories.map((c) => `<th title="${esc(c.name_zh)}">${c.icon}<br/><small>${esc(c.short_zh.slice(0, 3))}</small></th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${countries
          .map(
            (c) => `
          <tr class="${state.countryIso === c.iso2 ? "pivot-selected-row" : ""}">
            <td class="seo-mx-country"><strong>${esc(c.name_zh)}</strong></td>
            ${seoData.categories
              .map((cat) => {
                const r = rowMap.get(`${c.iso2}:${cat.id}`);
                const s7 = r ? r.score_7d : 0;
                const alpha = Math.max(0.06, ((s7 - 15) / 85) * 0.55);
                const isActive = state.countryIso === c.iso2 && state.category === cat.id;
                return `
                  <td class="seo-mx-cell ${isActive ? "active" : ""}" data-mx-iso="${c.iso2}" data-mx-cat="${cat.id}"
                    style="background:rgba(200,75,40,${alpha.toFixed(2)})"
                    title="${esc(c.name_zh)} × ${esc(cat.name_zh)}：7日 ${s7} / 30日 ${r?.score_30d || 0} (${fmtSignedPct(r?.momentum_7v30_pct)})">
                    ${Math.round(s7)}
                  </td>`;
              })
              .join("")}
          </tr>`
          )
          .join("")}
      </tbody>
    </table>
  `;

  wrap.querySelectorAll(".seo-mx-cell").forEach((td) => {
    td.addEventListener("click", () => {
      const iso = td.dataset.mxIso;
      const cid = td.dataset.mxCat;
      if (state.countryIso === iso && state.category === cid) {
        state.countryIso = null;
        state.category = "all";
      } else {
        state.countryIso = iso;
        state.category = cid;
      }
      renderAll();
    });
  });
}

function getSortedTableData() {
  const rows = getFilteredRows().map((r) => {
    const fc = getRowForecast(r);
    return {
      ...r,
      forecast_7d_pct: fc.forecast_7d_pct,
      forecast_30d_pct: fc.forecast_30d_pct,
      forecast_score_7d: fc.forecast_score_7d,
      forecast_band_pct: fc.band_pct,
      forecast_signal: fc.trend_signal,
      forecast_conf: fc.confidence_zh,
    };
  });
  const dir = state.sortDir === "asc" ? 1 : -1;

  if (state.tableMode === "summary") {
    const byCat = new Map();
    rows.forEach((r) => {
      if (!byCat.has(r.category_id)) byCat.set(r.category_id, []);
      byCat.get(r.category_id).push(r);
    });
    const list = Array.from(byCat.entries()).map(([catId, group]) => {
      const n = group.length;
      const daily30d = Array.from({ length: 30 }, (_, i) =>
        Math.round(group.reduce((s, r) => s + (r.daily_30d?.[i] || 0), 0) / n)
      );
      const topKws = [];
      const seen = new Set();
      group.forEach((r) => {
        (r.top_keywords || []).slice(0, 2).forEach((k) => {
          const key = k.query.toLowerCase();
          if (!seen.has(key) && topKws.length < 5) {
            seen.add(key);
            topKws.push({ ...k, country_zh: r.country_zh });
          }
        });
      });
      const avgFc7 = Number((group.reduce((s, r) => s + r.forecast_7d_pct, 0) / n).toFixed(1));
      const avgFc30 = Number((group.reduce((s, r) => s + r.forecast_30d_pct, 0) / n).toFixed(1));
      const avgFcScore = Number((group.reduce((s, r) => s + r.forecast_score_7d, 0) / n).toFixed(1));
      const avgBand = Number((group.reduce((s, r) => s + r.forecast_band_pct, 0) / n).toFixed(1));
      const sig =
        avgFc7 >= 12 ? "強勢看漲" : avgFc7 >= 3 ? "溫和上升" : avgFc7 <= -8 ? "明顯回落" : avgFc7 <= -3 ? "小幅降溫" : "平穩持平";
      return {
        isSummary: true,
        category_id: catId,
        category_zh: group[0].category_zh,
        category_short: group[0].category_short,
        countries_count: n,
        score_7d: Number((group.reduce((s, r) => s + r.score_7d, 0) / n).toFixed(1)),
        score_30d: Number((group.reduce((s, r) => s + r.score_30d, 0) / n).toFixed(1)),
        wow_pct: Number((group.reduce((s, r) => s + r.wow_pct, 0) / n).toFixed(1)),
        momentum_7v30_pct: Number((group.reduce((s, r) => s + r.momentum_7v30_pct, 0) / n).toFixed(1)),
        forecast_7d_pct: avgFc7,
        forecast_30d_pct: avgFc30,
        forecast_score_7d: avgFcScore,
        forecast_band_pct: avgBand,
        forecast_signal: sig,
        forecast_conf: "跨國均值",
        wiki_7d: group.reduce((s, r) => s + r.wiki_7d, 0),
        wiki_30d: group.reduce((s, r) => s + r.wiki_30d, 0),
        news_7d: group.reduce((s, r) => s + r.news_7d, 0),
        news_30d: group.reduce((s, r) => s + r.news_30d, 0),
        daily_30d: daily30d,
        top_keywords: topKws,
      };
    });
    list.sort((a, b) => ((a[state.sortBy] || 0) - (b[state.sortBy] || 0)) * dir);
    return list;
  }

  const copy = [...rows];
  copy.sort((a, b) => ((a[state.sortBy] || 0) - (b[state.sortBy] || 0)) * dir);
  return copy;
}

function renderTable() {
  const wrap = document.getElementById("seo-table-wrap");
  const subEl = document.getElementById("seo-table-subtitle");
  if (!wrap || !seoData) return;

  const list = getSortedTableData();
  if (subEl) {
    subEl.textContent = `7 日區間：${seoData.window_7d} ｜ 30 日區間：${seoData.window_30d} ｜ 顯示 ${list.length} 列（折線右側橘色區為近 7 日）`;
  }

  if (!list.length) {
    wrap.innerHTML = `<div style="padding:26px;text-align:center;color:var(--ink-muted);">查無符合篩選條件的 SEO 關鍵字資料。</div>`;
    return;
  }

  const sortArrow = (col) =>
    state.sortBy === col ? (state.sortDir === "desc" ? " ↓" : " ↑") : "";

  wrap.innerHTML = `
    <table class="data-table seo-table">
      <thead>
        <tr>
          ${state.tableMode === "detail" ? `<th style="width:94px;">地區／國家</th>` : ""}
          <th style="width:142px;">自行車 SEO 類別</th>
          <th class="num-col sortable" data-sort="score_7d" style="width:88px;">7日熱度${sortArrow("score_7d")}</th>
          <th class="num-col sortable" data-sort="score_30d" style="width:84px;">30日基準${sortArrow("score_30d")}</th>
          <th class="num-col sortable" data-sort="wow_pct" style="width:90px;">7日週變動${sortArrow("wow_pct")}</th>
          <th class="num-col sortable" data-sort="momentum_7v30_pct" style="width:98px;">7日 vs 30日${sortArrow("momentum_7v30_pct")}</th>
          <th class="num-col sortable" data-sort="forecast_7d_pct" style="width:112px;">未來7日預測${sortArrow("forecast_7d_pct")}</th>
          <th class="num-col sortable" data-sort="wiki_7d" style="width:110px;">7日 / 30日聲量${sortArrow("wiki_7d")}</th>
          <th style="width:120px;">30日每日走勢</th>
          <th>即時 Google 熱搜關鍵字（在地詞 → 中文）</th>
        </tr>
      </thead>
      <tbody>
        ${list
          .map((r) => {
            const cat = getCategoryMeta(r.category_id);
            const kwHtml = (r.top_keywords || [])
              .slice(0, 4)
              .map((k) => {
                const showZh = k.query_zh && k.query_zh.toLowerCase() !== k.query.toLowerCase();
                const gUrl = `https://www.google.com/search?q=${encodeURIComponent(k.query)}`;
                return `
                  <a class="seo-kw-pill" href="${gUrl}" target="_blank" rel="noopener" title="點擊開啟 Google 搜尋「${esc(k.query)}」">
                    ${k.is_new ? '<span class="badge badge-new">NEW</span>' : ""}
                    <strong>${esc(k.query)}</strong>
                    ${showZh ? `<small>${esc(k.query_zh)}</small>` : ""}
                  </a>`;
              })
              .join("");

            return `
              <tr>
                ${
                  state.tableMode === "detail"
                    ? `<td>
                        <div class="seo-tbl-country"><strong>${esc(r.country_zh)}</strong> <span class="bul-tag ${esc(r.region)}">${esc(r.country_iso2)}</span></div>
                        <div class="seo-tbl-sub">${esc(r.lang_label)}</div>
                      </td>`
                    : ""
                }
                <td>
                  <div class="seo-tbl-cat"><span class="cat-dot" style="background:${cat.color}"></span>${cat.icon} <strong>${esc(r.category_short)}</strong></div>
                  <div class="seo-tbl-sub">${r.isSummary ? `涵蓋 ${r.countries_count} 國平均` : `種子詞：${esc(r.seed_query)}`}</div>
                </td>
                <td class="num-col">
                  <div class="seo-score-cell">
                    <strong class="mono">${r.score_7d.toFixed(1)}</strong>
                    <div class="seo-mini-bar"><span style="width:${r.score_7d}%;background:${cat.color}"></span></div>
                  </div>
                </td>
                <td class="num-col mono">${r.score_30d.toFixed(1)}</td>
                <td class="num-col">${deltaBadgeHtml(r.wow_pct)}</td>
                <td class="num-col">${deltaBadgeHtml(r.momentum_7v30_pct, true)}</td>
                <td class="num-col" title="預測 7 日熱度 ${r.forecast_score_7d}（信賴區間 ±${r.forecast_band_pct}%，信心度：${r.forecast_conf}）">
                  ${deltaBadgeHtml(r.forecast_7d_pct)}
                  <div class="seo-tbl-sub">${esc(r.forecast_signal)} · ${esc(r.forecast_conf)}</div>
                </td>
                <td class="num-col">
                  <div class="mono" style="font-size:12px;">${fmtCompactNum(r.wiki_7d)} / ${fmtCompactNum(r.wiki_30d)}</div>
                  <div class="seo-tbl-sub">新聞 ${r.news_7d} / ${r.news_30d} 則</div>
                </td>
                <td>${sparklineSvg(r.daily_30d, cat.color)}</td>
                <td><div class="seo-kw-pills-wrap">${kwHtml || '<span style="color:var(--ink-muted);font-size:11.5px;">—</span>'}</div></td>
              </tr>`;
          })
          .join("")}
      </tbody>
    </table>
  `;

  wrap.querySelectorAll("th.sortable").forEach((th) => {
    th.addEventListener("click", () => {
      const col = th.dataset.sort;
      if (state.sortBy === col) {
        state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      } else {
        state.sortBy = col;
        state.sortDir = "desc";
      }
      const sel = document.getElementById("seo-sort-select");
      if (sel) sel.value = state.sortBy;
      renderTable();
    });
  });
}

function renderKeywordGrid() {
  const grid = document.getElementById("seo-kw-grid");
  const titleEl = document.getElementById("seo-kw-title");
  if (!grid || !seoData) return;

  const rows = getFilteredRows()
    .filter((r) => (r.top_keywords || []).length > 0)
    .sort((a, b) => b.score_7d - a.score_7d)
    .slice(0, 18);

  if (titleEl) {
    const scope = state.countryIso
      ? seoData.countries.find((c) => c.iso2 === state.countryIso)?.name_zh
      : REGION_META[state.region].name_zh;
    titleEl.textContent = `${scope} · 即時 Google 熱搜長尾關鍵字矩陣（在地詞＋中文翻譯）`;
  }

  grid.innerHTML = rows
    .map((r) => {
      const cat = getCategoryMeta(r.category_id);
      return `
        <div class="seo-kw-card">
          <div class="seo-kw-card-head">
            <span><span class="bul-tag ${esc(r.region)}">${esc(r.country_zh)}</span> ${cat.icon} <strong>${esc(r.category_short)}</strong></span>
            <span class="mono" style="font-size:11.5px;color:var(--ink-secondary);">7日 ${r.score_7d.toFixed(1)}</span>
          </div>
          <div class="seo-kw-card-list">
            ${(r.top_keywords || [])
              .map((k, idx) => {
                const showZh = k.query_zh && k.query_zh.toLowerCase() !== k.query.toLowerCase();
                const gUrl = `https://www.google.com/search?q=${encodeURIComponent(k.query)}`;
                return `
                  <a class="seo-kw-item" href="${gUrl}" target="_blank" rel="noopener">
                    <span class="kw-rank">${idx + 1}</span>
                    <span class="kw-text">
                      <strong>${esc(k.query)}</strong>
                      ${showZh ? `<small>${esc(k.query_zh)}</small>` : ""}
                    </span>
                    ${k.is_new ? '<span class="badge badge-new">NEW</span>' : '<span class="kw-ext">↗</span>'}
                  </a>`;
              })
              .join("")}
          </div>
        </div>`;
    })
    .join("");
}

function exportSeoCsv() {
  const list = getSortedTableData();
  const headers = [
    "國家",
    "區域",
    "自行車SEO類別",
    "在地種子詞",
    "7日熱度指數",
    "30日基準指數",
    "7日週變動(%)",
    "7日vs30日動能(%)",
    "未來7日預測熱度",
    "未來7日流量預測(%)",
    "未來30日趨勢預測(%)",
    "預測訊號",
    "預測信心度",
    "7日真實查詢量",
    "30日真實查詢量",
    "7日新聞提及",
    "30日新聞提及",
    "即時Google熱搜詞",
  ];
  const lines = [headers.map((h) => `"${h}"`).join(",")];
  list.forEach((r) => {
    const kws = (r.top_keywords || []).map((k) => k.query).join(" | ");
    const row = [
      r.isSummary ? "跨國彙總" : r.country_zh,
      r.isSummary ? REGION_META[state.region].short_zh : r.region,
      r.category_zh,
      r.seed_query || "",
      r.score_7d,
      r.score_30d,
      r.wow_pct,
      r.momentum_7v30_pct,
      r.forecast_score_7d,
      r.forecast_7d_pct,
      r.forecast_30d_pct,
      r.forecast_signal,
      r.forecast_conf,
      r.wiki_7d,
      r.wiki_30d,
      r.news_7d,
      r.news_30d,
      kws,
    ];
    lines.push(row.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(","));
  });

  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `cycling_seo_trends_forecast_${seoData?.date || "latest"}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindStaticSeoControls() {
  document.querySelectorAll("#seo-tablemode-btns .tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tableMode = btn.dataset.tmode;
      document.querySelectorAll("#seo-tablemode-btns .tool-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.tmode === state.tableMode)
      );
      renderTable();
    });
  });

  document.getElementById("seo-sort-select")?.addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    state.sortDir = "desc";
    renderTable();
  });

  document.getElementById("btn-export-seo-csv")?.addEventListener("click", exportSeoCsv);
}

function renderQuadrantMotion() {
  const el = document.getElementById("seo-quadrant-anchor");
  if (!el || !seoData) return;
  if (!quadrantChart) {
    quadrantChart = new SeoQuadrantMotionChart(el, {
      onSelectFilter: (row) => {
        state.region = row.region;
        state.countryIso = row.country_iso2;
        state.category = row.category_id;
        renderAll();
        document.getElementById("seo-table-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" });
      },
    });
  }
  quadrantChart.update(getFilteredRows(), getRowForecast, getCategoryMeta, seoData.date_keys_30d || []);
}

function renderAll() {
  renderSlicers();
  renderDailyBriefAndForecast();
  renderQuadrantMotion();
  renderKpis();
  renderCategoryBars();
  renderMatrix();
  renderTable();
  renderKeywordGrid();
}

let weeklyReportData = null;

function renderWeeklyFridayReport() {
  const el = document.getElementById("seo-friday-report-anchor");
  if (!el) return;
  if (!weeklyReportData) {
    el.innerHTML = `<div style="font-size:12.5px;color:var(--ink-muted);">尚無每週五 SEO 熱門搜尋調研報告。</div>`;
    return;
  }
  const r = weeklyReportData;
  const cyc = r.cycling_seo || {};
  const mm = r.micromobility_seo || {};
  const bc = r.bicycle_cluster_highlights || [];
  const recs = r.recommendations || [];
  const fmtP = (v) => `${Number(v || 0) >= 0 ? "+" : ""}${Number(v || 0).toFixed(1)}%`;

  el.innerHTML = `
    <div class="sales-card-head" style="align-items:flex-start;flex-wrap:wrap;gap:10px;">
      <div>
        <div class="section-kicker" style="margin-bottom:2px;">WEEKLY FRIDAY SEO RESEARCH REPORT · 每週五 SEO 熱門搜尋調研報告</div>
        <div class="sub-heading">${esc(r.title || "每週五 SEO 熱門搜尋調研報告")}</div>
        <div class="sales-card-sub">產出時間：${esc(r.generated_at_cst || r.date)} ｜ ${esc(r.schedule_note || "每週五 08:30 CST 自動產出")} ｜ 整合自行車 SEO、微型移動 SEO、CES 2027 與 Bicycle Cluster 供應鏈動態</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <a class="btn btn-accent btn-sm" href="${esc(r.markdown_file || "data/weekly_seo_report.md")}" download="weekly_seo_report_${esc(r.date || "latest")}.md">下載調研報告 (.md)</a>
        <button type="button" class="btn btn-sm" id="btn-toggle-friday-md">展開完整報告正文</button>
      </div>
    </div>

    <ul class="mmd-summary-list" style="margin-bottom:12px;">
      ${(r.executive_summary || []).map((line) => `<li>${esc(line)}</li>`).join("")}
    </ul>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-bottom:12px;">
      <div style="padding:11px 13px;border:1px solid var(--border-hairline);border-radius:8px;background:var(--bg-canvas);">
        <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;">🚲 自行車 SEO 飆升前 4 名（全球 7日 ${fmtP(cyc.global_forecast_7d_pct)}）</div>
        ${(cyc.top_surgers || [])
          .slice(0, 4)
          .map(
            (x) =>
              `<div style="font-size:12px;line-height:1.55;">• <strong>${esc(x.country_zh)}·${esc(x.category_short)}</strong> <span class="mono" style="color:var(--verified);">${fmtP(x.forecast_7d_pct)}</span> — ${esc(x.top_keyword)}</div>`
          )
          .join("")}
      </div>
      <div style="padding:11px 13px;border:1px solid var(--border-hairline);border-radius:8px;background:var(--bg-canvas);">
        <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;">🛴 微型移動 SEO 飆升前 4 名（全球 7日 ${fmtP(mm.global_forecast_7d_pct)}）</div>
        ${(mm.top_surgers || [])
          .slice(0, 4)
          .map(
            (x) =>
              `<div style="font-size:12px;line-height:1.55;">• <strong>${esc(x.country_zh)}·${esc(x.category_short)}</strong> <span class="mono" style="color:#0e7490;">${fmtP(x.forecast_7d_pct)}</span> — ${esc(x.top_keyword)}</div>`
          )
          .join("")}
      </div>
      <div style="padding:11px 13px;border:1px solid var(--border-hairline);border-radius:8px;background:var(--bg-canvas);">
        <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;">🏭 Bicycle Cluster B2B 供應鏈焦點（<a href="https://www.bicyclecluster.com/analytics" target="_blank" rel="noopener">前往網站 ↗</a>）</div>
        ${bc
          .slice(0, 4)
          .map(
            (x) =>
              `<div style="font-size:12px;line-height:1.55;">• <a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title_zh || x.title)}</a></div>`
          )
          .join("") || `<div style="font-size:12px;color:var(--ink-muted);">暫無公開新聞</div>`}
      </div>
    </div>

    ${
      recs.length
        ? `<div style="padding:10px 13px;border-radius:8px;background:rgba(200,75,40,0.06);border:1px solid rgba(200,75,40,0.18);font-size:12.5px;line-height:1.6;">
            <strong>本週行動建議：</strong>
            <ol style="margin:4px 0 0;padding-left:18px;">${recs.map((rc) => `<li>${esc(rc)}</li>`).join("")}</ol>
          </div>`
        : ""
    }

    <pre id="seo-friday-md-box" class="hidden" style="margin-top:12px;padding:14px;border-radius:8px;background:var(--bg-canvas);border:1px solid var(--border-hairline);font-size:12px;line-height:1.6;white-space:pre-wrap;overflow-x:auto;max-height:460px;">${esc(r.markdown || "")}</pre>
  `;

  const toggleBtn = document.getElementById("btn-toggle-friday-md");
  const mdBox = document.getElementById("seo-friday-md-box");
  toggleBtn?.addEventListener("click", () => {
    if (!mdBox) return;
    const isHidden = mdBox.classList.toggle("hidden");
    toggleBtn.textContent = isHidden ? "展開完整報告正文" : "收合完整報告正文";
  });
}

export async function mountSeoDashboard(containerEl) {
  mountEl = containerEl;
  if (initialized) return;
  initialized = true;
  mountEl.innerHTML = buildShellHtml();

  try {
    const [res, repRes] = await Promise.all([
      fetch(`data/seo_trends.json?t=${Date.now()}`),
      fetch(`data/weekly_seo_report.json?t=${Date.now()}`).catch(() => null),
    ]);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    seoData = await res.json();
    if (repRes && repRes.ok) {
      weeklyReportData = await repRes.json();
    }
  } catch (err) {
    mountEl.innerHTML = `<div class="section"><div class="sales-card">載入全球 SEO 關鍵字趨勢資料失敗：${esc(err.message)}</div></div>`;
    initialized = false;
    return;
  }

  const mEl = document.getElementById("seo-method-text");
  if (mEl) mEl.textContent = seoData.meta?.methodology_zh || "";

  bindStaticSeoControls();
  renderAll();
  renderWeeklyFridayReport();
}
