/**
 * Cloudflare Pages Function — Antigravity Quota History Statistic API
 * Route: GET /api/quota/stats
 *
 * Binding required:
 *   D1 Database: QUOTA_DB (quota-history-db)
 *
 * Query params:
 *   preset: 7d | 30d | 90d | 1y | all
 *   from: YYYY-MM-DD
 *   to: YYYY-MM-DD
 *   granularity: day | week | month | quarter | year
 *   export: csv | json
 */

const ALLOWED_ORIGINS = new Set([
    'https://hoanganhdinhngoc.io.vn',
    'https://www.hoanganhdinhngoc.io.vn',
    'https://hoanganhdinhngoc.pages.dev',
]);

const SECURITY_HEADERS = {
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
};

const TZ_OFFSET_MS = 7 * 3600 * 1000;

function getCorsHeaders(request) {
    const origin = request.headers.get('Origin') || '';
    const headers = {
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
        Vary: 'Origin',
    };
    if (
        ALLOWED_ORIGINS.has(origin) ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
        /^https:\/\/[a-z0-9-]+\.hoanganhdinhngoc\.pages\.dev$/i.test(origin)
    ) {
        headers['Access-Control-Allow-Origin'] = origin;
    }
    return headers;
}

function jsonResponse(data, status, request, extraHeaders = {}) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...SECURITY_HEADERS,
            ...getCorsHeaders(request),
            ...extraHeaders,
        },
    });
}

function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
}

