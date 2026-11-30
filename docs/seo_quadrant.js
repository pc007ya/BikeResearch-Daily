// Interactive 4-Quadrant SEO Motion Matrix with 7-Day Historical Tracking
// & 3-Day Future Trajectory Forecast Animation (Gapminder-style playable SVG).

const REGION_COLORS = {
  europe: "#1d634f",
  americas: "#2b5b84",
  apac: "#c84b28",
};

const REGION_NAMES = {
  europe: "歐洲",
  americas: "美洲",
  apac: "亞太",
};

const QUADRANT_META = [
  { id: "q1", name: "強勢領漲區", sub: "高熱度・正成長", color: "#1d634f" },
  { id: "q2", name: "潛力黑馬區", sub: "中低熱度・快速升溫", color: "#c84b28" },
  { id: "q4", name: "高檔盤整／回落", sub: "高熱度・動能轉弱", color: "#2b5b84" },
  { id: "q3", name: "低潮觀望區", sub: "低熱度・降溫整理", color: "#7c7970" },
];

const SVG_W = 880;
const SVG_H = 468;
const PAD_L = 56;
const PAD_R = 26;
const PAD_T = 34;
const PAD_B = 46;
const X_MIN = 10;
const X_MAX = 102;
const X_MID = 50;
const Y_MIN = -40;
const Y_MAX = 56;
const Y_MID = 0;

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function fmtSigned(v) {
  const n = Number(v || 0);
  return `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
}

function addDaysIso(isoDate, offset) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return `+${offset}日`;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${mm}/${dd}`;
}

function fmtMd(isoDate) {
  if (!isoDate || isoDate.length < 10) return isoDate || "";
  return `${isoDate.slice(5, 7)}/${isoDate.slice(8, 10)}`;
}

function mapX(val) {
  return PAD_L + ((clamp(val, X_MIN, X_MAX) - X_MIN) / (X_MAX - X_MIN)) * (SVG_W - PAD_L - PAD_R);
}

function mapY(val) {
  return PAD_T + (SVG_H - PAD_T - PAD_B) - ((clamp(val, Y_MIN, Y_MAX) - Y_MIN) / (Y_MAX - Y_MIN)) * (SVG_H - PAD_T - PAD_B);
}

function classifyQuadrant(x, y) {
  if (x >= X_MID && y >= Y_MID) return "q1";
  if (x < X_MID && y >= Y_MID) return "q2";
  if (x >= X_MID && y < Y_MID) return "q4";
  return "q3";
}

function quadrantLabel(qid) {
  return QUADRANT_META.find((q) => q.id === qid)?.name || "";
}

/**
 * Build exact 10-frame trajectory for one country×category row:
 *  - Frames 0..6: 7-day historical tracking (rolling 7d heat & momentum from real daily_30d)
 *  - Frames 7..9: 3-day future forecast trajectory (+1d, +2d, +3d toward forecast_score_7d & forecast_7d_pct)
 */
