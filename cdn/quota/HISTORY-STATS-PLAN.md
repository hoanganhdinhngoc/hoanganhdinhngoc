# Cloudflare D1 Long-Term History & `HISTORY STATISTIC` Tab — Implementation Plan

> **Purpose:** Complete, resumable blueprint for adding a 0đ **Cloudflare D1** SQLite history database alongside existing **Cloudflare KV** real-time storage, plus the new **`HISTORY STATISTIC`** tab inside `https://hoanganhdinhngoc.io.vn/cdn/quota/`.
>
> **For resuming agents:** Check the **Live Phase Checklist** below and continue from the first unchecked `[ ]` phase. Never overwrite or drop existing Cloudflare Pages bindings (`MANGA_BUCKET`, `QUOTA_KV`, `QUOTA_SYNC_SECRET`). **Never commit `QUOTA_SYNC_SECRET` into the repo.**

---

## Live Phase Checklist

- [x] **Phase 0:** Write & commit this plan MD to `origin/main` (`cdn/quota/HISTORY-STATS-PLAN.md`).
- [x] **Phase 1:** Provision Cloudflare D1 (`quota-history-db`), create tables & indexes, bind `QUOTA_DB` to Pages project `hoanganhdinhngoc` (both `production` & `preview`, preserving `MANGA_BUCKET`, `QUOTA_KV`, `QUOTA_SYNC_SECRET`), backfill existing snapshots from `QUOTA_KV` (`quota:history` — 923 snapshots / 5 days / 1 cycle) into D1, update this file with `database_id`, commit & push checkpoint.
- [x] **Phase 2:** Add non-fatal D1 dual-write to `functions/api/quota.js` (keeping `GET /api/quota` strictly KV-only for 0 D1 reads during 30s live polling), create `functions/api/quota/stats.js` (`GET /api/quota/stats`), run Node.js unit tests with mocked D1/KV, update checklist, commit & push checkpoint.
- [x] **Phase 3:** Build **`HISTORY STATISTIC`** tab UI (`cdn/quota/i18n.js`, `cdn/quota/charts.js` adding `NieRBarChart`, `cdn/quota/index.html`, `cdn/quota/style.css`, `cdn/quota/app.js`) with NieR theme, custom NieR dropdowns (`syncCustomSelect`), NieR date inputs, presets (`7D`, `30D`, `90D`, `1Y`, `ALL`), Export CSV/JSON, English default + Vietnamese i18n, Desktop & Mobile responsive containment, bump cache-buster `?v=20261220a`.
- [x] **Phase 4:** Mark all phases `[x]`, commit & push final code to `origin/main`, wait for Cloudflare Pages deployment (`hoanganhdinhngoc`) to succeed, verify live `GET /api/quota/stats?preset=all` and live browser checks on Desktop (`1440×900`) and Mobile (`390×844`).

---

## Existing Cloudflare Infrastructure (DO NOT BREAK)

- **Account ID:** `fce5f65ad9ee436df7a3660b1eba8296`
- **Pages Project:** `hoanganhdinhngoc` (`https://hoanganhdinhngoc.io.vn`, `https://hoanganhdinhngoc.pages.dev`)
- **Existing Bindings to Preserve:**
  - `production.r2_buckets`: `{ "MANGA_BUCKET": { "name": "manga-library" } }`
  - `production.kv_namespaces` & `preview.kv_namespaces`: `{ "QUOTA_KV": { "namespace_id": "45906d10cb4c45728468b2d02c1958cc" } }`
  - `production.env_vars` & `preview.env_vars`: `QUOTA_SYNC_SECRET` (`secret_text`)
- **New D1 Binding to Add (both `production` and `preview`):**
  - Database name: `quota-history-db` (`primary_location_hint: "apac"`)
  - Binding name: `QUOTA_DB`
  - Database ID: `ecee4ee2-5f01-4c5b-986f-6576a72c796b`

---

## D1 Free Tier Economics (0đ)

- Free Tier: `500 MB/DB` (`5 GB` total), `5M rows read/day`, `100K rows written/day`, `10 DBs`.
- With 5-minute VPS cron (`288 snapshots/day`):
  - Writes: ~0.3% of daily free write limit.
  - Storage: ~105K rows/year (~10–15 MB/year) → >30 years fit inside 500 MB free.
