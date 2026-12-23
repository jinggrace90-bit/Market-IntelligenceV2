# Market Intelligence — 架构说明

> 本文是重构的唯一依据。与旧代码冲突时，以本文为准。
> 最后更新：2026-10-05

## 0. 约束（不可违反）

- **全免费**：不引入任何付费服务或付费计划。
- **个人、非商业**用途（Vercel Hobby、Eulerpool Free 都要求非商业）。
- **用户请求路径上不调用任何第三方 API**：页面只读数据库或已缓存的 API 响应。冷启动慢的根源就是"函数冷启动 → 数据库唤醒 → 第三方 API"三段延迟叠在一起。
- 每个展示出来的数值都必须带 `source` 和 `as_of`（数据时间），并在 UI 上可见。

## 1. 平台

| 层 | 选择 | 说明 |
|---|---|---|
| 前端 + API 路由 | **Vercel Hobby**（Next.js App Router） | 所有 API key 放在 Vercel 环境变量，只在服务端读取 |
| 数据库 | **Supabase Postgres（Free）** | 计算常驻、不会像 Neon Free 那样 5 分钟后暂停。定时任务持续写入，所以不会触发"一周无活动则暂停" |
| 定时任务 | **Supabase `pg_cron` + `pg_net`** | 按计划调用 Vercel 上的 `/api/cron/*` 路由。Vercel Hobby 的 cron 每天只能跑一次，所以不能用它来跑高频任务 |
| ~~Render~~ | **移除** | Render 免费服务 15 分钟无流量就休眠，唤醒约 1 分钟。如果它只是用来存放 key 或代理请求，那它很可能就是冷启动的主要来源。key 全部迁到 Vercel 环境变量 |
| ~~Neon~~ | **迁到 Supabase** | Neon Free 闲置 5 分钟就暂停计算，而且免费版不能关闭 |
| ~~AllTick~~ | **暂不使用** | 免费版 HTTP 接口每 10 秒 1 次、每天 1000 次、每次最多 5 个品种，撑不起仪表盘。以后如果付费，再加常驻 WebSocket 服务 |

## 2. 数据源

| 数据 | 主来源 | 刷新 | 失败时的退路 |
|---|---|---|---|
| 15 个品种报价 | **Yahoo Finance**（`yahoo-finance2`，一次批量请求） | 请求触发，CDN 缓存 15 秒 | `quotes_latest` 表中最后一次的值，标注"stale" |
| 图表 K 线 | Yahoo `chart` | 按周期缓存（见 §5） | `candles` 表 |
| US10Y / VIX 日线历史 | Yahoo `^TNX` / `^VIX` | 同上 | **Eulerpool**：`government_treasury_yields`（字段 `y10`）、`market_cboe_indices`（VIX） |
| 个股基本面、业绩日历 | Eulerpool Free | 每天 1 次 | 无 |
| 经济日历 | ForexFactory 镜像（事件、预测、前值）+ MQL5 / Tradays（实际值） | 每小时 | 上次成功的数据 |
| 股市情绪 | CNN Fear & Greed（非官方 JSON，需要浏览器 UA 请求头） | 每小时 | 上次成功的值 + 时间 |
| 加密情绪 | alternative.me（**这是 Crypto F&G**，只在查看 BTC/ETH 时显示，并标注 "Crypto"） | 每小时 | 上次成功的值 |
| 新闻 | **RSS**（美联储、欧洲央行、日本央行、美国经济分析局官方，CNBC、FT、MarketWatch、Investing.com）。NewsAPI 免费版禁止用于生产环境，**不用** | 每 10 分钟 | 无 |
| AI 新闻 / 宏观分析 | Groq | **用户点击 “Analyze with AI” 才对那一条跑一次**，结果存库并共享 | 提示稍后再试，不显示 AI 标签 |

已实测（2026-10-05）：Eulerpool Free 返回 US10Y 5.28%（日期 2026-10-02）、VIX 收盘 16.39（日期 2026-10-01）。这说明 Eulerpool 免费版只有**日收盘**数据，而且 VIX 可能比 10Y 晚一天。所以它只能当历史或退路数据源，不能用于盘中。