function localTodayYmd(nowMs = Date.now()) {
    const d = new Date(nowMs + TZ_OFFSET_MS);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function shiftYmd(ymd, deltaDays) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d) + deltaDays * 86400000);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function isValidYmd(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function getIsoWeekKey(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dayNum = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function formatDdMmYyyy(dt) {
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = dt.getUTCFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

function formatDdMm(dt) {
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}`;
}

function formatIsoYmd(dt) {
    const yyyy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function getIsoWeekRange(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dayNum = dt.getUTCDay() || 7;
    const mon = new Date(dt.getTime() - (dayNum - 1) * 86400000);
    const sun = new Date(mon.getTime() + 6 * 86400000);
    return {
        startYmd: formatIsoYmd(mon),
        endYmd: formatIsoYmd(sun),
        rangeFull: `${formatDdMmYyyy(mon)} - ${formatDdMmYyyy(sun)}`,
        rangeShort: `${formatDdMm(mon)}-${formatDdMm(sun)}`,
    };
}

function getBucketMeta(ymd, granularity) {
    const [y, m, d] = ymd.split('-');
    const mn = Number(m);
    if (granularity === 'year') {
        return { key: y, label: y };
    }
    if (granularity === 'quarter') {
        const q = Math.ceil(mn / 3);
        return { key: `${y}-Q${q}`, label: `Q${q}/${y}` };
    }
    if (granularity === 'month') {
        return { key: `${y}-${m}`, label: `${m}/${y}` };
    }
    if (granularity === 'week') {
        const wk = getIsoWeekKey(ymd);
        const wCode = wk.replace(/^\d{4}-/, '');
        const r = getIsoWeekRange(ymd);
        return {
            key: wk,
            label: `${wCode} (${r.rangeFull})`,
            shortLabel: `${wCode} (${r.rangeShort})`,
            weekStart: r.startYmd,
            weekEnd: r.endYmd,
        };
    }
    return { key: ymd, label: `${d}/${m}` };
}

function ymdToWeekday(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function diffDaysInclusive(fromYmd, toYmd) {
    const [y1, m1, d1] = fromYmd.split('-').map(Number);
    const [y2, m2, d2] = toYmd.split('-').map(Number);
    const ms = Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1);
    return Math.max(1, Math.floor(ms / 86400000) + 1);
}

function escapeCsvCell(val) {
    const s = String(val ?? '');
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

export async function onRequest(context) {
    const { request, env } = context;

    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: { ...SECURITY_HEADERS, ...getCorsHeaders(request) } });
    }
    if (request.method !== 'GET') {
        return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, request);
    }

    const db = env.QUOTA_DB;
    if (!db) {
        return jsonResponse({ ok: false, error: 'D1 binding QUOTA_DB is not configured.' }, 500, request);
    }

    const url = new URL(request.url);
    const preset = (url.searchParams.get('preset') || '').toLowerCase();
    const rawGran = (url.searchParams.get('granularity') || 'day').toLowerCase();
    const granularity = ['day', 'week', 'month', 'quarter', 'year'].includes(rawGran) ? rawGran : 'day';
    const exportFmt = (url.searchParams.get('export') || '').toLowerCase();

    const todayYmd = localTodayYmd(Date.now());
    let fromYmd = url.searchParams.get('from') || '';
    let toYmd = url.searchParams.get('to') || todayYmd;

    if (!isValidYmd(toYmd)) toYmd = todayYmd;

    // Fetch overall DB bounds first
    const boundsRow = await db.prepare(
        `SELECT MIN(date_ymd) AS min_date, MAX(date_ymd) AS max_date, SUM(samples_count) AS total_samples FROM daily_stats`
    ).first();

    const firstRecordDate = boundsRow?.min_date || todayYmd;
    const lastRecordDate = boundsRow?.max_date || todayYmd;

    if (preset === 'all') {
        fromYmd = firstRecordDate;
        toYmd = lastRecordDate > todayYmd ? lastRecordDate : todayYmd;
    } else if (preset === '7d') {
        fromYmd = shiftYmd(todayYmd, -6);
        toYmd = todayYmd;
    } else if (preset === '30d') {
        fromYmd = shiftYmd(todayYmd, -29);
        toYmd = todayYmd;
    } else if (preset === '90d') {
        fromYmd = shiftYmd(todayYmd, -89);
        toYmd = todayYmd;
    } else if (preset === '1y') {
        fromYmd = shiftYmd(todayYmd, -364);
        toYmd = todayYmd;
    } else if (!isValidYmd(fromYmd)) {
        fromYmd = shiftYmd(todayYmd, -29);
    }

    if (fromYmd > toYmd) {
        const tmp = fromYmd;
        fromYmd = toYmd;
        toYmd = tmp;
    }

    // Determine 365-day heatmap year (from ?year=YYYY or end date of filter)
    const yearParam = Number(url.searchParams.get('year'));
    const heatmapYear = (Number.isInteger(yearParam) && yearParam >= 2020 && yearParam <= 2100)
        ? yearParam
        : Number(toYmd.slice(0, 4));
    const yearStart = `${heatmapYear}-01-01`;
    const yearEnd = `${heatmapYear}-12-31`;

    // Query daily stats, weekly cycles, snapshots for hourly profile, and full-year heatmap data
    const [dailyRes, cyclesRes, snapsRes, yearDailyRes, yearBurstsRes] = await db.batch([
        db.prepare(
            `SELECT date_ymd, spend_pct, end_week_used, peak_5h_used, burst_hits_85, claude_spend_pct, gpt_spend_pct, samples_count
             FROM daily_stats
             WHERE date_ymd BETWEEN ? AND ?
             ORDER BY date_ymd ASC`
        ).bind(fromYmd, toYmd),
        db.prepare(
            `SELECT cycle_id, cycle_start_iso, cycle_reset_iso, max_used_pct, final_used_pct, leftover_pct, peak_5h_used, samples_count, first_ts_ms, last_ts_ms
             FROM weekly_cycles
             WHERE substr(cycle_reset_iso, 1, 10) >= ? AND substr(COALESCE(cycle_start_iso, cycle_reset_iso), 1, 10) <= ?
             ORDER BY cycle_reset_iso ASC`
        ).bind(fromYmd, toYmd),
        db.prepare(
            `SELECT ts_ms, hour_local, google_week_used, cycle_id
             FROM quota_snapshots
             WHERE date_ymd BETWEEN ? AND ?
             ORDER BY ts_ms ASC`
        ).bind(fromYmd, toYmd),
        db.prepare(
            `SELECT date_ymd, spend_pct, peak_5h_used, samples_count
             FROM daily_stats
             WHERE date_ymd BETWEEN ? AND ?
             ORDER BY date_ymd ASC`
        ).bind(yearStart, yearEnd),
        db.prepare(
            `WITH ordered AS (
               SELECT date_ymd, google_week_used, google_5h_used,
                 LAG(google_week_used) OVER (ORDER BY ts_ms) AS prev_w,
                 LAG(google_5h_used) OVER (ORDER BY ts_ms) AS prev_5h
               FROM quota_snapshots
               WHERE date_ymd BETWEEN ? AND ?
             )
             SELECT date_ymd,
               SUM(CASE WHEN (google_week_used > prev_w + 0.01) OR (google_5h_used > prev_5h + 0.01) THEN 1 ELSE 0 END) AS active_bursts
             FROM ordered
             GROUP BY date_ymd`
        ).bind(yearStart, yearEnd),
    ]);

    const dailyRows = dailyRes?.results || [];
    const cycleRows = cyclesRes?.results || [];
    const snapRows = snapsRes?.results || [];
    const yearDailyRows = yearDailyRes?.results || [];
    const yearBurstRows = yearBurstsRes?.results || [];

    // Aggregate core summary metrics
    let totalSpendPct = 0;
    let totalClaudeSpendPct = 0;
    let totalGptSpendPct = 0;
    let totalBurstHits85 = 0;
    let totalSnapshots = 0;
    let peakDay = { date: null, spendPct: 0 };

    const bucketMap = new Map();
    const weekdayAccum = Array.from({ length: 7 }, (_, i) => ({
        dayOfWeek: i,
        totalSpendPct: 0,
        daysCount: 0,
    }));

    for (const row of dailyRows) {
        const spend = Number(row.spend_pct) || 0;
        const claude = Number(row.claude_spend_pct) || 0;
        const gpt = Number(row.gpt_spend_pct) || 0;
        const peak5h = Number(row.peak_5h_used) || 0;
        const hits = Number(row.burst_hits_85) || 0;
        const samples = Number(row.samples_count) || 0;

        totalSpendPct += spend;
        totalClaudeSpendPct += claude;
        totalGptSpendPct += gpt;
        totalBurstHits85 += hits;
        totalSnapshots += samples;

        if (spend > peakDay.spendPct || peakDay.date === null) {
            peakDay = { date: row.date_ymd, spendPct: round2(spend) };
        }

        const dow = ymdToWeekday(row.date_ymd);
        weekdayAccum[dow].totalSpendPct += spend;
        weekdayAccum[dow].daysCount += 1;

        const meta = getBucketMeta(row.date_ymd, granularity);
        if (!bucketMap.has(meta.key)) {
            bucketMap.set(meta.key, {
                key: meta.key,
                label: meta.label,
                ...(meta.shortLabel ? { shortLabel: meta.shortLabel } : {}),
                ...(meta.weekStart ? { weekStart: meta.weekStart } : {}),
                ...(meta.weekEnd ? { weekEnd: meta.weekEnd } : {}),
                spendPct: 0,
                peak5hPct: 0,
                claudeSpendPct: 0,
                gptSpendPct: 0,
                daysCount: 0,
                burstHits85: 0,
            });
        }
        const b = bucketMap.get(meta.key);
        b.spendPct += spend;
        b.claudeSpendPct += claude;
        b.gptSpendPct += gpt;
        b.daysCount += 1;
        b.burstHits85 += hits;
        if (peak5h > b.peak5hPct) b.peak5hPct = peak5h;
    }

    const buckets = Array.from(bucketMap.values()).map((b) => ({
        key: b.key,
        label: b.label,
        ...(b.shortLabel ? { shortLabel: b.shortLabel } : {}),
        ...(b.weekStart ? { weekStart: b.weekStart } : {}),
        ...(b.weekEnd ? { weekEnd: b.weekEnd } : {}),
        spendPct: round2(b.spendPct),
        avgDailyPct: round2(b.daysCount > 0 ? b.spendPct / b.daysCount : 0),
        peak5hPct: round2(b.peak5hPct),
        claudeSpendPct: round2(b.claudeSpendPct),
        gptSpendPct: round2(b.gptSpendPct),
        daysCount: b.daysCount,
        burstHits85: b.burstHits85,
    }));

    const byWeekday = weekdayAccum.map((w) => ({
        dayOfWeek: w.dayOfWeek,
        totalSpendPct: round2(w.totalSpendPct),
        avgSpendPct: round2(w.daysCount > 0 ? w.totalSpendPct / w.daysCount : 0),
        daysCount: w.daysCount,
    }));

    let peakWeekday = { dayOfWeek: null, avgSpendPct: 0 };
    for (const w of byWeekday) {
        if (w.daysCount > 0 && (peakWeekday.dayOfWeek === null || w.avgSpendPct > peakWeekday.avgSpendPct)) {
            peakWeekday = { dayOfWeek: w.dayOfWeek, avgSpendPct: w.avgSpendPct };
        }
    }

    // Hourly burn profile (24h local UTC+7)
    const hourAccum = Array.from({ length: 24 }, (_, h) => ({
        hour: h,
        sumDelta: 0,
        samples: 0,
    }));
    let prevSnap = null;
    for (const s of snapRows) {
        const currUsed = s.google_week_used != null ? Number(s.google_week_used) : null;
        if (prevSnap && currUsed != null && prevSnap.used != null) {
            const sameCycle = !s.cycle_id || !prevSnap.cycle_id || s.cycle_id === prevSnap.cycle_id;
            const delta = sameCycle && currUsed >= prevSnap.used ? (currUsed - prevSnap.used) : 0;
            const h = Number(s.hour_local);
            if (h >= 0 && h < 24) {
                // Scale delta to hourly equivalent based on sampling interval (clamped 1..60 min)
                const dtHours = Math.min(1, Math.max(1 / 60, (Number(s.ts_ms) - Number(prevSnap.ts_ms)) / 3600000));
                const rate = delta / dtHours;
                if (Number.isFinite(rate) && rate <= 50) {
                    hourAccum[h].sumDelta += rate;
                    hourAccum[h].samples += 1;
                }
            }
        }
        prevSnap = { ts_ms: s.ts_ms, used: currUsed, cycle_id: s.cycle_id };
    }

    const byHour = hourAccum.map((h) => ({
        hour: h.hour,
        avgBurnPct: round2(h.samples > 0 ? h.sumDelta / h.samples : 0),
        samples: h.samples,
    }));

    let peakHour = { hour: null, avgBurnPct: 0 };
    for (const h of byHour) {
        if (h.samples > 0 && (peakHour.hour === null || h.avgBurnPct > peakHour.avgBurnPct)) {
            peakHour = { hour: h.hour, avgBurnPct: h.avgBurnPct };
        }
    }

    // Weekly cycle efficiency
    const cycles = cycleRows.map((c) => {
        const finalUsed = round2(c.final_used_pct);
        const leftover = round2(Math.max(0, 100 - finalUsed));
        let status = 'OPTIMAL';
        if (finalUsed >= 99.5) status = 'EXHAUSTED';
        else if (leftover > 5.0) status = 'WASTE';
        return {
            cycleId: c.cycle_id,
            startIso: c.cycle_start_iso,
            resetIso: c.cycle_reset_iso,
            finalUsedPct: finalUsed,
            leftoverPct: leftover,
            peak5hPct: round2(c.peak_5h_used),
            samplesCount: Number(c.samples_count) || 0,
            status,
        };
    });

    const cyclesTotal = cycles.length;
    const cyclesOptimal = cycles.filter((c) => c.status === 'OPTIMAL').length;
    const cyclesWasteOver5 = cycles.filter((c) => c.status === 'WASTE').length;
    const cyclesExhausted = cycles.filter((c) => c.status === 'EXHAUSTED').length;
    const avgCycleUsedPct = cyclesTotal > 0 ? round2(cycles.reduce((a, b) => a + b.finalUsedPct, 0) / cyclesTotal) : 0;
    const avgCycleLeftoverPct = cyclesTotal > 0 ? round2(cycles.reduce((a, b) => a + b.leftoverPct, 0) / cyclesTotal) : 0;

    // Averages scaled across active recorded days inside range
    const activeDays = dailyRows.length;
    const totalDays = diffDaysInclusive(fromYmd, toYmd);
    const avgDailyPct = activeDays > 0 ? totalSpendPct / activeDays : 0;

    // Burn pace trend (recent window vs prior window)
    let trend;
    if (dailyRows.length >= 2) {
        let priorSlice;
        let recentSlice;
        if (dailyRows.length >= 14) {
            recentSlice = dailyRows.slice(-7);
            priorSlice = dailyRows.slice(-14, -7);
        } else {
            const mid = Math.floor(dailyRows.length / 2);
            priorSlice = dailyRows.slice(0, mid);
            recentSlice = dailyRows.slice(mid);
        }
        const recentAvgPct = recentSlice.reduce((a, r) => a + (Number(r.spend_pct) || 0), 0) / recentSlice.length;
        const priorAvgPct = priorSlice.reduce((a, r) => a + (Number(r.spend_pct) || 0), 0) / priorSlice.length;
        const deltaPct = priorAvgPct > 0.1
            ? round2(((recentAvgPct - priorAvgPct) / priorAvgPct) * 100)
            : (recentAvgPct > 0 ? 100 : 0);
        let direction = 'STEADY';
        if (deltaPct > 8) direction = 'UP';
        else if (deltaPct < -8) direction = 'DOWN';
        trend = {
            direction,
            deltaPct,
            recentAvgPct: round2(recentAvgPct),
            priorAvgPct: round2(priorAvgPct),
        };
    } else {
        trend = {
            direction: 'INSUFFICIENT',
            deltaPct: null,
            recentAvgPct: round2(avgDailyPct),
            priorAvgPct: null,
        };
    }

    // Usage habit & consistency metrics
    const spendValues = dailyRows.map((r) => Number(r.spend_pct) || 0).sort((a, b) => a - b);
    let medianDailyPct = 0;
    if (spendValues.length > 0) {
        const m = Math.floor(spendValues.length / 2);
        medianDailyPct = spendValues.length % 2 === 1
            ? spendValues[m]
            : (spendValues[m - 1] + spendValues[m]) / 2;
    }
    const variance = spendValues.length > 0
        ? spendValues.reduce((acc, v) => acc + Math.pow(v - avgDailyPct, 2), 0) / spendValues.length
        : 0;
    const stdDevDailyPct = Math.sqrt(variance);
    const consistencyScore = (activeDays >= 2 && avgDailyPct > 0)
        ? Math.round(Math.max(0, Math.min(100, 100 - (stdDevDailyPct / avgDailyPct) * 55)))
        : null;
    let habitStyle = 'NEW';
    if (consistencyScore !== null) {
        if (consistencyScore >= 70) habitStyle = 'STEADY';
        else if (consistencyScore >= 45) habitStyle = 'BALANCED';
        else habitStyle = 'BURSTY';
    }
    const habit = {
        weeklyQuotasUsed: round2(totalSpendPct / 100),
        activeDaysRatioPct: round2((activeDays / totalDays) * 100),
        medianDailyPct: round2(medianDailyPct),
        stdDevDailyPct: round2(stdDevDailyPct),
        consistencyScore,
        style: habitStyle,
    };

    // Build 365-day heatmap data for heatmapYear
    const burstMap = new Map();
    for (const row of yearBurstRows) {
        burstMap.set(row.date_ymd, Number(row.active_bursts) || 0);
    }
    const hmDayMap = new Map();
    for (const row of yearDailyRows) {
        const spend = round2(row.spend_pct);
        const bursts = burstMap.get(row.date_ymd) || 0;
        const peak5h = round2(row.peak_5h_used);
        let level = 0;
        if (spend <= 0 && bursts === 0) level = 0;
        else if (spend <= 6 && bursts <= 5) level = 1;
        else if (spend <= 16) level = 2;
        else if (spend <= 32) level = 3;
        else level = 4;
        hmDayMap.set(row.date_ymd, {
            date: row.date_ymd,
            spendPct: spend,
            bursts,
            peak5hPct: peak5h,
            samples: Number(row.samples_count) || 0,
            level,
        });
    }
    // Include burst-only days not present in daily_stats (if any)
    for (const [dt, bursts] of burstMap.entries()) {
        if (!hmDayMap.has(dt) && bursts > 0) {
            hmDayMap.set(dt, {
                date: dt,
                spendPct: 0,
                bursts,
                peak5hPct: 0,
                samples: 0,
                level: bursts <= 5 ? 1 : 2,
            });
        }
    }

    const heatmapDays = Array.from(hmDayMap.values()).sort((a, b) => a.date.localeCompare(b.date));
    const hmActiveDays = heatmapDays.filter((d) => d.level > 0).length;
    const hmTotalBursts = heatmapDays.reduce((acc, d) => acc + d.bursts, 0);
    const hmTotalSpendPct = round2(heatmapDays.reduce((acc, d) => acc + d.spendPct, 0));

    // Calculate longest streak and current streak within heatmapYear
    let longestStreak = 0;
    let runningStreak = 0;
    let curDate = yearStart;
    const streakEnd = yearEnd < todayYmd ? yearEnd : todayYmd;
    while (curDate <= streakEnd) {
        const entry = hmDayMap.get(curDate);
        if (entry && entry.level > 0) {
            runningStreak += 1;
            if (runningStreak > longestStreak) longestStreak = runningStreak;
        } else {
            runningStreak = 0;
        }
        curDate = shiftYmd(curDate, 1);
    }

    let currentStreak = 0;
    let backDate = streakEnd;
    if (backDate >= yearStart && !(hmDayMap.get(backDate)?.level > 0)) {
        backDate = shiftYmd(backDate, -1);
    }
    while (backDate >= yearStart) {
        const entry = hmDayMap.get(backDate);
        if (entry && entry.level > 0) {
            currentStreak += 1;
            backDate = shiftYmd(backDate, -1);
        } else {
            break;
        }
    }

    // Year Activity Insights (computed from heatmapDays with zero extra D1 queries)
    const currentYearNum = Number(todayYmd.slice(0, 4));
    const daysElapsedInYear = heatmapYear > currentYearNum
        ? 0
        : Math.max(1, diffDaysInclusive(yearStart, streakEnd));
    const activeRatePct = daysElapsedInYear > 0
        ? round2((hmActiveDays / daysElapsedInYear) * 100)
        : 0;
    const avgBurstsPerActiveDay = hmActiveDays > 0
        ? round2(hmTotalBursts / hmActiveDays)
        : 0;

    let hmPeakDay = null;
    const monthAccum = Array.from({ length: 12 }, (_, m) => ({
        month: m,
        spendPct: 0,
        activeDays: 0,
        bursts: 0,
    }));
    let weekdaySpend = 0;
    let weekendSpend = 0;
    const lvlCountsActive = [0, 0, 0, 0, 0];

    for (const d of heatmapDays) {
        if (d.level > 0) {
            lvlCountsActive[Math.min(4, Math.max(1, d.level))] += 1;
            if (
                !hmPeakDay ||
                d.spendPct > hmPeakDay.spendPct ||
                (d.spendPct === hmPeakDay.spendPct && d.bursts > hmPeakDay.bursts)
            ) {
                hmPeakDay = {
                    date: d.date,
                    spendPct: round2(d.spendPct),
                    bursts: d.bursts,
                    peak5hPct: round2(d.peak5hPct),
                };
            }
            const monthIdx = Number(d.date.slice(5, 7)) - 1;
            if (monthIdx >= 0 && monthIdx < 12) {
                monthAccum[monthIdx].spendPct += d.spendPct;
                monthAccum[monthIdx].activeDays += 1;
                monthAccum[monthIdx].bursts += d.bursts;
            }
            const dow = ymdToWeekday(d.date);
            if (dow === 0 || dow === 6) weekendSpend += d.spendPct;
            else weekdaySpend += d.spendPct;
        }
    }

    let topMonth = null;
    for (const m of monthAccum) {
        if (m.activeDays > 0 && (!topMonth || m.spendPct > topMonth.spendPct || (m.spendPct === topMonth.spendPct && m.bursts > topMonth.bursts))) {
            topMonth = {
                month: m.month,
                spendPct: round2(m.spendPct),
                activeDays: m.activeDays,
                bursts: m.bursts,
            };
        }
    }

    const weekdaySharePct = hmTotalSpendPct > 0 ? round2((weekdaySpend / hmTotalSpendPct) * 100) : 0;
    const weekendSharePct = hmTotalSpendPct > 0 ? round2((weekendSpend / hmTotalSpendPct) * 100) : 0;
    const inactiveElapsed = Math.max(0, daysElapsedInYear - hmActiveDays);
    const levelCounts = [inactiveElapsed, lvlCountsActive[1], lvlCountsActive[2], lvlCountsActive[3], lvlCountsActive[4]];

    const heatmap = {
        year: heatmapYear,
        activeDays: hmActiveDays,
        totalBursts: hmTotalBursts,
        totalSpendPct: hmTotalSpendPct,
        longestStreak,
        currentStreak,
        daysElapsedInYear,
        activeRatePct,
        avgBurstsPerActiveDay,
        peakDay: hmPeakDay,
        topMonth,
        weekdaySharePct,
        weekendSharePct,
        levelCounts,
        days: heatmapDays,
    };

    const payload = {
        ok: true,
        serverTime: new Date().toISOString(),
        granularity,
        range: {
            from: fromYmd,
            to: toYmd,
            firstRecordDate,
            lastRecordDate,
            totalDays,
            activeDays,
            totalSnapshots,
        },
        summary: {
            totalSpendPct: round2(totalSpendPct),
            avgDailyPct: round2(avgDailyPct),
            avgWeeklyPct: round2(avgDailyPct * 7),
            avgMonthlyPct: round2(avgDailyPct * 30),
            avgQuarterlyPct: round2(avgDailyPct * 91.25),
            avgYearlyPct: round2(avgDailyPct * 365),
            avgHourlyBurnPct: round2(avgDailyPct / 24),
            trend,
            habit,
            avgCycleUsedPct,
            avgCycleLeftoverPct,
            cyclesTotal,
            cyclesOptimal,
            cyclesWasteOver5,
            cyclesExhausted,
            peakDay,
            peakHour,
            peakWeekday,
            totalBurstHits85,
            partnerTotals: {
                claudeSpendPct: round2(totalClaudeSpendPct),
                gptSpendPct: round2(totalGptSpendPct),
            },
        },
        buckets,
        cycles,
        byWeekday,
        byHour,
        heatmap,
    };

    if (exportFmt === 'json') {
        return jsonResponse(payload, 200, request, {
            'Content-Disposition': `attachment; filename="quota-stats-${fromYmd}-to-${toYmd}.json"`,
        });
    }

    if (exportFmt === 'csv') {
        const headers = ['period_key', 'label', 'days_count', 'google_spend_pct', 'avg_daily_pct', 'peak_5h_pct', 'burst_hits_85', 'claude_spend_pct', 'gpt_spend_pct'];
        const lines = [headers.join(',')];
        for (const b of buckets) {
            lines.push([
                b.key,
                b.label,
                b.daysCount,
                b.spendPct,
                b.avgDailyPct,
                b.peak5hPct,
                b.burstHits85,
                b.claudeSpendPct,
                b.gptSpendPct,
            ].map(escapeCsvCell).join(','));
        }
        return new Response(lines.join('\n'), {
            status: 200,
            headers: {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="quota-stats-${fromYmd}-to-${toYmd}-${granularity}.csv"`,
                ...SECURITY_HEADERS,
                ...getCorsHeaders(request),
            },
        });
    }

    return jsonResponse(payload, 200, request);
}