- Live 30s dashboard polling continues reading **only `QUOTA_KV`** → 0 D1 reads when idle on live tab.

---

## D1 Schema DDL

```sql
CREATE TABLE IF NOT EXISTS quota_snapshots (
  ts_ms INTEGER PRIMARY KEY,
  ts_iso TEXT NOT NULL,
  date_ymd TEXT NOT NULL,        -- Local UTC+7 (Asia/Ho_Chi_Minh) YYYY-MM-DD
  hour_local INTEGER NOT NULL,   -- Local UTC+7 hour (0..23)
  weekday_local INTEGER NOT NULL,-- Local UTC+7 day of week (0=Sun..6=Sat)
  google_week_used REAL,
  google_5h_used REAL,
  google_week_reset_at TEXT,
  google_5h_reset_at TEXT,
  cycle_id TEXT,                 -- Equal to google_week_reset_at ISO
  claude_week_used REAL,
  claude_5h_used REAL,
  gpt_week_used REAL,
  gpt_5h_used REAL,
  others_json TEXT,
  source TEXT
);
CREATE INDEX IF NOT EXISTS idx_snapshots_date ON quota_snapshots(date_ymd);
CREATE INDEX IF NOT EXISTS idx_snapshots_cycle ON quota_snapshots(cycle_id, ts_ms);

CREATE TABLE IF NOT EXISTS daily_stats (
  date_ymd TEXT PRIMARY KEY,
  spend_pct REAL NOT NULL DEFAULT 0,
  end_week_used REAL,
  peak_5h_used REAL NOT NULL DEFAULT 0,
  burst_hits_85 INTEGER NOT NULL DEFAULT 0,
  claude_spend_pct REAL NOT NULL DEFAULT 0,
  gpt_spend_pct REAL NOT NULL DEFAULT 0,
  samples_count INTEGER NOT NULL DEFAULT 0,
  last_ts_ms INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS weekly_cycles (
  cycle_id TEXT PRIMARY KEY,
  cycle_start_iso TEXT,
  cycle_reset_iso TEXT NOT NULL,
  max_used_pct REAL NOT NULL DEFAULT 0,
  final_used_pct REAL NOT NULL DEFAULT 0,
  leftover_pct REAL NOT NULL DEFAULT 100,
  peak_5h_used REAL NOT NULL DEFAULT 0,
  samples_count INTEGER NOT NULL DEFAULT 0,
  first_ts_ms INTEGER,
  last_ts_ms INTEGER
);
```

---

## Spend Delta & Reset Logic (Positive-Delta Accounting)

When processing snapshot `curr` after previous snapshot `prev`:
- Convert `curr.ts_ms` to UTC+7 (`Asia/Ho_Chi_Minh`) for `date_ymd`, `hour_local`, `weekday_local`.
- Weekly Google delta (`deltaG`):
  - If no `prev`: `deltaG = 0` (baseline snapshot — avoids double-counting pre-existing cycle usage).
  - Else if `curr.cycle_id && prev.cycle_id && curr.cycle_id !== prev.cycle_id`: new weekly cycle reset → `deltaG = Math.max(0, curr.google_week_used || 0)`.
  - Else if `curr.google_week_used >= prev.google_week_used`: `deltaG = curr.google_week_used - prev.google_week_used`.
  - Else if `prev.google_week_used - curr.google_week_used > 5`: likely reset without changed reset string → `deltaG = Math.max(0, curr.google_week_used || 0)`.
  - Else: `deltaG = 0`.
- Apply same positive-delta logic to `claude_week_used` and `gpt_week_used`.
- 5-hour burst hit (`burst_hits_85`): increment by `1` when `curr.google_5h_used >= 85` and `(prev == null || prev.google_5h_used < 85)`.

---

## API Contract: `GET /api/quota/stats`

File: `functions/api/quota/stats.js`

Query parameters:
- `preset`: optional `7d` | `30d` | `90d` | `1y` | `all`
- `from`: optional `YYYY-MM-DD`
- `to`: optional `YYYY-MM-DD`
- `granularity`: `day` | `week` | `month` | `quarter` | `year` (default `day`)
- `export`: optional `csv` | `json` (returns `Content-Disposition: attachment`)

