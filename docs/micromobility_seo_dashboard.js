// Daily Global Micro-mobility SEO Keyword Trends, Traffic Forecast,
// 4-Quadrant 7+3d Motion Trajectory & 8-Source Media/Community Pulse Dashboard.
// Mirrors the exact layout and UX of the Cycling SEO Trends page, fully scoped
// to its mount container so it coexists cleanly with #seo.

import { SeoQuadrantMotionChart } from "./seo_quadrant.js?v=2.6.2";

let mmData = null;
let initialized = false;
let mountEl = null;
let quadrantChart = null;

const state = {
  region: "all",       // "all" | "europe" | "americas" | "apac"
  countryIso: null,    // null | iso2
  category: "all",     // "all" | category_id
  search: "",
  mediaSource: "all",  // "all" | media source id
  tableMode: "detail", // "detail" | "summary"
  sortBy: "score_7d",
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
  return `${sign}${Number(v).toFixed(1)}%`;
}

function fmtCompactNum(n) {
  if (!n) return "0";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}萬`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function deltaBadgeHtml(v, emphasize = false) {
  if (v == null || Number.isNaN(v)) return `<span class="seo-delta neutral">—</span>`;
  if (v >= 8) return `<span class="seo-delta hot">${emphasize ? "🔥 " : "▲ "}${fmtSignedPct(v)}</span>`;
  if (v > 1) return `<span class="seo-delta pos">▲ ${fmtSignedPct(v)}</span>`;
  if (v <= -8) return `<span class="seo-delta neg">▼ ${fmtSignedPct(v)}</span>`;
  if (v < -1) return `<span class="seo-delta cool">▼ ${fmtSignedPct(v)}</span>`;
  return `<span class="seo-delta neutral">${fmtSignedPct(v)}</span>`;
}

function forecastSignalClass(signal) {
  if (signal === "強勢看漲") return "hot";
  if (signal === "溫和上升") return "pos";
  if (signal === "明顯回落") return "neg";
  if (signal === "小幅降溫") return "cool";
  return "neutral";
}

function sparklineSvg(daily30d, accentColor = "#0e7490") {
  const arr = Array.isArray(daily30d) && daily30d.length ? daily30d : Array(30).fill(0);
  const W = 112;
  const H = 28;
  const pad = 2;
  const maxV = Math.max(...arr, 1);
  const minV = Math.min(...arr, 0);
  const span = Math.max(maxV - minV, 1);
  const pt = (i, v) => [
    pad + (i / Math.max(arr.length - 1, 1)) * (W - pad * 2),
    H - pad - ((v - minV) / span) * (H - pad * 2),
  ];
  const splitIdx = Math.max(0, arr.length - 7);
  const basePts = arr.slice(0, splitIdx + 1).map((v, i) => pt(i, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  const recentPts = arr.slice(splitIdx).map((v, idx) => pt(splitIdx + idx, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  const [lx, ly] = pt(arr.length - 1, arr[arr.length - 1]);
  const splitX = pt(splitIdx, arr[splitIdx])[0].toFixed(1);
  return `
    <svg viewBox="0 0 ${W} ${H}" class="seo-spark-svg" aria-hidden="true">
      <rect x="${splitX}" y="1" width="${(W - pad - Number(splitX)).toFixed(1)}" height="${H - 2}" fill="rgba(14,116,144,0.09)" rx="2" />
      <polyline points="${basePts}" fill="none" stroke="#8c897f" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
      <polyline points="${recentPts}" fill="none" stroke="${accentColor}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="2.3" fill="${accentColor}" />
    </svg>`;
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
  const predPts = [lastHistVal, ...pred].map((v, i) => `${px(splitIdx + i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");

  const upperPoly = [
    `${splitX.toFixed(1)},${py(lastHistVal).toFixed(1)}`,
    ...upper.map((v, i) => `${px(splitIdx + 1 + i).toFixed(1)},${py(v).toFixed(1)}`),
  ];
  const lowerPoly = [
    ...lower.map((v, i) => `${px(splitIdx + 1 + i).toFixed(1)},${py(v).toFixed(1)}`).reverse(),
    `${splitX.toFixed(1)},${py(lastHistVal).toFixed(1)}`,
  ];
  const bandPolygon = [...upperPoly, ...lowerPoly].join(" ");
  const fcColor = isPositive ? "#0e7490" : "#c84b28";
  const bandFill = isPositive ? "rgba(14,116,144,0.14)" : "rgba(200,75,40,0.14)";
  const endX = px(totalPts - 1);
  const endY = py(pred[pred.length - 1]);

  return `
    <svg viewBox="0 0 ${W} ${H}" class="seo-fc-svg" role="img" aria-label="微型移動近30日實測與未來7日搜尋流量預測曲線">
      <line x1="${padL}" y1="${py(minV + span * 0.5).toFixed(1)}" x2="${W - padR}" y2="${py(minV + span * 0.5).toFixed(1)}" stroke="rgba(23,23,21,0.08)" stroke-dasharray="3,3" />
      <rect x="${splitX.toFixed(1)}" y="${padT}" width="${(W - padR - splitX).toFixed(1)}" height="${plotH}" fill="rgba(14,116,144,0.05)" rx="3" />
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
    </svg>`;
}

function getRowForecast(r) {
  if (r.forecast && typeof r.forecast.forecast_7d_pct === "number") return r.forecast;
  return {
    forecast_score_7d: r.score_7d || 20,
    forecast_7d_pct: 0,
    forecast_30d_pct: 0,
    band_pct: 10,
    trend_signal: "平穩持平",
    confidence_zh: "觀察",
    daily_forecast_7d: Array(7).fill(Math.round(r.score_7d || 20)),
  };
}

function getCategoryMeta(catId) {
  return (
    mmData?.categories?.find((c) => c.id === catId) || {
      id: catId,
      name_zh: catId,
      short_zh: catId,
      icon: "🛴",
      color: "#0e7490",
    }
  );
}

function getFilteredRows({ ignoreCategory = false, ignoreCountry = false } = {}) {
  if (!mmData) return [];
  const q = state.search.trim().toLowerCase();
  return mmData.rows.filter((r) => {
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

function buildShellHtml() {
  return `
    <section class="section sales-section seo-section mm-seo-section">
      <div class="section-header sales-header-row">
        <div>
          <div class="section-kicker">MICRO-MOBILITY SEO &amp; TRAFFIC FORECAST · 微型移動關鍵字分析 × 八大媒體社群</div>
          <h2 class="section-title">全球微型移動（Micro-mobility）SEO 關鍵字熱搜與流量預測</h2>
          <p class="section-desc">同步監測歐／美／亞太 9 大市場 × 10 大微型移動類別（電動滑板車、都會電輔車、輕型電摩、共享運具、獨輪車、電動滑板、最後一哩載貨、換電與法規），並整合 Micromobility Industries、Rider Guide、ERideHero、Zag Daily、Fluctuo、Electroheads、Reddit 與 Mobile01 即時產業與社群脈動。</p>
        </div>
        <div class="sales-meta-pill" data-mm="meta-pill">每日 07:00 CST 自動更新</div>
      </div>

      <!-- Hierarchical Region + Category + Search Slicers -->
      <div class="sales-slicer-card" data-mm="slicers"></div>

      <!-- TOP HERO: Daily Keyword Analysis + 7d/30d Traffic Forecast -->
      <div class="seo-brief-grid" id="mm-brief-anchor">
        <div class="sales-card seo-brief-card" data-mm="daily-analysis"></div>
        <div class="sales-card seo-brief-card" data-mm="traffic-forecast"></div>
      </div>

      <!-- 4-Quadrant Matrix & 7d Tracking + 3d Forecast Playable Trajectory Animation -->
      <div class="sales-card seo-quad-card" id="mm-quadrant-anchor" data-mm="quadrant"></div>

      <!-- 8-Source Micro-mobility Media & Community Pulse -->
      <div class="sales-card mm-media-card" id="mm-media-anchor">
        <div class="sales-card-head mm-media-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">8-SOURCE MICRO-MOBILITY MEDIA &amp; COMMUNITY PULSE · 專責媒體與社群熱議</div>
            <div class="sub-heading">微型移動八大權威來源即時追蹤（Micromobility Industries／亞洲・Rider Guide・ERideHero・Zag Daily・Fluctuo・Electroheads・Reddit・Mobile01）</div>
            <div class="sales-card-sub">自動分類至 10 大微型移動主題並統一翻譯為繁體中文；點擊下方來源標籤可即時篩選對應媒體或社群討論</div>
          </div>
          <span class="timestamp-meta" data-mm="media-meta">—</span>
        </div>
        <div class="source-chips mm-source-chips" data-mm="media-chips"></div>
        <div class="mm-media-filter-bar" data-mm="media-pills"></div>
        <div class="table-wrap" data-mm="media-table"></div>
      </div>

      <!-- KPI Strip -->
      <div class="kpi-strip sales-kpi-strip" data-mm="kpi-strip"></div>

      <!-- Visual Overview: 7d vs 30d Category Bars + Country x Category Matrix -->
      <div class="sales-charts-grid" id="mm-overview-anchor">
        <div class="sales-card">
          <div class="sales-card-head">
            <div>
              <div class="sub-heading" data-mm="catbars-title">10 大微型移動類別：7 日熱度 vs 30 日基準對比</div>
              <div class="sales-card-sub">深色條為近 7 日熱度、底條為 30 日基準；點擊任一類別可快速篩選全頁</div>
            </div>
          </div>
          <div class="seo-cat-bars" data-mm="cat-bars"></div>
        </div>

        <div class="sales-card">
          <div class="sales-card-head">
            <div>
              <div class="sub-heading">跨地區 × 10 大微型移動類別 SEO 7 日熱度矩陣</div>
              <div class="sales-card-sub">顏色越深代表該國近 7 日搜尋熱度越高；點擊任一格可聚焦該國與類別</div>
            </div>
          </div>
          <div class="table-wrap" data-mm="matrix-wrap"></div>
        </div>
      </div>

      <!-- Main 7d / 30d SEO Trend & Forecast Table -->
      <div class="sales-card sales-pivot-card" id="mm-table-anchor">
        <div class="sales-pivot-head">
          <div>
            <div class="sub-heading">7 日・30 日微型移動 SEO 關鍵字趨勢與流量預測總表</div>
            <div class="sales-card-sub" data-mm="table-subtitle">點選欄位標題可自由排序；折線右側色區為近 7 日走勢</div>
          </div>
          <div class="pivot-controls">
            <div class="seg-group" data-mm="tablemode-btns">
              <button class="tool-btn active" data-tmode="detail">地區 × 類別明細</button>
              <button class="tool-btn" data-tmode="summary">10 大類別彙總</button>
            </div>
            <select data-mm="sort-select" class="filter-select" aria-label="排序方式">
              <option value="score_7d">排序：7 日熱度（高→低）</option>
              <option value="forecast_7d_pct">排序：未來 7 日流量預測（高→低）</option>
              <option value="momentum_7v30_pct">排序：7日 vs 30日 飆升動能</option>
              <option value="wow_pct">排序：7日 vs 前7日 週變動</option>
              <option value="score_30d">排序：30 日基準熱度</option>
              <option value="wiki_7d">排序：7 日真實查詢量</option>
            </select>
            <button class="btn btn-accent" data-mm="export-csv">匯出微型移動 SEO CSV</button>
          </div>
        </div>
        <div class="table-wrap" data-mm="table-wrap"></div>
      </div>

      <!-- Localized Google Hot Long-Tail Keywords Explorer -->
      <div class="sales-card sales-bulletins-card" id="mm-keywords-anchor">
        <div class="sales-card-head">
          <div>
            <div class="sub-heading" data-mm="kw-title">各地區即時 Google 微型移動熱搜長尾詞（在地原文＋繁體中文）</div>
            <div class="sales-card-sub">點擊任一關鍵字可直接開啟 Google 搜尋結果頁（SERP）檢視排名與內容機會</div>
          </div>
        </div>
        <div class="seo-kw-grid" data-mm="kw-grid"></div>
      </div>

      <!-- Methodology Card -->
      <div class="sales-card sales-sources-card" id="mm-method-anchor">
        <div class="sub-heading">微型移動 SEO 關鍵字趨勢資料來源與流量預測計算方法論</div>
        <p class="sales-method-text" data-mm="method-text"></p>
      </div>
    </section>
  `;
}

function q(sel) {
  return mountEl?.querySelector(`[data-mm="${sel}"]`) || null;
}

function renderSlicers() {
  const el = q("slicers");
  if (!el || !mmData) return;

  const regionTabs = [
    { id: "all", label: `🌐 全球 (${mmData.countries.length}國)` },
    ...mmData.regions.map((r) => {
      const cnt = mmData.countries.filter((c) => c.region === r.id).length;
      const flag = r.id === "europe" ? "🇪🇺" : r.id === "americas" ? "🌎" : "🌏";
      return { id: r.id, label: `${flag} ${r.name_zh} (${cnt}國)` };
    }),
  ];
  const visibleCountries =
    state.region === "all" ? mmData.countries : mmData.countries.filter((c) => c.region === state.region);
  const catPills = [
    { id: "all", label: "全部 10 類", icon: "📊", color: "#0e7490" },
    ...mmData.categories.map((c) => ({ id: c.id, label: c.short_zh, icon: c.icon, color: c.color })),
  ];

  el.innerHTML = `
    <div class="slicer-row">
      <div class="slicer-label">地理區域</div>
      <div class="slicer-pills" data-mm-group="region">
        ${regionTabs
          .map((t) => `<button class="slicer-pill ${state.region === t.id ? "active" : ""}" data-region="${t.id}">${esc(t.label)}</button>`)
          .join("")}
      </div>
      <div class="slicer-year-wrap">
        <input type="search" data-mm="search-input" class="filter-input" value="${esc(state.search)}" placeholder="搜尋微型移動詞、品牌或地區（如 E-Scooter、Segway、特定小型原付）..." />
      </div>
    </div>

    <div class="slicer-row slicer-row-countries">
      <div class="slicer-label">${state.region === "all" ? "篩選國家" : `${REGION_META[state.region].short_zh}各國`}</div>
      <div class="slicer-pills" data-mm-group="country">
        <button class="slicer-pill sub ${!state.countryIso ? "active" : ""}" data-iso="">全部${state.region === "all" ? " 9 國" : REGION_META[state.region].short_zh}</button>
        ${visibleCountries
          .map((c) => `<button class="slicer-pill sub ${state.countryIso === c.iso2 ? "active" : ""}" data-iso="${c.iso2}">${esc(c.name_zh)} <span class="pill-mini">${esc(c.lang_label)}</span></button>`)
          .join("")}
      </div>
    </div>

    <div class="slicer-row">
      <div class="slicer-label">微型移動主題</div>
      <div class="slicer-pills" data-mm-group="category">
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

  el.querySelectorAll('[data-mm-group="region"] .slicer-pill').forEach((btn) => {
    btn.addEventListener("click", () => {
      state.region = btn.dataset.region;
      state.countryIso = null;
      renderAll();
    });
  });
  el.querySelectorAll('[data-mm-group="country"] .slicer-pill').forEach((btn) => {
    btn.addEventListener("click", () => {
      const iso = btn.dataset.iso || null;
      state.countryIso = state.countryIso === iso ? null : iso;
      renderAll();
    });
  });
  el.querySelectorAll('[data-mm-group="category"] .slicer-pill').forEach((btn) => {
    btn.addEventListener("click", () => {
      state.category = btn.dataset.cat;
      renderAll();
    });
  });
  q("search-input")?.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderDailyBriefAndForecast();
    renderQuadrantMotion();
    renderMediaPulse();
    renderKpis();
    renderTable();
    renderKeywordGrid();
  });
}

function renderDailyBriefAndForecast() {
  const analysisEl = q("daily-analysis");
  const forecastEl = q("traffic-forecast");
  if (!analysisEl || !forecastEl || !mmData) return;

  const rows = getFilteredRows();
  const scopeLabel = state.countryIso
    ? mmData.countries.find((c) => c.iso2 === state.countryIso)?.name_zh || state.countryIso
    : REGION_META[state.region]?.name_zh || "全球";
  const catLabel = state.category === "all" ? "全部 10 大類別" : getCategoryMeta(state.category).short_zh;

  if (!rows.length) {
    analysisEl.innerHTML = `<div class="sub-heading">當日微型移動關鍵字分析（${esc(mmData.date)}）</div><p class="sales-card-sub">目前篩選範圍無資料，請調整地區、類別或搜尋條件。</p>`;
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

  const newKws = [];
  for (const { r } of [...enriched].sort((a, b) => b.r.score_7d - a.r.score_7d)) {
    for (const k of r.top_keywords || []) {
      if (k.is_new) {
        newKws.push({ ...k, country_zh: r.country_zh, region: r.region });
        if (newKws.length >= 8) break;
      }
    }
    if (newKws.length >= 8) break;
  }

  const regSource = getFilteredRows({ ignoreCountry: true });
  const regLeaders = mmData.regions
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

  const aggActual = Array.from({ length: 29 }, (_, i) => {
    const vals = enriched.map(({ r }) => Number(r.daily_30d?.[i] ?? 0));
    return vals.reduce((s, v) => s + v, 0) / Math.max(vals.length, 1);
  });
  const aggPred = Array.from({ length: 7 }, (_, i) => {
    const vals = enriched.map(({ fc }) => Number(fc.daily_forecast_7d?.[i] ?? 0));
    return vals.reduce((s, v) => s + v, 0) / Math.max(vals.length, 1);
  });

  const confScore = { 高: 2, 中: 1, 觀察: 0 };
  const topForecasts = [...enriched]
    .sort((a, b) => {
      const sa = (confScore[a.fc.confidence_zh] || 0) * 6 + a.fc.forecast_7d_pct * 0.7 + a.r.score_7d * 0.25;
      const sb = (confScore[b.fc.confidence_zh] || 0) * 6 + b.fc.forecast_7d_pct * 0.7 + b.r.score_7d * 0.25;
      return sb - sa;
    })
    .slice(0, 5);

  const kwLinkHtml = (kwObj) => {
    const qStr = kwObj?.query || "";
    const zh = kwObj?.query_zh && kwObj.query_zh.toLowerCase() !== qStr.toLowerCase() ? `（${esc(kwObj.query_zh)}）` : "";
    return `<a class="seo-inline-kw" href="https://www.google.com/search?q=${encodeURIComponent(qStr)}" target="_blank" rel="noopener">「${esc(qStr)}」${zh} ↗</a>`;
  };

  analysisEl.innerHTML = `
    <div class="seo-brief-head">
      <div>
        <div class="section-kicker" style="margin-bottom:2px;">MICRO-MOBILITY DAILY KEYWORD ANALYSIS · ${esc(mmData.date)}</div>
        <h3 class="seo-brief-title">當日微型移動 SEO 關鍵字深度分析</h3>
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
          目前範圍共 <strong>${enriched.length}</strong> 組市場×類別，其中 <strong style="color:var(--verified);">${risingCnt} 組看漲</strong>、${flatCnt} 組持平、<strong style="color:var(--danger);">${coolingCnt} 組降溫</strong>；整體呈「<strong>${esc(overallSignal)}</strong>」格局。
        </div>
      </div>
    </div>

    <div class="seo-reg-mini-grid">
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
    </div>

    <div class="seo-new-strip">
      <div class="seo-new-strip-title">
        <span class="badge badge-new">NEW</span> 今日新進榜微型移動熱搜長尾詞（${newKws.length} 筆）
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
            : `<span style="font-size:12px;color:var(--ink-muted);">首日建檔或熱搜結構穩定；隔日比對後將自動標示新進榜長尾熱搜詞。</span>`
        }
      </div>
    </div>
  `;

  forecastEl.innerHTML = `
    <div class="seo-brief-head">
      <div>
        <div class="section-kicker" style="margin-bottom:2px;">7-DAY &amp; 30-DAY MICRO-MOBILITY TRAFFIC FORECAST · 阻尼趨勢預測模型</div>
        <h3 class="seo-brief-title">未來 7 日／30 日微型移動搜尋流量預測</h3>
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

    <div class="seo-fc-top-title">未來 7 日微型移動流量潛力 Top 5 預測（點擊可聚焦該市場與類別）</div>
    <div class="table-wrap">
      <table class="data-table seo-fc-mini-table">
        <thead>
          <tr>
            <th>市場 × 類別</th>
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
      const cObj = mmData.countries.find((c) => c.iso2 === iso);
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

function renderQuadrantMotion() {
  const el = q("quadrant");
  if (!el || !mmData) return;
  if (!quadrantChart) {
    quadrantChart = new SeoQuadrantMotionChart(el, {
      onSelectFilter: (row) => {
        state.region = row.region;
        state.countryIso = row.country_iso2;
        state.category = row.category_id;
        renderAll();
        mountEl.querySelector("#mm-table-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" });
      },
    });
  }
  quadrantChart.update(getFilteredRows(), getRowForecast, getCategoryMeta, mmData.date_keys_30d || []);
}

function renderMediaPulse() {
  const chipsEl = q("media-chips");
  const pillsEl = q("media-pills");
  const tblEl = q("media-table");
  const metaEl = q("media-meta");
  if (!chipsEl || !pillsEl || !tblEl || !mmData) return;

  const sources = mmData.media_sources || [];
  const allItems = mmData.media_pulse || [];
  const okCnt = sources.filter((s) => s.status === "ok").length;
  if (metaEl) metaEl.textContent = `連線健康度：${okCnt}/${sources.length} 站 · 收錄 ${allItems.length} 則動態`;

  chipsEl.innerHTML = sources
    .map(
      (s) => `
      <a class="source-chip" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.focus)}">
        <span class="status-dot ${s.status === "ok" ? "" : "err"}"></span>
        <strong>${esc(s.name)}</strong>
        <span class="cnt">${s.item_count} 則</span>
      </a>`
    )
    .join("");

  pillsEl.innerHTML = [
    `<button type="button" class="tool-btn ${state.mediaSource === "all" ? "active" : ""}" data-msrc="all">全部 8 站（${allItems.length}）</button>`,
    ...sources.map(
      (s) =>
        `<button type="button" class="tool-btn ${state.mediaSource === s.id ? "active" : ""}" data-msrc="${esc(s.id)}">${esc(s.name)}（${s.item_count}）</button>`
    ),
  ].join("");

  pillsEl.querySelectorAll("[data-msrc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mediaSource = btn.dataset.msrc || "all";
      renderMediaPulse();
    });
  });

  const qText = state.search.trim().toLowerCase();
  const filtered = allItems.filter((it) => {
    if (state.mediaSource !== "all" && it.source_id !== state.mediaSource) return false;
    if (state.category !== "all" && it.category_id !== state.category) return false;
    if (qText) {
      const blob = `${it.title_zh || ""} ${it.title || ""} ${it.source_name || ""} ${it.summary || ""}`.toLowerCase();
      if (!blob.includes(qText)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    tblEl.innerHTML = `<div style="padding:20px;text-align:center;color:var(--ink-muted);font-size:13px;">目前篩選條件下無對應媒體或社群文章，可點選「全部 8 站」或「全部 10 類」展開。</div>`;
    return;
  }

  tblEl.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:94px;">日期</th>
          <th style="width:175px;">微型移動來源</th>
          <th style="width:128px;">對應主題類別</th>
          <th>中文標題與重點摘錄（滑鼠移上可看原文）</th>
          <th style="width:76px;">連結</th>
        </tr>
      </thead>
      <tbody>
        ${filtered
          .slice(0, 24)
          .map((it) => {
            const cat = getCategoryMeta(it.category_id);
            const displayTitle = it.title_zh || it.title;
            return `
              <tr>
                <td class="mono">${esc(it.date || "近期")}</td>
                <td><strong>${esc(it.source_name)}</strong></td>
                <td><span class="badge badge-neutral">${cat.icon} ${esc(cat.short_zh)}</span></td>
                <td>
                  <a class="article-title-link" style="margin:0;" href="${esc(it.url)}" target="_blank" rel="noopener" title="原文：${esc(it.title)}">${esc(displayTitle)}</a>
                  ${it.title_zh && it.title_zh !== it.title ? `<div class="takeaway-line" style="font-size:11px;color:var(--ink-muted);">${esc(it.title)}</div>` : ""}
                </td>
                <td><a class="btn btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener">原文 ↗</a></td>
              </tr>`;
          })
          .join("")}
      </tbody>
    </table>
  `;
}

function renderKpis() {
  const pill = q("meta-pill");
  if (pill && mmData) {
    pill.textContent = `每日 07:00 CST 自動更新 · 7日(${mmData.window_7d}) / 30日(${mmData.window_30d})`;
  }
  const el = q("kpi-strip");
  if (!el || !mmData) return;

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
      <div class="kpi-sub">涵蓋 ${rows.length} 組「國家 × 微型移動」長尾詞</div>
    </div>
  `;
}

function renderCategoryBars() {
  const el = q("cat-bars");
  const titleEl = q("catbars-title");
  if (!el || !mmData) return;

  const baseRows = getFilteredRows({ ignoreCategory: true });
  const scopeLabel = state.countryIso
    ? mmData.countries.find((c) => c.iso2 === state.countryIso)?.name_zh || ""
    : REGION_META[state.region].name_zh;
  if (titleEl) titleEl.textContent = `${scopeLabel} · 10 大微型移動類別「7 日 vs 30 日」熱度對比`;

  const agg = mmData.categories.map((cat) => {
    const sub = baseRows.filter((r) => r.category_id === cat.id);
    const n = Math.max(sub.length, 1);
    return {
      ...cat,
      avg7: sub.reduce((s, r) => s + r.score_7d, 0) / n,
      avg30: sub.reduce((s, r) => s + r.score_30d, 0) / n,
      avgMom: sub.reduce((s, r) => s + r.momentum_7v30_pct, 0) / n,
    };
  });
  agg.sort((a, b) => b.avg7 - a.avg7);

  el.innerHTML = agg
    .map(
      (c) => `
      <button class="seo-cbar-row ${state.category === c.id ? "selected" : ""}" data-cat="${c.id}">
        <div class="seo-cbar-lbl">${c.icon} <strong>${esc(c.short_zh)}</strong></div>
        <div class="seo-cbar-tracks">
          <div class="seo-cbar-track30" title="30日基準：${c.avg30.toFixed(1)}"><div class="seo-cbar-fill30" style="width:${c.avg30.toFixed(1)}%"></div></div>
          <div class="seo-cbar-track7" title="7日熱度：${c.avg7.toFixed(1)}"><div class="seo-cbar-fill7" style="width:${c.avg7.toFixed(1)}%;background:${c.color}"></div></div>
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
  const wrap = q("matrix-wrap");
  if (!wrap || !mmData) return;
  const countries = state.region === "all" ? mmData.countries : mmData.countries.filter((c) => c.region === state.region);
  const rowMap = new Map(mmData.rows.map((r) => [`${r.country_iso2}:${r.category_id}`, r]));

  wrap.innerHTML = `
    <table class="data-table seo-matrix-table">
      <thead>
        <tr>
          <th>地區</th>
          ${mmData.categories.map((c) => `<th title="${esc(c.name_zh)}">${c.icon}<br/><small>${esc(c.short_zh.slice(0, 3))}</small></th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${countries
          .map(
            (c) => `
          <tr class="${state.countryIso === c.iso2 ? "pivot-selected-row" : ""}">
            <td class="seo-mx-country"><strong>${esc(c.name_zh)}</strong></td>
            ${mmData.categories
              .map((cat) => {
                const r = rowMap.get(`${c.iso2}:${cat.id}`);
                const s7 = r ? r.score_7d : 0;
                const alpha = Math.max(0.06, ((s7 - 15) / 85) * 0.55);
                const isActive = state.countryIso === c.iso2 && state.category === cat.id;
                return `
                  <td class="seo-mx-cell ${isActive ? "active" : ""}" data-mx-iso="${c.iso2}" data-mx-cat="${cat.id}"
                    style="background:rgba(14,116,144,${alpha.toFixed(2)})"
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
      const sig = avgFc7 >= 12 ? "強勢看漲" : avgFc7 >= 3 ? "溫和上升" : avgFc7 <= -8 ? "明顯回落" : avgFc7 <= -3 ? "小幅降溫" : "平穩持平";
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
        forecast_30d_pct: Number((group.reduce((s, r) => s + r.forecast_30d_pct, 0) / n).toFixed(1)),
        forecast_score_7d: Number((group.reduce((s, r) => s + r.forecast_score_7d, 0) / n).toFixed(1)),
        forecast_band_pct: Number((group.reduce((s, r) => s + r.forecast_band_pct, 0) / n).toFixed(1)),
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
  const wrap = q("table-wrap");
  const subEl = q("table-subtitle");
  if (!wrap || !mmData) return;

  const list = getSortedTableData();
  if (subEl) {
    subEl.textContent = `7 日區間：${mmData.window_7d} ｜ 30 日區間：${mmData.window_30d} ｜ 顯示 ${list.length} 列`;
  }
  if (!list.length) {
    wrap.innerHTML = `<div style="padding:26px;text-align:center;color:var(--ink-muted);">查無符合篩選條件的微型移動 SEO 資料。</div>`;
    return;
  }

  const sortArrow = (col) => (state.sortBy === col ? (state.sortDir === "desc" ? " ↓" : " ↑") : "");
  wrap.innerHTML = `
    <table class="data-table seo-table">
      <thead>
        <tr>
          ${state.tableMode === "detail" ? `<th style="width:94px;">地區／國家</th>` : ""}
          <th style="width:146px;">微型移動 SEO 類別</th>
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
                return `
                  <a class="seo-kw-pill" href="https://www.google.com/search?q=${encodeURIComponent(k.query)}" target="_blank" rel="noopener">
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
                <td class="num-col" title="預測 7 日熱度 ${r.forecast_score_7d}（±${r.forecast_band_pct}%，信心度：${r.forecast_conf}）">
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
      if (state.sortBy === col) state.sortDir = state.sortDir === "desc" ? "asc" : "desc";
      else {
        state.sortBy = col;
        state.sortDir = "desc";
      }
      const sel = q("sort-select");
      if (sel) sel.value = state.sortBy;
      renderTable();
    });
  });
}

function renderKeywordGrid() {
  const grid = q("kw-grid");
  const titleEl = q("kw-title");
  if (!grid || !mmData) return;

  const rows = getFilteredRows()
    .filter((r) => (r.top_keywords || []).length > 0)
    .sort((a, b) => b.score_7d - a.score_7d)
    .slice(0, 18);

  if (titleEl) {
    const scope = state.countryIso
      ? mmData.countries.find((c) => c.iso2 === state.countryIso)?.name_zh
      : REGION_META[state.region].name_zh;
    titleEl.textContent = `${scope} · 即時 Google 微型移動熱搜長尾關鍵字矩陣（在地詞＋中文翻譯）`;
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
                return `
                  <a class="seo-kw-item" href="https://www.google.com/search?q=${encodeURIComponent(k.query)}" target="_blank" rel="noopener">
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

function exportCsv() {
  const list = getSortedTableData();
  const headers = [
    "國家",
    "區域",
    "微型移動SEO類別",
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
  a.download = `micromobility_seo_trends_forecast_${mmData?.date || "latest"}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function bindStaticControls() {
  q("tablemode-btns")?.querySelectorAll(".tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tableMode = btn.dataset.tmode;
      q("tablemode-btns")?.querySelectorAll(".tool-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.tmode === state.tableMode)
      );
      renderTable();
    });
  });

  q("sort-select")?.addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    state.sortDir = "desc";
    renderTable();
  });

  q("export-csv")?.addEventListener("click", exportCsv);
}

function renderAll() {
  renderSlicers();
  renderDailyBriefAndForecast();
  renderQuadrantMotion();
  renderMediaPulse();
  renderKpis();
  renderCategoryBars();
  renderMatrix();
  renderTable();
  renderKeywordGrid();
}

export async function mountMicromobilitySeoDashboard(containerEl) {
  mountEl = containerEl;
  if (initialized) return;
  initialized = true;
  mountEl.innerHTML = buildShellHtml();

  try {
    const res = await fetch(`data/micromobility_seo_trends.json?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    mmData = await res.json();
  } catch (err) {
    mountEl.innerHTML = `<div class="section"><div class="sales-card">載入微型移動 SEO 關鍵字趨勢資料失敗：${esc(err.message)}</div></div>`;
    initialized = false;
    return;
  }

  const mEl = q("method-text");
  if (mEl) mEl.textContent = mmData.meta?.methodology_zh || "";

  bindStaticControls();
  renderAll();
}