export function buildRowTrajectory(row, fc, dateKeys30d = []) {
  const raw = (row.daily_30d || []).map((v) => Number(v) || 0);
  // Use the 29 complete historical days (exclude in-progress final partial day)
  const eff = raw.length >= 20 ? raw.slice(0, -1) : raw.length ? [...raw] : Array(29).fill(Number(row.score_30d || 25));
  const lastCompleteIso =
    dateKeys30d.length >= 2 ? dateKeys30d[dateKeys30d.length - 2] : (dateKeys30d[dateKeys30d.length - 1] || "");

  const histDates = [];
  for (let k = 0; k < 7; k++) {
    const idx = dateKeys30d.length >= 8 ? dateKeys30d.length - 8 + k : -1;
    const label = idx >= 0 && dateKeys30d[idx] ? fmtMd(dateKeys30d[idx]) : `D-${6 - k}`;
    histDates.push(label);
  }
  const predDates = [1, 2, 3].map((d) => addDaysIso(lastCompleteIso, d));

  // Rolling 7-day means for the last 7 complete historical days
  const roll7 = [];
  const prev7 = [];
  for (let k = 0; k < 7; k++) {
    const end = eff.length - 6 + k; // ends at eff.length when k == 6
    const start = Math.max(0, end - 7);
    const slice = eff.slice(start, end);
    const mean7 = slice.reduce((s, v) => s + v, 0) / Math.max(slice.length, 1);
    const pStart = Math.max(0, start - 7);
    const pSlice = eff.slice(pStart, start);
    const pMean = pSlice.length ? pSlice.reduce((s, v) => s + v, 0) / pSlice.length : mean7;
    roll7.push(mean7);
    prev7.push(pMean);
  }

  const endRoll = Math.max(roll7[6] || 1, 6);
  const score7 = Number(row.score_7d || 20);
  const score30 = Number(row.score_30d || score7);
  const obsMom = clamp(0.55 * Number(row.wow_pct || 0) + 0.45 * Number(row.momentum_7v30_pct || 0), -36, 52);
  const rawMomEnd = ((roll7[6] - prev7[6]) / Math.max(prev7[6], 8)) * 100;
  const momOffset = obsMom - clamp(rawMomEnd, -36, 52);

  const points = [];
  for (let k = 0; k < 7; k++) {
    // Smoothly scale historical rolling mean so k=6 lands accurately on score_7d
    const ratio = roll7[k] / endRoll;
    const xRaw = score30 * 0.25 + score7 * 0.75 * clamp(ratio, 0.55, 1.45);
    const x = k === 6 ? score7 : clamp(xRaw, 12, 100);
    const rMom = clamp(((roll7[k] - prev7[k]) / Math.max(prev7[k], 8)) * 100, -38, 52);
    // Gradually blend offset so k=6 equals observed momentum cleanly
    const blendW = 0.4 + 0.6 * (k / 6);
    const y = clamp(rMom + momOffset * blendW, Y_MIN + 2, Y_MAX - 2);
    points.push({
      t: k,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      dateLabel: histDates[k],
      isForecast: false,
    });
  }

  // Future 3-day trajectory (+1d, +2d, +3d) smoothly transitioning into forecast_score_7d & forecast_7d_pct
  const targetX = clamp(Number(fc.forecast_score_7d ?? score7), 12, 100);
  const targetY = clamp(Number(fc.forecast_7d_pct ?? obsMom), Y_MIN + 2, Y_MAX - 2);
  const dailyPred = fc.daily_forecast_7d || [];
  const baseCurX = points[6].x;
  const baseCurY = points[6].y;

  for (let step = 1; step <= 3; step++) {
    const frac = step / 3;
    // Slight realistic curvature using predicted daily forecast step if available
    const predHint = dailyPred[step - 1];
    const hintAdjust =
      predHint != null && roll7[6] > 0 ? clamp(((predHint - roll7[6]) / Math.max(roll7[6], 15)) * 4, -2.5, 2.5) : 0;
    const eased = 1 - Math.pow(1 - frac, 1.35);
    const x = clamp(baseCurX + (targetX - baseCurX) * eased + hintAdjust * (1 - frac * 0.5), 12, 100);
    const y = clamp(baseCurY + (targetY - baseCurY) * eased, Y_MIN + 2, Y_MAX - 2);
    points.push({
      t: 6 + step,
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      dateLabel: predDates[step - 1],
      isForecast: true,
    });
  }

  return points;
}

function samplePointAt(points, tFloat) {
  const t = clamp(tFloat, 0, points.length - 1);
  const lo = Math.floor(t);
  const hi = Math.min(points.length - 1, lo + 1);
  const frac = t - lo;
  const a = points[lo];
  const b = points[hi];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
  };
}

export class SeoQuadrantMotionChart {
  constructor(containerEl, { onSelectFilter } = {}) {
    this.container = containerEl;
    this.onSelectFilter = onSelectFilter || null;
    this.items = [];
    this.timelineLabels = [];
    this.t = 9; // default view at +3d forecast end so full 7+3d trails are immediately visible!
    this.playing = false;
    this.speed = 1; // 0.5, 1, 2
    this.colorBy = "region"; // "region" | "category"
    this.trailMode = "focus"; // "focus" (top 18 + pinned) | "all" | "none"
    this.pinnedKey = null;
    this.hoveredKey = null;
    this.rafId = null;
    this.lastTs = null;
    this.built = false;
    this.nodeMap = new Map();
  }

  destroy() {
    this.pause();
  }

