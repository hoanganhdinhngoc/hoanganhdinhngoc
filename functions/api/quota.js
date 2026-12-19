/**
 * Cloudflare Pages Function — Antigravity Pro Quota Sync & Telemetry API
 * Route: /api/quota
 *
 * Bindings required in Cloudflare Pages Settings -> Bindings:
 *   KV Namespace: QUOTA_KV
 *   Secret env var: QUOTA_SYNC_SECRET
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

const MAX_HISTORY_POINTS = 2000;
const MAX_HISTORY_DAYS = 14;
const DEDUP_WINDOW_MS = 60 * 1000;

function getCorsHeaders(request) {
    const origin = request.headers.get('Origin') || '';
    const headers = {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Quota-Secret',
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

function jsonResponse(data, status, request) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...SECURITY_HEADERS,
            ...getCorsHeaders(request),
        },
    });
}

function constantTimeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const enc = new TextEncoder();
    const bytesA = enc.encode(a);
    const bytesB = enc.encode(b);
    const len = Math.max(bytesA.length, bytesB.length);
    let diff = bytesA.length ^ bytesB.length;
    for (let i = 0; i < len; i++) {
        diff |= (bytesA[i] || 0) ^ (bytesB[i] || 0);
    }
    return diff === 0;
}

function extractAuthToken(request) {
    const auth = request.headers.get('Authorization') || '';
    if (auth.toLowerCase().startsWith('bearer ')) {
        return auth.slice(7).trim();
    }
    const headerSecret = request.headers.get('X-Quota-Secret') || '';
    return headerSecret.trim();
}

function clampPct(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return null;
    return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
}

function toPctFromBucket(bucket) {
    if (!bucket || typeof bucket !== 'object') return { remainingPct: null, usedPct: null };

    let remaining = null;
    let used = null;

    if (bucket.remaining_fraction !== undefined && bucket.remaining_fraction !== null) {
        const f = Number(bucket.remaining_fraction);
        if (Number.isFinite(f)) remaining = f <= 1 ? f * 100 : f;
    } else if (bucket.remainingFraction !== undefined && bucket.remainingFraction !== null) {
        const f = Number(bucket.remainingFraction);
        if (Number.isFinite(f)) remaining = f <= 1 ? f * 100 : f;
    } else if (bucket.remaining_pct !== undefined && bucket.remaining_pct !== null) {
        remaining = Number(bucket.remaining_pct);
    } else if (bucket.remainingPct !== undefined && bucket.remainingPct !== null) {
        remaining = Number(bucket.remainingPct);
    } else if (bucket.remaining_percentage !== undefined && bucket.remaining_percentage !== null) {
        remaining = Number(bucket.remaining_percentage);
    } else if (bucket.remaining !== undefined && bucket.remaining !== null && typeof bucket.remaining !== 'object') {
        const r = Number(bucket.remaining);
        if (Number.isFinite(r)) {
            const limit = Number(bucket.limit || bucket.total || bucket.quota);
            remaining = limit > 0 && r > 100 ? (r / limit) * 100 : (r <= 1 && !String(bucket.unit || '').includes('%') ? r * 100 : r);
        }
    }

    if (bucket.used_fraction !== undefined && bucket.used_fraction !== null) {
        const f = Number(bucket.used_fraction);
        if (Number.isFinite(f)) used = f <= 1 ? f * 100 : f;
    } else if (bucket.used_pct !== undefined && bucket.used_pct !== null) {
        used = Number(bucket.used_pct);
    } else if (bucket.usedPct !== undefined && bucket.usedPct !== null) {
        used = Number(bucket.usedPct);
    } else if (bucket.used !== undefined && bucket.used !== null && typeof bucket.used !== 'object') {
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

function parseIsoOrRelativeTime(raw, nowMs) {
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

    // Parse relative strings like "4h 22m", "5d 12h 30m"
    let totalMs = 0;
    let matched = false;
    const re = /(\d+(?:\.\d+)?)\s*(d|day|days|h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs)/gi;
    let m;
    while ((m = re.exec(trimmed)) !== null) {
        matched = true;
        const val = parseFloat(m[1]);
        const unit = m[2].toLowerCase();
        if (unit.startsWith('d')) totalMs += val * 86400000;
        else if (unit.startsWith('h')) totalMs += val * 3600000;
        else if (unit.startsWith('m')) totalMs += val * 60000;
        else if (unit.startsWith('s')) totalMs += val * 1000;
    }
    return matched ? new Date(nowMs + totalMs).toISOString() : null;
}

function classifyWindowType(bucket, resetAt, nowMs) {
    const hint = `${bucket.id || ''} ${bucket.name || ''} ${bucket.label || ''} ${bucket.window || ''} ${bucket.period || ''} ${bucket.type || ''}`.toLowerCase();
    if (/5\s*h|five.?hour|5_hour|session|burst|short/.test(hint)) return 'fiveHour';
    if (/week|7\s*d|weekly|168\s*h/.test(hint)) return 'weekly';

    if (resetAt) {
        const diffHours = (Date.parse(resetAt) - nowMs) / 3600000;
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
    return { id: slug, label: text || 'Partner Model', provider: 'Partner', isGoogle: false };
}

function extractAgyPayloadObject(rawInput) {
    if (typeof rawInput === 'string') {
        const trimmed = rawInput.trim();
        if (!trimmed) throw new Error('Empty payload');
        // Handle NDJSON stream-json by finding the command_result or last JSON line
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
                    // ignore non-json line
                }
            }
            if (candidate) return candidate;
        }
        return JSON.parse(trimmed);
    }
    return rawInput;
}

function normalizeQuotaPayload(rawInput, nowMs = Date.now()) {
    const payload = extractAgyPayloadObject(rawInput);
    if (!payload || typeof payload !== 'object') {
        throw new Error('Invalid JSON payload');
    }

    // Case 1: Already in canonical dashboard format
    if (payload.google && (payload.google.weekly || payload.google.fiveHour)) {
        const gWeekly = payload.google.weekly || {};
        const gFive = payload.google.fiveHour || {};
        const wRem = clampPct(gWeekly.remainingPct ?? (gWeekly.usedPct != null ? 100 - gWeekly.usedPct : null));
        const wUsed = clampPct(gWeekly.usedPct ?? (wRem != null ? 100 - wRem : null));
        const hRem = clampPct(gFive.remainingPct ?? (gFive.usedPct != null ? 100 - gFive.usedPct : null));
        const hUsed = clampPct(gFive.usedPct ?? (hRem != null ? 100 - hRem : null));

        const others = Array.isArray(payload.others) ? payload.others.map((o) => {
            const ow = o.weekly || {};
            const oh = o.fiveHour || {};
            const owRem = clampPct(ow.remainingPct ?? (ow.usedPct != null ? 100 - ow.usedPct : null));
            const owUsed = clampPct(ow.usedPct ?? (owRem != null ? 100 - owRem : null));
            const ohRem = clampPct(oh.remainingPct ?? (oh.usedPct != null ? 100 - oh.usedPct : null));
            const ohUsed = clampPct(oh.usedPct ?? (ohRem != null ? 100 - ohRem : null));
            return {
                id: String(o.id || o.label || 'partner').toLowerCase().replace(/[^a-z0-9-]+/g, '-'),
                label: o.label || o.id || 'Partner Model',
                provider: o.provider || 'Partner',
                weekly: {
                    remainingPct: owRem,
                    usedPct: owUsed,
                    resetAt: parseIsoOrRelativeTime(ow.resetAt, nowMs),
                },
                fiveHour: {
                    remainingPct: ohRem,
                    usedPct: ohUsed,
                    resetAt: parseIsoOrRelativeTime(oh.resetAt, nowMs),
                },
            };
        }) : [];

        return {
            timestamp: parseIsoOrRelativeTime(payload.timestamp, nowMs) || new Date(nowMs).toISOString(),
            source: payload.source || 'api',
            plan: payload.plan || 'Google AI Pro',
            google: {
                label: payload.google.label || 'Google Gemini',
                models: Array.isArray(payload.google.models) && payload.google.models.length
                    ? payload.google.models
                    : ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen'],
                weekly: {
                    remainingPct: wRem,
                    usedPct: wUsed,
                    resetAt: parseIsoOrRelativeTime(gWeekly.resetAt, nowMs),
                },
                fiveHour: {
                    remainingPct: hRem,
                    usedPct: hUsed,
                    resetAt: parseIsoOrRelativeTime(gFive.resetAt, nowMs),
                },
            },
            others,
            credits: payload.credits || { overagesEnabled: null, balance: null },
        };
    }

    // Case 2: Raw `agy usage --json` structure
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
            const bucketHint = `${grpName} ${bucket.label || ''} ${bucket.name || ''} ${bucket.model || ''} ${bucket.id || ''}`;
            const cls = classifyProviderGroup(bucketHint);
            const resetAt = parseIsoOrRelativeTime(
                bucket.reset_time || bucket.resetTime || bucket.reset_at || bucket.resetAt || bucket.resets_in || bucket.resetsIn,
                nowMs
            );
            const winType = classifyWindowType(bucket, resetAt, nowMs);
            const pct = toPctFromBucket(bucket);

            if (pct.remainingPct === null && pct.usedPct === null) continue;

            if (cls.isGoogle) {
                const target = google[winType];
                // Keep the lowest remainingPct if multiple Gemini sub-buckets map to same window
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
        throw new Error('Could not locate quota buckets in JSON payload');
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

function buildCompactHistoryPoint(snapshot) {
    const othersObj = {};
    for (const o of snapshot.others || []) {
        othersObj[o.id] = {
            w: o.weekly?.usedPct ?? null,
            h: o.fiveHour?.usedPct ?? null,
        };
    }
    return {
        t: snapshot.timestamp,
        gw: snapshot.google?.weekly?.usedPct ?? null,
        g5: snapshot.google?.fiveHour?.usedPct ?? null,
        gwr: snapshot.google?.weekly?.resetAt ?? null,
        g5r: snapshot.google?.fiveHour?.resetAt ?? null,
        others: othersObj,
    };
}

function sanitizeSettings(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const targetEndPct = Math.min(100, Math.max(95, Number(s.targetEndPct) || 97.5));
    const activeStartHour = Math.min(23, Math.max(0, Math.floor(Number(s.activeStartHour ?? 0))));
    const activeEndHour = Math.min(24, Math.max(activeStartHour + 1, Math.floor(Number(s.activeEndHour ?? 24))));
    const weekendWeight = Math.min(2, Math.max(0.1, Number(s.weekendWeight) || 1));
    const pollIntervalSec = Math.min(3600, Math.max(0, Math.floor(Number(s.pollIntervalSec ?? 30))));
    const lang = s.lang === 'vi' ? 'vi' : 'en';

    return {
        targetEndPct: Math.round(targetEndPct * 10) / 10,
        activeStartHour,
        activeEndHour,
        weekendWeight: Math.round(weekendWeight * 100) / 100,
        pollIntervalSec,
        lang,
        updatedAt: new Date().toISOString(),
    };
}

export async function onRequest(context) {
    const { request, env } = context;

    if (request.method === 'OPTIONS') {
        return new Response(null, {
            status: 204,
            headers: {
                ...SECURITY_HEADERS,
                ...getCorsHeaders(request),
            },
        });
    }

    const kv = env.QUOTA_KV;
    if (!kv) {
        return jsonResponse({ ok: false, error: 'KV binding QUOTA_KV is not configured.' }, 500, request);
    }

    if (request.method === 'GET') {
        const url = new URL(request.url);
        const daysParam = Number(url.searchParams.get('days') || MAX_HISTORY_DAYS);
        const days = Number.isFinite(daysParam) && daysParam > 0 ? Math.min(MAX_HISTORY_DAYS, daysParam) : MAX_HISTORY_DAYS;
        const cutoffMs = Date.now() - days * 86400000;

        const [latest, rawHistory, settings] = await Promise.all([
            kv.get('quota:latest', { type: 'json' }),
            kv.get('quota:history', { type: 'json' }),
            kv.get('quota:settings', { type: 'json' }),
        ]);

        const history = Array.isArray(rawHistory)
            ? rawHistory.filter((pt) => pt && Date.parse(pt.t) >= cutoffMs)
            : [];

        return jsonResponse({
            ok: true,
            serverTime: new Date().toISOString(),
            hasData: Boolean(latest),
            latest: latest || null,
            history,
            settings: settings || null,
        }, 200, request);
    }

    if (request.method === 'POST') {
        const expectedSecret = env.QUOTA_SYNC_SECRET;
        if (!expectedSecret) {
            return jsonResponse({ ok: false, error: 'QUOTA_SYNC_SECRET is not configured on server.' }, 500, request);
        }

        const providedToken = extractAuthToken(request);
        if (!providedToken || !constantTimeEqual(providedToken, expectedSecret)) {
            return jsonResponse({ ok: false, error: 'Unauthorized: invalid or missing sync secret.' }, 401, request);
        }

        let bodyText;
        try {
            bodyText = await request.text();
        } catch {
            return jsonResponse({ ok: false, error: 'Failed to read request body.' }, 400, request);
        }

        let bodyObj;
        try {
            bodyObj = extractAgyPayloadObject(bodyText);
        } catch (err) {
            return jsonResponse({ ok: false, error: `Invalid JSON body: ${err.message}` }, 400, request);
        }

        if (bodyObj && bodyObj.action === 'update_settings') {
            const cleanSettings = sanitizeSettings(bodyObj.settings);
            await kv.put('quota:settings', JSON.stringify(cleanSettings));
            return jsonResponse({ ok: true, serverTime: new Date().toISOString(), settings: cleanSettings }, 200, request);
        }

        if (bodyObj && bodyObj.action === 'clear_history') {
            const latest = await kv.get('quota:latest', { type: 'json' });
            const nextHistory = latest ? [buildCompactHistoryPoint(latest)] : [];
            await kv.put('quota:history', JSON.stringify(nextHistory));
            return jsonResponse({ ok: true, serverTime: new Date().toISOString(), historyCount: nextHistory.length }, 200, request);
        }

        let normalized;
        try {
            normalized = normalizeQuotaPayload(bodyObj, Date.now());
        } catch (err) {
            return jsonResponse({ ok: false, error: err.message }, 400, request);
        }

        const existingHistory = (await kv.get('quota:history', { type: 'json' })) || [];
        const cutoffMs = Date.now() - MAX_HISTORY_DAYS * 86400000;
        const filtered = Array.isArray(existingHistory)
            ? existingHistory.filter((pt) => pt && Date.parse(pt.t) >= cutoffMs)
            : [];

        const point = buildCompactHistoryPoint(normalized);
        const last = filtered[filtered.length - 1];
        const pointMs = Date.parse(point.t);
        const lastMs = last ? Date.parse(last.t) : 0;

        const sameValues = last &&
            last.gw === point.gw &&
            last.g5 === point.g5 &&
            JSON.stringify(last.others || {}) === JSON.stringify(point.others || {});

        if (sameValues && pointMs - lastMs < DEDUP_WINDOW_MS) {
            filtered[filtered.length - 1] = point;
        } else {
            filtered.push(point);
        }

        const trimmedHistory = filtered.length > MAX_HISTORY_POINTS
            ? filtered.slice(filtered.length - MAX_HISTORY_POINTS)
            : filtered;

        await Promise.all([
            kv.put('quota:latest', JSON.stringify(normalized)),
            kv.put('quota:history', JSON.stringify(trimmedHistory)),
        ]);

        // Non-fatal dual-write into Cloudflare D1 for long-term History Statistic
        let d1Synced = false;
        if (env.QUOTA_DB) {
            try {
                await writeSnapshotToD1(env.QUOTA_DB, point, last || null, normalized.source || 'agy-cli');
                d1Synced = true;
            } catch (err) {
                console.error('D1 dual-write failed:', err?.message || err);
            }
        }

        return jsonResponse({
            ok: true,
            serverTime: new Date().toISOString(),
            storedAt: normalized.timestamp,
            historyCount: trimmedHistory.length,
            d1Synced,
            latest: normalized,
        }, 200, request);
    }

    return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, request);
}

const LOCAL_TZ_OFFSET_MS = 7 * 3600 * 1000;

function getLocalParts(tsMs) {
    const d = new Date(tsMs + LOCAL_TZ_OFFSET_MS);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return {
        dateYmd: `${y}-${m}-${day}`,
        hourLocal: d.getUTCHours(),
        weekdayLocal: d.getUTCDay(),
    };
}

function positiveDelta(curr, prev, cycleChanged) {
    if (curr == null || !Number.isFinite(curr)) return 0;
    if (prev == null || !Number.isFinite(prev)) return 0;
    if (cycleChanged) return Math.max(0, curr);
    if (curr >= prev) return curr - prev;
    if (prev - curr > 5) return Math.max(0, curr);
    return 0;
}

async function writeSnapshotToD1(db, point, prevPoint, source) {
    const tsMs = Date.parse(point.t);
    if (!Number.isFinite(tsMs)) return;

    const { dateYmd, hourLocal, weekdayLocal } = getLocalParts(tsMs);
    const gw = point.gw != null ? Number(point.gw) : null;
    const g5 = point.g5 != null ? Number(point.g5) : null;
    const gwr = point.gwr || null;
    const g5r = point.g5r || null;
    const cycleId = gwr || null;

    const cw = point.others?.claude?.w != null ? Number(point.others.claude.w) : null;
    const ch = point.others?.claude?.h != null ? Number(point.others.claude.h) : null;
    const aw = point.others?.['gpt-astra']?.w != null ? Number(point.others['gpt-astra'].w) : null;
    const ah = point.others?.['gpt-astra']?.h != null ? Number(point.others['gpt-astra'].h) : null;

    const prevGw = prevPoint?.gw != null ? Number(prevPoint.gw) : null;
    const prevG5 = prevPoint?.g5 != null ? Number(prevPoint.g5) : null;
    const prevCw = prevPoint?.others?.claude?.w != null ? Number(prevPoint.others.claude.w) : null;
    const prevAw = prevPoint?.others?.['gpt-astra']?.w != null ? Number(prevPoint.others['gpt-astra'].w) : null;
    const prevCycleId = prevPoint?.gwr || null;

    const cycleChanged = Boolean(prevPoint && cycleId && prevCycleId && cycleId !== prevCycleId);
    const dG = prevPoint ? Math.round(positiveDelta(gw, prevGw, cycleChanged) * 1000) / 1000 : 0;
    const dC = prevPoint ? Math.round(positiveDelta(cw, prevCw, false) * 1000) / 1000 : 0;
    const dA = prevPoint ? Math.round(positiveDelta(aw, prevAw, false) * 1000) / 1000 : 0;
    const burstHit = (g5 != null && g5 >= 85 && (prevG5 == null || prevG5 < 85)) ? 1 : 0;

    const stmts = [
        db.prepare(
            `INSERT OR IGNORE INTO quota_snapshots
             (ts_ms, ts_iso, date_ymd, hour_local, weekday_local, google_week_used, google_5h_used, google_week_reset_at, google_5h_reset_at, cycle_id, claude_week_used, claude_5h_used, gpt_week_used, gpt_5h_used, others_json, source)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
            tsMs,
            new Date(tsMs).toISOString(),
            dateYmd,
            hourLocal,
            weekdayLocal,
            gw,
            g5,
            gwr,
            g5r,
            cycleId,
            cw,
            ch,
            aw,
            ah,
            JSON.stringify(point.others || {}),
            source
        ),
        db.prepare(
            `INSERT INTO daily_stats
             (date_ymd, spend_pct, end_week_used, peak_5h_used, burst_hits_85, claude_spend_pct, gpt_spend_pct, samples_count, last_ts_ms)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
             ON CONFLICT(date_ymd) DO UPDATE SET
               spend_pct = ROUND(daily_stats.spend_pct + excluded.spend_pct, 3),
               end_week_used = COALESCE(excluded.end_week_used, daily_stats.end_week_used),
               peak_5h_used = MAX(daily_stats.peak_5h_used, excluded.peak_5h_used),
               burst_hits_85 = daily_stats.burst_hits_85 + excluded.burst_hits_85,
               claude_spend_pct = ROUND(daily_stats.claude_spend_pct + excluded.claude_spend_pct, 3),
               gpt_spend_pct = ROUND(daily_stats.gpt_spend_pct + excluded.gpt_spend_pct, 3),
               samples_count = daily_stats.samples_count + 1,
               last_ts_ms = MAX(daily_stats.last_ts_ms, excluded.last_ts_ms)`
        ).bind(dateYmd, dG, gw, g5 ?? 0, burstHit, dC, dA, tsMs),
    ];

    if (cycleId) {
        const cycleStartIso = new Date(Date.parse(cycleId) - 7 * 86400000).toISOString();
        const usedVal = gw ?? 0;
        const leftoverVal = Math.round(Math.max(0, 100 - usedVal) * 100) / 100;
        stmts.push(
            db.prepare(
                `INSERT INTO weekly_cycles
                 (cycle_id, cycle_start_iso, cycle_reset_iso, max_used_pct, final_used_pct, leftover_pct, peak_5h_used, samples_count, first_ts_ms, last_ts_ms)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                 ON CONFLICT(cycle_id) DO UPDATE SET
                   max_used_pct = MAX(weekly_cycles.max_used_pct, excluded.max_used_pct),
                   final_used_pct = CASE WHEN excluded.last_ts_ms >= weekly_cycles.last_ts_ms THEN excluded.final_used_pct ELSE weekly_cycles.final_used_pct END,
                   leftover_pct = CASE WHEN excluded.last_ts_ms >= weekly_cycles.last_ts_ms THEN excluded.leftover_pct ELSE weekly_cycles.leftover_pct END,
                   peak_5h_used = MAX(weekly_cycles.peak_5h_used, excluded.peak_5h_used),
                   samples_count = weekly_cycles.samples_count + 1,
                   first_ts_ms = MIN(weekly_cycles.first_ts_ms, excluded.first_ts_ms),
                   last_ts_ms = MAX(weekly_cycles.last_ts_ms, excluded.last_ts_ms)`
            ).bind(cycleId, cycleStartIso, cycleId, usedVal, usedVal, leftoverVal, g5 ?? 0, tsMs, tsMs)
        );
    }

    await db.batch(stmts);
}
