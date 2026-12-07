// Industry DemandMap & Key Spec Analytics Dashboard (需求地圖與關鍵字規格分析)
// Mirrors Bicycle Cluster's Industry Demand Data layout:
//   * Top Filter Bar (Date Range, Domain, Country, Clear Filters)
//   * 5-Card KPI Strip (Total Volume, Tracked Pairs, Top Category, Emerging Trends, Top Region)
//   * World Demand Map (D3 + TopoJSON Choropleth) + Country x Category Share Heat Table
//   * 30-Day Multi-Category Search Trend Line Chart
//   * Category Search Heat Donut Chart + Keyword Spec Ranked Top-10 Bars (6 Spec Domains)
//   * 3-Column AI Market Insights (市場需求趨勢 / 市場缺口與機會 / 製造商可採取的行動)

let dmData = null;
let initialized = false;
let mountEl = null;
let d3Lib = null;
let worldFeatures = null;

const state = {
  range: "7d",          // "7d" | "30d"
  domain: "all",        // "all" | "bicycle" | "micromobility"
  countryIso: "all",    // "all" | iso2
  specDomain: "motors", // "motors" | "battery" | "wheels" | "frames" | "drivetrain" | "micromobility_spec"
};

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function q(key) {
  return mountEl?.querySelector(`[data-dm="${key}"]`);
}

async function ensureGeoLibs() {
  if (d3Lib && worldFeatures) return true;
  try {
    const [d3Mod, topoMod, worldRes] = await Promise.all([
      import("https://cdn.jsdelivr.net/npm/d3@7/+esm"),
      import("https://cdn.jsdelivr.net/npm/topojson-client@3/+esm"),
      fetch("https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json"),
    ]);
    if (!worldRes.ok) throw new Error(`HTTP ${worldRes.status}`);
    const topo = await worldRes.json();
    d3Lib = d3Mod;
    const fc = topoMod.feature(topo, topo.objects.countries);
    worldFeatures = {
      type: "FeatureCollection",
      features: fc.features.filter((f) => String(f.id) !== "010"), // drop Antarctica
    };
    return true;
  } catch (err) {
    console.warn("DemandMap geo CDN load failed:", err);
    return false;
  }
}

