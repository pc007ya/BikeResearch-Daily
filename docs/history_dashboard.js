// Permanent Historical Archive Database (4th Top-Level Tab)
// Permanently indexes & views all Daily JSON reports, Daily PPTX decks,
// Weekly Sales snapshots, and Daily SEO snapshots. Archives aged >= 60 days
// (over 2 months) are presented in the primary archived vault, with year-month
// filtering, instant full-text search, and inline snapshot loading.

let historyIndex = null;
let initialized = false;
let mountEl = null;
let openDailyCallback = null;
let viewerLoadVersion = 0;

const state = {
  scope: "over60",     // "over60" (60 天以上歸檔) | "all" (全部永久存檔)
  assetType: "all",    // "all" | "daily" | "sales" | "seo"
  yearMonth: "all",    // "all" | "YYYY-MM"
  search: "",
  activeItem: null,    // { type, date, file, pptx_file, has_pptx }
  viewerSearch: "",
};

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtYearMonth(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || "";
  const [y, m] = ym.split("-");
  return `${y} 年 ${Number(m)} 月`;
}

function typeLabel(t) {
  if (t === "daily") return "每日情報 + PPTX";
  if (t === "sales") return "每週銷售快照";
  if (t === "seo") return "自行車 SEO 快照";
  if (t === "micromobility_seo") return "微型移動 SEO 快照";
  if (t === "mm_daily") return "微型移動每日情報";
  return t;
}

function typeBadgeClass(t) {
  if (t === "daily" || t === "mm_daily") return "badge-measured";
  if (t === "sales") return "badge-accent";
  if (t === "seo" || t === "micromobility_seo") return "badge-comp";
  return "badge-neutral";
}

function collectAllRecords() {
  if (!historyIndex) return [];
  const list = [
    ...(historyIndex.daily || []),
    ...(historyIndex.sales || []),
    ...(historyIndex.seo || []),
    ...(historyIndex.micromobility_seo || []),
    ...(historyIndex.mm_daily || []),
  ];
  list.sort((a, b) => {
    if (b.date !== a.date) return b.date.localeCompare(a.date);
    const order = { daily: 0, mm_daily: 1, sales: 2, seo: 3, micromobility_seo: 4 };
    return (order[a.type] ?? 9) - (order[b.type] ?? 9);
  });
  return list;
}

function getFilteredRecords() {
  const all = collectAllRecords();
  const q = state.search.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  return all.filter((item) => {
    if (state.scope === "over60" && !item.is_over_60d) return false;
    if (state.assetType === "daily" && item.type !== "daily" && item.type !== "mm_daily") return false;
    else if (state.assetType === "seo" && item.type !== "seo" && item.type !== "micromobility_seo") return false;
    else if (state.assetType !== "all" && state.assetType !== "daily" && state.assetType !== "seo" && item.type !== state.assetType) return false;
    if (state.yearMonth !== "all" && item.year_month !== state.yearMonth) return false;
    if (tokens.length) {
      const hay = `${item.date} ${item.year_month} ${item.search_text || ""}`.toLowerCase();
      if (!tokens.every((tk) => hay.includes(tk))) return false;
    }
    return true;
  });
}

function buildMatchSnippet(item, query) {
  const q = query.trim();
  if (!q || !item.search_text) return "";
  const text = item.search_text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return "";
  const start = Math.max(0, idx - 36);
  const end = Math.min(text.length, idx + q.length + 72);
  const raw = (start > 0 ? "…" : "") + text.slice(start, end) + (end < text.length ? "…" : "");
  const safe = esc(raw);
  const re = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
  return safe.replace(re, "<mark>$1</mark>");
}

