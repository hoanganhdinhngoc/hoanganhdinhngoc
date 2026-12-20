(function () {
    'use strict';

    const STORAGE_KEYS = {
        theme: 'nier-quota-theme',
        sound: 'nier-quota-sound',
        lang: 'nier-quota-lang',
        secret: 'nier-quota-secret',
        apiOverride: 'nier-quota-api-url',
        localData: 'nier-quota-local-snapshot',
        settings: 'nier-quota-settings',
    };

    const I18n = window.QuotaI18n;

    const state = {
        activeTab: 'google',
        range5h: '24h', // '24h' | '7d'
        mode: 'demo', // 'live' | 'local' | 'demo'
        lang: localStorage.getItem(STORAGE_KEYS.lang) || I18n.DEFAULT_LANG,
        snapshot: null,
        history: [],
        settings: { ...window.QuotaPlanner.DEFAULT_SETTINGS },
        lastFetchedAt: null,
        pollTimer: null,
        tickTimer: null,
        charts: {},
        soundEnabled: localStorage.getItem(STORAGE_KEYS.sound) !== '0',
    };

    const $ = (id) => document.getElementById(id);
    const tr = (key, vars) => I18n.t(state.lang, key, vars);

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
        if (diffSec < 60) return tr('ageSec', { n: diffSec });
        if (diffSec < 3600) return tr('ageMin', { n: Math.floor(diffSec / 60) });
        if (diffSec < 86400) return tr('ageHour', { n: Math.floor(diffSec / 3600) });
        return tr('ageDay', { n: Math.floor(diffSec / 86400) });
    }

    function applyTheme(theme) {
        if (theme === 'dark') {
            document.documentElement.setAttribute('data-theme', 'dark');
            document.documentElement.style.colorScheme = 'dark';
            document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#201e1d');
            document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', 'dark');
        } else {
            document.documentElement.removeAttribute('data-theme');
            document.documentElement.style.colorScheme = 'only light';
            document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#ccc6b0');
            document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', 'only light');
        }
        localStorage.setItem(STORAGE_KEYS.theme, theme);
        Object.values(state.charts).forEach(c => c && c.draw());
    }

    function closeAllCustomSelects() {
        document.querySelectorAll('.nier-select-menu').forEach((m) => {
            m.classList.add('hidden');
            m.classList.remove('open-up');
        });
        document.querySelectorAll('.nier-select-trigger').forEach((t) => {
            t.classList.remove('open');
            t.setAttribute('aria-expanded', 'false');
        });
    }

    function syncCustomSelect(selectEl) {
        if (!selectEl || !selectEl.parentNode) return;
        let wrap = selectEl.parentNode;
        if (!wrap || !wrap.classList.contains('nier-select-wrap')) {
            wrap = document.createElement('div');
            wrap.className = 'nier-select-wrap' + (selectEl.classList.contains('mono') ? ' mono-select' : '');
            selectEl.parentNode.insertBefore(wrap, selectEl);
            wrap.appendChild(selectEl);
            selectEl.classList.add('nier-select-native');
        }

        let trigger = wrap._trigger;
        let menu = wrap._menu;
        if (!trigger) {
            trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.className = 'nier-select-trigger';
            trigger.setAttribute('aria-haspopup', 'listbox');
            trigger.setAttribute('aria-expanded', 'false');

            menu = document.createElement('div');
            menu.className = 'nier-select-menu hidden';
            menu.setAttribute('role', 'listbox');

            wrap.appendChild(trigger);
            wrap.appendChild(menu);
            wrap._trigger = trigger;
            wrap._menu = menu;

            trigger.addEventListener('mouseenter', () => playSnd('hover-sound'));
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                const wasOpen = !menu.classList.contains('hidden');
                closeAllCustomSelects();
                if (!wasOpen) {
                    closeAllCustomDates();
                    const tRect = trigger.getBoundingClientRect();
                    const container = trigger.closest('.popupBody');
                    const cRect = container ? container.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
                    const spaceBelow = Math.min(window.innerHeight, cRect.bottom) - tRect.bottom;
                    const spaceAbove = tRect.top - Math.max(0, cRect.top);
                    if (spaceBelow < 180 && spaceAbove > spaceBelow) {
                        menu.classList.add('open-up');
                    } else {
                        menu.classList.remove('open-up');
                    }
                    menu.classList.remove('hidden');
                    trigger.classList.add('open');
                    trigger.setAttribute('aria-expanded', 'true');
                }
                playSnd('click-sound');
            });
        }

        if (!syncCustomSelect._docBound) {
            syncCustomSelect._docBound = true;
            document.addEventListener('click', (e) => {
                if (!e.target.closest('.nier-select-wrap')) {
                    closeAllCustomSelects();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    closeAllCustomSelects();
                }
            });
        }

        const opts = Array.from(selectEl.options);
        const selectedOpt = opts[selectEl.selectedIndex] || opts[0];
        trigger.innerHTML = '';
        const textSpan = document.createElement('span');
        textSpan.textContent = selectedOpt ? selectedOpt.textContent : '';
        const chevron = document.createElement('i');
        chevron.className = 'fas fa-chevron-down';
        chevron.setAttribute('aria-hidden', 'true');
        trigger.appendChild(textSpan);
        trigger.appendChild(chevron);

        menu.innerHTML = '';
        opts.forEach((opt) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'nier-select-option' + (opt.value === selectEl.value ? ' active' : '');
            btn.setAttribute('role', 'option');
            btn.setAttribute('aria-selected', opt.value === selectEl.value ? 'true' : 'false');
            btn.textContent = opt.textContent;
            btn.addEventListener('mouseenter', () => playSnd('hover-sound'));
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                selectEl.value = opt.value;
                selectEl.dispatchEvent(new Event('change', { bubbles: true }));
                closeAllCustomSelects();
                playSnd('click-sound');
                syncCustomSelect(selectEl);
            });
            menu.appendChild(btn);
        });
    }

    function syncAllCustomSelects() {
        document.querySelectorAll('select.nier-select').forEach((sel) => syncCustomSelect(sel));
    }

    function closeAllCustomDates() {
        document.querySelectorAll('.nier-date-popover').forEach((p) => p.classList.add('hidden'));
        document.querySelectorAll('.nier-date-trigger').forEach((t) => {
            t.classList.remove('open');
            t.setAttribute('aria-expanded', 'false');
        });
    }

    function parseYmd(ymd) {
        if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
        const [y, m, d] = ymd.split('-').map(Number);
        return { y, m: m - 1, d };
    }

    function toYmd(y, m, d) {
        return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    function renderDatePopover(wrap) {
        const inputEl = wrap._input;
        const pop = wrap._popover;
        const stateView = wrap._view;
        const months = I18n.DICT[state.lang]?.calMonths || I18n.DICT.en.calMonths;
        const wds = I18n.DICT[state.lang]?.calWeekdaysShort || I18n.DICT.en.calWeekdaysShort;

        const todayStr = formatLocalYmd(Date.now());
        const selectedVal = inputEl.value;
        const fromVal = $('hist-from')?.value || '';
        const toVal = $('hist-to')?.value || '';

        pop.innerHTML = '';

        // Header
        const header = document.createElement('div');
        header.className = 'nier-cal-header';

        const prevGroup = document.createElement('div');
        prevGroup.className = 'nier-cal-nav-group';
        const btnPrevY = document.createElement('button');
        btnPrevY.type = 'button';
        btnPrevY.className = 'nier-cal-nav';
        btnPrevY.textContent = '«';
        btnPrevY.onclick = (e) => { e.stopPropagation(); stateView.y -= 1; playSnd('click-sound'); renderDatePopover(wrap); };
        const btnPrevM = document.createElement('button');
        btnPrevM.type = 'button';
        btnPrevM.className = 'nier-cal-nav';
        btnPrevM.textContent = '‹';
        btnPrevM.onclick = (e) => {
            e.stopPropagation();
            stateView.m -= 1;
            if (stateView.m < 0) { stateView.m = 11; stateView.y -= 1; }
            playSnd('click-sound');
            renderDatePopover(wrap);
        };
        prevGroup.appendChild(btnPrevY);
        prevGroup.appendChild(btnPrevM);

        const title = document.createElement('span');
        title.className = 'mono';
        title.textContent = `${months[stateView.m]} ${stateView.y}`;

        const nextGroup = document.createElement('div');
        nextGroup.className = 'nier-cal-nav-group';
        const btnNextM = document.createElement('button');
        btnNextM.type = 'button';
        btnNextM.className = 'nier-cal-nav';
        btnNextM.textContent = '›';
        btnNextM.onclick = (e) => {
            e.stopPropagation();
            stateView.m += 1;
            if (stateView.m > 11) { stateView.m = 0; stateView.y += 1; }
            playSnd('click-sound');
            renderDatePopover(wrap);
        };
        const btnNextY = document.createElement('button');
        btnNextY.type = 'button';
        btnNextY.className = 'nier-cal-nav';
        btnNextY.textContent = '»';
        btnNextY.onclick = (e) => { e.stopPropagation(); stateView.y += 1; playSnd('click-sound'); renderDatePopover(wrap); };
        nextGroup.appendChild(btnNextM);
        nextGroup.appendChild(btnNextY);

        header.appendChild(prevGroup);
        header.appendChild(title);
        header.appendChild(nextGroup);
        pop.appendChild(header);

        // Weekdays row
        const wdRow = document.createElement('div');
        wdRow.className = 'nier-cal-weekdays';
        wds.forEach((wd) => {
            const cell = document.createElement('div');
            cell.className = 'nier-cal-wd';
            cell.textContent = wd;
            wdRow.appendChild(cell);
        });
        pop.appendChild(wdRow);

        // Days grid (6 weeks = 42 cells)
        const grid = document.createElement('div');
        grid.className = 'nier-cal-grid';
        const firstDow = new Date(stateView.y, stateView.m, 1).getDay();
        const startDate = new Date(stateView.y, stateView.m, 1 - firstDow);

        for (let i = 0; i < 42; i++) {
            const d = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
            const ymd = toYmd(d.getFullYear(), d.getMonth(), d.getDate());
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'nier-cal-day';
            btn.textContent = String(d.getDate());

            if (d.getMonth() !== stateView.m) btn.classList.add('is-other-month');
            if (ymd === todayStr) btn.classList.add('is-today');
            if (fromVal && toVal && ymd > fromVal && ymd < toVal) btn.classList.add('is-in-range');
            if (ymd === selectedVal) btn.classList.add('is-selected');

            btn.addEventListener('mouseenter', () => playSnd('hover-sound'));
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                inputEl.value = ymd;
                inputEl.dispatchEvent(new Event('change', { bubbles: true }));
                playSnd('click-sound');
                closeAllCustomDates();
                syncAllCustomDates();
            });
            grid.appendChild(btn);
        }
        pop.appendChild(grid);

        // Footer
        const footer = document.createElement('div');
        footer.className = 'nier-cal-footer';
        const btnToday = document.createElement('button');
        btnToday.type = 'button';
        btnToday.className = 'themebutton';
        btnToday.textContent = tr('calToday');
        btnToday.onclick = (e) => {
            e.stopPropagation();
            inputEl.value = todayStr;
            inputEl.dispatchEvent(new Event('change', { bubbles: true }));
            playSnd('click-sound');
            closeAllCustomDates();
            syncAllCustomDates();
        };
        const btnClose = document.createElement('button');
        btnClose.type = 'button';
        btnClose.className = 'themebutton';
        btnClose.textContent = tr('calClose');
        btnClose.onclick = (e) => {
            e.stopPropagation();
            playSnd('click-sound');
            closeAllCustomDates();
        };
        footer.appendChild(btnToday);
        footer.appendChild(btnClose);
        pop.appendChild(footer);
    }

    function syncCustomDatePicker(inputEl) {
        if (!inputEl || !inputEl.parentNode) return;
        let wrap = inputEl.parentNode;
        if (!wrap.classList.contains('nier-date-wrap')) {
            wrap = document.createElement('div');
            wrap.className = 'nier-date-wrap';
            inputEl.parentNode.insertBefore(wrap, inputEl);
            wrap.appendChild(inputEl);
            inputEl.classList.add('nier-date-native');
        }

        wrap._input = inputEl;
        const parsed = parseYmd(inputEl.value) || parseYmd(formatLocalYmd(Date.now()));
        if (!wrap._view) {
            wrap._view = { y: parsed.y, m: parsed.m };
        }

        let trigger = wrap._trigger;
        let pop = wrap._popover;
        if (!trigger) {
            trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.className = 'nier-date-trigger';
            trigger.setAttribute('aria-haspopup', 'dialog');
            trigger.setAttribute('aria-expanded', 'false');

            pop = document.createElement('div');
            pop.className = 'nier-date-popover hidden';
            pop.setAttribute('role', 'dialog');

            wrap.appendChild(trigger);
            wrap.appendChild(pop);
            wrap._trigger = trigger;
            wrap._popover = pop;

            trigger.addEventListener('mouseenter', () => playSnd('hover-sound'));
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                const wasOpen = !pop.classList.contains('hidden');
                closeAllCustomSelects();
                closeAllCustomDates();
                if (!wasOpen) {
                    const p = parseYmd(inputEl.value) || parseYmd(formatLocalYmd(Date.now()));
                    wrap._view = { y: p.y, m: p.m };
                    renderDatePopover(wrap);
                    const tRect = trigger.getBoundingClientRect();
                    if (tRect.left + 272 > window.innerWidth) {
                        pop.classList.add('align-right');
                    } else {
                        pop.classList.remove('align-right');
                    }
                    pop.classList.remove('hidden');
                    trigger.classList.add('open');
                    trigger.setAttribute('aria-expanded', 'true');
                }
                playSnd('click-sound');
            });
        }

        if (!syncCustomDatePicker._docBound) {
            syncCustomDatePicker._docBound = true;
            document.addEventListener('click', (e) => {
                if (!e.target.closest('.nier-date-wrap')) {
                    closeAllCustomDates();
                }
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    closeAllCustomDates();
                }
            });
        }

        trigger.innerHTML = '';
        const textSpan = document.createElement('span');
        textSpan.textContent = inputEl.value || 'YYYY-MM-DD';
        const icon = document.createElement('i');
        icon.className = 'far fa-calendar-alt';
        icon.setAttribute('aria-hidden', 'true');
        trigger.appendChild(textSpan);
        trigger.appendChild(icon);
    }

    function syncAllCustomDates() {
        document.querySelectorAll('input.nier-date-input').forEach((inp) => syncCustomDatePicker(inp));
    }

    function initStickyHistoryFilter() {
        const topbar = document.querySelector('.topbar');
        const sentinel = $('hist-filter-sentinel');
        const section = $('hist-filter-section');
        if (!topbar || !sentinel || !section) return;

        const updateTopbarH = () => {
            const h = topbar.getBoundingClientRect().height;
            document.documentElement.style.setProperty('--topbar-h', `${h.toFixed(2)}px`);
        };
        updateTopbarH();
        if (typeof ResizeObserver !== 'undefined') {
            new ResizeObserver(updateTopbarH).observe(topbar);
        }
        window.addEventListener('resize', updateTopbarH, { passive: true });

        let isStuck = false;
        let rafId = null;

        const setStuckState = (next) => {
            if (isStuck === next) return;
            isStuck = next;
            section.classList.toggle('is-stuck', next);
            topbar.classList.toggle('is-fused', next);
        };

        const evaluate = () => {
            rafId = null;
            if (state.activeTab !== 'history') {
                setStuckState(false);
                return;
            }
            const topH = topbar.getBoundingClientRect().height;
            const rect = sentinel.getBoundingClientRect();
            const scrollY = window.scrollY || window.pageYOffset || 0;
            if (!isStuck && scrollY >= 8 && rect.top <= topH + 1) {
                setStuckState(true);
            } else if (isStuck && (scrollY <= 2 || rect.top >= topH + 12)) {
                setStuckState(false);
            }
        };

        const scheduleEvaluate = () => {
            if (rafId !== null) return;
            rafId = requestAnimationFrame(evaluate);
        };

        state.syncStickyFilter = () => {
            updateTopbarH();
            evaluate();
        };

        window.addEventListener('scroll', scheduleEvaluate, { passive: true });
        window.addEventListener('resize', () => {
            updateTopbarH();
            scheduleEvaluate();
        }, { passive: true });
    }

    function renderHistoryHeatmap(heatmap) {
        const board = $('hist-heatmap-board');
        const titleEl = $('hist-heatmap-title');
        const metaEl = $('hist-heatmap-meta');
        const streakEl = $('hist-heatmap-streak');
        const tooltip = $('hist-heatmap-tooltip');
        const scroller = $('hist-heatmap-scroll');
        if (!board || !heatmap) return;

        const year = heatmap.year || new Date().getFullYear();
        titleEl.textContent = tr('histHeatmapTitle', { year });
        metaEl.textContent = tr('histHeatmapMeta', {
            days: heatmap.activeDays ?? 0,
            bursts: heatmap.totalBursts ?? 0,
        });
        streakEl.textContent = tr('histHeatmapStreak', {
            curr: heatmap.currentStreak ?? 0,
            best: heatmap.longestStreak ?? 0,
        });

        const dayMap = new Map();
        for (const d of heatmap.days || []) {
            dayMap.set(d.date, d);
        }

        const months = I18n.DICT[state.lang]?.calMonths || I18n.DICT.en.calMonths;
        const wds = I18n.DICT[state.lang]?.calWeekdaysShort || I18n.DICT.en.calWeekdaysShort;

        const jan1 = new Date(year, 0, 1);
        const dec31 = new Date(year, 11, 31);
        const startPad = jan1.getDay(); // 0=Sun..6=Sat
        const totalDaysInYear = Math.round((dec31 - jan1) / 86400000) + 1;
        const totalCells = Math.ceil((startPad + totalDaysInYear) / 7) * 7;
        const totalWeeks = totalCells / 7;

        board.innerHTML = '';

        // Month labels row aligned by week column
        const monthsRow = document.createElement('div');
        monthsRow.className = 'heatmap-months';
        monthsRow.style.gridTemplateColumns = `repeat(${totalWeeks}, var(--hm-cell))`;

        const monthCols = new Map();
        for (let i = 0; i < totalDaysInYear; i++) {
            const d = new Date(year, 0, 1 + i);
            if (d.getDate() === 1) {
                const weekIdx = Math.floor((startPad + i) / 7);
                monthCols.set(weekIdx, months[d.getMonth()]);
            }
        }
        monthCols.forEach((label, weekIdx) => {
            const lbl = document.createElement('span');
            lbl.className = 'heatmap-month-label';
            lbl.style.gridColumn = String(weekIdx + 1);
            lbl.style.gridRow = '1';
            lbl.textContent = label;
            monthsRow.appendChild(lbl);
        });
        board.appendChild(monthsRow);

        // Weekday labels column (show Mon, Wed, Fri)
        const wdCol = document.createElement('div');
        wdCol.className = 'heatmap-weekdays';
        for (let r = 0; r < 7; r++) {
            const lbl = document.createElement('span');
            lbl.textContent = (r === 1 || r === 3 || r === 5) ? wds[r] : '';
            wdCol.appendChild(lbl);
        }
        board.appendChild(wdCol);

        // Cells grid
        const grid = document.createElement('div');
        grid.className = 'heatmap-grid';

        const showTooltip = (cellEl, info, ymd) => {
            if (!tooltip) return;
            const body = info && info.level > 0
                ? tr('histHeatmapTooltip', {
                    spend: (info.spendPct ?? 0).toFixed(1),
                    bursts: info.bursts ?? 0,
                    peak: (info.peak5hPct ?? 0).toFixed(1),
                })
                : tr('histHeatmapNoActivity');
            tooltip.innerHTML = `<strong>${ymd}</strong><br/>${body}`;
            tooltip.classList.remove('hidden');
            const rect = cellEl.getBoundingClientRect();
            const ttW = tooltip.offsetWidth || 180;
            const ttH = tooltip.offsetHeight || 42;
            let left = rect.left + rect.width / 2 - ttW / 2;
            left = Math.max(8, Math.min(window.innerWidth - ttW - 8, left));
            let top = rect.top - ttH - 8;
            if (top < 8) top = rect.bottom + 8;
            tooltip.style.left = `${left}px`;
            tooltip.style.top = `${top}px`;
        };

        const hideTooltip = () => {
            if (tooltip) tooltip.classList.add('hidden');
            grid.querySelectorAll('.heatmap-cell.is-active').forEach((el) => el.classList.remove('is-active'));
        };

        for (let cellIdx = 0; cellIdx < totalCells; cellIdx++) {
            const dayOffset = cellIdx - startPad;
            const cell = document.createElement('button');
            cell.type = 'button';

            if (dayOffset < 0 || dayOffset >= totalDaysInYear) {
                cell.className = 'heatmap-cell is-empty';
                cell.tabIndex = -1;
                grid.appendChild(cell);
                continue;
            }

            const d = new Date(year, 0, 1 + dayOffset);
            const ymd = toYmd(d.getFullYear(), d.getMonth(), d.getDate());
            const info = dayMap.get(ymd);
            const level = info ? Math.min(4, Math.max(0, info.level || 0)) : 0;

            cell.className = `heatmap-cell hm-l${level}`;
            cell.setAttribute('aria-label', `${ymd}`);

            cell.addEventListener('mouseenter', () => showTooltip(cell, info, ymd));
            cell.addEventListener('mouseleave', hideTooltip);
            cell.addEventListener('click', (e) => {
                e.stopPropagation();
                playSnd('click-sound');
                grid.querySelectorAll('.heatmap-cell.is-active').forEach((el) => el.classList.remove('is-active'));
                cell.classList.add('is-active');
                showTooltip(cell, info, ymd);
            });

            grid.appendChild(cell);
        }
        board.appendChild(grid);

        if (!renderHistoryHeatmap._docBound) {
            renderHistoryHeatmap._docBound = true;
            document.addEventListener('click', (e) => {
                if (!e.target.closest('.heatmap-cell')) hideTooltip();
            });
            window.addEventListener('scroll', hideTooltip, { passive: true });
        }

        // Scroll mobile view toward right/latest month if viewing current year
        if (scroller && window.innerWidth < 768 && year === new Date().getFullYear()) {
            requestAnimationFrame(() => {
                scroller.scrollLeft = scroller.scrollWidth;
            });
        }

        // Populate Year Activity Insights sidebar
        const sideGrid = $('hist-hm-side-grid');
        if (sideGrid) {
            const elapsed = heatmap.daysElapsedInYear ?? 0;
            const activeRate = (heatmap.activeRatePct ?? 0).toFixed(1);
            const avgBursts = (heatmap.avgBurstsPerActiveDay ?? 0).toFixed(1);
            const peakD = heatmap.peakDay;
            const topM = heatmap.topMonth;
            const peakDateShort = peakD ? `${peakD.date.slice(5)}` : '--';
            const peakVal = peakD ? `${peakD.spendPct.toFixed(1)}%` : '--';
            const peakSub = peakD
                ? `${peakDateShort} · ${tr('histHmPeakDaySub', { bursts: peakD.bursts, peak: peakD.peak5hPct.toFixed(0) })}`
                : '--';
            const topMonthLabel = topM != null ? `${months[topM.month]} ${topM.spendPct.toFixed(0)}%` : '--';
            const topMonthSub = topM != null
                ? tr('histHmTopMonthSub', { days: topM.activeDays, bursts: topM.bursts })
                : '--';
            const wdShare = Math.round(heatmap.weekdaySharePct ?? 0);
            const wkndShare = Math.round(heatmap.weekendSharePct ?? 0);

            sideGrid.innerHTML = `
                <div class="hm-stat-tile">
                    <div class="hm-stat-label">${tr('histHmActiveRate')}</div>
                    <div class="hm-stat-val">${activeRate}%</div>
                    <div class="hm-stat-sub">${tr('histHmActiveRateSub', { active: heatmap.activeDays ?? 0, elapsed, bursts: avgBursts })}</div>
                </div>
                <div class="hm-stat-tile">
                    <div class="hm-stat-label">${tr('histHmPeakDay')}</div>
                    <div class="hm-stat-val">${peakVal}</div>
                    <div class="hm-stat-sub">${peakSub}</div>
                </div>
                <div class="hm-stat-tile">
                    <div class="hm-stat-label">${tr('histHmTopMonth')}</div>
                    <div class="hm-stat-val">${topMonthLabel}</div>
                    <div class="hm-stat-sub">${topMonthSub}</div>
                </div>
                <div class="hm-stat-tile">
                    <div class="hm-stat-label">${tr('histHmWdSplit')}</div>
                    <div class="hm-stat-val">${wdShare}% / ${wkndShare}%</div>
                    <div class="hm-stat-sub">${tr('histHmWdSplitSub')}</div>
                </div>
            `;
        }

        const distEl = $('hist-hm-dist');
        if (distEl) {
            const counts = Array.isArray(heatmap.levelCounts) ? heatmap.levelCounts : [0, 0, 0, 0, 0];
            const maxLvlCount = Math.max(1, counts[1] || 0, counts[2] || 0, counts[3] || 0, counts[4] || 0);
            const rows = [
                { lvl: 1, label: tr('histHmLvl1'), count: counts[1] || 0 },
                { lvl: 2, label: tr('histHmLvl2'), count: counts[2] || 0 },
                { lvl: 3, label: tr('histHmLvl3'), count: counts[3] || 0 },
                { lvl: 4, label: tr('histHmLvl4'), count: counts[4] || 0 },
            ];
            distEl.innerHTML = rows.map((r) => {
                const pct = Math.round((r.count / maxLvlCount) * 100);
                return `
                    <div class="hm-dist-row">
                        <span class="hm-dist-swatch hm-l${r.lvl}" style="background: var(--hm-${r.lvl})"></span>
                        <span class="hm-dist-label">${r.label}</span>
                        <div class="hm-dist-track"><div class="hm-dist-fill" style="width:${pct}%; background:var(--hm-${r.lvl})"></div></div>
                        <span class="hm-dist-count">${r.count}d</span>
                    </div>
                `;
            }).join('');
        }
    }

    function applyLanguage(lang) {
        state.lang = lang === 'vi' ? 'vi' : 'en';
        localStorage.setItem(STORAGE_KEYS.lang, state.lang);
        I18n.applyStaticI18n(state.lang);
        syncAllCustomSelects();
        syncAllCustomDates();
        if (state.snapshot) renderAll();
        if (state.histData) renderHistoryTab();
    }

    function loadSettings() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) || 'null');
            if (saved && typeof saved === 'object') {
                state.settings = { ...window.QuotaPlanner.DEFAULT_SETTINGS, ...saved };
                if (saved.lang && !localStorage.getItem(STORAGE_KEYS.lang)) {
                    state.lang = saved.lang === 'vi' ? 'vi' : 'en';
                }
            }
        } catch {
            // ignore
        }
    }

    function syncFormInputs() {
        $('set-lang').value = state.lang;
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
        syncAllCustomSelects();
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
        const noticeLabel = $('notice-label');

        badge.classList.remove('is-live', 'is-demo', 'is-error');
        if (state.mode === 'live') {
            badge.classList.add('is-live');
            shortEl.textContent = tr('badgeLiveShort');
            textEl.textContent = tr('badgeLiveText');
            notice.classList.add('hidden');
        } else if (state.mode === 'local') {
            badge.classList.add('is-demo');
            shortEl.textContent = tr('badgeLocalShort');
            textEl.textContent = tr('badgeLocalText');
            notice.classList.remove('hidden');
            noticeLabel.innerHTML = `<i class="fas fa-satellite-dish"></i> <span>${tr('noticeLocalLabel')}</span>`;
            $('notice-msg').textContent = tr('noticeLocalMsg');
        } else {
            badge.classList.add('is-demo');
            shortEl.textContent = tr('badgeDemoShort');
            textEl.textContent = tr('badgeDemoText');
            notice.classList.remove('hidden');
            noticeLabel.innerHTML = `<i class="fas fa-satellite-dish"></i> <span>${tr('noticeDemoLabel')}</span>`;
            $('notice-msg').textContent = tr('noticeDemoMsg');
        }
    }

    function getBarColorClass(remainingPct) {
        if (remainingPct <= 10) return 'fill-red';
        if (remainingPct <= 25) return 'fill-amber';
        return 'fill-green';
    }

    function getLocalizedVerdict(plan) {
        const end = Math.min(100, plan.projectedEndUsedPct).toFixed(1);
        const left = plan.projectedLeftoverPct.toFixed(1);
        const burn = plan.avgDailyBurnPct.toFixed(1);
        const req = plan.requiredAvgDailyPaceFromNow.toFixed(1);

        if (plan.status === 'EXHAUSTED') {
            return { badge: tr('verdictExhausted'), detail: tr('verdictExhaustedDetail'), sub: tr('verdictProjectedSub', { end, left }) };
        }
        if (plan.status === 'DEPLETION_RISK') {
            return {
                badge: tr('verdictDepletion'),
                detail: tr('verdictDepletionDetail', { burn, early: (plan.earlyDepletionHours || 0).toFixed(0), req }),
                sub: tr('verdictProjectedSub', { end, left }),
            };
        }
        if (plan.status === 'WASTE_RISK') {
            return {
                badge: tr('verdictWaste'),
                detail: tr('verdictWasteDetail', { burn, left, req }),
                sub: tr('verdictProjectedSub', { end, left }),
            };
        }
        return {
            badge: tr('verdictOptimal'),
            detail: tr('verdictOptimalDetail', { end, left }),
            sub: tr('verdictProjectedSub', { end, left }),
        };
    }

    function getLocalized5hAdvisory(plan) {
        if (plan.fiveHourAlertLevel === 'low') {
            return tr('adv5hLow', { pct: plan.fiveHourRemainingPct.toFixed(0) });
        }
        if (plan.fiveHourAlertLevel === 'done') {
            return tr('adv5hDone', { pct: plan.fiveHourRemainingPct.toFixed(0) });
        }
        return tr('adv5hOk', {
            pct: plan.fiveHourRemainingPct.toFixed(0),
            wins: plan.num5hWindowsLeftToday ?? 1,
            rem: Math.max(0, plan.remainingTodayPct).toFixed(1),
        });
    }

    function getLocalizedBaselineSrc(src) {
        if (src === 'history') return tr('baselineHistory');
        if (src === 'cycle-start') return tr('baselineCycleStart');
        if (src === 'first-today') return tr('baselineFirstToday');
        if (src === 'manual') return tr('baselineManual');
        return tr('baselineEstimated');
    }

    function renderGoogleTab(plan) {
        const now = new Date(plan.nowMs);
        const dd = String(now.getDate()).padStart(2, '0');
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        $('today-date-pill').textContent = `${dd}/${mm}`;

        // Hero 1: Today's Plan
        $('kpi-today-target').textContent = `${plan.todayTargetPct.toFixed(1)}%`;
        $('kpi-today-used-tag').textContent = tr('spentTag', { pct: plan.usedTodayPct.toFixed(1) });
        $('sub-target-end').textContent = `${plan.settings.targetEndPct.toFixed(1)}%`;
        $('sub-today-start').textContent = `${plan.todayStartUsedPct.toFixed(1)}%`;

        // Hero 2: Remaining Until EOD
        const remToday = plan.remainingTodayPct;
        const heroRemCard = $('card-today-remaining');
        heroRemCard.classList.remove('accent-green', 'accent-amber', 'accent-red', 'accent-cyan');
        if (remToday <= 0) {
            $('kpi-today-remaining').textContent = tr('doneTag', { pct: remToday.toFixed(1) });
            $('kpi-today-pace-tag').textContent = tr('onTargetTag');
            heroRemCard.classList.add('accent-cyan');
        } else {
            $('kpi-today-remaining').textContent = `+${remToday.toFixed(1)}%`;
            $('kpi-today-pace-tag').textContent = tr('pacePerHour', { rate: plan.requiredHourlyPaceToday.toFixed(2) });
            heroRemCard.classList.add(plan.status === 'DEPLETION_RISK' ? 'accent-red' : 'accent-green');
        }

        const midnightMs = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0).getTime();
        $('eod-countdown').textContent = `EOD ${formatDuration(midnightMs - plan.nowMs, false)}`;
        $('sub-active-hours-left').textContent = tr('activeHoursLeft', { hrs: plan.remainingActiveHoursToday.toFixed(1) });
        $('sub-5h-fit').textContent = tr('fiveHourFitShort', { pct: plan.fiveHourRemainingPct.toFixed(0) });

        // Weekly Gauge
        $('weekly-rem-pct').textContent = `${plan.weeklyRemainingPct.toFixed(1)}%`;
        $('weekly-used-pct').textContent = `${plan.weeklyUsedPct.toFixed(1)}%`;
        $('weekly-reset-clock').textContent = formatDuration(plan.remainingCycleMs, true);
        $('weekly-reset-exact').textContent = `${tr('resetPrefix')} ${formatDateTime(plan.weeklyResetMs)}`;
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
        $('fiveh-reset-exact').textContent = `${tr('resetAtPrefix')} ${formatDateTime(plan.fiveHourResetMs)}`;
        $('fiveh-window-note').textContent = plan.fiveHourRemainingPct <= 10 ? tr('nearFiveHourCap') : tr('stableWindow');

        const hBar = $('fiveh-bar-fill');
        hBar.style.width = `${plan.fiveHourUsedPct}%`;
        hBar.className = `nier-bar-fill ${getBarColorClass(plan.fiveHourRemainingPct)}`;

        // Verdict Bar
        const vBar = $('verdict-bar');
        vBar.className = `col-12 section verdict-bar status-${plan.status}`;
        const verdict = getLocalizedVerdict(plan);
        $('verdict-badge').textContent = verdict.badge;
        $('verdict-text').textContent = verdict.detail;
        $('verdict-sub').textContent = verdict.sub;

        // Roadmap Table
        const remNeed = Math.max(0, plan.settings.targetEndPct - plan.weeklyUsedPct);
        $('roadmap-total-rem').textContent = tr('roadmapLeftToSpend', { pct: remNeed.toFixed(1) });
        const tbody = $('roadmap-tbody');
        tbody.innerHTML = '';
        const wdList = I18n.DICT[state.lang]?.weekdays || I18n.DICT.en.weekdays;
        for (const row of plan.roadmap) {
            const trEl = document.createElement('tr');
            if (row.isToday) trEl.className = 'is-today';
            const dayName = row.dayOfWeek != null ? `${wdList[row.dayOfWeek]} ${row.ddMm}` : row.dateLabel;
            const tag = row.isToday
                ? `<span class="day-pill">${tr('pillToday')}</span>`
                : (row.isResetDay ? `<span class="day-pill">${tr('pillReset')}</span>` : '');
            trEl.innerHTML = `
                <td>${dayName}${tag}</td>
                <td class="num-col">${row.weightedHours.toFixed(1)}h</td>
                <td class="num-col">+${row.plannedSpendPct.toFixed(1)}%</td>
                <td class="num-col">${row.cumulativeTargetPct.toFixed(1)}%</td>
            `;
            tbody.appendChild(trEl);
        }

        // Telemetry grid
        const unitDay = state.lang === 'vi' ? 'ngày' : 'day';
        const unitHr = state.lang === 'vi' ? 'giờ' : 'hr';
        $('tele-plan-badge').textContent = state.snapshot?.plan || 'Google AI Pro';
        $('tele-avg-daily').textContent = `${plan.avgDailyBurnPct.toFixed(1)}%/${unitDay}`;
        const recStr = plan.recent24hDailyBurnPct !== null ? `${plan.recent24hDailyBurnPct.toFixed(1)}%/${unitDay}` : '--';
        $('tele-avg-hourly').textContent = tr('teleAvgHourlySub', { hourly: plan.avgHourlyBurnPct.toFixed(2), recent: recStr });
        $('tele-req-daily').textContent = `${plan.requiredAvgDailyPaceFromNow.toFixed(1)}%/${unitDay}`;
        $('tele-req-hourly').textContent = tr('teleReqTodaySub', { hourly: plan.requiredHourlyPaceToday.toFixed(2) });
        $('tele-proj-end').textContent = `${plan.projectedEndUsedPct.toFixed(1)}%`;
        $('tele-proj-waste').textContent = plan.projectedDepletionAt
            ? tr('teleProjDepleteSub', { dt: formatDateTime(plan.projectedDepletionAt) })
            : tr('teleProjWasteSub', { left: plan.projectedLeftoverPct.toFixed(1) });
        $('tele-cycle-dates').textContent = `${formatDateTime(plan.cycleStartMs)} → ${formatDateTime(plan.weeklyResetMs)}`;
        $('tele-models-list').textContent = (state.snapshot?.google?.models || ['Gemini 4 Neon', 'Gemini 4 Carbon', 'Gemini 4 Hydrogen']).join(' · ');
        $('tele-5h-status').textContent = tr('teleFiveHourVal', {
            pct: plan.fiveHourRemainingPct.toFixed(0),
            clock: formatDuration(plan.fiveHourRemainingMs, false),
        });
        $('tele-5h-advice').textContent = getLocalized5hAdvisory(plan);
        $('tele-rem-hours').textContent = `${plan.remainingCycleHours.toFixed(1)} ${unitHr}`;
        $('tele-elapsed-hours').textContent = tr('teleElapsedSub', { hrs: plan.elapsedCycleHours.toFixed(1) });
        $('tele-source').textContent = state.snapshot?.source || '--';
        $('tele-history-count').textContent = tr('teleHistorySub', {
            count: state.history.length,
            age: formatRelativeAge(state.snapshot?.timestamp),
        });
        const overages = state.snapshot?.credits?.overagesEnabled;
        $('tele-credits').textContent = overages === true ? tr('creditsOn') : (overages === false ? tr('creditsOff') : tr('creditsUnknown'));
        $('tele-baseline-src').textContent = tr('teleBaselineSub', {
            pct: plan.todayStartUsedPct.toFixed(1),
            src: getLocalizedBaselineSrc(plan.todayBaselineSource),
        });

        // Render Chart 1: Weekly Trajectory
        if (state.charts.weekly) {
            const series = [
                {
                    label: tr('legendIdeal'),
                    points: plan.charts.idealLine,
                    color: 'rgba(100, 98, 86, 0.7)',
                    dash: [4, 4],
                    width: 1.5,
                    showEndDot: false,
                },
                {
                    label: tr('legendProjected'),
                    points: plan.charts.projectedLine,
                    color: '#B88A2D',
                    dash: [2, 3],
                    width: 1.8,
                },
                {
                    label: tr('legendReplanned'),
                    points: plan.charts.replannedLine,
                    color: '#2B8C84',
                    dash: [6, 3],
                    width: 2.2,
                },
            ];

            if (plan.charts.leadInLine && plan.charts.leadInLine.length === 2) {
                series.push({
                    label: tr('legendLeadIn'),
                    points: plan.charts.leadInLine,
                    color: 'rgba(75, 67, 64, 0.35)',
                    dash: [2, 4],
                    width: 1.4,
                    showEndDot: false,
                });
            }

            series.push({
                label: tr('legendActual'),
                points: plan.charts.actualLine,
                color: document.documentElement.getAttribute('data-theme') === 'dark' ? '#d3cebb' : '#4b4340',
                fill: document.documentElement.getAttribute('data-theme') === 'dark' ? 'rgba(211,206,187,0.12)' : 'rgba(75,67,64,0.14)',
                width: 2.6,
            });

            state.charts.weekly.setData({
                xMin: plan.cycleStartMs,
                xMax: plan.weeklyResetMs,
                yMin: 0,
                yMax: 100,
                nowMs: plan.nowMs,
                targetBand: [95, 100],
                emptyText: tr('chartEmpty'),
                series,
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
                emptyText: tr('chartEmpty'),
                series: [
                    {
                        label: tr('legendWeeklyCum'),
                        points: ptsWk,
                        color: '#4E7A45',
                        dash: [4, 3],
                        width: 1.6,
                    },
                    {
                        label: tr('legend5hUsed'),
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
        $('others-sync-time').textContent = `${tr('updatedPrefix')} ${formatDateTime(snap?.timestamp)} (${formatRelativeAge(snap?.timestamp)})`;
        const grid = $('others-cards');
        grid.innerHTML = '';

        const others = snap?.others || [];
        if (others.length === 0) {
            grid.innerHTML = `
                <div class="section" style="padding:18px;">
                    <strong>${tr('othersEmptyTitle')}</strong>
                    <p style="margin-top:6px; color:var(--ink-soft);">${tr('othersEmptyBody')}</p>
                </div>
            `;
        } else {
            for (const model of others) {
                const card = document.createElement('article');
                card.className = 'section partner-card';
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
                                <strong>${tr('partnerWeekly')}</strong>
                                <span class="mono">${tr('partnerResetIn', { clock: wResetMs !== null ? formatDuration(wResetMs, true) : '--' })}</span>
                            </div>
                            <div class="quota-top-nums">
                                <div class="quota-left-metric"><span class="quota-pct-big">${wRem}</span><span class="quota-pct-label">${tr('partnerLeftLabel')}</span></div>
                                <div class="quota-used-side">${tr('usedLabel')} <strong>${wUsed}</strong></div>
                            </div>
                            <div class="nier-bar-wrap">
                                <div class="nier-bar-fill ${getBarColorClass(w.remainingPct ?? 100)}" style="width: ${w.usedPct ?? 0}%"></div>
                            </div>
                            <div class="quota-meta-row">
                                <span>${tr('partnerResetAt', { dt: formatDateTime(w.resetAt) })}</span>
                            </div>
                        </div>

                        <div class="partner-bucket">
                            <div class="partner-bucket-head">
                                <strong>${tr('partnerFiveHour')}</strong>
                                <span class="mono">${tr('partnerResetIn', { clock: hResetMs !== null ? formatDuration(hResetMs, false) : '--' })}</span>
                            </div>
                            <div class="quota-top-nums">
                                <div class="quota-left-metric"><span class="quota-pct-big">${hRem}</span><span class="quota-pct-label">${tr('partnerLeftLabel')}</span></div>
                                <div class="quota-used-side">${tr('usedLabel')} <strong>${hUsed}</strong></div>
                            </div>
                            <div class="nier-bar-wrap">
                                <div class="nier-bar-fill ${getBarColorClass(h.remainingPct ?? 100)}" style="width: ${h.usedPct ?? 0}%"></div>
                            </div>
                            <div class="quota-meta-row">
                                <span>${tr('partnerResetAt', { dt: formatDateTime(h.resetAt) })}</span>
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
                item.innerHTML = `<span class="legend-swatch" style="background:${color}"></span> ${m.label} ${tr('othersChartLegendSuffix')}`;
                legendEl.appendChild(item);
            });

            state.charts.others.setData({
                yMin: 0,
                yMax: 100,
                nowMs,
                emptyText: tr('chartEmpty'),
                series,
            });
        }
    }

    function renderAll() {
        if (!state.snapshot) return;
        const nowMs = Date.now();
        updateStatusBadge();
        $('sync-age').textContent = state.snapshot.timestamp
            ? `${tr('syncAgePrefix')} ${formatRelativeAge(state.snapshot.timestamp)}`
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
                    if (data.settings.lang && !localStorage.getItem(STORAGE_KEYS.lang)) {
                        applyLanguage(data.settings.lang);
                    }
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
            throw new Error(tr('msgNeedSecret'));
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
        document.querySelectorAll('.tab-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.tab === tabName);
        });
        $('tab-google').classList.toggle('hidden', tabName !== 'google');
        $('tab-others').classList.toggle('hidden', tabName !== 'others');
        $('tab-history').classList.toggle('hidden', tabName !== 'history');
        closeAllCustomSelects();
        closeAllCustomDates();
        if (tabName !== 'history') {
            $('hist-filter-section')?.classList.remove('is-stuck');
            document.querySelector('.topbar')?.classList.remove('is-fused');
        }
        if (typeof state.syncStickyFilter === 'function') {
            requestAnimationFrame(() => state.syncStickyFilter());
        }
        if (tabName === 'history' && !state.histData) {
            fetchHistoryStats();
        }
        requestAnimationFrame(() => {
            Object.values(state.charts).forEach(c => c && c.draw());
        });
    }

    function getStatsApiUrl() {
        const base = getApiUrl().replace(/\/+$/, '');
        return `${base}/stats`;
    }

    function formatLocalYmd(ms = Date.now()) {
        const d = new Date(ms);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }

    async function fetchHistoryStats() {
        const gran = $('hist-granularity')?.value || 'day';
        const preset = state.histPreset || '';
        const params = new URLSearchParams();
        params.set('granularity', gran);
        if (preset && preset !== 'custom') {
            params.set('preset', preset);
        } else {
            const fromVal = $('hist-from').value;
            const toVal = $('hist-to').value;
            if (fromVal) params.set('from', fromVal);
            if (toVal) params.set('to', toVal);
        }

        $('hist-range-meta').textContent = tr('histLoading');
        try {
            const res = await fetch(`${getStatsApiUrl()}?${params.toString()}`, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (!data || !data.ok) throw new Error(data?.error || 'Invalid stats response');
            state.histData = data;
            $('hist-from').value = data.range.from;
            $('hist-to').value = data.range.to;
            syncAllCustomDates();
            renderHistoryTab();
        } catch (err) {
            $('hist-range-meta').textContent = tr('histError');
            console.error('History stats error:', err);
        }
    }

    function downloadHistoryExport(fmt) {
        const gran = $('hist-granularity')?.value || 'day';
        const params = new URLSearchParams();
        params.set('granularity', gran);
        params.set('export', fmt);
        if (state.histPreset && state.histPreset !== 'custom') {
            params.set('preset', state.histPreset);
        } else {
            if ($('hist-from').value) params.set('from', $('hist-from').value);
            if ($('hist-to').value) params.set('to', $('hist-to').value);
        }
        window.open(`${getStatsApiUrl()}?${params.toString()}`, '_blank');
    }

    function renderHistoryTab() {
        const data = state.histData;
        if (!data) return;

        const r = data.range || {};
        const s = data.summary || {};
        const wdList = I18n.DICT[state.lang]?.weekdays || I18n.DICT.en.weekdays;

        $('hist-range-meta').textContent = tr('histRangeMeta', {
            days: r.activeDays ?? 0,
            snaps: r.totalSnapshots ?? 0,
        });

        // 6 Core KPI Cards
        const habit = s.habit || {};
        const trend = s.trend || {};

        $('hist-avg-daily').textContent = `${(s.avgDailyPct ?? 0).toFixed(1)}%`;
        $('hist-avg-weekly-sub').textContent = tr('histKpiDailyPaceSub', {
            med: (habit.medianDailyPct ?? 0).toFixed(1),
        });

        const trendCard = $('hist-card-trend');
        if (trendCard) {
            trendCard.classList.remove('accent-red', 'accent-amber', 'accent-cyan', 'accent-green');
            if (trend.direction === 'UP') {
                trendCard.classList.add('accent-red');
                $('hist-trend-val').textContent = `▲ +${Math.abs(trend.deltaPct ?? 0).toFixed(1)}%`;
                $('hist-trend-sub').textContent = tr('histKpiTrendSub', {
                    rec: (trend.recentAvgPct ?? 0).toFixed(1),
                    pri: (trend.priorAvgPct ?? 0).toFixed(1),
                });
            } else if (trend.direction === 'DOWN') {
                trendCard.classList.add('accent-amber');
                $('hist-trend-val').textContent = `▼ -${Math.abs(trend.deltaPct ?? 0).toFixed(1)}%`;
                $('hist-trend-sub').textContent = tr('histKpiTrendSub', {
                    rec: (trend.recentAvgPct ?? 0).toFixed(1),
                    pri: (trend.priorAvgPct ?? 0).toFixed(1),
                });
            } else if (trend.direction === 'STEADY') {
                trendCard.classList.add('accent-green');
                const signed = (trend.deltaPct ?? 0) >= 0 ? `+${(trend.deltaPct ?? 0).toFixed(1)}` : (trend.deltaPct ?? 0).toFixed(1);
                $('hist-trend-val').textContent = `${tr('histKpiTrendSteady')} ${signed}%`;
                $('hist-trend-sub').textContent = tr('histKpiTrendSub', {
                    rec: (trend.recentAvgPct ?? 0).toFixed(1),
                    pri: (trend.priorAvgPct ?? 0).toFixed(1),
                });
            } else {
                trendCard.classList.add('accent-cyan');
                $('hist-trend-val').textContent = tr('histKpiTrendNeedData');
                $('hist-trend-sub').textContent = `${(s.avgDailyPct ?? 0).toFixed(1)}%/d`;
            }
        }

        const habitStyleKey = habit.style === 'STEADY'
            ? 'histHabitSteady'
            : (habit.style === 'BALANCED' ? 'histHabitBalanced' : (habit.style === 'BURSTY' ? 'histHabitBursty' : 'histHabitNew'));
        const habitScoreStr = habit.consistencyScore != null ? `${habit.consistencyScore}/100 · ${tr(habitStyleKey)}` : tr(habitStyleKey);
        const habitCard = $('hist-card-habit');
        if (habitCard) {
            habitCard.classList.remove('accent-red', 'accent-amber', 'accent-cyan', 'accent-green');
            habitCard.classList.add(habit.style === 'STEADY' ? 'accent-green' : (habit.style === 'BURSTY' ? 'accent-amber' : 'accent-cyan'));
        }
        $('hist-habit-val').textContent = habitScoreStr;
        $('hist-habit-sub').textContent = tr('histKpiHabitSub', {
            wks: (habit.weeklyQuotasUsed ?? (s.totalSpendPct ?? 0) / 100).toFixed(2),
            act: r.activeDays ?? 0,
            tot: r.totalDays ?? 0,
        });

        $('hist-eff-val').textContent = `${(s.avgCycleUsedPct ?? 0).toFixed(1)}%`;
        $('hist-eff-sub').textContent = tr('histKpiEffSub', {
            left: (s.avgCycleLeftoverPct ?? 0).toFixed(1),
            opt: s.cyclesOptimal ?? 0,
            tot: s.cyclesTotal ?? 0,
        });

        const peakDayStr = s.peakDay?.date ? `${s.peakDay.date.slice(5)} (${s.peakDay.spendPct.toFixed(1)}%)` : '--';
        const peakWdStr = s.peakWeekday?.dayOfWeek != null ? wdList[s.peakWeekday.dayOfWeek] : '--';
        const peakHrStr = s.peakHour?.hour != null ? `${String(s.peakHour.hour).padStart(2, '0')}:00` : '--';
        $('hist-peak-val').textContent = peakWdStr;
        $('hist-peak-sub').textContent = tr('histKpiPeakSub', { day: peakDayStr, hr: peakHrStr });

        $('hist-burst-val').textContent = tr('histBurstHitsVal', { n: s.totalBurstHits85 ?? 0 });
        $('hist-partners-sub').textContent = tr('histKpiPartnersSub', {
            c: (s.partnerTotals?.claudeSpendPct ?? 0).toFixed(1),
            g: (s.partnerTotals?.gptSpendPct ?? 0).toFixed(1),
        });

        // Main History Trend Chart
        if (state.charts.histTrend) {
            const buckets = data.buckets || [];
            const meanVal = buckets.length > 0
                ? buckets.reduce((a, b) => a + (b.spendPct || 0), 0) / buckets.length
                : 0;
            state.charts.histTrend.setData({
                emptyText: tr('histNoData'),
                meanValue: meanVal,
                meanLabel: tr('histMeanLabel'),
                unit: '%',
                bars: buckets.map((b) => ({
                    label: b.label,
                    shortLabel: b.shortLabel || b.label,
                    title: data.granularity === 'week'
                        ? `${b.label} (${b.daysCount}d)`
                        : `${b.key} (${b.daysCount}d)`,
                    value: b.spendPct,
                    sub: `Avg/d: ${b.avgDailyPct.toFixed(1)}% · Peak 5h: ${b.peak5hPct.toFixed(1)}%`,
                    color: '#2B8C84',
                })),
            });
        }

        // Weekly Cycles Utilization Chart
        if (state.charts.histCycles) {
            const cycles = data.cycles || [];
            state.charts.histCycles.setData({
                emptyText: tr('histNoData'),
                fixedMaxY: 100,
                targetBand: [95, 100],
                meanValue: s.avgCycleUsedPct || 0,
                meanLabel: tr('histMeanLabel'),
                unit: '%',
                bars: cycles.map((c) => {
                    const dt = (c.resetIso || '').slice(5, 10).replace('-', '/');
                    let color = '#4E7A45';
                    if (c.status === 'WASTE') color = '#B88A2D';
                    else if (c.status === 'EXHAUSTED') color = '#B83A2D';
                    return {
                        label: dt || c.cycleId.slice(5, 10),
                        title: `Reset ${dt}`,
                        value: c.finalUsedPct,
                        sub: `Leftover: ${c.leftoverPct.toFixed(1)}% · ${c.status}`,
                        color,
                    };
                }),
            });
        }

        // Activity Profile Chart (Weekday or 24H)
        if (state.charts.histProfile) {
            if (state.histProfileMode === 'hour') {
                const hours = data.byHour || [];
                const activeHours = hours.filter((h) => h.samples > 0);
                const meanHr = activeHours.length > 0
                    ? activeHours.reduce((a, b) => a + b.avgBurnPct, 0) / activeHours.length
                    : 0;
                state.charts.histProfile.setData({
                    emptyText: tr('histNoData'),
                    meanValue: meanHr,
                    meanLabel: tr('histMeanLabel'),
                    unit: '%',
                    bars: hours.map((h) => ({
                        label: `${String(h.hour).padStart(2, '0')}`,
                        title: `${String(h.hour).padStart(2, '0')}:00`,
                        value: h.avgBurnPct,
                        sub: `${h.samples} samples`,
                        color: h.hour === s.peakHour?.hour ? '#B83A2D' : '#4A6A8A',
                    })),
                });
            } else {
                const days = data.byWeekday || [];
                const activeDays = days.filter((d) => d.daysCount > 0);
                const meanWd = activeDays.length > 0
                    ? activeDays.reduce((a, b) => a + b.avgSpendPct, 0) / activeDays.length
                    : 0;
                state.charts.histProfile.setData({
                    emptyText: tr('histNoData'),
                    meanValue: meanWd,
                    meanLabel: tr('histMeanLabel'),
                    unit: '%',
                    bars: days.map((d) => ({
                        label: wdList[d.dayOfWeek],
                        title: wdList[d.dayOfWeek],
                        value: d.avgSpendPct,
                        sub: `Total: ${d.totalSpendPct.toFixed(1)}% (${d.daysCount}d)`,
                        color: d.dayOfWeek === s.peakWeekday?.dayOfWeek ? '#B83A2D' : '#4b4340',
                    })),
                });
            }
        }

        // 365-Day Activity Heatmap
        if (data.heatmap) {
            renderHistoryHeatmap(data.heatmap);
        }

        // Period Breakdown Table
        const buckets = [...(data.buckets || [])].reverse();
        $('hist-table-count').textContent = `${buckets.length}`;
        const tbody = $('hist-tbody');
        tbody.innerHTML = '';
        if (!buckets.length) {
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--ink-soft);">${tr('histNoData')}</td></tr>`;
        } else {
            for (const b of buckets) {
                const row = document.createElement('tr');
                const periodCell = data.granularity === 'week' ? b.label : b.key;
                row.innerHTML = `
                    <td>${periodCell}</td>
                    <td class="num-col">${b.daysCount}</td>
                    <td class="num-col">${b.spendPct.toFixed(1)}%</td>
                    <td class="num-col">${b.avgDailyPct.toFixed(1)}%</td>
                    <td class="num-col">${b.peak5hPct.toFixed(1)}%</td>
                    <td class="num-col">${b.claudeSpendPct.toFixed(1)} / ${b.gptSpendPct.toFixed(1)}</td>
                `;
                tbody.appendChild(row);
            }
        }
    }

    function wireButtonSounds() {
        const openSoundIds = new Set([
            'btn-open-sync',
            'btn-notice-sync',
            'btn-open-settings',
            'btn-push-raw-cloud',
            'btn-push-manual-cloud',
            'btn-save-settings',
        ]);
        const selector = '.themebutton, .chart-mini-btn, .popupClose';
        document.querySelectorAll(selector).forEach((btn) => {
            if (btn.dataset.sfxWired === '1') return;
            btn.dataset.sfxWired = '1';
            btn.addEventListener('mouseenter', () => {
                if (!btn.disabled) playSnd('hover-sound');
            });
            btn.addEventListener('click', () => {
                if (btn.disabled) return;
                playSnd(openSoundIds.has(btn.id) ? 'open-link-sound' : 'click-sound');
            });
        });
    }

    function initEvents() {
        wireButtonSounds();

        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', () => switchTab(btn.dataset.tab));
        });

        $('btn-toggle-theme').addEventListener('click', () => {
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            applyTheme(isDark ? 'light' : 'dark');
        });

        $('btn-refresh').addEventListener('click', async () => {
            const icon = $('btn-refresh').querySelector('i');
            icon.classList.add('fa-spin');
            await fetchFromCloudflare();
            setTimeout(() => icon.classList.remove('fa-spin'), 400);
        });

        $('btn-open-sync').addEventListener('click', () => {
            syncFormInputs();
            populateManualFormFromSnapshot();
            $('sync-modal-msg').classList.add('hidden');
            $('modal-sync').classList.remove('hidden');
        });
        $('btn-notice-sync').addEventListener('click', () => $('btn-open-sync').click());

        $('btn-open-settings').addEventListener('click', () => {
            syncFormInputs();
            $('settings-modal-msg').classList.add('hidden');
            $('modal-settings').classList.remove('hidden');
        });

        // Instant language preview on change in Settings dropdown
        $('set-lang').addEventListener('change', (e) => {
            applyLanguage(e.target.value);
        });

        document.querySelectorAll('[data-close]').forEach(btn => {
            btn.addEventListener('click', () => {
                closeAllCustomSelects();
                $(btn.dataset.close).classList.add('hidden');
            });
        });

        document.querySelectorAll('.modal-backdrop').forEach(bg => {
            bg.addEventListener('click', (e) => {
                if (e.target === bg) {
                    closeAllCustomSelects();
                    bg.classList.add('hidden');
                }
            });
        });

        // Sync subtabs
        document.querySelectorAll('[data-sync-pane]').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('[data-sync-pane]').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                document.querySelectorAll('.sync-pane').forEach(p => p.classList.add('hidden'));
                $(btn.dataset.syncPane).classList.remove('hidden');
            });
        });

        // 5h chart toggle
        $('btn-5h-24').addEventListener('click', () => {
            state.range5h = '24h';
            $('btn-5h-24').classList.add('active');
            $('btn-5h-7d').classList.remove('active');
            renderAll();
        });
        $('btn-5h-7d').addEventListener('click', () => {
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
                showModalMsg('sync-modal-msg', tr('msgLocalApplied'));
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        $('btn-push-raw-cloud').addEventListener('click', async () => {
            try {
                const rawText = $('input-agy-raw').value.trim();
                if (!rawText) throw new Error(tr('msgEmptyRaw'));
                const parsed = window.QuotaPlanner.parseAgyInput(rawText, Date.now());
                await pushSnapshotToCloudflare(parsed);
                showModalMsg('sync-modal-msg', tr('msgCloudPushed'));
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        // Manual quick update
        $('btn-apply-manual-local').addEventListener('click', () => {
            try {
                const snap = window.QuotaPlanner.parseAgyInput(buildManualSnapshot(), Date.now());
                saveLocalSnapshot(snap);
                showModalMsg('sync-modal-msg', tr('msgManualLocal'));
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        $('btn-push-manual-cloud').addEventListener('click', async () => {
            try {
                const snap = window.QuotaPlanner.parseAgyInput(buildManualSnapshot(), Date.now());
                await pushSnapshotToCloudflare(snap);
                showModalMsg('sync-modal-msg', tr('msgManualCloud'));
            } catch (err) {
                showModalMsg('sync-modal-msg', err.message, true);
            }
        });

        // Settings save
        $('btn-save-settings').addEventListener('click', async () => {
            const chosenLang = $('set-lang').value === 'vi' ? 'vi' : 'en';
            const next = {
                targetEndPct: Math.min(100, Math.max(95, Number($('set-target-end').value) || 97.5)),
                weekendWeight: Math.min(2, Math.max(0.1, Number($('set-weekend-weight').value) || 1)),
                activeStartHour: Math.min(23, Math.max(0, Math.floor(Number($('set-active-start').value) || 0))),
                activeEndHour: Math.min(24, Math.max(1, Math.floor(Number($('set-active-end').value) || 24))),
                pollIntervalSec: Number($('set-poll-sec').value) || 0,
                lang: chosenLang,
            };
            state.settings = next;
            localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(next));
            applyLanguage(chosenLang);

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
                    showModalMsg('settings-modal-msg', tr('msgSettingsCloud'));
                    return;
                } catch {
                    // fall back to local message
                }
            }
            showModalMsg('settings-modal-msg', tr('msgSettingsLocal'));
        });

        $('btn-reset-demo').addEventListener('click', () => {
            localStorage.removeItem(STORAGE_KEYS.localData);
            fetchFromCloudflare();
            showModalMsg('settings-modal-msg', tr('msgCacheCleared'));
        });

        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                fetchFromCloudflare();
            }
        });

        // History Statistic tab controls (sync both top & inline collapsed preset groups)
        document.querySelectorAll('.hist-preset-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const preset = btn.dataset.preset;
                document.querySelectorAll('.hist-preset-btn').forEach((b) => {
                    b.classList.toggle('active', b.dataset.preset === preset);
                });
                state.histPreset = preset;
                fetchHistoryStats();
            });
        });

        const onCustomDateChange = () => {
            document.querySelectorAll('.hist-preset-btn').forEach((b) => b.classList.remove('active'));
            state.histPreset = 'custom';
            fetchHistoryStats();
        };
        $('hist-from').addEventListener('change', onCustomDateChange);
        $('hist-to').addEventListener('change', onCustomDateChange);

        $('hist-granularity').addEventListener('change', () => {
            fetchHistoryStats();
        });

        $('btn-hist-csv').addEventListener('click', () => downloadHistoryExport('csv'));
        $('btn-hist-json').addEventListener('click', () => downloadHistoryExport('json'));

        $('btn-prof-weekday').addEventListener('click', () => {
            state.histProfileMode = 'weekday';
            $('btn-prof-weekday').classList.add('active');
            $('btn-prof-hour').classList.remove('active');
            renderHistoryTab();
        });
        $('btn-prof-hour').addEventListener('click', () => {
            state.histProfileMode = 'hour';
            $('btn-prof-hour').classList.add('active');
            $('btn-prof-weekday').classList.remove('active');
            renderHistoryTab();
        });
    }

    function init() {
        const savedTheme = localStorage.getItem(STORAGE_KEYS.theme) || 'light';
        applyTheme(savedTheme);
        loadSettings();
        state.histPreset = '30d';
        state.histProfileMode = 'weekday';
        state.histData = null;

        I18n.applyStaticI18n(state.lang);
        syncAllCustomSelects();

        const todayStr = formatLocalYmd(Date.now());
        const thirtyAgoStr = formatLocalYmd(Date.now() - 29 * 86400000);
        if ($('hist-from')) $('hist-from').value = thirtyAgoStr;
        if ($('hist-to')) $('hist-to').value = todayStr;
        syncAllCustomDates();
        initStickyHistoryFilter();

        state.charts.weekly = new window.NieRLineChart($('chart-weekly'));
        state.charts.fiveHour = new window.NieRLineChart($('chart-5h'));
        state.charts.others = new window.NieRLineChart($('chart-others'));
        state.charts.histTrend = new window.NieRBarChart($('chart-hist-trend'));
        state.charts.histCycles = new window.NieRBarChart($('chart-hist-cycles'));
        state.charts.histProfile = new window.NieRBarChart($('chart-hist-profile'));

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