function buildShellHtml() {
  return `
    <section class="section dm-section" id="dm-top-anchor">
      <div class="section-header sales-header-row">
        <div>
          <div class="section-kicker">INDUSTRY DEMAND DATA · 產業需求地圖與關鍵字規格分析（DEMANDMAP + KEY SPEC）</div>
          <h2 class="section-title">全球需求地圖與關鍵字規格分析（DemandMap &amp; Key Spec）</h2>
          <p class="section-desc">參考 Bicycle Cluster 產業需求數據儀表板架構，整合全站即時 9 大市場自行車與微型移動搜尋訊號、每日新聞規格與 CES 2027 展商資料，呈現世界需求熱力圖、各國分類佔比熱表、30 日搜尋走勢、分類甜甜圈、六大領域 Top 10 關鍵字規格（Key Spec）與三欄式 AI 市場洞察。</p>
        </div>
        <div class="sales-meta-pill" data-dm="meta-pill">每日 07:00 CST 自動更新</div>
      </div>

      <!-- Top Filter Bar -->
      <div class="dm-filter-card">
        <div class="dm-filter-item">
          <label>時間區間 (Date Range)</label>
          <select class="filter-select" data-dm="range-select">
            <option value="7d">近 7 日即時熱度 (Last 7 Days)</option>
            <option value="30d">近 30 日基準 (Last 30 Days)</option>
          </select>
        </div>
        <div class="dm-filter-item">
          <label>領域切換 (Domain)</label>
          <select class="filter-select" data-dm="domain-select">
            <option value="all">全部（自行車 ＋ 微型移動）</option>
            <option value="bicycle">🚲 自行車／電輔車 (Bicycle)</option>
            <option value="micromobility">🛴 微型移動 (Micro-mobility)</option>
          </select>
        </div>
        <div class="dm-filter-item">
          <label>國家市場 (Country)</label>
          <select class="filter-select" data-dm="country-select"></select>
        </div>
        <button type="button" class="btn dm-clear-btn" data-dm="btn-clear">↺ 清除篩選</button>
      </div>

      <!-- 5-Card KPI Strip -->
      <div class="dm-kpi-grid" data-dm="kpi-grid"></div>
    </section>

    <!-- Row 1: Demand Map + Category Heat Table -->
    <section class="section" id="dm-map-anchor">
      <div class="dm-two-col">
        <div class="sales-card dm-card">
          <div class="sales-card-head">
            <div>
              <div class="sub-heading">Demand Map（全球需求熱力地圖）</div>
              <div class="sales-card-sub">顏色深淺代表各國相對於最高需求國家的搜尋熱度；滑鼠移上可看精確數據，點擊國家可篩選</div>
            </div>
          </div>
          <div class="dm-map-wrap" data-dm="world-map"></div>
          <div class="dm-map-legend">
            <span>Low</span>
            <div class="dm-legend-bar"></div>
            <span>High</span>
          </div>
        </div>

        <div class="sales-card dm-card">
          <div class="sales-card-head">
            <div>
              <div class="sub-heading">Category Heat Table（各國 × 產品分類需求佔比）</div>
              <div class="sales-card-sub">每一列代表該國總搜尋需求於各產品類別的佔比（每國合計 100%）；點擊列可聚焦該國</div>
            </div>
          </div>
          <div class="table-wrap" data-dm="heat-table"></div>
        </div>
      </div>
    </section>

    <!-- Row 2: 30-Day Search Trend -->
    <section class="section" id="dm-trend-anchor">
      <div class="sales-card dm-card">
        <div class="sales-card-head">
          <div>
            <div class="sub-heading">Search Trend（近 30 日熱門產品類別搜尋走勢）</div>
            <div class="sales-card-sub" data-dm="trend-sub">追蹤前 6 大高熱度類別（自行車與微型移動）近 30 日每日需求指數變化</div>
          </div>
          <div class="dm-trend-legend" data-dm="trend-legend"></div>
        </div>
        <div data-dm="trend-svg"></div>
      </div>
    </section>

    <!-- Row 3: Category Search Heat Donut + Keyword Spec Top 10 -->
    <section class="section" id="dm-spec-anchor">
      <div class="dm-two-col">
        <div class="sales-card dm-card">
          <div class="sales-card-head">
            <div>
              <div class="sub-heading">Category Search Heat（各分類搜尋熱度佔比）</div>
              <div class="sales-card-sub" data-dm="donut-sub">呈現全站各產品分類的搜尋熱度結構比例</div>
            </div>
          </div>
          <div class="dm-donut-layout" data-dm="donut-wrap"></div>
        </div>

        <div class="sales-card dm-card">
          <div class="sales-card-head" style="align-items:center;gap:10px;flex-wrap:wrap;">
            <div>
              <div class="sub-heading">Keyword Spec（關鍵字規格分析 Key Spec）</div>
              <div class="sales-card-sub">依產品領域篩選最常共現的買主與市場規格關鍵字（Top 10，點擊可查 Google 搜尋）</div>
            </div>
            <select class="filter-select" data-dm="spec-select" aria-label="選擇關鍵字規格領域"></select>
          </div>
          <div class="dm-spec-list" data-dm="spec-list"></div>
          <div class="dm-spec-foot" data-dm="spec-foot"></div>
        </div>
      </div>
    </section>

    <!-- Row 4: 3-Column AI Market Insights -->
    <section class="section" id="dm-insights-anchor">
      <div class="sales-card dm-card">
        <div class="sales-card-head">
          <div>
            <div class="sub-heading">AI Market Insights（市場需求洞察與行動建議）</div>
            <div class="sales-card-sub" data-dm="insights-sub">自動彙整市場需求趨勢、規格揭露缺口與製造商／品牌可執行的產品與 SEO 行動</div>
          </div>
          <span class="badge badge-neutral" data-dm="insights-period">—</span>
        </div>
        <div class="dm-insights-grid" data-dm="insights-grid"></div>
      </div>
    </section>
  `;
}