### Yahoo 代码映射

| 显示 | Yahoo 代码 | 备注 |
|---|---|---|
| S&P 500 | `^GSPC` | |
| NASDAQ Composite | `^IXIC` | |
| Dow Jones | `^DJI` | |
| Russell 2000 | `^RUT` | |
| VIX | `^VIX` | |
| US 10Y Yield | `^TNX` | 首次运行时与 Eulerpool `y10` 对比；如果相差约 10 倍，就除以 10 |
| US 5Y Yield | `^FVX` | 同上 |
| US 13W Yield | `^IRX` | 同上 |
| US Dollar Index | `DX-Y.NYB` | |
| Gold | `GC=F` | 期货，UI 标注 "Futures"，约 10 分钟延迟 |
| Silver | `SI=F` | 同上 |
| Crude Oil WTI | `CL=F` | 同上 |
| Brent | `BZ=F` | 同上 |
| Bitcoin | `BTC-USD` | |
| Ethereum | `ETH-USD` | |

### 板块表现（Sector performance）

不接新的 API。用 11 只 SPDR 行业 ETF 作为美股 GICS 板块的代理，这是业内通用做法：
`XLK` 科技、`XLC` 通信服务、`XLY` 可选消费、`XLP` 必需消费、`XLE` 能源、`XLF` 金融、`XLV` 医疗保健、`XLI` 工业、`XLB` 原材料、`XLRE` 房地产、`XLU` 公用事业。

- **1D 涨跌**：把这 11 个代码加进现有的 Yahoo 批量报价请求里，一次请求共 26 个代码。
- **其他周期（5D、1M、6M、YTD、1Y、5Y、All）**：每日定时任务拉取这些 ETF 的日线，写入 `candles` 表，再在服务端计算区间涨跌幅。
- **显示规则**：
  - 查看美股指数（SPX、NDX、DJI、RUT）或 VIX 时显示。
  - 查看美股个股时同样显示，并高亮该股票所属的板块，映射关系存在 `symbol_sector` 表或常量里。
  - 查看利率、外汇、商品、加密货币时不显示。
  - 港股 v1 只显示"暂不支持"的提示。
- **呈现方式**：放在主图下方。用排序后的**横向**发散条形图，零轴在中间，并画一条虚线标出参考指数的涨跌幅。周期跟随主图的周期切换。点击某个板块，主图就切换到对应的 ETF。

### 市场内部结构（Market internals）

这张卡片和板块卡片并排显示：主列宽度 ≥ 980px 时左右排列，比例 1.45 : 1；更窄时上下排列。显示条件和板块卡片相同。

需要再加 3 个代码到 Yahoo 批量请求中，加上之后一次请求共 29 个代码：`SPY`、`RSP`、`IWM`。

| 指标 | 计算方式 | 正值的含义 / 负值的含义 |
|---|---|---|
| 等权 vs 市值加权 | RSP 区间涨跌% − SPY 区间涨跌% | 普涨 / 由少数巨头带动 |
| 小盘 vs 大盘 | IWM − SPY | 风险偏好上升 / 资金偏好大型股和优质股 |
| 周期 vs 防御 | XLY − XLP | 资金转向进攻 / 资金转向防御 |
| 跑赢大盘的板块数 | 11 个板块中涨幅大于参考指数的数量 | ≥7 个算"普遍走强"；≤4 个算"领涨面窄" |

- 价差单位是百分点（pts）。价差的绝对值小于 0.1 时显示"In line"（与大盘一致）。
- 完整的市场宽度数据（涨跌家数、站上均线的比例）需要每天拉取 500 只成分股，在免费方案下 Yahoo 很可能会限流，所以 **v1 不做**。

## 3. 数据流

