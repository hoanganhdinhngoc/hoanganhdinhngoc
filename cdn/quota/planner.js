(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.QuotaPlanner = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const HOUR_MS = 3600 * 1000;
    const DAY_MS = 24 * HOUR_MS;
    const WEEK_MS = 7 * DAY_MS;

    const DEFAULT_SETTINGS = {
        targetEndPct: 97.5,
        activeStartHour: 0,
        activeEndHour: 24,
        weekendWeight: 1.0,
        pollIntervalSec: 30,
    };

    function round2(n) {
        return Math.round(n * 100) / 100;
    }

    function round1(n) {
        return Math.round(n * 10) / 10;
    }

    function clampPct(val) {
        const n = Number(val);
        if (!Number.isFinite(n)) return null;
        return round2(Math.min(100, Math.max(0, n)));
    }

    function parseIsoOrRelativeTime(raw, nowMs = Date.now()) {
        if (!raw) return null;
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            return new Date(raw > 1e12 ? raw : raw * 1000).toISOString();
        }
        if (typeof raw !== 'string') return null;
        const trimmed = raw.trim();
        if (!trimmed) return null;

        const parsed = Date.parse(trimmed);
        if (!Number.isNaN(parsed)) {
            return new Date(parsed).toISOString();
        }

        let totalMs = 0;
        let matched = false;
        const re = /(\d+(?:\.\d+)?)\s*(d|day|days|ngày|h|hr|hrs|hour|hours|giờ|m|min|mins|minute|minutes|phút|s|sec|secs|giây)/gi;
        let m;
        while ((m = re.exec(trimmed)) !== null) {
            matched = true;
            const val = parseFloat(m[1]);
            const unit = m[2].toLowerCase();
            if (unit.startsWith('d') || unit === 'ngày') totalMs += val * DAY_MS;
            else if (unit.startsWith('h') || unit === 'giờ') totalMs += val * HOUR_MS;
            else if (unit.startsWith('m') || unit === 'phút') totalMs += val * 60000;
            else if (unit.startsWith('s') || unit === 'giây') totalMs += val * 1000;
        }
        return matched ? new Date(nowMs + totalMs).toISOString() : null;
    }

    function toPctFromBucket(bucket) {
        if (!bucket || typeof bucket !== 'object') return { remainingPct: null, usedPct: null };
        let remaining = null;
        let used = null;

        if (bucket.remaining_fraction != null) {
            const f = Number(bucket.remaining_fraction);
            if (Number.isFinite(f)) remaining = f <= 1 ? f * 100 : f;
        } else if (bucket.remainingFraction != null) {
            const f = Number(bucket.remainingFraction);
            if (Number.isFinite(f)) remaining = f <= 1 ? f * 100 : f;
        } else if (bucket.remaining_pct != null) {
            remaining = Number(bucket.remaining_pct);
        } else if (bucket.remainingPct != null) {
            remaining = Number(bucket.remainingPct);
        } else if (bucket.remaining_percentage != null) {
            remaining = Number(bucket.remaining_percentage);
        } else if (bucket.remaining != null && typeof bucket.remaining !== 'object') {
            const r = Number(bucket.remaining);
            if (Number.isFinite(r)) {
                const limit = Number(bucket.limit || bucket.total || bucket.quota);
                remaining = limit > 0 && r > 100 ? (r / limit) * 100 : (r <= 1 && !String(bucket.unit || '').includes('%') ? r * 100 : r);
            }
        }

        if (bucket.used_fraction != null) {
            const f = Number(bucket.used_fraction);
            if (Number.isFinite(f)) used = f <= 1 ? f * 100 : f;
        } else if (bucket.used_pct != null) {
            used = Number(bucket.used_pct);
        } else if (bucket.usedPct != null) {
            used = Number(bucket.usedPct);
        } else if (bucket.used != null && typeof bucket.used !== 'object') {
            const u = Number(bucket.used);
            if (Number.isFinite(u)) {
                const limit = Number(bucket.limit || bucket.total || bucket.quota);
                used = limit > 0 && u > 100 ? (u / limit) * 100 : (u <= 1 && !String(bucket.unit || '').includes('%') ? u * 100 : u);
            }
        }

        if (remaining !== null && used === null) used = 100 - remaining;
        if (used !== null && remaining === null) remaining = 100 - used;

        return {
            remainingPct: clampPct(remaining),
            usedPct: clampPct(used),
        };
    }

    function classifyWindowType(bucket, resetAt, nowMs) {
        const hint = `${bucket.id || ''} ${bucket.name || ''} ${bucket.label || ''} ${bucket.window || ''} ${bucket.period || ''} ${bucket.type || ''}`.toLowerCase();
        if (/5\s*h|five.?hour|5_hour|session|burst|short/.test(hint)) return 'fiveHour';
        if (/week|7\s*d|weekly|168\s*h/.test(hint)) return 'weekly';

        if (resetAt) {
            const diffHours = (Date.parse(resetAt) - nowMs) / HOUR_MS;
            if (diffHours <= 6.25) return 'fiveHour';
            return 'weekly';
        }
        return 'weekly';
    }

    function classifyProviderGroup(text) {
        const t = String(text || '').toLowerCase();
        if (/gemini|google|neon|carbon|hydrogen|orchestrator|flash|pro/.test(t) && !/claude|gpt|astra|anthropic|openai/.test(t)) {
            return { id: 'google', label: 'Google Gemini', provider: 'Google', isGoogle: true };
        }
        if (/claude|anthropic|opus|sonnet|haiku/.test(t) && /gpt|astra|openai/.test(t)) {
            return { id: 'claude-gpt', label: 'Claude & GPT', provider: 'Anthropic / OpenAI', isGoogle: false };
        }
        if (/claude|anthropic|opus|sonnet|haiku/.test(t)) {
            return { id: 'claude', label: 'Claude (Opus / Sonnet)', provider: 'Anthropic', isGoogle: false };
        }
        if (/gpt|astra|openai|sol|o1|o3|o4/.test(t)) {
            return { id: 'gpt-astra', label: 'GPT Astra', provider: 'OpenAI', isGoogle: false };
        }
        const slug = t.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'partner';
        return { id: slug, label: String(text || 'Partner Model').trim(), provider: 'Partner', isGoogle: false };
    }

    function parsePlainTextUsage(text, nowMs = Date.now()) {
        const lines = String(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        const google = {
            label: 'Google Gemini',
            models: ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen'],
            weekly: { remainingPct: null, usedPct: null, resetAt: null },
            fiveHour: { remainingPct: null, usedPct: null, resetAt: null },
        };
        const othersMap = new Map();
        let activeProvider = null;

        for (const line of lines) {
            const lower = line.toLowerCase();
            if (/gemini|google|neon|carbon|hydrogen/.test(lower) && !/claude|gpt|astra/.test(lower)) {
                activeProvider = { id: 'google', label: 'Google Gemini', provider: 'Google', isGoogle: true };
            } else if (/claude|anthropic|opus|sonnet/.test(lower)) {
                activeProvider = { id: 'claude', label: 'Claude (Opus / Sonnet)', provider: 'Anthropic', isGoogle: false };
            } else if (/gpt|astra|openai|sol/.test(lower)) {
                activeProvider = { id: 'gpt-astra', label: 'GPT Astra', provider: 'OpenAI', isGoogle: false };
            }

            const pctMatch = line.match(/(\d+(?:\.\d+)?)\s*%/);
            if (!pctMatch) continue;

            const pctVal = clampPct(parseFloat(pctMatch[1]));
            const isUsedWord = /used|đã dùng|đã tiêu|consumed/.test(lower) && !/remain|left|còn/.test(lower);
            const remainingPct = isUsedWord ? clampPct(100 - pctVal) : pctVal;
            const usedPct = clampPct(100 - remainingPct);

            const resetMatch = line.match(/(?:resets?(?:\s+in|\s+at)?|còn|reset)\s*:?\s*([0-9dhm\s:TZ.-]+)/i);
            const resetAt = resetMatch ? parseIsoOrRelativeTime(resetMatch[1], nowMs) : null;
            const winType = /5\s*h|five|session/.test(lower)
                ? 'fiveHour'
                : (/week|7\s*d|tuần/.test(lower) ? 'weekly' : classifyWindowType({ id: line }, resetAt, nowMs));

            const cls = activeProvider || classifyProviderGroup(line);
            if (cls.isGoogle) {
                google[winType] = {
                    remainingPct,
                    usedPct,
                    resetAt: resetAt || google[winType].resetAt,
                };
            } else {
                if (!othersMap.has(cls.id)) {
                    othersMap.set(cls.id, {
                        id: cls.id,
                        label: cls.label,
                        provider: cls.provider,
                        weekly: { remainingPct: null, usedPct: null, resetAt: null },
                        fiveHour: { remainingPct: null, usedPct: null, resetAt: null },
                    });
                }
                const entry = othersMap.get(cls.id);
                entry[winType] = { remainingPct, usedPct, resetAt: resetAt || entry[winType].resetAt };
            }
        }

        if (google.weekly.remainingPct === null && google.fiveHour.remainingPct === null && othersMap.size === 0) {
            throw new Error('Không nhận diện được định dạng JSON hoặc text từ `agy usage`.');
        }

        return {
            timestamp: new Date(nowMs).toISOString(),
            source: 'manual-text',
            plan: 'Google AI Pro',
            google,
            others: Array.from(othersMap.values()),
            credits: { overagesEnabled: null, balance: null },
        };
    }

    function parseAgyInput(input, nowMs = Date.now()) {
        let payload = input;
        if (typeof input === 'string') {
            const trimmed = input.trim();
            if (!trimmed) throw new Error('Dữ liệu đầu vào đang trống.');
            if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
                const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
                if (lines.length > 1) {
                    let candidate = null;
                    for (const line of lines) {
                        try {
                            const obj = JSON.parse(line);
                            if (obj?.command?.data || obj?.data?.groups || obj?.groups || obj?.buckets) {
                                candidate = obj;
                            } else if (!candidate) {
                                candidate = obj;
                            }
                        } catch {
                            // ignore
                        }
                    }
                    payload = candidate || JSON.parse(trimmed);
                } else {
                    payload = JSON.parse(trimmed);
                }
            } else {
                return parsePlainTextUsage(trimmed, nowMs);
            }
        }

        if (!payload || typeof payload !== 'object') {
            throw new Error('Payload không hợp lệ.');
        }

        // Canonical format
        if (payload.google && (payload.google.weekly || payload.google.fiveHour)) {
            const gw = payload.google.weekly || {};
            const gh = payload.google.fiveHour || {};
            const gwRem = clampPct(gw.remainingPct ?? (gw.usedPct != null ? 100 - gw.usedPct : null));
            const gwUsed = clampPct(gw.usedPct ?? (gwRem != null ? 100 - gwRem : null));
            const ghRem = clampPct(gh.remainingPct ?? (gh.usedPct != null ? 100 - gh.usedPct : null));
            const ghUsed = clampPct(gh.usedPct ?? (ghRem != null ? 100 - ghRem : null));

            return {
                timestamp: parseIsoOrRelativeTime(payload.timestamp, nowMs) || new Date(nowMs).toISOString(),
                source: payload.source || 'agy-cli',
                plan: payload.plan || 'Google AI Pro',
                google: {
                    label: payload.google.label || 'Google Gemini',
                    models: payload.google.models || ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen'],
                    weekly: {
                        remainingPct: gwRem,
                        usedPct: gwUsed,
                        resetAt: parseIsoOrRelativeTime(gw.resetAt, nowMs),
                    },
                    fiveHour: {
                        remainingPct: ghRem,
                        usedPct: ghUsed,
                        resetAt: parseIsoOrRelativeTime(gh.resetAt, nowMs),
                    },
                },
                others: Array.isArray(payload.others) ? payload.others.map(o => {
                    const ow = o.weekly || {};
                    const oh = o.fiveHour || {};
                    const owRem = clampPct(ow.remainingPct ?? (ow.usedPct != null ? 100 - ow.usedPct : null));
                    const owUsed = clampPct(ow.usedPct ?? (owRem != null ? 100 - owRem : null));
                    const ohRem = clampPct(oh.remainingPct ?? (oh.usedPct != null ? 100 - oh.usedPct : null));
                    const ohUsed = clampPct(oh.usedPct ?? (ohRem != null ? 100 - ohRem : null));
                    return {
                        id: o.id || String(o.label || 'partner').toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
                        label: o.label || o.id || 'Partner Model',
                        provider: o.provider || 'Partner',
                        weekly: { remainingPct: owRem, usedPct: owUsed, resetAt: parseIsoOrRelativeTime(ow.resetAt, nowMs) },
                        fiveHour: { remainingPct: ohRem, usedPct: ohUsed, resetAt: parseIsoOrRelativeTime(oh.resetAt, nowMs) },
                    };
                }) : [],
                credits: payload.credits || { overagesEnabled: null, balance: null },
            };
        }

        // Raw `agy usage --json` format
        const dataRoot = payload.command?.data || payload.data || payload;
        let groups = [];
        if (Array.isArray(dataRoot.groups)) {
            groups = dataRoot.groups;
        } else if (dataRoot.groups && typeof dataRoot.groups === 'object') {
            if (Array.isArray(dataRoot.groups.buckets)) {
                groups = [{ name: 'Model Quotas', buckets: dataRoot.groups.buckets }];
            } else {
                groups = Object.entries(dataRoot.groups).map(([key, val]) => ({
                    id: key,
                    name: val?.label || val?.name || key,
                    ...(typeof val === 'object' ? val : {}),
                }));
            }
        } else if (Array.isArray(dataRoot.buckets)) {
            groups = [{ name: 'Model Quotas', buckets: dataRoot.buckets }];
        } else if (Array.isArray(dataRoot.quotas)) {
            groups = dataRoot.quotas;
        } else if (Array.isArray(dataRoot.models)) {
            groups = dataRoot.models;
        }

        const google = {
            label: 'Google Gemini',
            models: ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen'],
            weekly: { remainingPct: null, usedPct: null, resetAt: null },
            fiveHour: { remainingPct: null, usedPct: null, resetAt: null },
        };
        const othersMap = new Map();

        for (const grp of groups) {
            const grpName = grp.label || grp.name || grp.group || grp.id || grp.model || '';
            const buckets = Array.isArray(grp.buckets) ? grp.buckets
                : Array.isArray(grp.limits) ? grp.limits
                : Array.isArray(grp.windows) ? grp.windows
                : [grp];

            for (const bucket of buckets) {
                const hint = `${grpName} ${bucket.label || ''} ${bucket.name || ''} ${bucket.model || ''} ${bucket.id || ''}`;
                const cls = classifyProviderGroup(hint);
                const resetAt = parseIsoOrRelativeTime(
                    bucket.reset_time || bucket.resetTime || bucket.reset_at || bucket.resetAt || bucket.resets_in || bucket.resetsIn,
                    nowMs
                );
                const winType = classifyWindowType(bucket, resetAt, nowMs);
                const pct = toPctFromBucket(bucket);
                if (pct.remainingPct === null && pct.usedPct === null) continue;

                if (cls.isGoogle) {
                    const target = google[winType];
                    if (target.remainingPct === null || pct.remainingPct < target.remainingPct) {
                        target.remainingPct = pct.remainingPct;
                        target.usedPct = pct.usedPct;
                        if (resetAt) target.resetAt = resetAt;
                    }
                } else {
                    if (!othersMap.has(cls.id)) {
                        othersMap.set(cls.id, {
                            id: cls.id,
                            label: cls.label,
                            provider: cls.provider,
                            weekly: { remainingPct: null, usedPct: null, resetAt: null },
                            fiveHour: { remainingPct: null, usedPct: null, resetAt: null },
                        });
                    }
                    const entry = othersMap.get(cls.id);
                    entry[winType] = {
                        remainingPct: pct.remainingPct,
                        usedPct: pct.usedPct,
                        resetAt: resetAt || entry[winType].resetAt,
                    };
                }
            }
        }

        if (google.weekly.remainingPct === null && google.fiveHour.remainingPct === null && othersMap.size === 0) {
            throw new Error('Không tìm thấy dữ liệu quota trong JSON.');
        }

        return {
            timestamp: new Date(nowMs).toISOString(),
            source: payload.source || 'agy-cli',
            plan: dataRoot.plan || dataRoot.tier || 'Google AI Pro',
            google,
            others: Array.from(othersMap.values()),
            credits: {
                overagesEnabled: dataRoot.credits?.overagesEnabled ?? dataRoot.use_g1_credits ?? null,
                balance: dataRoot.credits?.balance ?? null,
            },
        };
    }

    function getLocalDayStartMs(ms) {
        const d = new Date(ms);
        return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
    }

    function computeWeightedActiveHoursInInterval(startMs, endMs, activeStartHour, activeEndHour, weekendWeight) {
        if (endMs <= startMs) return 0;
        let total = 0;
        let cursor = getLocalDayStartMs(startMs);
        while (cursor < endMs) {
            const d = new Date(cursor);
            const dow = d.getDay();
            const isWeekend = dow === 0 || dow === 6;
            const weight = isWeekend ? weekendWeight : 1.0;

            const activeStart = cursor + activeStartHour * HOUR_MS;
            const activeEnd = cursor + activeEndHour * HOUR_MS;
            const overlapStart = Math.max(startMs, activeStart);
            const overlapEnd = Math.min(endMs, activeEnd);
            if (overlapEnd > overlapStart) {
                total += ((overlapEnd - overlapStart) / HOUR_MS) * weight;
            }
            cursor += DAY_MS;
        }
        return total;
    }

    function formatDayLabel(dayStartMs, todayStartMs, resetMs) {
        const d = new Date(dayStartMs);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const dayOfWeek = d.getDay();
        const wd = weekdayNames[dayOfWeek];
        const isToday = dayStartMs === todayStartMs;
        const resetDayStart = getLocalDayStartMs(resetMs - 1);
        const isResetDay = dayStartMs === resetDayStart;
        return {
            dateLabel: `${wd} ${dd}/${mm}`,
            dayOfWeek,
            ddMm: `${dd}/${mm}`,
            isToday,
            isResetDay,
        };
    }

    function computeGooglePlan(snapshot, history = [], rawSettings = {}, nowMs = Date.now()) {
        const settings = {
            targetEndPct: Math.min(100, Math.max(95, Number(rawSettings?.targetEndPct ?? DEFAULT_SETTINGS.targetEndPct))),
            activeStartHour: Math.min(23, Math.max(0, Number(rawSettings?.activeStartHour ?? DEFAULT_SETTINGS.activeStartHour))),
            activeEndHour: Math.min(24, Math.max(1, Number(rawSettings?.activeEndHour ?? DEFAULT_SETTINGS.activeEndHour))),
            weekendWeight: Math.min(2, Math.max(0.1, Number(rawSettings?.weekendWeight ?? DEFAULT_SETTINGS.weekendWeight))),
            pollIntervalSec: Number(rawSettings?.pollIntervalSec ?? DEFAULT_SETTINGS.pollIntervalSec),
        };
        if (settings.activeEndHour <= settings.activeStartHour) {
            settings.activeEndHour = Math.min(24, settings.activeStartHour + 1);
        }

        const google = snapshot?.google || {};
        const weekly = google.weekly || {};
        const fiveHour = google.fiveHour || {};

        const weeklyRemainingPct = clampPct(weekly.remainingPct ?? (weekly.usedPct != null ? 100 - weekly.usedPct : 100)) ?? 100;
        const weeklyUsedPct = clampPct(weekly.usedPct ?? (100 - weeklyRemainingPct)) ?? 0;

        const fiveHourRemainingPct = clampPct(fiveHour.remainingPct ?? (fiveHour.usedPct != null ? 100 - fiveHour.usedPct : 100)) ?? 100;
        const fiveHourUsedPct = clampPct(fiveHour.usedPct ?? (100 - fiveHourRemainingPct)) ?? 0;

        // Determine weekly reset timestamp
        let weeklyResetMs = weekly.resetAt ? Date.parse(weekly.resetAt) : NaN;
        if (Number.isNaN(weeklyResetMs) || weeklyResetMs <= nowMs) {
            // Default fallback: next Monday 00:00 local or 7d from now if past
            weeklyResetMs = nowMs + 4 * DAY_MS;
        }
        const cycleStartMs = weeklyResetMs - WEEK_MS;
        const remainingCycleMs = Math.max(0, weeklyResetMs - nowMs);
        const elapsedCycleMs = Math.max(0, nowMs - cycleStartMs);
        const elapsedCycleHours = Math.max(0.1, elapsedCycleMs / HOUR_MS);
        const remainingCycleHours = remainingCycleMs / HOUR_MS;
        const cycleProgressPct = round2(Math.min(100, Math.max(0, (elapsedCycleMs / WEEK_MS) * 100)));

        let fiveHourResetMs = fiveHour.resetAt ? Date.parse(fiveHour.resetAt) : NaN;
        if (Number.isNaN(fiveHourResetMs) || fiveHourResetMs <= nowMs) {
            fiveHourResetMs = nowMs + 5 * HOUR_MS;
        }
        const fiveHourRemainingMs = Math.max(0, fiveHourResetMs - nowMs);

        // Filter history points belonging to current weekly cycle
        const cycleHistory = (Array.isArray(history) ? history : [])
            .map(pt => ({
                tMs: typeof pt.t === 'number' ? pt.t : Date.parse(pt.t),
                gw: pt.gw != null ? Number(pt.gw) : null,
                g5: pt.g5 != null ? Number(pt.g5) : null,
            }))
            .filter(pt => !Number.isNaN(pt.tMs) && pt.gw !== null && pt.tMs >= cycleStartMs - 60000 && pt.tMs <= nowMs + 60000)
            .sort((a, b) => a.tMs - b.tMs);

        // Determine today's start baseline
        const todayStartMs = getLocalDayStartMs(nowMs);
        const todayEndMs = todayStartMs + DAY_MS;
        let todayStartUsedPct = null;
        let todayBaselineSource = 'estimated';

        if (rawSettings?.todayStartUsedOverride != null && Number.isFinite(Number(rawSettings.todayStartUsedOverride))) {
            todayStartUsedPct = clampPct(rawSettings.todayStartUsedOverride);
            todayBaselineSource = 'manual';
        } else if (cycleStartMs >= todayStartMs) {
            todayStartUsedPct = 0;
            todayBaselineSource = 'cycle-start';
        } else {
            const beforeToday = cycleHistory.filter(p => p.tMs <= todayStartMs);
            if (beforeToday.length > 0) {
                todayStartUsedPct = clampPct(beforeToday[beforeToday.length - 1].gw);
                todayBaselineSource = 'history';
            } else {
                const todayPts = cycleHistory.filter(p => p.tMs > todayStartMs);
                if (todayPts.length > 0) {
                    todayStartUsedPct = clampPct(todayPts[0].gw);
                    todayBaselineSource = 'first-today';
                } else {
                    const elapsedBeforeToday = Math.max(0, todayStartMs - cycleStartMs);
                    const ratio = elapsedCycleMs > 0 ? elapsedBeforeToday / elapsedCycleMs : 0;
                    todayStartUsedPct = round2(weeklyUsedPct * ratio);
                    todayBaselineSource = 'estimated';
                }
            }
        }

        // Build Day-by-Day Roadmap from Today (or cycleStart if later) through Weekly Reset
        const planWindowStartMs = Math.max(todayStartMs, cycleStartMs);
        const daySlices = [];
        let dayCursor = getLocalDayStartMs(planWindowStartMs);
        while (dayCursor < weeklyResetMs) {
            const segStart = Math.max(planWindowStartMs, dayCursor);
            const segEnd = Math.min(weeklyResetMs, dayCursor + DAY_MS);
            if (segEnd > segStart) {
                const weightedHours = computeWeightedActiveHoursInInterval(
                    segStart,
                    segEnd,
                    settings.activeStartHour,
                    settings.activeEndHour,
                    settings.weekendWeight
                );
                const rawHours = (segEnd - segStart) / HOUR_MS;
                const labels = formatDayLabel(dayCursor, todayStartMs, weeklyResetMs);
                daySlices.push({
                    dayStartMs: dayCursor,
                    segStartMs: segStart,
                    segEndMs: segEnd,
                    rawHours: round2(rawHours),
                    weightedHours: round2(weightedHours),
                    ...labels,
                });
            }
            dayCursor += DAY_MS;
        }

        const totalWeightedHours = daySlices.reduce((acc, s) => acc + s.weightedHours, 0);
        const totalRawHours = daySlices.reduce((acc, s) => acc + s.rawHours, 0);
        const budgetFromTodayStart = Math.max(0, settings.targetEndPct - todayStartUsedPct);

        let runningCumulative = todayStartUsedPct;
        const roadmap = daySlices.map((slice) => {
            const share = totalWeightedHours > 0
                ? slice.weightedHours / totalWeightedHours
                : (totalRawHours > 0 ? slice.rawHours / totalRawHours : 1 / Math.max(1, daySlices.length));
            const plannedSpendPct = round2(budgetFromTodayStart * share);
            runningCumulative = round2(Math.min(100, runningCumulative + plannedSpendPct));
            return {
                ...slice,
                plannedSpendPct,
                cumulativeTargetPct: runningCumulative,
            };
        });

        const todaySlice = roadmap.find(r => r.isToday) || roadmap[0] || {
            plannedSpendPct: round2(Math.max(0, settings.targetEndPct - weeklyUsedPct)),
            segEndMs: Math.min(weeklyResetMs, todayEndMs),
        };

        const todayTargetPct = round2(todaySlice.plannedSpendPct);
        const usedTodayPct = round2(Math.max(0, weeklyUsedPct - todayStartUsedPct));
        const remainingTodayPct = round2(todayTargetPct - usedTodayPct);

        const todayRemainingWindowEnd = Math.min(weeklyResetMs, todayEndMs);
        const remainingActiveHoursToday = Math.max(
            0,
            computeWeightedActiveHoursInInterval(
                nowMs,
                todayRemainingWindowEnd,
                settings.activeStartHour,
                settings.activeEndHour,
                settings.weekendWeight
            )
        );
        const remainingClockHoursToday = Math.max(0, (todayRemainingWindowEnd - nowMs) / HOUR_MS);

        const requiredHourlyPaceToday = remainingTodayPct > 0 && remainingActiveHoursToday > 0.05
            ? round2(remainingTodayPct / remainingActiveHoursToday)
            : (remainingTodayPct > 0 ? round2(remainingTodayPct) : 0);

        // Re-planned budget from NOW until reset (used for projected curve & tomorrow adjustment)
        const remainingBudgetToTarget = round2(Math.max(0, settings.targetEndPct - weeklyUsedPct));
        const remainingWeightedHoursFromNow = Math.max(
            0.1,
            computeWeightedActiveHoursInInterval(
                nowMs,
                weeklyResetMs,
                settings.activeStartHour,
                settings.activeEndHour,
                settings.weekendWeight
            )
        );
        const requiredAvgDailyPaceFromNow = remainingCycleHours > 0
            ? round2((remainingBudgetToTarget / remainingCycleHours) * 24)
            : 0;

        // Burn rate & end-of-week projection
        const avgHourlyBurnPct = elapsedCycleHours > 0 ? weeklyUsedPct / elapsedCycleHours : 0;
        const avgDailyBurnPct = round2(avgHourlyBurnPct * 24);

        // Recent 24h burn rate if available
        let recent24hDailyBurnPct = null;
        if (cycleHistory.length >= 2) {
            const targetPast = nowMs - DAY_MS;
            let ref = cycleHistory[0];
            for (const p of cycleHistory) {
                if (p.tMs <= targetPast) ref = p;
            }
            const spanHours = (nowMs - ref.tMs) / HOUR_MS;
            if (spanHours >= 0.5) {
                const delta = Math.max(0, weeklyUsedPct - ref.gw);
                recent24hDailyBurnPct = round2((delta / spanHours) * 24);
            }
        }

        const projectedEndUsedPctRaw = weeklyUsedPct + avgHourlyBurnPct * remainingCycleHours;
        const projectedEndUsedPct = round2(Math.min(130, projectedEndUsedPctRaw));
        const projectedLeftoverPct = round2(Math.max(0, 100 - projectedEndUsedPctRaw));
        const projectedDepletionAt = projectedEndUsedPctRaw > 100 && avgHourlyBurnPct > 0
            ? new Date(nowMs + ((100 - weeklyUsedPct) / avgHourlyBurnPct) * HOUR_MS).toISOString()
            : null;

        // Verdict status
        let status = 'OPTIMAL';
        let statusLabel = 'TỐI ƯU · ĐÚNG TIẾN ĐỘ';
        let statusDetail = `Dự kiến dùng ${Math.min(100, projectedEndUsedPct).toFixed(1)}% trước khi reset tuần (dư ${projectedLeftoverPct.toFixed(1)}% ≤ 5%).`;
        let earlyDepletionHours = 0;

        if (weeklyRemainingPct <= 0.1) {
            status = 'EXHAUSTED';
            statusLabel = 'ĐÃ CẠN QUOTA TUẦN';
            statusDetail = 'Quota tuần Google đã hết 100%. Cần đợi đến mốc reset tuần hoặc bật AI Credit Overages.';
        } else if (projectedEndUsedPctRaw > 100.5) {
            earlyDepletionHours = projectedDepletionAt ? Math.max(0, round1((weeklyResetMs - Date.parse(projectedDepletionAt)) / HOUR_MS)) : 0;
            status = 'DEPLETION_RISK';
            statusLabel = 'NGUY CƠ HẾT SỚM';
            statusDetail = `Với tốc độ hiện tại (${avgDailyBurnPct.toFixed(1)}%/ngày), anh sẽ cạn 100% trước mốc reset khoảng ${earlyDepletionHours.toFixed(0)}h. Cần hạ nhịp xuống ~${requiredAvgDailyPaceFromNow.toFixed(1)}%/ngày.`;
        } else if (projectedLeftoverPct > 5.0) {
            status = 'WASTE_RISK';
            statusLabel = 'NGUY CƠ THỪA > 5%';
            statusDetail = `Nếu giữ tốc độ hiện tại (${avgDailyBurnPct.toFixed(1)}%/ngày), cuối tuần sẽ còn dư ${projectedLeftoverPct.toFixed(1)}% (> 5%). Cần tăng lên ~${requiredAvgDailyPaceFromNow.toFixed(1)}%/ngày.`;
        }

        // 5-hour window advisory
        const num5hWindowsLeftToday = remainingClockHoursToday > 0
            ? Math.max(1, Math.ceil((todayRemainingWindowEnd - fiveHourResetMs) / (5 * HOUR_MS)) + 1)
            : 0;
        let fiveHourAdvisory = '';
        let fiveHourAlertLevel = 'ok';
        if (fiveHourRemainingPct <= 5) {
            fiveHourAlertLevel = 'low';
            fiveHourAdvisory = `Quota 5h chỉ còn ${fiveHourRemainingPct.toFixed(0)}% — nên đợi reset 5h rồi chạy tiếp tác vụ nặng.`;
        } else if (remainingTodayPct <= 0) {
            fiveHourAlertLevel = 'done';
            fiveHourAdvisory = `Đã đạt đủ chỉ tiêu hôm nay. Quota 5h còn ${fiveHourRemainingPct.toFixed(0)}% có thể dùng dự phòng hoặc giữ sang ngày mai.`;
        } else {
            fiveHourAdvisory = `Quota 5h còn ${fiveHourRemainingPct.toFixed(0)}% (còn ~${num5hWindowsLeftToday} nhịp 5h trước hết ngày) — thoải mái đốt thêm ${remainingTodayPct.toFixed(1)}% quota tuần hôm nay.`;
        }

        // Trajectory Lines for Main Weekly Chart
        const idealLine = [];
        for (let i = 0; i <= 7; i++) {
            const t = cycleStartMs + i * DAY_MS;
            const wHours = computeWeightedActiveHoursInInterval(
                cycleStartMs,
                t,
                settings.activeStartHour,
                settings.activeEndHour,
                settings.weekendWeight
            );
            const totalCycleW = Math.max(
                0.1,
                computeWeightedActiveHoursInInterval(
                    cycleStartMs,
                    weeklyResetMs,
                    settings.activeStartHour,
                    settings.activeEndHour,
                    settings.weekendWeight
                )
            );
            idealLine.push({ t, y: round2((wHours / totalCycleW) * settings.targetEndPct) });
        }

        const actualLine = cycleHistory.map(pt => ({ t: pt.tMs, y: round2(pt.gw) }));
        if (actualLine.length === 0 || nowMs - actualLine[actualLine.length - 1].t > 30000) {
            actualLine.push({ t: nowMs, y: weeklyUsedPct });
        }
        const leadInLine = actualLine.length > 0 && actualLine[0].t > cycleStartMs + HOUR_MS
            ? [{ t: cycleStartMs, y: 0 }, actualLine[0]]
            : [];

        // Replanned line from NOW through each remaining day's end to targetEndPct
        const replannedLine = [{ t: nowMs, y: weeklyUsedPct }];
        let remFromNow = remainingBudgetToTarget;
        let cumFromNow = weeklyUsedPct;
        const futureSlices = [];
        let fCursor = getLocalDayStartMs(nowMs);
        while (fCursor < weeklyResetMs) {
            const sStart = Math.max(nowMs, fCursor);
            const sEnd = Math.min(weeklyResetMs, fCursor + DAY_MS);
            if (sEnd > sStart) {
                const wh = computeWeightedActiveHoursInInterval(
                    sStart,
                    sEnd,
                    settings.activeStartHour,
                    settings.activeEndHour,
                    settings.weekendWeight
                );
                futureSlices.push({ sEnd, wh });
            }
            fCursor += DAY_MS;
        }
        const sumFutureWh = futureSlices.reduce((a, b) => a + b.wh, 0);
        for (const fs of futureSlices) {
            const share = sumFutureWh > 0 ? fs.wh / sumFutureWh : 1 / futureSlices.length;
            cumFromNow = round2(Math.min(100, cumFromNow + remFromNow * share));
            replannedLine.push({ t: fs.sEnd, y: cumFromNow });
        }

        // Projected line at current avg pace
        const projectedLine = [{ t: nowMs, y: weeklyUsedPct }];
        if (projectedEndUsedPctRaw > 100 && projectedDepletionAt) {
            projectedLine.push({ t: Date.parse(projectedDepletionAt), y: 100 });
            projectedLine.push({ t: weeklyResetMs, y: 100 });
        } else {
            projectedLine.push({ t: weeklyResetMs, y: round2(Math.min(100, projectedEndUsedPctRaw)) });
        }

        return {
            settings,
            nowMs,
            cycleStartMs,
            weeklyResetMs,
            fiveHourResetMs,
            weeklyRemainingPct,
            weeklyUsedPct,
            fiveHourRemainingPct,
            fiveHourUsedPct,
            fiveHourRemainingMs,
            remainingCycleMs,
            elapsedCycleHours: round1(elapsedCycleHours),
            remainingCycleHours: round1(remainingCycleHours),
            cycleProgressPct,
            todayStartUsedPct,
            todayBaselineSource,
            todayTargetPct,
            usedTodayPct,
            remainingTodayPct,
            remainingActiveHoursToday: round1(remainingActiveHoursToday),
            remainingClockHoursToday: round1(remainingClockHoursToday),
            requiredHourlyPaceToday,
            requiredAvgDailyPaceFromNow,
            avgDailyBurnPct,
            avgHourlyBurnPct: round2(avgHourlyBurnPct),
            recent24hDailyBurnPct,
            projectedEndUsedPct: round1(Math.min(100, projectedEndUsedPctRaw)),
            projectedLeftoverPct,
            projectedDepletionAt,
            targetLeftoverPct: round1(100 - settings.targetEndPct),
            status,
            statusLabel,
            statusDetail,
            earlyDepletionHours,
            num5hWindowsLeftToday,
            fiveHourAlertLevel,
            fiveHourAdvisory,
            roadmap,
            charts: {
                idealLine,
                leadInLine,
                actualLine,
                replannedLine,
                projectedLine,
            },
        };
    }

    function generateDemoData(nowMs = Date.now()) {
        // Simulated 4 days into a 7-day Pro cycle, with realistic 5h sawtooth and partner usage
        const cycleStartMs = nowMs - 4.15 * DAY_MS;
        const weeklyResetMs = cycleStartMs + WEEK_MS;
        const fiveHourResetMs = nowMs + 2.45 * HOUR_MS;

        const history = [];
        const totalSteps = 72;
        const stepMs = (nowMs - cycleStartMs) / totalSteps;

        for (let i = 0; i <= totalSteps; i++) {
            const t = Math.round(cycleStartMs + i * stepMs);
            const progress = i / totalSteps; // 0 -> 1 over 4.15 days
            // Realistic slight wave burn: reaches ~54.5% at 4.15 days
            const wave = Math.sin(i * 0.45) * 1.4;
            const gw = clampPct(Math.min(54.5, Math.max(0, progress * 54.5 + (i > 0 && i < totalSteps ? wave : 0))));
            // 5h sawtooth: cycles every ~5h
            const hoursIn = (t - cycleStartMs) / HOUR_MS;
            const phase5h = (hoursIn % 5) / 5;
            const g5 = clampPct(i === totalSteps ? 38 : Math.min(92, phase5h * 78 + (Math.sin(i) * 8 + 10)));

            const claudeW = clampPct(progress * 31.2 + Math.sin(i * 0.25) * 0.6);
            const claudeH = clampPct((hoursIn % 5) / 5 * 55 + 5);
            const gptW = clampPct(progress * 18.6 + Math.cos(i * 0.2) * 0.4);
            const gptH = clampPct((hoursIn % 5) / 5 * 35 + 4);

            history.push({
                t: new Date(t).toISOString(),
                gw,
                g5,
                gwr: new Date(weeklyResetMs).toISOString(),
                g5r: new Date(fiveHourResetMs).toISOString(),
                others: {
                    claude: { w: claudeW, h: claudeH },
                    'gpt-astra': { w: gptW, h: gptH },
                },
            });
        }

        const latestSnapshot = {
            timestamp: new Date(nowMs).toISOString(),
            source: 'demo-preview',
            plan: 'Google AI Pro',
            google: {
                label: 'Google Gemini',
                models: ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen'],
                weekly: {
                    remainingPct: 45.5,
                    usedPct: 54.5,
                    resetAt: new Date(weeklyResetMs).toISOString(),
                },
                fiveHour: {
                    remainingPct: 62.0,
                    usedPct: 38.0,
                    resetAt: new Date(fiveHourResetMs).toISOString(),
                },
            },
            others: [
                {
                    id: 'claude',
                    label: 'Claude (Opus / Sonnet)',
                    provider: 'Anthropic',
                    weekly: {
                        remainingPct: 68.8,
                        usedPct: 31.2,
                        resetAt: new Date(weeklyResetMs + 14 * HOUR_MS).toISOString(),
                    },
                    fiveHour: {
                        remainingPct: 74.0,
                        usedPct: 26.0,
                        resetAt: new Date(nowMs + 3.2 * HOUR_MS).toISOString(),
                    },
                },
                {
                    id: 'gpt-astra',
                    label: 'GPT Astra',
                    provider: 'OpenAI',
                    weekly: {
                        remainingPct: 81.4,
                        usedPct: 18.6,
                        resetAt: new Date(weeklyResetMs + 22 * HOUR_MS).toISOString(),
                    },
                    fiveHour: {
                        remainingPct: 86.0,
                        usedPct: 14.0,
                        resetAt: new Date(nowMs + 4.1 * HOUR_MS).toISOString(),
                    },
                },
            ],
            credits: { overagesEnabled: false, balance: null },
        };

        return { latest: latestSnapshot, history };
    }

    return {
        DEFAULT_SETTINGS,
        parseAgyInput,
        computeGooglePlan,
        generateDemoData,
        clampPct,
    };
}));