function getSelectedCountries() {
  if (!dmData) return [];
  const list = dmData.countries || [];
  if (state.countryIso === "all") return list;
  return list.filter((c) => c.iso2 === state.countryIso);
}

function renderKpis() {
  if (!dmData) return;
  const pill = q("meta-pill");
  if (pill) {
    pill.textContent = `更新時間：${dmData.generated_at_cst || dmData.date} · ${state.range === "7d" ? dmData.window_7d : dmData.window_30d}`;
  }

  const k = dmData.kpis || {};
  const countries = dmData.countries || [];
  const activeC = state.countryIso !== "all" ? countries.find((c) => c.iso2 === state.countryIso) : null;
  const emerging = (dmData.emerging_trends || []).filter(
    (e) => state.domain === "all" || e.domain === state.domain
  );

  const grid = q("kpi-grid");
  if (!grid) return;
  grid.innerHTML = `
    <div class="dm-kpi-card">
      <div class="dm-kpi-lbl">總搜尋聲量 (Total Searches)</div>
      <div class="dm-kpi-val">${activeC ? activeC.demand_7d.toLocaleString() : Number(k.total_search_volume_7d || 0).toLocaleString()}</div>
      <div class="dm-kpi-sub">${activeC ? `${esc(activeC.name_zh)} 7日需求指數` : `涵蓋 ${k.total_live_keywords || 0} 筆即時熱搜詞`}</div>
    </div>
    <div class="dm-kpi-card">
      <div class="dm-kpi-lbl">監測市場 × 類別 (Pairs)</div>
      <div class="dm-kpi-val">${k.tracked_pairs || 180}</div>
      <div class="dm-kpi-sub">9 大市場 × 20 類 · CES ${k.ces_exhibitors_count || 0} 家</div>
    </div>
    <div class="dm-kpi-card">
      <div class="dm-kpi-lbl">最熱門類別 (Top Category)</div>
      <div class="dm-kpi-val dm-kpi-val-sm">${esc(activeC ? activeC.top_category_zh : k.top_category_zh || "電輔車")}</div>
      <div class="dm-kpi-sub">${activeC ? `${esc(activeC.name_zh)} 最高佔比品類` : `全站佔比 ${k.top_category_share_pct || 0}%`}</div>
    </div>
    <div class="dm-kpi-card">
      <div class="dm-kpi-lbl">竄升關鍵字 (Emerging Trends)</div>
      <div class="dm-pill-wrap">
        ${emerging
          .slice(0, 6)
          .map(
            (e) =>
              `<a class="dm-tag-pill" href="https://www.google.com/search?q=${encodeURIComponent(e.query)}" target="_blank" rel="noopener" title="${esc(e.country_zh)}·${esc(e.category_short)} (${e.forecast_7d_pct >= 0 ? "+" : ""}${e.forecast_7d_pct}%)">${esc(e.query)}</a>`
          )
          .join("")}
      </div>
    </div>
    <div class="dm-kpi-card">
      <div class="dm-kpi-lbl">熱門地區 (Top Region)</div>
      <div class="dm-pill-wrap">
        ${countries
          .slice(0, 5)
          .map(
            (c) =>
              `<button type="button" class="dm-tag-pill ${state.countryIso === c.iso2 ? "active" : ""}" data-pick-country="${esc(c.iso2)}">${esc(c.name_zh)} (${c.global_share_pct}%)</button>`
          )
          .join("")}
      </div>
    </div>
  `;

  grid.querySelectorAll("[data-pick-country]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const iso = btn.dataset.pickCountry;
      state.countryIso = state.countryIso === iso ? "all" : iso;
      syncFilters();
      renderAll();
    });
  });
}