```
浏览器
 ├─ 页面（RSC / ISR，revalidate 60s）──读──► Supabase
 ├─ 每 15s 轮询 /api/quote?symbols=…  ──► Vercel 函数 ──► Yahoo
 │      响应头：Cache-Control: s-maxage=15, stale-while-revalidate=60
 │      用 waitUntil() 异步 upsert quotes_latest（不阻塞响应）
 └─ /api/chart?symbol&range ──► 先读 candles，没有或过期再调 Yahoo 并回写

/api/analyze（POST，用户点击触发，限流 8/分钟、300/天）──► Groq ──► 写 news.ai_*

Supabase pg_cron ──pg_net POST（带 CRON_SECRET）──► Vercel /api/cron/*
 ├─ news         */10 * * * *   RSS → news 表（不再自动调用 Groq）
 ├─ sentiment    5 * * * *      CNN F&G + alternative.me → sentiment 表
 ├─ quotes       */5 * * * *    Yahoo 批量 → quotes_latest（给页面首屏用）
 ├─ calendar     35 * * * *     经济日历 + 实际值 → econ_events
 └─ daily        30 22 * * *    UTC：Eulerpool 基本面/业绩日历、日线历史 → 各表
```

浏览器标签页在后台时（`document.visibilityState !== 'visible'`）停止轮询。

## 4. 数据库表（Supabase）

```sql
create table quotes_latest (
  symbol text primary key,          -- 内部代码，如 'US10Y'
  yahoo_symbol text not null,
  price numeric not null,
  change numeric, change_pct numeric, prev_close numeric,
  day_low numeric, day_high numeric,
  source text not null, as_of timestamptz not null, fetched_at timestamptz not null default now()
);

create table candles (
  symbol text, interval text,       -- '5m','1h','1d','1wk'
  ts timestamptz,
  o numeric, h numeric, l numeric, c numeric, v numeric,
  source text not null,
  primary key (symbol, interval, ts)
);

create table news (
  id bigserial primary key,
  url text unique not null,
  title text not null, summary text, source text not null,
  published_at timestamptz not null,
  tickers text[], region text,
  ai_tone text, ai_impact text, ai_summary text, analyzed_at timestamptz
);

create table sentiment (
  kind text primary key,            -- 'cnn_fg' | 'crypto_fg'
  value int not null, label text not null,
  source text not null, as_of timestamptz not null, fetched_at timestamptz not null default now()
);

create table econ_events (
  id text primary key,              -- 来源 id 或 hash(date+country+name)
  ts timestamptz not null, country text not null, name text not null,
  impact smallint not null,         -- 1 低 2 中 3 高
  actual text, forecast text, prior text, source text not null
);

create table earnings_events (
  symbol text, report_date date, eps_est numeric, eps_actual numeric,
  rev_est numeric, rev_actual numeric, source text not null,
  primary key (symbol, report_date)
);
```

Watchlist 的"搜索后添加"：v1 存在浏览器的 `localStorage` 里。默认 15 个品种写死在代码常量中。

账户与提醒（2026-12-21 新增，见 §9）：`app_users`、`alerts` 两张表，定义在 `supabase/accounts.sql`。

## 5. API 路由

| 路由 | 用途 | 缓存 |
|---|---|---|
| `GET /api/quote?symbols=` | 批量最新价 | `s-maxage=15, swr=60` |
| `GET /api/chart?symbol=&range=` | K 线 | 1D: 60s；5D/1M: 10 分钟；6M 及以上: 6 小时 |
| `GET /api/search?q=` | Yahoo 搜索，给 Watchlist 添加品种用 | 1 天 |
| `POST /api/cron/*` | 只接受 `Authorization: Bearer ${CRON_SECRET}` | 不缓存 |

所有第三方调用都封装在 `lib/sources/<provider>.ts` 里，统一要求：5 秒超时、失败时返回 `null` 不抛异常、返回值带 `source` 和 `as_of`。

## 6. 页面布局（对应设计稿 "Market Intelligence Dashboard"）

整体是一行三列：`[主列] [面板 400px，可收起] [工具栏 52px]`。

1. **顶部导航**：Overview · News ｜ 搜索 ｜ 情绪胶囊（VIX + CNN F&G 五段刻度条）
2. **资产摘要**：品种名称、大字号价格（小数部分调暗）、涨跌、前收盘价、当日区间、52 周区间、数据时间和来源
3. **右侧工具栏**：Watchlist · 经济日历 · 价格提醒（提醒 v1 只放占位）
4. **主图**：占视觉面积最大；顶部是周期切换（1D … All），线的颜色跟随所选周期的涨跌

