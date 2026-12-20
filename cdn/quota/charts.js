(function (root) {
    'use strict';

    class NieRLineChart {
        constructor(canvas, options = {}) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.options = options;
            this.data = null;
            this.hoverX = null;
            this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            this._boundResize = () => this.draw();
            this._setupEvents();
        }

        _setupEvents() {
            if (typeof ResizeObserver !== 'undefined') {
                this._ro = new ResizeObserver(() => {
                    if (this._rafId) cancelAnimationFrame(this._rafId);
                    this._rafId = requestAnimationFrame(() => this.draw());
                });
                this._ro.observe(this.canvas.parentElement || this.canvas);
            } else {
                window.addEventListener('resize', this._boundResize);
            }

            const handleMove = (clientX) => {
                const rect = this.canvas.getBoundingClientRect();
                if (!rect.width) return;
                this.hoverX = clientX - rect.left;
                this.draw();
            };

            this.canvas.addEventListener('mousemove', (e) => handleMove(e.clientX));
            this.canvas.addEventListener('mouseleave', () => {
                this.hoverX = null;
                this.draw();
            });
            this.canvas.addEventListener('touchstart', (e) => {
                if (e.touches && e.touches[0]) handleMove(e.touches[0].clientX);
            }, { passive: true });
            this.canvas.addEventListener('touchmove', (e) => {
                if (e.touches && e.touches[0]) handleMove(e.touches[0].clientX);
            }, { passive: true });
            this.canvas.addEventListener('touchend', () => {
                setTimeout(() => {
                    this.hoverX = null;
                    this.draw();
                }, 1400);
            });
        }

        setData(data) {
            this.data = data;
            this.draw();
        }

        _getThemePalette() {
            const cs = getComputedStyle(document.documentElement);
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            return {
                ink: cs.getPropertyValue('--nier-dark').trim() || (isDark ? '#d3cebb' : '#4b4340'),
                inkSoft: cs.getPropertyValue('--ink-soft').trim() || (isDark ? 'rgba(211,206,187,0.65)' : 'rgba(75,67,64,0.62)'),
                grid: isDark ? 'rgba(211,206,187,0.14)' : 'rgba(75,67,64,0.14)',
                panelSolid: cs.getPropertyValue('--nier-panel-solid').trim() || (isDark ? '#2d2a28' : '#e4dfc9'),
                textInvert: cs.getPropertyValue('--nier-text-light').trim() || (isDark ? '#201e1d' : '#d3cebb'),
                green: cs.getPropertyValue('--best-green').trim() || '#4E7A45',
                cyan: cs.getPropertyValue('--brilliant-cyan').trim() || '#2B8C84',
                amber: cs.getPropertyValue('--inacc-amber').trim() || '#B88A2D',
                red: cs.getPropertyValue('--alert-red').trim() || '#B83A2D',
                blue: cs.getPropertyValue('--great-blue').trim() || '#4A6A8A',
            };
        }

        _formatTickTime(ms, spanMs) {
            const d = new Date(ms);
            if (spanMs <= 36 * 3600 * 1000) {
                return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
            }
            const dd = String(d.getDate()).padStart(2, '0');
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            return `${dd}/${mm}`;
        }

        _formatFullTime(ms) {
            const d = new Date(ms);
            const dd = String(d.getDate()).padStart(2, '0');
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const hh = String(d.getHours()).padStart(2, '0');
            const min = String(d.getMinutes()).padStart(2, '0');
            return `${dd}/${mm} ${hh}:${min}`;
        }

        draw() {
            const canvas = this.canvas;
            const parent = canvas.parentElement;
            if (!parent) return;

            const width = parent.clientWidth;
            const height = parent.clientHeight;
            if (width <= 10 || height <= 10) return;

            this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            const targetW = Math.floor(width * this.dpr);
            const targetH = Math.floor(height * this.dpr);
            if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
            }

            const ctx = this.ctx;
            ctx.save();
            ctx.scale(this.dpr, this.dpr);
            ctx.clearRect(0, 0, width, height);

            const pal = this._getThemePalette();
            if (!this.data || !Array.isArray(this.data.series) || this.data.series.length === 0) {
                ctx.fillStyle = pal.inkSoft;
                ctx.font = '600 12px Montserrat, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(this.data?.emptyText || 'No chart history yet', width / 2, height / 2);
                ctx.restore();
                return;
            }

            const isCompact = width < 440;
            const pad = {
                top: 12,
                right: isCompact ? 10 : 16,
                bottom: isCompact ? 22 : 26,
                left: isCompact ? 34 : 42,
            };
            const plotW = Math.max(40, width - pad.left - pad.right);
            const plotH = Math.max(40, height - pad.top - pad.bottom);

            let minX = this.data.xMin;
            let maxX = this.data.xMax;
            if (minX == null || maxX == null || maxX <= minX) {
                const allX = this.data.series.flatMap(s => (s.points || []).map(p => p.t));
                minX = allX.length ? Math.min(...allX) : Date.now() - 86400000;
                maxX = allX.length ? Math.max(...allX) : Date.now();
                if (maxX <= minX) maxX = minX + 3600000;
            }
            const minY = this.data.yMin ?? 0;
            const maxY = this.data.yMax ?? 100;

            const toX = (t) => pad.left + ((t - minX) / (maxX - minX)) * plotW;
            const toY = (y) => pad.top + (1 - (y - minY) / (maxY - minY)) * plotH;

            // Optional shaded target band (e.g., 95% - 100% optimal finish zone)
            if (this.data.targetBand) {
                const [bLow, bHigh] = this.data.targetBand;
                const yTop = toY(bHigh);
                const yBot = toY(bLow);
                ctx.fillStyle = 'rgba(78, 122, 69, 0.14)';
                ctx.fillRect(pad.left, yTop, plotW, Math.max(1, yBot - yTop));
                ctx.strokeStyle = 'rgba(78, 122, 69, 0.45)';
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(pad.left, yBot);
                ctx.lineTo(pad.left + plotW, yBot);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Horizontal grid + Y labels
            const yTicks = isCompact ? [0, 25, 50, 75, 100] : [0, 20, 40, 60, 80, 100];
            ctx.font = `600 ${isCompact ? 9 : 10}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';

            for (const yv of yTicks) {
                if (yv < minY || yv > maxY) continue;
                const py = toY(yv);
                ctx.strokeStyle = pal.grid;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(pad.left, py);
                ctx.lineTo(pad.left + plotW, py);
                ctx.stroke();

                ctx.fillStyle = pal.inkSoft;
                ctx.fillText(`${yv}%`, pad.left - 5, py);
            }

            // Vertical X grid + labels
            const xTickCount = isCompact ? 4 : 6;
            const spanMs = maxX - minX;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            for (let i = 0; i <= xTickCount; i++) {
                const tv = minX + (spanMs * i) / xTickCount;
                const px = toX(tv);
                ctx.strokeStyle = pal.grid;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(px, pad.top);
                ctx.lineTo(px, pad.top + plotH);
                ctx.stroke();

                ctx.fillStyle = pal.inkSoft;
                const label = this._formatTickTime(tv, spanMs);
                if (i === 0) ctx.textAlign = 'left';
                else if (i === xTickCount) ctx.textAlign = 'right';
                else ctx.textAlign = 'center';
                ctx.fillText(label, px, pad.top + plotH + 5);
            }

            // Plot border (NieR square frame)
            ctx.strokeStyle = pal.inkSoft;
            ctx.lineWidth = 1;
            ctx.strokeRect(pad.left, pad.top, plotW, plotH);

            // "NOW" vertical reference line
            if (this.data.nowMs && this.data.nowMs >= minX && this.data.nowMs <= maxX) {
                const nx = toX(this.data.nowMs);
                ctx.save();
                ctx.strokeStyle = pal.ink;
                ctx.lineWidth = 1.2;
                ctx.setLineDash([4, 3]);
                ctx.beginPath();
                ctx.moveTo(nx, pad.top);
                ctx.lineTo(nx, pad.top + plotH);
                ctx.stroke();
                ctx.fillStyle = pal.ink;
                ctx.font = `700 ${isCompact ? 8 : 9}px "JetBrains Mono", monospace`;
                ctx.textAlign = nx > pad.left + plotW - 32 ? 'right' : 'left';
                ctx.textBaseline = 'top';
                ctx.fillText('NOW', nx + (nx > pad.left + plotW - 32 ? -3 : 3), pad.top + 3);
                ctx.restore();
            }

            // Clip to plot box and draw series
            ctx.save();
            ctx.beginPath();
            ctx.rect(pad.left, pad.top, plotW, plotH);
            ctx.clip();

            for (const s of this.data.series) {
                const pts = (s.points || []).filter(p => p && Number.isFinite(p.t) && Number.isFinite(p.y));
                if (pts.length === 0) continue;

                // Area fill if requested
                if (s.fill && pts.length >= 2) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.moveTo(toX(pts[0].t), toY(minY));
                    for (const p of pts) ctx.lineTo(toX(p.t), toY(p.y));
                    ctx.lineTo(toX(pts[pts.length - 1].t), toY(minY));
                    ctx.closePath();
                    ctx.fillStyle = s.fill;
                    ctx.fill();
                    ctx.restore();
                }

                // Line stroke
                ctx.save();
                ctx.strokeStyle = s.color || pal.ink;
                ctx.lineWidth = s.width || 2;
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';
                if (Array.isArray(s.dash)) ctx.setLineDash(s.dash);
                ctx.beginPath();
                pts.forEach((p, idx) => {
                    const px = toX(p.t);
                    const py = toY(p.y);
                    if (idx === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                });
                ctx.stroke();
                ctx.restore();

                // Single-point guide + End dot
                if (pts.length === 1) {
                    const only = pts[0];
                    const py = toY(only.y);
                    ctx.save();
                    ctx.strokeStyle = s.color || pal.ink;
                    ctx.globalAlpha = 0.35;
                    ctx.lineWidth = 1;
                    ctx.setLineDash([3, 3]);
                    ctx.beginPath();
                    ctx.moveTo(pad.left, py);
                    ctx.lineTo(pad.left + plotW, py);
                    ctx.stroke();
                    ctx.restore();
                }

                if (s.showEndDot !== false) {
                    const last = pts[pts.length - 1];
                    ctx.fillStyle = s.color || pal.ink;
                    ctx.fillRect(toX(last.t) - 3, toY(last.y) - 3, 6, 6);
                }
            }
            ctx.restore();

            // Hover / Scrub crosshair + NieR tooltip
            if (this.hoverX !== null && this.hoverX >= pad.left && this.hoverX <= pad.left + plotW) {
                const hoverT = minX + ((this.hoverX - pad.left) / plotW) * (maxX - minX);
                ctx.save();
                ctx.strokeStyle = pal.ink;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(this.hoverX, pad.top);
                ctx.lineTo(this.hoverX, pad.top + plotH);
                ctx.stroke();

                const tooltipRows = [];
                for (const s of this.data.series) {
                    const pts = s.points || [];
                    if (!pts.length) continue;
                    // Find interpolated or nearest value at hoverT
                    let val = null;
                    if (hoverT >= pts[0].t && hoverT <= pts[pts.length - 1].t) {
                        for (let i = 0; i < pts.length - 1; i++) {
                            if (hoverT >= pts[i].t && hoverT <= pts[i + 1].t) {
                                const dt = pts[i + 1].t - pts[i].t;
                                const ratio = dt > 0 ? (hoverT - pts[i].t) / dt : 0;
                                val = pts[i].y + (pts[i + 1].y - pts[i].y) * ratio;
                                break;
                            }
                        }
                        if (val === null) val = pts[pts.length - 1].y;
                    }
                    if (val !== null) {
                        const py = toY(val);
                        ctx.fillStyle = s.color || pal.ink;
                        ctx.fillRect(this.hoverX - 3, py - 3, 6, 6);
                        tooltipRows.push({ label: s.label, val, color: s.color || pal.ink });
                    }
                }

                if (tooltipRows.length > 0) {
                    const boxW = isCompact ? 150 : 178;
                    const rowH = 15;
                    const boxH = 22 + tooltipRows.length * rowH;
                    let bx = this.hoverX + 10;
                    if (bx + boxW > width - 6) bx = this.hoverX - boxW - 10;
                    if (bx < pad.left) bx = pad.left + 4;
                    const by = pad.top + 6;

                    ctx.fillStyle = pal.ink;
                    ctx.fillRect(bx, by, boxW, boxH);
                    ctx.strokeStyle = pal.textInvert;
                    ctx.lineWidth = 1;
                    ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);

                    ctx.fillStyle = pal.textInvert;
                    ctx.font = '700 10px "JetBrains Mono", monospace';
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'top';
                    ctx.fillText(this._formatFullTime(hoverT), bx + 7, by + 5);

                    tooltipRows.forEach((row, idx) => {
                        const ry = by + 20 + idx * rowH;
                        ctx.fillStyle = row.color;
                        ctx.fillRect(bx + 7, ry + 3, 7, 7);
                        ctx.fillStyle = pal.textInvert;
                        ctx.font = '600 10px "JetBrains Mono", monospace';
                        ctx.fillText(`${row.label}: ${row.val.toFixed(1)}%`, bx + 18, ry + 1);
                    });
                }
                ctx.restore();
            }

            ctx.restore();
        }
    }

    class NieRBarChart {
        constructor(canvas, options = {}) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.options = options;
            this.data = null;
            this.hoverIdx = -1;
            this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            this._boundResize = () => this.draw();
            this._setupEvents();
        }

        _setupEvents() {
            if (typeof ResizeObserver !== 'undefined') {
                this._ro = new ResizeObserver(() => {
                    if (this._rafId) cancelAnimationFrame(this._rafId);
                    this._rafId = requestAnimationFrame(() => this.draw());
                });
                this._ro.observe(this.canvas.parentElement || this.canvas);
            } else {
                window.addEventListener('resize', this._boundResize);
            }

            const handleMove = (clientX) => {
                if (!this.data || !Array.isArray(this.data.bars) || !this.data.bars.length) return;
                const rect = this.canvas.getBoundingClientRect();
                if (!rect.width) return;
                const relX = clientX - rect.left;
                const padL = rect.width < 440 ? 36 : 44;
                const padR = rect.width < 440 ? 10 : 16;
                const plotW = Math.max(40, rect.width - padL - padR);
                if (relX < padL || relX > padL + plotW) {
                    this.hoverIdx = -1;
                } else {
                    const idx = Math.floor(((relX - padL) / plotW) * this.data.bars.length);
                    this.hoverIdx = Math.max(0, Math.min(this.data.bars.length - 1, idx));
                }
                this.draw();
            };

            this.canvas.addEventListener('mousemove', (e) => handleMove(e.clientX));
            this.canvas.addEventListener('mouseleave', () => {
                this.hoverIdx = -1;
                this.draw();
            });
            this.canvas.addEventListener('touchstart', (e) => {
                if (e.touches && e.touches[0]) handleMove(e.touches[0].clientX);
            }, { passive: true });
            this.canvas.addEventListener('touchmove', (e) => {
                if (e.touches && e.touches[0]) handleMove(e.touches[0].clientX);
            }, { passive: true });
            this.canvas.addEventListener('touchend', () => {
                setTimeout(() => {
                    this.hoverIdx = -1;
                    this.draw();
                }, 1400);
            });
        }

        setData(data) {
            this.data = data;
            this.draw();
        }

        _getThemePalette() {
            const cs = getComputedStyle(document.documentElement);
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            return {
                ink: cs.getPropertyValue('--nier-dark').trim() || (isDark ? '#d3cebb' : '#4b4340'),
                inkSoft: cs.getPropertyValue('--ink-soft').trim() || (isDark ? 'rgba(211,206,187,0.65)' : 'rgba(75,67,64,0.62)'),
                grid: isDark ? 'rgba(211,206,187,0.14)' : 'rgba(75,67,64,0.14)',
                textInvert: cs.getPropertyValue('--nier-text-light').trim() || (isDark ? '#201e1d' : '#d3cebb'),
                green: cs.getPropertyValue('--best-green').trim() || '#4E7A45',
                cyan: cs.getPropertyValue('--brilliant-cyan').trim() || '#2B8C84',
                amber: cs.getPropertyValue('--inacc-amber').trim() || '#B88A2D',
                red: cs.getPropertyValue('--alert-red').trim() || '#B83A2D',
            };
        }

        draw() {
            const canvas = this.canvas;
            const parent = canvas.parentElement;
            if (!parent) return;

            const width = parent.clientWidth;
            const height = parent.clientHeight;
            if (width <= 10 || height <= 10) return;

            this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            const targetW = Math.floor(width * this.dpr);
            const targetH = Math.floor(height * this.dpr);
            if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
            }

            const ctx = this.ctx;
            ctx.save();
            ctx.scale(this.dpr, this.dpr);
            ctx.clearRect(0, 0, width, height);

            const pal = this._getThemePalette();
            const bars = this.data?.bars || [];
            if (!bars.length) {
                ctx.fillStyle = pal.inkSoft;
                ctx.font = '600 12px Montserrat, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(this.data?.emptyText || 'No history data yet', width / 2, height / 2);
                ctx.restore();
                return;
            }

            const isCompact = width < 440;
            const pad = {
                top: 14,
                right: isCompact ? 10 : 16,
                bottom: isCompact ? 24 : 26,
                left: isCompact ? 36 : 44,
            };
            const plotW = Math.max(40, width - pad.left - pad.right);
            const plotH = Math.max(40, height - pad.top - pad.bottom);

            const rawMax = Math.max(
                this.data?.maxY || 0,
                this.data?.meanValue || 0,
                ...bars.map((b) => Number(b.value) || 0)
            );
            const maxY = this.data?.fixedMaxY || Math.max(10, Math.ceil(rawMax * 1.15 / 10) * 10);
            const toY = (v) => pad.top + (1 - Math.min(maxY, Math.max(0, v)) / maxY) * plotH;

            // Optional target band (e.g. 95-100%)
            if (this.data?.targetBand) {
                const [low, high] = this.data.targetBand;
                ctx.fillStyle = 'rgba(78, 122, 69, 0.16)';
                ctx.fillRect(pad.left, toY(high), plotW, Math.max(1, toY(low) - toY(high)));
                ctx.strokeStyle = 'rgba(78, 122, 69, 0.5)';
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(pad.left, toY(low));
                ctx.lineTo(pad.left + plotW, toY(low));
                ctx.stroke();
                ctx.setLineDash([]);
            }

            // Y Gridlines
            ctx.font = `600 ${isCompact ? 9 : 10}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const tickSteps = 4;
            for (let i = 0; i <= tickSteps; i++) {
                const val = (maxY * i) / tickSteps;
                const py = toY(val);
                ctx.strokeStyle = pal.grid;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(pad.left, py);
                ctx.lineTo(pad.left + plotW, py);
                ctx.stroke();
                ctx.fillStyle = pal.inkSoft;
                const unit = this.data?.unit ?? '%';
                ctx.fillText(`${val >= 100 ? Math.round(val) : val.toFixed(val % 1 === 0 ? 0 : 1)}${unit}`, pad.left - 5, py);
            }

            // Plot border
            ctx.strokeStyle = pal.inkSoft;
            ctx.lineWidth = 1;
            ctx.strokeRect(pad.left, pad.top, plotW, plotH);

            // Bars
            const slotW = plotW / bars.length;
            const barW = Math.max(4, Math.min(48, slotW * 0.66));

            // Width-aware X-axis labels (fallback to shortLabel when full label doesn't fit slot)
            const xFont = `600 ${isCompact ? 8.5 : 9.5}px "JetBrains Mono", monospace`;
            ctx.font = xFont;
            const hasShort = bars.some((b) => Boolean(b.shortLabel));
            const maxFullW = bars.reduce((mx, b) => Math.max(mx, ctx.measureText(String(b.label || '')).width), 0);
            const useShortLabels = hasShort && (maxFullW + 8 > slotW);
            const usedMaxW = useShortLabels
                ? bars.reduce((mx, b) => Math.max(mx, ctx.measureText(String(b.shortLabel || b.label || '')).width), 0)
                : maxFullW;
            const fitSkip = Math.max(1, Math.ceil((usedMaxW + 10) / Math.max(1, slotW)));
            const labelSkip = Math.max(fitSkip, Math.ceil(bars.length / (isCompact ? 6 : 12)));

            bars.forEach((b, idx) => {
                const val = Number(b.value) || 0;
                const cx = pad.left + slotW * idx + slotW / 2;
                const bx = cx - barW / 2;
                const by = toY(val);
                const bh = Math.max(1, pad.top + plotH - by);

                const isHovered = idx === this.hoverIdx;
                ctx.fillStyle = b.color || (isHovered ? pal.cyan : pal.ink);
                ctx.globalAlpha = isHovered ? 1 : 0.86;
                ctx.fillRect(bx, by, barW, bh);
                ctx.globalAlpha = 1;

                if (isHovered) {
                    ctx.strokeStyle = pal.ink;
                    ctx.lineWidth = 1.5;
                    ctx.strokeRect(bx, by, barW, bh);
                }

                if (idx % labelSkip === 0 || idx === bars.length - 1) {
                    const tickText = String(useShortLabels ? (b.shortLabel || b.label || '') : (b.label || ''));
                    ctx.fillStyle = pal.inkSoft;
                    ctx.font = xFont;
                    const lw = ctx.measureText(tickText).width;
                    const tx = Math.max(pad.left + lw / 2, Math.min(pad.left + plotW - lw / 2, cx));
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    ctx.fillText(tickText, tx, pad.top + plotH + 5);
                }
            });

            // Horizontal Mean dashed line
            if (this.data?.meanValue != null && this.data.meanValue > 0) {
                const my = toY(this.data.meanValue);
                ctx.save();
                ctx.strokeStyle = pal.cyan;
                ctx.lineWidth = 1.8;
                ctx.setLineDash([5, 3]);
                ctx.beginPath();
                ctx.moveTo(pad.left, my);
                ctx.lineTo(pad.left + plotW, my);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.fillStyle = pal.cyan;
                ctx.font = `700 ${isCompact ? 8.5 : 9.5}px "JetBrains Mono", monospace`;
                ctx.textAlign = 'right';
                ctx.textBaseline = 'bottom';
                const unit = this.data?.unit ?? '%';
                ctx.fillText(`${this.data.meanLabel || 'AVG'} ${this.data.meanValue.toFixed(1)}${unit}`, pad.left + plotW - 4, Math.max(pad.top + 11, my - 2));
                ctx.restore();
            }

            // Hover Tooltip (auto-sized to fit full weekly date range)
            if (this.hoverIdx >= 0 && bars[this.hoverIdx]) {
                const b = bars[this.hoverIdx];
                const cx = pad.left + slotW * this.hoverIdx + slotW / 2;
                const subLines = b.sub ? [b.sub] : [];
                const unit = this.data?.unit ?? '%';
                const titleStr = String(b.title || b.label || '');
                const valStr = `${(Number(b.value) || 0).toFixed(2)}${unit}`;

                ctx.font = '700 10px "JetBrains Mono", monospace';
                let maxTextW = ctx.measureText(titleStr).width;
                ctx.font = '600 11px "JetBrains Mono", monospace';
                maxTextW = Math.max(maxTextW, ctx.measureText(valStr).width);
                ctx.font = '400 9.5px "JetBrains Mono", monospace';
                for (const line of subLines) {
                    maxTextW = Math.max(maxTextW, ctx.measureText(line).width);
                }

                const boxW = Math.min(width - 12, Math.max(isCompact ? 155 : 185, Math.ceil(maxTextW) + 18));
                const boxH = 38 + subLines.length * 14;
                let bx = cx + 10;
                if (bx + boxW > width - 6) bx = cx - boxW - 10;
                if (bx < pad.left) bx = pad.left + 4;
                const by = pad.top + 6;

                ctx.fillStyle = pal.ink;
                ctx.fillRect(bx, by, boxW, boxH);
                ctx.strokeStyle = pal.textInvert;
                ctx.lineWidth = 1;
                ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1);

                ctx.fillStyle = pal.textInvert;
                ctx.font = '700 10px "JetBrains Mono", monospace';
                ctx.textAlign = 'left';
                ctx.textBaseline = 'top';
                ctx.fillText(titleStr, bx + 8, by + 6);

                ctx.font = '600 11px "JetBrains Mono", monospace';
                ctx.fillText(valStr, bx + 8, by + 20);

                subLines.forEach((line, i) => {
                    ctx.font = '400 9.5px "JetBrains Mono", monospace';
                    ctx.fillText(line, bx + 8, by + 35 + i * 14);
                });
            }

            ctx.restore();
        }
    }

    root.NieRLineChart = NieRLineChart;
    root.NieRBarChart = NieRBarChart;
}(typeof self !== 'undefined' ? self : this));