async function renderWorldMap() {
  const wrap = q("world-map");
  if (!wrap || !dmData) return;

  const countries = dmData.countries || [];
  const byNum = new Map(countries.map((c) => [String(c.iso_num).padStart(3, "0"), c]));
  const ok = await ensureGeoLibs();

  if (!ok || !d3Lib || !worldFeatures) {
    wrap.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:6px;padding:8px 0;">
        ${countries
          .map((c) => {
            const pct = Math.round((state.range === "7d" ? c.intensity_7d : c.intensity_30d) * 100);
            return `
              <div style="display:grid;grid-template-columns:72px 1fr 56px;align-items:center;gap:8px;font-size:12px;">
                <strong>${esc(c.name_zh)}</strong>
                <div style="height:12px;background:#eef2f6;border-radius:6px;overflow:hidden;"><div style="width:${pct}%;height:100%;background:#0e7490;"></div></div>
                <span class="mono">${c.global_share_pct}%</span>
              </div>`;
          })
          .join("")}
      </div>`;
    return;
  }

  const W = 560;
  const H = 290;
  const proj = d3Lib.geoNaturalEarth1().fitSize([W - 12, H - 12], worldFeatures);
  const pathGen = d3Lib.geoPath(proj);

  const colorScale = (intensity) => {
    if (intensity <= 0) return "#eef2f6";
    const t = Math.max(0.18, Math.min(1, intensity));
    // Interpolate #bae6fd -> #0e7490
    const r = Math.round(186 + (14 - 186) * t);
    const g = Math.round(230 + (116 - 230) * t);
    const b = Math.round(253 + (144 - 253) * t);
    return `rgb(${r},${g},${b})`;
  };

  wrap.innerHTML = `<div class="dm-map-stage"><svg viewBox="0 0 ${W} ${H}" class="dm-map-svg" role="img" aria-label="全球自行車與微型移動需求熱力地圖"></svg><div class="dm-map-tip hidden"></div></div>`;
  const svg = d3Lib.select(wrap.querySelector("svg"));
  const tip = wrap.querySelector(".dm-map-tip");

  svg
    .selectAll("path")
    .data(worldFeatures.features)
    .join("path")
    .attr("d", pathGen)
    .attr("fill", (d) => {
      const rec = byNum.get(String(d.id).padStart(3, "0"));
      if (!rec) return "#edf2f7";
      const val = state.range === "7d" ? rec.intensity_7d : rec.intensity_30d;
      return colorScale(val);
    })
    .attr("stroke", (d) => {
      const rec = byNum.get(String(d.id).padStart(3, "0"));
      if (rec && state.countryIso === rec.iso2) return "#c84b28";
      return "#ffffff";
    })
    .attr("stroke-width", (d) => {
      const rec = byNum.get(String(d.id).padStart(3, "0"));
      return rec && state.countryIso === rec.iso2 ? 1.8 : 0.6;
    })
    .style("cursor", (d) => (byNum.has(String(d.id).padStart(3, "0")) ? "pointer" : "default"))
    .on("mouseenter", function (event, d) {
      const rec = byNum.get(String(d.id).padStart(3, "0"));
      if (!rec || !tip) return;
      d3Lib.select(this).attr("opacity", 0.85);
      tip.innerHTML = `<strong>${esc(rec.name_zh)} (${esc(rec.iso2)})</strong><br/>全球需求佔比：${rec.global_share_pct}%<br/>主力品類：${esc(rec.top_category_zh)}<br/>熱搜詞：${esc(rec.top_keyword || "—")}`;
      tip.classList.remove("hidden");
    })
    .on("mousemove", (event) => {
      if (!tip) return;
      const rect = wrap.getBoundingClientRect();
      tip.style.left = `${Math.min(event.clientX - rect.left + 12, rect.width - 180)}px`;
      tip.style.top = `${Math.max(8, event.clientY - rect.top - 14)}px`;
    })
    .on("mouseleave", function () {
      d3Lib.select(this).attr("opacity", 1);
      tip?.classList.add("hidden");
    })
    .on("click", (_, d) => {
      const rec = byNum.get(String(d.id).padStart(3, "0"));
      if (!rec) return;
      state.countryIso = state.countryIso === rec.iso2 ? "all" : rec.iso2;
      syncFilters();
      renderAll();
    });
}

function renderHeatTable() {
  const wrap = q("heat-table");
  if (!wrap || !dmData) return;
  const cols = dmData.heat_columns || [];
  const countries = dmData.countries || [];
  const shareKey = state.range === "7d" ? "category_shares_7d" : "category_shares_30d";
  const shortColLabel = (col) => {
    const map = {
      ebike: "電輔車",
      road_gravel: "公路礫石",
      mtb: "登山車",
      components: "零配件",
      escooter: "滑板車",
      mm_other: "電摩共享",
    };
    return map[col.id] || col.label_zh;
  };

  wrap.innerHTML = `
    <table class="data-table dm-heat-table">
      <thead>
        <tr>
          <th class="dm-ht-country">國家</th>
          ${cols.map((c) => `<th class="num-col" title="${esc(c.label_zh)}">${esc(shortColLabel(c))}</th>`).join("")}
        </tr>
      </thead>
      <tbody>
        ${countries
          .map((c) => {
            const shares = c[shareKey] || {};
            const isSel = state.countryIso === c.iso2;
            return `
              <tr class="${isSel ? "pivot-selected-row" : ""}" data-ht-iso="${esc(c.iso2)}" style="cursor:pointer;">
                <td class="dm-ht-country"><strong>${esc(c.name_zh)}</strong> <span class="dm-ht-iso">${esc(c.iso2)}</span></td>
                ${cols
                  .map((col) => {
                    const pct = Number(shares[col.id] || 0);
                    const alpha = Math.min(0.42, (pct / 50) * 0.42);
                    return `<td class="num-col mono" style="background:rgba(14,116,144,${alpha.toFixed(2)});">${pct.toFixed(1)}%</td>`;
                  })
                  .join("")}
              </tr>`;
          })
          .join("")}
      </tbody>
    </table>
  `;

  wrap.querySelectorAll("[data-ht-iso]").forEach((tr) => {
    tr.addEventListener("click", () => {
      const iso = tr.dataset.htIso;
      state.countryIso = state.countryIso === iso ? "all" : iso;
      syncFilters();
      renderAll();
    });
  });
}

function renderSearchTrend() {
  const svgWrap = q("trend-svg");
  const legWrap = q("trend-legend");
  if (!svgWrap || !dmData) return;

  const series = (dmData.search_trend_series || []).filter(
    (s) => state.domain === "all" || s.domain === state.domain
  );
  const dates = dmData.date_keys_30d || [];
  if (!series.length) {
    svgWrap.innerHTML = `<div style="padding:16px;color:var(--ink-muted);">暫無走勢資料</div>`;
    return;
  }

  if (legWrap) {
    legWrap.innerHTML = series
      .map(
        (s) =>
          `<span class="dm-leg-item"><i style="background:${esc(s.color)}"></i>${esc(s.name_zh)}</span>`
      )
      .join("");
  }

  const W = 920;
  const H = 200;
  const padL = 34;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const allVals = series.flatMap((s) => s.daily_30d || []);
  const maxV = Math.max(...allVals, 40);
  const minV = 0;
  const nPts = Math.max(...series.map((s) => (s.daily_30d || []).length), 2);
  const px = (i) => padL + (i / Math.max(nPts - 1, 1)) * plotW;
  const py = (v) => padT + plotH - ((v - minV) / Math.max(maxV - minV, 1)) * plotH;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = py(minV + (maxV - minV) * f);
      const lbl = Math.round(minV + (maxV - minV) * f);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(23,23,21,0.08)" />
              <text x="4" y="${(y + 3).toFixed(1)}" font-size="9.5" fill="#7c7970">${lbl}</text>`;
    })
    .join("");

  const xTicks = [0, 7, 14, 21, nPts - 1]
    .filter((i) => i < dates.length)
    .map(
      (i) =>
        `<text x="${px(i).toFixed(1)}" y="${H - 6}" text-anchor="middle" font-size="9.5" fill="#7c7970">${esc((dates[i] || "").slice(5))}</text>`
    )
    .join("");

  const paths = series
    .map((s) => {
      const pts = (s.daily_30d || []).map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");
      return `<polyline points="${pts}" fill="none" stroke="${esc(s.color)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.92" />`;
    })
    .join("");

  svgWrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="近 30 日熱門產品類別搜尋走勢">
      ${gridLines}
      ${paths}
      ${xTicks}
    </svg>
  `;
}

function renderCategoryDonut() {
  const wrap = q("donut-wrap");
  if (!wrap || !dmData) return;

  const raw = (dmData.category_heat_donut || []).filter(
    (c) => state.domain === "all" || c.domain === state.domain
  );
  const valKey = state.range === "7d" ? "score_7d" : "score_30d";
  const total = Math.max(raw.reduce((s, c) => s + Number(c[valKey] || 0), 0), 1);
  const items = raw
    .map((c) => ({ ...c, pct: (Number(c[valKey] || 0) / total) * 100 }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 12);

  const cx = 86;
  const cy = 86;
  const r = 64;
  const circ = 2 * Math.PI * r;
  let acc = 0;
  const segs = items
    .map((it) => {
      const dash = (it.pct / 100) * circ;
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${esc(it.color)}" stroke-width="24"
        stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}"
        stroke-dashoffset="${(-acc).toFixed(2)}" transform="rotate(-90 ${cx} ${cy})">
        <title>${esc(it.name_zh)}: ${it.pct.toFixed(1)}%</title>
      </circle>`;
      acc += dash;
      return seg;
    })
    .join("");

  const top = items[0];
  wrap.innerHTML = `
    <div class="dm-donut-svg-box">
      <svg viewBox="0 0 172 172" style="width:168px;height:168px;display:block;">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#edf2f7" stroke-width="24" />
        ${segs}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="11" fill="#7c7970">最高熱度</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="13" font-weight="700" fill="#171715">${esc(top?.name_zh || "—")}</text>
      </svg>
    </div>
    <div class="dm-donut-legend">
      ${items
        .map(
          (it) => `
          <div class="dm-donut-row">
            <span class="dm-donut-lbl"><i style="background:${esc(it.color)}"></i>${it.icon} ${esc(it.name_zh)}</span>
            <strong class="mono">${it.pct.toFixed(1)}%</strong>
          </div>`
        )
        .join("")}
    </div>
  `;
}