面板行为：
- 面板**不是覆盖层**。打开时它占 400px 宽度，主列宽度变为 `100vw − 52 − 400`；关闭后恢复。宽度变化用约 200ms 的 ease-out 动画。
- 图表用 `ResizeObserver` 重新测量宽度，不能写死像素。
- 面板打开时导航变紧凑：搜索框缩成图标按钮，"Live" 标签隐藏，导航整行 `nowrap` + `overflow:hidden`。
- 再次点击当前图标，或按 Esc，都可以关闭面板。
- **分割条**：面板左边缘有一条可拖动的分割条，中间是 4×44px 的把手，鼠标悬停或拖动时变亮变长。拖动可调整面板宽度。
  - 宽度范围：最小 320px，最大取 `min(760, 视口宽 − 56 − 480)`，保证主列至少留 480px。
  - 每个面板记住自己的宽度，存在 `localStorage` 的 `mi.panelW.v1` 中。
  - 双击分割条恢复成 400px。
  - 键盘操作：聚焦分割条后，← / → 每次调整 24px（按住 Shift 为 80px），Home / End 直接跳到最小 / 最大宽度。分割条使用 `role="separator"` 并带 `aria-valuenow`，读屏软件能读出当前宽度。
  - 拖动时用 `requestAnimationFrame` 节流，并暂时禁止页面文字被选中。
  - 视口窄于 1024px 时，面板变为覆盖层，分割条隐藏。
- **经济日历的自适应行布局**：面板宽度 ≥ 560px 时，每个事件显示为一行（时间 · 国家和重要性 · 事件名 · 实际 / 预测 / 前值）；更窄时改为两行。即将发布的事件在 Actual 栏显示琥珀色倒计时，比如 "28m"。

设计基调：背景 `#0c0d0f`，正文 `#eceef1`，次要文字 `#9aa1ab`，上涨 `#3fcf8e`，下跌 `#f2606b`。字体用 Geist / Geist Mono，数字用 `tabular-nums`。不用紫色，不用装饰性光晕。

## 7. 迁移步骤（按顺序执行，每步验证后再进行下一步）

1. 盘点 Render 上运行的所有东西，把 key 和逻辑迁到 Vercel（环境变量加 `lib/sources`）。**先不删除 Render**。
2. 新建 Supabase 项目，执行 §4 的建表语句；如果 Neon 里有需要保留的数据，导出后导入。
3. 实现 `/api/cron/*`；在 Supabase 中启用 `pg_cron` 和 `pg_net`，按 §3 建立调度。
4. 页面改为只读 Supabase；报价改为调用 `/api/quote`。
5. **测量**：空闲 30 分钟后首次打开首页，记录 TTFB 和 LCP。目标是 TTFB < 800ms。
6. 达标后停用 Render 和 Neon。

## 8. 以后再做（现在不做）

- AllTick 付费版 + 常驻 WebSocket（需要付费主机）
- 跨设备同步 Watchlist（登录已做，Watchlist 仍在浏览器本地）
- 价格提醒的其他渠道（邮件、Web Push）

## 9. 实现与本文的差异（2026-10-08，首版实现时记录）