function buildShellHtml() {
  return `
    <section class="section history-section" id="history-overview-anchor">
      <div class="section-header">
        <div>
          <div class="section-kicker">HISTORY VAULT / 永久歷史資料庫（全面不刪除）</div>
          <h2 class="section-title">歷史資料庫：日報 JSON、PPTX 簡報、每週銷售與每日 SEO 快照</h2>
          <p class="section-desc" id="history-subtitle">
            全站歷史資料全面永久保留不刪除。超過 2 個月（60 天以上）的舊資料自動歸檔於此分頁，主頁維持呈現近 60 天內資料；支援年月篩選、全文搜尋與即時載入檢視。
          </p>
        </div>
        <div class="timestamp-meta" id="history-updated-meta">載入索引中...</div>
      </div>

      <div class="kpi-strip history-kpi-strip" id="history-kpi-strip"></div>
    </section>

    <section class="section" id="history-daily-anchor">
      <div class="intel-card history-card">
        <div class="history-toolbar">
          <div class="history-scope-group" id="history-scope-group" role="tablist" aria-label="歸檔時間區間">
            <button type="button" class="tool-btn active" data-scope="over60" id="btn-scope-over60">
              超過 2 個月歸檔（≥ 60 天）
            </button>
            <button type="button" class="tool-btn" data-scope="all" id="btn-scope-all">
              全部永久存檔（含近 60 天）
            </button>
          </div>
          <div class="history-type-group" id="history-type-group" aria-label="資料類型篩選">
            <button type="button" class="tool-btn active" data-type="all">全部類型</button>
            <button type="button" class="tool-btn" data-type="daily">每日情報 &amp; PPTX</button>
            <button type="button" class="tool-btn" data-type="sales">每週銷售快照</button>
            <button type="button" class="tool-btn" data-type="seo">每日 SEO 快照</button>
          </div>
        </div>

        <div class="history-filter-row">
          <div class="history-ym-wrap">
            <label for="history-ym-select">年月篩選</label>
            <select id="history-ym-select" class="filter-select" aria-label="篩選歷史年月">
              <option value="all">全部年月</option>
            </select>
          </div>
          <input
            type="search"
            id="history-search-input"
            class="filter-input history-search-input"
            placeholder="全文搜尋歷史日報標題、品牌、車款、賽事、銷售快訊或 SEO 熱搜詞..."
          />
          <button type="button" class="btn" id="btn-history-reset">清除篩選</button>
          <span class="history-result-count mono" id="history-result-count">—</span>
        </div>

        <div id="history-list-container" class="history-list-wrap"></div>
      </div>
    </section>

    <section class="section" id="history-viewer-anchor">
      <div class="intel-card history-viewer-card" id="history-viewer-panel">
        <div class="history-viewer-empty">
          <strong>歷史快照載入檢視器</strong>
          <p>請於上方清單點選任一期「載入檢視」，即可免離開分頁直接瀏覽該日期之完整日報 JSON、整車 3D 預覽、每週銷售統計或每日 SEO 快照。</p>
        </div>
      </div>
    </section>
  `;
}