function renderKeywordSpec() {
  const listEl = q("spec-list");
  const footEl = q("spec-foot");
  if (!listEl || !dmData) return;

  const pack = dmData.keyword_specs?.[state.specDomain];
  if (!pack || !(pack.items || []).length) {
    listEl.innerHTML = `<div style="padding:18px;color:var(--ink-muted);">暫無規格資料</div>`;
    return;
  }

  listEl.innerHTML = pack.items
    .map((it) => {
      const sampleHint = (it.sample_queries || []).slice(0, 2).join(" / ");
      const searchQ = `${it.spec} ${state.specDomain === "micromobility_spec" ? "electric scooter" : "ebike bicycle"}`;
      return `
        <a class="dm-spec-row" href="https://www.google.com/search?q=${encodeURIComponent(searchQ)}" target="_blank" rel="noopener" title="${esc(sampleHint || it.spec_zh)}">
          <span class="dm-spec-rank">${it.rank}</span>
          <div class="dm-spec-body">
            <div class="dm-spec-head">
              <strong>${esc(it.spec)}</strong>
              <span class="dm-spec-zh">${esc(it.spec_zh)}</span>
              <span class="dm-spec-cnt mono">提及 ${it.mentions} 次</span>
            </div>
            <div class="dm-spec-track">
              <div class="dm-spec-fill" style="width:${Math.max(6, it.bar_pct)}%;"></div>
            </div>
          </div>
        </a>`;
    })
    .join("");

  if (footEl) {
    footEl.textContent = `依該領域即時 Google Autocomplete 規格探針（${pack.probe_count || 0} 詞）與全站 1,000+ 熱搜長尾詞、每日報導及 CES 2027 規格共現頻次排序，顯示前 10 大 Key Spec。`;
  }
}