- **界面**以设计稿 "Dashboard — v2 (post-critique)" 为准：背景 `#0b0c0e`、字体 IBM Plex Sans / Mono + Instrument Serif。§6 里的 `#0c0d0f` 和 Geist 已被它取代；涨跌色 `#3fcf8e` / `#f2606b` 不变。设计稿里的 "Overview · News" 导航被右侧工具栏的 Watchlist / Calendar / News / Alerts 面板取代。
- **`quotes_latest` 多了三列**：`wk52_low`、`wk52_high`、`market_state`（资产摘要要显示 52 周区间和开/收盘状态）。见 `supabase/schema.sql`。
- **经济日历**首版用 ForexFactory 镜像（`nfs.faireconomy.media`，无需 key，已实测）。它只有预测值和前值，**没有实际值**，页面底部已标注。Eulerpool 日历路径文档未公开，待用 `npm run probe:eulerpool` 实测后再接入。
- **`^TNX` 已实测**：Yahoo 返回 5.277，与 Eulerpool `y10` 的 5.28 一致，**不需要除以 10**。
- **板块 / 内部结构**不依赖 `candles` 表：`/api/sectors` 按周期直接取 Yahoo 日线并在服务端算涨跌幅，CDN 缓存（1D 30 秒，5D/1M 10 分钟，其余 6 小时）。
- **图表 K 线**成功后异步写入 `candles`，Yahoo 失败时从 `candles` 读取并标注 "saved copy"。
- **本地开发**未配置 Supabase 时，数据写入 `.data/store.json`（已 gitignore），行为与线上一致。
- **Eulerpool 已实测并接入**（`lib/sources/eulerpool.ts`，`/api/cron/daily`）：base 是 `https://api.eulerpool.com/api/1`（不是 `/v1`），Bearer 头可用。业绩日历 `/calendar/earnings/{date}` → `earnings_events`；`/government/treasury/yields`（`y10` 为字符串）和 `/market/cboe/indices?symbol=VIX` → `candles`（interval 标记为 `eulerpool-1d`，避免与 Yahoo 日线混在一起），仅在 Yahoo 图表失败时作退路。`/calendar/economic-calendar` 只有 FRED 发布名+日期，不含时间/预测，**不用于经济日历**。
- **Groq 默认模型**改为 `openai/gpt-oss-20b`（`llama-3.3-70b-versatile` 已下线）。每轮最多分析 12 条尚无 AI 结果的最新新闻；`reasoning_effort: low` 以适应免费档 8000 TPM。
- **数据库错误不再被吞掉**：`lib/store.ts` 对每个 Supabase 调用检查 `error`，cron 路由返回 `{ok:false,error}`。`SUPABASE_URL` 会被规范化为只保留 origin。
- **业绩日历面板**已实现（右侧工具栏第 3 个图标，快捷键 `E`）：读取 `earnings_events`（未来 14 天），按日期条切换，筛选「营收预期 ≥ $1B / 有预期值 / 我的品种」，可按代码跨日搜索，点击代码即可看图（临时品种不写入自选股）。来源只给报告日，没有盘前/盘后时间，面板底部已标注。
- **Yahoo 的 0 值区间**：日内/52 周低点在换日时段可能返回 0，现按缺失处理，界面显示 `—`。
- 尚未实现：基本面（个股）。
- **AI 分析改为用户主动触发**（2026-10-08）：定时任务只抓 RSS，不再自动调用 Groq。新闻展开后点 “Analyze with AI” 才调用 `/api/analyze`，结果存库、每条只分析一次、所有访客共享；已有结果直接读库不再调用 Groq。接口限流从数据库的 `analyzed_at` 计数（每分钟 8、每天 300），超限返回 429。CLAUDE.md 规则 2、8 已同步修改。
- **图表类型切换**（2026-10-08）：取代 “Data table” 按钮，提供 折线 / 面积 / K 线 三种，选择存在浏览器 `mi.chartType.v1`。K 线需要开高低收，`/api/chart` 的 `points` 改为 `[ts, close, open, high, low]`，`candles` 表也一并保存 o/h/l；备份数据（如 Eulerpool 日线）只有收盘价，此时 K 线自动退回折线并提示。键盘左右键读数仍保留（屏幕阅读器可用）。
- **账户登入 + Telegram 价格提醒**（2026-12-21）：
  - 登录是 **Google OAuth，由我们自己的服务端路由完成**（`/api/auth/google` → Google → `/api/auth/callback`），不用 Supabase Auth，因此不需要 `NEXT_PUBLIC_` 的 anon key（规则 4）。会话是 HMAC 签名的 httpOnly cookie（`mi_session`，30 天，只存用户 id），密钥 `SESSION_SECRET`。写接口另校验 `Origin`。未配置 `GOOGLE_CLIENT_ID/SECRET` + `SESSION_SECRET` 时，页面没有登录按钮，行为与之前完全一致。
  - 登录时对 Google 令牌接口的调用（`lib/sources/google.ts`，5 秒超时，失败返回 `null`）是规则 2 的第二个例外；它只发生在用户点“Sign in”之后。页面本身仍是 ISR，不读 cookie。
  - 提醒：登录后存在 `alerts` 表（每人最多 20 条同时监视；每条只触发一次，触发后留作记录）。未登录仍用浏览器本地存储（页面开着才检查），首次登录时自动导入本地提醒。
  - 检查放在已有的 `/api/cron/quotes`（每 5 分钟）里，复用它刚取到的 Yahoo 报价；用户自己加的品种（不在固定 29 个里）额外批量取一次。因此**通知最多晚 5 分钟**，期货/外汇报价本身还有约 10 分钟延迟，消息里已写明。检查失败不会让报价刷新失败（`alerts` 和 `delivery` 字段单独报告）。触发时先用 `triggered_at is null` 条件原子“认领”，再发送，所以重叠运行不会发两条。
  - 通知渠道是 **Telegram 机器人**（免费，无需域名）。绑定：面板里点 Connect Telegram → 得到一次性 `t.me/<bot>?start=<token>`（15 分钟有效，库里只存 sha256）→ 用户点 Start → Telegram 调用 `/api/telegram/webhook`（校验 `X-Telegram-Bot-Api-Secret-Token`）→ 绑定 chat id。发送在 `lib/sources/telegram.ts`，只由定时任务和 webhook 回复使用，不在页面渲染路径上。
  - **送达与重试**（2026-12-22，`supabase/alerts-delivery.sql`）：原则是宁可偶尔重复，也不漏发。
    - 触发和“待发送”（`delivery='pending'`）在同一次写入里完成；发送前先把 `attempts` 加 1、`next_attempt_at` 推后 2 分钟作为占用。任务中断后占用到期，下一轮会重发。
    - 超时、网络错误、429（遵守 `retry_after`）、5xx 会重试，共最多 4 次，触发超过 30 分钟就放弃。拉黑或聊天不存在记为 `blocked`，不重试。重发的消息注明可能重复，并使用触发时的价格。
    - 每批 10 条并行，路由开始 40 秒后不再开新批。Yahoo 取价失败时仍会处理待发送的消息。
    - `sendTelegram` 失败时返回带原因的结果而不是 `null`（规则 3 的偏离，与 `fetchJsonDiag` 同理），否则调用方无法区分要不要重试。
    - `notified` 列保留给旧代码；没有 `delivery` 的旧记录只标状态，不补发。
