// Climate Warming x Ski Resorts vs Downhill MTB Keyword Ebb & Flow & Sensitivity Analysis
// Tracks 6 alpine/ski markets (US, CA, DE/Alps, FR/Alps, JP, AU), interactive climate
// warming sensitivity simulator (+0.5°C to +3.0°C), Asia (Japan) vs Europe/North America
// Bike Park commercial models, and live MTB Guides / Ride MTB / Ski-to-MTB news wire.

let climateData = null;
let initialized = false;
let mountEl = null;

const simState = {
  deltaT: 1.5,          // +0.5 .. +3.0 °C
  altitude: "mid",      // "low" (<1200m) | "mid" (1200-1800m) | "high" (>1800m)
  bizModel: "eu_na",    // "jp_asia" | "eu_na"
};

const ALTITUDE_PARAMS = {
  low:  { label: "低海拔雪場 (<1,200m)", skiLossPerC: 26, greenGainPerC: 24, skiBase: 76, mtbBase: 46, skiDecay: 19, mtbBoost: 15 },
  mid:  { label: "中海拔雪場 (1,200–1,800m)", skiLossPerC: 18, greenGainPerC: 17, skiBase: 88, mtbBase: 42, skiDecay: 13.5, mtbBoost: 13 },
  high: { label: "高海拔核心 (>1,800m)", skiLossPerC: 10, greenGainPerC: 11, skiBase: 96, mtbBase: 38, skiDecay: 8.5, mtbBoost: 10.5 },
};

const BIZ_PARAMS = {
  jp_asia: { label: "日本避暑分流型（體驗票＋景觀餐飲＋e-MTB）", offsetBase: 32, offsetPerC: 12, opexShare: 38, familyMult: 2.6 },
  eu_na:   { label: "歐美全季生態系（跨區通票＋UCI 賽事＋雙季地產）", offsetBase: 54, offsetPerC: 15, opexShare: 46, familyMult: 3.4 },
};

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function q(key) {
  return mountEl?.querySelector(`[data-cm="${key}"]`);
}