function renderAiInsights() {
  const grid = q("insights-grid");
  const per = q("insights-period");
  if (!grid || !dmData) return;
  const ai = dmData.ai_insights || {};
  if (per) per.textContent = ai.period_label || dmData.date || "即時洞察";

  grid.innerHTML = `
    <div class="dm-insight-col">
      <div class="dm-insight-title">⚡ 市場需求趨勢</div>
      <ul>${(ai.trends || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    </div>
    <div class="dm-insight-col">
      <div class="dm-insight-title">ℹ️ 市場缺口與機會</div>
      <ul>${(ai.gaps_opportunities || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    </div>
    <div class="dm-insight-col">
      <div class="dm-insight-title">✅ 製造商／品牌可採取的行動</div>
      <ul>${(ai.actions || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
    </div>
  `;
}

function syncFilters() {
  const rSel = q("range-select");
  if (rSel) rSel.value = state.range;
  const dSel = q("domain-select");
  if (dSel) dSel.value = state.domain;
  const cSel = q("country-select");
  if (cSel && dmData) {
    if (!cSel.options.length) {
      cSel.innerHTML =
        `<option value="all">全部 9 大市場 (All Countries)</option>` +
        (dmData.countries || [])
          .map((c) => `<option value="${esc(c.iso2)}">${esc(c.name_zh)} (${esc(c.name_en)})</option>`)
          .join("");
    }
    cSel.value = state.countryIso;
  }
  const sSel = q("spec-select");
  if (sSel && dmData) {
    if (!sSel.options.length) {
      sSel.innerHTML = (dmData.spec_domains || [])
        .map((d) => `<option value="${esc(d.id)}">${esc(d.name_zh)}</option>`)
        .join("");
    }
    sSel.value = state.specDomain;
  }
}