- **AI 分析需要登录**（2026-12-22）：`/api/analyze` 在服务端校验会话，未登录返回 401，不调用 Groq。已生成的结果仍对所有访客可见。未配置登录时，AI 分析不可用。全站限流（每分钟 8、每天 300）不变。
- **读懂这张图**（2026-12-22，`components/Learn.tsx` + `lib/learn.ts`）：讲解目前只有 US10Y，其他品种显示说明但仍可记录观察。全站只用英文，用户用浏览器翻译。
  - 对比对象是纳斯达克综合指数（内部代码 `NDX` = `^IXIC`）。1D 用两个报价各自的 `prevClose`（不用图表接口的 `prevClose`，它是查询窗口之前的收盘，不是昨收）；其他区间只比较两者都有数据的日期。数据只来自 `/api/chart` 和已有报价，没有新的第三方调用。
  - 布局：桌面（≥1024px）整页固定不滚动，主图在左、讲解框在右，各自滚动，主图高度随窗口调整；关闭后主图占满宽度，品种名称旁出现米白色的 “Read this chart” 按钮。讲解用标题里已有的米白 `#e8e3d6` 做标题条和按钮，因为红、绿、琥珀都有含义；不用光晕。主区域不足 820px（例如侧栏拉宽）或小屏时改为上下排列，按钮一直显示，点击会跳到讲解，讲解框限高并在框内滚动。
  - “我的观察”只存在浏览器 `mi.notes.v1`，不同步账户，可导出 JSON（06B 起与他人观点合并备份）。内容读不出来时停止写入，避免覆盖；保存失败会提示。US10Y 的复盘会列出记录后五个已收盘交易日的同向情况。