  play() {
    if (this.playing) return;
    if (this.t >= 8.98) this.t = 0;
    this.playing = true;
    this.lastTs = null;
    this._updatePlayBtn();
    const tick = (ts) => {
      if (!this.playing) return;
      if (this.lastTs == null) this.lastTs = ts;
      const dtSec = Math.min(0.1, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      // Full 10-day timeline takes ~7.5 seconds at 1x speed (smooth Gapminder pace)
      const framesPerSec = 1.25 * this.speed;
      this.t = Math.min(9, this.t + dtSec * framesPerSec);
      this._renderFrame();
      if (this.t >= 9) {
        this.playing = false;
        this._updatePlayBtn();
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  pause() {
    this.playing = false;
    if (this.rafId != null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this._updatePlayBtn();
  }

  replay() {
    this.pause();
    this.t = 0;
    this._renderFrame();
    this.play();
  }

  setTime(val) {
    this.t = clamp(Number(val) || 0, 0, 9);
    this._renderFrame();
  }

  update(rows, getForecastFn, getCatMetaFn, dateKeys30d = []) {
    const wasPlaying = this.playing;
    this.pause();

    this.items = (rows || []).map((r) => {
      const fc = getForecastFn(r);
      const cat = getCatMetaFn(r.category_id);
      const points = buildRowTrajectory(r, fc, dateKeys30d);
      const key = `${r.country_iso2}:${r.category_id}`;
      // Displacement magnitude across 10 days (highlights biggest movers!)
      const dx = points[9].x - points[0].x;
      const dy = points[9].y - points[0].y;
      const travelDist = Math.hypot(dx, dy);
      const importance = r.score_7d * 0.75 + Math.abs(fc.forecast_7d_pct) * 1.15 + travelDist * 0.45;
      return {
        key,
        row: r,
        fc,
        cat,
        points,
        importance,
        radius: Number((5.2 + ((clamp(r.score_7d, 15, 100) - 15) / 85) * 7.8).toFixed(1)),
      };
    });

    // Rank items by importance so top movers get clean labels & focus trails
    const ranked = [...this.items].sort((a, b) => b.importance - a.importance);
    const focusKeys = new Set(ranked.slice(0, 18).map((i) => i.key));
    const labelKeys = new Set(ranked.slice(0, 11).map((i) => i.key));
    this.items.forEach((it) => {
      it.isFocus = focusKeys.has(it.key);
      it.showDefaultLabel = labelKeys.has(it.key);
    });

    if (this.pinnedKey && !this.items.some((i) => i.key === this.pinnedKey)) {
      this.pinnedKey = null;
    }

    this.timelineLabels = this.items.length
      ? this.items[0].points.map((p, idx) => ({
          t: idx,
          date: p.dateLabel,
          isForecast: p.isForecast,
          tag: idx < 6 ? `D-${6 - idx}` : idx === 6 ? "今日" : `+${idx - 6}日`,
        }))
      : Array.from({ length: 10 }, (_, idx) => ({
          t: idx,
          date: idx <= 6 ? `D-${6 - idx}` : `+${idx - 6}日`,
          isForecast: idx > 6,
          tag: idx < 6 ? `D-${6 - idx}` : idx === 6 ? "今日" : `+${idx - 6}日`,
        }));

    this._buildDom();
    this._renderFrame();
    if (wasPlaying) this.play();
  }

  _itemColor(it) {
    return this.colorBy === "category" ? it.cat.color : REGION_COLORS[it.row.region] || "#171715";
  }

  _buildDom() {
    const xMidPx = mapX(X_MID).toFixed(1);
    const yMidPx = mapY(Y_MID).toFixed(1);
    const yPosBandTop = mapY(3).toFixed(1);
    const yNegBandBot = mapY(-3).toFixed(1);
    const plotW = SVG_W - PAD_L - PAD_R;
    const plotH = SVG_H - PAD_T - PAD_B;
    const rightW = (SVG_W - PAD_R - Number(xMidPx)).toFixed(1);
    const leftW = (Number(xMidPx) - PAD_L).toFixed(1);
    const topH = (Number(yMidPx) - PAD_T).toFixed(1);
    const botH = (SVG_H - PAD_B - Number(yMidPx)).toFixed(1);

    const xTicks = [20, 35, 50, 65, 80, 95];
    const yTicks = [-30, -15, 0, 15, 30, 45];

    this.container.innerHTML = `
      <div class="seo-quad-head">
        <div>
          <div class="section-kicker" style="margin-bottom:2px;">4-QUADRANT MATRIX &amp; 7+3 DAY MOTION TRAJECTORY · 動態四象限軌跡圖</div>
          <h3 class="seo-brief-title">SEO 市場格局四象限矩陣與移動軌跡動畫（7 日實測追蹤 ＋ 3 日未來預測）</h3>
          <div class="sales-card-sub">橫軸為搜尋熱度指數（基準線 50）、縱軸為動能與流量變化（基準線 0%）；實線代表過去 7 日移動軌跡，虛線代表未來 3 日預測路徑。點擊氣泡可鎖定追蹤。</div>
        </div>
        <div class="seo-quad-mode-controls">
          <div class="seg-group" id="quad-color-btns">
            <button type="button" class="tool-btn ${this.colorBy === "region" ? "active" : ""}" data-qcolor="region">依區域著色</button>
            <button type="button" class="tool-btn ${this.colorBy === "category" ? "active" : ""}" data-qcolor="category">依車種著色</button>
          </div>
          <div class="seg-group" id="quad-trail-btns">
            <button type="button" class="tool-btn ${this.trailMode === "focus" ? "active" : ""}" data-qtrail="focus">焦點軌跡</button>
            <button type="button" class="tool-btn ${this.trailMode === "all" ? "active" : ""}" data-qtrail="all">全部軌跡</button>
            <button type="button" class="tool-btn ${this.trailMode === "none" ? "active" : ""}" data-qtrail="none">隱藏軌跡</button>
          </div>
        </div>
      </div>

      <!-- Live 4-Quadrant Distribution Counter Strip -->
      <div class="seo-quad-counts" id="quad-counts-strip"></div>

      <!-- Playable Animation Controls + 7+3 Day Timeline -->
      <div class="seo-quad-player">
        <div class="seo-quad-player-btns">
          <button type="button" class="btn btn-accent" id="btn-quad-play">▶ 播放軌跡動畫</button>
          <button type="button" class="btn" id="btn-quad-replay" title="從 7 日前重播至未來 3 日預測">↺ 重播</button>
          <div class="seg-group" id="quad-speed-btns" aria-label="播放速度">
            <button type="button" class="tool-btn ${this.speed === 0.5 ? "active" : ""}" data-qspeed="0.5">0.5x</button>
            <button type="button" class="tool-btn ${this.speed === 1 ? "active" : ""}" data-qspeed="1">1x</button>
            <button type="button" class="tool-btn ${this.speed === 2 ? "active" : ""}" data-qspeed="2">2x</button>
          </div>
        </div>
        <div class="seo-quad-timeline-wrap">
          <div class="seo-quad-phase-bar">
            <span class="phase-hist">◀ 過去 7 日實測追蹤（實線）</span>
            <span class="phase-curr" id="quad-curr-badge">—</span>
            <span class="phase-pred">未來 3 日軌跡預測（虛線） ▶</span>
          </div>
          <input type="range" id="quad-time-slider" class="seo-quad-slider" min="0" max="9" step="0.02" value="${this.t}" aria-label="時間軸進度" />
          <div class="seo-quad-ticks" id="quad-timeline-ticks">
            ${this.timelineLabels
              .map(
                (lbl) => `
                <button type="button" class="quad-tick-btn ${lbl.isForecast ? "is-forecast" : ""}" data-qstep="${lbl.t}">
                  <span>${esc(lbl.tag)}</span>
                  <small>${esc(lbl.date)}</small>
                </button>`
              )
              .join("")}
          </div>
        </div>
      </div>

      <!-- Main SVG 4-Quadrant Motion Stage -->
      <div class="seo-quad-stage" id="quad-svg-stage">
        <svg viewBox="0 0 ${SVG_W} ${SVG_H}" class="seo-quad-svg" id="quad-svg" role="img" aria-label="SEO四象限矩陣與移動軌跡動畫圖">
          <defs>
            <marker id="quad-arrow-hist" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M0,1 L7,4 L0,7 Z" fill="rgba(23,23,21,0.45)" />
            </marker>
            <marker id="quad-arrow-fc" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0,1 L7,4 L0,7 Z" fill="#c84b28" />
            </marker>
          </defs>

          <!-- 4 Quadrant Background Regions -->
          <rect x="${xMidPx}" y="${PAD_T}" width="${rightW}" height="${topH}" fill="rgba(29,99,79,0.065)" />
          <rect x="${PAD_L}" y="${PAD_T}" width="${leftW}" height="${topH}" fill="rgba(200,75,40,0.055)" />
          <rect x="${xMidPx}" y="${yMidPx}" width="${rightW}" height="${botH}" fill="rgba(43,91,132,0.05)" />
          <rect x="${PAD_L}" y="${yMidPx}" width="${leftW}" height="${botH}" fill="rgba(23,23,21,0.025)" />

          <!-- Subtle Neutral Band (-3% .. +3%) -->
          <rect x="${PAD_L}" y="${yPosBandTop}" width="${plotW}" height="${(Number(yNegBandBot) - Number(yPosBandTop)).toFixed(1)}" fill="rgba(23,23,21,0.03)" />

          <!-- Grid Lines -->
          ${xTicks
            .map((xv) => {
              const px = mapX(xv).toFixed(1);
              return `<line x1="${px}" y1="${PAD_T}" x2="${px}" y2="${SVG_H - PAD_B}" stroke="rgba(23,23,21,0.07)" stroke-width="1" />
                      <text x="${px}" y="${SVG_H - PAD_B + 15}" text-anchor="middle" font-size="10" fill="#7c7970" font-family="JetBrains Mono, monospace">${xv}</text>`;
            })
            .join("")}
          ${yTicks
            .map((yv) => {
              const py = mapY(yv).toFixed(1);
              return `<line x1="${PAD_L}" y1="${py}" x2="${SVG_W - PAD_R}" y2="${py}" stroke="rgba(23,23,21,0.07)" stroke-width="1" />
                      <text x="${PAD_L - 8}" y="${(Number(py) + 3.5).toFixed(1)}" text-anchor="end" font-size="10" fill="#7c7970" font-family="JetBrains Mono, monospace">${yv > 0 ? "+" : ""}${yv}%</text>`;
            })
            .join("")}

          <!-- Outer Plot Frame -->
          <rect x="${PAD_L}" y="${PAD_T}" width="${plotW}" height="${plotH}" fill="none" stroke="rgba(23,23,21,0.16)" stroke-width="1" rx="4" />

          <!-- Center Quadrant Dividing Lines (X=50, Y=0%) -->
          <line x1="${xMidPx}" y1="${PAD_T}" x2="${xMidPx}" y2="${SVG_H - PAD_B}" stroke="rgba(23,23,21,0.34)" stroke-width="1.3" stroke-dasharray="5,4" />
          <line x1="${PAD_L}" y1="${yMidPx}" x2="${SVG_W - PAD_R}" y2="${yMidPx}" stroke="rgba(23,23,21,0.34)" stroke-width="1.3" stroke-dasharray="5,4" />

          <!-- Quadrant Corner Labels -->
          <text x="${SVG_W - PAD_R - 10}" y="${PAD_T + 18}" text-anchor="end" font-size="11.5" font-weight="700" fill="#1d634f">I. 強勢領漲區（高熱度・看漲）</text>
          <text x="${PAD_L + 10}" y="${PAD_T + 18}" text-anchor="start" font-size="11.5" font-weight="700" fill="#c84b28">II. 潛力黑馬區（藍海・快速升溫）</text>
          <text x="${SVG_W - PAD_R - 10}" y="${SVG_H - PAD_B - 10}" text-anchor="end" font-size="11.5" font-weight="700" fill="#2b5b84">IV. 高檔盤整／回落區（高基數・轉弱）</text>
          <text x="${PAD_L + 10}" y="${SVG_H - PAD_B - 10}" text-anchor="start" font-size="11.5" font-weight="700" fill="#7c7970">III. 低潮觀望區（低熱度・降溫）</text>

          <!-- Dynamic Watermark Date Label -->
          <text id="quad-watermark-date" x="${SVG_W - PAD_R - 12}" y="${PAD_T + 42}" text-anchor="end" font-size="18" font-weight="700" font-family="JetBrains Mono, monospace" fill="rgba(23,23,21,0.18)"></text>

          <!-- Axis Titles -->
          <text x="${(PAD_L + SVG_W - PAD_R) / 2}" y="${SVG_H - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="#56544d">搜尋熱度指數（7 日滾動熱度 · 分界線 50）→</text>
          <text x="15" y="${(PAD_T + SVG_H - PAD_B) / 2}" text-anchor="middle" font-size="11" font-weight="600" fill="#56544d" transform="rotate(-90, 15, ${(PAD_T + SVG_H - PAD_B) / 2})">動能與流量預測變化（%）→</text>

          <!-- Dynamic Layers -->
          <g id="quad-trails-layer"></g>
          <g id="quad-bubbles-layer"></g>
        </svg>

        <!-- Floating Hover Tooltip -->
        <div class="seo-quad-tooltip hidden" id="quad-tooltip"></div>
      </div>

      <!-- Legend + Pinned Trajectory Inspector -->
      <div class="seo-quad-footer">
        <div class="seo-quad-legend" id="quad-legend"></div>
        <div class="seo-quad-inspector" id="quad-inspector">
          點擊任一氣泡可鎖定檢視其 7 日實測追蹤與未來 3 日預測移動軌跡。
        </div>
      </div>
    `;

    this._createSvgNodes();
    this._renderLegend();
    this._bindEvents();
  }

  _createSvgNodes() {
    const trailsLayer = this.container.querySelector("#quad-trails-layer");
    const bubblesLayer = this.container.querySelector("#quad-bubbles-layer");
    if (!trailsLayer || !bubblesLayer) return;

    const svgNS = "http://www.w3.org/2000/svg";
    this.nodeMap.clear();
    trailsLayer.innerHTML = "";
    bubblesLayer.innerHTML = "";

    // Sort smallest first so larger/important bubbles stay crisp on top
    const ordered = [...this.items].sort((a, b) => a.importance - b.importance);
    for (const it of ordered) {
      const color = this._itemColor(it);

      const trailGroup = document.createElementNS(svgNS, "g");
      trailGroup.setAttribute("class", "quad-trail-g");
      trailGroup.dataset.key = it.key;

      const histPath = document.createElementNS(svgNS, "path");
      histPath.setAttribute("fill", "none");
      histPath.setAttribute("stroke", color);
      histPath.setAttribute("stroke-linecap", "round");
      histPath.setAttribute("stroke-linejoin", "round");

      const predPath = document.createElementNS(svgNS, "path");
      predPath.setAttribute("fill", "none");
      predPath.setAttribute("stroke", color);
      predPath.setAttribute("stroke-dasharray", "4.5,3");
      predPath.setAttribute("stroke-linecap", "round");
      predPath.setAttribute("stroke-linejoin", "round");

      const originDot = document.createElementNS(svgNS, "circle");
      originDot.setAttribute("r", "2.4");
      originDot.setAttribute("fill", color);
      originDot.setAttribute("opacity", "0.5");

      trailGroup.appendChild(histPath);
      trailGroup.appendChild(predPath);
      trailGroup.appendChild(originDot);
      trailsLayer.appendChild(trailGroup);

      const bubbleGroup = document.createElementNS(svgNS, "g");
      bubbleGroup.setAttribute("class", "quad-bubble-g");
      bubbleGroup.dataset.key = it.key;
      bubbleGroup.style.cursor = "pointer";

      const halo = document.createElementNS(svgNS, "circle");
      halo.setAttribute("r", String(it.radius + 4));
      halo.setAttribute("fill", "none");
      halo.setAttribute("stroke", color);
      halo.setAttribute("stroke-width", "1.5");
      halo.setAttribute("stroke-dasharray", "3,2.5");
      halo.setAttribute("opacity", "0");

      const circle = document.createElementNS(svgNS, "circle");
      circle.setAttribute("r", String(it.radius));
      circle.setAttribute("fill", color);
      circle.setAttribute("fill-opacity", "0.82");
      circle.setAttribute("stroke", "#ffffff");
      circle.setAttribute("stroke-width", "1.4");

      const label = document.createElementNS(svgNS, "text");
      label.setAttribute("x", String(it.radius + 4));
      label.setAttribute("y", "3.5");
      label.setAttribute("font-size", "10");
      label.setAttribute("font-weight", "600");
      label.setAttribute("fill", "#171715");
      label.setAttribute("paint-order", "stroke");
      label.setAttribute("stroke", "rgba(255,255,255,0.88)");
      label.setAttribute("stroke-width", "3");
      label.textContent = `${it.row.country_zh.slice(0, 2)}·${it.row.category_short.slice(0, 3)}`;

      bubbleGroup.appendChild(halo);
      bubbleGroup.appendChild(circle);
      bubbleGroup.appendChild(label);
      bubblesLayer.appendChild(bubbleGroup);

      bubbleGroup.addEventListener("mouseenter", (ev) => {
        this.hoveredKey = it.key;
        this._renderFrame();
        this._showTooltip(it, ev);
      });
      bubbleGroup.addEventListener("mousemove", (ev) => {
        this._positionTooltip(ev);
      });
      bubbleGroup.addEventListener("mouseleave", () => {
        this.hoveredKey = null;
        this._hideTooltip();
        this._renderFrame();
      });
      bubbleGroup.addEventListener("click", () => {
        this.pinnedKey = this.pinnedKey === it.key ? null : it.key;
        this._renderFrame();
      });

      this.nodeMap.set(it.key, { it, trailGroup, histPath, predPath, originDot, bubbleGroup, halo, circle, label });
    }
  }

  _renderLegend() {
    const legendEl = this.container.querySelector("#quad-legend");
    if (!legendEl) return;
    if (this.colorBy === "region") {
      legendEl.innerHTML = Object.entries(REGION_COLORS)
        .map(
          ([rid, col]) =>
            `<span class="quad-lg-item"><i style="background:${col}"></i>${esc(REGION_NAMES[rid])}</span>`
        )
        .join("") +
        `<span class="quad-lg-item"><i class="lg-line-solid"></i>7日實測軌跡</span>` +
        `<span class="quad-lg-item"><i class="lg-line-dash"></i>未來3日預測軌跡</span>`;
    } else {
      const seen = new Map();
      this.items.forEach((i) => seen.set(i.cat.id, i.cat));
      legendEl.innerHTML = [...seen.values()]
        .map(
          (c) =>
            `<span class="quad-lg-item"><i style="background:${c.color}"></i>${esc(c.short_zh)}</span>`
        )
        .join("");
    }
  }

  _bindEvents() {
    this.container.querySelector("#btn-quad-play")?.addEventListener("click", () => {
      if (this.playing) this.pause();
      else this.play();
    });
    this.container.querySelector("#btn-quad-replay")?.addEventListener("click", () => this.replay());

    this.container.querySelectorAll("#quad-speed-btns .tool-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.speed = Number(btn.dataset.qspeed) || 1;
        this.container.querySelectorAll("#quad-speed-btns .tool-btn").forEach((b) =>
          b.classList.toggle("active", Number(b.dataset.qspeed) === this.speed)
        );
      });
    });

    this.container.querySelector("#quad-time-slider")?.addEventListener("input", (e) => {
      this.pause();
      this.setTime(e.target.value);
    });

    this.container.querySelectorAll("#quad-timeline-ticks .quad-tick-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.pause();
        this.setTime(btn.dataset.qstep);
      });
    });

