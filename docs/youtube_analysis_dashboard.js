// YouTube Competitor Analysis & Giant Channel Revamp Strategy Dashboard
// Compares Specialized, Canyon, Trek, Amflow, Giant Global (@RideGiantBicycles),
// and Giant Taiwan (@giantcyclingworld), plus Giant dual-channel revamp,
// brand song youth/female campaign, and 90-day execution roadmap.

let initialized = false;
let mountEl = null;
let activeMetric = "subs";
let afterOnly = false;

const CHANNEL_DATA = [
  {
    name: "Specialized Bicycles",
    handle: "@specializedbicycles",
    scope: "全球英文主頻道",
    subs: 38.1,
    subsText: "38.1 萬",
    videos: 1759,
    topViews: 257,
    topText: "257 萬 (12 年前)",
    recent: "多在 3 千至 8.5 萬，偶有 22 萬；近年轉向長 Podcast",
    color: "#1d634f",
  },
  {
    name: "Canyon",
    handle: "@CanyonBicycles",
    scope: "全球英文主頻道",
    subs: 37.8,
    subsText: "37.8 萬",
    videos: 1530,
    topViews: 407,
    topText: "407 萬 (6 年前)",
    recent: "動能最強：2 週前 Bottas 衝至 182 萬，常態 4–33 萬",
    color: "#0284c7",
  },
  {
    name: "Trek Bicycle",
    handle: "@trekbikes",
    scope: "全球英文主頻道",
    subs: 24.6,
    subsText: "24.6 萬",
    videos: 767,
    topViews: 188,
    topText: "188 萬 (7 年前)",
    recent: "近 10 個月產出 2 支百萬片 (135 萬、105 萬)",
    color: "#7c3aed",
  },
  {
    name: "Amflow Bikes",
    handle: "@amflowbikes",
    scope: "全球英文 (2024 新牌)",
    subs: 10.0,
    subsText: "10.0 萬",
    videos: 573,
    topViews: 27,
    topText: "27 萬 (3 週前)",
    recent: "新品發表 4–27 萬，一般教學 1–8 千，Shorts 密集",
    color: "#0f766e",
  },
  {
    name: "Giant Bicycles (全球)",
    handle: "@RideGiantBicycles",
    scope: "全球英文主頻道 (2009)",
    subs: 8.87,
    subsText: "8.87 萬",
    videos: 1203,
    topViews: 25,
    topText: "總觀看 3,622 萬",
    recent: "35 分鐘長紀錄片僅 6.2 千–2.5 萬，包裝力不足",
    color: "#d97706",
    highlight: "warn",
  },
  {
    name: "捷安特 GIANT Taiwan",
    handle: "@giantcyclingworld",
    scope: "台灣繁中區域頻道",
    subs: 1.55,
    subsText: "1.55 萬",
    videos: 540,
    topViews: 18,
    topText: "18 萬 (12 年前)",
    recent: "多在 184–1,400 次，最高 7.1 千；失去自然推播",
    color: "#dc2626",
    highlight: "danger",
  },
];

const METRIC_META = {
  subs: { label: "訂閱數 (萬)", unit: "萬訂閱", max: 40 },
  topViews: { label: "最高單支觀看 (萬)", unit: "萬觀看", max: 420 },
  videos: { label: "總影片數 (支)", unit: "部影片", max: 1850 },
};