- **浏览器翻译**（2026-12-22，`lib/translateGuard.ts`）：谷歌翻译会用 `<font>` 换掉 React 的文字节点，之前会让整页崩溃，或让价格停在旧值。现在记录替换关系，让更新、删除、插入都落到正确位置；未翻译的页面不受影响。
- **行情、时间与筛选**（2026-12-22，评审 03）：
  - 标题由 “The market is mixed / risk-on / risk-off” 改为 “Cross-asset moves: N up, N down”，只计数、不推断风险偏好；“How it’s counted” 列出 11 个样本、涨跌和各自的报价时间（不含 VIX 和收益率）。涨跌除颜色外都带 ▲▼。
  - “Checked … ago” 是页面取价时间，“quote from … ago (具体时间)” 是报价本身的时间。Yahoo 没给报价时间的品种按缺失处理，不再用当前时间代替。
  - 日历倒计时放在 Time 栏；来源没有实际值时 Actual 显示 “Not provided”。Watch for 改为 “Common drivers”，另列当天有日期的中高影响事件。
  - 新闻筛选（当前品种 / Macro / All）用 `lib/newsMatch.ts` 的关键词规则，不调用 AI，并显示匹配到的词。首页读取的新闻由 40 条增至 120 条。
  - 业绩面板显示当天总数和被筛选隐藏的数量，可一键 “Show all”。
- **手机与可访问性**（2026-12-22，评审 05）：
  - ≤599px：顶栏一行、标题一行、行情带不画小图，“Next” 事件和统计数据移到图表下方，让主图进入首屏。底栏显示文字标签。
  - 触摸：图表上横向拖动读数（松手后保留，点图外清除），上下滑动照常滚动页面（`touch-action: pan-y`）。触摸设备不显示键盘提示。
  - 手机和触摸设备上按钮、输入框至少高 44px（区间按钮最窄 40px）；输入框字号 16px，避免 iOS 聚焦时自动放大。
  - 页脚分为数据来源、更新与延迟、使用说明三段。
- **经济日历的实际值**（2026-12-23）：
  - ForexFactory 镜像仍是主表；实际值由 `lib/sources/mql5.ts` 读取 MQL5（Tradays）公开日历页补上，免费、无需 key，已实测（页面含本周数据，时间为 UTC）。请求用 Node 默认 UA；共用的浏览器 UA 会被它以 403 拒绝。
  - 匹配在 `lib/econActuals.ts`：国家、时间（±10 分钟）、名称都一致且单位可换算才采用；EUR 会区分欧元区与单个成员国。对不上就显示 `—`，不猜。
  - MQL5 失败时日历照常更新，已存的实际值保留；cron 返回的 `actuals` 会写明 `source unreachable`。
  - 改期的事件会换 id，`replaceEvents` 会删除数据源时间范围内已不再列出的旧记录，避免同一事件出现两次。
  - `calendar` 任务改为每小时第 35 分钟（原为每 6 小时），实际值通常在公布后 1 小时内出现。
- **信用利差与美联储会议概率**（2026-12-23，评审 06A）：讲解由一课增至三课，每课对应一张图：`US10Y`、`HYG`（信用利差）、`US13W`（会议概率），讲解框顶部的按钮切换品种。
  - 新增两个品种 `HYG`、`IEI`，Yahoo 批量报价由 29 个增至 31 个。它们不在 `HELPERS` 里，不进入 `/api/sectors`。
  - ICE OAS 转载需要授权，CME FedWatch API 收费，所以都**不接入、不显示数值**，只放官方链接。HYG 减 IEI 的价格涨跌差只作粗略线索，界面写明不是利差也不是 OAS；价格不含派息，因此差距小于 0.3 个百分点或区间超过 1M 时不下结论。5D 和 1M 只用常规交易时段的收盘价，盘后零星成交会让 IEI 的价格偏离。
  - 课文里的计算例子都标明不是实时数据。
