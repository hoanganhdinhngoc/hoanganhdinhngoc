(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.QuotaI18n = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const DEFAULT_LANG = 'en';

    const DICT = {
        en: {
            pageTitle: 'CDN || Antigravity Quota Tracker',
            brandTitle: 'ANTIGRAVITY QUOTA TRACKER',
            badgeLiveShort: 'LIVE',
            badgeLiveText: 'CLOUDFLARE KV',
            badgeLocalShort: 'LOCAL',
            badgeLocalText: 'BROWSER CACHE',
            badgeDemoShort: 'DEMO',
            badgeDemoText: 'NO SYNC YET',

            tabGoogle: 'GOOGLE PLAN',
            tabOthers: 'OTHER MODELS',
            tabGoogleShort: 'GOOGLE',
            tabOthersShort: 'OTHERS',

            btnRefreshTitle: 'Refresh live data',
            btnSyncTitle: 'Sync / Input quota data',
            btnSettingsTitle: 'Plan & Language settings',
            btnThemeTitle: 'Toggle NieR Light / Dark theme',

            syncAgePrefix: 'Sync',
            ageSec: '{n}s ago',
            ageMin: '{n}m ago',
            ageHour: '{n}h ago',
            ageDay: '{n}d ago',

            noticeDemoLabel: 'Demo Preview:',
            noticeDemoMsg: 'Cloudflare KV has not received a live snapshot from agy usage --json yet. Click the terminal icon to paste JSON or set up 24/7 cron.',
            noticeLocalLabel: 'Local Cache:',
            noticeLocalMsg: 'Showing data cached in this browser only. Enter QUOTA_SYNC_SECRET to sync via Cloudflare KV.',
            noticeSyncBtn: 'Sync / Input JSON',

            heroTodayPlan: "TODAY'S PLAN",
            heroRemainingToday: 'REMAINING TODAY',
            spentTag: 'Spent {pct}%',
            weekGoalPrefix: 'Week Goal:',
            wasteTargetNote: 'waste ≤5%',
            dayStartPrefix: 'Day Start:',
            doneTag: 'DONE ({pct}%)',
            onTargetTag: 'On Target',
            pacePerHour: '{rate}%/hr',
            activeHoursLeft: '{hrs}h active left',
            fiveHourFitShort: '5h left {pct}%',

            weeklyTitle: 'WEEKLY QUOTA (GOOGLE)',
            fiveHourTitle: '5-HOUR QUOTA (BURST)',
            remainingLabel: 'REMAINING',
            usedLabel: 'Used:',
            resetPrefix: 'Reset:',
            resetAtPrefix: 'Resets at:',
            elapsedPrefix: 'Elapsed:',
            nearFiveHourCap: 'Near 5h cap',
            stableWindow: 'Stable window',

            verdictOptimal: 'OPTIMAL · ON TRACK',
            verdictWaste: 'WASTE RISK (> 5%)',
            verdictDepletion: 'DEPLETION RISK',
            verdictExhausted: 'WEEKLY EXHAUSTED',
            verdictOptimalDetail: 'Projected to finish at {end}% before weekly reset ({left}% leftover ≤ 5%).',
            verdictWasteDetail: 'At current pace ({burn}%/day), {left}% will go unused (> 5%). Increase to ~{req}%/day.',
            verdictDepletionDetail: 'At current pace ({burn}%/day), quota will run out ~{early}h before reset. Slow down to ~{req}%/day.',
            verdictExhaustedDetail: 'Google weekly quota is 100% depleted. Wait for weekly reset or enable AI Credit Overages.',
            verdictProjectedSub: 'Projected end: {end}% (leftover {left}%)',

            chartWeeklyTitle: 'WEEKLY QUOTA TRAJECTORY & REBALANCED PLAN',
            chartWeeklyMeta: 'Target waste ≤ 5%',
            legendActual: 'Actual Used',
            legendReplanned: 'Rebalanced Plan',
            legendIdeal: 'Cycle Ideal',
            legendProjected: 'Current Pace Forecast',
            legendBand: '95–100% Target Zone',
            legendLeadIn: 'Cycle Start Estimate',

            roadmapTitle: 'DAILY ALLOCATION ROADMAP TO WEEKLY RESET',
            roadmapLeftToSpend: 'Left to spend: {pct}%',
            colDay: 'Day',
            colActiveHrs: 'Active Hrs',
            colDailyTarget: 'Daily Target',
            colCumulative: 'Cumulative',
            pillToday: 'Today',
            pillReset: 'Reset',
            weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],

            chart5hTitle: '5-HOUR BURST HISTORY',
            btn24h: '24H',
            btn7d: '7 DAYS',
            legend5hUsed: '5h Window Used %',
            legendWeeklyCum: 'Weekly Cumulative %',
            chartEmpty: 'No chart history yet',

            teleTitle: 'TELEMETRY PARAMETERS & PROJECTIONS',
            teleAvgBurn: 'Avg Weekly Burn',
            teleAvgHourlySub: '{hourly}%/hr · Last 24h: {recent}',
            teleReqPace: 'Required Pace From Now',
            teleReqTodaySub: 'Today: {hourly}%/active hr',
            teleProjReset: 'Projected at Weekly Reset',
            teleProjDepleteSub: 'Hits 100% at {dt}',
            teleProjWasteSub: 'Projected leftover: {left}%',
            teleCycleWindow: 'Weekly Cycle & Models',
            teleFiveHourAdv: '5-Hour Window Advisory',
            teleFiveHourVal: '{pct}% left ({clock})',
            teleRemainingCycle: 'Remaining in Cycle',
            teleElapsedSub: 'Elapsed: {hrs}h',
            teleSourceTitle: 'Data Source & History',
            teleHistorySub: '{count} points · {age}',
            teleCreditsTitle: 'AI Credit Overages',
            teleBaselineSub: 'Day baseline: {pct}% ({src})',
            creditsOn: 'ENABLED',
            creditsOff: 'DISABLED',
            creditsUnknown: 'Unknown',

            adv5hLow: '5h quota is at {pct}% — wait for the next 5h reset before heavy runs.',
            adv5hDone: 'Daily target reached. {pct}% left in 5h window can be kept as buffer.',
            adv5hOk: '5h window has {pct}% left (~{wins} cycles left today) — safe to burn +{rem}% today.',

            baselineHistory: 'history',
            baselineCycleStart: 'cycle start',
            baselineFirstToday: 'first today',
            baselineEstimated: 'estimated',
            baselineManual: 'manual',

            othersNoteTitle: 'Non-Google Partner Models (Claude / GPT Astra):',
            othersNoteBody: 'Real-time usage and reset timers only. Excluded from the Google weekly quota plan.',
            updatedPrefix: 'Updated:',
            othersEmptyTitle: 'No non-Google model usage reported yet.',
            othersEmptyBody: 'When agy usage --json returns Claude or GPT Astra buckets, their real-time meters will appear here.',
            othersChartTitle: 'PARTNER MODELS USAGE TIMELINE',
            othersChartMeta: 'Weekly Used % over time',
            othersChartLegendSuffix: '(Weekly %)',
            partnerWeekly: 'WEEKLY QUOTA',
            partnerFiveHour: '5-HOUR QUOTA',
            partnerLeftLabel: 'LEFT',
            partnerResetIn: 'Resets in: {clock}',
            partnerResetAt: 'Reset at: {dt}',

            syncModalTitle: 'CLOUDFLARE SYNC & DATA INPUT',
            subtabPaste: 'Paste `agy usage`',
            subtabManual: 'Quick Input %',
            subtabCollector: '24/7 Cron Setup',
            labelSyncSecret: 'QUOTA_SYNC_SECRET (to push snapshots to Cloudflare KV across all devices)',
            phSyncSecret: 'Enter secret to push directly to hoanganhdinhngoc.io.vn...',
            labelPasteRaw: 'Paste JSON output from agy usage --json or /usage text',
            btnPushCloud: 'Push to Cloudflare',
            btnApplyLocal: 'Preview Locally',
            manGoogleWeekRem: 'Google Weekly Left (%)',
            manGoogleWeekReset: 'Weekly Reset (e.g. 3d 14h or ISO)',
            manGoogle5hRem: 'Google 5h Left (%)',
            manGoogle5hReset: '5h Reset (e.g. 2h 30m)',
            manClaudeWeek: 'Claude Weekly Left (%)',
            manClaude5h: 'Claude 5h Left (%)',
            manGptWeek: 'GPT Astra Weekly Left (%)',
            manGpt5h: 'GPT Astra 5h Left (%)',
            btnSaveCloud: 'Save to Cloudflare',
            btnSaveLocal: 'Save Locally',
            collectorStep1: '1. Cloudflare API Endpoint',
            collectorStep2: '2. Linux VPS 24/7 Cron (runs even when PC is off)',
            collectorStep3: '3. Or run on Windows PC',

            settingsModalTitle: 'WEEKLY PLAN & PREFERENCES',
            labelLang: 'Interface Language',
            labelTargetEnd: 'Target Week-End Usage (% — 95% to 100%)',
            labelWeekendWeight: 'Weekend Weight Sat/Sun (0.5 = lighter, 1 = even)',
            labelActiveStart: 'Active Start Hour (0–23)',
            labelActiveEnd: 'Active End Hour (1–24)',
            labelPollSec: 'Real-Time Auto Refresh',
            poll15: 'Every 15s',
            poll30: 'Every 30s',
            poll60: 'Every 60s',
            poll0: 'Manual',
            labelSound: 'NieR UI Sound Effects',
            soundOff: 'Off',
            soundOn: 'On (NieR core SFX)',
            labelApiOverride: 'API Endpoint Override (auto-detects /api/quota by default)',
            btnSaveSettings: 'Save Settings',
            btnClearLocal: 'Clear Local Cache',

            msgEmptyRaw: 'Please paste JSON or output from `agy usage` first.',
            msgLocalApplied: 'Parsed and applied data locally in this browser.',
            msgCloudPushed: 'Synced snapshot to Cloudflare KV successfully!',
            msgManualLocal: 'Saved manual snapshot locally.',
            msgManualCloud: 'Synced manual snapshot to Cloudflare KV!',
            msgNeedSecret: 'Please enter QUOTA_SYNC_SECRET before pushing to Cloudflare.',
            msgSettingsCloud: 'Saved settings to both browser and Cloudflare KV!',
            msgSettingsLocal: 'Saved settings in this browser.',
            msgCacheCleared: 'Cleared local cache and reloaded data.',
        },
        vi: {
            pageTitle: 'CDN || Antigravity Quota Tracker',
            brandTitle: 'ANTIGRAVITY QUOTA TRACKER',
            badgeLiveShort: 'LIVE',
            badgeLiveText: 'CLOUDFLARE KV',
            badgeLocalShort: 'LOCAL',
            badgeLocalText: 'CACHE TRÌNH DUYỆT',
            badgeDemoShort: 'DEMO',
            badgeDemoText: 'CHƯA NỐI SYNC',

            tabGoogle: 'GOOGLE PLAN',
            tabOthers: 'MODEL KHÁC',
            tabGoogleShort: 'GOOGLE',
            tabOthersShort: 'KHÁC',

            btnRefreshTitle: 'Làm mới dữ liệu ngay',
            btnSyncTitle: 'Đồng bộ / Nhập dữ liệu quota',
            btnSettingsTitle: 'Cài đặt kế hoạch & Ngôn ngữ',
            btnThemeTitle: 'Đổi giao diện Sáng / Tối NieR',

            syncAgePrefix: 'Sync',
            ageSec: '{n}s trước',
            ageMin: '{n}m trước',
            ageHour: '{n}h trước',
            ageDay: '{n}d trước',

            noticeDemoLabel: 'Chế độ xem mẫu:',
            noticeDemoMsg: 'Cloudflare KV chưa nhận snapshot thật từ agy usage --json. Bấm icon terminal để dán JSON hoặc nối cron 24/7.',
            noticeLocalLabel: 'Cache cục bộ:',
            noticeLocalMsg: 'Đang hiển thị dữ liệu lưu trên trình duyệt này. Nhập QUOTA_SYNC_SECRET để đồng bộ lên Cloudflare KV.',
            noticeSyncBtn: 'Nối Sync / Nhập JSON',

            heroTodayPlan: 'KẾ HOẠCH HÔM NAY',
            heroRemainingToday: 'CÒN PHẢI DÙNG HÔM NAY',
            spentTag: 'Đã tiêu {pct}%',
            weekGoalPrefix: 'Mục tiêu tuần:',
            wasteTargetNote: 'dư ≤5%',
            dayStartPrefix: 'Đầu ngày:',
            doneTag: 'ĐỦ ({pct}%)',
            onTargetTag: 'Đạt chỉ tiêu',
            pacePerHour: '{rate}%/giờ',
            activeHoursLeft: 'Còn {hrs}h hoạt động',
            fiveHourFitShort: '5h còn {pct}%',

            weeklyTitle: 'QUOTA TUẦN (GOOGLE)',
            fiveHourTitle: 'QUOTA 5 GIỜ (BURST)',
            remainingLabel: 'CÒN LẠI',
            usedLabel: 'Đã tiêu:',
            resetPrefix: 'Reset:',
            resetAtPrefix: 'Reset lúc:',
            elapsedPrefix: 'Chu kỳ qua:',
            nearFiveHourCap: 'Gần chạm trần 5h',
            stableWindow: 'Cửa sổ ổn định',

            verdictOptimal: 'TỐI ƯU · ĐÚNG TIẾN ĐỘ',
            verdictWaste: 'NGUY CƠ THỪA > 5%',
            verdictDepletion: 'NGUY CƠ HẾT SỚM',
            verdictExhausted: 'ĐÃ CẠN QUOTA TUẦN',
            verdictOptimalDetail: 'Dự kiến dùng {end}% trước khi reset tuần (dư {left}% ≤ 5%).',
            verdictWasteDetail: 'Nếu giữ tốc độ hiện tại ({burn}%/ngày), cuối tuần sẽ còn dư {left}% (> 5%). Cần tăng lên ~{req}%/ngày.',
            verdictDepletionDetail: 'Với tốc độ hiện tại ({burn}%/ngày), anh sẽ cạn 100% trước mốc reset ~{early}h. Cần hạ xuống ~{req}%/ngày.',
            verdictExhaustedDetail: 'Quota tuần Google đã hết 100%. Cần đợi đến mốc reset tuần hoặc bật AI Credit Overages.',
            verdictProjectedSub: 'Dự kiến kết tuần: {end}% (dư {left}%)',

            chartWeeklyTitle: 'BIỂU ĐỒ ĐƯỜNG QUỸ ĐẠO QUOTA TUẦN & KẾ HOẠCH',
            chartWeeklyMeta: 'Mục tiêu dư ≤ 5%',
            legendActual: 'Thực tế đã tiêu',
            legendReplanned: 'Kế hoạch từ bây giờ',
            legendIdeal: 'Lý tưởng đầu tuần',
            legendProjected: 'Dự phóng tốc độ hiện tại',
            legendBand: 'Vùng về đích 95–100%',
            legendLeadIn: 'Ước tính đầu chu kỳ',

            roadmapTitle: 'LỘ TRÌNH PHÂN BỔ TỪNG NGÀY ĐẾN RESET TUẦN',
            roadmapLeftToSpend: 'Còn cần tiêu: {pct}%',
            colDay: 'Ngày',
            colActiveHrs: 'Giờ hiệu lực',
            colDailyTarget: 'Kế hoạch ngày',
            colCumulative: 'Tích lũy',
            pillToday: 'Hôm nay',
            pillReset: 'Reset',
            weekdays: ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'],

            chart5hTitle: 'LỊCH SỬ QUOTA 5 GIỜ',
            btn24h: '24H',
            btn7d: '7 NGÀY',
            legend5hUsed: '% Đã tiêu cửa sổ 5h',
            legendWeeklyCum: '% Tuần tích lũy',
            chartEmpty: 'Chưa có dữ liệu biểu đồ',

            teleTitle: 'TOÀN BỘ THAM SỐ TELEMETRY & DỰ PHÓNG',
            teleAvgBurn: 'Tốc độ đốt TB tuần',
            teleAvgHourlySub: '{hourly}%/h · 24h gần nhất: {recent}',
            teleReqPace: 'Nhịp cần giữ từ lúc này',
            teleReqTodaySub: 'Hôm nay: {hourly}%/giờ hoạt động',
            teleProjReset: 'Dự kiến lúc Reset tuần',
            teleProjDepleteSub: 'Cạn 100% lúc {dt}',
            teleProjWasteSub: 'Dư dự kiến: {left}%',
            teleCycleWindow: 'Chu kỳ tuần & Model',
            teleFiveHourAdv: 'Khuyến nghị cửa sổ 5h',
            teleFiveHourVal: '{pct}% còn ({clock})',
            teleRemainingCycle: 'Còn lại trong tuần',
            teleElapsedSub: 'Đã trôi qua: {hrs} giờ',
            teleSourceTitle: 'Nguồn & Điểm lịch sử',
            teleHistorySub: '{count} điểm · {age}',
            teleCreditsTitle: 'AI Credit Overages',
            teleBaselineSub: 'Mốc đầu ngày: {pct}% ({src})',
            creditsOn: 'BẬT',
            creditsOff: 'TẮT',
            creditsUnknown: 'Không rõ',

            adv5hLow: 'Quota 5h chỉ còn {pct}% — nên đợi reset 5h rồi chạy tiếp tác vụ nặng.',
            adv5hDone: 'Đã đạt đủ chỉ tiêu hôm nay. Quota 5h còn {pct}% có thể giữ làm dự phòng.',
            adv5hOk: 'Quota 5h còn {pct}% (còn ~{wins} nhịp 5h hôm nay) — thoải mái đốt thêm +{rem}%.',

            baselineHistory: 'lịch sử',
            baselineCycleStart: 'đầu tuần',
            baselineFirstToday: 'đầu hôm nay',
            baselineEstimated: 'ước tính',
            baselineManual: 'nhập tay',

            othersNoteTitle: 'Các Model ngoài Google (Claude / GPT Astra):',
            othersNoteBody: 'Chỉ theo dõi số liệu sử dụng và mốc reset theo thời gian thực. Không tính vào kế hoạch chia quota tuần của Google.',
            updatedPrefix: 'Cập nhật:',
            othersEmptyTitle: 'Chưa có dữ liệu model ngoài Google.',
            othersEmptyBody: 'Khi agy usage --json có dữ liệu Claude hoặc GPT Astra, số liệu sẽ tự động hiển thị tại đây.',
            othersChartTitle: 'BIỂU ĐỒ ĐƯỜNG TIÊU THỤ CÁC MODEL NGOÀI GOOGLE',
            othersChartMeta: '% Tuần đã dùng theo thời gian',
            othersChartLegendSuffix: '(Tuần %)',
            partnerWeekly: 'QUOTA TUẦN',
            partnerFiveHour: 'QUOTA 5 GIỜ',
            partnerLeftLabel: 'CÒN',
            partnerResetIn: 'Reset: {clock}',
            partnerResetAt: 'Mốc reset: {dt}',

            syncModalTitle: 'ĐỒNG BỘ CLOUDFLARE & CẬP NHẬT DỮ LIỆU',
            subtabPaste: 'Dán `agy usage`',
            subtabManual: 'Nhập nhanh %',
            subtabCollector: 'Cài Cron 24/7',
            labelSyncSecret: 'QUOTA_SYNC_SECRET (để đẩy dữ liệu lên Cloudflare KV cho mọi thiết bị xem)',
            phSyncSecret: 'Nhập secret nếu muốn đẩy thẳng lên hoanganhdinhngoc.io.vn...',
            labelPasteRaw: 'Dán output JSON từ agy usage --json hoặc text /usage',
            btnPushCloud: 'Đẩy lên Cloudflare',
            btnApplyLocal: 'Chỉ xem trên máy này',
            manGoogleWeekRem: 'Google Tuần còn (%)',
            manGoogleWeekReset: 'Reset tuần (vd: 3d 14h hoặc ISO)',
            manGoogle5hRem: 'Google 5h còn (%)',
            manGoogle5hReset: 'Reset 5h (vd: 2h 30m)',
            manClaudeWeek: 'Claude Tuần còn (%)',
            manClaude5h: 'Claude 5h còn (%)',
            manGptWeek: 'GPT Astra Tuần còn (%)',
            manGpt5h: 'GPT Astra 5h còn (%)',
            btnSaveCloud: 'Lưu lên Cloudflare',
            btnSaveLocal: 'Lưu trên máy này',
            collectorStep1: '1. API Endpoint trên Cloudflare của anh',
            collectorStep2: '2. Cài trên VPS Linux (chạy 24/7 kể cả khi tắt PC)',
            collectorStep3: '3. Hoặc chạy trên Windows PC',

            settingsModalTitle: 'CẤU HÌNH KẾ HOẠCH & NGÔN NGỮ',
            labelLang: 'Ngôn ngữ giao diện',
            labelTargetEnd: 'Mục tiêu dùng hết cuối tuần (% — 95% đến 100%)',
            labelWeekendWeight: 'Trọng số cuối tuần T7/CN (0.5 = ít, 1 = đều)',
            labelActiveStart: 'Giờ bắt đầu làm việc (0–23)',
            labelActiveEnd: 'Giờ kết thúc làm việc (1–24)',
            labelPollSec: 'Chu kỳ tự cập nhật real-time',
            poll15: 'Mỗi 15 giây',
            poll30: 'Mỗi 30 giây',
            poll60: 'Mỗi 60 giây',
            poll0: 'Thủ công',
            labelSound: 'Âm thanh UI NieR',
            soundOff: 'Tắt',
            soundOn: 'Bật (NieR core SFX)',
            labelApiOverride: 'API Endpoint tùy chỉnh (mặc định tự nhận /api/quota)',
            btnSaveSettings: 'Lưu cấu hình',
            btnClearLocal: 'Xóa cache máy này',

            msgEmptyRaw: 'Vui lòng dán JSON hoặc output từ `agy usage` trước.',
            msgLocalApplied: 'Đã phân tích và hiển thị dữ liệu trên trình duyệt này.',
            msgCloudPushed: 'Đã đẩy dữ liệu lên Cloudflare KV thành công!',
            msgManualLocal: 'Đã lưu số liệu thủ công trên máy này.',
            msgManualCloud: 'Đã đồng bộ số liệu thủ công lên Cloudflare KV!',
            msgNeedSecret: 'Vui lòng nhập QUOTA_SYNC_SECRET trước khi đẩy lên Cloudflare.',
            msgSettingsCloud: 'Đã lưu cấu hình lên cả trình duyệt và Cloudflare KV!',
            msgSettingsLocal: 'Đã lưu cấu hình trên trình duyệt này.',
            msgCacheCleared: 'Đã xóa cache cục bộ và tải lại dữ liệu.',
        },
    };

    function t(lang, key, vars) {
        const pack = DICT[lang] || DICT[DEFAULT_LANG];
        let str = pack[key];
        if (str === undefined) str = DICT[DEFAULT_LANG][key] ?? key;
        if (vars && typeof str === 'string') {
            for (const [k, v] of Object.entries(vars)) {
                str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
            }
        }
        return str;
    }

    function applyStaticI18n(lang) {
        const activeLang = DICT[lang] ? lang : DEFAULT_LANG;
        if (typeof document === 'undefined') return;
        document.documentElement.lang = activeLang;
        document.title = t(activeLang, 'pageTitle');

        document.querySelectorAll('[data-i18n]').forEach((el) => {
            const key = el.getAttribute('data-i18n');
            if (key) el.textContent = t(activeLang, key);
        });
        document.querySelectorAll('[data-i18n-title]').forEach((el) => {
            const key = el.getAttribute('data-i18n-title');
            if (key) el.setAttribute('title', t(activeLang, key));
        });
        document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
            const key = el.getAttribute('data-i18n-placeholder');
            if (key) el.setAttribute('placeholder', t(activeLang, key));
        });
    }

    return {
        DEFAULT_LANG,
        DICT,
        t,
        applyStaticI18n,
    };
}));
