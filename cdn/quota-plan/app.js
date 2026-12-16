(function () {
    'use strict';

    const STORAGE_KEYS = {
        theme: 'nier-quota-theme',
        sound: 'nier-quota-sound',
        secret: 'nier-quota-secret',
        apiOverride: 'nier-quota-api-url',
        localData: 'nier-quota-local-snapshot',
        settings: 'nier-quota-settings',
    };

    const state = {
        activeTab: 'google',
        range5h: '24h', // '24h' | '7d'
        mode: 'demo', // 'live' | 'local' | 'demo'
        snapshot: null,
        history: [],
        settings: { ...window.QuotaPlanner.DEFAULT_SETTINGS },
        lastFetchedAt: null,
        pollTimer: null,
        tickTimer: null,
        charts: {},
        soundEnabled: localStorage.getItem(STORAGE_KEYS.sound) === '1',
    };

    const $ = (id) => document.getElementById(id);

    function playSnd(id) {
        if (!state.soundEnabled) return;
        const el = $(id);
        if (!el) return;
        try {
            el.currentTime = 0;
            el.play().catch(() => {});
        } catch {
            // ignore autoplay blocks
        }
    }

    function getApiUrl() {
        const override = (localStorage.getItem(STORAGE_KEYS.apiOverride) || '').trim();
        if (override) return override;
        const host = window.location.hostname;
        if (host === 'hoanganhdinhngoc.io.vn' || host.endsWith('.hoanganhdinhngoc.pages.dev') || host === 'localhost' || host === '127.0.0.1') {
            return '/api/quota';
        }
        return 'https://hoanganhdinhngoc.io.vn/api/quota';
    }

    function formatDuration(ms, includeDays = true) {
        const totalSec = Math.max(0, Math.floor(ms / 1000));
        const days = Math.floor(totalSec / 86400);
        const hours = Math.floor((totalSec % 86400) / 3600);
        const mins = Math.floor((totalSec % 3600) / 60);
        const secs = totalSec % 60;
        const pad = (n) => String(n).padStart(2, '0');
        if (includeDays && days > 0) {
            return `${days}d ${pad(hours)}h ${pad(mins)}m`;
        }
        const totalHours = Math.floor(totalSec / 3600);
        return `${pad(totalHours)}:${pad(mins)}:${pad(secs)}`;
    }

    function formatDateTime(isoOrMs) {
        if (!isoOrMs) return '--';
        const d = new Date(isoOrMs);
        if (Number.isNaN(d.getTime())) return '--';
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const min = String(d.getMinutes()).padStart(2, '0');
        return `${dd}/${mm} ${hh}:${min}`;
    }

    function formatRelativeAge(isoOrMs) {
        if (!isoOrMs) return '--';
        const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoOrMs).getTime()) / 1000));
        if (diffSec < 60) return `${diffSec}s trước`;
        if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m trước`;
        if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h trước`;
        return `${Math.floor(diffSec / 86400)}d trước`;
    }

    function applyTheme(theme) {
        if (theme === 'dark') {
            document.documentElement.setAttribute('data-theme', 'dark');
            document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#201e1d');
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ccc6b0');
        }
        localStorage.setItem(STORAGE_KEYS.theme, theme);
        Object.values(state.charts).forEach(c => c && c.draw());
    }

    function loadSettings() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || 'null');
            if (saved && typeof saved === 'object') {
                state.settings = { ...window.QuotaPlanner.DEFAULT_SETTINGS, ...saved };
            }
        } catch {
            // ignore
        }
    }

    function syncFormInputs() {
        $('set-target-end').value = state.settings.targetEndPct;
        $('set-weekend-weight').value = state.settings.weekendWeight;
        $('set-active-start').value = state.settings.activeStartHour;
        $('set-active-end').value = state.settings.activeEndHour;
        $('set-poll-sec').value = String(state.settings.pollIntervalSec ?? 30);
        $('set-sound-enabled').value = state.soundEnabled ? '1' : '0';
        $('set-api-override').value = localStorage.getItem(STORAGE_KEYS.apiOverride) || '';
        $('input-sync-secret').value = localStorage.getItem(STORAGE_KEYS.secret) || '';
        $('collector-api-url').textContent = window.location.origin.startsWith('http')
            ? `${window.location.origin}/api/quota`
            : 'https://hoanganhdinhngoc.io.vn/api/quota';
    }

    function populateManualFormFromSnapshot() {
        const snap = state.snapshot;
        if (!snap) return;
        const g = snap.google || {};
        $('man-g-week-rem').value = g.weekly?.remainingPct ?? 100;
        $('man-g-week-reset').value = g.weekly?.resetAt || '4d 0h';
        $('man-g-5h-rem').value = g.fiveHour?.remainingPct ?? 100;
        $('man-g-5h-reset').value = g.fiveHour?.resetAt || '4h 0m';

        const claude = (snap.others || []).find(o => o.id === 'claude');
        const gpt = (snap.others || []).find(o => o.id === 'gpt-astra');
        $('man-claude-week').value = claude?.weekly?.remainingPct ?? 100;
        $('man-claude-5h').value = claude?.fiveHour?.remainingPct ?? 100;
        $('man-gpt-week').value = gpt?.weekly?.remainingPct ?? 100;
        $('man-gpt-5h').value = gpt?.fiveHour?.remainingPct ?? 100;
    }

    function updateStatusBadge() {
        const badge = $('live-badge');
        const shortEl = $('live-badge-short');
        const textEl = $('live-badge-text');
        const notice = $('notice-strip');

        badge.classList.remove('is-live', 'is-demo', 'is-error');
        if (state.mode === 'live') {
            badge.classList.add('is-live');
            shortEl.textContent = 'LIVE';
            textEl.textContent = 'CLOUDFLARE KV';
            notice.classList.add('hidden');
        } else if (state.mode === 'local') {
            badge.classList.add('is-demo');
            shortEl.textContent = 'LOCAL';
            textEl.textContent = 'CACHE TRÌNH DUYỆT';
            notice.classList.remove('hidden');
            $('notice-msg').textContent = 'Đang hiển thị dữ liệu lưu cục bộ trên trình duyệt này. Nhập Sync Secret để đồng bộ lên Cloudflare.';
        } else {
            badge.classList.add('is-demo');
            shortEl.textContent = 'DEMO';
            textEl.textContent = 'CHƯA NỐI SYNC';
            notice.classList.remove('hidden');
            $('notice-msg').innerHTML = 'Cloudflare KV chưa nhận snapshot thật từ <code>agy usage --json</code>. Bấm icon terminal để dán JSON hoặc nối cron 24/7.';
        }
    }

    function getBarColorClass(remainingPct) {
        if (remainingPct <= 10) return 'fill-red';
        if (remainingPct <= 25) return 'fill-amber';
        return 'fill-green';
    }

    function renderGoogleTab(plan) {
        const now = new Date(plan.nowMs);
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        $('today-date-pill').textContent = `${dd}/${mm}`;

        // Hero 1: Today's Plan
        $('kpi-today-target').textContent = `${plan.todayTargetPct.toFixed(1)}%`;
        $('kpi-today-used-tag').textContent = `Đã tiêu ${plan.usedTodayPct.toFixed(1)}%`;
        $('sub-target-end').textContent = `${plan.settings.targetEndPct.toFixed(1)}%`;
        $('sub-today-start').textContent = `${plan.todayStartUsedPct.toFixed(1)}%`;

        // Hero 2: Remaining Until EOD
        const remToday = plan.remainingTodayPct;
        const heroRemCard = $('card-today-remaining');
        heroRemCard.classList.remove('accent-green', 'accent-amber', 'accent-red', 'accent-cyan');
        if (remToday <= 0) {
            $('kpi-today-remaining').textContent = `ĐỦ (${remToday.toFixed(1)}%)`;
            $('kpi-today-pace-tag').textContent = 'Đạt chỉ tiêu';
            heroRemCard.classList.add('accent-cyan');
        } else {
            $('kpi-today-remaining').textContent = `+${remToday.toFixed(1)}%`;
            $('kpi-today-pace-tag').textContent = `${plan.requiredHourlyPaceToday.toFixed(2)}%/giờ`;
            heroRemCard.classList.add(plan.status === 'DEPLETION_RISK' ? 'accent-red' : 'accent-green');
        }

        const midnightMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0).getTime();
        $('eod-countdown').textContent = `EOD ${formatDuration(midnightMs - plan.nowMs, false)}`;
        $('sub-active-hours-left').textContent = `Còn ${plan.remainingActiveHoursToday.toFixed(1)}h hiệu lực`;
        $('sub-5h-fit').textContent = `5h còn ${plan.fiveHourRemainingPct.toFixed(0)}%`;

        // Weekly Gauge
        $('weekly-rem-pct').textContent = `${plan.weeklyRemainingPct.toFixed(1)}%`;
        $('weekly-used-pct').textContent = `${plan.weeklyUsedPct.toFixed(1)}%`;
        $('weekly-reset-clock').textContent = formatDuration(plan.remainingCycleMs, true);
        $('weekly-reset-exact').textContent = `Reset: ${formatDateTime(plan.weeklyResetMs)}`;
        $('cycle-elapsed-pct').textContent = `${plan.cycleProgressPct.toFixed(1)}%`;

        const wBar = $('weekly-bar-fill');
        wBar.style.width = `${plan.weeklyUsedPct}%`;
        wBar.className = `nier-bar-fill ${getBarColorClass(plan.weeklyRemainingPct)}`;
        const idealNowPct = Math.min(100, (plan.cycleProgressPct / 100) * plan.settings.targetEndPct);
        $('weekly-ideal-marker').style.left = `${idealNowPct}%`;

        // 5-Hour Gauge
        $('fiveh-rem-pct').textContent = `${plan.fiveHourRemainingPct.toFixed(1)}%`;
        $('fiveh-used-pct').textContent = `${plan.fiveHourUsedPct.toFixed(1)}%`;
        $('fiveh-reset-clock').textContent = formatDuration(plan.fiveHourRemainingMs, false);
        $('fiveh-reset-exact').textContent = `Reset lúc: ${formatDateTime(plan.fiveHourResetMs)}`;
        $('fiveh-window-note').textContent = plan.fiveHourRemainingPct <= 10 ? 'Gần chạm trần 5h' : 'Cửa sổ ổn định';

        const hBar = $('fiveh-bar-fill');
        hBar.style.width = `${plan.fiveHourUsedPct}%`;
        hBar.className = `nier-bar-fill ${getBarColorClass(plan.fiveHourRemainingPct)}`;

        // Verdict Bar
        const vBar = $('verdict-bar');
        vBar.className = `col-12 section verdict-bar status-${plan.status}`;
        $('verdict-badge').textContent = plan.statusLabel;
        $('verdict-text').textContent = plan.statusDetail;
        $('verdict-sub').textContent = `Dự kiến kết tuần: ${plan.projectedEndUsedPct.toFixed(1)}% (dư ${plan.projectedLeftoverPct.toFixed(1)}%)`;

        // Roadmap Table
        const remNeed = Math.max(0, plan.settings.targetEndPct - plan.weeklyUsedPct);
        $('roadmap-total-rem').textContent = `Còn cần tiêu: ${remNeed.toFixed(1)}%`;
        const tbody = $('roadmap-tbody');
        tbody.innerHTML = '';
        for (const row of plan.roadmap) {
            const tr = document.createElement('tr');
            if (row.isToday) tr.className = 'is-today';
            const tag = row.isToday
                ? '<span class="day-pill">Hôm nay</span>'
                : (row.isResetDay ? '<span class="day-pill">Ngày reset</span>' : '');
            tr.innerHTML = `
                <td>${row.dateLabel}${tag}</td>
                <td>${row.weightedHours.toFixed(1)}h</td>
                <td>+${row.plannedSpendPct.toFixed(1)}%</td>
                <td>${row.cumulativeTargetPct.toFixed(1)}%</td>
            `;
            tbody.appendChild(tr);
        }

        // Telemetry grid
        $('tele-plan-badge').textContent = state.snapshot?.plan || 'Google AI Pro';
        $('tele-avg-daily').textContent = `${plan.avgDailyBurnPct.toFixed(1)}%/ngày`;
        $('tele-avg-hourly').textContent = `${plan.avgHourlyBurnPct.toFixed(2)}%/h · 24h: ${plan.recent24hDailyBurnPct !== null ? plan.recent24hDailyBurnPct.toFixed(1) + '%/ngày' : '--'}`;
        $('tele-req-daily').textContent = `${plan.requiredAvgDailyPaceFromNow.toFixed(1)}%/ngày`;
        $('tele-req-hourly').textContent = `Hôm nay: ${plan.requiredHourlyPaceToday.toFixed(2)}%/giờ`;
        $('tele-proj-end').textContent = `${plan.projectedEndUsedPct.toFixed(1)}%`;
        $('tele-proj-waste').textContent = plan.projectedDepletionAt
            ? `Cạn 100% lúc ${formatDateTime(plan.projectedDepletionAt)}`
            : `Dư dự kiến: ${plan.projectedLeftoverPct.toFixed(1)}%`;
        $('tele-cycle-dates').textContent = `${formatDateTime(plan.cycleStartMs)} → ${formatDateTime(plan.weeklyResetMs)}`;
        $('tele-models-list').textContent = (state.snapshot?.google?.models || ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen']).join(' · ');
        $('tele-5h-status').textContent = `${plan.fiveHourRemainingPct.toFixed(0)}% còn (${formatDuration(plan.fiveHourRemainingMs, false)})`;
        $('tele-5h-advice').textContent = plan.fiveHourAdvisory;
        $('tele-rem-hours').textContent = `${plan.remainingCycleHours.toFixed(1)} giờ`;
        $('tele-elapsed-hours').textContent = `Đã trôi qua: ${plan.elapsedCycleHours.toFixed(1)} giờ`;
        $('tele-source').textContent = state.snapshot?.source || '--';
        $('tele-history-count').textContent = `${state.history.length} điểm · ${formatRelativeAge(state.snapshot?.timestamp)}`;
        const overages = state.snapshot?.credits?.overagesEnabled;
        $('tele-credits').textContent = overages === true ? 'BẬT' : (overages === false ? 'TẮT' : 'Không rõ');
        $('tele-baseline-src').textContent = `Mốc đầu ngày: ${plan.todayStartUsedPct.toFixed(1)}% (${plan.todayBaselineSource})`;

        // Render Chart 1: Weekly Trajectory
        if (state.charts.weekly) {
            state.charts.weekly.setData({
                xMin: plan.cycleStartMs,
                xMax: plan.weeklyResetMs,
                yMin: 0,
                yMax: 100,
                nowMs: plan.nowMs,
                targetBand: [95, 100],
                series: [
                    {
                        label: 'Lý tưởng',
                        points: plan.charts.idealLine,
                        color: 'rgba(100, 98, 86, 0.7)',
                        dash: [4, 4],
                        width: 1.5,
                        showEndDot: false,
                    },
                    {
                        label: 'Dự phóng pace',
                        points: plan.charts.projectedLine,
                        color: '#B88A2D',
                        dash: [2, 3],
                        width: 1.8,
                    },
                    {
                        label: 'Kế hoạch từ now',
                        points: plan.charts.replannedLine,
                        color: '#2B8C84',
                        dash: [6, 3],
                        width: 2.2,
                    },
                    {
                        label: 'Thực tế',
                        points: plan.charts.actualLine,
                        color: document.documentElement.getAttribute('data-theme') === 'dark' ? '#d3cebb' : '#4b4340',
                        fill: document.documentElement.getAttribute('data-theme') === 'dark' ? 'rgba(211,206,187,0.12)' : 'rgba(75,67,64,0.14)',
                        width: 2.6,
                    },
                ],
            });
        }

        // Render Chart 2: 5-Hour Window History
        if (state.charts.fiveHour) {
            const spanMs = state.range5h === '24h' ? 24 * 3600000 : 7 * 86400000;
            const minX = Math.max(plan.cycleStartMs, plan.nowMs - spanMs);
            const pts5h = [];
            const ptsWk = [];
            for (const pt of state.history) {
                const tMs = Date.parse(pt.t);
                if (Number.isNaN(tMs) || tMs < minX || tMs > plan.nowMs + 60000) continue;
                if (pt.g5 != null) pts5h.push({ t: tMs, y: Number(pt.g5) });
                if (pt.gw != null) ptsWk.push({ t: tMs, y: Number(pt.gw) });
            }
            if (pts5h.length === 0) pts5h.push({ t: plan.nowMs, y: plan.fiveHourUsedPct });
            if (ptsWk.length === 0) ptsWk.push({ t: plan.nowMs, y: plan.weeklyUsedPct });

            state.charts.fiveHour.setData({
                xMin: minX,
                xMax: plan.nowMs,
                yMin: 0,
                yMax: 100,
                nowMs: plan.nowMs,
                series: [
                    {
                        label: 'Tuần %',
                        points: ptsWk,
                        color: '#4E7A45',
                        dash: [4, 3],
                        width: 1.6,
                    },
                    {
                        label: '5h %',
                        points: pts5h,
                        color: '#B83A2D',
                        fill: 'rgba(184, 58, 45, 0.14)',
                        width: 2.2,
                    },
                ],
            });
        }
    }

    function renderOthersTab(nowMs) {
        const snap = state.snapshot;
        $('others-sync-time').textContent = `Cập nhật: ${formatDateTime(snap?.timestamp)} (${formatRelativeAge(snap?.timestamp)})`;
        const grid = $('others-cards');
        grid.innerHTML = '';

        const others = snap?.others || [];
        if (others.length === 0) {
            grid.innerHTML = `
                <div class="section" style="padding:18px;">
                    <strong>Chưa có dữ liệu model ngoài Google.</strong>
                    <p style="margin-top:6px; color:var(--ink-soft);">Khi <code>agy usage --json</code> có dữ liệu Claude hoặc GPT Astra, số liệu sẽ tự động hiển thị tại đây.</p>
                </div>
            `;
        } else {
            for (const model of others) {
                const card = document.createElement('article');
                card.className = 'section';
                const w = model.weekly || {};
                const h = model.fiveHour || {};
                const wRem = w.remainingPct != null ? `${w.remainingPct.toFixed(1)}%` : '--';
                const wUsed = w.usedPct != null ? `${w.usedPct.toFixed(1)}%` : '--';
                const wResetMs = w.resetAt ? Math.max(0, Date.parse(w.resetAt) - nowMs) : null;

                const hRem = h.remainingPct != null ? `${h.remainingPct.toFixed(1)}%` : '--';
                const hUsed = h.usedPct != null ? `${h.usedPct.toFixed(1)}%` : '--';
                const hResetMs = h.resetAt ? Math.max(0, Date.parse(h.resetAt) - nowMs) : null;

                card.innerHTML = `
                    <div class="sectionTitle">
                        <span>${model.label}</span>
                        <span class="mono">${model.provider || 'Partner'}</span>
                    </div>
                    <div class="partner-card-body">
                        <div class="partner-bucket">
                            <div class="partner-bucket-head">
                                <strong>QUOTA TUẦN</strong>
                                <span class="mono">Reset: ${wResetMs !== null ? formatDuration(wResetMs, true) : '--'}</span>
                            </div>
                            <div class="quota-top-nums">
                                <div><span class="quota-pct-big">${wRem}</span><span class="quota-pct-label">Còn</span></div>
                                <div class="quota-used-side">Đã tiêu: <strong>${wUsed}</strong></div>
                            </div>
                            <div class="nier-bar-wrap">
                                <div class="nier-bar-fill ${getBarColorClass(w.remainingPct ?? 100)}" style="width: ${w.usedPct ?? 0}%"></div>
                            </div>
                            <div class="quota-meta-row">
                                <span>Mốc reset: ${formatDateTime(w.resetAt)}</span>
                            </div>
                        </div>

                        <div class="partner-bucket">
                            <div class="partner-bucket-head">
                                <strong>QUOTA 5 GIỜ</strong>
                                <span class="mono">Reset: ${hResetMs !== null ? formatDuration(hResetMs, false) : '--'}</span>
                            </div>
                            <div class="quota-top-nums">
                                <div><span class="quota-pct-big">${hRem}</span><span class="quota-pct-label">Còn</span></div>
                                <div class="quota-used-side">Đã tiêu: <strong>${hUsed}</strong></div>
                            </div>
                            <div class="nier-bar-wrap">
                                <div class="nier-bar-fill ${getBarColorClass(h.remainingPct ?? 100)}" style="width: ${h.usedPct ?? 0}%"></div>
                            </div>
                            <div class="quota-meta-row">
                                <span>Mốc reset: ${formatDateTime(h.resetAt)}</span>
                            </div>
                        </div>
                    </div>
                `;
                grid.appendChild(card);
            }
        }

        // Render Partner Timeline Chart
        if (state.charts.others) {
            const palette = ['#4A6A8A', '#B83A2D', '#2B8C84', '#B88A2D', '#4E7A45'];
            const series = [];
            const legendEl = $('others-legend');
            legendEl.innerHTML = '';

            others.forEach((m, idx) => {
                const color = palette[idx % palette.length];
                const pts = [];
                for (const pt of state.history) {
                    const tMs = Date.parse(pt.t);
                    const val = pt.others?.[m.id]?.w;
                    if (!Number.isNaN(tMs) && val != null) {
                        pts.push({ t: tMs, y: Number(val) });
                    }
                }
                if (pts.length === 0 && m.weekly?.usedPct != null) {
                    pts.push({ t: nowMs, y: m.weekly.usedPct });
                }
                series.push({ label: m.label, points: pts, color, width: 2.2 });

                const item = document.createElement('span');
                item.className = 'legend-item';
                item.innerHTML = `<span class="legend-swatch" style="background:${color}"></span> ${m.label} (Tuần %)`;
                legendEl.appendChild(item);
            });

            state.charts.others.setData({
                yMin: 0,
                yMax: 100,
                nowMs,
                series,
            });
        }
    }

    function renderAll() {
        if (!state.snapshot) return;
        const nowMs = Date.now();
        updateStatusBadge();
        $('sync-age').textContent = state.snapshot.timestamp
            ? `Sync ${formatRelativeAge(state.snapshot.timestamp)}`
            : '--';

        const plan = window.QuotaPlanner.computeGooglePlan(
            state.snapshot,
            state.history,
            state.settings,
            nowMs
        );
        renderGoogleTab(plan);
        renderOthersTab(nowMs);
    }

    async function fetchFromCloudflare() {
        const url = `${getApiUrl()}?days=14`;
        try {
            const res = await fetch(url, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (data && data.ok && data.hasData && data.latest) {
                state.mode = 'live';
                state.snapshot = data.latest;
                state.history = Array.isArray(data.history) ? data.history : [];
                if (data.settings) {
                    state.settings = { ...state.settings, ...data.settings };
                    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
                    syncFormInputs();
                }
                state.lastFetchedAt = Date.now();
                renderAll();
                return true;
            }
        } catch {
            // Fall through to local/demo
        }

        try {
            const localRaw = JSON.parse(localStorage.getItem(STORAGE_KEYS.localData) || 'null');
            if (localRaw && localRaw.latest) {
                state.mode = 'local';
                state.snapshot = localRaw.latest;
                state.history = Array.isArray(localRaw.history) ? localRaw.history : [];
                renderAll();
                return false;
            }
        } catch {
            // ignore
        }

        const demo = window.QuotaPlanner.generateDemoData(Date.now());
        state.mode = 'demo';
        state.snapshot = demo.latest;
        state.history = demo.history;
        renderAll();
        return false;
    }

    function showModalMsg(elId, msg, isErr = false) {
        const el = $(elId);
        el.textContent = msg;
        el.classList.remove('hidden', 'is-err');
        if (isErr) el.classList.add('is-err');
    }

    function saveLocalSnapshot(snapshot) {
        const point = {
            t: snapshot.timestamp || new Date().toISOString(),
            gw: snapshot.google?.weekly?.usedPct ?? null,
            g5: snapshot.google?.fiveHour?.usedPct ?? null,
            gwr: snapshot.google?.weekly?.resetAt ?? null,
            g5r: snapshot.google?.fiveHour?.resetAt ?? null,
            others: {},
        };
        for (const o of snapshot.others || []) {
            point.others[o.id] = { w: o.weekly?.usedPct ?? null, h: o.fiveHour?.usedPct ?? null };
        }
        const nextHistory = state.mode === 'local' ? [...state.history, point] : [point];
        localStorage.setItem(STORAGE_KEYS.localData, JSON.stringify({ latest: snapshot, history: nextHistory }));
        state.mode = 'local';
        state.snapshot = snapshot;
        state.history = nextHistory;
        renderAll();
    }

    async function pushSnapshotToCloudflare(payload) {
        const secret = ($('input-sync-secret').value || localStorage.getItem(STORAGE_KEYS.secret) || '').trim();
        if (!secret) {
            throw new Error('Vui lòng nhập QUOTA_SYNC_SECRET trước khi đẩy lên Cloudflare.');
        }
        localStorage.setItem(STORAGE_KEYS.secret, secret);

        const res = await fetch(getApiUrl(), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${secret}`,
            },
            body: typeof payload === 'string' ? payload : JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
            throw new Error(data.error || `HTTP ${res.status}`);
        }
        await fetchFromCloudflare();
        return data;
    }

    function buildManualSnapshot() {
        const nowMs = Date.now();
        const gwRem = window.QuotaPlanner.clampPct($('man-g-week-rem').value);
        const ghRem = window.QuotaPlanner.clampPct($('man-g-5h-rem').value);
        const cwRem = window.QuotaPlanner.clampPct($('man-claude-week').value);
        const chRem = window.QuotaPlanner.clampPct($('man-claude-5h').value);
        const awRem = window.QuotaPlanner.clampPct($('man-gpt-week').value);
        const ahRem = window.QuotaPlanner.clampPct($('man-gpt-5h').value);

        return {
            timestamp: new Date(nowMs).toISOString(),
            source: 'manual',
            plan: 'Google AI Pro',
            google: {
                label: 'Google Gemini',
                models: ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen'],
                weekly: {
                    remainingPct: gwRem,
                    usedPct: window.QuotaPlanner.clampPct(100 - gwRem),
                    resetAt: $('man-g-week-reset').value.trim() || '4d 0h',
                },
                fiveHour: {
                    remainingPct: ghRem,
                    usedPct: window.QuotaPlanner.clampPct(100 - ghRem),
                    resetAt: $('man-g-5h-reset').value.trim() || '4h 0m',
                },
            },
            others: [
                {
                    id: 'claude',
                    label: 'Claude (Opus / Sonnet)',
                    provider: 'Anthropic',
                    weekly: { remainingPct: cwRem, usedPct: window.QuotaPlanner.clampPct(100 - cwRem), resetAt: $('man-g-week-reset').value.trim() || '4d 0h' },
                    fiveHour: { remainingPct: chRem, usedPct: window.QuotaPlanner.clampPct(100 - chRem), resetAt: $('man-g-5h-reset').value.trim() || '4h 0m' },
                },
                {
                    id: 'gpt-astra',
                    label: 'GPT Astra',
                    provider: 'OpenAI',
                    weekly: { remainingPct: awRem, usedPct: window.QuotaPlanner.clampPct(100 - awRem), resetAt: $('man-g-week-reset').value.trim() || '4d 0h' },
                    fiveHour: { remainingPct: ahRem, usedPct: window.QuotaPlanner.clampPct(100 - ahRem), resetAt: $('man-g-5h-reset').value.trim() || '4h 0m' },
                },
            ],
        };
    }

    function restartPolling() {
        if (state.pollTimer) clearInterval(state.pollTimer);
        const sec = Number(state.settings.pollIntervalSec ?? 30);
        if (sec > 0) {
            state.pollTimer = setInterval(() => {
                if (!document.hidden) fetchFromCloudflare();
            }, sec * 1000);
        }
    }

    function switchTab(tabName) {
        state.activeTab = tabName;
        playSnd('click-sound');
        document.querySelectorAll('.tab-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.tab === tabName);
        });
        $('tab-google').classList.toggle('hidden', tabName !== 'google');
        $('tab-others').classList.toggle('hidden', tabName !== 'others');
        requestAnimationFrame(() => {
            Object.values(state.charts).forEach(c => c && c.draw());
        });
    }

    function initEvents() {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => switchTab(btn.dataset.tab));
            btn.addEventListener('mouseenter', () => playSnd('hover-sound'));
        });

        $('btn-toggle-theme').addEventListener('click', () => {
            playSnd('click-sound');
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            applyTheme(isDark ? 'light' : 'dark');
        });

        $('btn-refresh').addEventListener('click', async () => {
            playSnd('click-sound');
            const icon = $('btn-refresh').querySelector('i');
            icon.classList.add('fa-spin');
            await fetchFromCloudflare();
            setTimeout(() => icon.classList.remove('fa-spin'), 400);
        });

        $('btn-open-sync').addEventListener('click', () => {
            playSnd('open-link-sound');
            syncFormInputs();
            populateManualFormFromSnapshot();
            $('sync-modal-msg').classList.add('hidden');
            $('modal-sync').classList.remove('hidden');
        });
        $('btn-notice-sync').addEventListener('click', () => $('btn-open-sync').click());

        $('btn-open-settings').addEventListener('click', () => {
            playSnd('open-link-sound');
            syncFormInputs();
            $('settings-modal-msg').classList.add('hidden');
            $('modal-settings').classList.remove('hidden');
        });

        document.querySelectorAll('[data-close]').forEach(btn => {
            btn.addEventListener('click', () => {
                playSnd('click-sound');
                $(btn.dataset.close).classList.add('hidden');
            });
        });

        document.querySelectorAll('.modal-backdrop').forEach(bg => {
            bg.addEventListener('click', (e) => {
                if (e.target === bg) bg.classList.add('hidden');
            });
        });

        // Sync subtabs
        document.querySelectorAll('[data-sync-pane]').forEach(btn => {
            btn.addEventListener('click', () => {
                playSnd('click-sound');
                document.querySelectorAll('[data-sync-pane]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                document.querySelectorAll('.sync-pane').forEach(p => p.classList.add('hidden'));
                $(btn.dataset.syncPane).classList.remove('hidden');
            });
        });

        // 5h chart toggle
        $('btn-5h-24').addEventListener('click', () => {
            playSnd('click-sound');
            state.range5h = '24h';
            $('btn-5h-24').classList.add('active');
            $('btn-5h-7d').classList.remove('active');
            renderAll();
        });
        $('btn-5h-7d').addEventListener('click', () => {
            playSnd('click-sound');
            state.range5h = '7d';
            $('btn-5h-7d').classList.add('active');
            $('btn-5h-24').classList.remove('active');
            renderAll();
        });

        // Paste raw agy apply
        $('btn-apply-raw-local').addEventListener('click', () => {
            try {
                const parsed = window.QuotaPlanner.parseAgyInput($('input-agy-raw').value, Date.now());
                saveLocalSnapshot(parsed);
                showModalMsg('sync-modal-msg', 'Đã phân tích và hiển thị dữ liệu trên trình duyệt này.');
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        $('btn-push-raw-cloud').addEventListener('click', async () => {
            try {
                const rawText = $('input-agy-raw').value.trim();
                if (!rawText) throw new Error('Vui lòng dán JSON hoặc output từ `agy usage` trước.');
                const parsed = window.QuotaPlanner.parseAgyInput(rawText, Date.now());
                await pushSnapshotToCloudflare(parsed);
                showModalMsg('sync-modal-msg', 'Đã đẩy dữ liệu lên Cloudflare KV thành công!');
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        // Manual quick update
        $('btn-apply-manual-local').addEventListener('click', () => {
            try {
                const snap = window.QuotaPlanner.parseAgyInput(buildManualSnapshot(), Date.now());
                saveLocalSnapshot(snap);
                showModalMsg('sync-modal-msg', 'Đã lưu số liệu thủ công trên máy này.');
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        $('btn-push-manual-cloud').addEventListener('click', async () => {
            try {
                const snap = window.QuotaPlanner.parseAgyInput(buildManualSnapshot(), Date.now());
                await pushSnapshotToCloudflare(snap);
                showModalMsg('sync-modal-msg', 'Đã đồng bộ số liệu thủ công lên Cloudflare KV!');
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        // Settings save
        $('btn-save-settings').addEventListener('click', async () => {
            const next = {
                targetEndPct: Math.min(100, Math.max(95, Number($('set-target-end').value) || 97.5)),
                weekendWeight: Math.min(2, Math.max(0.1, Number($('set-weekend-weight').value) || 1)),
                activeStartHour: Math.min(23, Math.max(0, Math.floor(Number($('set-active-start').value) || 0))),
                activeEndHour: Math.min(24, Math.max(1, Math.floor(Number($('set-active-end').value) || 24))),
                pollIntervalSec: Number($('set-poll-sec').value) || 0,
            };
            state.settings = next;
            localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(next));

            state.soundEnabled = $('set-sound-enabled').value === '1';
            localStorage.setItem(STORAGE_KEYS.sound, state.soundEnabled ? '1' : '0');

            const override = $('set-api-override').value.trim();
            if (override) localStorage.setItem(STORAGE_KEYS.apiOverride, override);
            else localStorage.removeItem(STORAGE_KEYS.apiOverride);

            restartPolling();
            renderAll();

            const secret = localStorage.getItem(STORAGE_KEYS.secret);
            if (secret) {
                try {
                    await pushSnapshotToCloudflare({ action: 'update_settings', settings: next });
                    showModalMsg('settings-modal-msg', 'Đã lưu cấu hình lên cả trình duyệt và Cloudflare KV!');
                    return;
                } catch {
                    // fall back to local message
                }
            }
            showModalMsg('settings-modal-msg', 'Đã lưu cấu hình trên trình duyệt này.');
        });

        $('btn-reset-demo').addEventListener('click', () => {
            localStorage.removeItem(STORAGE_KEYS.localData);
            fetchFromCloudflare();
            showModalMsg('settings-modal-msg', 'Đã xóa cache cục bộ và tải lại dữ liệu.');
        });

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                fetchFromCloudflare();
            }
        });
    }

    function init() {
        const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || 'light';
        applyTheme(savedTheme);
        loadSettings();

        state.charts.weekly = new window.NieRLineChart($('chart-weekly'));
        state.charts.fiveHour = new window.NieRLineChart($('chart-5h'));
        state.charts.others = new window.NieRLineChart($('chart-others'));

        initEvents();
        fetchFromCloudflare();
        restartPolling();

        state.tickTimer = setInterval(() => {
            renderAll();
        }, 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
}());