function renderAll() {
  renderKpis();
  renderWorldMap();
  renderHeatTable();
  renderSearchTrend();
  renderCategoryDonut();
  renderKeywordSpec();
  renderAiInsights();
}

function bindEvents() {
  q("range-select")?.addEventListener("change", (e) => {
    state.range = e.target.value || "7d";
    renderAll();
  });
  q("domain-select")?.addEventListener("change", (e) => {
    state.domain = e.target.value || "all";
    renderAll();
  });
  q("country-select")?.addEventListener("change", (e) => {
    state.countryIso = e.target.value || "all";
    renderAll();
  });
  q("spec-select")?.addEventListener("change", (e) => {
    state.specDomain = e.target.value || "motors";
    renderKeywordSpec();
  });
  q("btn-clear")?.addEventListener("click", () => {
    state.range = "7d";
    state.domain = "all";
    state.countryIso = "all";
    state.specDomain = "motors";
    syncFilters();
    renderAll();
  });
}

export async function mountDemandMapDashboard(containerEl) {
  mountEl = containerEl;
  if (initialized) return;
  initialized = true;
  mountEl.innerHTML = buildShellHtml();

  try {
    const resp = await fetch(`data/demand_map.json?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    dmData = await resp.json();
  } catch (err) {
    mountEl.innerHTML = `<div class="section"><div class="intel-card" style="padding:24px;">載入 DemandMap 需求地圖資料失敗：${esc(err.message)}</div></div>`;
    initialized = false;
    return;
  }

  syncFilters();
  renderAll();
  bindEvents();
}