const SURGERY_CASES = [
  {
    channel: "Giant 全球",
    before: 'Perth to Sydney FKT: Powered by Purpose - Brendan "Trekky" Johnston',
    beforeStat: "7 個月僅 6.2 千次觀看",
    after: "4,000km Non-Stop Across Australia: Breaking the Impossible World Record",
    why: "把具體距離、極端難度與懸念放最前面，取代內部企劃副標。",
  },
  {
    channel: "Giant 全球",
    before: "Factory Files | SE2 - EP11: Fin | Giant Factory Off-Road Team",
    beforeStat: "1 個月僅 2.8 千次觀看",
    after: "Inside a World Cup Downhill Team's Final Race (Full Behind-the-Scenes)",
    why: "移除沒人記得的季數編號，強化幕後直擊感。",
  },
  {
    channel: "Giant 台灣",
    before: "【活動形象】2026LCC北進武嶺感動全記錄",
    beforeStat: "7 天僅 184 次觀看",
    after: "第一次騎北進武嶺會爆掉嗎？3 個新手最容易忽略的爬坡關鍵",
    why: "捨棄內部活動代碼，轉為車友會主動搜尋的路線攻略與避坑指南。",
  },
  {
    channel: "Giant 台灣",
    before: "【DCF Bike Fitting免下車即可調整】#斯朗查運動精品",
    beforeStat: "5 天僅 199 次觀看",
    after: "騎超過 50 公里就腰痠手麻？實測 10 分鐘動態 Fitting 到底差多少",
    why: "從身體痛點切入拉高點擊，再自然導流至線下門市預約。",
  },
  {
    channel: "Giant 台灣 (客製化)",
    before: "【打造一台專屬你的客製車#Propel客製化】",
    beforeStat: "4 個月 1.4 千次觀看",
    after: "做自己的色彩！從色盤選色到開箱，打造全世界唯一一台客製公路車",
    why: "結合品牌原創歌曲與自我表達態度，對準 18–34 歲年輕與女性客群。",
  },
];

const ROADMAP_PHASES = [
  {
    phase: "第 1–30 天：止血與門面整頓",
    tasks: [
      "修正 @RideGiantBicycles 簡介拼字、置頂官網連結、開啟社群貼文分頁",
      "盤點並停更低效區域子頻道 (如 USA 992 訂閱)，集中導流回全球與台灣主號",
      "挑選過去半年 5 支長片重做高對比縮圖與好奇心標題進行 A/B 測試",
      "完成品牌原創歌曲雙版本剪輯（完整版＋3 支 15–30 秒副歌卡點 Shorts）",
    ],
  },
  {
    phase: "第 31–60 天：四大欄目與歌曲首發試播",
    tasks: [
      "上線王牌首發：大甲碳纖工廠揭秘長片（雙語字幕＋全球音軌測試）",
      "發佈「我的選擇・我的色彩」客製化塗裝開箱長片與 Shorts 連發",
      "重拍 2 支台灣高搜尋量長青教學片（變速觀念／新手挑尺寸）",
      "推出 1 支女性友好入門實測片（穿搭＋輕量客製車／電輔車）",
    ],
  },
  {
    phase: "第 61–90 天：跨界聯名放大與數據汰換",
    tasks: [
      "啟動至少 2 次外部跨界創作者 YouTube Collab 聯名挑戰企劃",
      "將品牌原創歌曲上架 Shorts / Reels 音效庫，發起 #我的色彩我決定 UGC 挑戰",
      "串聯台灣門市客製車展示區 QR Code 導流觀看開箱與預約試乘",
      "依前 60 天 CTR (<4%) 與留存率 (<35%) 淘汰弱題型，預算集中前兩大欄目",
    ],
  },
];