function renderKpis() {
  const c = historyIndex?.counts || {};
  const threshold = historyIndex?.archive_threshold_days ?? 60;
  const cutoff = historyIndex?.cutoff_date_60d || "—";
  const over60Total =
    (c.daily_over_60d || 0) +
    (c.sales_over_60d || 0) +
    (c.seo_over_60d || 0) +
    (c.micromobility_seo_over_60d || 0);
  const seoCombinedTotal = (c.seo_total || 0) + (c.micromobility_seo_total || 0);
  const allTotal = (c.daily_total || 0) + (c.sales_total || 0) + seoCombinedTotal;

  document.getElementById("history-kpi-strip").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">超過 ${threshold} 天歸檔筆數</div>
      <div class="kpi-value accent">${over60Total}</div>
      <div class="history-kpi-sub">基準日：${esc(cutoff)}（含）以前</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">永久保留日報 JSON</div>
      <div class="kpi-value">${c.daily_total || 0}</div>
      <div class="history-kpi-sub">近 60 天 ${c.daily_recent || 0} 期 · 歸檔 ${c.daily_over_60d || 0} 期</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">永久保留 PPTX 簡報</div>
      <div class="kpi-value">${c.pptx_total || 0}</div>
      <div class="history-kpi-sub">每期每日中文簡報皆可下載</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">每週銷售歷史快照</div>
      <div class="kpi-value">${c.sales_total || 0}</div>
      <div class="history-kpi-sub">歐／美／亞太週更存檔</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">每日 SEO 歷史快照</div>
      <div class="kpi-value">${seoCombinedTotal}</div>
      <div class="history-kpi-sub">自行車 ${c.seo_total || 0} + 微型移動 ${c.micromobility_seo_total || 0} · 總存檔 ${allTotal} 筆</div>
    </div>
  `;

  const metaEl = document.getElementById("history-updated-meta");
  if (metaEl) {
    metaEl.textContent = `索引更新：${historyIndex.updated_at_cst || historyIndex.reference_date} · 永久保存模式（不刪除過期存檔）`;
  }
}

function renderYearMonthOptions() {
  const sel = document.getElementById("history-ym-select");
  if (!sel || !historyIndex) return;
  const allRecs = collectAllRecords().filter((r) => state.scope !== "over60" || r.is_over_60d);
  const ymCounts = new Map();
  for (const r of allRecs) {
    ymCounts.set(r.year_month, (ymCounts.get(r.year_month) || 0) + 1);
  }
  const yms = [...ymCounts.keys()].sort((a, b) => b.localeCompare(a));
  if (state.yearMonth !== "all" && !ymCounts.has(state.yearMonth)) {
    state.yearMonth = "all";
  }
  sel.innerHTML =
    `<option value="all">全部年月（${allRecs.length} 筆）</option>` +
    yms
      .map(
        (ym) =>
          `<option value="${esc(ym)}" ${ym === state.yearMonth ? "selected" : ""}>${esc(fmtYearMonth(ym))}（${ymCounts.get(ym)} 筆）</option>`
      )
      .join("");
}

function renderList() {
  const container = document.getElementById("history-list-container");
  const countEl = document.getElementById("history-result-count");
  if (!container) return;

  const records = getFilteredRecords();
  const c = historyIndex?.counts || {};
  const allTotal =
    (c.daily_total || 0) +
    (c.sales_total || 0) +
    (c.seo_total || 0) +
    (c.micromobility_seo_total || 0);
  const threshold = historyIndex?.archive_threshold_days ?? 60;
  const cutoff = historyIndex?.cutoff_date_60d || "";

  if (countEl) {
    countEl.textContent = `符合 ${records.length} 筆`;
  }

  if (!records.length) {
    if (state.scope === "over60" && !state.search.trim() && state.yearMonth === "all" && state.assetType === "all") {
      container.innerHTML = `
        <div class="history-empty-state">
          <div class="history-empty-badge">永久封存機制已啟用 · 自動歸檔門檻 ≥ ${threshold} 天</div>
          <h3>目前尚未有超過 2 個月（${esc(cutoff)} 以前）的舊存檔</h3>
          <p>
            系統已全面移除過期刪除邏輯，所有每日日報 JSON、PPTX 簡報、每週銷售與每日 SEO 快照皆永久保留。
            目前已有 <strong>${allTotal} 筆</strong>近期存檔（60 天內，主頁維持呈現近期資料）；滿 ${threshold} 天後將自動歸檔至此處。
          </p>
          <button type="button" class="btn btn-accent" id="btn-switch-all-permanent">
            檢視全部永久存檔（目前共 ${allTotal} 筆）
          </button>
        </div>
      `;
      document.getElementById("btn-switch-all-permanent")?.addEventListener("click", () => {
        setScope("all");
      });
      return;
    }

    container.innerHTML = `
      <div class="history-empty-state">
        <h3>查無符合篩選條件的歷史存檔</h3>
        <p>可嘗試切換「全部永久存檔」、放寬年月篩選或更換搜尋關鍵字。</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="table-wrap">
      <table class="data-table history-table">
        <thead>
          <tr>
            <th style="width:128px;">日期／歸檔狀態</th>
            <th style="width:136px;">資料類型</th>
            <th style="width:170px;">期別摘要指標</th>
            <th>內容重點與全文搜尋命中</th>
            <th style="width:230px;">載入檢視與下載</th>
          </tr>
        </thead>
        <tbody>
          ${records
            .map((item) => {
              const isSelected =
                state.activeItem &&
                state.activeItem.type === item.type &&
                state.activeItem.date === item.date;
              const ageBadge = item.is_over_60d
                ? `<span class="badge badge-inferred">已歸檔（${item.age_days} 天前）</span>`
                : `<span class="badge badge-neutral">近 60 天（${item.age_days} 天前）</span>`;
              const matchHtml = state.search.trim()
                ? `<div class="history-match-snippet">命中：${buildMatchSnippet(item, state.search)}</div>`
                : "";

              let metricsHtml = "";
              let previewHtml = "";
              let actionsHtml = "";

              if (item.type === "daily") {
                metricsHtml = `
                  <div class="mono" style="font-size:12px;">
                    <strong>${item.total_articles}</strong> 篇報導 · <strong>${item.complete_bikes}</strong> 整車<br/>
                    <span style="color:var(--ink-muted);">${item.sources_count || 9} 站來源 · +${item.new_articles || 0} NEW</span>
                  </div>
                `;
                const brandTags = (item.top_brands || [])
                  .slice(0, 4)
                  .map((b) => `<span class="badge badge-neutral">${esc(b)}</span>`)
                  .join("");
                const headline = (item.headline_preview || item.conclusions_preview || [])[0] || "";
                previewHtml = `
                  <div class="tag-list" style="margin-bottom:4px;">${brandTags}</div>
                  <div class="takeaway-line">${esc(headline)}</div>
                  ${matchHtml}
                `;
                actionsHtml = `
                  <div class="history-row-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-view-item="daily:${esc(item.date)}">載入檢視</button>
                    <button type="button" class="btn btn-accent btn-sm" data-open-daily="${esc(item.file)}" data-open-date="${esc(item.date)}">主頁 3D 檢視</button>
                    ${
                      item.has_pptx
                        ? `<a class="btn btn-sm" href="${esc(item.pptx_file)}" download>PPTX</a>`
                        : ""
                    }
                  </div>
                `;
              } else if (item.type === "mm_daily") {
                metricsHtml = `
                  <div class="mono" style="font-size:12px;">
                    <strong>${item.items_count || 0}</strong> 則動態<br/>
                    <span style="color:var(--ink-muted);">${item.active_brands || 0} 個活躍品牌</span>
                  </div>
                `;
                const bTags = (item.top_brands || [])
                  .slice(0, 4)
                  .map((b) => `<span class="badge badge-neutral">${esc(b.name_zh)} (${b.count_7d})</span>`)
                  .join("");
                const headline = (item.headline_preview || [])[0] || "微型移動大品牌每日動態快照";
                previewHtml = `
                  <div class="tag-list" style="margin-bottom:4px;">${bTags}</div>
                  <div class="takeaway-line">${esc(headline)}</div>
                  ${matchHtml}
                `;
                actionsHtml = `
                  <div class="history-row-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-view-item="mm_daily:${esc(item.date)}">載入檢視</button>
                    <a class="btn btn-sm" href="${esc(item.file)}" download>下載 JSON</a>
                  </div>
                `;
              } else if (item.type === "sales") {
                metricsHtml = `
                  <div class="mono" style="font-size:12px;">
                    <strong>${item.countries_count || 15}</strong> 國市場<br/>
                    <span style="color:var(--ink-muted);">${item.bulletins_count || 0} 則銷售快訊</span>
                  </div>
                `;
                const headline = (item.headline_preview || [])[0] || "全球 15 國自行車與電輔車銷售週更快照";
                previewHtml = `
                  <div class="takeaway-line">${esc(headline)}</div>
                  ${matchHtml}
                `;
                actionsHtml = `
                  <div class="history-row-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-view-item="sales:${esc(item.date)}">載入檢視</button>
                    <a class="btn btn-sm" href="${esc(item.file)}" download>下載 JSON</a>
                  </div>
                `;
              } else {
                metricsHtml = `
                  <div class="mono" style="font-size:12px;">
                    <strong>${item.pairs_count || 90}</strong> 市場×類別<br/>
                    <span style="color:var(--ink-muted);">${item.total_hot_keywords || 0} 筆熱搜詞</span>
                  </div>
                `;
                const movers = (item.top_movers || [])
                  .slice(0, 3)
                  .map(
                    (m) =>
                      `<span class="badge badge-neutral">${esc(m.country_zh)}·${esc(m.category_short)} ${m.wow_pct >= 0 ? "+" : ""}${Number(m.wow_pct || 0).toFixed(1)}%</span>`
                  )
                  .join("");
                previewHtml = `
                  <div class="tag-list" style="margin-bottom:4px;">${movers}</div>
                  <div class="takeaway-line" style="font-size:11.5px;color:var(--ink-muted);">7 日區間：${esc(item.window_7d || "—")}</div>
                  ${matchHtml}
                `;
                actionsHtml = `
                  <div class="history-row-actions">
                    <button type="button" class="btn btn-primary btn-sm" data-view-item="${esc(item.type)}:${esc(item.date)}">載入檢視</button>
                    <a class="btn btn-sm" href="${esc(item.file)}" download>下載 JSON</a>
                  </div>
                `;
              }

              return `
                <tr class="${isSelected ? "history-row-active" : ""}">
                  <td>
                    <div class="mono" style="font-weight:700;margin-bottom:4px;">${esc(item.date)}</div>
                    ${ageBadge}
                  </td>
                  <td><span class="badge ${typeBadgeClass(item.type)}">${esc(typeLabel(item.type))}</span></td>
                  <td>${metricsHtml}</td>
                  <td>${previewHtml}</td>
                  <td>${actionsHtml}</td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;

  container.querySelectorAll("[data-view-item]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [type, date] = btn.dataset.viewItem.split(":");
      const found = records.find((r) => r.type === type && r.date === date);
      if (found) loadSnapshotViewer(found);
    });
  });

  container.querySelectorAll("[data-open-daily]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const file = btn.dataset.openDaily;
      const date = btn.dataset.openDate;
      if (openDailyCallback) openDailyCallback(file, date);
    });
  });
}

async function loadSnapshotViewer(item) {
  const version = ++viewerLoadVersion;
  state.activeItem = item;
  state.viewerSearch = state.search.trim();
  renderList();

  const panel = document.getElementById("history-viewer-panel");
  if (!panel) return;
  panel.innerHTML = `<div class="history-viewer-empty">正在載入 ${esc(item.date)}（${esc(typeLabel(item.type))}）快照...</div>`;
  document.getElementById("history-viewer-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" });

  let payload;
  try {
    const resp = await fetch(item.file, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    payload = await resp.json();
  } catch (err) {
    if (version !== viewerLoadVersion) return;
    panel.innerHTML = `<div class="history-viewer-empty">無法載入快照 ${esc(item.file)}：${esc(err.message)}</div>`;
    return;
  }
  if (version !== viewerLoadVersion) return;

  if (item.type === "daily") {
    renderDailySnapshotViewer(panel, item, payload);
  } else if (item.type === "mm_daily") {
    renderMmDailySnapshotViewer(panel, item, payload);
  } else if (item.type === "sales") {
    renderSalesSnapshotViewer(panel, item, payload);
  } else {
    renderSeoSnapshotViewer(panel, item, payload);
  }
}

function renderMmDailySnapshotViewer(panel, item, payload) {
  const items = payload.items || [];
  const summary = payload.summary_lines || [];
  panel.innerHTML = `
    <div class="history-viewer-head">
      <div>
        <div class="section-kicker">HISTORICAL MICRO-MOBILITY DAILY INTEL · ${esc(payload.date || item.date)}</div>
        <h3 class="wb-title">微型移動每日情報歷史快照：${esc(payload.date || item.date)}</h3>
        <div class="timestamp-meta">共 ${items.length} 則大品牌動態 ｜ ${esc(payload.generated_at_cst || "")}</div>
      </div>
      <div class="history-row-actions">
        <a class="btn btn-primary" href="${esc(item.file)}" download>下載此期 JSON</a>
      </div>
    </div>
    ${summary.length ? `<ul class="mmd-summary-list" style="margin-bottom:14px;">${summary.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:94px;">日期</th>
            <th style="width:140px;">品牌</th>
            <th>繁體中文標題（對照原文）</th>
            <th style="width:120px;">來源</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .slice(0, 45)
            .map(
              (it) => `
              <tr>
                <td class="mono">${esc(it.date || "—")}</td>
                <td>${(it.brands || []).map((b) => `<span class="badge badge-neutral">${esc(b)}</span>`).join(" ") || "—"}</td>
                <td><a class="article-title-link" style="margin:0;" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title_zh || it.title)}</a></td>
                <td style="font-size:12px;">${esc(it.publisher || it.source_name || "—")}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderDailySnapshotViewer(panel, item, report) {
  const sources = report.sources || [];
  const conclusions = report.summary?.conclusions || [];
  const bikes = report.complete_bikes || [];
  const articles = report.articles || [];

  const renderViewerArticles = (filterText) => {
    const q = (filterText || "").trim().toLowerCase();
    const filtered = articles.filter((a) => {
      if (!q) return true;
      const blob = `${a.title_zh || ""} ${a.title || ""} ${a.takeaway_zh || ""} ${a.source_name || ""} ${(a.brands || []).map((b) => b.name).join(" ")}`.toLowerCase();
      return blob.includes(q);
    });
    const tbody = document.getElementById("history-daily-articles-tbody");
    const cnt = document.getElementById("history-daily-articles-cnt");
    if (cnt) cnt.textContent = `顯示 ${filtered.length} / ${articles.length} 篇`;
    if (!tbody) return;
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--ink-muted);padding:18px;">此期日報無符合關鍵字之報導。</td></tr>`;
      return;
    }
    tbody.innerHTML = filtered
      .map(
        (a) => `
        <tr>
          <td class="mono">${esc(String(a.published_at || "").slice(0, 10))}</td>
          <td><strong>${esc(a.source_name)}</strong></td>
          <td>
            <a class="article-title-link" style="margin:0;" href="${esc(a.url)}" target="_blank" rel="noopener" title="原文：${esc(a.title)}">${esc(a.title_zh || a.title)}</a>
            <div class="takeaway-line">${esc(a.takeaway_zh || "")}</div>
          </td>
          <td><a class="btn btn-sm" href="${esc(a.url)}" target="_blank" rel="noopener">原文 ↗</a></td>
        </tr>`
      )
      .join("");
  };

  panel.innerHTML = `
    <div class="history-viewer-head">
      <div>
        <div class="section-kicker">HISTORICAL DAILY EDITION · ${esc(report.date || item.date)}</div>
        <h3 class="wb-title">歷史日報檢視：${esc(report.date || item.date)}（${articles.length} 篇情報 · ${bikes.length} 款整車）</h3>
        <div class="timestamp-meta">產出時間：${esc(report.generated_at_cst || item.date)} · 歸檔狀態：${item.is_over_60d ? `超過 60 天歸檔（${item.age_days} 天前）` : `永久保留（${item.age_days} 天前）`}</div>
      </div>
      <div class="history-row-actions">
        <button type="button" class="btn btn-accent" id="btn-viewer-open-3d">於主頁 3D 實驗室與投影片開啟</button>
        ${item.has_pptx ? `<a class="btn btn-primary" href="${esc(item.pptx_file)}" download>下載當日簡報 (.pptx)</a>` : ""}
        <a class="btn" href="${esc(item.file)}" download>下載原始 JSON</a>
      </div>
    </div>

    <div class="source-chips" style="margin-bottom:16px;">
      ${sources
        .map(
          (s) => `
          <a class="source-chip" href="${esc(s.url)}" target="_blank" rel="noopener">
            <span class="status-dot ${s.status === "ok" ? "" : "err"}"></span>
            <strong>${esc(s.name)}</strong>
            <span class="cnt">${s.item_count} 則</span>
          </a>`
        )
        .join("")}
    </div>

    ${
      conclusions.length
        ? `<div class="conclusions-grid" style="margin-bottom:18px;">
            ${conclusions
              .map(
                (c) => `
                <div class="conclusion-card">
                  <span class="conclusion-tag">${esc(c.tag)}</span>
                  <h3>${esc(c.title)}</h3>
                  <p>${esc(c.detail)}</p>
                </div>`
              )
              .join("")}
          </div>`
        : ""
    }

    ${
      bikes.length
        ? `<div class="sub-heading">當日收錄整車與 3D 建模（${bikes.length} 款）</div>
           <div class="history-bikes-grid">
             ${bikes
               .map((b) => {
                 const m = b.model_3d || {};
                 const pct = Math.round((b.measured_ratio || 0) * 100);
                 return `
                   <div class="history-bike-card">
                     <div class="history-bike-imgs">
                       <img src="${esc(b.hero_image || "")}" alt="${esc(b.model_name)}" loading="lazy" />
                       ${m.preview_image ? `<img class="contain" src="${esc(m.preview_image)}" alt="${esc(b.model_name)} 3D" loading="lazy" />` : ""}
                     </div>
                     <div class="history-bike-info">
                       <div class="tag-list" style="margin-bottom:4px;">
                         <span class="badge badge-accent">${esc(b.brand)}</span>
                         <span class="badge badge-neutral">${esc(b.source_name)}</span>
                         <span class="badge ${pct >= 50 ? "badge-measured" : "badge-inferred"}">幾何溯源 ${pct}%</span>
                       </div>
                       <strong>${esc(b.model_name)}</strong>
                       <div class="takeaway-line">${esc(b.category_zh || "")} · ${esc(b.specs?.price || "售價未載明")}</div>
                       ${m.glb_file ? `<div style="margin-top:6px;"><a class="btn btn-sm" href="${esc(m.glb_file)}" download>下載 .glb</a> <a class="btn btn-sm" href="${esc(b.url)}" target="_blank" rel="noopener">原文 ↗</a></div>` : ""}
                     </div>
                   </div>`;
               })
               .join("")}
           </div>`
        : ""
    }

    <div class="history-viewer-subbar">
      <div class="sub-heading" style="margin:0;">當日全站情報明細（全中文）</div>
      <div style="display:flex;align-items:center;gap:8px;">
        <input type="search" id="history-viewer-article-search" class="filter-input" style="min-width:240px;" value="${esc(state.viewerSearch)}" placeholder="篩選此期報導..." />
        <span class="mono" style="font-size:12px;color:var(--ink-muted);" id="history-daily-articles-cnt"></span>
      </div>
    </div>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:94px;">發布日期</th>
            <th style="width:140px;">媒體來源</th>
            <th>中文標題與摘要</th>
            <th style="width:82px;">原文</th>
          </tr>
        </thead>
        <tbody id="history-daily-articles-tbody"></tbody>
      </table>
    </div>
  `;

  document.getElementById("btn-viewer-open-3d")?.addEventListener("click", () => {
    if (openDailyCallback) openDailyCallback(item.file, item.date);
  });
  const searchEl = document.getElementById("history-viewer-article-search");
  searchEl?.addEventListener("input", () => renderViewerArticles(searchEl.value));
  renderViewerArticles(state.viewerSearch);
}

function renderSalesSnapshotViewer(panel, item, dataset) {
  const countries = dataset.countries || [];
  const ws = dataset.meta?.weekly_sync || {};
  const bulletins = ws.latest_bulletins || [];

  panel.innerHTML = `
    <div class="history-viewer-head">
      <div>
        <div class="section-kicker">HISTORICAL WEEKLY SALES SNAPSHOT · ${esc(item.date)}</div>
        <h3 class="wb-title">每週銷售歷史快照：${esc(item.date)}</h3>
        <div class="timestamp-meta">同步時間：${esc(ws.last_synced_at_cst || item.date)} · 追蹤 ${countries.length} 國市場 · ${bulletins.length} 則快訊</div>
      </div>
      <div class="history-row-actions">
        <a class="btn btn-primary" href="${esc(item.file)}" download>下載此期銷售 JSON</a>
      </div>
    </div>

    ${
      bulletins.length
        ? `<div class="sub-heading">當週全球銷售與公會快訊（${bulletins.length} 則）</div>
           <div class="table-wrap" style="margin-bottom:20px;">
             <table class="data-table">
               <thead>
                 <tr>
                   <th style="width:96px;">日期</th>
                   <th style="width:110px;">地區／國家</th>
                   <th style="width:160px;">來源</th>
                   <th>中文翻譯快訊</th>
                 </tr>
               </thead>
               <tbody>
                 ${bulletins
                   .map(
                     (b) => `
                     <tr>
                       <td class="mono">${esc(b.date || "—")}</td>
                       <td><span class="badge badge-neutral">${esc(b.country_zh || b.region || "全球")}</span></td>
                       <td>${esc(b.source_name || "")}</td>
                       <td><a class="article-title-link" style="margin:0;" href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.title_zh || b.title)}</a></td>
                     </tr>`
                   )
                   .join("")}
               </tbody>
             </table>
           </div>`
        : ""
    }

    <div class="sub-heading">15 國自行車與電輔車銷售基準快照（單位：千台）</div>
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>國家</th>
            <th>區域</th>
            <th>2023 總銷量</th>
            <th>2024 總銷量</th>
            <th>2025 總銷量</th>
            <th>2025 電輔車佔比</th>
          </tr>
        </thead>
        <tbody>
          ${countries
            .map((c) => {
              const y23 = c.yearly?.["2023"]?.total_k;
              const y24 = c.yearly?.["2024"]?.total_k;
              const y25 = c.yearly?.["2025"]?.total_k;
              const e25 = c.yearly?.["2025"]?.ebike_k;
              const share = y25 ? `${((e25 / y25) * 100).toFixed(1)}%` : "—";
              return `
                <tr>
                  <td><strong>${esc(c.name_zh)}</strong> <span class="mono" style="color:var(--ink-muted);">(${esc(c.iso2)})</span></td>
                  <td>${esc(c.region)}</td>
                  <td class="mono">${y23 != null ? y23.toLocaleString() : "—"}</td>
                  <td class="mono">${y24 != null ? y24.toLocaleString() : "—"}</td>
                  <td class="mono"><strong>${y25 != null ? y25.toLocaleString() : "—"}</strong></td>
                  <td class="mono">${share}</td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderSeoSnapshotViewer(panel, item, payload) {
  const rows = [...(payload.rows || [])].sort((a, b) => (b.score_7d || 0) - (a.score_7d || 0));

  panel.innerHTML = `
    <div class="history-viewer-head">
      <div>
        <div class="section-kicker">HISTORICAL DAILY SEO SNAPSHOT · ${esc(payload.date || item.date)}</div>
        <h3 class="wb-title">${item.type === "micromobility_seo" ? "每日微型移動 SEO 關鍵字歷史快照" : "每日自行車 SEO 關鍵字歷史快照"}：${esc(payload.date || item.date)}</h3>
        <div class="timestamp-meta">7 日區間：${esc(payload.window_7d || "—")} ｜ 30 日區間：${esc(payload.window_30d || "—")} ｜ 共 ${rows.length} 組市場×類別</div>
      </div>
      <div class="history-row-actions">
        <a class="btn btn-primary" href="${esc(item.file)}" download>下載此期 SEO JSON</a>
      </div>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:100px;">國家市場</th>
            <th style="width:130px;">車種／類別</th>
            <th style="width:86px;">7日熱度</th>
            <th style="width:86px;">30日熱度</th>
            <th style="width:94px;">週增減</th>
            <th>當日熱搜長尾關鍵字（繁中對照）</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .slice(0, 45)
            .map((r) => {
              const kws = (r.top_keywords || [])
                .slice(0, 4)
                .map((k) => `<span class="badge badge-neutral" title="${esc(k.query)}">${esc(k.query_zh || k.query)}</span>`)
                .join(" ");
              const wow = Number(r.wow_pct || 0);
              return `
                <tr>
                  <td><strong>${esc(r.country_zh)}</strong> (${esc(r.country_iso2)})</td>
                  <td>${esc(r.category_short || r.category_zh)}</td>
                  <td class="mono"><strong>${Number(r.score_7d || 0).toFixed(1)}</strong></td>
                  <td class="mono">${Number(r.score_30d || 0).toFixed(1)}</td>
                  <td class="mono" style="color:${wow >= 0 ? "var(--verified)" : "var(--danger)"};">${wow >= 0 ? "+" : ""}${wow.toFixed(1)}%</td>
                  <td><div class="tag-list">${kws || "—"}</div></td>
                </tr>`;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function setScope(nextScope) {
  state.scope = nextScope === "all" ? "all" : "over60";
  document.querySelectorAll("#history-scope-group .tool-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.scope === state.scope);
  });
  renderYearMonthOptions();
  renderList();
}

function bindControls() {
  document.querySelectorAll("#history-scope-group .tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => setScope(btn.dataset.scope));
  });

  document.querySelectorAll("#history-type-group .tool-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.assetType = btn.dataset.type || "all";
      document.querySelectorAll("#history-type-group .tool-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.type === state.assetType);
      });
      renderList();
    });
  });

  document.getElementById("history-ym-select")?.addEventListener("change", (e) => {
    state.yearMonth = e.target.value || "all";
    renderList();
  });

  document.getElementById("history-search-input")?.addEventListener("input", (e) => {
    state.search = e.target.value || "";
    renderList();
  });

  document.getElementById("btn-history-reset")?.addEventListener("click", () => {
    state.assetType = "all";
    state.yearMonth = "all";
    state.search = "";
    const sInput = document.getElementById("history-search-input");
    if (sInput) sInput.value = "";
    document.querySelectorAll("#history-type-group .tool-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.type === "all");
    });
    renderYearMonthOptions();
    renderList();
  });
}

export async function mountHistoryDashboard(containerEl, { onOpenDailyReport } = {}) {
  mountEl = containerEl;
  openDailyCallback = onOpenDailyReport || null;
  if (initialized) return;
  initialized = true;
  mountEl.innerHTML = buildShellHtml();

  try {
    const res = await fetch(`data/history_index.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    historyIndex = await res.json();
  } catch (err) {
    mountEl.innerHTML = `<div class="section"><div class="intel-card" style="padding:24px;">載入歷史資料庫索引失敗：${esc(err.message)}</div></div>`;
    initialized = false;
    return;
  }

  renderKpis();
  renderYearMonthOptions();
  bindControls();
  renderList();
}