    this.container.querySelectorAll("#quad-color-btns .tool-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.colorBy = btn.dataset.qcolor || "region";
        this.container.querySelectorAll("#quad-color-btns .tool-btn").forEach((b) =>
          b.classList.toggle("active", b.dataset.qcolor === this.colorBy)
        );
        this._createSvgNodes();
        this._renderLegend();
        this._renderFrame();
      });
    });

    this.container.querySelectorAll("#quad-trail-btns .tool-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.trailMode = btn.dataset.qtrail || "focus";
        this.container.querySelectorAll("#quad-trail-btns .tool-btn").forEach((b) =>
          b.classList.toggle("active", b.dataset.qtrail === this.trailMode)
        );
        this._renderFrame();
      });
    });
  }

  _updatePlayBtn() {
    const btn = this.container.querySelector("#btn-quad-play");
    if (!btn) return;
    btn.textContent = this.playing ? "⏸ 暫停動畫" : this.t >= 8.98 ? "▶ 重播軌跡動畫" : "▶ 播放軌跡動畫";
  }

  _renderFrame() {
    const t = this.t;
    const activeFocusKey = this.hoveredKey || this.pinnedKey;
    const nearestIdx = Math.round(t);
    const curLbl = this.timelineLabels[nearestIdx] || { tag: "今日", date: "", isForecast: false };
    const isInForecast = t > 6.02;

    const slider = this.container.querySelector("#quad-time-slider");
    if (slider) slider.value = String(t);

    const badge = this.container.querySelector("#quad-curr-badge");
    if (badge) {
      badge.textContent = isInForecast
        ? `未來預測 ${curLbl.tag}（${curLbl.date}）`
        : `實測追蹤 ${curLbl.tag}（${curLbl.date}）`;
      badge.classList.toggle("is-forecast", isInForecast);
    }

    const wm = this.container.querySelector("#quad-watermark-date");
    if (wm) {
      wm.textContent = `${curLbl.date} · ${isInForecast ? `${curLbl.tag} 預測` : curLbl.tag}`;
      wm.setAttribute("fill", isInForecast ? "rgba(200,75,40,0.22)" : "rgba(23,23,21,0.16)");
    }

    this.container.querySelectorAll("#quad-timeline-ticks .quad-tick-btn").forEach((btn) => {
      const step = Number(btn.dataset.qstep);
      btn.classList.toggle("active", step === nearestIdx);
      btn.classList.toggle("passed", step <= t);
    });

    const qCounts = { q1: 0, q2: 0, q4: 0, q3: 0 };

    for (const node of this.nodeMap.values()) {
      const { it, histPath, predPath, originDot, bubbleGroup, halo, circle, label } = node;
      const cur = samplePointAt(it.points, t);
      const cx = mapX(cur.x);
      const cy = mapY(cur.y);
      const qid = classifyQuadrant(cur.x, cur.y);
      qCounts[qid] += 1;

      const isActive = activeFocusKey === it.key;
      const isDimmed = Boolean(activeFocusKey && !isActive);

      bubbleGroup.setAttribute("transform", `translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`);
      circle.setAttribute("fill-opacity", isActive ? "1" : isDimmed ? "0.22" : "0.82");
      circle.setAttribute("stroke", isActive ? "#171715" : "#ffffff");
      circle.setAttribute("stroke-width", isActive ? "2.4" : "1.4");

      // Show dashed halo in forecast zone or when selected
      halo.setAttribute("opacity", isActive ? "0.95" : isInForecast && !isDimmed ? "0.55" : "0");

      const showLbl = isActive || (!activeFocusKey && it.showDefaultLabel);
      label.setAttribute("opacity", showLbl ? "1" : "0");

      // Compute historical solid trail (0 -> min(t, 6)) & future dashed trail (6 -> t)
      const showTrail =
        isActive ||
        (!activeFocusKey && (this.trailMode === "all" || (this.trailMode === "focus" && it.isFocus)));

      if (!showTrail) {
        histPath.setAttribute("d", "");
        predPath.setAttribute("d", "");
        originDot.setAttribute("opacity", "0");
      } else {
        // Historical path 0..min(t, 6)
        const hEnd = Math.min(t, 6);
        const hInt = Math.floor(hEnd);
        const hCoords = [];
        for (let i = 0; i <= hInt; i++) {
          hCoords.push(`${mapX(it.points[i].x).toFixed(1)},${mapY(it.points[i].y).toFixed(1)}`);
        }
        if (hEnd > hInt) {
          const hp = samplePointAt(it.points, hEnd);
          hCoords.push(`${mapX(hp.x).toFixed(1)},${mapY(hp.y).toFixed(1)}`);
        }
        histPath.setAttribute("d", hCoords.length >= 2 ? `M${hCoords.join(" L")}` : "");
        histPath.setAttribute("stroke-width", isActive ? "2.6" : "1.4");
        histPath.setAttribute("stroke-opacity", isActive ? "0.9" : "0.34");

        originDot.setAttribute("cx", mapX(it.points[0].x).toFixed(1));
        originDot.setAttribute("cy", mapY(it.points[0].y).toFixed(1));
        originDot.setAttribute("opacity", isActive ? "0.9" : "0.42");

        // Future forecast dashed path (6..t, or full 6..9 preview when hovered/pinned!)
        const pEnd = isActive ? 9 : t;
        if (pEnd > 6.01) {
          const pCoords = [`${mapX(it.points[6].x).toFixed(1)},${mapY(it.points[6].y).toFixed(1)}`];
          const pInt = Math.floor(pEnd);
          for (let i = 7; i <= pInt; i++) {
            pCoords.push(`${mapX(it.points[i].x).toFixed(1)},${mapY(it.points[i].y).toFixed(1)}`);
          }
          if (pEnd > pInt) {
            const pp = samplePointAt(it.points, pEnd);
            pCoords.push(`${mapX(pp.x).toFixed(1)},${mapY(pp.y).toFixed(1)}`);
          }
          predPath.setAttribute("d", pCoords.length >= 2 ? `M${pCoords.join(" L")}` : "");
          predPath.setAttribute("stroke-width", isActive ? "2.8" : "1.7");
          predPath.setAttribute("stroke-opacity", isActive ? "0.95" : "0.62");
          if (isActive) predPath.setAttribute("marker-end", "url(#quad-arrow-fc)");
          else predPath.removeAttribute("marker-end");
        } else {
          predPath.setAttribute("d", "");
          predPath.removeAttribute("marker-end");
        }
      }
    }

    // Update live 4-quadrant count strip
    const countsEl = this.container.querySelector("#quad-counts-strip");
    if (countsEl) {
      countsEl.innerHTML = QUADRANT_META.map(
        (q) => `
          <div class="seo-quad-count-pill">
            <span class="qc-dot" style="background:${q.color}"></span>
            <strong>${esc(q.name)}</strong>
            <span class="qc-num mono">${qCounts[q.id]} 組</span>
            <small>${esc(q.sub)}</small>
          </div>`
      ).join("");
    }

    this._renderInspector();
    this._updatePlayBtn();
  }

  _renderInspector() {
    const el = this.container.querySelector("#quad-inspector");
    if (!el) return;
    const targetKey = this.pinnedKey || this.hoveredKey;
    const node = targetKey ? this.nodeMap.get(targetKey) : null;
    if (!node) {
      el.innerHTML = `<span>提示：滑鼠移至氣泡可預覽完整 7+3 日軌跡，點擊任一氣泡可鎖定並篩選下方趨勢明細。</span>`;
      return;
    }
    const { it } = node;
    const p0 = it.points[0];
    const p6 = it.points[6];
    const p9 = it.points[9];
    const qStart = quadrantLabel(classifyQuadrant(p0.x, p0.y));
    const qToday = quadrantLabel(classifyQuadrant(p6.x, p6.y));
    const qEnd = quadrantLabel(classifyQuadrant(p9.x, p9.y));
    const topKw = (it.row.top_keywords || [])[0]?.query || it.row.seed_query;
    const shifted = qStart !== qEnd ? `${qStart} → ${qEnd}` : `維持於 ${qEnd}`;

    el.innerHTML = `
      <div class="quad-insp-row">
        <div>
          <span class="bul-tag ${esc(it.row.region)}">${esc(it.row.country_zh)}</span>
          <strong>${it.cat.icon} ${esc(it.row.category_short)}</strong>
          <span class="badge badge-neutral" style="margin-left:6px;">${esc(shifted)}</span>
          <span class="mono" style="font-size:11.5px;margin-left:8px;color:var(--ink-secondary);">
            7日前(${p0.x.toFixed(0)}, ${fmtSigned(p0.y)}) → 今日(${p6.x.toFixed(0)}, ${fmtSigned(p6.y)}) → +3日預測(<strong>${p9.x.toFixed(0)}</strong>, <strong>${fmtSigned(p9.y)}</strong>)
          </span>
        </div>
        <div class="quad-insp-actions">
          <a class="seo-inline-kw" href="https://www.google.com/search?q=${encodeURIComponent(topKw)}" target="_blank" rel="noopener">主打詞「${esc(topKw)}」↗</a>
          <button type="button" class="btn btn-sm btn-primary" id="btn-quad-focus-filter">聚焦篩選此項目</button>
          ${this.pinnedKey ? `<button type="button" class="btn btn-sm" id="btn-quad-unpin">取消鎖定</button>` : ""}
        </div>
      </div>
    `;

    el.querySelector("#btn-quad-focus-filter")?.addEventListener("click", () => {
      if (this.onSelectFilter) this.onSelectFilter(it.row);
    });
    el.querySelector("#btn-quad-unpin")?.addEventListener("click", () => {
      this.pinnedKey = null;
      this._renderFrame();
    });
  }

  _showTooltip(it, ev) {
    const tip = this.container.querySelector("#quad-tooltip");
    if (!tip) return;
    const cur = samplePointAt(it.points, this.t);
    const p6 = it.points[6];
    const p9 = it.points[9];
    const qName = quadrantLabel(classifyQuadrant(cur.x, cur.y));
    const kw = (it.row.top_keywords || [])[0];
    tip.innerHTML = `
      <div class="qt-head">
        <strong>${esc(it.row.country_zh)} · ${it.cat.icon} ${esc(it.row.category_short)}</strong>
        <span class="badge badge-neutral">${esc(qName)}</span>
      </div>
      <div class="qt-grid mono">
        <span>當下熱度：<strong>${cur.x.toFixed(1)}</strong></span>
        <span>當下動能：<strong>${fmtSigned(cur.y)}</strong></span>
        <span>今日基準：${p6.x.toFixed(1)}</span>
        <span>+3日預測：<strong>${p9.x.toFixed(1)}</strong> (${fmtSigned(p9.y)})</span>
      </div>
      ${kw ? `<div class="qt-kw">核心詞：<strong>${esc(kw.query)}</strong>${kw.query_zh ? `（${esc(kw.query_zh)}）` : ""}</div>` : ""}
    `;
    tip.classList.remove("hidden");
    this._positionTooltip(ev);
  }

  _positionTooltip(ev) {
    const tip = this.container.querySelector("#quad-tooltip");
    const stage = this.container.querySelector("#quad-svg-stage");
    if (!tip || !stage) return;
    const rect = stage.getBoundingClientRect();
    let left = ev.clientX - rect.left + 14;
    let top = ev.clientY - rect.top - 12;
    if (left + 250 > rect.width) left = Math.max(8, ev.clientX - rect.left - 255);
    if (top + 115 > rect.height) top = Math.max(8, rect.height - 122);
    if (top < 8) top = 8;
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  _hideTooltip() {
    this.container.querySelector("#quad-tooltip")?.classList.add("hidden");
  }
}
