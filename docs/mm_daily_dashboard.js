// Micro-mobility Daily Intelligence Dashboard (微型移動每日情報)
// Tracks Lime, Also (Rivian spin-off), Micromobility Industries Newsroom,
// Zag Daily, and 12 major global micro-mobility brands/operators with
// Traditional Chinese translation, brand momentum board, event-type filters,
// CSV export, and autonomous-driving exclusion.

let intelData = null;
let cesData = null;
let initialized = false;
let mountEl = null;

const state = {
  brand: "all",       // "all" | brand_id
  eventType: "all",   // "all" | event_type_id
  source: "all",      // "all" | "micromobility_io_news" | "zagdaily" | "brand_wire"
  newOnly: false,
  search: "",
  cesDomain: "all",   // "all" | "bicycle" | "micromobility"
  cesSubcat: "all",   // "all" | subcategory_id
  cesSearch: "",
};

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function q(key) {
  return mountEl?.querySelector(`[data-mmd="${key}"]`);
}

function getBrandMap() {
  const m = new Map();
  (intelData?.brands || []).forEach((b) => m.set(b.id, b));
  return m;
}

function getEventMap() {
  const m = new Map();
  (intelData?.event_types || []).forEach((ev) => m.set(ev.id, ev));
  return m;
}

function getFilteredItems() {
  if (!intelData) return [];
  const kw = state.search.trim().toLowerCase();
  return (intelData.items || []).filter((it) => {
    if (state.brand !== "all" && !(it.brands || []).includes(state.brand)) return false;
    if (state.eventType !== "all" && it.event_type !== state.eventType) return false;
    if (state.source === "micromobility_io_news" && it.source_id !== "micromobility_io_news") return false;
    if (state.source === "zagdaily" && it.source_id !== "zagdaily") return false;
    if (state.source === "brand_wire" && !String(it.source_id || "").startsWith("brand:")) return false;
    if (state.newOnly && !it.is_new) return false;
    if (kw) {
      const hay = `${it.title_zh || ""} ${it.title || ""} ${it.summary_zh || ""} ${it.summary || ""} ${it.publisher || ""} ${(it.brands || []).join(" ")}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function buildShellHtml() {
  return `
    <section class="section mmd-section" id="mmd-summary-anchor">
      <div class="section-header sales-header-row">
        <div>
          <div class="section-kicker">MICRO-MOBILITY DAILY INTELLIGENCE · 微型移動每日品牌情報（已排除自動駕駛）</div>
          <h2 class="section-title">微型移動每日情報：Lime、Also、Micromobility.io 與全球大品牌動向</h2>
          <p class="section-desc">每日自動追蹤 Lime（li.me）、Also（ridealso.com）、Micromobility Industries Newsroom（micromobility.io/news）、Zag Daily 及 Voi、Dott/Tier、Bolt、Bird、Lyft/Citi Bike、Segway-Ninebot、NIU、Gogoro、Yadea、VanMoof、Cowboy、Rad Power Bikes 共 14 大品牌動向，統一翻譯為繁體中文並自動過濾自動駕駛／Robotaxi 等非微型移動新聞。</p>
        </div>
        <div class="sales-meta-pill" data-mmd="meta-pill">每日 07:00 CST 自動更新</div>
      </div>

      <!-- Daily Executive Takeaways -->
      <div class="intel-card mmd-brief-card">
        <div class="sales-card-head">
          <div>
            <div class="sub-heading">當日重點結論與焦點脈絡</div>
            <div class="sales-card-sub" data-mmd="excluded-note">自動排除：自動駕駛、Robotaxi、無人車等非微型移動議題</div>
          </div>
          <div class="mmd-direct-chips" data-mmd="direct-chips"></div>
        </div>
        <ul class="mmd-summary-list" data-mmd="summary-list"></ul>
      </div>

      <!-- KPI Strip -->
      <div class="kpi-strip sales-kpi-strip" data-mmd="kpi-strip"></div>
    </section>

    <!-- Brand Radar Board -->
    <section class="section" id="mmd-brands-anchor">
      <div class="sales-card">
        <div class="sales-card-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">14 MAJOR BRANDS MONITOR · 大品牌動向雷達</div>
            <div class="sub-heading">全球 14 大微型移動品牌：近 7 日／30 日聲量與最新動態</div>
            <div class="sales-card-sub">點擊任一品牌卡片可即時篩選下方情報清單；標示官方網站連結便於一鍵查證原文</div>
          </div>
          <button type="button" class="btn btn-sm" data-mmd="btn-clear-brand">顯示全部品牌</button>
        </div>
        <div class="mmd-brand-grid" data-mmd="brand-grid"></div>
      </div>
    </section>

    <!-- Filterable Intelligence Stream -->
    <section class="section" id="mmd-feed-anchor">
      <div class="intel-card">
        <div class="sales-card-head mmd-feed-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">BRAND &amp; INDUSTRY WIRE · 每日品牌與標案情報總表</div>
            <div class="sub-heading" data-mmd="feed-title">最新微型移動品牌動向（繁體中文對照原文）</div>
            <div class="sales-card-sub" data-mmd="feed-sub">—</div>
          </div>
          <div class="mmd-feed-actions">
            <button type="button" class="btn btn-sm" data-mmd="btn-export-csv">匯出 CSV</button>
            <button type="button" class="btn btn-sm" data-mmd="btn-reset">重設篩選</button>
          </div>
        </div>

        <div class="mmd-event-pills" data-mmd="event-pills"></div>

        <div class="mmd-filter-bar">
          <input type="search" class="filter-input mmd-search-input" data-mmd="search" placeholder="搜尋中文或原文標題、品牌（Lime / Also / Voi / Gogoro）、城市或標案..." />
          <select class="filter-select" data-mmd="brand-select" aria-label="依品牌篩選"></select>
          <select class="filter-select" data-mmd="source-select" aria-label="依來源篩選">
            <option value="all">全部情報來源</option>
            <option value="micromobility_io_news">Micromobility.io Newsroom</option>
            <option value="zagdaily">Zag Daily</option>
            <option value="brand_wire">各品牌即時追蹤線</option>
          </select>
          <label class="filter-new-toggle" title="僅顯示今日新收錄的動態">
            <input type="checkbox" data-mmd="new-only" />
            <span>僅看新增</span>
            <span class="badge badge-new">NEW</span>
          </label>
        </div>

        <div class="table-wrap" data-mmd="feed-table"></div>
      </div>
    </section>

    <!-- CES 2027 Official Exhibitor & News Tracker: Bicycle vs Micro-mobility -->
    <section class="section" id="mmd-ces-anchor">
      <div class="intel-card">
        <div class="sales-card-head mmd-feed-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">CES 2027 MOBILITY TRACKER · 自行車 vs 微型移動 雙主軸分類</div>
            <div class="sub-heading">CES 2027 官方展商名錄與新品追蹤（區分 🚲 自行車／電輔車 vs 🛴 微型移動）</div>
            <div class="sales-card-sub" data-mmd="ces-sub">直接掃描 CES 2027 官方展商名錄（exhibitors.ces.tech）並自動區分自行車與微型移動分類，已排除自動駕駛與一般 3C 攤位</div>
          </div>
          <div class="mmd-feed-actions">
            <a class="btn btn-sm" href="https://exhibitors.ces.tech/8_0/explore/exhibitor-gallery.cfm?featured=false" target="_blank" rel="noopener">CES 官方名錄 ↗</a>
            <button type="button" class="btn btn-sm" data-mmd="btn-ces-csv">匯出 CES CSV</button>
          </div>
        </div>

        <ul class="mmd-summary-list" data-mmd="ces-summary" style="margin-bottom:14px;"></ul>

        <div class="mmd-ces-domain-bar" data-mmd="ces-domain-pills"></div>
        <div class="mmd-event-pills" data-mmd="ces-subcat-pills"></div>

        <div class="mmd-filter-bar">
          <input type="search" class="filter-input mmd-search-input" data-mmd="ces-search" placeholder="搜尋 CES 展商名稱、攤位號、產品簡介（如 Velopower、Envo、GR1T、Inmotion、dashmoto、EcoG）..." />
          <button type="button" class="btn btn-sm" data-mmd="btn-ces-reset">重設 CES 篩選</button>
        </div>

        <div class="table-wrap" data-mmd="ces-table"></div>

        <div class="mmd-ces-news-wrap" data-mmd="ces-news"></div>
      </div>
    </section>
  `;
}

function renderSummaryAndKpis() {
  if (!intelData) return;
  const pill = q("meta-pill");
  if (pill) {
    pill.textContent = `更新時間：${intelData.generated_at_cst || intelData.date} · 近 ${intelData.window_days || 45} 日追蹤`;
  }
  const exEl = q("excluded-note");
  if (exEl && intelData.excluded_topics_zh) {
    exEl.textContent = `品質過濾：已自動排除「${intelData.excluded_topics_zh}」`;
  }

  const directEl = q("direct-chips");
  if (directEl) {
    const featured = [
      { name: "Lime 官網", url: "https://www.li.me/", ok: true },
      { name: "Also 官網", url: "https://ridealso.com/", ok: true },
      ...(intelData.direct_sources || []).map((s) => ({
        name: s.name,
        url: s.url,
        ok: s.status === "ok",
        cnt: s.kept,
      })),
    ];
    directEl.innerHTML = featured
      .map(
        (s) => `
        <a class="source-chip" href="${esc(s.url)}" target="_blank" rel="noopener">
          <span class="status-dot ${s.ok ? "" : "err"}"></span>
          <strong>${esc(s.name)}</strong>
          ${typeof s.cnt === "number" ? `<span class="cnt">${s.cnt} 則</span>` : ""}
        </a>`
      )
      .join("");
  }

  const sumEl = q("summary-list");
  if (sumEl) {
    sumEl.innerHTML = (intelData.summary_lines || [])
      .map((line) => `<li>${esc(line)}</li>`)
      .join("");
  }

  const items = intelData.items || [];
  const board = intelData.brand_board || [];
  const activeBrands = board.filter((b) => b.count_30d > 0).length;
  const contractsCount = intelData.event_counts?.contract || 0;
  const financeCount = intelData.event_counts?.finance || 0;
  const topBrand = board[0];

  const kpiEl = q("kpi-strip");
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">收錄微型移動情報（已過濾自駕）</div>
        <div class="kpi-value">${items.length}</div>
        <div class="kpi-sub">追蹤日期：${esc(intelData.date)} · 近 ${intelData.window_days || 45} 日</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">活躍追蹤大品牌</div>
        <div class="kpi-value">${activeBrands} <span class="kpi-yoy neutral">/ ${board.length}</span></div>
        <div class="kpi-sub">涵蓋 Lime、Also、Voi、Bolt、Dott、Segway、Gogoro 等</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">近 7 日最熱門品牌</div>
        <div class="kpi-value kpi-value-sm">${esc(topBrand?.name_zh || "—")} <span class="kpi-yoy accent">${topBrand?.count_7d || 0} 則</span></div>
        <div class="kpi-sub">近 30 日累計 ${topBrand?.count_30d || 0} 則動態</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">城市標案／資本財報動向</div>
        <div class="kpi-value">${contractsCount} <span class="kpi-yoy neutral">/ ${financeCount}</span></div>
        <div class="kpi-sub">標案許可 ${contractsCount} 則 · 融資／財報 ${financeCount} 則</div>
      </div>
    `;
  }
}

function renderBrandBoard() {
  const grid = q("brand-grid");
  if (!grid || !intelData) return;
  const evMap = getEventMap();

  grid.innerHTML = (intelData.brand_board || [])
    .map((b) => {
      const isSelected = state.brand === b.id;
      const momHtml =
        b.momentum > 0
          ? `<span class="seo-delta pos">▲ +${b.momentum}</span>`
          : b.momentum < 0
            ? `<span class="seo-delta cool">▼ ${b.momentum}</span>`
            : `<span class="seo-delta neutral">0</span>`;
      const topEv = b.top_event_type ? evMap.get(b.top_event_type) : null;
      const latestText = b.latest_title_zh || b.latest_title || "近期暫無新動態";
      return `
        <div class="mmd-brand-card ${isSelected ? "active" : ""}" data-brand-card="${esc(b.id)}" role="button" tabindex="0">
          <div class="mmd-brand-top">
            <div class="mmd-brand-name">
              <span class="cat-dot" style="background:${esc(b.color)}"></span>
              <strong>${esc(b.name_zh)}</strong>
              <span class="mmd-brand-seg">${esc(b.segment)}</span>
            </div>
            <a class="mmd-brand-link" href="${esc(b.url)}" target="_blank" rel="noopener" title="前往 ${esc(b.name)} 官網" onclick="event.stopPropagation()">官網 ↗</a>
          </div>
          <div class="mmd-brand-metrics">
            <span>7日 <strong>${b.count_7d}</strong></span>
            <span>30日 <strong>${b.count_30d}</strong></span>
            <span>週動能 ${momHtml}</span>
            ${topEv ? `<span class="badge badge-neutral">${topEv.icon} ${esc(topEv.name_zh)}</span>` : ""}
          </div>
          <div class="mmd-brand-latest" title="${esc(b.latest_title || "")}">
            ${b.latest_date ? `<span class="mono" style="color:var(--ink-muted);margin-right:4px;">${esc(b.latest_date)}</span>` : ""}${esc(latestText)}
          </div>
        </div>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-brand-card]").forEach((card) => {
    const toggle = () => {
      const bid = card.dataset.brandCard;
      state.brand = state.brand === bid ? "all" : bid;
      syncSelectors();
      renderBrandBoard();
      renderFeed();
    };
    card.addEventListener("click", toggle);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
  });
}

function renderEventPills() {
  const el = q("event-pills");
  if (!el || !intelData) return;
  const total = (intelData.items || []).length;
  const counts = intelData.event_counts || {};

  el.innerHTML = [
    `<button type="button" class="tool-btn ${state.eventType === "all" ? "active" : ""}" data-ev="all">全部事件（${total}）</button>`,
    ...(intelData.event_types || []).map(
      (ev) =>
        `<button type="button" class="tool-btn ${state.eventType === ev.id ? "active" : ""}" data-ev="${esc(ev.id)}">${ev.icon} ${esc(ev.name_zh)}（${counts[ev.id] || 0}）</button>`
    ),
  ].join("");

  el.querySelectorAll("[data-ev]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.eventType = btn.dataset.ev || "all";
      renderEventPills();
      renderFeed();
    });
  });
}

function syncSelectors() {
  const bSel = q("brand-select");
  if (bSel && intelData) {
    if (!bSel.options.length) {
      bSel.innerHTML =
        `<option value="all">全部 14 大品牌</option>` +
        (intelData.brand_board || [])
          .map((b) => `<option value="${esc(b.id)}">${esc(b.name_zh)}（${b.count_30d}）</option>`)
          .join("");
    }
    bSel.value = state.brand;
  }
  const sSel = q("source-select");
  if (sSel) sSel.value = state.source;
  const newChk = q("new-only");
  if (newChk) newChk.checked = state.newOnly;
}

function renderFeed() {
  const tbl = q("feed-table");
  const sub = q("feed-sub");
  if (!tbl || !intelData) return;

  const list = getFilteredItems();
  const brandMap = getBrandMap();
  const evMap = getEventMap();

  if (sub) {
    const scopeBrand = state.brand === "all" ? "全部品牌" : brandMap.get(state.brand)?.name_zh || state.brand;
    sub.textContent = `篩選範圍：${scopeBrand} ｜ 顯示 ${list.length} / ${(intelData.items || []).length} 則動態`;
  }

  if (!list.length) {
    tbl.innerHTML = `<div style="padding:26px;text-align:center;color:var(--ink-muted);font-size:13px;">查無符合條件的微型移動情報，可點擊「重設篩選」檢視全部動態。</div>`;
    return;
  }

  tbl.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:94px;">日期</th>
          <th style="width:158px;">品牌標籤</th>
          <th style="width:136px;">動向分類</th>
          <th>繁體中文標題與摘要（對照原文）</th>
          <th style="width:132px;">來源媒體</th>
          <th style="width:74px;">連結</th>
        </tr>
      </thead>
      <tbody>
        ${list
          .map((it) => {
            const ev = evMap.get(it.event_type) || { icon: "📰", name_zh: "產業綜合", color: "#6b7280" };
            const brandBadges = (it.brands || []).length
              ? (it.brands || [])
                  .map((bid) => {
                    const b = brandMap.get(bid);
                    return `<button type="button" class="badge badge-neutral mmd-inline-brand" data-pick-brand="${esc(bid)}" style="border-left:3px solid ${esc(b?.color || "#0e7490")};">${esc(b?.name || bid)}</button>`;
                  })
                  .join(" ")
              : `<span class="badge badge-neutral">產業綜合</span>`;
            const titleZh = it.title_zh || it.title;
            const showOrig = it.title && titleZh !== it.title;
            const summaryLine = it.summary_zh || it.summary || "";
            return `
              <tr>
                <td class="mono">${esc(it.date || "近期")}${it.is_new ? '<br/><span class="badge badge-new">NEW</span>' : ""}</td>
                <td><div class="tag-list">${brandBadges}</div></td>
                <td><span class="badge badge-neutral" style="border-left:3px solid ${esc(ev.color)};">${ev.icon} ${esc(ev.name_zh)}</span></td>
                <td>
                  <a class="article-title-link" style="margin:0;" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(titleZh)}</a>
                  ${showOrig ? `<div class="takeaway-line" style="font-size:11px;color:var(--ink-muted);">${esc(it.title)}</div>` : ""}
                  ${summaryLine ? `<div class="takeaway-line" style="font-size:11.5px;margin-top:2px;">${esc(summaryLine)}</div>` : ""}
                </td>
                <td style="font-size:12px;">${esc(it.publisher || it.source_name || "—")}</td>
                <td><a class="btn btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener">原文 ↗</a></td>
              </tr>`;
          })
          .join("")}
      </tbody>
    </table>
  `;

  tbl.querySelectorAll("[data-pick-brand]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const bid = btn.dataset.pickBrand;
      state.brand = state.brand === bid ? "all" : bid;
      syncSelectors();
      renderBrandBoard();
      renderFeed();
    });
  });
}

function exportCsv() {
  if (!intelData) return;
  const rows = getFilteredItems();
  const evMap = getEventMap();
  const header = ["日期", "品牌", "動向分類", "中文標題", "原文標題", "來源媒體", "網址"];
  const lines = [
    header.join(","),
    ...rows.map((it) =>
      [
        it.date || "",
        (it.brands || []).join("|"),
        evMap.get(it.event_type)?.name_zh || it.event_type || "",
        it.title_zh || it.title || "",
        it.title || "",
        it.publisher || it.source_name || "",
        it.url || "",
      ]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(",")
    ),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `micromobility_daily_intel_${intelData.date || "latest"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function bindEvents() {
  q("search")?.addEventListener("input", (e) => {
    state.search = e.target.value || "";
    renderFeed();
  });
  q("brand-select")?.addEventListener("change", (e) => {
    state.brand = e.target.value || "all";
    renderBrandBoard();
    renderFeed();
  });
  q("source-select")?.addEventListener("change", (e) => {
    state.source = e.target.value || "all";
    renderFeed();
  });
  q("new-only")?.addEventListener("change", (e) => {
    state.newOnly = Boolean(e.target.checked);
    renderFeed();
  });
  q("btn-clear-brand")?.addEventListener("click", () => {
    state.brand = "all";
    syncSelectors();
    renderBrandBoard();
    renderFeed();
  });
  q("btn-reset")?.addEventListener("click", () => {
    state.brand = "all";
    state.eventType = "all";
    state.source = "all";
    state.newOnly = false;
    state.search = "";
    const sEl = q("search");
    if (sEl) sEl.value = "";
    syncSelectors();
    renderBrandBoard();
    renderEventPills();
    renderFeed();
  });
  q("btn-export-csv")?.addEventListener("click", exportCsv);
  q("ces-search")?.addEventListener("input", (e) => {
    state.cesSearch = e.target.value || "";
    renderCesTable();
  });
  q("btn-ces-reset")?.addEventListener("click", () => {
    state.cesDomain = "all";
    state.cesSubcat = "all";
    state.cesSearch = "";
    const cs = q("ces-search");
    if (cs) cs.value = "";
    renderCesSection();
  });
  q("btn-ces-csv")?.addEventListener("click", exportCesCsv);
}

function getFilteredCesExhibitors() {
  if (!cesData) return [];
  const kw = state.cesSearch.trim().toLowerCase();
  return (cesData.exhibitors || []).filter((e) => {
    if (state.cesDomain !== "all" && e.domain !== state.cesDomain) return false;
    if (state.cesSubcat !== "all" && e.subcategory !== state.cesSubcat) return false;
    if (kw) {
      const hay = `${e.name || ""} ${e.booth || ""} ${e.domain_zh || ""} ${e.subcategory_zh || ""} ${e.description_zh || ""} ${e.description || ""}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function renderCesSection() {
  const sumEl = q("ces-summary");
  const subEl = q("ces-sub");
  const domEl = q("ces-domain-pills");
  const scEl = q("ces-subcat-pills");
  if (!cesData) {
    if (q("ces-table")) {
      q("ces-table").innerHTML = `<div style="padding:20px;text-align:center;color:var(--ink-muted);font-size:13px;">尚無 CES 展商資料。</div>`;
    }
    return;
  }

  const c = cesData.counts || {};
  if (subEl) {
    subEl.textContent = `${cesData.edition || "CES 2027"} 官方展商名錄掃描 ${(cesData.total_directory_scanned || 0).toLocaleString()} 家 ｜ 篩選 ${c.total || 0} 家（🚲 自行車／電輔車 ${c.bicycle || 0} 家 · 🛴 微型移動 ${c.micromobility || 0} 家）｜ 更新：${cesData.generated_at_cst || cesData.date}`;
  }
  if (sumEl) {
    sumEl.innerHTML = (cesData.summary_lines || []).map((line) => `<li>${esc(line)}</li>`).join("");
  }

  if (domEl) {
    domEl.innerHTML = [
      `<button type="button" class="tool-btn ${state.cesDomain === "all" ? "active" : ""}" data-ces-dom="all">全部 CES 2027 展商（${c.total || 0}）</button>`,
      `<button type="button" class="tool-btn ${state.cesDomain === "bicycle" ? "active" : ""}" data-ces-dom="bicycle">🚲 自行車／電輔車 Bicycle（${c.bicycle || 0}）</button>`,
      `<button type="button" class="tool-btn ${state.cesDomain === "micromobility" ? "active" : ""}" data-ces-dom="micromobility">🛴 微型移動 Micro-mobility（${c.micromobility || 0}）</button>`,
    ].join("");
    domEl.querySelectorAll("[data-ces-dom]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cesDomain = btn.dataset.cesDom || "all";
        state.cesSubcat = "all";
        renderCesSection();
      });
    });
  }

  if (scEl) {
    const bySub = c.by_subcategory || {};
    const visibleSubs = (cesData.subcategories || []).filter(
      (sc) => state.cesDomain === "all" || sc.domain === state.cesDomain
    );
    scEl.innerHTML = [
      `<button type="button" class="tool-btn ${state.cesSubcat === "all" ? "active" : ""}" data-ces-sub="all">全部細分類</button>`,
      ...visibleSubs.map(
        (sc) =>
          `<button type="button" class="tool-btn ${state.cesSubcat === sc.id ? "active" : ""}" data-ces-sub="${esc(sc.id)}">${sc.icon} ${esc(sc.name_zh)}（${bySub[sc.id] || 0}）</button>`
      ),
    ].join("");
    scEl.querySelectorAll("[data-ces-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.cesSubcat = btn.dataset.cesSub || "all";
        renderCesSection();
      });
    });
  }

  renderCesTable();
  renderCesNews();
}

function renderCesTable() {
  const tbl = q("ces-table");
  if (!tbl || !cesData) return;
  const rows = getFilteredCesExhibitors();
  if (!rows.length) {
    tbl.innerHTML = `<div style="padding:20px;text-align:center;color:var(--ink-muted);font-size:13px;">查無符合條件的 CES 2027 展商。</div>`;
    return;
  }

  tbl.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:128px;">主分類</th>
          <th style="width:146px;">細分類別</th>
          <th style="width:200px;">CES 2027 展商名稱</th>
          <th style="width:90px;">攤位號</th>
          <th>官方產品簡介（繁體中文對照原文）</th>
          <th style="width:76px;">官方頁</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map((e) => {
            const isBike = e.domain === "bicycle";
            const domBadge = isBike
              ? `<span class="badge mmd-ces-badge-bike">🚲 自行車／電輔車</span>`
              : `<span class="badge mmd-ces-badge-mm">🛴 微型移動</span>`;
            const descZh = e.description_zh || e.description || "";
            const showOrig = e.description && descZh !== e.description;
            return `
              <tr>
                <td>${domBadge}</td>
                <td><span class="badge badge-neutral" style="border-left:3px solid ${esc(e.subcategory_color || "#0e7490")};">${e.subcategory_icon || ""} ${esc(e.subcategory_zh)}</span></td>
                <td><strong>${esc(e.name)}</strong></td>
                <td class="mono">${esc(e.booth || "—")}</td>
                <td>
                  <div style="font-size:12.5px;line-height:1.5;">${esc(descZh)}</div>
                  ${showOrig ? `<div class="takeaway-line" style="font-size:11px;color:var(--ink-muted);margin-top:2px;">${esc(e.description)}</div>` : ""}
                </td>
                <td><a class="btn btn-sm" href="${esc(e.url)}" target="_blank" rel="noopener">CES ↗</a></td>
              </tr>`;
          })
          .join("")}
      </tbody>
    </table>
  `;
}

function renderCesNews() {
  const wrap = q("ces-news");
  if (!wrap || !cesData) return;
  const news = (cesData.news || []).filter(
    (n) => state.cesDomain === "all" || n.domain === state.cesDomain
  );
  if (!news.length) {
    wrap.innerHTML = "";
    return;
  }
  wrap.innerHTML = `
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border-hairline);">
      <div class="sub-heading" style="font-size:13.5px;margin-bottom:8px;">CES 自行車／微型移動相關新聞快訊（${news.length} 則）</div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:94px;">日期</th>
              <th style="width:128px;">主分類</th>
              <th>繁體中文標題（對照原文）</th>
              <th style="width:130px;">來源媒體</th>
            </tr>
          </thead>
          <tbody>
            ${news
              .slice(0, 10)
              .map((n) => {
                const isBike = n.domain === "bicycle";
                const domBadge = isBike
                  ? `<span class="badge mmd-ces-badge-bike">🚲 自行車</span>`
                  : `<span class="badge mmd-ces-badge-mm">🛴 微型移動</span>`;
                return `
                  <tr>
                    <td class="mono">${esc(n.date || "近期")}</td>
                    <td>${domBadge}</td>
                    <td>
                      <a class="article-title-link" style="margin:0;" href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title_zh || n.title)}</a>
                      ${n.title_zh && n.title_zh !== n.title ? `<div class="takeaway-line" style="font-size:11px;color:var(--ink-muted);">${esc(n.title)}</div>` : ""}
                    </td>
                    <td style="font-size:12px;">${esc(n.publisher || "—")}</td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function exportCesCsv() {
  if (!cesData) return;
  const rows = getFilteredCesExhibitors();
  const header = ["主分類", "細分類別", "展商名稱", "攤位號", "中文簡介", "原文簡介", "CES官方連結"];
  const lines = [
    header.join(","),
    ...rows.map((e) =>
      [
        e.domain_zh || e.domain || "",
        e.subcategory_zh || e.subcategory || "",
        e.name || "",
        e.booth || "",
        e.description_zh || "",
        e.description || "",
        e.url || "",
      ]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(",")
    ),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ces_2027_mobility_${cesData.date || "latest"}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export async function mountMmDailyDashboard(containerEl) {
  mountEl = containerEl;
  if (initialized) return;
  initialized = true;
  mountEl.innerHTML = buildShellHtml();

  try {
    const [intelResp, cesResp] = await Promise.all([
      fetch(`data/mm_daily_intel.json?t=${Date.now()}`, { cache: "no-store" }),
      fetch(`data/ces_mobility.json?t=${Date.now()}`, { cache: "no-store" }).catch(() => null),
    ]);
    if (!intelResp.ok) throw new Error(`HTTP ${intelResp.status}`);
    intelData = await intelResp.json();
    if (cesResp && cesResp.ok) {
      cesData = await cesResp.json();
    }
  } catch (err) {
    mountEl.innerHTML = `<div class="section"><div class="intel-card" style="padding:24px;">載入微型移動每日情報失敗：${esc(err.message)}</div></div>`;
    initialized = false;
    return;
  }

  renderSummaryAndKpis();
  syncSelectors();
  renderBrandBoard();
  renderEventPills();
  renderFeed();
  renderCesSection();
  bindEvents();
}