Response (`200 OK`, JSON):
```json
{
  "ok": true,
  "serverTime": "ISO",
  "range": {
    "from": "YYYY-MM-DD",
    "to": "YYYY-MM-DD",
    "firstRecordDate": "YYYY-MM-DD",
    "lastRecordDate": "YYYY-MM-DD",
    "totalDays": 0,
    "activeDays": 0,
    "totalSnapshots": 0
  },
  "summary": {
    "totalSpendPct": 0,
    "avgDailyPct": 0,
    "avgWeeklyPct": 0,
    "avgMonthlyPct": 0,
    "avgQuarterlyPct": 0,
    "avgYearlyPct": 0,
    "avgHourlyBurnPct": 0,
    "avgCycleUsedPct": 0,
    "avgCycleLeftoverPct": 0,
    "cyclesTotal": 0,
    "cyclesOptimal": 0,
    "cyclesWasteOver5": 0,
    "cyclesExhausted": 0,
    "peakDay": { "date": null, "spendPct": 0 },
    "peakHour": { "hour": null, "avgBurnPct": 0 },
    "peakWeekday": { "dayOfWeek": null, "avgSpendPct": 0 },
    "totalBurstHits85": 0,
    "partnerTotals": { "claudeSpendPct": 0, "gptSpendPct": 0 }
  },
  "buckets": [
    { "key": "2026-12-20", "label": "20/12", "spendPct": 0, "avgDailyPct": 0, "peak5hPct": 0, "claudeSpendPct": 0, "gptSpendPct": 0, "daysCount": 1 }
  ],
  "cycles": [
    { "cycleId": "...", "startIso": "...", "resetIso": "...", "finalUsedPct": 0, "leftoverPct": 0, "peak5hPct": 0, "status": "OPTIMAL|WASTE|EXHAUSTED" }
  ],
  "byWeekday": [ { "dayOfWeek": 0, "avgSpendPct": 0, "totalSpendPct": 0, "daysCount": 0 } ],
  "byHour": [ { "hour": 0, "avgBurnPct": 0, "samples": 0 } ]
}
```

---

## UI/UX Spec: `HISTORY STATISTIC` Tab

- Tab button `#tab-btn-history` in `.topbar-tabs` (3-column equal grid on mobile `<= 767px`, 3 centered buttons on desktop).
- Theme: Exact NieR YoRHa Light/Dark theme, CRT `100lvh` lock, custom NieR dropdowns (`syncCustomSelect`), NieR square inputs, full hover/click NieR SFX (`wireButtonSounds`).
- Default Language: **English (`en`)**, full **Vietnamese (`vi`)** translation in `cdn/quota/i18n.js`.
- Sections inside `#tab-history`:
  1. **Filter Bar:** Quick presets (`7D`, `30D`, `90D`, `1Y`, `ALL`), `From` & `To` date inputs (`.nier-input`), custom NieR **Granularity** dropdown (`Daily` / `Weekly` / `Monthly` / `Quarterly` / `Yearly`), `Apply`, `Export CSV`, `Export JSON`.
  2. **6 Balanced Stat Cards:** `AVG DAILY / WEEKLY`, `AVG MONTHLY / QUARTERLY`, `AVG YEARLY & TOTAL`, `WEEKLY EFFICIENCY`, `PEAK ACTIVITY`, `5H BURST & PARTNERS`.
  3. **Main History Trend Chart (`#chart-hist-trend`):** `NieRBarChart` with horizontal Mean dashed line.
  4. **2-Column Analytical Row (50/50 Desktop, stacked Mobile):**
     - Left: **Weekly Cycles Utilization (`#chart-hist-cycles`)** with `95–100%` target band.
     - Right: **Activity Profile (`#chart-hist-profile`)** with `WEEKDAY` | `24H` toggle.
  5. **Period Breakdown Table:** Period, Days, Total Spend %, Avg/Day %, Peak 5h %, Claude/GPT %.
- Asset cache-buster bump in `cdn/quota/index.html`: `?v=20261220a`.