- **笔记本：观察与他人观点**（2026-12-23，评审 06B，`components/Notebook.tsx`、`components/Views.tsx`、`lib/notebook.ts`）：笔记本是独立侧栏面板（快捷键 B），分两栏，“My observations” 与 “Others’ views”，都按品种关联。
  - 观点由用户手动填写：作者、链接、发布日期、观点、证据、期限、检查日、疑问、验证结果。只接受 http/https 链接，网站不抓取链接内容。填写验证结果之前可以修改，之后只能删除。
  - 验证时列出“发布日之前最后一个收盘价”到检查日收盘价的变化（避免用到发布后的价格），数据来自 `/api/chart` 日线；发布约一年以上的不计算。价格不含派息。
  - 只存在浏览器：`mi.notes.v1`、`mi.views.v1`，不同步账户。两栏合并导出为一个 JSON，可在另一台设备导入：只新增或用较新的版本替换，不删除；仍接受旧的观察导出文件。导入内容逐项校验并只保留已知字段。
- **侧栏与讲解框的布局**（2026-12-23，取代上文 04、05 中讲解框位置和底栏按钮的描述）：
  - 桌面右侧图标栏宽 72px，六个按钮都带文字：Watchlist、Economic、Earnings、News、Notebook、Alerts。Watchlist 用书签图标，避免三条横线被当成菜单。
  - 手机底栏仍为五个：Economic 与 Earnings 合并为 Calendar，进入后在标题处切换。
  - 桌面图表右侧一次只放一样：打开任何面板时讲解框让位，关闭后恢复。<1024px 时讲解框默认不显示，点 “Read chart” 后在手机从底部弹出、在平板从右侧滑出，不再占页面长度。
  - 关闭面板时，笔记本里未保存的文字保留到刷新页面为止（`useKept`）。有到期内容时，Notebook 按钮显示圆点。
- **官方消息源与来源平衡**（2026-12-23，`lib/newsSources.ts`、`lib/sources/rss.ts`）：
  - 新增美联储（新闻稿、讲话）和欧洲央行的官方 RSS，界面标 “Official”，并有 Official 筛选。美联储针对单家银行或个人的执法公告不收录。
  - 每次抓取每个来源最多存 40 条、只存 45 天内的；页面按来源分别读取。“All” 对每个来源限量，避免 Investing.com 挤掉其他来源；品种和 Macro 筛选仍搜索更多 Investing.com 新闻。
  - 日本央行的 RSS 包含它上传的所有内容，只保留货币政策、讲话、短观和物价指数；条款允许注明来源的非商业转载。美国经济分析局（BEA）提供 GDP、PCE、贸易等公告。
  - **不接入**：美国劳工统计局（BLS）网站禁止自动抓取；英国央行公开转载须先取得许可；BBC 的 RSS 不得改动，与混排、筛选冲突；X 官方接口收费。
  - `/api/cron/news` 返回 `bySource`；缺少的来源表示这次没读到。
- **日历的官方实际值**（2026-12-23，`lib/sources/bls.ts`、`lib/blsActuals.ts`）：
  - 美国劳工统计局（BLS）公开数据接口 v1，免费、无需 key，每个地址每天最多 25 次请求。它与禁止自动抓取的 BLS 网页不同，是给程序用的。
  - 覆盖：CPI、核心 CPI、非农、失业率、时薪、PPI、核心 PPI、进口价格、JOLTS、ECI、生产率、单位劳动成本。接口给的是水平值，由我们按 BLS 公布的数字换算成日历用的变化率；已与 2026 年 11 月的 CPI、就业、PPI、进口价格公告核对。
  - 只有接口里最新一期正好是该事件应公布的那一期才采用；延期、缺月（如 2025 年 10 月停摆）时显示 `—`，不猜。
  - `calendar` 任务只在有已公布、仍缺官方值的事件时才请求：2 天内每小时一次，之后每 6 小时一次，8 天后放弃。官方值会取代 MQL5 的值，之后不再被覆盖；界面标 “Official”，cron 返回 `bls`。