function esc(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildHtml() {
  return `
    <!-- Section 1: Overview & Hero KPI -->
    <section class="section yt-section" id="yt-overview-anchor">
      <div class="section-header sales-header-row">
        <div>
          <div class="section-kicker">YOUTUBE COMPETITOR INTELLIGENCE · 競品頻道拆解 × GIANT 雙軌改版提案</div>
          <h2 class="section-title">YouTube 頻道競品分析與 Giant 年輕化改版策略</h2>
          <p class="section-desc">
            對照 Specialized、Canyon、Trek、Amflow、Giant 全球 (@RideGiantBicycles) 與 Giant 台灣 (@giantcyclingworld) 六頻道實測數據，拆解流量落差根因，並整合品牌原創歌曲、客製化塗裝開箱、跨界挑戰與女性破圈執行藍圖。
          </p>
        </div>
        <div class="yt-header-actions">
          <span class="sales-meta-pill">核對基準：2026-12-15</span>
          <a class="btn btn-accent" href="https://youtu.be/sSwEWTomxzI?si=wWZBVBTSMVbKzdEL" target="_blank" rel="noopener noreferrer">
            ▶ 品牌原創歌曲原型
          </a>
        </div>
      </div>

      <div class="yt-kpi-grid">
        <div class="yt-kpi-card">
          <div class="yt-kpi-label">Giant 全球 (@RideGiantBicycles)</div>
          <div class="yt-kpi-val">8.87 萬訂閱</div>
          <div class="yt-kpi-note is-danger">17 年累積仍落後 2 年新牌 Amflow (10 萬)</div>
        </div>
        <div class="yt-kpi-card">
          <div class="yt-kpi-label">Giant 台灣 (@giantcyclingworld)</div>
          <div class="yt-kpi-val">1.55 萬訂閱</div>
          <div class="yt-kpi-note is-warn">近一年新片多在 184–1,400 次觀看</div>
        </div>
        <div class="yt-kpi-card">
          <div class="yt-kpi-label">標竿差距 (Canyon / Specialized)</div>
          <div class="yt-kpi-val">37.8–38.1 萬</div>
          <div class="yt-kpi-note">約為 Giant 全球主頻道的 4.3 倍</div>
        </div>
        <div class="yt-kpi-card">
          <div class="yt-kpi-label">最大未開發王牌</div>
          <div class="yt-kpi-val">1972 製造＋色彩自訂</div>
          <div class="yt-kpi-note is-ok">碳纖工廠揭秘 × 年輕原創歌曲破圈</div>
        </div>
      </div>

      <!-- Core Findings -->
      <div class="sales-card yt-card">
        <div class="sales-card-head">
          <div>
            <h3>核心結論：為何六頻道表現差距如此巨大？</h3>
            <p class="yt-sub">資料來源：Market_ANAYLSIS 熱門頁截圖與各頻道 2026 年 12 月即時頁面</p>
          </div>
        </div>
        <div class="yt-three-col">
          <div class="yt-box">
            <div class="yt-box-title">1. 定位差異：媒體平台 vs. 檔案櫃</div>
            <p>Canyon、Trek、Specialized 把 YouTube 當作紀錄片與品牌媒體發行；Amflow 當作新品發表與數位說明書；Giant 台灣淪為活動花絮與門市公告，全球頻道則缺乏吸睛包裝。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">2. 集團流量極度碎片化</div>
            <p>Giant 同時養 @RideGiantBicycles (8.87 萬)、@giantcyclingworld (1.55 萬)、@GiantBicyclesUSA (992)、@GiantRetailAcademy (1.1 千) 等數十小號，互相分散演算法權重。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">3. 爆款動能與時間斷層</div>
            <p>Canyon 近 2 週仍有 182 萬爆款，Trek 近 10 個月產出 2 支百萬紀錄片；Giant 台灣熱門前六全停在 8 至 13 年前，Giant 全球 35 分鐘長片僅 6 千至 1.2 萬觀看。</p>
          </div>
        </div>
      </div>

      <!-- Interactive Bar Chart -->
      <div class="sales-card yt-card">
        <div class="sales-card-head yt-head-wrap">
          <div>
            <h3>六頻道關鍵指標視覺化比較</h3>
            <p class="yt-sub">點選右側按鈕即時切換比較指標</p>
          </div>
          <div class="yt-btn-group" data-yt="metric-btns">
            <button type="button" class="yt-pill-btn active" data-metric="subs">訂閱數 (萬)</button>
            <button type="button" class="yt-pill-btn" data-metric="topViews">最高單支觀看 (萬)</button>
            <button type="button" class="yt-pill-btn" data-metric="videos">總影片數 (支)</button>
          </div>
        </div>
        <div class="yt-bars" data-yt="bar-chart"></div>
      </div>

      <!-- Full Comparison Table -->
      <div class="sales-card yt-card">
        <div class="sales-card-head">
          <h3>六頻道完整數據總表</h3>
        </div>
        <div class="yt-table-wrap">
          <table class="yt-table">
            <thead>
              <tr>
                <th>頻道名稱 / Handle</th>
                <th>語系與層級</th>
                <th class="num">訂閱數</th>
                <th class="num">影片數</th>
                <th class="num">熱門 Top 1</th>
                <th>近一年長片實測表現</th>
              </tr>
            </thead>
            <tbody>
              ${CHANNEL_DATA.map(
                (c) => `
                <tr class="${c.highlight ? "yt-row-" + c.highlight : ""}">
                  <td>
                    <div class="yt-td-main">${esc(c.name)}</div>
                    <div class="yt-td-sub">${esc(c.handle)}</div>
                  </td>
                  <td>${esc(c.scope)}</td>
                  <td class="num yt-mono">${esc(c.subsText)}</td>
                  <td class="num yt-mono">${c.videos.toLocaleString()}</td>
                  <td class="num yt-mono">${esc(c.topText)}</td>
                  <td>${esc(c.recent)}</td>
                </tr>`
              ).join("")}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- Section 2: SEO, Architecture, Cadence & Demographics -->
    <section class="section yt-section" id="yt-diagnosis-anchor">
      <div class="section-header">
        <div class="section-kicker">DEEP DIAGNOSIS · 五大維度深度診斷</div>
        <h2 class="section-title">SEO、架構、更新週期與受眾畫像</h2>
      </div>

      <div class="yt-two-col">
        <div class="sales-card yt-card">
          <h3>1. SEO 與流量獲取機制</h3>
          <ul class="yt-list">
            <li><strong>Canyon (推薦演算法＋跨界名人)：</strong>綁定 Fabio Wibmer、F1 車手 Valtteri Bottas、NBA 球星 LeBron James，並善用 YouTube Collab 聯名導流至 Service Hub 與零組件大廠。</li>
            <li><strong>Trek (長青搜尋＋好奇心標題)：</strong>How To: Shift a Road Bike (131 萬) 長期收割全球新手搜尋；近期導入選手換車挑戰等娛樂標題 (45.8 萬)。</li>
            <li><strong>Specialized (名人 Podcast 長尾)：</strong>主頻道大量經營 40–58 分鐘深度訪談，鞏固硬核老粉，但破圈效率下降。</li>
            <li><strong>Amflow (規格型 SEO＋DJI 聯名)：</strong>與 Avinox eBike 聯名承接科技紅利，但缺少故事鉤子，天花板停在新品期。</li>
            <li><strong>Giant 全球與台灣 (內部歸檔式命名)：</strong>台灣充斥【活動形象】LCC、DCF 等陌生縮寫；全球把 4,000 公里跨澳紀錄寫成 Perth to Sydney FKT，放棄好奇心點擊。</li>
          </ul>
        </div>

        <div class="sales-card yt-card">
          <h3>2. 頻道架構與更新週期</h3>
          <div class="yt-stack">
            <div class="yt-box">
              <div class="yt-box-title">Canyon / Trek：最健康的長片結構</div>
              <p>每月穩定 2–5 支長片，主力片長 5–26 分鐘，並設「節目」或「Service Hub」分流，兼顧觀看時長與點擊率。</p>
            </div>
            <div class="yt-box">
              <div class="yt-box-title">Amflow：波段爆量連發的雙面刃</div>
              <p>新品期 3 週密集上 8 支片，甚至同日連發低觀看說明書，雖墊高總量 (573 支)，但容易稀釋頻道 CTR。</p>
            </div>
            <div class="yt-box">
              <div class="yt-box-title">Giant 全球與台灣：門面與節奏失衡</div>
              <p>全球頻道無社群貼文分頁、簡介有拼字漏字、官網連結未置頂；台灣頻道曾單次批量傾倒 10 支 30 秒橫式短片，缺乏 8 分鐘以上深度長片。</p>
            </div>
          </div>
        </div>
      </div>

      <div class="sales-card yt-card">
        <div class="sales-card-head">
          <div>
            <h3>3. 觀看年齡、性別與區域分析</h3>
            <p class="yt-sub">
              數據邊界聲明：YouTube 不公開個別頻道後台精確人口比例。以下結合 DataReportal 2026 年 10 月 Google 廣告基準（全站男 51.8% / 女 48.2%，主力 25–44 歲）、單車產業研究與各頻道題材結構推估。
            </p>
          </div>
        </div>
        <div class="yt-three-col">
          <div class="yt-box">
            <div class="yt-box-title">Canyon</div>
            <p>區域：歐洲 (德/英/荷) ＋ 北美，跨界外溢至亞太。<br/>受眾：18–34 歲年輕男性占比最高，跨界挑戰吸引泛運動受眾。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">Specialized</div>
            <p>區域：北美 ＋ 西歐公路強國 ＋ 澳洲。<br/>受眾：25–44 歲核心男性為主，Podcast 策略使受眾往 35–54 歲集中。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">Trek</div>
            <p>區域：美國本土權重最高 ＋ 全球英語區。<br/>受眾：光譜最廣；教學與通勤電輔觸及 25–54 歲男女，賽事鎖定 18–44 歲男性。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">Amflow</div>
            <p>區域：歐洲高階 eMTB 強國 (德/英/奧) ＋ 北美。<br/>受眾：30–50 歲高消費科技男性為主，正以 UE 通勤車試探都市男女。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">Giant 全球 (@RideGiantBicycles)</div>
            <p>區域：北美、澳洲、歐洲分散，未整合亞洲母語流量。<br/>受眾：30–50 歲硬核越野與公路男性偏高，年輕世代與女性觸及弱。</p>
          </div>
          <div class="yt-box yt-box-warn">
            <div class="yt-box-title">Giant 台灣 (@giantcyclingworld)</div>
            <p>區域：高度集中台灣本地 (推估 85%+)，少數港澳華人。<br/>受眾：偏 35–55+ 歲在地熟齡與男性車友，18–29 歲與女性滲透度不足。</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 3: Dual Channel Revamp & Title Surgery -->
    <section class="section yt-section" id="yt-strategy-anchor">
      <div class="section-header">
        <div class="section-kicker">REVAMP ARCHITECTURE · 雙軌定位與四大欄目</div>
        <h2 class="section-title">Giant 全球與台灣頻道改版藍圖</h2>
      </div>

      <div class="yt-two-col">
        <div class="sales-card yt-card">
          <div class="yt-tag">全球主戰場</div>
          <h3>Giant 全球 (@RideGiantBicycles)</h3>
          <p class="yt-body">
            定位為「全球單車製造權威與文化媒體」。集中集團最高預算的紀錄片、大甲碳纖工廠揭秘與夢幻組車，全面開啟 YouTube 多語系音軌（英/中/日/德/西），並逐步整併低效區域小號，把演算法權重收攏回單一母艦。
          </p>
          <div class="yt-meta-line">節奏：每週 1 支 10–20 分鐘主力長片 ＋ 每週 3–4 支 Shorts</div>
        </div>

        <div class="sales-card yt-card">
          <div class="yt-tag">台灣轉換引擎</div>
          <h3>Giant 台灣 (@giantcyclingworld)</h3>
          <p class="yt-body">
            定位為「台灣車友的決策、風格與實戰服務中心」。停止上傳 1 分鐘活動流水帳與零碎 30 秒橫式片，改攻高搜尋量入門教學、本土路線對比實測、客製塗裝風格開箱，並導流至門市試乘與動態 Fitting。
          </p>
          <div class="yt-meta-line">節奏：每兩週 1 支 8–12 分鐘深度長片 ＋ 每週 2–3 支直式 Shorts</div>
        </div>
      </div>

      <div class="sales-card yt-card">
        <h3>四大固定內容欄目（打出競品抄不走的王牌）</h3>
        <div class="yt-four-col">
          <div class="yt-box">
            <div class="yt-box-title">01 工廠與黑科技揭秘</div>
            <p>Giant 創立於 1972 年且擁有全球最強碳纖垂直工廠。把鏡頭帶進大甲工廠與風洞實驗室，直球拆解 Propel / TCR 製程，對標 Trek 105 萬紀錄片。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">02 夢幻組車與客製色彩</div>
            <p>對標 Canyon 201 萬 Dream Bike Build。用 12–18 分鐘 ASMR 組車＋技師老實說，並結合台灣客製化塗裝開箱打造高顏值爆款。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">03 長青搜尋教學庫</div>
            <p>對標 Trek 131 萬變速教學。重拍 5–8 分鐘高畫質痛點教學：變速觀念、無內胎補胎、上卡脫卡、電輔車保養、新手挑尺寸。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">04 跨界運動與路線挑戰</div>
            <p>找跑步、街舞、戶外、潮流創作者跨界挑戰武嶺或城市夜騎，或做「3 萬 vs 30 萬爬坡實測」，製造強懸念與討論度。</p>
          </div>
        </div>
      </div>

      <div class="sales-card yt-card">
        <div class="sales-card-head yt-head-wrap">
          <div>
            <h3>互動示範：標題與點擊率 (CTR) 手術</h3>
            <p class="yt-sub">切換檢視「原版內部歸檔命名」與「改版高點擊標題」</p>
          </div>
          <button type="button" class="btn btn-accent" data-yt="toggle-surgery">
            目前顯示：對照模式 (切換僅看改版)
          </button>
        </div>
        <div class="yt-stack" data-yt="surgery-list"></div>
      </div>
    </section>

    <!-- Section 4: Brand Song & Youth / Female Campaign -->
    <section class="section yt-section" id="yt-song-anchor">
      <div class="section-header">
        <div class="section-kicker">BRAND SONG CAMPAIGN · 年輕族群 × 客製色彩 × 女性破圈</div>
        <h2 class="section-title">「我的選擇・我的色彩」品牌原創歌曲整合企劃</h2>
      </div>

      <div class="yt-alert-warn">
        <div>
          <strong>影片連結讀取說明（誠實標註）：</strong>
          您提供的原型影片（youtu.be/sSwEWTomxzI）目前因隱私權設定（不公開或尚未索引）無法由系統直接讀取音訊與歌詞，因此以下不臆測旋律細節，而是直接針對您設定的核心方向——推動年輕族群做自己的選擇與色彩、客製化塗裝開箱、跨界運動挑戰、降低專業門檻與老派感、拓展女性——規劃完整發行打法。
        </div>
        <a class="btn" href="https://youtu.be/sSwEWTomxzI?si=wWZBVBTSMVbKzdEL" target="_blank" rel="noopener noreferrer">開啟原影片 ↗</a>
      </div>

      <div class="sales-card yt-card">
        <h3>為什麼「品牌歌曲 × 自己的色彩」切中 Giant 最大痛點？</h3>
        <div class="yt-three-col">
          <div class="yt-box">
            <div class="yt-box-title">打破「老派／規格廠」刻板印象</div>
            <p>Giant 長年被年輕人視為「爸爸騎的牌子」或高 CP 值代工廠。用原創歌曲傳達做自己的選擇與色彩，把品牌心智從冰冷參數轉譯為自我表達的載體。</p>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">消除女性與新手的專業門檻焦慮</div>
            <p>新手與女性對瓦數與風洞無感，但對配色美學、穿搭協調與騎乘氛圍極度有感。從色彩切入自然接軌 Liv 客製塗裝與都會電輔車。</p>
          </div>
          <div class="yt-box yt-box-warn">
            <div class="yt-box-title">關鍵避坑：不要只當企業形象 MV 發</div>
            <p>純品牌歌若只發一支 3 分鐘 MV，自然流量常低於 5 千。必須拆成全頻道聽覺資產，成為開箱、跨界挑戰與 Shorts 的統一 BGM。</p>
          </div>
        </div>
      </div>

      <div class="sales-card yt-card">
        <h3>歌曲破圈落地四部曲</h3>
        <div class="yt-two-col">
          <div class="yt-box">
            <div class="yt-box-title">企劃 A：客製化塗裝開箱 × 副歌卡點 (Shorts ＋ 長片)</div>
            <p>把最洗腦的 15 秒副歌做成固定轉場：前半段拍素人／女性在平板挑客製色盤，副歌重拍落下切進大甲噴漆特寫 → 實車開箱 → 搭配潮流穿搭上路。</p>
            <div class="yt-example">範例標題：「把喜歡的顏色噴上車架！從選色到開箱，打造全世界唯一一台客製車」</div>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">企劃 B：跨界運動挑戰 × 歌曲當主題曲 (10–15 分鐘長片)</div>
            <p>邀請街舞、滑板、馬拉松、攀岩或運動系 KOL，各自挑選代表性格的車色，完成「不比速度、比風格」的城市探索或海岸線 50K 初體驗。</p>
            <div class="yt-example">範例標題：「從沒騎過公路車的街舞老師，挑戰人生第一次 50 公里！選對顏色就能騎完？」</div>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">企劃 C：女性友好破圈系列 Her Color, Her Ride</div>
            <p>直擊女性四大顧慮（車重扛不動、穿車衣害羞、怕粗腿、怕爬坡），結合客製色 Liv 與輕量電輔車，用輕鬆生活 Vlog 搭配品牌歌曲展現自由騎乘態度。</p>
            <div class="yt-example">範例標題：「不穿緊身車衣也能帥氣騎車？3 套女生週末單車穿搭＋輕量客製車實測」</div>
          </div>
          <div class="yt-box">
            <div class="yt-box-title">企劃 D：UGC 聲音共創與門市線下串聯</div>
            <p>歌曲上架 Shorts / Reels 音效庫，發起 #我的色彩我決定 30 秒卡點挑戰；門市客製展示區放 QR Code 掃碼聽歌看開箱，說明欄導流客製模擬器與試乘。</p>
            <div class="yt-example">轉換目標：客製塗裝模擬器點擊數 ＋ 週末新手試乘預約數</div>
          </div>
        </div>
      </div>

      <div class="sales-card yt-card">
        <h3>歌曲影片發佈前 5 項實戰檢核</h3>
        <div class="yt-five-col">
          <div class="yt-box"><div class="yt-box-title">01 前 3 秒進畫面</div><p>不放長片頭 Logo，直接進高彩度噴漆或騎士眼神特寫。</p></div>
          <div class="yt-box"><div class="yt-box-title">02 雙版本拆發</div><p>完整版放長片附歌詞字幕，同步切 3 支 15–30 秒副歌 Shorts。</p></div>
          <div class="yt-box"><div class="yt-box-title">03 去企業口號化</div><p>少講品牌歷史，聚焦選擇、色彩、自由、出發等年輕態度詞。</p></div>
          <div class="yt-box"><div class="yt-box-title">04 中英雙語字幕</div><p>讓全球頻道 @RideGiantBicycles 也能轉發 Shorts 測試海外反應。</p></div>
          <div class="yt-box"><div class="yt-box-title">05 置頂留言互動</div><p>置頂提問「如果要客製一台車，你會選什麼顏色？」拉高留言率。</p></div>
        </div>
      </div>
    </section>

    <!-- Section 5: 90-Day Roadmap & KPI -->
    <section class="section yt-section" id="yt-roadmap-anchor">
      <div class="section-header sales-header-row">
        <div>
          <div class="section-kicker">EXECUTION ROADMAP · 90 天落地檢核與 KPI</div>
          <h2 class="section-title">90 天改版執行清單與驗收指標</h2>
        </div>
        <div class="sales-meta-pill" data-yt="progress-readout">已完成 0 / 12 項 (0%)</div>
      </div>

      <div class="yt-progress-track">
        <div class="yt-progress-fill" data-yt="progress-bar" style="width:0%"></div>
      </div>

      <div class="yt-three-col" data-yt="roadmap-grid"></div>

      <div class="sales-card yt-card">
        <h3>雙軌追蹤 KPI 與驗收標準</h3>
        <div class="yt-table-wrap">
          <table class="yt-table">
            <thead>
              <tr>
                <th>指標項目</th>
                <th>Giant 台灣目標</th>
                <th>Giant 全球目標</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="yt-td-main">90 天新長片平均觀看</td>
                <td>從 300–500 提升至 5,000+</td>
                <td>從 5 千–1.5 萬拉升至 5 萬+</td>
              </tr>
              <tr>
                <td class="yt-td-main">半年爆款與訂閱目標</td>
                <td>產出 2–3 支破 3 萬長青／客製片，訂閱破 2.5 萬</td>
                <td>訂閱突破 15 萬 (超越 Amflow)，年產 3 支 50 萬+ 片</td>
              </tr>
              <tr>
                <td class="yt-td-main">內容健康度門檻</td>
                <td>首週 CTR ≥ 5%，平均觀看比率 ≥ 40%</td>
                <td>首週 CTR ≥ 4.5%，平均觀看比率 ≥ 38%</td>
              </tr>
              <tr>
                <td class="yt-td-main">受眾結構與轉換</td>
                <td>18–34 歲與女性觀看提升；追蹤客製模擬器與 Fitting 點擊</td>
                <td>多語系音軌帶來非英語區觀看占比 ≥ 35%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}

function renderChart() {
  const chartEl = mountEl?.querySelector('[data-yt="bar-chart"]');
  if (!chartEl) return;
  const meta = METRIC_META[activeMetric];
  const sorted = [...CHANNEL_DATA].sort((a, b) => b[activeMetric] - a[activeMetric]);

  chartEl.innerHTML = sorted
    .map((ch) => {
      const val = ch[activeMetric];
      const isGlobalTop = activeMetric === "topViews" && ch.handle === "@RideGiantBicycles";
      const pct = isGlobalTop ? 6 : Math.max(2, Math.round((val / meta.max) * 100));
      const labelText = isGlobalTop
        ? "總觀看 3,622 萬 (近年單支多 ≤ 2.5 萬)"
        : `${val.toLocaleString()} ${meta.unit}`;
      return `
        <div class="yt-bar-row">
          <div class="yt-bar-meta">
            <span class="yt-bar-name">${esc(ch.name)}</span>
            <span class="yt-bar-val yt-mono">${esc(labelText)}</span>
          </div>
          <div class="yt-bar-track">
            <div class="yt-bar-fill" style="width:${pct}%;background:${ch.color};"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderSurgery() {
  const listEl = mountEl?.querySelector('[data-yt="surgery-list"]');
  const btnEl = mountEl?.querySelector('[data-yt="toggle-surgery"]');
  if (!listEl || !btnEl) return;

  btnEl.textContent = afterOnly
    ? "目前顯示：僅看改版標題 (切換回對照模式)"
    : "目前顯示：對照模式 (切換僅看改版)";

  listEl.innerHTML = SURGERY_CASES.map(
    (item) => `
    <div class="yt-surgery-item">
      <div class="yt-surgery-head">
        <span class="yt-tag">${esc(item.channel)}</span>
        <span class="yt-sub">${esc(item.why)}</span>
      </div>
      ${
        afterOnly
          ? ""
          : `<div class="yt-surgery-before">
              <span>原版：${esc(item.before)}</span>
              <span class="yt-mono is-danger">${esc(item.beforeStat)}</span>
            </div>`
      }
      <div class="yt-surgery-after">改版：${esc(item.after)}</div>
    </div>`
  ).join("");
}

function renderRoadmap() {
  const gridEl = mountEl?.querySelector('[data-yt="roadmap-grid"]');
  if (!gridEl) return;
  let idx = 0;
  gridEl.innerHTML = ROADMAP_PHASES.map(
    (p) => `
    <div class="sales-card yt-card">
      <h3 class="yt-phase-title">${esc(p.phase)}</h3>
      <div class="yt-check-list">
        ${p.tasks
          .map((t) => {
            const id = `yt-task-${idx++}`;
            return `
              <label class="yt-check-item" for="${id}">
                <input type="checkbox" id="${id}" class="yt-roadmap-check" />
                <span>${esc(t)}</span>
              </label>`;
          })
          .join("")}
      </div>
    </div>`
  ).join("");

  const updateProgress = () => {
    const checks = mountEl.querySelectorAll(".yt-roadmap-check");
    const done = [...checks].filter((c) => c.checked).length;
    const total = checks.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const readout = mountEl.querySelector('[data-yt="progress-readout"]');
    const bar = mountEl.querySelector('[data-yt="progress-bar"]');
    if (readout) readout.textContent = `已完成 ${done} / ${total} 項 (${pct}%)`;
    if (bar) bar.style.width = `${pct}%`;
  };

  gridEl.querySelectorAll(".yt-roadmap-check").forEach((el) => {
    el.addEventListener("change", updateProgress);
  });
}

export async function mountYoutubeAnalysisDashboard(rootEl) {
  if (!rootEl) return;
  mountEl = rootEl;
  if (initialized) return;

  rootEl.innerHTML = buildHtml();

  rootEl.querySelectorAll('[data-yt="metric-btns"] .yt-pill-btn').forEach((btn) => {
    btn.addEventListener("click", () => {
      activeMetric = btn.dataset.metric;
      rootEl.querySelectorAll('[data-yt="metric-btns"] .yt-pill-btn').forEach((b) => {
        b.classList.toggle("active", b === btn);
      });
      renderChart();
    });
  });

  const toggleBtn = rootEl.querySelector('[data-yt="toggle-surgery"]');
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      afterOnly = !afterOnly;
      renderSurgery();
    });
  }

  renderChart();
  renderSurgery();
  renderRoadmap();
  initialized = true;
}