function dualSparklineSvg(skiArr, mtbArr) {
  const s = Array.isArray(skiArr) && skiArr.length ? skiArr : Array(30).fill(0);
  const m = Array.isArray(mtbArr) && mtbArr.length ? mtbArr : Array(30).fill(0);
  const W = 128;
  const H = 32;
  const pad = 3;
  const maxV = Math.max(...s, ...m, 20);
  const pts = (arr) =>
    arr
      .map((v, i) => {
        const x = pad + (i / Math.max(arr.length - 1, 1)) * (W - pad * 2);
        const y = H - pad - (v / maxV) * (H - pad * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  return `
    <svg viewBox="0 0 ${W} ${H}" style="width:128px;height:32px;display:block;" aria-hidden="true">
      <polyline points="${pts(s)}" fill="none" stroke="#0284c7" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
      <polyline points="${pts(m)}" fill="none" stroke="#c84b28" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>`;
}

function buildShellHtml() {
  return `
    <section class="section cm-section" id="cm-top-anchor">
      <div class="section-header sales-header-row">
        <div>
          <div class="section-kicker">CLIMATE WARMING × SKI-TO-MTB SENSITIVITY · 氣候暖化雪場轉型 × 下坡車關鍵字消長分析</div>
          <h2 class="section-title">天氣暖化：滑雪場轉型 vs Downhill 登山車關鍵字消長與敏感度分析</h2>
          <p class="section-desc">追蹤美、加、德奧瑞、法、日、澳六大高山滑雪市場「滑雪場（Ski Resort）」與「下坡車／登山車公園（Downhill MTB / Bike Park）」即時搜尋消長，結合氣候升溫敏感度模擬器與亞洲（日本）vs 歐美頂級雪場商業運作模式深度對照。</p>
        </div>
        <div class="sales-meta-pill" data-cm="meta-pill">每日 07:00 CST 自動更新</div>
      </div>

      <!-- Hero KPI Strip -->
      <div class="kpi-strip sales-kpi-strip" data-cm="kpi-strip"></div>
    </section>

    <!-- Interactive Climate Warming Sensitivity Simulator -->
    <section class="section" id="cm-sim-anchor">
      <div class="sales-card dm-card">
        <div class="sales-card-head" style="align-items:flex-start;flex-wrap:wrap;gap:12px;">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">SENSITIVITY MODEL · 氣候升溫敏感度模擬器（+0.5°C → +3.0°C）</div>
            <div class="sub-heading">升溫情境 × 海拔高度 × 商業模式：滑雪與下坡車需求消長敏感度</div>
            <div class="sales-card-sub">拖曳升溫滑桿或切換雪場海拔與營運模式，即時觀察雪季縮短天數、綠季延長、關鍵字消長黃金交叉與纜車營收替代率</div>
          </div>
          <div class="cm-sim-badge" data-cm="sim-badge">ΔT = +1.5°C</div>
        </div>

        <div class="cm-sim-controls">
          <div class="cm-ctrl-box">
            <label>全球升溫幅度 ΔT：<strong class="mono" data-cm="delta-lbl">+1.5°C</strong></label>
            <input type="range" min="0.5" max="3.0" step="0.1" value="1.5" data-cm="delta-slider" />
            <div class="cm-range-ticks"><span>+0.5°C</span><span>+1.5°C (巴黎協定)</span><span>+2.0°C</span><span>+3.0°C</span></div>
          </div>
          <div class="cm-ctrl-box">
            <label>雪場海拔分級</label>
            <div class="seg-group" data-cm="alt-group">
              <button type="button" class="tool-btn" data-alt="low">低海拔 &lt;1,200m</button>
              <button type="button" class="tool-btn active" data-alt="mid">中海拔 1,200–1,800m</button>
              <button type="button" class="tool-btn" data-alt="high">高海拔 &gt;1,800m</button>
            </div>
          </div>
          <div class="cm-ctrl-box">
            <label>Bike Park 商業營運模式</label>
            <div class="seg-group" data-cm="biz-group">
              <button type="button" class="tool-btn" data-biz="jp_asia">日本避暑分流型</button>
              <button type="button" class="tool-btn active" data-biz="eu_na">歐美全季生態系</button>
            </div>
          </div>
        </div>

        <div class="cm-sim-grid">
          <div data-cm="sim-svg"></div>
          <div class="cm-sim-metrics" data-cm="sim-metrics"></div>
        </div>
      </div>
    </section>

    <!-- Live 6-Market Ski vs Downhill MTB Keyword Ebb & Flow -->
    <section class="section" id="cm-keywords-anchor">
      <div class="sales-card dm-card">
        <div class="sales-card-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">LIVE 6-MARKET KEYWORD EBB &amp; FLOW · 六大高山市場即時關鍵字消長</div>
            <div class="sub-heading">滑雪場（Ski）vs 下坡車／登山車公園（Downhill MTB / Bike Park）30 日即時對照</div>
            <div class="sales-card-sub" data-cm="kw-sub">藍線為滑雪場 30 日走勢、橘紅線為下坡車／Bike Park 30 日走勢；點擊長尾關鍵字可直查 Google 搜尋</div>
          </div>
        </div>
        <div class="table-wrap" data-cm="markets-table"></div>
      </div>
    </section>

    <!-- Asia (Japan) vs Europe/North America Commercial Model & Success Formula -->
    <section class="section" id="cm-models-anchor">
      <div class="sales-card dm-card" style="margin-bottom:16px;">
        <div class="sales-card-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">ASIA (JAPAN) CASE STUDIES · 一、亞洲滑雪場轉型現況（日本綠色季節標竿）</div>
            <div class="sub-heading">日本主打「避暑觀光 ＋ 初階體驗分流」，將無雪期（4 月底～11 月中）轉型為高山綠色度假村</div>
          </div>
        </div>
        <div class="cm-cases-grid" data-cm="japan-cases"></div>
      </div>

      <div class="sales-card dm-card" style="margin-bottom:16px;">
        <div class="sales-card-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">GLOBAL 4-PILLAR BUSINESS MODEL · 二、歐美頂級雪場 Bike Park 四大商業支柱</div>
            <div class="sub-heading">從「淡季補貼」升級為「核心獲利引擎」：全年通票 × 頂級賽事 × 分級漏斗 × 雙季地產</div>
          </div>
        </div>
        <div class="table-wrap" data-cm="pillars-table"></div>
      </div>

      <div class="sales-card dm-card">
        <div class="sales-card-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">KEY SUCCESS FORMULA · 三、商業運作的關鍵成功公式</div>
            <div class="sub-heading">雪場轉型 Bike Park 的財務結構與客單放大關鍵</div>
          </div>
        </div>
        <div class="cm-formula-grid" data-cm="formula-grid"></div>
      </div>
    </section>

    <!-- Primary Sources & Live Media Wire -->
    <section class="section" id="cm-sources-anchor">
      <div class="sales-card dm-card">
        <div class="sales-card-head">
          <div>
            <div class="section-kicker" style="margin-bottom:2px;">PRIMARY SOURCES &amp; LIVE MTB WIRE · 核心文獻與 MTB Guides／Ride MTB 即時報導</div>
            <div class="sub-heading">氣候暖化雪場轉型核心實證來源與全球下坡／林道最新動態</div>
          </div>
        </div>
        <div class="cm-refs-grid" data-cm="primary-refs"></div>
        <div class="table-wrap" style="margin-top:14px;" data-cm="news-table"></div>
      </div>
    </section>
  `;
}

function renderKpis() {
  if (!climateData) return;
  const pill = q("meta-pill");
  if (pill) {
    pill.textContent = `更新時間：${climateData.generated_at_cst || climateData.date} · 7日(${climateData.window_7d})`;
  }
  const k = climateData.kpis || {};
  const el = q("kpi-strip");
  if (!el) return;
  el.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">六大雪場市場 MTB / Ski 聲量比</div>
      <div class="kpi-value accent">${k.avg_mtb_to_ski_ratio_pct || 0}%</div>
      <div class="kpi-sub">近 7 日即時 Downhill MTB 相對滑雪搜尋熱度均值</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">全美已廢棄滑雪場基數（Birkie 2026）</div>
      <div class="kpi-value">${esc(k.abandoned_us_ski_resorts || "1,600+")}</div>
      <div class="kpi-sub">暖化與營運壓力下大量重生為 MTB 林道與公園</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">奧地利 Leogang 單季纜車成長</div>
      <div class="kpi-value kpi-value-sm">${esc(k.leogang_growth_note || "1.6萬 → 27萬")}</div>
      <div class="kpi-sub">UCI 世界盃下坡賽 IP 帶動 16.8 倍觀光流量</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">加拿大 Whistler 夏季單車產值</div>
      <div class="kpi-value kpi-value-sm">${esc(k.whistler_summer_impact || "$3,800 萬美元")}</div>
      <div class="kpi-sub">過夜客平均每人每趟消費 $655 美元</div>
    </div>
  `;
}

function renderSensitivitySimulator() {
  const dt = simState.deltaT;
  const alt = ALTITUDE_PARAMS[simState.altitude];
  const biz = BIZ_PARAMS[simState.bizModel];

  const badge = q("sim-badge");
  if (badge) badge.textContent = `ΔT = +${dt.toFixed(1)}°C · ${alt.label}`;
  const lbl = q("delta-lbl");
  if (lbl) lbl.textContent = `+${dt.toFixed(1)}°C`;

  // Compute sensitivity curves from +0.5°C to +3.0°C
  const temps = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0];
  const skiAt = (t) => Math.max(12, alt.skiBase - (t - 0.5) * alt.skiDecay);
  const mtbAt = (t) => Math.min(100, alt.mtbBase + (t - 0.5) * alt.mtbBoost);

  // Crossover temperature where mtbAt(t) == skiAt(t)
  const crossT = 0.5 + (alt.skiBase - alt.mtbBase) / (alt.skiDecay + alt.mtbBoost);

  const curSki = skiAt(dt);
  const curMtb = mtbAt(dt);
  const lostSkiDays = Math.round(dt * alt.skiLossPerC);
  const gainedGreenDays = Math.round(dt * alt.greenGainPerC);
  const revOffset = Math.min(95, Math.round(biz.offsetBase + (dt - 0.5) * biz.offsetPerC));

  const W = 540;
  const H = 220;
  const padL = 38;
  const padR = 22;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const px = (t) => padL + ((t - 0.5) / 2.5) * plotW;
  const py = (v) => padT + plotH - (v / 100) * plotH;

  const skiPts = temps.map((t) => `${px(t).toFixed(1)},${py(skiAt(t)).toFixed(1)}`).join(" ");
  const mtbPts = temps.map((t) => `${px(t).toFixed(1)},${py(mtbAt(t)).toFixed(1)}`).join(" ");
  const curX = px(dt);
  const crossInPlot = crossT >= 0.5 && crossT <= 3.0;

  const svgEl = q("sim-svg");
  if (svgEl) {
    svgEl.innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;" role="img" aria-label="氣候升溫對滑雪與下坡車需求敏感度曲線">
        ${[0, 25, 50, 75, 100]
          .map(
            (v) =>
              `<line x1="${padL}" y1="${py(v).toFixed(1)}" x2="${W - padR}" y2="${py(v).toFixed(1)}" stroke="rgba(23,23,21,0.08)" />
               <text x="6" y="${(py(v) + 3).toFixed(1)}" font-size="9.5" fill="#7c7970">${v}</text>`
          )
          .join("")}
        ${temps
          .map(
            (t) =>
              `<text x="${px(t).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="9.5" fill="#7c7970">+${t.toFixed(1)}°C</text>`
          )
          .join("")}
        <line x1="${curX.toFixed(1)}" y1="${padT}" x2="${curX.toFixed(1)}" y2="${padT + plotH}" stroke="#171715" stroke-width="1.3" stroke-dasharray="4,3" />
        <polyline points="${skiPts}" fill="none" stroke="#0284c7" stroke-width="2.6" stroke-linecap="round" />
        <polyline points="${mtbPts}" fill="none" stroke="#c84b28" stroke-width="2.6" stroke-linecap="round" />
        <circle cx="${curX.toFixed(1)}" cy="${py(curSki).toFixed(1)}" r="4.5" fill="#0284c7" />
        <circle cx="${curX.toFixed(1)}" cy="${py(curMtb).toFixed(1)}" r="4.5" fill="#c84b28" />
        ${
          crossInPlot
            ? `<circle cx="${px(crossT).toFixed(1)}" cy="${py(mtbAt(crossT)).toFixed(1)}" r="5" fill="#ffffff" stroke="#15803d" stroke-width="2.2" />
               <text x="${Math.min(W - 95, px(crossT) + 6).toFixed(1)}" y="${Math.max(28, py(mtbAt(crossT)) - 8).toFixed(1)}" font-size="10" font-weight="700" fill="#15803d">交叉點 +${crossT.toFixed(1)}°C</text>`
            : ""
        }
        <text x="${padL + 6}" y="${padT + 12}" font-size="10.5" font-weight="600" fill="#0284c7">● 滑雪場需求指數 (${curSki.toFixed(0)})</text>
        <text x="${padL + 150}" y="${padT + 12}" font-size="10.5" font-weight="600" fill="#c84b28">● Downhill MTB / Bike Park (${curMtb.toFixed(0)})</text>
      </svg>
    `;
  }

  const mEl = q("sim-metrics");
  if (mEl) {
    mEl.innerHTML = `
      <div class="cm-metric-box">
        <div class="cm-m-lbl">預估冬季雪季縮短</div>
        <div class="cm-m-val" style="color:#0284c7;">-${lostSkiDays} 天／年</div>
        <div class="cm-m-sub">${alt.label} 降雪敏感斜率</div>
      </div>
      <div class="cm-metric-box">
        <div class="cm-m-lbl">無雪「綠色季節」延長</div>
        <div class="cm-m-val" style="color:#15803d;">+${gainedGreenDays} 天／年</div>
        <div class="cm-m-sub">可直接轉化為 Bike Park 營運日</div>
      </div>
      <div class="cm-metric-box">
        <div class="cm-m-lbl">纜車夏季營收替代率</div>
        <div class="cm-m-val" style="color:#c84b28;">${revOffset}%</div>
        <div class="cm-m-sub">OPEX 修路隊維運佔比約 ${biz.opexShare}%</div>
      </div>
      <div class="cm-metric-box">
        <div class="cm-m-lbl">「1 玩家＋3 家屬」客單放大</div>
        <div class="cm-m-val">${biz.familyMult.toFixed(1)}×</div>
        <div class="cm-m-sub">${crossInPlot ? `需求黃金交叉落於升溫 +${crossT.toFixed(1)}°C` : "高海拔需 >+3.0°C 才出現完全反超"}</div>
      </div>
    `;
  }
}

function renderMarketsTable() {
  const wrap = q("markets-table");
  if (!wrap || !climateData) return;
  const rows = climateData.markets || [];
  wrap.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:165px;">高山滑雪市場</th>
          <th class="num-col" style="width:92px;">滑雪 7日熱度</th>
          <th class="num-col" style="width:104px;">下坡車 7日熱度</th>
          <th style="width:128px;">MTB / Ski 消長比</th>
          <th style="width:136px;">30日雙線走勢</th>
          <th>在地即時熱搜長尾詞（滑雪 vs 下坡車）</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map((m) => {
            const pctBar = Math.min(100, Math.round(m.mtb_to_ski_ratio_pct));
            const mtbPills = (m.mtb_keywords_zh || [])
              .slice(0, 3)
              .map(
                (k) =>
                  `<a class="seo-kw-pill" href="https://www.google.com/search?q=${encodeURIComponent(k.q)}" target="_blank" rel="noopener"><strong>${esc(k.q)}</strong>${k.zh && k.zh !== k.q ? `<small>${esc(k.zh)}</small>` : ""}</a>`
              )
              .join("");
            const skiPills = (m.ski_keywords_zh || [])
              .slice(0, 2)
              .map(
                (k) =>
                  `<a class="seo-kw-pill" style="border-color:rgba(2,132,199,0.28);" href="https://www.google.com/search?q=${encodeURIComponent(k.q)}" target="_blank" rel="noopener"><strong>${esc(k.q)}</strong></a>`
              )
              .join("");
            return `
              <tr>
                <td>
                  <strong>${esc(m.name_zh)}</strong>
                  <div style="font-size:11px;color:var(--ink-muted);margin-top:2px;">${esc(m.altitude_profile)}</div>
                </td>
                <td class="num-col mono" style="color:#0284c7;"><strong>${m.ski_score_7d.toFixed(1)}</strong><div style="font-size:10.5px;">${m.ski_wow_pct >= 0 ? "+" : ""}${m.ski_wow_pct}%</div></td>
                <td class="num-col mono" style="color:#c84b28;"><strong>${m.mtb_score_7d.toFixed(1)}</strong><div style="font-size:10.5px;">${m.mtb_wow_pct >= 0 ? "+" : ""}${m.mtb_wow_pct}%</div></td>
                <td>
                  <div class="mono" style="font-size:12px;font-weight:700;">${m.mtb_to_ski_ratio_pct.toFixed(1)}%</div>
                  <div style="height:6px;background:#e0f2fe;border-radius:999px;overflow:hidden;margin-top:4px;"><div style="width:${pctBar}%;height:100%;background:#c84b28;"></div></div>
                </td>
                <td>${dualSparklineSvg(m.daily_30d_ski, m.daily_30d_mtb)}</td>
                <td>
                  <div class="tag-list" style="margin-bottom:4px;">${mtbPills}</div>
                  <div class="tag-list">${skiPills}</div>
                </td>
              </tr>`;
          })
          .join("")}
      </tbody>
    </table>
  `;
}

function renderBusinessModels() {
  if (!climateData) return;
  const jpEl = q("japan-cases");
  if (jpEl) {
    jpEl.innerHTML = (climateData.asia_japan_cases || [])
      .map(
        (c) => `
        <div class="cm-case-card">
          <div class="cm-case-tag">${esc(c.tag)}</div>
          <h4 style="margin:4px 0 6px;font-size:14px;">${esc(c.name)}</h4>
          <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:8px;">${esc(c.elevation)} ｜ 策略：${esc(c.strategy)}</div>
          <ul>${(c.highlights || []).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
        </div>`
      )
      .join("");
  }

  const pilEl = q("pillars-table");
  if (pilEl) {
    pilEl.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:210px;">商業模式支柱</th>
            <th style="width:36%;">核心運作機制</th>
            <th>國際標竿案例與實證數據</th>
          </tr>
        </thead>
        <tbody>
          ${(climateData.global_business_pillars || [])
            .map(
              (p) => `
              <tr>
                <td><strong>${esc(p.pillar)}</strong></td>
                <td style="font-size:12.5px;line-height:1.55;">${esc(p.mechanism)}</td>
                <td style="font-size:12.5px;line-height:1.55;">${esc(p.benchmark)}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    `;
  }

  const fEl = q("formula-grid");
  if (fEl) {
    fEl.innerHTML = (climateData.success_formula || [])
      .map(
        (f, i) => `
        <div class="cm-formula-card">
          <div style="font-weight:700;font-size:13.5px;margin-bottom:6px;">${i + 1}. ${esc(f.title)}</div>
          <div style="font-size:12.5px;line-height:1.6;color:var(--ink-secondary);">${esc(f.detail)}</div>
        </div>`
      )
      .join("");
  }
}

function renderSourcesAndWire() {
  if (!climateData) return;
  const refEl = q("primary-refs");
  if (refEl) {
    refEl.innerHTML = (climateData.primary_references || [])
      .map(
        (r) => `
        <a class="cm-ref-card" href="${esc(r.url)}" target="_blank" rel="noopener">
          <div style="font-size:11px;font-weight:700;color:#c84b28;">${esc(r.source)} · ${esc(r.date)}</div>
          <div style="font-weight:700;font-size:13.5px;margin:4px 0;">${esc(r.title_zh)}</div>
          <div style="font-size:11px;color:var(--ink-muted);margin-bottom:6px;">${esc(r.title)}</div>
          <div style="font-size:12px;line-height:1.5;color:var(--ink-secondary);">${esc(r.takeaway_zh)}</div>
        </a>`
      )
      .join("");
  }

  const tbl = q("news-table");
  if (tbl) {
    const combined = [
      ...(climateData.partner_articles || []),
      ...(climateData.news_wire || []),
    ].slice(0, 18);
    tbl.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:94px;">日期</th>
            <th style="width:140px;">來源媒體</th>
            <th>繁體中文標題（對照原文）</th>
            <th style="width:74px;">連結</th>
          </tr>
        </thead>
        <tbody>
          ${combined
            .map(
              (it) => `
              <tr>
                <td class="mono">${esc(it.date || "近期")}</td>
                <td><strong>${esc(it.source || "—")}</strong></td>
                <td>
                  <a class="article-title-link" style="margin:0;" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title_zh || it.title)}</a>
                  ${it.title_zh && it.title_zh !== it.title ? `<div class="takeaway-line" style="font-size:11px;color:var(--ink-muted);">${esc(it.title)}</div>` : ""}
                </td>
                <td><a class="btn btn-sm" href="${esc(it.url)}" target="_blank" rel="noopener">原文 ↗</a></td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    `;
  }
}

function bindEvents() {
  q("delta-slider")?.addEventListener("input", (e) => {
    simState.deltaT = parseFloat(e.target.value) || 1.5;
    renderSensitivitySimulator();
  });
  q("alt-group")?.querySelectorAll("[data-alt]").forEach((btn) => {
    btn.addEventListener("click", () => {
      simState.altitude = btn.dataset.alt || "mid";
      q("alt-group").querySelectorAll("[data-alt]").forEach((b) => b.classList.toggle("active", b.dataset.alt === simState.altitude));
      renderSensitivitySimulator();
    });
  });
  q("biz-group")?.querySelectorAll("[data-biz]").forEach((btn) => {
    btn.addEventListener("click", () => {
      simState.bizModel = btn.dataset.biz || "eu_na";
      q("biz-group").querySelectorAll("[data-biz]").forEach((b) => b.classList.toggle("active", b.dataset.biz === simState.bizModel));
      renderSensitivitySimulator();
    });
  });
}

export async function mountClimateMtbDashboard(containerEl) {
  mountEl = containerEl;
  if (initialized) return;
  initialized = true;
  mountEl.innerHTML = buildShellHtml();

  try {
    const resp = await fetch(`data/climate_ski_mtb.json?t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    climateData = await resp.json();
  } catch (err) {
    mountEl.innerHTML = `<div class="section"><div class="intel-card" style="padding:24px;">載入暖化雪場×下坡車敏感分析失敗：${esc(err.message)}</div></div>`;
    initialized = false;
    return;
  }

  renderKpis();
  renderSensitivitySimulator();
  renderMarketsTable();
  renderBusinessModels();
  renderSourcesAndWire();
  bindEvents();
}
